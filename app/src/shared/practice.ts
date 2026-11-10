/**
 * The practice task's files (.kiro/specs/first-run-and-release): a receipt PDF and an expense
 * form page with invented numbers, so a new user can watch a ghost do the hero task without
 * touching anything of theirs. Pure: these functions only build bytes and text.
 */

/**
 * The starter task that names files. Klip makes those files itself (a receipt PDF and an expense
 * form with invented numbers), so choosing it starts the practice task and the first click works,
 * instead of asking the user to have a receipt in Downloads.
 */
export const PRACTICE_STARTER = 'Try a practice task: copy the totals from a made-up receipt into a made-up expense form.'

export const isPracticeStarter = (text: string): boolean => text === PRACTICE_STARTER

export interface PracticeItem {
  label: string
  cents: number
}

/** Invented. Nothing here is anyone's real spending. */
export const PRACTICE_ITEMS: readonly PracticeItem[] = [
  { label: 'Corner Cafe', cents: 1240 },
  { label: 'Taxi to airport', cents: 2800 },
  { label: 'Parking', cents: 960 },
]

export const totalCents = (items: readonly PracticeItem[]): number => items.reduce((n, i) => n + i.cents, 0)

/** 1240 as "$12.40". */
export function dollars(cents: number): string {
  return `$${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`
}

/** PDF string syntax: backslashes and parentheses escaped. The receipt is plain ASCII. */
const pdfText = (s: string): string => s.replace(/[^\x20-\x7e]/g, '?').replace(/([\\()])/g, '\\$1')

/**
 * A one-page PDF with a line per item and a total, in Helvetica. A page of text is a few
 * hundred bytes of fixed syntax, so no PDF library is needed.
 */
const enc = new TextEncoder()
const bytes = (s: string): number => enc.encode(s).length

export function buildReceiptPdf(items: readonly PracticeItem[] = PRACTICE_ITEMS): Uint8Array {
  const lines = ['Practice receipt', '', ...items.map((i) => `${i.label}    ${dollars(i.cents)}`), '', `Total    ${dollars(totalCents(items))}`]
  const content = ['BT', '/F1 18 Tf', '72 700 Td', '26 TL', ...lines.map((l, i) => `${i === 0 ? '' : 'T* '}(${pdfText(l)}) Tj`), 'ET'].join('\n')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${bytes(content)} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((body, i) => {
    offsets.push(bytes(out))
    out += `${i + 1} 0 obj\n${body}\nendobj\n`
  })
  const xref = bytes(out)
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  // Every character is printable ASCII (pdfText), so UTF-8 and Latin-1 are the same bytes.
  return enc.encode(out)
}

const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/**
 * The expense form. It sends nothing anywhere: the Content Security Policy forbids every
 * network request and form post, and Submit only swaps the page for a thank-you line.
 */
export function buildExpenseForm(items: readonly PracticeItem[] = PRACTICE_ITEMS): string {
  const field = (id: string, label: string) => `<label for="${id}">${escapeHtml(label)}</label><input id="${id}" name="${id}" inputmode="decimal" autocomplete="off" />`
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'" />
<title>Expense report (practice)</title>
<style>
  body { font: 16px system-ui, sans-serif; max-width: 420px; margin: 48px auto; padding: 0 16px; color: #1c1928; }
  h1 { font-size: 22px; }
  form { display: grid; gap: 10px; }
  label { font-weight: 600; margin-top: 6px; }
  input { font: inherit; padding: 8px 10px; border: 1px solid #b9b2d0; border-radius: 8px; }
  button { margin-top: 14px; font: inherit; font-weight: 600; padding: 10px 14px; border: 0; border-radius: 10px; background: #6448d6; color: #fff; cursor: pointer; }
  .note { color: #534c6a; font-size: 14px; }
</style>
</head>
<body>
<h1>Expense report</h1>
<p class="note">A practice form with made-up numbers. Nothing you type here is sent anywhere.</p>
<form id="f">
${items.map((it, i) => field(`item${i + 1}`, it.label)).join('\n')}
${field('total', 'Total')}
<button type="submit">Submit</button>
</form>
<script>
  document.getElementById('f').addEventListener('submit', function (e) {
    e.preventDefault()
    document.body.innerHTML = '<h1>Thanks</h1><p>Nothing was sent. This was a practice form.</p>'
  })
</script>
</body>
</html>
`
}

/** What the ghost is asked to do. The folder is a path on this Mac; the data is invented. */
export function practicePrompt(dir: string): string {
  return `This is a practice task with made-up files. Copy the amounts from receipt.pdf (in ${dir}) into the matching fields of the expense report form that is open in my browser, including the total. Then stop before Submit and tell me what you filled in.`
}
