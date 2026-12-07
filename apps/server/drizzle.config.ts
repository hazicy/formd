import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { defineConfig } from "drizzle-kit";

if (existsSync(".env")) loadEnvFile(".env");
const { DATABASE_URL } = process.env;
if (!DATABASE_URL) throw new Error("请设置 DATABASE_URL");

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/storage/schema.ts",
  dbCredentials: { url: DATABASE_URL },
  tablesFilter: [
    "user",
    "session",
    "account",
    "verification",
    "folders",
    "documents",
    "document_comment_threads",
    "user_document_states",
    "document_members",
    "document_public_shares",
    "document_versions",
    "api_tokens",
  ],
  strict: true,
});
