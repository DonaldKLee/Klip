/**
 * Klip's eyes follow the pointer, a little. One listener per window moves every Klip on
 * screen whose eyes are open (`.ghost[data-gaze]`) through two CSS variables. The overlay
 * gets pointer moves even while click-through (its window forwards them).
 */

/** The eyes follow the pointer only while it is this close to an agent (px). */
const FOLLOW_WITHIN = 480

export function startGaze(): () => void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {}
  let x = 0
  let y = 0
  let raf = 0
  const tick = () => {
    raf = 0
    for (const el of document.querySelectorAll<HTMLElement>('.ghost[data-gaze]')) {
      const r = el.getBoundingClientRect()
      if (r.width < 32 || r.bottom < 0 || r.top > window.innerHeight) continue
      // Far from the pointer the eyes already look its way; repainting for every distant move
      // costs battery for a change nobody sees (docs/23-energy.md).
      const cx = r.left + r.width / 2
      const cy = r.top + r.height / 2
      if (Math.hypot(x - cx, y - cy) > FOLLOW_WITHIN) continue
      const dx = (x - cx) / Math.max(160, r.width * 2)
      const dy = (y - cy) / Math.max(200, r.height * 2)
      // A Klip tucked into a screen edge is turned; its eyes look the way the screen does.
      const deg = Number(el.closest<HTMLElement>('[data-rot]')?.dataset.rot ?? 0)
      const cos = Math.round(Math.cos((deg * Math.PI) / 180))
      const sin = Math.round(Math.sin((deg * Math.PI) / 180))
      const lx = dx * cos + dy * sin
      const ly = -dx * sin + dy * cos
      const gx = Math.max(-1, Math.min(1, lx)).toFixed(2)
      const gy = Math.max(-1, Math.min(1, ly)).toFixed(2)
      if (el.style.getPropertyValue('--gx') !== gx) el.style.setProperty('--gx', gx)
      if (el.style.getPropertyValue('--gy') !== gy) el.style.setProperty('--gy', gy)
    }
  }
  const move = (e: MouseEvent) => {
    x = e.clientX
    y = e.clientY
    if (!raf) raf = requestAnimationFrame(tick)
  }
  window.addEventListener('mousemove', move, { passive: true })
  return () => {
    window.removeEventListener('mousemove', move)
    cancelAnimationFrame(raf)
  }
}
