import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { woff2Only } from '../../packages/ui/woff2-only.mjs'

// The Tauri CLI expects the dev server on a fixed port (devUrl in tauri.conf.json).
export default defineConfig({
    plugins: [react(), woff2Only()],
    clearScreen: false,
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    server: { port: 1420, strictPort: true, host: '127.0.0.1' },
    esbuild: { drop: process.env.NODE_ENV === 'production' ? ['console', 'debugger'] : [] },
    build: { sourcemap: false, target: 'safari15' },
})
