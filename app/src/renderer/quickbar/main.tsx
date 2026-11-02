import { createRoot } from 'react-dom/client'
import '../styles/tokens.css'
import '../styles/glass.css'
import '../styles/controls.css'
import '../styles/ghost.css'
import '../styles/markdown.css'
import '../styles/attach.css'
import './quickbar.css'
import { QuickBar } from './QuickBar'

createRoot(document.getElementById('root')!).render(<QuickBar />)
