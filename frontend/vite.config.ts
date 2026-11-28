import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [tailwindcss(), react()],
  server: {
    port: 3000,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:19440",
        changeOrigin: true,
        ws: true,
      },
      "/jmap": {
        target: "http://127.0.0.1:12080",
        changeOrigin: true,
      },
      "/dav": {
        target: "http://127.0.0.1:12080",
        changeOrigin: true,
      },
      "/ws": {
        target: "http://127.0.0.1:12080",
        changeOrigin: true,
        ws: true,
      },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
  },
  build: {
    outDir: "dist",
    chunkSizeWarningLimit: 1200,
  },
});
