import { randomUUID } from "node:crypto";
import { fromByteArray, toByteArray } from "base64-js";
import WebSocket from "ws";
import * as Y from "yjs";
import {
  captureSelection,
  DocumentComments,
  resolveSelection,
  type CommentMessage,
  type PresenceMember,
  type PresenceUser,
} from "@formd/shared";
import { offsetToLine } from "./markdown";

type PendingEdit = (error?: string) => void;

export interface AgentExcerptEdit {
  expected: string;
  replacement: string;
}

export interface AgentCommentThread {
  id: string;
  resolved: boolean;
  quote?: string;
  line?: number;
  messages: CommentMessage[];
}

export interface AgentSessionOptions {
  idleTimeoutMs?: number;
  onClose?: () => void;
}

const DEFAULT_IDLE_TIMEOUT_MS = 5 * 60 * 1000;

export class AgentSession {
  private readonly doc = new Y.Doc();
  private readonly comments: DocumentComments;
  private readonly socket: WebSocket;
  private readonly ready: Promise<void>;
  private readonly pending = new Map<string, PendingEdit>();
  private readonly remote = {};
  private readonly idleTimeoutMs: number;
  private readonly onClose?: () => void;
  private idleTimer?: ReturnType<typeof setTimeout>;
  private members: PresenceMember[] = [];
  private closed = false;

  constructor(url: URL, user: PresenceUser, options: AgentSessionOptions = {}) {
    this.idleTimeoutMs = options.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS;
    this.onClose = options.onClose;
    this.comments = new DocumentComments(
      this.doc,
      () => user.name,
      () => user.id,
    );

    this.doc.on("update", (update: Uint8Array, origin: unknown) => {
      if (origin === this.remote) return;

      if (this.socket.readyState === WebSocket.OPEN) {
        this.socket.send(JSON.stringify({ type: "update", data: fromByteArray(update) }));
      }
    });

    this.socket = new WebSocket(url, { handshakeTimeout: 5000 });
    this.ready = new Promise((resolve, reject) => {
      let settled = false;

      const settleResolve = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.touch();
        resolve();
      };

      const settleReject = (error: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      };

      const timer = setTimeout(() => {
        settleReject(new Error("Timed out opening the document."));
        this.close();
      }, 5000);

      this.socket.on("message", (raw) => {
        try {
          const message = JSON.parse(raw.toString());

          switch (message.type) {
            case "sync":
            case "update":
              Y.applyUpdate(this.doc, toByteArray(message.data), this.remote);

              if (message.type === "sync") {
                this.socket.send(JSON.stringify({ type: "presence", user, selection: null }));
                settleResolve();
              }

              break;
            case "presence":
              if (Array.isArray(message.members)) {
                this.members = message.members as PresenceMember[];
              }

              break;
            case "replaceExcerpt.result":
              this.pending.get(message.requestId)?.(message.error);
              break;
            case "deleted":
            case "error":
              settleReject(
                new Error(
                  message.type === "deleted"
                    ? "Document not found."
                    : "The collaboration server rejected the request.",
                ),
              );
              this.close();
              break;
          }
        } catch {
          settleReject(new Error("Invalid collaboration message."));
          this.close();
        }
      });

      this.socket.on("error", (error) => {
        settleReject(error instanceof Error ? error : new Error(String(error)));
      });

      this.socket.once("close", () => {
        this.closed = true;
        clearTimeout(timer);
        if (this.idleTimer) clearTimeout(this.idleTimer);
        settleReject(new Error("Document connection closed."));

        for (const finish of this.pending.values()) {
          finish(
            "Connection closed before the edit was confirmed. Read the document before retrying.",
          );
        }

        this.pending.clear();
        this.doc.destroy();
        this.onClose?.();
      });
    });
  }

  get active() {
    return !this.closed && this.socket.readyState <= WebSocket.OPEN;
  }

  private touch() {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (this.idleTimeoutMs <= 0 || this.closed) return;
    this.idleTimer = setTimeout(() => this.close(), this.idleTimeoutMs);
    this.idleTimer.unref?.();
  }

  private async ensureReady() {
    await this.ready;
    if (!this.active) throw new Error("Document connection closed.");
    this.touch();
  }

  async read() {
    await this.ensureReady();

    return this.doc.getText("content").toString();
  }

  async getMembers() {
    await this.ensureReady();

    return this.members.map((member) => ({
      id: member.id,
      name: member.user.name,
      client: member.user.client,
    }));
  }

  async edit(expected: string, replacement: string, previewMs = 300) {
    const previewId =
      expected && expected !== replacement && previewMs > 0
        ? await this.request({ type: "previewExcerpt", expected })
        : undefined;
    if (previewId) await new Promise<void>((resolve) => setTimeout(resolve, previewMs));
    await this.request({
      type: "replaceExcerpt",
      expected,
      replacement,
      previewId,
    });
  }

  async editBatch(edits: readonly AgentExcerptEdit[], previewMs = 300) {
    for (let i = 0; i < edits.length; i++) {
      const { expected, replacement } = edits[i];

      try {
        await this.edit(expected, replacement, previewMs);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`Edit #${i + 1} failed: ${message}`);
      }
    }
  }

  async listComments(includeResolved = false): Promise<AgentCommentThread[]> {
    await this.ensureReady();
    const text = this.doc.getText("content");
    const markdown = text.toString();

    return this.comments
      .list()
      .filter((thread) => includeResolved || !thread.resolved)
      .map((thread) => {
        const resolved = thread.anchor ? resolveSelection(text, thread.anchor) : null;
        const start = resolved ? Math.min(resolved.anchor, resolved.head) : undefined;

        return {
          id: thread.id,
          resolved: thread.resolved,
          ...(thread.quote ? { quote: thread.quote } : {}),
          ...(start !== undefined ? { line: offsetToLine(markdown, start) } : {}),
          messages: thread.messages,
        };
      });
  }

  async createComment(body: string, excerpt?: string): Promise<string> {
    await this.ensureReady();
    const text = this.doc.getText("content");
    let anchor = null;
    let quote: string | undefined;

    if (excerpt !== undefined && excerpt.length > 0) {
      const markdown = text.toString();
      const offset = markdown.indexOf(excerpt);

      if (offset < 0 || markdown.indexOf(excerpt, offset + 1) !== -1) {
        throw new Error(
          "The excerpt to anchor the comment is missing or ambiguous. Use a unique excerpt.",
        );
      }

      anchor = captureSelection(text, offset, offset + excerpt.length);
      quote = excerpt;
    }

    return this.comments.create(anchor, body, quote);
  }

  async replyComment(threadId: string, body: string) {
    await this.ensureReady();
    this.comments.reply(threadId, body);
  }

  async setCommentResolved(threadId: string, resolved: boolean) {
    await this.ensureReady();
    this.comments.setResolved(threadId, resolved);
  }

  private async request(operation: Record<string, unknown>) {
    await this.ensureReady();
    const requestId = randomUUID();
    await new Promise<void>((resolve, reject) => {
      const finish: PendingEdit = (error) => {
        clearTimeout(timer);
        this.pending.delete(requestId);
        if (error) reject(new Error(error));
        else resolve();
      };

      const timer = setTimeout(
        () => finish("Edit confirmation timed out. Read the latest document before retrying."),
        5000,
      );
      this.pending.set(requestId, finish);
      this.socket.send(JSON.stringify({ ...operation, requestId }), (error) => {
        if (error) finish(error.message);
      });
    });

    return requestId;
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.socket.close();
  }
}
