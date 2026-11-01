import { useLayoutEffect, useState, type RefObject } from 'react'

/**
 * Grow a textarea with its text, one line at a time, up to `maxLines`; past that it
 * scrolls inside. Returns true once the text is taller than the limit.
 */
export function useAutoGrow(ref: RefObject<HTMLTextAreaElement | null>, value: string, maxLines: number): boolean {
  const [tall, setTall] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const cs = getComputedStyle(el)
    const line = parseFloat(cs.lineHeight) || 20
    const max = Math.round(line * maxLines + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom))
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, max)}px`
    setTall(el.scrollHeight > max)
  }, [ref, value, maxLines])
  return tall
}
