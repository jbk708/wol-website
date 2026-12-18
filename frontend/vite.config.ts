import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

const API_URL = `http://127.0.0.1:${process.env.API_PORT ?? "8000"}`;

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: Object.fromEntries(
      [
        "/api",
        "/robots.txt",
        "/llms.txt",
        "/llms-full.txt",
        "/sitemap.xml",
        "/sitemaps/",
        "^/.*\\.md$",
      ].map((path) => [path, API_URL]),
    ),
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
  },
});
