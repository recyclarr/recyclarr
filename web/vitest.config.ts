import { storybookTest } from "@storybook/addon-vitest/vitest-plugin"
import { playwright } from "@vitest/browser-playwright"
import { defineConfig, mergeConfig } from "vitest/config"

import viteConfig from "./vite.config.ts"

// Runs every story in one theme as a test in headless Chromium: render, play function,
// accessibility check
function storybookProject(theme: "light" | "dark") {
  return {
    extends: true,
    plugins: [
      storybookTest({ configDir: ".storybook", initialGlobals: { theme } }),
    ],
    test: {
      name: `storybook-${theme}`,
      browser: {
        enabled: true,
        headless: true,
        provider: playwright(),
        instances: [{ browser: "chromium" as const }],
      },
    },
  }
}

// Every story runs in both themes, so a contrast problem in either one fails the run
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      projects: [storybookProject("dark"), storybookProject("light")],
    },
  })
)
