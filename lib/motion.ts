import type { Transition, Variants } from "motion/react"

/**
 * Motion tokens. They mirror the CSS scale in globals.css (--ease-out,
 * --motion-quick, --motion-standard) so CSS and Motion animations feel the same.
 * Nothing here exceeds 250 ms.
 */
const EASE_OUT = [0.32, 0.72, 0, 1] as const

export const spring = {
  /** Sliding indicators (selected tab, selected pill). No overshoot. */
  snappy: { type: "spring", visualDuration: 0.25, bounce: 0 } satisfies Transition,
}

export const tween = {
  quick: { duration: 0.18, ease: EASE_OUT } satisfies Transition,
  base: { duration: 0.25, ease: EASE_OUT } satisfies Transition,
}

/** Small fade + rise. Vertical on purpose: a horizontal offset would overflow the scroll panel. */
export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: tween.base },
}
