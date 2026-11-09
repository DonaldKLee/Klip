/** Electron accelerators as macOS writes them. Pure, so main and the renderers say shortcuts the same way. */

const ACCELERATOR_KEYS: Record<string, string> = { Alt: '⌥', Option: '⌥', Shift: '⇧', Control: '⌃', Ctrl: '⌃', Command: '⌘', Cmd: '⌘', CommandOrControl: '⌘', CmdOrCtrl: '⌘', Space: 'Space' }

/** "Alt+Shift+Space" as macOS writes it: "⌥⇧Space". */
export function formatAccelerator(accelerator: string): string {
  return accelerator
    .split('+')
    .map((k) => ACCELERATOR_KEYS[k] ?? k)
    .join('')
}
