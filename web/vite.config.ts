import { resolve } from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, normalizePath, type Plugin } from "vite"

const tailwindEntry = normalizePath(
  resolve(import.meta.dirname, "src/index.css")
)

/**
 * Tailwind's dev server regenerates the stylesheet only when a file it already scanned changes;
 * it asks Vite to watch a glob for new files, but Vite matches watched files by exact path. A new
 * file's classes stayed missing until another source file changed. Storybook hit this most: it
 * imports a new story file itself, so no scanned file changes and the styles stayed stale until a
 * restart. Vite declined to match globs and left the fix to Tailwind
 * (https://github.com/vitejs/vite/issues/18552). Remove this once `@tailwindcss/vite` regenerates
 * on new files by itself.
 */
function regenerateTailwindOnNewFile(): Plugin {
  return {
    name: "regenerate-tailwind-on-new-file",
    apply: "serve",
    hotUpdate({ type, modules }) {
      if (type !== "create") return
      const stylesheets =
        this.environment.moduleGraph.getModulesByFile(tailwindEntry)
      if (!stylesheets) return
      return [...modules, ...stylesheets]
    },
  }
}

const serverUrl = process.env.RECYCLARR_SERVER_URL || "http://localhost:7982"

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), regenerateTailwindOnNewFile()],
  // The dev server stands in for the Recyclarr server's UI hosting: API calls stay same-origin,
  // so the session cookie works as it does in production. RECYCLARR_SERVER_URL is the server the
  // CLI targets; following it lets a sandbox server (mise run sandbox) back its own dev server.
  // The OIDC callback lives outside /api, so it needs its own entry.
  server: {
    proxy: {
      "/api": serverUrl,
      "/auth/oidc/callback": serverUrl,
    },
  },
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
})
