import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/server/index.ts", "src/server/cron.ts"],
  format: ["esm"],
  target: "node22",
  outDir: "dist",
  clean: true,
  splitting: false,
  sourcemap: true,
  dts: false,
  external: ["mysql2"],
});