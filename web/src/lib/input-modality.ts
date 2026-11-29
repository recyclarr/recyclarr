/**
 * Records on <html> whether the user last used a keyboard or a pointer (`data-input`). Some
 * Radix components (for example, tabs) move focus in code when clicked, and browsers then show
 * the keyboard focus outline after a mouse click. The `focus-visible` variant in index.css reads
 * this attribute so focus outlines show only for keyboard use.
 */
export function trackInputModality() {
  const root = document.documentElement
  const set = (input: "keyboard" | "pointer") => () => {
    root.dataset.input = input
  }
  window.addEventListener("keydown", set("keyboard"), { capture: true })
  window.addEventListener("pointerdown", set("pointer"), { capture: true })
}
