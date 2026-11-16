import { createRoot } from 'react-dom/client'
import '../styles/tokens.css'
import '../styles/controls.css'
import '../styles/ghost.css'
import '../styles/markdown.css'
import './overlay.css'
import { Overlay } from './Overlay'

const root = createRoot(document.getElementById('root')!)
// #preview/<scene>[/white] renders the overlay on a fixture over a black or white page (dev only; src/renderer/dev/overlay-preview.tsx).
if (import.meta.env.DEV && location.hash.startsWith('#preview')) void import('../dev/overlay-preview').then((m) => root.render(m.previewOverlay(location.hash)))
else root.render(<Overlay />)
