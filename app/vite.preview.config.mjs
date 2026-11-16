import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Development only: serves the renderer pages alone (panel.html#preview/<scene>) for looking at the UI in a browser.
export default defineConfig({
  root: resolve(import.meta.dirname, 'src/renderer'),
  resolve: { alias: { '@shared': resolve(import.meta.dirname, 'src/shared') } },
  plugins: [react()],
  server: { port: 5199, strictPort: true, host: '127.0.0.1' },
})
