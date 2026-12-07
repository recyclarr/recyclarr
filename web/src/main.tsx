import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

import "./index.css"
import App, { createAppRouter } from "./App.tsx"
import { shouldRetryQuery } from "@/api/fetch"
import { ThemeProvider } from "@/lib/theme-provider.tsx"
import { trackInputModality } from "@/lib/input-modality"

trackInputModality()

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: shouldRetryQuery } },
})
const router = createAppRouter()

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider defaultTheme="dark">
        <App router={router} />
      </ThemeProvider>
    </QueryClientProvider>
  </StrictMode>
)
