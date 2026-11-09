import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

const shared = { '@shared': resolve(__dirname, 'src/shared') }

export default defineConfig({
  main: {
    resolve: { alias: shared },
  },
  preload: {
    resolve: { alias: shared },
  },
  renderer: {
    resolve: { alias: shared },
    plugins: [
      react(),
      // The dev server needs a websocket for hot reload; a build never does.
      { name: 'strip-dev-csp', apply: 'build', transformIndexHtml: (html: string) => html.replace(' ws://localhost:*', '') },
    ],
    build: {
      rollupOptions: {
        input: {
          overlay: resolve(__dirname, 'src/renderer/overlay.html'),
          panel: resolve(__dirname, 'src/renderer/panel.html'),
          quickbar: resolve(__dirname, 'src/renderer/quickbar.html'),
        },
      },
    },
  },
})
