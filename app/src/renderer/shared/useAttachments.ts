import { useCallback, useEffect, useRef, useState } from 'react'
import { MAX_ATTACHMENTS, MAX_ATTACHMENT_BYTES, isImageName, type Attachment } from '@shared/attachments'

export interface Picked {
  id: string
  file: File
  name: string
  size: number
  isImage: boolean
  /** An object URL for an image's thumbnail; revoked when the file is removed. */
  preview: string | null
}

/** "2.4 MB", "820 KB". */
export function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${Number((bytes / (1024 * 1024)).toFixed(1))} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''))
    r.onerror = () => reject(r.error ?? new Error('Couldn’t read the file.'))
    r.readAsDataURL(file)
  })
}

/**
 * Files and images attached to the message being written: picked, dropped or pasted.
 * Limits are checked as files are added, so the user hears about them at once, not on send.
 */
export function useAttachments() {
  const [files, setFiles] = useState<Picked[]>([])
  const [error, setError] = useState<string | null>(null)
  const filesRef = useRef(files)
  filesRef.current = files

  useEffect(() => () => filesRef.current.forEach((f) => f.preview && URL.revokeObjectURL(f.preview)), [])

  const add = useCallback((list: FileList | readonly File[] | null) => {
    if (!list || list.length === 0) return
    const incoming = Array.from(list)
    const room = MAX_ATTACHMENTS - filesRef.current.length
    const tooBig = incoming.filter((f) => f.size > MAX_ATTACHMENT_BYTES)
    const empty = incoming.filter((f) => f.size === 0)
    const ok = incoming.filter((f) => f.size > 0 && f.size <= MAX_ATTACHMENT_BYTES).slice(0, Math.max(0, room))
    const problems: string[] = []
    if (tooBig.length) problems.push(`${tooBig.map((f) => f.name).join(', ')} ${tooBig.length === 1 ? 'is' : 'are'} over ${formatSize(MAX_ATTACHMENT_BYTES)}.`)
    if (empty.length) problems.push(`${empty.map((f) => f.name).join(', ')} ${empty.length === 1 ? 'is' : 'are'} empty.`)
    if (incoming.length - tooBig.length - empty.length > ok.length) problems.push(`You can attach up to ${MAX_ATTACHMENTS} files to a message.`)
    setError(problems.length ? problems.join(' ') : null)
    if (!ok.length) return
    setFiles((cur) => [
      ...cur,
      ...ok.map((f) => {
        const isImage = isImageName(f.name, f.type)
        // Clipboard images arrive as "image.png" with no useful name; keep it short and clear.
        const name = f.name && f.name !== 'image.png' ? f.name : `Pasted image ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.png`
        return { id: crypto.randomUUID(), file: f, name, size: f.size, isImage, preview: isImage && f.type.startsWith('image/') ? URL.createObjectURL(f) : null }
      }),
    ])
  }, [])

  const remove = useCallback((id: string) => {
    setError(null)
    setFiles((cur) => {
      const gone = cur.find((f) => f.id === id)
      if (gone?.preview) URL.revokeObjectURL(gone.preview)
      return cur.filter((f) => f.id !== id)
    })
  }, [])

  const clear = useCallback(() => {
    filesRef.current.forEach((f) => f.preview && URL.revokeObjectURL(f.preview))
    setFiles([])
    setError(null)
  }, [])

  /** Read every file, for sending. */
  const payload = useCallback(async (): Promise<Attachment[]> => Promise.all(filesRef.current.map(async (f) => ({ name: f.name, mime: f.file.type, data: await readBase64(f.file) }))), [])

  return { files, error, add, remove, clear, payload, setError }
}
