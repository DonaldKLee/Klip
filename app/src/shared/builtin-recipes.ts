/**
 * Routines that ship with Klip (docs/10-proactive-mode-lld.md, section 14). Agent finished,
 * Copying by hand, Focus streak and Doomscroll are on; the user turns the others on in Routines. "Meeting soon" needs the calendar
 * turned on in Settings → Proactive.
 */

import { ANY_BROWSER, parseRecipe, type Recipe } from './recipes'

const at = 0

const RAW: Recipe[] = [
  {
    id: 'builtin-agent-finished',
    name: 'Agent finished',
    enabled: true,
    when: { on: 'agent', agent: 'any', event: 'stop' },
    conditions: [{ if: 'idleAtLeast', seconds: 120 }],
    steps: [
      {
        do: 'say',
        text: '{agent} is done. Want ideas for what’s next?',
        choices: [
          { label: 'Look at my screen', then: { do: 'glance', question: 'Suggest 3 next steps for what I’m building, from what you see.' } },
          { label: 'Not now', then: { do: 'mood', mood: 'cheer' } },
        ],
      },
    ],
    cooldownMin: 15,
    auto: false,
    origin: 'builtin',
    createdAt: at,
  },
  {
    id: 'builtin-copy-loop',
    name: 'Copying by hand',
    enabled: true,
    when: { on: 'copyLoop' },
    conditions: [],
    steps: [
      {
        do: 'say',
        text: 'You’ve copied from {from} into {to} {rounds} times. Want me to do the rest?',
        choices: [
          {
            label: 'Do the rest',
            then: {
              do: 'task',
              prompt: 'I’ve been copying things from one app into another by hand, one at a time. Look at my screen, work out what I’m copying and where each piece goes, and do the rest the same way. Tell me what you did. Ask before submitting, sending, saving or deleting anything.',
            },
          },
          { label: 'Not now', then: { do: 'mood', mood: 'cheer' } },
        ],
      },
    ],
    cooldownMin: 30,
    auto: false,
    origin: 'builtin',
    createdAt: at,
  },
  {
    id: 'builtin-focus-streak',
    name: 'Focus streak',
    enabled: true,
    when: { on: 'state', state: 'focused', forMin: 50 },
    conditions: [],
    steps: [{ do: 'mood', mood: 'glow' }, { do: 'say', text: '50 minutes straight. Stretch?' }],
    cooldownMin: 60,
    auto: false,
    origin: 'builtin',
    createdAt: at + 1,
  },
  {
    id: 'builtin-stuck',
    name: 'Stuck?',
    enabled: false,
    when: { on: 'state', state: 'idle', forMin: 3, from: ['focused'] },
    conditions: [],
    steps: [{ do: 'say', text: 'Stuck? Want a fresh pair of eyes?', choices: [{ label: 'Look at my screen', then: { do: 'glance', question: 'What might I be stuck on? One or two suggestions.' } }] }],
    cooldownMin: 60,
    auto: false,
    origin: 'builtin',
    createdAt: at + 2,
  },
  {
    id: 'builtin-doomscroll',
    name: 'Doomscroll',
    enabled: true,
    when: { on: 'state', state: 'distracted', forMin: 5 },
    conditions: [{ if: 'agents', working: false }],
    steps: [{ do: 'say', text: 'You’ve been on there a while. Even I’m bored.' }],
    cooldownMin: 60,
    auto: false,
    origin: 'builtin',
    createdAt: at + 3,
  },
  {
    id: 'builtin-agent-still-going',
    name: 'Agent still going',
    enabled: false,
    when: { on: 'state', state: 'distracted', forMin: 5 },
    conditions: [{ if: 'agents', working: true }],
    steps: [{ do: 'say', text: 'Your agent’s still working. Back in 5?' }],
    cooldownMin: 30,
    auto: false,
    origin: 'builtin',
    createdAt: at + 4,
  },
  {
    id: 'builtin-inbox',
    name: 'Inbox',
    enabled: false,
    when: { on: 'title', bundleId: ANY_BROWSER, contains: 'inbox (' },
    conditions: [{ if: 'between', from: '09:00', to: '18:00' }],
    steps: [{ do: 'say', text: 'Inbox is open. Triage it with me after this?', choices: [{ label: 'Triage', then: { do: 'task', prompt: 'Help me triage my inbox in the browser. Ask before archiving or sending anything.' } }] }],
    cooldownMin: 1440,
    auto: false,
    origin: 'builtin',
    createdAt: at + 5,
  },
  {
    id: 'builtin-wind-down',
    name: 'Wind down',
    enabled: false,
    when: { on: 'state', state: 'winding_down', forMin: 30 },
    conditions: [],
    steps: [{ do: 'mood', mood: 'sleepy' }, { do: 'say', text: 'It’s late. Save your work?' }],
    cooldownMin: 1440,
    auto: false,
    origin: 'builtin',
    createdAt: at + 6,
  },
  {
    // Add a Shortcut step (one that turns on Do Not Disturb) in Routines to go further.
    id: 'builtin-meeting-quiet',
    name: 'Meeting quiet',
    enabled: false,
    when: { on: 'meeting', edge: 'start' },
    conditions: [],
    steps: [{ do: 'mood', mood: 'sleepy' }],
    cooldownMin: 5,
    auto: false,
    origin: 'builtin',
    createdAt: at + 7,
  },
  {
    id: 'builtin-meeting-soon',
    name: 'Meeting soon',
    enabled: false,
    when: { on: 'calendar', minutesBefore: 3 },
    conditions: [],
    steps: [{ do: 'say', text: 'Your next meeting starts in {nextEventIn}.', choices: [{ label: 'Join', then: { do: 'open', target: { kind: 'eventLink' } } }] }],
    cooldownMin: 5,
    auto: false,
    origin: 'builtin',
    createdAt: at + 8,
  },
]

/** Checked by the same parser as every other recipe, so a typo here fails the tests. */
export const BUILTIN_RECIPES: readonly Recipe[] = RAW.map((r) => parseRecipe(r))
