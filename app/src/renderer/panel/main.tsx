import { createRoot } from 'react-dom/client'
import '../styles/tokens.css'
import '../styles/glass.css'
import '../styles/controls.css'
import '../styles/ghost.css'
import '../styles/markdown.css'
import './panel.css'
import { Panel } from './Panel'

createRoot(document.getElementById('root')!).render(<Panel />)
