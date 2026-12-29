import { defineConfig } from "@neon/config/v1";

// Only pass API runtime settings. Neon injects its own branch-specific
// DATABASE_URL. The local development database stays local.
const env = {
  NODE_ENV: "production",
  CLIENT_URL: "https://axeform.axemoth.com",
  GOOGLE_OAUTH_REDIRECT_URI: "https://axeform.axemoth.com/auth/callback/google",
  GOOGLE_OAUTH_CLIENT_ID: process.env.GOOGLE_OAUTH_CLIENT_ID!,
  GOOGLE_OAUTH_CLIENT_SECRET: process.env.GOOGLE_OAUTH_CLIENT_SECRET!,
  SMTP_HOST: process.env.SMTP_HOST!,
  SMTP_PORT: process.env.SMTP_PORT!,
  SMTP_USER: process.env.SMTP_USER!,
  SMTP_PASS: process.env.SMTP_PASS!,
  SMTP_FROM: process.env.SMTP_FROM!,
  AI_PROVIDER: process.env.AI_PROVIDER!,
  OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY!,
  OPENROUTER_MODEL: process.env.OPENROUTER_MODEL!,
  GEMINI_API_KEY: process.env.GEMINI_API_KEY!,
  GEMINI_MODEL: process.env.GEMINI_MODEL!,
  AI_DAILY_LIMIT: process.env.AI_DAILY_LIMIT!,
  AI_TIMEOUT_MS: process.env.AI_TIMEOUT_MS!,
  AI_SUITE_TIMEOUT_MS: process.env.AI_SUITE_TIMEOUT_MS || "120000",
};
for (const [name, value] of Object.entries(env)) {
  if (!value) throw new Error("Missing production setting " + name);
}

export default defineConfig({
  functions: {
    axeform: {
      name: "AxeForm API",
      source: "apps/api/src/neon.ts",
      env,
    },
  },
});
