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
import { ContactSheet, MoodSheet } from '../ghost/ContactSheet'

// #contact shows the costume contact sheet, #moods every mood (development builds only).
const root = createRoot(document.getElementById('root')!)
const render = () => root.render(import.meta.env.DEV && location.hash === '#contact' ? <ContactSheet /> : import.meta.env.DEV && location.hash === '#moods' ? <MoodSheet /> : <Panel />)
if (import.meta.env.DEV) window.addEventListener('hashchange', render)
render()

startGaze()
