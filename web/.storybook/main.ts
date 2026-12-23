import { defineMain } from "@storybook/react-vite/node"

/** "instances/alert-dialog" becomes "Instances/Alert Dialog"; "UX rules" keeps its case. */
function readableTitle(title: string) {
  return title
    .split("/")
    .map((part) =>
      part
        .split("-")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ")
    )
    .join("/")
}

export default defineMain({
  // Each folder is one sidebar section, titled from the file path under it. A story file in a
  // folder not listed here does not load. A new section also goes in `storySorts`.
  stories: [
    {
      directory: "../src/guidelines",
      files: "*.mdx",
      titlePrefix: "Guidelines",
    },
    {
      directory: "../src/components/ui",
      files: "*.stories.tsx",
      titlePrefix: "Primitives",
    },
    {
      directory: "../src/components",
      // Subfolders too, except `ui/`, which is the section above
      files: "{*,!(ui)/**/*}.stories.tsx",
      titlePrefix: "Components",
    },
    {
      directory: "../src/pages",
      files: "**/*.stories.tsx",
      titlePrefix: "Pages",
    },
    // The app root: routing between pages and the session
    { directory: "../src", files: "App.stories.tsx", titlePrefix: "Pages" },
  ],
  // Titles come from kebab-case file and folder names; show them as words in the sidebar and on
  // docs pages. Story IDs stay kebab-case. Uses Storybook's experimental indexer API; if a release
  // drops it, set `title` per story file instead.
  experimental_indexers: async (indexers = []) =>
    indexers.map((indexer) => ({
      ...indexer,
      createIndex: (fileName, options) =>
        indexer.createIndex(fileName, {
          ...options,
          makeTitle: (userTitle) => readableTitle(options.makeTitle(userTitle)),
        }),
    })),
  // The sections above in this order, then folders and components alphabetically; stories keep
  // their export order
  storySorts: [
    {
      method: "alphabetical",
      order: ["Guidelines", "Primitives", "Components", "Pages"],
    },
  ],
  tags: {
    // A story that tests behavior and ends on a screen another story already shows. Tests run it;
    // the sidebar shows it only when the tag filter includes it.
    behavior: { defaultFilterSelection: "exclude", hideFromAutodocs: true },
  },
  addons: [
    "@storybook/addon-a11y",
    "@storybook/addon-docs",
    "@storybook/addon-vitest",
  ],
  framework: "@storybook/react-vite",
  features: {
    // The "Get started" / "Become an expert" tutorial: the sidebar widget and the menu's guide page
    sidebarOnboardingChecklist: false,
    menuOnboardingChecklist: false,
    // The backgrounds toolbar button; the theme toolbar sets the page background
    backgrounds: false,
  },
  core: {
    // The "What's new" pop-up after a Storybook upgrade
    disableWhatsNewNotifications: true,
    disableTelemetry: true,
  },
  // MSW's service worker, which mocks the API in stories; kept out of the app build
  staticDirs: ["./public"],
})
