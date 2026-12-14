import type { NextConfig } from "next";
const config: NextConfig = {
  devIndicators: false,
  serverExternalPackages: ["pdf-parse", "pdfjs-dist", "@napi-rs/canvas"],
  outputFileTracingIncludes: {
    "/api/local/document-preview": [
      "./lib/server/pdf-worker.mjs",
      "./lib/server/docx-worker.mjs",
      "./lib/server/docx-text.mjs",
      "./node_modules/fflate/**/*",
      "./node_modules/saxes/**/*",
      "./node_modules/xmlchars/**/*",
      "./node_modules/pdf-parse/package.json",
      "./node_modules/pdfjs-dist/package.json",
      "./node_modules/pdf-parse/dist/**/*",
      "./node_modules/pdfjs-dist/legacy/build/**/*",
      "./node_modules/@napi-rs/canvas*/**/*",
    ],
    "/api/files/**": [
      "./lib/server/pdf-worker.mjs",
      "./lib/server/docx-worker.mjs",
      "./lib/server/docx-text.mjs",
      "./node_modules/fflate/**/*",
      "./node_modules/saxes/**/*",
      "./node_modules/xmlchars/**/*",
      "./node_modules/pdf-parse/package.json",
      "./node_modules/pdfjs-dist/package.json",
      "./node_modules/pdf-parse/dist/**/*",
      "./node_modules/pdfjs-dist/legacy/build/**/*",
      "./node_modules/@napi-rs/canvas*/**/*",
    ],
    "/api/uploads": [
      "./lib/server/pdf-worker.mjs",
      "./lib/server/docx-worker.mjs",
      "./lib/server/docx-text.mjs",
      "./node_modules/fflate/**/*",
      "./node_modules/saxes/**/*",
      "./node_modules/xmlchars/**/*",
      "./node_modules/pdf-parse/package.json",
      "./node_modules/pdfjs-dist/package.json",
      "./node_modules/pdf-parse/dist/**/*",
      "./node_modules/pdfjs-dist/legacy/build/**/*",
      "./node_modules/@napi-rs/canvas*/**/*",
    ],
  },
  agentRules: false,
  experimental: { agentUpgrade: false },
  distDir: process.env.UPMO_DIST_DIR ?? ".next",
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};
export default config;
