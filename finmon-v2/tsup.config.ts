import { defineConfig } from "tsup";

export default defineConfig({
  entry: { server: "src/server/index.ts", cron: "src/server/cron.ts" },
  format: ["esm"],
  target: "node22",
  outDir: "dist",
  clean: false,
  splitting: false,
  sourcemap: true,
  dts: false,
  external: ["mysql2"],
});