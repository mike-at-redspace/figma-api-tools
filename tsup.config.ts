import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/cli.ts"],
  format: ["esm"],
  outDir: "dist",
  clean: true,
  sourcemap: true,
  target: "node18",
  // Path aliases from tsconfig.json (@/* -> src/*) are resolved by tsup automatically
});
