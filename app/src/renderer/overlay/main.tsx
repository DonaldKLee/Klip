import { createRoot } from 'react-dom/client'
import '../styles/tokens.css'
import '../styles/controls.css'
import '../styles/ghost.css'
import './overlay.css'
import { Overlay } from './Overlay'

createRoot(document.getElementById('root')!).render(<Overlay />)
