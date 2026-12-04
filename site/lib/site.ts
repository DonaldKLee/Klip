/** Facts the site states in more than one place. Change them here. */

export const VERSION = '0.1.0'
export const REPO_URL = 'https://github.com/DonaldKLee/Klip'
export const RELEASES_URL = `${REPO_URL}/releases`
export const ISSUES_URL = `${REPO_URL}/issues`
/** The newest release on GitHub, where the .dmg is attached. Every Download button goes here. */
export const LATEST_URL = `${RELEASES_URL}/latest`
/** The CI release workflow (.github/workflows/release.yml) uploads the .dmg under this fixed name, so the link never changes. */
export const DMG_NAME = 'Klip-arm64.dmg'
/** GitHub serves the newest release's asset with this name. */
export const DOWNLOAD_URL = `${RELEASES_URL}/latest/download/${DMG_NAME}`
export const DMG_SIZE = '128 MB'
/**
 * The product trailer on YouTube. Set the ID (the part after `watch?v=`) here or in
 * NEXT_PUBLIC_YOUTUBE_ID once the video is public, and the "Watch the trailer" section
 * renders a click-to-play embed. Left empty, that section shows the live demo instead,
 * so the page never ships an empty video box.
 */
export const YOUTUBE_ID = process.env.NEXT_PUBLIC_YOUTUBE_ID ?? ''
/** True once a trailer ID is set, so the page can render the "Watch the trailer" section. */
export const hasVideo = () => YOUTUBE_ID.trim().length > 0
/** Where the site is hosted, for share previews. Set NEXT_PUBLIC_SITE_URL when you deploy. */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:5310'
/** Next adds this to links and its own files, but not to a plain <img>. */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? ''
export const LEGAL_UPDATED = 'November 2, 2026'

export type LookId = 'mist' | 'frost' | 'ember' | 'moss' | 'dusk' | 'rose'
export type CostumeId =
  | 'witch-hat' | 'bolts' | 'cape' | 'pumpkin' | 'bow-tie' | 'scarf' | 'shades' | 'headphones' | 'top-hat' | 'horns' | 'halo' | 'crown'
  | 'baseball-cap' | 'laptop' | 'lab-coat' | 'suit' | 'mustache' | 'santa-hat' | 'antlers' | 'xmas-lights' | 'candy-cane'
export type HairId = 'middle-part' | 'quiff' | 'curly-bob' | 'space-buns' | 'mohawk' | 'long-waves' | 'middle-perm' | 'afro' | 'sprout'
export type AgentId = 'kiro' | 'claude' | 'codex'

/** Klip's body and paperclip per look, from app/scripts/klip-sprites.py. */
export const LOOKS: Record<LookId, { name: string; body: string; clip: string }> = {
  mist: { name: 'Mist', body: '#cfc6f7', clip: '#f5b23e' },
  frost: { name: 'Frost', body: '#5db8f0', clip: '#f5b23e' },
  ember: { name: 'Ember', body: '#f5b23e', clip: '#7b5cf0' },
  moss: { name: 'Moss', body: '#6cc66a', clip: '#f5b23e' },
  dusk: { name: 'Dusk', body: '#9877ee', clip: '#f5b23e' },
  rose: { name: 'Rose', body: '#ee7bb0', clip: '#f5b23e' },
}
export const LOOK_IDS = Object.keys(LOOKS) as LookId[]

export const AGENTS: Record<AgentId, { name: string; short: string }> = {
  kiro: { name: 'Kiro CLI', short: 'Kiro' },
  claude: { name: 'Claude Code', short: 'Claude' },
  codex: { name: 'Codex', short: 'Codex' },
}

/** The demo crew. Names come from the app's Halloween name list. */
export const CREW: readonly { look: LookId; name: string; agent: AgentId }[] = [
  { look: 'frost', name: 'Wisp', agent: 'claude' },
  { look: 'moss', name: 'Bramble', agent: 'kiro' },
  { look: 'ember', name: 'Cinder', agent: 'codex' },
  { look: 'dusk', name: 'Hex', agent: 'claude' },
  { look: 'rose', name: 'Mallow', agent: 'kiro' },
  { look: 'mist', name: 'Moth', agent: 'codex' },
]


/** Costumes and hairstyles from the app (app/src/shared/achievements.ts), with how they unlock. */
export const COSTUMES: readonly { id: CostumeId; name: string; hint: string }[] = [
  { id: 'bow-tie', name: 'Bow tie', hint: 'Finish your first task' },
  { id: 'scarf', name: 'Scarf', hint: 'Finish 3 tasks' },
  { id: 'witch-hat', name: 'Witch hat', hint: 'Let an agent use your Mac once' },
  { id: 'shades', name: 'Shades', hint: 'Ask about your screen' },
  { id: 'headphones', name: 'Headphones', hint: 'Finish 5 tasks' },
  { id: 'bolts', name: 'Neck bolts', hint: 'Finish a task across 3 apps' },
  { id: 'cape', name: 'Vampire cape', hint: 'Say no to an agent once' },
  { id: 'pumpkin', name: 'Pumpkin pail', hint: 'Finish 10 tasks' },
  { id: 'top-hat', name: 'Top hat', hint: 'Approve 10 important steps' },
  { id: 'horns', name: 'Little horns', hint: 'Finish 25 tasks' },
  { id: 'halo', name: 'Halo', hint: 'Finish 50 tasks' },
  { id: 'crown', name: 'Crown', hint: 'Have 5 agents' },
  { id: 'baseball-cap', name: 'Baseball cap', hint: 'Let agents use your Mac 3 times' },
  { id: 'mustache', name: 'Mustache', hint: 'Approve 5 important steps' },
  { id: 'laptop', name: 'Laptop', hint: 'Run a Routine' },
  { id: 'santa-hat', name: 'Santa hat', hint: 'Finish 6 tasks' },
  { id: 'antlers', name: 'Reindeer antlers', hint: 'Finish 15 tasks' },
  { id: 'candy-cane', name: 'Candy cane', hint: 'Approve 25 important steps' },
  { id: 'xmas-lights', name: 'Christmas lights', hint: 'Save 2 Routines' },
  { id: 'lab-coat', name: 'Lab coat', hint: 'Ask about your screen 15 times' },
  { id: 'suit', name: 'Suit', hint: 'Turn on a Scheduled routine' },
]

export const HAIRSTYLES: readonly { id: HairId; name: string; hint: string }[] = [
  { id: 'middle-part', name: 'Middle part', hint: 'Finish 2 tasks' },
  { id: 'quiff', name: 'Quiff', hint: 'Have 2 agents' },
  { id: 'curly-bob', name: 'Curly bob', hint: 'Finish 7 tasks' },
  { id: 'space-buns', name: 'Space buns', hint: 'Ask about your screen 5 times' },
  { id: 'mohawk', name: 'Mohawk', hint: 'Let agents use your Mac 10 times' },
  { id: 'long-waves', name: 'Long waves', hint: 'Finish 20 tasks' },
  { id: 'middle-perm', name: 'Middle-part perm', hint: 'Save your first Routine' },
  { id: 'afro', name: 'Afro', hint: 'Run Routines 5 times' },
  { id: 'sprout', name: 'Sprout', hint: 'Say yes to a habit offer' },
]
