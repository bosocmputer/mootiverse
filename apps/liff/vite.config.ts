import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  envDir: "../..",
  plugins: [react(), tailwindcss()],
  server: {
    host: "127.0.0.1",
    port: 4101,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:4100",
        changeOrigin: true
      }
    }
  }
});
