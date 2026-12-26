/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

const apiOrigin = process.env.FINMON_API_ORIGIN ?? "http://127.0.0.1:3000";

export default defineConfig({
  root: ".",
  publicDir: "public",
  plugins: [react()],
  resolve: {
    alias: {
      "@web": path.resolve(__dirname, "src/web"),
      "@core": path.resolve(__dirname, "src/core"),
    },
  },
  build: {
    outDir: "dist/web",
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    proxy: { "/api": apiOrigin },
  },
  test: {
    environment: "jsdom",
    setupFiles: "./src/web/test-setup.ts",
    include: ["src/web/**/*.test.tsx", "tests/**/*.test.ts"],
    env: {
      DATABASE_URL: "mysql://localhost:3306/finmon_test",
      BETTER_AUTH_SECRET: "01234567890123456789012345678901",
      BETTER_AUTH_URL: "http://127.0.0.1:3000",
      ADMIN_EMAIL: "admin@example.com",
    },
  },
});