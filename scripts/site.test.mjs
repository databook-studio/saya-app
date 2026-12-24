import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const site = new URL('../site/', import.meta.url)
const read = name => readFileSync(new URL(name, site), 'utf8')
const files = readdirSync(site, { recursive: true }).filter(n =>
    statSync(new URL(n, site)).isFile()
)
const pages = files.filter(name => name.endsWith('.html'))
const sheets = files.filter(name => name.endsWith('.css'))

/** Every `<tag attr="…">` of a page, as [tag, attributes]. */
const tags = html =>
    [...html.matchAll(/<([a-z][a-z0-9]*)\b([^>]*)>/gi)].map(([, tag, attrs]) => [
        tag.toLowerCase(),
        Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map(m => [m[1], m[2]])),
    ])

describe('the site', () => {
    it('has a home, a help and a privacy page', () => {
        expect(pages.sort()).toEqual(['help.html', 'index.html', 'privacy.html'])
    })

    it.each(pages)('%s: links inside the site resolve', page => {
        for (const [, attrs] of tags(read(page))) {
            const target = attrs.href ?? attrs.src
            if (!target || /^https:\/\//.test(target)) continue
            expect(target, 'a relative address').not.toMatch(/^([a-z]+:|\/)/i)
            const [path, anchor] = target.split('#')
            const file = path === '' ? page : path === './' ? 'index.html' : path
            expect(existsSync(new URL(file, site)), target).toBe(true)
            if (anchor) expect(read(file), target).toContain(`id="${anchor}"`)
        }
    })

    it.each(pages)('%s: loads nothing from another host and runs no script', page => {
        const html = read(page)
        for (const [tag, attrs] of tags(html)) {
            expect(tag).not.toMatch(/^(script|iframe|object|embed|form|base)$/)
            // `<a href>` is a link the reader follows; everything else is fetched by itself.
            const loaded = tag === 'a' ? [] : [attrs.href, attrs.src, attrs.srcset]
            for (const address of loaded) expect(address ?? '').not.toMatch(/^([a-z]+:|\/\/)/i)
            expect(Object.keys(attrs).filter(k => k === 'style' || /^on/.test(k))).toEqual([])
            expect(attrs['http-equiv'] ?? '').not.toMatch(/refresh|set-cookie/i)
        }
        expect(html).not.toContain('<style')
        expect(html).toContain("default-src 'none'; style-src 'self'; img-src 'self'")
    })

    it.each(sheets)('%s: loads nothing at all', sheet => {
        expect(read(sheet)).not.toMatch(/@import|url\(|@font-face/i)
    })

    it.each(pages)('%s: can be used by keyboard and screen reader', page => {
        const html = read(page)
        expect(html).toMatch(/<html lang="en">/)
        expect(html).toMatch(/<title>[^<]+<\/title>/)
        expect(html).toContain('name="viewport"')
        expect(html.match(/<h1/g)).toHaveLength(1)
        expect(html).toContain('<a class="skip" href="#main">')
        expect(html).toContain('<main id="main">')
        expect(html).toMatch(/<nav aria-label="[^"]+">/)
        expect(html).toContain('aria-current="page"')
        for (const [tag, attrs] of tags(html))
            if (tag === 'img') expect(attrs).toHaveProperty('alt')
    })

    it('never names a version, so no release needs the pages edited', () => {
        for (const page of pages) {
            expect(read(page), page).not.toMatch(
                /SAYA_\d|releases\/(download|tag)\/|v\d+\.\d+\.\d+/
            )
        }
        expect(read('index.html')).toContain(
            'href="https://github.com/databook-studio/saya-app/releases"'
        )
    })

    it('holds nothing where the feed lives', () => {
        for (const name of files) expect(name).not.toMatch(/^(updates|releases)\/|^CNAME$/)
    })
})

describe('the logo on the site', () => {
    it.each(pages)('%s: has the icons and the social preview', page => {
        const html = read(page).replace(/\s+/g, ' ')
        expect(html).toContain('<link rel="icon" type="image/svg+xml" href="favicon.svg"')
        expect(html).toContain('<link rel="icon" type="image/png" sizes="64x64" href="icon.png"')
        expect(html).toContain('<link rel="apple-touch-icon" href="apple-touch-icon.png"')
        expect(html).toContain(
            'property="og:image" content="https://saya.databookstudio.com/social.png"'
        )
        expect(html).toContain('property="og:image:alt" content="')
        expect(html).toContain('property="og:title" content="')
        expect(html).toContain('name="twitter:card" content="summary_large_image"')
    })

    it.each([
        ['icon.png', 64, 64],
        ['apple-touch-icon.png', 180, 180],
        ['social.png', 1200, 630],
    ])('%s is %d by %d', (name, width, height) => {
        const png = readFileSync(new URL(name, site))
        expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([width, height])
    })
})
