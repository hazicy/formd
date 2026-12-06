import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createFormdMcpServer } from "./server";

const baseUrl = new URL(process.env.FORMD_API_URL || "http://localhost:3001");
if (!["http:", "https:"].includes(baseUrl.protocol))
  throw new Error("FORMD_API_URL must use HTTP or HTTPS.");

const server = createFormdMcpServer({
  baseUrl: baseUrl.href,
  token: process.env.FORMD_API_TOKEN?.trim(),
  agentName: process.env.FORMD_AGENT_NAME,
});

await server.connect(new StdioServerTransport());
process.stdin.once("end", () => void server.close());
