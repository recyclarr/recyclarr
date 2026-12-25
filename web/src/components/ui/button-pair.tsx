import type { ReactNode } from "react"

/**
 * The two buttons that end a form or a side panel, such as Cancel and Save, always equally wide. Put
 * the main action second. They fill a narrow column and sit at its right end on wider screens. The
 * minimum width fits "Saving" with its spinner, so the pair keeps its size while an action runs.
 */
export function ButtonPair(props: { children: ReactNode }) {
  return (
    <div
      data-slot="button-pair"
      className="grid grid-cols-2 gap-2 *:min-w-26 sm:ml-auto sm:w-fit"
    >
      {props.children}
    </div>
  )
}
