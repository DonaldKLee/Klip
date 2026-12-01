/**
 * Whether the quick bar should hide when it loses focus. Normally it behaves like Spotlight:
 * click elsewhere and it goes away. While a ghost holds the desktop it stays open instead, so
 * the user can add a next step while watching the ghost work, even as the ghost brings its
 * target app forward (which would otherwise blur and dismiss the bar). See the
 * quickbar-during-possession spec.
 */
export function hideOnBlur(desktopHeld: boolean): boolean {
  return !desktopHeld
}
