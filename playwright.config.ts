import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  use: {
    browserName: "chromium",
    launchOptions: process.env.UPMO_CHROMIUM_PATH
      ? { executablePath: process.env.UPMO_CHROMIUM_PATH }
      : {},
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "demo",
      testMatch: "**/workspace.spec.ts",
      use: { baseURL: "http://127.0.0.1:3212" },
    },
    {
      name: "connected",
      testMatch: "**/connected.spec.ts",
      use: { baseURL: "http://127.0.0.1:3211" },
    },
  ],
  webServer: [
    {
      command:
        "UPMO_AI_ENABLED=0 OPENAI_API_KEY= UPMO_MODE=demo UPMO_SUPABASE_URL= UPMO_SUPABASE_PUBLISHABLE_KEY= UPMO_SESSION_KEY= UPMO_DIST_DIR=.next-demo-test npm run dev -- --hostname 127.0.0.1 --port 3212",
      url: "http://127.0.0.1:3212",
      reuseExistingServer: true,
    },
    {
      command:
        "UPMO_AI_ENABLED=0 OPENAI_API_KEY= UPMO_SUPABASE_URL= UPMO_SUPABASE_PUBLISHABLE_KEY= UPMO_SESSION_KEY= UPMO_KAGIMO_ENABLED=0 UPMO_MODE=live UPMO_DIST_DIR=.next-live-test npm run dev -- --hostname 127.0.0.1 --port 3211",
      url: "http://127.0.0.1:3211",
      reuseExistingServer: true,
    },
  ],
  reporter: "list",
});
