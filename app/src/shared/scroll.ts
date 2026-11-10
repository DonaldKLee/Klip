/** How close to the bottom still counts as "reading the latest": the user hasn't scrolled away. */
export const STICK_THRESHOLD_PX = 40

/**
 * Whether a scrollable list is at (or within `threshold` px of) its bottom. The chat follows
 * new text only while this is true, so scrolling up to reread isn't undone on every word.
 */
export function shouldStick(scrollTop: number, clientHeight: number, scrollHeight: number, threshold = STICK_THRESHOLD_PX): boolean {
  return scrollHeight - scrollTop - clientHeight <= threshold
}
