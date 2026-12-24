import type { ComponentProps } from "react"

import { Input } from "./input"

const WHOLE = { allowed: /^-?\d*$/, others: /[^-\d]/g }
const DECIMAL = { allowed: /^\d*\.?\d*$/, others: /[^.\d]/g }

/**
 * A text field for a number, held as typed. It ignores typing and pasting that cannot become a
 * number, so the caller still checks for an unfinished one, such as "-". It takes whole numbers,
 * negative ones included; with `decimal`, positive numbers with a fraction. A `value` that is a
 * word, such as "Unlimited", loses its letters on the first edit.
 */
export function NumberInput({
  decimal,
  value,
  onChange,
  ...props
}: Omit<ComponentProps<typeof Input>, "value" | "onChange" | "inputMode"> & {
  decimal?: boolean
  value: string
  onChange: (text: string) => void
}) {
  const { allowed, others } = decimal ? DECIMAL : WHOLE

  function change(typed: string) {
    // Some phone keyboards offer only a comma for fractions
    const text = (decimal ? typed.replace(",", ".") : typed).trim()
    if (allowed.test(text)) onChange(text)
    else if (!allowed.test(value)) onChange(text.replace(others, ""))
  }

  return (
    <Input
      {...props}
      // Number keyboards may lack a minus key, so whole numbers use the normal one
      inputMode={decimal ? "decimal" : undefined}
      value={value}
      onChange={(e) => change(e.target.value)}
    />
  )
}
