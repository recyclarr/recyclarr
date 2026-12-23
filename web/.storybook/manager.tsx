import { MoonIcon, SunIcon } from "@storybook/icons"
// Storybook compiles this file's JSX to React.createElement
import React from "react"
import { Button } from "storybook/internal/components"
import { addons, types, useGlobals } from "storybook/manager-api"
import { themes } from "storybook/theming"

/** Switches the preview between dark and light. The icon shows the current theme. */
function ThemeButton() {
  const [globals, updateGlobals] = useGlobals()
  const light = globals.theme === "light"
  const other = light ? "dark" : "light"
  return (
    <Button
      padding="small"
      variant="ghost"
      ariaLabel={`Switch to ${other} theme`}
      onClick={() => updateGlobals({ theme: other })}
    >
      {light ? <SunIcon /> : <MoonIcon />}
    </Button>
  )
}

addons.register("recyclarr/theme", () => {
  addons.add("recyclarr/theme/button", {
    type: types.TOOL,
    title: "Theme",
    render: () => <ThemeButton />,
  })
})

addons.setConfig({
  // Storybook's dark theme keeps a white backdrop behind the preview, which shows while it loads
  theme: { ...themes.dark, appPreviewBg: themes.dark.appContentBg },
  layout: { showPanel: false },
})
