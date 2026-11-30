import { useState, type ComponentType } from "react"
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router"

/**
 * Storybook decorator for components that render router links outside the app: the story renders
 * as the only route of a memory router, so links work and clicks change no real address.
 */
export function withStoryRouter(Story: ComponentType) {
  return <StoryRouter story={Story} />
}

function StoryRouter(props: { story: ComponentType }) {
  const [router] = useState(() =>
    createRouter({
      routeTree: createRootRoute({ component: () => <props.story /> }),
      history: createMemoryHistory(),
    })
  )
  return <RouterProvider router={router} />
}
