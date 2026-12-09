/**
 * Captures the web UI screenshots used in the README and the wiki, as PNG files in the folder
 * given as the first argument. Run through `mise run screenshots`, which builds the catalog first
 * and converts the PNG files to WebP.
 *
 * Shots come from a static Storybook build (`storybook-static/`) with each story's mocked API
 * data, so every run shows the same fake instances. The build is served over HTTP because the mock
 * API runs in a service worker, which browsers do not register for `file://` pages.
 */
import { readFile } from "node:fs/promises"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { extname, join, normalize } from "node:path"

import { chromium, type Page } from "playwright"

interface Shot {
  name: string
  storyId: string
  viewport: { width: number; height: number }
  deviceScaleFactor: number
  /** Brings the story to the state to capture, once it has rendered. */
  prepare: (page: Page) => Promise<void>
}

// Narrow enough that text stays readable when a README or docs column scales the image down
const DESKTOP = { width: 1000, height: 640 }
const PHONE = { width: 390, height: 844 }

/** The Overview story's last row, shown once the instance list has loaded. */
const overviewLoaded = (page: Page) =>
  page.getByText("radarr-new").first().waitFor()

const SHOTS: Shot[] = [
  {
    name: "overview-desktop",
    storyId: "pages-overview-page--default",
    viewport: DESKTOP,
    deviceScaleFactor: 2,
    prepare: overviewLoaded,
  },
  {
    name: "instance-form-desktop",
    storyId: "pages-instances-instances-page--default",
    viewport: DESKTOP,
    deviceScaleFactor: 2,
    prepare: async (page) => {
      await page.getByRole("button", { name: "View sonarr-main" }).waitFor()
      await page.getByRole("button", { name: "Add instance" }).click()
      const panel = page.getByRole("dialog")
      await panel.getByLabel("Name", { exact: true }).fill("sonarr-anime")
      await panel.getByLabel("Service").click()
      await page.getByRole("option", { name: "Sonarr" }).click()
      await panel.getByLabel("Base URL").fill("http://sonarr-anime:8989")
      const apiKey = panel.getByLabel("API key", { exact: true })
      await apiKey.fill("2f9c4e7a1b8d4c3e9f6a5b0d7c1e8f42")
      await apiKey.blur()
    },
  },
  {
    name: "overview-phone",
    storyId: "pages-overview-page--default",
    viewport: PHONE,
    deviceScaleFactor: 3,
    prepare: overviewLoaded,
  },
]

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
}

const outDir = process.argv[2]
if (!outDir) throw new Error("Usage: capture-screenshots.ts <output folder>")

const root = join(import.meta.dirname, "..", "storybook-static")

const server = createServer(async (request, response) => {
  const path = new URL(request.url ?? "/", "http://localhost").pathname
  const file = join(root, normalize(path === "/" ? "/index.html" : path))
  try {
    const body = await readFile(file)
    response.writeHead(200, {
      "Content-Type":
        CONTENT_TYPES[extname(file)] ?? "application/octet-stream",
    })
    response.end(body)
  } catch {
    response.writeHead(404).end()
  }
})
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
const { port } = server.address() as AddressInfo

const browser = await chromium.launch()
try {
  for (const shot of SHOTS) {
    const context = await browser.newContext({
      viewport: shot.viewport,
      deviceScaleFactor: shot.deviceScaleFactor,
      colorScheme: "dark",
      reducedMotion: "reduce",
      locale: "en-US",
      timezoneId: "UTC",
    })
    const page = await context.newPage()
    // Stories place times relative to now, such as the next scheduled sync
    await page.clock.setFixedTime(new Date("2026-12-08T14:00:00Z"))
    await page.goto(
      `http://127.0.0.1:${port}/iframe.html?id=${shot.storyId}&viewMode=story&globals=theme:dark`
    )
    await shot.prepare(page)
    // The theme decorator sets the class after the story's content first renders
    await page.locator("html.dark").waitFor({ state: "attached" })
    // A string expression: this file type-checks without browser globals
    await page.evaluate("document.fonts.ready")
    const path = join(outDir, `${shot.name}.png`)
    await page.screenshot({ path, animations: "disabled" })
    console.log(path)
    await context.close()
  }
} finally {
  await browser.close()
  server.close()
}
