import { woff2Only } from './woff2-only.mjs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The dev playground: ChatShell over an in-memory scripted engine. No engine needed.
export default defineConfig({
    root: 'playground',
    plugins: [react(), woff2Only()],
    build: { outDir: '../dist/playground', emptyOutDir: true },
})
