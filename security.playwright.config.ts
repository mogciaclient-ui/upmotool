import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "csp.spec.ts",
  reporter: "list",
  preserveOutput: "never",
  use: {
    baseURL: "http://127.0.0.1:35271",
    browserName: "chromium",
    launchOptions: process.env.UPMO_CHROMIUM_PATH
      ? { executablePath: process.env.UPMO_CHROMIUM_PATH }
      : {},
  },
  webServer: {
    command:
      "UPMO_APP_ORIGIN=http://127.0.0.1:35271 UPMO_MODE=live UPMO_AI_ENABLED=0 OPENAI_API_KEY= UPMO_KAGIMO_ENABLED=0 UPMO_SUPABASE_URL= UPMO_SUPABASE_PUBLISHABLE_KEY= UPMO_SESSION_KEY= npm start -- --hostname 127.0.0.1 --port 35271",
    url: "http://127.0.0.1:35271",
    reuseExistingServer: false,
  },
});
