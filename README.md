<p align="center">
  <img src="apps/web/public/formd.svg" alt="Formd Logo" width="88" height="88" />
</p>

<h1 align="center">Formd</h1>

<p align="center">
  <strong>A real-time collaborative Markdown workspace built for humans and AI agents.</strong><br />
  Web · VS Code · Mobile (Expo) · MCP Agent — unified on one Yjs document stream.
</p>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-6.0-3178C6?logo=typescript&logoColor=white" />
  <img alt="Yjs CRDT" src="https://img.shields.io/badge/Sync-Yjs%20CRDT-10B981" />
  <img alt="MCP Ready" src="https://img.shields.io/badge/AI-MCP%20First--Class-7C3AED" />
  <img alt="License" src="https://img.shields.io/badge/License-MIT-slate" />
</p>

<p align="center">
  <img src="docs/assets/hero-workspace.svg" alt="Formd Collaborative Workspace Preview" width="100%" />
</p>

---

## Why Formd?

Most document tools treat AI as an afterthought bolted onto a browser editor. **Formd treats Web, VS Code, Mobile, and AI Agents as equal first-class collaborators from the protocol up**:

- **Real-time CRDT Collaboration & Presence**: Powered by Yjs and WebSockets for conflict-free concurrent editing, live remote cursors, selections, and follow mode.
- **First-Class AI Agents (MCP)**: Ships a dedicated Model Context Protocol (MCP) server with 17 fine-grained tools — agents can inspect outlines, read line ranges, apply batched excerpt edits with live selection previews, check `@mention` inboxes, and participate in anchored comment threads using scoped `fmd_` API tokens.
- **Cross-Platform Offline Persistence**: `@formd/client` provides a unified `DocumentPersistence` layer (IndexedDB on Web, AsyncStorage on Mobile, local storage in VS Code) so documents open instantly offline and merge cleanly on reconnect.
- **Live Full-Text Search**: A single `/api/search` endpoint queries live Yjs content and titles with multi-term and CJK support, relevance ranking, and line snippets — shared across Web and MCP.
- **Complete Document Workflow**: Nested folders, pin/favorite, anchored comment threads & `@mention` inbox, role-based access (`owner` / `editor` / `viewer`), public read-only share links, and automatic/manual version history with live restore.

---

## Clients

| Client        | Highlights                                                                                                                         | Path                         |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| **Web**       | React + CodeMirror 6 editor, full-text search, comments inbox, sharing, version history, one-click Agent MCP config                | [`apps/web`](apps/web)       |
| **VS Code**   | Native `formd:` virtual filesystem, instant keystroke sync without saving, incremental undo, remote cursors & follow mode          | [`apps/vscode`](apps/vscode) |
| **Mobile**    | Expo / React Native (iOS & Android), native navigation, offline cache, mobile editing & preview                                    | [`apps/mobile`](apps/mobile) |
| **MCP Agent** | Standard stdio MCP server with 17 collaborative tools for discovery, fine-grained reading, batched editing, comments, and versions | [`apps/mcp`](apps/mcp)       |

---

## Connect an AI Agent (MCP)

1. In the Web app, click the **Key icon (Agent Tokens)** in the bottom-left sidebar and create a named `fmd_` token.
2. Click **Copy MCP Config** and paste it into Claude Code, Cursor, or any stdio MCP host:

```json
{
  "mcpServers": {
    "formd": {
      "command": "pnpm",
      "args": ["--filter", "@formd/mcp", "start"],
      "env": {
        "FORMD_API_URL": "https://api.yourdomain.com",
        "FORMD_API_TOKEN": "fmd_xxxxxxxxxxxxxxxx",
        "FORMD_AGENT_NAME": "Claude Agent"
      }
    }
  }
}
```

**Built-in MCP Tools**:

- **Discovery & Search**: `list_folders` · `list_documents` · `search_documents`
- **Lifecycle**: `create_folder` · `create_document` · `update_document` · `delete_document`
- **Fine-Grained Reading**: `read_document` (`outline_only`, `start_line`/`end_line`, or `join: false` fast HTTP read)
- **Live Editing**: `edit_document` (single or batched `edits` with live selection preview & conflict protection) · `close_document`
- **Comments & Mentions**: `list_comment_inbox` · `list_comments` · `create_comment` · `reply_comment` · `resolve_comment`
- **Versions**: `list_versions` · `create_version`

---

## Architecture

```mermaid
flowchart LR
  Web["Web (React + CodeMirror)"] -->|HTTP / WS| Server["Formd Server (Hono + Yjs)"]
  VSCode["VS Code Extension"] -->|HTTP / WS| Server
  Mobile["Mobile (Expo)"] -->|HTTP / WS| Server
  MCP["MCP Agent (stdio)"] -->|HTTP / WS + fmd_ Token| Server
  Server --> PG[("PostgreSQL + Drizzle ORM")]
```

```text
apps/
  server/       Hono HTTP API, WebSocket rooms, full-text search, Better Auth, Drizzle + PostgreSQL
  mcp/          Standalone stdio MCP server for AI agents
  web/          Vite + React + CodeMirror 6 web client
  vscode/       VS Code extension (virtual filesystem, presence & follow, comments sync)
  mobile/       Expo / React Native mobile app
packages/
  shared/       Shared domain types, validation, Yjs comments & relative selection protocol
  client/       FormdApi HTTP client, DocumentSession realtime sync, DocumentPersistence offline layer
  yjs-vscode/   Incremental two-way binding between VS Code editor and Y.Text
```

---

## Quick Start

### Prerequisites

- **Node.js** >= 22.12
- **pnpm** 12.x
- **PostgreSQL** 15+

### Local Development

```bash
# 1. Install dependencies
pnpm install --frozen-lockfile

# 2. Configure server environment (see apps/server/.env.example)
cp apps/server/.env.example apps/server/.env
# Edit apps/server/.env and set DATABASE_URL

# 3. Push database schema
pnpm --filter @formd/server run db:push

# 4. Start server (:3001) and web app (:5173)
pnpm run dev
```

Open <http://localhost:5173> to get started.

---

## Deployment

### Web (Vercel)

The repository includes a root [`vercel.json`](vercel.json) configured for the pnpm monorepo. Import the repo into Vercel (no Root Directory change needed) and set:

| Variable       | Example                      | Description                                       |
| -------------- | ---------------------------- | ------------------------------------------------- |
| `VITE_API_URL` | `https://api.yourdomain.com` | Public HTTPS URL of your self-hosted Formd server |

### Server (Self-Hosted)

Build and run `@formd/server`:

```bash
pnpm --filter @formd/server run build
node apps/server/dist/index.js
```

Required production environment variables:

| Variable             | Description                                                                |
| -------------------- | -------------------------------------------------------------------------- |
| `NODE_ENV`           | Set to `production` (enables cross-site `SameSite=None; Secure` cookies)   |
| `DATABASE_URL`       | PostgreSQL connection string                                               |
| `BETTER_AUTH_SECRET` | Random secret (at least 32 bytes)                                          |
| `BETTER_AUTH_URL`    | Public HTTPS URL of the server (e.g. `https://api.yourdomain.com`)         |
| `ALLOWED_ORIGINS`    | Comma-separated allowed frontend origins (e.g. `https://formd.vercel.app`) |

---

## Verification

```bash
pnpm run lint        # oxlint code & blank-line rules
pnpm run typecheck   # TypeScript typecheck across all packages
pnpm run build       # Build server, web, and VS Code extension
pnpm test            # Unit and server integration tests
pnpm run test:e2e    # Playwright end-to-end tests
```

---

## License

[MIT](LICENSE)
