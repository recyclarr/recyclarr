import { defineConfig } from "orval"

// Generates the typed API client and TanStack Query hooks from the server's committed OpenAPI
// spec (ADR-038). The output is build output, like the CLI's Refitter client: `bun run generate`
// recreates it, and every script that needs it runs that first.
export default defineConfig({
  recyclarr: {
    input: { target: "../src/Recyclarr.Server/Recyclarr.Server.json" },
    output: {
      target: "src/api/generated/recyclarr.ts",
      client: "react-query",
      httpClient: "fetch",
      clean: true,
      // An instance name can hold characters such as % and /
      urlEncodeParameters: true,
      override: {
        mutator: { path: "src/api/fetch.ts", name: "apiFetch" },
        fetch: { includeHttpResponseReturnType: false },
      },
    },
  },
})
