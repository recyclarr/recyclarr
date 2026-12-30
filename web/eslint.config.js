import js from "@eslint/js"
import { plugin as shadcn } from "@shadcn/lint"
import storybook from "eslint-plugin-storybook"
import globals from "globals"
import reactHooks from "eslint-plugin-react-hooks"
import reactRefresh from "eslint-plugin-react-refresh"
import tseslint from "typescript-eslint"
import { defineConfig, globalIgnores } from "eslint/config"

// Roles the catalog owns: pages import the catalog component, never the primitive it wraps.
// Each owner may import its own primitive; flat config replaces a rule's options per file rather
// than merging them, so every owner gets the patterns of the roles it does not own.
const OWNED_PRIMITIVES = [
  {
    owners: ["src/components/message-alert.tsx"],
    regex: "(^|/)ui/alert(\\.tsx?)?$",
    message:
      "Use MessageAlert so every alert looks the same; when it lacks something a case needs, add a parameter to it.",
  },
  {
    owners: ["src/components/expandable-list.tsx"],
    regex: "(^|/)ui/collapsible(\\.tsx?)?$",
    message:
      "Use ExpandableList so every expandable section looks and collapses the same (UX rules, Lists).",
  },
  {
    owners: ["src/components/status-badge.tsx", "src/components/label-tag.tsx"],
    regex: "(^|/)ui/badge(\\.tsx?)?$",
    message:
      "Use StatusBadge for a status and LabelTag for a mode or property, so each looks the same everywhere (UX rules, Status).",
  },
]

const OWNERS = OWNED_PRIMITIVES.flatMap((role) => role.owners)

const restrictPrimitives = (owner) => ({
  "no-restricted-imports": [
    "error",
    {
      patterns: OWNED_PRIMITIVES.filter(
        (role) => !role.owners.includes(owner)
      ).map(({ regex, message }) => ({ regex, message })),
    },
  ],
})

const CLASS_TEXT = ["Literal[value", "TemplateElement[value.raw"]

const CONTROLS =
  "Button|Input|NumberInput|SecretInput|SelectTrigger|Toggle|ToggleGroupItem|AlertDialogAction|AlertDialogCancel"

const NO_CONTROL_HEIGHTS = CLASS_TEXT.map((node) => ({
  selector: `JSXOpeningElement[name.name=/^(${CONTROLS})$/] > JSXAttribute[name.name='className'] ${node}=/(^|\\s|:)(min-|max-)?(h|size)-/]`,
  message:
    "Pick the control's `size` instead; src/index.css sets every control's height (UX rules, Control sizes).",
}))

// The rule above reads only classes written on the control, so a constant may not supply them:
// alone, as an argument of `cn`, or as the result of a condition
const CLASS_CONSTANT = [
  "JSXExpressionContainer > Identifier",
  "CallExpression > Identifier.arguments",
  "ConditionalExpression > Identifier.consequent",
  "ConditionalExpression > Identifier.alternate",
  "LogicalExpression > Identifier.right",
].join(", ")

const NO_CONTROL_CLASS_CONSTANTS = {
  selector: `JSXOpeningElement[name.name=/^(${CONTROLS})$/] > JSXAttribute[name.name='className'] :matches(${CLASS_CONSTANT})`,
  message:
    "Write the control's classes in place, so lint can check them for heights (UX rules, Control sizes).",
}

// AppFrame sets the page width and `max-w-form` the form width (UX rules, Page shape); a part may
// still cap a narrow box
const NO_PAGE_WIDTHS = CLASS_TEXT.map((node) => ({
  selector: `${node}=/(^|\\s|:)max-w-(md|lg|xl|[2-7]xl|full|screen)/]`,
  message:
    "A page has two widths: the one AppFrame sets, and `max-w-form` for its form (UX rules, Page shape).",
}))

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
    ignores: ["src/components/ui/**"],
    rules: restrictPrimitives(),
  },
  ...OWNERS.map((owner) => ({
    files: [owner],
    rules: restrictPrimitives(owner),
  })),
  {
    files: ["src/**/*.tsx"],
    rules: { "no-restricted-syntax": ["error", ...NO_CONTROL_HEIGHTS] },
  },
  {
    // Replaces the options above for pages, so it repeats them
    files: ["src/pages/**/*.tsx"],
    ignores: ["**/*.stories.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...NO_CONTROL_HEIGHTS,
        NO_CONTROL_CLASS_CONSTANTS,
        ...NO_PAGE_WIDTHS,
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
  {
    files: ["**/*.stories.tsx", "src/lib/story-*.ts"],
    rules: {
      "no-restricted-globals": [
        "error",
        {
          name: "setTimeout",
          message:
            "A fixed wait fails on a slow machine. Wait for what the user would see, with `waitFor` or `findBy*`.",
        },
      ],
    },
  },
])
