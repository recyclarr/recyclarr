import {
  ConfigPage,
  type ConfigData,
  type ConfigInstance,
} from "@/components/config-page"
import { QualitySizesTable } from "@/components/quality-sizes-table"
import { ReadOnlyField } from "@/components/read-only-field"
import type { SizesInUse } from "@/lib/quality-sizes"

/** Everything the page shows. Without `byDefault`, Recyclarr leaves the instance's sizes alone. */
export type QualitySizesView = { byDefault?: SizesInUse }

/**
 * The instance's default quality sizes: their name and values. Each profile's own page says whether
 * the profile uses them, so this page is the same for every service and version.
 */
export function QualitySizesPage(props: {
  instance: ConfigInstance
  data: ConfigData<QualitySizesView>
}) {
  return (
    <ConfigPage
      title="Quality Sizes"
      instance={props.instance}
      data={props.data}
    >
      {({ byDefault }) => (
        <div className="flex max-w-form flex-col gap-4">
          <ReadOnlyField
            label="Instance default"
            value={byDefault?.name ?? "Not managed"}
            skipReason={byDefault?.skipReason}
          />
          {byDefault && <QualitySizesTable sizes={byDefault} />}
        </div>
      )}
    </ConfigPage>
  )
}
