import { defineConfig } from 'vitest/config'

// Root-level tests: repository scripts. Packages have their own configs.
export default defineConfig({
    test: { include: ['scripts/**/*.test.mjs'] },
})
