import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(path.join(root, "packages/database/package.json"));
const envFile = path.join(root, ".env");
const env = {
  ...process.env,
  ...(fs.existsSync(envFile) ? require("dotenv").parse(fs.readFileSync(envFile)) : {}),
};
const target = new URL(env.DATABASE_URL || "http://missing");
if (!["localhost", "127.0.0.1", "[::1]"].includes(target.hostname))
  throw new Error("AI integration checks require a local preview database.");
const loader = pathToFileURL(path.join(root, "apps/api/node_modules/tsx/dist/loader.mjs")).href;
const result = spawnSync(
  process.execPath,
  [
    "--import",
    loader,
    "--test",
    path.join(root, "packages/trpc/server/ai.integration.test.ts"),
    path.join(root, "packages/trpc/server/organization.integration.test.ts"),
  ],
  { cwd: root, env, stdio: "inherit" },
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
