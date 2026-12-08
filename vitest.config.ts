import path from "node:path";
import { defineConfig } from "vitest/config";

/**
 * Unit tests cover the pure logic in lib/. They run in plain Node with no
 * DOM and no network: the GitHub client is mocked, and nothing here calls
 * the AI provider.
 */
export default defineConfig({
  resolve: {
    // Mirror the "@/..." path alias from tsconfig.json.
    alias: { "@": path.resolve(__dirname) },
  },
  test: {
    environment: "node",
    include: ["lib/**/*.test.ts"],
  },
});
