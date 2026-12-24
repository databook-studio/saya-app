import { describe, expect, it } from 'vitest'
import { woff2Only } from '../packages/ui/woff2-only.mjs'

describe('the maths fonts in a build', () => {
    const plugin = woff2Only()

    it('are never put into the stylesheet as data: URLs, which the app policy refuses', () => {
        const limit = plugin.config().build.assetsInlineLimit
        expect(limit('/x/KaTeX_Size3-Regular.woff2')).toBe(false)
        expect(limit('/x/logo.svg')).toBeUndefined()
    })

    it('are kept in one format only', () => {
        const css =
            "src:url(a.woff2) format('woff2'),url(a.woff) format('woff'),url(a.ttf) format('truetype')"
        expect(plugin.transform(css, '/n/katex/dist/katex.min.css')).toBe(
            "src:url(a.woff2) format('woff2')"
        )
        expect(plugin.transform(css, '/n/other.css')).toBeUndefined()
    })
})
