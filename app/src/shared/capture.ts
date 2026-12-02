/**
 * Whether Klip hides itself from screenshots, screen recordings and screen sharing
 * (NSWindowSharingNone, via BrowserWindow.setContentProtection). It covers the ghost overlay and
 * the quick bar, which also keeps the ghosts out of Klip's own screen looks (Glance, About my
 * screen, agent screenshots). The panel window is not protected: it is a normal app window the
 * user opens on purpose. Pure; the window calls live in main/windows.ts.
 */

/** The default: a fresh install hides Klip from capture. */
export const DEFAULT_HIDE_FROM_CAPTURE = true

/** Saved value from untrusted storage: hidden unless it is exactly false. */
export function parseHideFromCapture(v: unknown): boolean {
  return v !== false
}
