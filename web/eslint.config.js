import js from "@eslint/js"
import { plugin as shadcn } from "@shadcn/lint"
import storybook from "eslint-plugin-storybook"
import globals from "globals"
import reactHooks from "eslint-plugin-react-hooks"
import reactRefresh from "eslint-plugin-react-refresh"
import tseslint from "typescript-eslint"
import { defineConfig, globalIgnores } from "eslint/config"

export default defineConfig([
  globalIgnores([
    "dist",
    "storybook-static",
    "src/api/generated",
    // Vendored by `msw init`
    ".storybook/public",
  ]),
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
    plugins: { shadcn },
    rules: {
      "react-refresh/only-export-components": "off",
      // Styling must come from the theme tokens in src/index.css
      "shadcn/no-raw-colors": "error",
      "shadcn/no-arbitrary-values": "error",
      "shadcn/no-inline-styles": [
        "error",
        {
          message:
            "Inline styles bypass the theme. Use theme token classes from src/index.css; for dynamic values, set a CSS custom property.",
        },
      ],
      "shadcn/no-unknown-classes": "error",
    },
  },
  {
    files: ["**/*.{ts,tsx}"],
    ignores: ["src/components/ui/**", "src/components/message-alert.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "(^|/)ui/alert(\\.tsx?)?$",
              message:
                "Use MessageAlert so every alert looks the same; when it lacks something a case needs, add a parameter to it.",
            },
          ],
        },
      ],
    },
  },
  {
    // shadcn component source styles its own internals
    files: ["src/components/ui/**"],
    rules: {
      "shadcn/no-arbitrary-values": "off",
    },
  },
  ...storybook.configs["flat/recommended"],
])
