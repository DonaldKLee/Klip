import { createRoot } from 'react-dom/client'
import { startGaze } from '../ghost/gaze'
import '../styles/tokens.css'
import '../styles/glass.css'
import '../styles/controls.css'
import '../styles/ghost.css'
import '../styles/markdown.css'
import '../styles/attach.css'
import './panel.css'
import { Panel } from './Panel'
import { ErrorBoundary } from '../shared/ErrorBoundary'
import { ContactSheet, MoodSheet } from '../ghost/ContactSheet'


// #contact shows the costume contact sheet, #moods every mood (development builds only).
const root = createRoot(document.getElementById('root')!)
// #preview/<scene> renders the real panel on a fixture, for looking at UI in headless Chrome (src/renderer/dev/preview.tsx).
const preview = () => void import('../dev/preview').then((m) => root.render(<ErrorBoundary>{m.previewPanel(location.hash)}</ErrorBoundary>))
const render = () => (import.meta.env.DEV && location.hash.startsWith('#preview') ? preview() : root.render(import.meta.env.DEV && location.hash === '#contact' ? <ContactSheet /> : import.meta.env.DEV && location.hash === '#moods' ? <MoodSheet /> : <ErrorBoundary><Panel /></ErrorBoundary>))
if (import.meta.env.DEV) window.addEventListener('hashchange', render)
render()

startGaze()
