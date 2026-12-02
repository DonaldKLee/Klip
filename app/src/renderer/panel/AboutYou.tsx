import { useEffect, useState } from 'react'
import { ABOUT_FIELDS, EMPTY_ABOUT, MAX_FIELD_CHARS, MAX_LINKS, type AboutField, type AboutMe } from '@shared/about-me'

/** Labels and input hints, in the order the page shows them. */
const FIELDS: { id: AboutField; label: string; placeholder: string; type?: string }[] = [
  { id: 'fullName', label: 'Full name', placeholder: 'Ashley Park' },
  { id: 'preferredName', label: 'Preferred name', placeholder: 'Ash' },
  { id: 'email', label: 'Email', placeholder: 'ashley@example.com', type: 'email' },
  { id: 'phone', label: 'Phone', placeholder: '(555) 010-0100', type: 'tel' },
  { id: 'location', label: 'City and country', placeholder: 'Toronto, Canada' },
  { id: 'headline', label: 'Headline', placeholder: 'Product designer' },
  { id: 'school', label: 'School', placeholder: 'University of Waterloo' },
  { id: 'degree', label: 'Degree', placeholder: 'BSc Computer Science' },
  { id: 'gradYear', label: 'Graduation year', placeholder: '2024' },
]

/**
 * About you: a few optional, local-only facts Klip uses to fill forms. Composes labelled inputs
 * and link rows, saved through getAboutMe/setAboutMe. A value that looks like a secret is refused
 * with an inline error; nothing here leaves the Mac except inside a form-fill prompt.
 */
export function AboutYou() {
  const [me, setMe] = useState<AboutMe>(EMPTY_ABOUT)
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<{ field?: string; message: string } | null>(null)

  useEffect(() => {
    void window.kirogo.getAboutMe().then((v) => {
      setMe(v && typeof v === 'object' ? { fields: v.fields ?? {}, links: v.links ?? [] } : EMPTY_ABOUT)
      setLoaded(true)
    })
  }, [])

  const dirty = () => {
    setSaved(false)
    setError(null)
  }
  const setField = (id: AboutField, value: string) => {
    dirty()
    setMe((m) => ({ ...m, fields: { ...m.fields, [id]: value } }))
  }
  const setLink = (i: number, key: 'label' | 'url', value: string) => {
    dirty()
    setMe((m) => ({ ...m, links: m.links.map((l, j) => (j === i ? { ...l, [key]: value } : l)) }))
  }
  const addLink = () => {
    dirty()
    setMe((m) => (m.links.length >= MAX_LINKS ? m : { ...m, links: [...m.links, { label: '', url: '' }] }))
  }
  const removeLink = (i: number) => {
    dirty()
    setMe((m) => ({ ...m, links: m.links.filter((_, j) => j !== i) }))
  }

  const save = async () => {
    setSaving(true)
    setError(null)
    const res = await window.kirogo.setAboutMe(me)
    setSaving(false)
    if (res.ok) {
      setSaved(true)
      return
    }
    setError({ field: res.field, message: res.error })
  }

  const clear = async () => {
    setMe(EMPTY_ABOUT)
    setSaved(false)
    setError(null)
    await window.kirogo.setAboutMe(EMPTY_ABOUT)
  }

  if (!loaded) return <span className="skeleton skeleton--block" aria-busy="true" />

  return (
    <>
      <p className="scope-note">Klip sends these to your AI app only when you ask it to fill a form.</p>
      <ul className="ilist">
        {FIELDS.map((f) => (
          <li key={f.id} className="irow irow--field">
            <label className="irow__text">
              <span className="irow__label">{f.label}</span>
              <input
                className="field__input"
                type={f.type ?? 'text'}
                value={me.fields[f.id] ?? ''}
                maxLength={MAX_FIELD_CHARS}
                placeholder={f.placeholder}
                onChange={(e) => setField(f.id, e.target.value)}
              />
              {error?.field === f.id && <span className="field__error">{error.message}</span>}
            </label>
          </li>
        ))}
      </ul>

      <h3 className="ihead ihead--section">Links</h3>
      <p className="scope-note">Up to {MAX_LINKS}. A label and a web address, like Portfolio and ashleypark.design.</p>
      <ul className="ilist">
        {me.links.map((l, i) => (
          <li key={i} className="irow irow--field">
            <div className="field__link">
              <input className="field__input field__input--label" type="text" value={l.label} maxLength={MAX_FIELD_CHARS} placeholder="Portfolio" aria-label={`Link ${i + 1} label`} onChange={(e) => setLink(i, 'label', e.target.value)} />
              <input className="field__input" type="text" value={l.url} maxLength={MAX_FIELD_CHARS} placeholder="ashleypark.design" aria-label={`Link ${i + 1} address`} onChange={(e) => setLink(i, 'url', e.target.value)} />
              <button type="button" className="btn btn--secondary btn--small" aria-label={`Remove link ${i + 1}`} onClick={() => removeLink(i)}>
                Remove
              </button>
            </div>
          </li>
        ))}
        {me.links.length < MAX_LINKS && (
          <li>
            <button type="button" className="btn btn--secondary btn--small" onClick={addLink}>
              Add a link
            </button>
          </li>
        )}
      </ul>

      {error && !error.field && <p className="section__error">{error.message}</p>}

      <div className="field__actions">
        <button type="button" className="btn btn--secondary btn--small" onClick={() => void clear()}>
          Clear
        </button>
        <button type="button" className="btn btn--primary btn--small" disabled={saving} onClick={() => void save()}>
          {saving ? 'Saving…' : saved ? 'Saved' : 'Save'}
        </button>
      </div>
      <p className="scope-note">Klip won’t keep passwords, card numbers or ID numbers. Stored only on this Mac; "Delete everything" on the This Mac page erases it.</p>
    </>
  )
}
