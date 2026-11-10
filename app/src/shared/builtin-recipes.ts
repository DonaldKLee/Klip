/**
 * Routines that ship with Klip (docs/10-proactive-mode-lld.md, section 14). Verified facts
 * and the guesses that offer real work (Copying by hand, Stuck?, Inbox) are on; comments on
 * how you spend your time are off until the user turns them on in Routines. "Meeting soon"
 * turns on with the calendar in Settings → Proactive.
 */

import { ANY_BROWSER, parseRecipe, type Attention, type Recipe, type SignalClass } from './recipes'

const at = 0

const RAW: Recipe[] = [
  {
    id: 'builtin-agent-finished',
    name: 'Agent finished',
    enabled: true,
    when: { on: 'agent', agent: 'any', event: 'stop' },
    // A short break, not a long absence: a bubble nobody is around to see is wasted.
    conditions: [{ if: 'idleAtLeast', seconds: 30 }],
    steps: [
      {
        do: 'say',
        text: '{agent} is done. Want ideas for what’s next?',
        choices: [
          { label: 'Look at my screen', then: { do: 'glance', question: 'Suggest 3 next steps for what I’m building, from what you see.' } },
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
        text: 'Copied from {from} to {to} {rounds} times. Take over?',
        choices: [
          {
            label: 'Take over',
            then: {
              do: 'task',
              ask: 'Anything I should know? Return to start',
              prompt: 'I’ve been copying things from one app into another by hand, one at a time. Look at my screen, work out what I’m copying and where each piece goes, and do the rest the same way. Tell me what you did. Ask before submitting, sending, saving or deleting anything.',
            },
          },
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
    enabled: false,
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
    enabled: true,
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
    enabled: false,
    when: { on: 'state', state: 'distracted', forMin: 5 },
    conditions: [{ if: 'agents', working: false }],
    steps: [{ do: 'say', text: 'Five minutes on this site. Set a timer?', choices: [{ label: 'Start a 5-minute timer', then: { do: 'timer', minutes: 5 } }] }],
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
    enabled: true,
    when: { on: 'title', bundleId: ANY_BROWSER, contains: 'inbox (' },
    conditions: [{ if: 'between', from: '09:00', to: '18:00' }],
    steps: [{ do: 'say', text: 'Inbox is open. Triage it with me after this?', choices: [{ label: 'Triage', then: { do: 'task', prompt: 'Help me triage my inbox in the browser. Ask before archiving or sending anything.' } }] }],
    cooldownMin: 1440,
    auto: false,
    origin: 'builtin',
    createdAt: at + 5,
  },
  {
    // Off until the user wants it: a page title with "error" in it is a guess, and an offer of help only.
    id: 'builtin-explain-error',
    name: 'Explain this error',
    enabled: false,
    when: { on: 'title', bundleId: ANY_BROWSER, contains: 'error' },
    conditions: [],
    steps: [{ do: 'say', text: 'That looks like an error. Want it explained?', choices: [{ label: 'Explain it', then: { do: 'glance', question: 'There is an error on my screen. Say in plain words what it means and the one next step I should take. If there is no error in view, say so.' } }] }],
    cooldownMin: 60,
    auto: false,
    origin: 'builtin',
    createdAt: at + 13,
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
  {
    id: 'builtin-tip-panel',
    name: 'Open from anywhere',
    enabled: false,
    when: { on: 'klip', event: 'panel_clicks' },
    conditions: [],
    steps: [{ do: 'say', text: 'You open this by clicking me. {shortcut} opens it from anywhere.' }],
    cooldownMin: 10080,
    auto: false,
    origin: 'builtin',
    createdAt: at + 10,
  },
  {
    id: 'builtin-tip-hide',
    name: 'Hide from anywhere',
    enabled: false,
    when: { on: 'klip', event: 'hide_menu' },
    conditions: [],
    steps: [{ do: 'say', text: 'Hiding agents from the menu bar? {shortcut} does it from anywhere.' }],
    cooldownMin: 10080,
    auto: false,
    origin: 'builtin',
    createdAt: at + 11,
  },
  {
    id: 'builtin-tip-stop',
    name: 'Stop from anywhere',
    enabled: false,
    when: { on: 'klip', event: 'stop_button' },
    conditions: [],
    steps: [{ do: 'say', text: 'Esc or {shortcut} stops an agent from any app.' }],
    cooldownMin: 10080,
    auto: false,
    origin: 'builtin',
    createdAt: at + 12,
  },
  {
    id: 'builtin-agent-needs-you',
    name: 'Agent needs you',
    enabled: true,
    // A dot on the helper the moment an agent stops to ask something. No bubble: it may be on your screen already.
    when: { on: 'agent', agent: 'any', event: 'waiting' },
    conditions: [],
    steps: [{ do: 'say', text: '{agent} needs you.' }],
    cooldownMin: 5,
    auto: false,
    origin: 'builtin',
    createdAt: at + 13,
  },
  {
    id: 'builtin-agent-waiting-long',
    name: 'Agent still waiting',
    enabled: true,
    // Two minutes on, with you in another app: one bubble for every agent that waits, never one each.
    when: { on: 'agent', agent: 'any', event: 'waiting', afterMin: 2 },
    conditions: [],
    steps: [{ do: 'say', text: 'Waiting on you: {agent}.' }],
    cooldownMin: 10,
    auto: false,
    origin: 'builtin',
    createdAt: at + 14,
  },
]

/**
 * Only exists during a focus session (docs/12, section 3.4): a short comment when you drift
 * to a distracting site. It isn't in BUILTIN_RECIPES, so it never shows in Routines, and the
 * session, not a switch, is what turns it on.
 */
export const FOCUS_DRIFT_ID = 'builtin-focus-drift'
export const FOCUS_DRIFT: Recipe = parseRecipe({
  id: FOCUS_DRIFT_ID,
  name: 'Back to focus',
  enabled: true,
  when: { on: 'state', state: 'distracted', forMin: 1 },
  conditions: [],
  steps: [{ do: 'say', text: 'Off track? Your focus session is still going.' }],
  cooldownMin: 5,
  auto: false,
  origin: 'builtin',
  createdAt: at + 9,
})

/** Checked by the same parser as every other recipe, so a typo here fails the tests. */
export const BUILTIN_RECIPES: readonly Recipe[] = RAW.map((r) => parseRecipe(r))

/**
 * Class and loudness by routine id, kept apart from the routine so a model can't claim them:
 * a proposal gets a fresh id, so it's always an Inference with a bubble.
 */
const TRAITS: Readonly<Record<string, { signal: SignalClass; attention: Attention }>> = {
  'builtin-agent-finished': { signal: 'fact', attention: 'bubble' },
  'builtin-agent-needs-you': { signal: 'fact', attention: 'ambient' },
  'builtin-agent-waiting-long': { signal: 'fact', attention: 'bubble' },
  'builtin-meeting-soon': { signal: 'fact', attention: 'bubble' },
  'builtin-meeting-quiet': { signal: 'fact', attention: 'silent' },
  'builtin-copy-loop': { signal: 'inference', attention: 'bubble' },
  'builtin-stuck': { signal: 'inference', attention: 'bubble' },
  'builtin-inbox': { signal: 'inference', attention: 'bubble' },
  'builtin-explain-error': { signal: 'inference', attention: 'bubble' },
  'builtin-focus-streak': { signal: 'wellbeing', attention: 'ambient' },
  'builtin-wind-down': { signal: 'wellbeing', attention: 'ambient' },
  [FOCUS_DRIFT_ID]: { signal: 'inference', attention: 'bubble' },
  // Comments on how you use Klip, not offers of work: off by default, and they follow the wellbeing rules.
  'builtin-tip-panel': { signal: 'wellbeing', attention: 'bubble' },
  'builtin-tip-hide': { signal: 'wellbeing', attention: 'bubble' },
  'builtin-tip-stop': { signal: 'wellbeing', attention: 'bubble' },
  'builtin-doomscroll': { signal: 'wellbeing', attention: 'bubble' },
  'builtin-agent-still-going': { signal: 'wellbeing', attention: 'bubble' },
}

export function signalOf(r: Pick<Recipe, 'id'>): SignalClass {
  return TRAITS[r.id]?.signal ?? 'inference'
}

export function attentionOf(r: Pick<Recipe, 'id'>): Attention {
  return TRAITS[r.id]?.attention ?? 'bubble'
}

/** Words that shipped before and have been rewritten. A stored copy of a built-in gets the new ones. */
export const RETIRED_TEXT: ReadonlySet<string> = new Set(['You’ve been on there a while. Even I’m bored.', 'You’ve copied from {from} into {to} {rounds} times. Want me to do the rest?', 'Copied from {from} to {to} {rounds} times. Do the rest?'])
