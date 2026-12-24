import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
    plugins: [react()],
    test: {
        environment: 'jsdom',
        include: ['src/**/*.test.{ts,tsx}', 'test/**/*.test.{ts,tsx}'],
        setupFiles: ['test/setup.ts'],
        css: false,
        // The scripted engine streams real timers; instrumented runs on a busy machine need room.
        testTimeout: 15_000,
        coverage: {
            provider: 'v8',
            include: ['src/**/*.{ts,tsx}'],
            exclude: ['src/**/*.test.{ts,tsx}', 'src/**/index.ts', 'src/**/types.ts', 'src/dev/**'],
            reporter: ['text-summary', 'text'],
            thresholds: { lines: 85 },
        },
    },
})
