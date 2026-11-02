import { CloseIcon, FileIcon } from './icons'
import { formatSize, type Picked } from './useAttachments'

/** Files waiting to be sent: an image thumbnail or a file icon, the name and size, and × to remove. */
export function AttachmentChips({ files, onRemove, disabled = false }: { files: readonly Picked[]; onRemove: (id: string) => void; disabled?: boolean }) {
  if (files.length === 0) return null
  return (
    <ul className="attach" aria-label="Attached files">
      {files.map((f) => (
        <li key={f.id} className="attach__item" title={`${f.name}, ${formatSize(f.size)}`}>
          {f.preview ? <img className="attach__thumb" src={f.preview} alt="" /> : <span className="attach__icon" aria-hidden="true"><FileIcon /></span>}
          <span className="attach__text">
            <span className="attach__name">{f.name}</span>
            <span className="attach__size">{formatSize(f.size)}</span>
          </span>
          <button type="button" className="attach__remove" aria-label={`Remove ${f.name}`} disabled={disabled} onClick={() => onRemove(f.id)}>
            <CloseIcon />
          </button>
        </li>
      ))}
    </ul>
  )
}
