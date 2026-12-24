import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Library build: the package is consumed from source inside the workspace; this proves it
// bundles with React and the engine client left external.
export default defineConfig({
    plugins: [react()],
    build: {
        lib: { entry: 'src/index.ts', formats: ['es'], fileName: 'index' },
        rollupOptions: {
            external: [/^react(\/.*)?$/, /^react-dom(\/.*)?$/, /^@saya\/acp-client(\/.*)?$/],
        },
        sourcemap: true,
    },
})
