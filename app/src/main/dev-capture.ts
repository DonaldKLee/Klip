/**
 * Development aid, loaded only from an unpackaged build (never shipped): with
 * KIROGO_CAPTURE_DIR set it saves screenshots of Klip's own windows a few seconds after
 * launch, for UI review. It runs scripts in Klip's windows, so it stays out of the entry file.
 */
import { app } from 'electron'
import type { Controller } from './controller'

export async function runCapture(c: Controller): Promise<void> {
  if (app.isPackaged) return
  // Development aid: KIROGO_CAPTURE_DIR=/some/dir saves screenshots of Klip's own
  // windows (not the desktop) a few seconds after launch, for UI review.
  const captureDir = process.env.KIROGO_CAPTURE_DIR
  // KIROGO_CAPTURE_BRIDGE=<file> writes the first ghost's bridge endpoint there, so a real ghost-hands client
  // (scripts/live_doodle_check.py) can connect and draw marks through the real pipeline.
  const bridgeFile = process.env.KIROGO_CAPTURE_BRIDGE
  if (bridgeFile && !app.isPackaged) {
    const { writeFileSync } = await import('node:fs')
    const first = c.snapshot().sessions[0] ?? c.createGhost(false)
    const id = first && 'id' in first ? first.id : null
    if (id) writeFileSync(bridgeFile, JSON.stringify({ sessionId: id, ...(c as unknown as { bridge: { endpointFor(id: string): object } }).bridge.endpointFor(id) }))
  }
  if (captureDir && !app.isPackaged) {
    const { appendFileSync, writeFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const { BrowserWindow, nativeTheme } = await import('electron')
    // KIROGO_CAPTURE_THEME=light|dark captures in that appearance.
    const theme = process.env.KIROGO_CAPTURE_THEME
    if (theme === 'light' || theme === 'dark') nativeTheme.themeSource = theme
    // KIROGO_CAPTURE_GHOSTS=n makes sure at least n ghosts exist before the capture.
    const wanted = Math.min(5, Number(process.env.KIROGO_CAPTURE_GHOSTS ?? 0))
    for (let i = c.snapshot().sessions.length; i < wanted; i++) c.createGhost(false)
    // KIROGO_CAPTURE_HOME=x,y docks the ghosts at that point (global points) for the capture,
    // then puts them back, to check overlays on other displays.
    // KIROGO_CAPTURE_NUDGE="text" shows a sample proactive bubble above the proactive agent.
    // KIROGO_CAPTURE_HABIT=1 makes it a habit offer's bubble (Run now, Not now, Never here, Why am I seeing this?).
    const habit = process.env.KIROGO_CAPTURE_HABIT
      ? { offerId: 'habit-weekly-report', kind: 'run' as const, routineId: 'weekly-report', signal: null, whyLine: 'You ran this 6 times in Gmail, usually on Monday mornings, last on Nov 9 (confidence 82%).', confidence: 0.82 }
      : undefined
    // KIROGO_CAPTURE_CHOICES="Done|In 10 min" gives the sample bubble those buttons.
    const labels = process.env.KIROGO_CAPTURE_CHOICES?.split('|').filter(Boolean)
    if (process.env.KIROGO_CAPTURE_NUDGE) setTimeout(() => c.proactive.previewNudge(process.env.KIROGO_CAPTURE_NUDGE!, habit, labels), Number(process.env.KIROGO_CAPTURE_DELAY ?? 5000) - 1500)
    const at = process.env.KIROGO_CAPTURE_HOME?.split(',').map(Number)
    const first = c.snapshot().sessions[0]
    if (at?.length === 2 && first) c.dockGhosts(at[0], at[1])
    setTimeout(async () => {
      // KIROGO_CAPTURE_OPEN=1 opens the selected ghost's panel the way a ghost click does,
      // then records where the panel sits and what has focus.
      if (process.env.KIROGO_CAPTURE_OPEN) {
        const snap = c.snapshot()
        c.hidePanel()
        c.openGhost(snap.selectedId)
        await new Promise((r) => setTimeout(r, 900))
        const panel = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('panel'))
        if (panel) {
          const focused = await panel.webContents.executeJavaScript(`document.activeElement?.id || document.activeElement?.tagName`)
          const { screen } = await import('electron')
          writeFileSync(join(captureDir, 'open.json'), JSON.stringify({ focused, bounds: panel.getBounds(), workArea: screen.getPrimaryDisplay().workArea, isFocused: panel.isFocused() }))
        }
      }
      // KIROGO_CAPTURE_SYSTEM=1 also takes a system screenshot, to check the ghosts stay out of it.
      if (process.env.KIROGO_CAPTURE_SYSTEM) {
        const { execFile } = await import('node:child_process')
        await new Promise((r) => execFile('/usr/sbin/screencapture', ['-x', '-m', join(captureDir, 'system.png')], () => r(null)))
      }
      let overlays = 0
      for (const win of BrowserWindow.getAllWindows()) {
        const url = win.webContents.getURL()
        const name = url.includes('overlay') ? `overlay-${overlays++}` : url.includes('quickbar') ? 'quickbar' : 'panel'
        if (!name.startsWith('overlay') && !win.isVisible()) win.showInactive()
        // KIROGO_CAPTURE_DRAFT types a draft (\n for new lines) into the panel's composer first.
        const draft = process.env.KIROGO_CAPTURE_DRAFT
        if (name === 'panel' && draft) {
          await win.webContents.executeJavaScript(
            `(() => { const el = document.querySelector('#task-input'); if (!el) return; const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(el, ${JSON.stringify(draft.replace(/\\n/g, '\n'))}); el.dispatchEvent(new Event('input', { bubbles: true })) })()`,
          )
          await new Promise((r) => setTimeout(r, 300))
          const h = await win.webContents.executeJavaScript(`JSON.stringify({ style: document.querySelector('#task-input')?.style.height, actual: document.querySelector('#task-input')?.getBoundingClientRect().height, scroll: document.querySelector('#task-input')?.scrollHeight })`)
          writeFileSync(join(captureDir, 'composer.json'), h)
        }
        // KIROGO_CAPTURE_CONTACT=1 shows the costume contact sheet instead of the panel.
        if (name === 'panel' && process.env.KIROGO_CAPTURE_CONTACT) {
          await win.loadURL(`${process.env.ELECTRON_RENDERER_URL}/panel.html#${process.env.KIROGO_CAPTURE_CONTACT === 'moods' ? 'moods' : 'contact'}`)
          await new Promise((r) => setTimeout(r, 2500))
        }
        // KIROGO_CAPTURE_CLICK=<css selector> clicks something in the panel first (to open a
        // menu or a view). Several selectors separated by " ;; " are clicked in turn.
        if (name === 'panel' && process.env.KIROGO_CAPTURE_CLICK) {
          for (const sel of process.env.KIROGO_CAPTURE_CLICK.split(' ;; ')) {
            await win.webContents.executeJavaScript(`document.querySelector(${JSON.stringify(sel)})?.click()`)
            await new Promise((r) => setTimeout(r, 400))
          }
        }
        // KIROGO_CAPTURE_SHOW=<css selector> shows hover-only elements (hover cards), since a
        // capture can't hover. Set through the DOM, so the CSP is untouched.
        if (name === 'panel' && process.env.KIROGO_CAPTURE_SHOW) {
          await win.webContents.executeJavaScript(`document.querySelectorAll(${JSON.stringify(process.env.KIROGO_CAPTURE_SHOW)}).forEach((el) => { el.style.display = 'grid' })`)
          await new Promise((r) => setTimeout(r, 200))
        }
        // KIROGO_CAPTURE_SCROLL=<css selector> scrolls it into view before the capture.
        if (name === 'panel' && process.env.KIROGO_CAPTURE_SCROLL) {
          await win.webContents.executeJavaScript(`document.querySelector(${JSON.stringify(process.env.KIROGO_CAPTURE_SCROLL)})?.scrollIntoView({ block: 'start' })`)
          await new Promise((r) => setTimeout(r, 300))
        }
        // KIROGO_CAPTURE_OVERLAY_CLICK=<css selector> clicks something in the overlays first (a bubble's toggle).
        if (name.startsWith('overlay') && process.env.KIROGO_CAPTURE_OVERLAY_CLICK) {
          await win.webContents.executeJavaScript(`document.querySelector(${JSON.stringify(process.env.KIROGO_CAPTURE_OVERLAY_CLICK)})?.click()`)
          await new Promise((r) => setTimeout(r, 300))
        }
        const image = await win.webContents.capturePage()
        writeFileSync(join(captureDir, `${name}.png`), image.toPNG())
        if (name.startsWith('overlay')) {
          const info = await win.webContents.executeJavaScript(
            `JSON.stringify({ inner: [innerWidth, innerHeight], screen: [screenX, screenY], shift: document.querySelector('.overlay')?.style.transform ?? null, ghosts: [...document.querySelectorAll('.overlay__ghost')].map((g) => g.style.transform) })`,
          )
          writeFileSync(join(captureDir, `${name}.json`), JSON.stringify({ dom: JSON.parse(info), window: win.getBounds() }))
        }
      }
      if (at?.length === 2 && first) c.dockGhosts(first.home.x, first.home.y)
      // KIROGO_CAPTURE_CLICKS="sel1;sel2": click each CSS selector in the panel, then save panel-1.png, panel-2.png…
      const clicks = process.env.KIROGO_CAPTURE_CLICKS?.split(';').filter(Boolean) ?? []
      const panel = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('panel'))
      // KIROGO_CAPTURE_WIDTH=600 narrows the panel first.
      const width = Number(process.env.KIROGO_CAPTURE_WIDTH ?? 0)
      if (panel && width > 0) {
        panel.setSize(width, panel.getSize()[1]!)
        await new Promise((r) => setTimeout(r, 400))
      }
      for (const [i, sel] of clicks.entries()) {
        if (!panel) break
        // "draft:" opens the Routine editor with a sample of the draft Make a Routine sends (habit memory).
        if (sel === 'draft:') {
          const { draftText } = await import('./habits/words')
          const offer = { kind: 'make' as const, id: 'h-1a2b', signal: 'copy_loop' as const, from: { bundleId: 'com.apple.Preview', name: 'Preview' }, to: { bundleId: 'com.apple.Safari', name: 'Safari' }, rounds: 4 }
          panel.webContents.send('kirogo:habit-draft', { offerId: 'habit-h-1a2b', text: draftText(offer, null), signal: 'copy_loop', canWrite: true })
          await new Promise((r) => setTimeout(r, 600))
          writeFileSync(join(captureDir, `panel-${i + 1}.png`), (await panel.webContents.capturePage()).toPNG())
          continue
        }
        // "scroll:<selector>" scrolls that element into view instead of clicking it.
        // "js:<code>" runs that code in the panel (dev only), e.g. to paste a test file.
        const js = sel.startsWith('js:') ? sel.slice(3) : sel.startsWith('scroll:') ? `document.querySelector(${JSON.stringify(sel.slice(7))})?.scrollIntoView({ block: 'center' })` : `document.querySelector(${JSON.stringify(sel)})?.click(); document.querySelector('.panel__body')?.scrollTo(0, 0)`
        await panel.webContents.executeJavaScript(js)
        await new Promise((r) => setTimeout(r, 600))
        writeFileSync(join(captureDir, `panel-${i + 1}.png`), (await panel.webContents.capturePage()).toPNG())
        // KIROGO_CAPTURE_AUDIT=1: list overlapping and clipped text after each step (dev-overlap-audit.ts).
        if (process.env.KIROGO_CAPTURE_AUDIT) {
          const { OVERLAP_AUDIT_JS } = await import('./dev-overlap-audit')
          const found = (await panel.webContents.executeJavaScript(OVERLAP_AUDIT_JS)) as string
          appendFileSync(join(captureDir, 'audit.txt'), `## step ${i + 1}: ${sel.slice(0, 80)}\n${found || '(nothing)'}\n\n`)
        }
      }
    }, Number(process.env.KIROGO_CAPTURE_DELAY ?? 5000))
  }
}
