import { defineConfig } from "vitest/config";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  publicDir: "../.local/8545/public",
  plugins: [react(), tailwindcss()],
  css: { postcss: { plugins: [] } },
  build: {
    rollupOptions: { output: { manualChunks: { ethereum: ["ethers"] } } },
  },
  test: { environment: "jsdom", include: ["tests/**/*.test.tsx"] },
});
