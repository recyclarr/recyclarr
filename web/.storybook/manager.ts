import { addons } from "storybook/manager-api"
import { themes } from "storybook/theming"

addons.setConfig({
  // Storybook's dark theme keeps a white backdrop behind the preview, which shows while it loads
  theme: { ...themes.dark, appPreviewBg: themes.dark.appContentBg },
  layout: { showPanel: false },
})
