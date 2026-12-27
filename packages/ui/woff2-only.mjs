/**
 * The maths stylesheet names each font three times. Both web views read WOFF2, so the two older
 * formats are dropped before the bundler would copy them into the app.
 */
export const woff2Only = () => ({
    name: 'saya-woff2-only',
    enforce: 'pre',
    // A font put into the stylesheet as a data: URL is refused by the app's `font-src 'self'`.
    config: () => ({
        build: { assetsInlineLimit: file => (/\.woff2$/.test(file) ? false : undefined) },
    }),
    transform(code, id) {
        if (!/katex(\.min)?\.css/.test(id)) return undefined
        return code.replace(/,url\([^)]*\)\s*format\(['"](woff|truetype)['"]\)/g, '')
    },
})
