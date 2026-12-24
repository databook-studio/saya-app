import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

// The scripted engine streams a long answer; instrumented runs need more than the default 1 s.
configure({ asyncUtilTimeout: 10000 })

afterEach(() => {
    cleanup()
    vi.useRealTimers()
})

// jsdom lacks these; stubbed once for every test. Live tests run in Node, with no DOM.
if (typeof Element !== 'undefined') {
    Element.prototype.scrollIntoView = () => undefined
    Element.prototype.scrollTo = () => undefined
}
globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
}
