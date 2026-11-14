# Wellbeing and reading tips (D74, D76)

Four tips inside the Assistant (proactive mode), which stays opt-in behind its pact. Each is decided by pure code in `app/src/shared`; no model decides whether to show one. Every existing gate applies: a pause in typing, no meeting or call, no full screen (except Doomscroll over a full-screen feed), no agent using the Mac, focus sessions, quiet hours, study mode, Pause, the daily budget and the back-off ladder.

## The tips

| Tip | Group | On by default | When | Bubble | Choices | At most |
|---|---|---|---|---|---|---|
| Break | Health | Yes | 50 minutes of use with no 5-minute break or lock | "50 minutes in. Stand up, look 20 feet away for 20 seconds?" | Done, In 10 min | Once per stretch; 4 health tips a day |
| Welcome back | Productivity | Yes | First input after 5 to 30 minutes away from mostly work | "Welcome back. You were in {app}. Pick up where you left off?" | Go back | Once an hour |
| Doomscroll | Focus | Yes | 5 minutes of steady scrolling on a feed with almost no typing, or 5 minutes on a distracting site | "Five minutes here. Want a 5-minute timer?" | 5-min timer, Back to {last work app} | Once an hour |
| TL;DR | Productivity | Yes | The same article-looking tab for 2+ minutes, scrolling every few seconds, almost no typing | "Long read? Want a 3-line TL;DR?" | TL;DR | Once per page, once every 30 minutes |

TL;DR ships on because spotting a long read uses no page text. The page is read only after the tap.

## Signals

- **Continuous use** (`shared/wellbeing.ts`): seconds since any input, and the lock. One implementation; a gap of 5+ minutes or a lock starts a new stretch.
- **Feed or reading** (`shared/reading.ts`, `readingState`): the last 10 minutes of samples the classifier keeps, using seconds since the last scroll, seconds since the last key, the front app, the tab title and the site's name.
- **Feeds** (`shared/domains.ts`): x.com, twitter.com, reddit.com, tiktok.com, instagram.com, facebook.com, threads.net, youtube.com, plus the user's own (Settings → Assistant → Focus → Distracting sites takes a title word or a site name). YouTube Shorts is caught by its title.
- **Articles** (`isArticle`): publishing and news domains, blog subdomains, or title hints ("8 min read", " – Medium", "How …"). Never a feed or a place you work (google.com, github.com, notion.so and similar).

## Privacy

- Two new facts, named in pact 5: **the site's name** (a bare host like medium.com: never the address, path, query or page) and **seconds since the last scroll**. The sensor reads them only after the user accepts pact 5, and main drops them unread without it.
- Both stay in memory, are never logged, stored or put in the habit log, and are wiped with titles on lid close, lock, sleep, quit or turning the Assistant off.
- TL;DR's "once per page" memory is the domain and title, in memory only, and wiped with the rest.
- Nothing about the page is in the bubble or logged. The tap starts a tapped-offer task (the Offers route in Settings → Local models: a local model when one is installed). The agent reads the page with `read_page` and answers in 3 bullets. Main can't read page text without an agent (ghost-hands is the agent's tool), so the direct `Ollama.job` summary path is not used here.
- No new permission, dependency or timer, and no change to `policy.ts`.

## Pact 5 for existing users

An acceptance of pact 4 keeps the Assistant on with the old facts. Settings → Assistant shows a **Sites and scrolling** row; **Review** opens a short sheet with the two facts, and **Allow** accepts pact 5 and tells the sensor to read them. Until then neither Doomscroll's feed path nor TL;DR can fire; Doomscroll still comes after 5 minutes on a distracting site, from the title. Acceptances older than pact 4 turn the Assistant off until it is read again, as before.

## Not verified

- Reading the site's name from real browsers' accessibility info (Safari, Chrome, Arc, Firefox, Edge, Brave).
- Real feeds and articles: whether the thresholds in `READING` match how people scroll.
- How long a TL;DR takes on a local model, and how well a small model sums up a long page.
