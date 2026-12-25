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

// Runs the stories tagged "touch" again in a browser with a touch screen, where controls grow
const touchProject = {
  extends: true,
  plugins: [
    storybookTest({ configDir: ".storybook", tags: { include: ["touch"] } }),
  ],
  test: {
    name: "storybook-touch",
    browser: {
      enabled: true,
      headless: true,
      provider: playwright({
        contextOptions: { hasTouch: true, isMobile: true },
      }),
      instances: [{ browser: "chromium" as const }],
    },
  },
}

// Every story runs in both themes, so a contrast problem in either one fails the run
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      projects: [
        storybookProject("dark"),
        storybookProject("light"),
        touchProject,
      ],
    },
  })
)
