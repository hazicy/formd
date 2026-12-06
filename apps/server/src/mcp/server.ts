import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { FormdApi } from "@formd/client";
import {
  isDocumentId,
  isFolderId,
  MAX_COMMENT_LENGTH,
  MAX_CONTENT_LENGTH,
  MAX_DISPLAY_NAME_LENGTH,
  MAX_TITLE_LENGTH,
  PRESENCE_COLORS,
} from "@formd/shared";
import { z } from "zod";
import { AgentSession } from "./agent-session";
import { extractOutline, readLines, searchInMarkdown } from "./markdown";

export interface FormdMcpOptions {
  baseUrl: string;
  token?: string;
  agentName?: string;
  idleTimeoutMs?: number;
}

const documentIdSchema = z.string().refine(isDocumentId).describe("The Formd document ID.");
const folderIdSchema = z.string().refine(isFolderId).describe("The Formd folder ID.");

function result(data: object) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data) }],
    structuredContent: { ...data },
  };
}

export function createFormdMcpServer(options: FormdMcpOptions) {
  const normalizedBaseUrl = options.baseUrl.replace(/\/$/, "");
  const client = new FormdApi(normalizedBaseUrl, { token: options.token });
  const name =
    options.agentName?.trim().slice(0, MAX_DISPLAY_NAME_LENGTH) || "Formd Agent";
  const agentId = `agent-${randomUUID().slice(0, 8)}`;
  const sessions = new Map<string, AgentSession>();
  const server = new McpServer({ name: "formd", version: "0.2.0" });

  function sessionFor(id: string) {
    const previous = sessions.get(id);
    if (previous?.active) return previous;
    const url = new URL(client.baseUrl.replace(/^http/, "ws") + "/sync/" + encodeURIComponent(id));
    if (options.token) url.searchParams.set("token", options.token);
    const session = new AgentSession(
      url,
      {
        id: agentId,
        name,
        color: PRESENCE_COLORS[3],
        client: "agent",
      },
      {
        idleTimeoutMs: options.idleTimeoutMs,
        onClose: () => {
          if (sessions.get(id) === session) sessions.delete(id);
        },
      },
    );
    sessions.set(id, session);

    return session;
  }

  // --- Workspace & Discovery ---

  server.registerTool(
    "list_folders",
    {
      description: "List all folders in the Formd workspace, including their parent hierarchy.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      const folders = await client.folders.list();

      return result({ folders });
    },
  );

  server.registerTool(
    "list_documents",
    {
      description:
        "List Formd documents with optional filters for title query, folder, pinned, favorited, or ownership scope.",
      inputSchema: {
        query: z.string().optional().describe("Case-insensitive substring match against title."),
        folder_id: z
          .union([folderIdSchema, z.null()])
          .optional()
          .describe("Filter by folder ID, or null for root-level documents."),
        pinned: z.boolean().optional(),
        favorited: z.boolean().optional(),
        scope: z.enum(["all", "owned", "shared"]).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ query, folder_id, pinned, favorited, scope }) => {
      const search = query?.trim().toLowerCase();
      const documents = await client.documents.list({
        folderId: folder_id,
        pinned,
        favorited,
        scope,
      });

      return result({
        documents: search
          ? documents.filter((doc) => doc.title.toLowerCase().includes(search))
          : documents,
      });
    },
  );

  server.registerTool(
    "search_documents",
    {
      description:
        "Search across document titles and Markdown content without joining live rooms. Returns matching line numbers and snippets.",
      inputSchema: {
        query: z.string().min(1).max(200).describe("Case-insensitive search text."),
        folder_id: z.union([folderIdSchema, z.null()]).optional(),
        max_documents: z.number().int().min(1).max(50).optional().default(20),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ query, folder_id, max_documents }) => {
      const documents = await client.documents.list({ folderId: folder_id });
      const needle = query.trim().toLowerCase();
      const hits: Array<{
        id: string;
        title: string;
        folderId: string | null;
        titleMatch: boolean;
        matches: Array<{ line: number; text: string }>;
      }> = [];

      for (const doc of documents.slice(0, max_documents)) {
        const titleMatch = doc.title.toLowerCase().includes(needle);
        const { content } = await client.documents.readContent(doc.id);
        const matches = searchInMarkdown(content, query, 5);

        if (titleMatch || matches.length > 0) {
          hits.push({
            id: doc.id,
            title: doc.title,
            folderId: doc.folderId,
            titleMatch,
            matches,
          });
        }
      }

      return result({ query, results: hits });
    },
  );

  // --- Document & Folder Lifecycle ---

  server.registerTool(
    "create_folder",
    {
      description: "Create a new folder in the workspace.",
      inputSchema: {
        name: z.string().min(1).max(MAX_TITLE_LENGTH),
        parent_id: z.union([folderIdSchema, z.null()]).optional().default(null),
      },
    },
    async ({ name: folderName, parent_id }) => {
      const folder = await client.folders.create(folderName, parent_id ?? null);

      return result({ folder });
    },
  );

  server.registerTool(
    "create_document",
    {
      description: "Create a new Markdown document in the workspace.",
      inputSchema: {
        title: z.string().min(1).max(MAX_TITLE_LENGTH),
        content: z.string().max(MAX_CONTENT_LENGTH).optional().default(""),
        folder_id: z.union([folderIdSchema, z.null()]).optional().default(null),
      },
    },
    async ({ title, content, folder_id }) => {
      const document = await client.documents.create(title, content, folder_id ?? null);

      return result({ document });
    },
  );

  server.registerTool(
    "update_document",
    {
      description: "Update document metadata: rename, move to another folder, pin, or favorite.",
      inputSchema: {
        id: documentIdSchema,
        title: z.string().min(1).max(MAX_TITLE_LENGTH).optional(),
        folder_id: z.union([folderIdSchema, z.null()]).optional(),
        pinned: z.boolean().optional(),
        favorited: z.boolean().optional(),
      },
    },
    async ({ id, title, folder_id, pinned, favorited }) => {
      let document;

      if (title !== undefined) {
        document = await client.documents.rename(id, title);
      }

      if (folder_id !== undefined) {
        document = await client.documents.move(id, folder_id);
      }

      if (pinned !== undefined || favorited !== undefined) {
        document = await client.documents.setState(id, { pinned, favorited });
      }

      return result({ id, updated: true, ...(document ? { document } : {}) });
    },
  );

  server.registerTool(
    "delete_document",
    {
      description: "Permanently delete a document.",
      inputSchema: { id: documentIdSchema },
      annotations: { destructiveHint: true },
    },
    async ({ id }) => {
      sessions.get(id)?.close();
      sessions.delete(id);
      await client.documents.delete(id);

      return result({ id, deleted: true });
    },
  );

  // --- Fine-grained Reading ---

  server.registerTool(
    "read_document",
    {
      description:
        "Read a document's Markdown, a line range, or just its heading outline. Joins the live room by default so the Agent is visible to collaborators; set join=false for a fast HTTP read without joining.",
      inputSchema: {
        id: documentIdSchema,
        start_line: z.number().int().min(1).optional().describe("1-based start line (inclusive)."),
        end_line: z.number().int().min(1).optional().describe("1-based end line (inclusive)."),
        outline_only: z
          .boolean()
          .optional()
          .default(false)
          .describe("When true, return only the heading outline and total line count."),
        join: z
          .boolean()
          .optional()
          .default(true)
          .describe("When false, read via HTTP without joining the live collaboration room."),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ id, start_line, end_line, outline_only, join }) => {
      const activeSession = sessions.get(id)?.active ? sessions.get(id) : undefined;
      const session = join ? sessionFor(id) : activeSession;
      const markdown = session
        ? await session.read()
        : (await client.documents.readContent(id)).content;

      if (outline_only) {
        return result({
          id,
          totalLines: markdown.split(/\r?\n/).length,
          outline: extractOutline(markdown),
        });
      }

      if (start_line !== undefined || end_line !== undefined) {
        const slice = readLines(markdown, start_line, end_line);

        return result({
          id,
          markdown: slice.content,
          startLine: slice.startLine,
          endLine: slice.endLine,
          totalLines: slice.totalLines,
        });
      }

      return result({ id, markdown });
    },
  );

  // --- Live Collaborative Editing ---

  const editItemSchema = z.object({
    expected: z.string().max(MAX_CONTENT_LENGTH),
    replacement: z.string().max(MAX_CONTENT_LENGTH),
  });

  server.registerTool(
    "edit_document",
    {
      description:
        "Replace one or more unique exact excerpts in a live document as an online Agent collaborator. Provide either (expected + replacement) or a batch edits array. Read first, use the shortest unambiguous excerpt, and re-read on conflict.",
      inputSchema: {
        id: documentIdSchema,
        expected: z.string().max(MAX_CONTENT_LENGTH).optional(),
        replacement: z.string().max(MAX_CONTENT_LENGTH).optional(),
        edits: z
          .array(editItemSchema)
          .min(1)
          .max(50)
          .optional()
          .describe("Sequential batch of exact excerpt replacements."),
        preview_ms: z
          .number()
          .int()
          .min(0)
          .max(2000)
          .optional()
          .describe(
            "How long to highlight the target selection before applying each edit. Defaults to 300 ms; 0 skips preview.",
          ),
      },
    },
    async ({ id, expected, replacement, edits, preview_ms }) => {
      const batch =
        edits ??
        (expected !== undefined && replacement !== undefined ? [{ expected, replacement }] : null);

      if (!batch) {
        throw new Error("Provide either 'edits' or both 'expected' and 'replacement'.");
      }

      await sessionFor(id).editBatch(batch, preview_ms);

      return result({ id, applied: batch.length });
    },
  );

  server.registerTool(
    "close_document",
    {
      description: "Leave the live document room and remove the Agent from online members.",
      inputSchema: { id: documentIdSchema },
    },
    async ({ id }) => {
      sessions.get(id)?.close();
      sessions.delete(id);

      return result({ id, closed: true });
    },
  );

  // --- Comments & Mentions ---

  server.registerTool(
    "list_comment_inbox",
    {
      description: "List recent @mentions and comment replies across the workspace.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      const items = await client.documents.commentInbox();

      return result({ items });
    },
  );

  server.registerTool(
    "list_comments",
    {
      description: "List comment threads in a document, including anchored line numbers and quotes.",
      inputSchema: {
        id: documentIdSchema,
        include_resolved: z.boolean().optional().default(false),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ id, include_resolved }) => {
      const threads = await sessionFor(id).listComments(include_resolved);

      return result({ id, threads });
    },
  );

  server.registerTool(
    "create_comment",
    {
      description:
        "Create a new comment thread on a document, optionally anchored to a unique exact excerpt.",
      inputSchema: {
        id: documentIdSchema,
        body: z.string().min(1).max(MAX_COMMENT_LENGTH),
        excerpt: z
          .string()
          .max(500)
          .optional()
          .describe("Optional unique excerpt in the document to anchor this comment."),
      },
    },
    async ({ id, body, excerpt }) => {
      const threadId = await sessionFor(id).createComment(body, excerpt);

      return result({ id, threadId });
    },
  );

  server.registerTool(
    "reply_comment",
    {
      description: "Reply to an existing unresolved comment thread.",
      inputSchema: {
        id: documentIdSchema,
        thread_id: z.string().min(1).max(80),
        body: z.string().min(1).max(MAX_COMMENT_LENGTH),
      },
    },
    async ({ id, thread_id, body }) => {
      await sessionFor(id).replyComment(thread_id, body);

      return result({ id, threadId: thread_id, replied: true });
    },
  );

  server.registerTool(
    "resolve_comment",
    {
      description: "Resolve or reopen a comment thread.",
      inputSchema: {
        id: documentIdSchema,
        thread_id: z.string().min(1).max(80),
        resolved: z.boolean().optional().default(true),
      },
    },
    async ({ id, thread_id, resolved }) => {
      await sessionFor(id).setCommentResolved(thread_id, resolved);

      return result({ id, threadId: thread_id, resolved });
    },
  );

  // --- Versions ---

  server.registerTool(
    "list_versions",
    {
      description: "List saved version checkpoints of a document.",
      inputSchema: { id: documentIdSchema },
      annotations: { readOnlyHint: true },
    },
    async ({ id }) => {
      const versions = await client.versions.list(id);

      return result({ id, versions });
    },
  );

  server.registerTool(
    "create_version",
    {
      description: "Save a named manual version checkpoint of a document.",
      inputSchema: {
        id: documentIdSchema,
        label: z.string().max(120).optional(),
      },
    },
    async ({ id, label }) => {
      const version = await client.versions.create(id, label);

      return result({ id, version });
    },
  );

  server.server.onclose = () => {
    for (const session of sessions.values()) session.close();
    sessions.clear();
  };

  return server;
}
