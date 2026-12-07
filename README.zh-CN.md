<p align="center">
  <img src="apps/web/public/formd.svg" alt="Formd Logo" width="88" height="88" />
</p>

<h1 align="center">Formd</h1>

<p align="center">
  <strong>为人与 AI Agent 打造的跨端实时协作 Markdown 工作空间</strong><br />
  Web · VS Code · Mobile (Expo) · MCP Agent — 共享同一份 Yjs 实时文档流
</p>

<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong>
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

## 为什么选择 Formd？

大多数文档工具只为浏览器里的人类设计。**Formd 从底层协议开始，就把 Web、VS Code、移动端与 AI Agent 视为平等的一等协作者**：

- **实时协作与在线感知**：基于 Yjs CRDT 与 WebSocket，多端并发编辑零冲突；实时显示协作者光标、选区与跟随意图。
- **AI Agent 一等公民（MCP）**：通过标准 MCP 协议暴露 17 个细粒度工具——Agent 不仅能按大纲/行号精准读文档、带选区高亮预览地批量改稿，还能查 `@mention` 收件箱、在正文旁发起/回复/解决评论，并由长效 `fmd_` API 令牌安全鉴权。
- **全端离线持久化**：`@formd/client` 统一封装离线缓存（Web IndexedDB / Mobile AsyncStorage / VS Code 本地存储），断网秒开、照常编辑，恢复连接后自动 CRDT 增量合并。
- **实时全文搜索**：服务端 `/api/search` 直接检索实时 Yjs 正文与标题，支持多词与中英文混合搜索、权重排序与行级摘录，Web 与 MCP 共享同一入口。
- **完整文档工作流**：嵌套文件夹、置顶/收藏、锚定评论与 `@mention` 收件箱、协作者角色权限（`owner` / `editor` / `viewer`）、只读公开分享链接、自动与手动版本历史回滚。

---

## 多端体验

| 客户端        | 定位与亮点                                                                              | 目录                         |
| ------------- | --------------------------------------------------------------------------------------- | ---------------------------- |
| **Web**       | React + CodeMirror 6，单栏实时编辑、评论收件箱、分享与版本管理、一键生成 Agent MCP 配置 | [`apps/web`](apps/web)       |
| **VS Code**   | 原生 `formd:` 虚拟文件系统，无需保存即实时同步、增量撤销、远端光标与成员跟随            | [`apps/vscode`](apps/vscode) |
| **Mobile**    | Expo / React Native（iOS & Android），原生导航、离线缓存、移动端编辑与预览              | [`apps/mobile`](apps/mobile) |
| **MCP Agent** | 标准 stdio MCP 服务，17 个协作工具（发现/检索/大纲与按行读/批量编辑/评论/版本）         | [`apps/mcp`](apps/mcp)       |

---

## AI Agent 接入（MCP）

1. 在 Web 端左下角点击 **钥匙图标（Agent 令牌）**，创建一枚长效 `fmd_` 令牌。
2. 点击 **「复制 MCP 配置」**，粘贴到 Claude Code、Cursor 或任意支持 stdio MCP 的客户端：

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

**内置 MCP 工具一览**：

- **发现与检索**：`list_folders` · `list_documents` · `search_documents`
- **生命周期**：`create_folder` · `create_document` · `update_document` · `delete_document`
- **细粒度阅读**：`read_document`（支持 `outline_only`、`start_line`/`end_line`、`join: false` 纯 HTTP 快读）
- **实时协作编辑**：`edit_document`（支持单处或 `edits` 批量替换 + 选区高亮预览 + 冲突保护）· `close_document`
- **评论与提及**：`list_comment_inbox` · `list_comments` · `create_comment` · `reply_comment` · `resolve_comment`
- **版本快照**：`list_versions` · `create_version`

---

## 架构概览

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
  server/       Hono HTTP API、WebSocket 协作房间、全文搜索、Better Auth、Drizzle + PostgreSQL
  mcp/          独立 stdio MCP 服务，面向 AI Agent 协作
  web/          Vite + React + CodeMirror 6 Web 客户端
  vscode/       VS Code 扩展（虚拟文件系统、在线成员与跟随、评论同步）
  mobile/       Expo / React Native 移动端
packages/
  shared/       共享领域类型、输入校验、Yjs 评论与选区协议
  client/       FormdApi HTTP 客户端、DocumentSession 实时会话、DocumentPersistence 离线接口
  yjs-vscode/   VS Code 编辑器与 Y.Text 的增量双向绑定
```

---

## 快速开始

### 环境要求

- **Node.js** >= 22.12
- **pnpm** 12.x
- **PostgreSQL** 15+

### 本地运行

```bash
# 1. 安装依赖
pnpm install --frozen-lockfile

# 2. 配置服务端环境变量（参考 apps/server/.env.example）
cp apps/server/.env.example apps/server/.env
# 编辑 apps/server/.env，填入 DATABASE_URL

# 3. 推送数据库表结构
pnpm --filter @formd/server run db:push

# 4. 同时启动服务端（:3001）与 Web 端（:5173）
pnpm run dev
```

打开 <http://localhost:5173> 即可开始使用。

---

## 部署

### Web（Vercel 一键部署）

仓库根目录已内置 [`vercel.json`](vercel.json)，直接将仓库导入 Vercel，无需修改 Root Directory，只需配置一个环境变量：

| 变量名         | 示例值                       | 说明                                  |
| -------------- | ---------------------------- | ------------------------------------- |
| `VITE_API_URL` | `https://api.yourdomain.com` | 自部署 Formd Server 的公网 HTTPS 地址 |

### Server（自部署）

构建并启动 `@formd/server`：

```bash
pnpm --filter @formd/server run build
node apps/server/dist/index.js
```

生产环境所需环境变量：

| 变量名               | 说明                                                             |
| -------------------- | ---------------------------------------------------------------- |
| `NODE_ENV`           | 设为 `production`（自动启用跨站 `SameSite=None; Secure` Cookie） |
| `DATABASE_URL`       | PostgreSQL 连接串                                                |
| `BETTER_AUTH_SECRET` | 至少 32 字节的随机密钥                                           |
| `BETTER_AUTH_URL`    | 服务端公网 HTTPS 地址（如 `https://api.yourdomain.com`）         |
| `ALLOWED_ORIGINS`    | 允许跨域的前端域名，逗号分隔（如 `https://formd.vercel.app`）    |

---

## 开发与校验

```bash
pnpm run lint        # oxlint 代码与空行风格检查
pnpm run typecheck   # 全仓库 TypeScript 类型检查
pnpm run build       # 构建 Server、Web 与 VS Code 扩展
pnpm test            # 运行单元与服务端集成测试
pnpm run test:e2e    # Playwright 端到端测试
```

---

## License

[MIT](LICENSE)
