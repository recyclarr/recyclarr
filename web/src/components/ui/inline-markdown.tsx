import type { ComponentProps } from "react"
import Markdown from "markdown-to-jsx/react"

import { cn } from "cn"

// The Markdown renderer passes its own props, className included, so each element merges it into
// its own classes rather than letting it replace them

/** A name or value set in code style, the same way Markdown code spans look. */
export function InlineCode({ className, ...props }: ComponentProps<"code">) {
  return (
    <code
      className={cn(
        "rounded-sm bg-muted px-1 py-0.5 font-mono text-xs text-foreground ring-1 ring-foreground/20",
        className
      )}
      {...props}
    />
  )
}

/** A link to a page outside the app, such as the documentation; it opens in a new tab. */
export function ExternalLink({ className, ...props }: ComponentProps<"a">) {
  return (
    <a
      target="_blank"
      rel="noreferrer"
      {...props}
      className={cn(
        "font-medium text-foreground underline decoration-primary decoration-2 underline-offset-3 hover:decoration-foreground",
        className
      )}
    />
  )
}

/**
 * One line of text that may use inline Markdown, such as a server message that marks a setting
 * name as `code`. Renders code spans, emphasis, and links as elements, never raw HTML, so text
 * from the server cannot inject markup. Bare URLs become links that open in a new tab.
 */
export function InlineMarkdown(props: { text: string }) {
  return (
    <Markdown
      options={{
        forceInline: true,
        disableParsingRawHTML: true,
        overrides: { code: InlineCode, a: ExternalLink },
      }}
    >
      {props.text}
    </Markdown>
  )
}
