/**
 * Klip's eyes follow the pointer, a little. One listener per window moves every Klip on
 * screen whose eyes are open (`.ghost[data-gaze]`) through two CSS variables. The overlay
 * gets pointer moves even while click-through (its window forwards them).
 */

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
      const dx = (x - (r.left + r.width / 2)) / Math.max(160, r.width * 2)
      const dy = (y - (r.top + r.height / 2)) / Math.max(200, r.height * 2)
      // A Klip tucked into a screen edge is turned; its eyes look the way the screen does.
      const deg = Number(el.closest<HTMLElement>('[data-rot]')?.dataset.rot ?? 0)
      const cos = Math.round(Math.cos((deg * Math.PI) / 180))
      const sin = Math.round(Math.sin((deg * Math.PI) / 180))
      const lx = dx * cos + dy * sin
      const ly = -dx * sin + dy * cos
      el.style.setProperty('--gx', Math.max(-1, Math.min(1, lx)).toFixed(2))
      el.style.setProperty('--gy', Math.max(-1, Math.min(1, ly)).toFixed(2))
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
