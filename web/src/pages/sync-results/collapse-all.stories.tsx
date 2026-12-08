import preview from "../../../.storybook/preview"
import { CollapseAll, useOpenness } from "./collapse-all"

/** A Collapse all over two sections, `open` of them open at first. */
function Harness(props: { open: string[] }) {
  const openness = useOpenness(() => props.open)
  return (
    <CollapseAll
      keys={["a", "b"]}
      openness={openness}
      size="sm"
      label="sections"
    />
  )
}

const meta = preview.meta({ component: CollapseAll })

/** Something below is open. */
export const Default = meta.story({ render: () => <Harness open={["a"]} /> })

/** Nothing below is open, so the button is dimmed. */
export const NothingOpen = meta.story({ render: () => <Harness open={[]} /> })
