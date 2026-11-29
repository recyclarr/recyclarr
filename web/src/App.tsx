import { AppFrame } from "@/components/app-frame"
import { NAV } from "@/navigation"
import { InstancesPage } from "@/pages/instances-page"

export function App() {
  return (
    <AppFrame nav={NAV} currentHref="#instances">
      <InstancesPage />
    </AppFrame>
  )
}

export default App
