/**
 * Development only (KIROGO_CAPTURE_AUDIT=1 with the capture helpers): code run in the panel after
 * each capture step that lists text drawn on top of other text, and text that runs past the window
 * or out of its own box without an ellipsis. It reads layout only and changes nothing on the page.
 */
export const OVERLAP_AUDIT_JS = String.raw`(() => {
  const W = innerWidth, H = innerHeight
  const visible = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      // Text in a closed <details> other than its summary is not drawn.
      if (e.parentElement?.tagName === 'DETAILS' && !e.parentElement.open && e.tagName !== 'SUMMARY') return false
      if (e.classList.contains('sr-only')) return false
      const cs = getComputedStyle(e)
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false
    }
    return true
  }
  const label = (el) => (el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : '')).slice(0, 70)
  const items = []
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent.trim()) continue
    const el = n.parentElement
    if (!el || el.closest('script,style,[aria-hidden="true"] svg') || !visible(el)) continue
    const r = document.createRange()
    r.selectNodeContents(n)
    // Text cut off with an ellipsis is drawn only inside its own box.
    const box = el.getBoundingClientRect()
    const cut = (x) => (getComputedStyle(el).textOverflow === 'ellipsis' ? new DOMRect(Math.max(x.left, box.left), x.top, Math.max(0, Math.min(x.right, box.right) - Math.max(x.left, box.left)), x.height) : x)
    const rects = [...r.getClientRects()].map(cut).filter((x) => x.width > 1 && x.height > 1 && x.bottom > 0 && x.top < H)
    if (rects.length) items.push({ el, text: n.textContent.trim().slice(0, 40), rects })
  }
  const out = []
  const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2
  for (let i = 0; i < items.length; i++) {
    for (const r of items[i].rects) if (r.right > W + 1) out.push('OFF-WINDOW  ' + label(items[i].el) + ' "' + items[i].text + '" right=' + Math.round(r.right))
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j]
      if (a.el === b.el) continue
      if (a.rects.some((x) => b.rects.some((y) => hit(x, y)))) out.push('OVERLAP  ' + label(a.el) + ' "' + a.text + '"  x  ' + label(b.el) + ' "' + b.text + '"')
    }
  }
  // Text that spills out of a box that clips it, with no ellipsis to say so.
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el) || !el.childNodes.length) continue
    const cs = getComputedStyle(el)
    if (cs.display.startsWith('inline') && cs.display !== 'inline-block' && cs.display !== 'inline-flex') continue
    const own = [...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())
    if (!own) continue
    if (el.scrollWidth > el.clientWidth + 2 && cs.overflowX !== 'visible' && cs.textOverflow !== 'ellipsis' && cs.overflowX !== 'auto' && cs.overflowX !== 'scroll') out.push('CLIPPED  ' + label(el) + ' "' + el.textContent.trim().slice(0, 40) + '"')
  }
  return [...new Set(out)].join('\n')
})()`
