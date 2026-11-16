/** Every keyboard shortcut in one place (⌘/). Global ones show the keys that actually registered. */

import type { AppSnapshot } from '@shared/ipc'
import { formatAccelerator } from '../shared/describe'

export function Shortcuts({ snap }: { snap: AppSnapshot | null }) {
  const g = snap?.shortcuts
  const global = (k: string | null | undefined) => (k ? formatAccelerator(k) : 'Taken by another app')
  const rows: { group: string; items: [string, string][] }[] = [
    {
      group: 'Anywhere on your Mac',
      items: [
        ['Quick bar: ask or assign in one line', global(g?.quickBar)],
        ['Talk to an agent (again to send)', global(g?.dictate)],
        ['Open Klip', global(g?.panel)],
        ['Stop every agent', global(g?.stopAll)],
        ['Hide or show agents', global(g?.hideAll)],
        ['Pause or resume nudges', global(g?.pause)],
        ['Stop an agent using your Mac', 'Esc, or Stop in the top right corner'],
      ],
    },
    {
      group: 'In Klip',
      items: [
        ['Pick agent 1 to 5', '⌘1 – ⌘5'],
        ['Move the selected agent up or down', '⌥↑ · ⌥↓'],
        ['New agent', '⌘⇧N'],
        ['New chat', '⌘N'],
        ['Dictate', '⌘D'],
        ['Send · new line', 'Return · ⇧Return'],
        ['Go to the approval card', '⌘J'],
        ['Approve · decline the card you’re on', '⌘Return · ⌘Delete'],
        ['Leave the card, keep it open', 'Esc'],
        ['This list', '⌘/'],
        ['Back, or close the window', 'Esc'],
      ],
    },
    {
      group: 'In the quick bar',
      items: [
        ['Pick agent 1 to 5', '⌘1 – ⌘5'],
        ['Ask about my screen', '⌘G'],
        ['Break this down into a specs doc', '⌘B'],
        ['Remote control on or off', '⌘R'],
      ],
    },
  ]
  return (
    <div className="shortcuts">
      {rows.map((r) => (
        <section key={r.group} className="section" aria-label={r.group}>
          <h2 className="section__title">{r.group}</h2>
          <dl className="keys">
            {r.items.map(([what, keys]) => (
              <div key={what} className="keys__row">
                <dt>{what}</dt>
                <dd>
                  <kbd>{keys}</kbd>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <p className="section__note">There’s no shortcut that approves from anywhere: approving is always a click or a key press on the card itself.</p>
    </div>
  )
}
