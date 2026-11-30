import { resolve } from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The dev server stands in for the Recyclarr server's UI hosting: API calls stay same-origin,
  // so the session cookie works as it does in production. RECYCLARR_SERVER_URL is the server the
  // CLI targets; following it lets a sandbox server (mise run sandbox) back its own dev server.
  server: {
    proxy: {
      "/api": process.env.RECYCLARR_SERVER_URL || "http://localhost:7982",
    },
  },
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
})
