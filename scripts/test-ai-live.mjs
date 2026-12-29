import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(path.join(root, "packages/database/package.json"));
const env = {
  ...process.env,
  ...require("dotenv").parse(fs.readFileSync(path.join(root, ".env"))),
};
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(env.DATABASE_URL).hostname))
  throw new Error("Live smoke test requires local PostgreSQL");
if (!env.OPENROUTER_API_KEY) throw new Error("OpenRouter key is not configured");
env.AI_PROVIDER = "openrouter";
env.OPENROUTER_MODEL = "nvidia/nemotron-3.5-super-vl:free";
env.AI_DAILY_LIMIT = "3";
const loader = pathToFileURL(path.join(root, "apps/api/node_modules/tsx/dist/loader.mjs")).href;
const result = spawnSync(
  process.execPath,
  ["--import", loader, path.join(root, "packages/trpc/server/ai.live.ts")],
  { cwd: root, env, stdio: "inherit" },
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
