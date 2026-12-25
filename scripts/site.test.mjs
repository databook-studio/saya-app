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
        expect(pages.sort()).toEqual(['examples.html', 'help.html', 'index.html', 'privacy.html'])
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

describe('the screenshots', () => {
    const names = [
        ...['chat', 'ask', 'changes', 'test', 'plan', 'team', 'pr'],
        ...['diagram', 'reminders', 'providers', 'mcp'],
    ]
    const inReadme = ['test', 'team', 'chat', 'ask']
    const examples = read('examples.html').replace(/\s+/g, ' ')
    const home = read('index.html').replace(/\s+/g, ' ')
    const help = read('help.html').replace(/\s+/g, ' ')
    const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')

    /** [width, height] of a WebP, and the names of its chunks. */
    function webp(name) {
        const data = readFileSync(new URL(`images/${name}`, site))
        const chunks = []
        for (
            let at = 12;
            at + 8 <= data.length;
            at += 8 + Math.ceil(data.readUInt32LE(at + 4) / 2) * 2
        )
            chunks.push(data.toString('latin1', at, at + 4))
        const frame = data.indexOf('VP8 ') + 8
        const size = [data.readUInt16LE(frame + 6) & 0x3fff, data.readUInt16LE(frame + 8) & 0x3fff]
        return { bytes: data.length, chunks, size }
    }

    it.each(names.flatMap(n => [`${n}-light.webp`, `${n}-dark.webp`]))(
        '%s is small and carries no metadata',
        name => {
            const { bytes, chunks } = webp(name)
            expect(bytes).toBeLessThan(250 * 1024)
            expect(chunks).toEqual(['VP8 '])
        }
    )

    it.each(names)('%s: a page shows both themes at twice the size', name => {
        const [width, height] = webp(`${name}-light.webp`).size
        expect(webp(`${name}-dark.webp`).size).toEqual([width, height])
        const picture = new RegExp(
            `<source media="\\(prefers-color-scheme: dark\\)" srcset="images/${name}-dark.webp" /> ` +
                `<img src="images/${name}-light.webp" width="${width / 2}" height="${height / 2}"` +
                `( loading="lazy")? alt="[^"]{30,}" />`
        )
        expect(`${home} ${examples} ${help}`).toMatch(picture)
    })

    it('shows at most five pictures on the front page', () => {
        expect(home.match(/<picture /g).length).toBeLessThanOrEqual(5)
    })

    it.each(inReadme)('%s: the README shows both themes', name => {
        expect(readme).toContain(`srcset="site/images/${name}-dark.webp"`)
        expect(readme).toContain(`src="site/images/${name}-light.webp"`)
    })

    it('puts the coding picture, which is not lazy, before the download', () => {
        expect(home.indexOf('images/test-light')).toBeGreaterThan(0)
        expect(home.indexOf('images/test-light')).toBeLessThan(home.indexOf('id="download"'))
        expect(/images\/test-light\.webp"[^>]*loading/.test(home)).toBe(false)
    })
})

describe('code and everyday work', () => {
    const line = 'a desktop agent for code and everyday work'

    it('is the line in the title of the home page and the start of the README', () => {
        expect(read('index.html')).toContain(`<title>SAYA: ${line}</title>`)
        const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
        expect(readme).toContain(`SAYA is ${line}`)
        expect(readme.indexOf('## For code')).toBeGreaterThan(0)
        expect(readme.indexOf('## For code')).toBeLessThan(readme.indexOf('## How it is built'))
    })

    it.each(['index.html', 'examples.html', 'help.html', 'privacy.html'])(
        '%s links the examples in its navigation',
        page => {
            const nav = /<nav aria-label="Pages">[\s\S]*?<\/nav>/.exec(read(page))[0]
            expect(nav).toContain('href="examples.html"')
        }
    )

    it('gives ten examples, each with a prompt as selectable text', () => {
        const page = read('examples.html')
        expect(page.match(/<article /g)).toHaveLength(10)
        expect(page.match(/<pre\s+class="prompt"/g)).toHaveLength(10)
    })

    it.each(pages)('%s: gives no id twice', page => {
        const ids = [...read(page).matchAll(/ id="([^"]+)"/g)].map(m => m[1])
        expect(ids).toEqual([...new Set(ids)])
    })

    it('has a part on working on code in the help', () => {
        expect(read('help.html')).toContain('<h2 id="code">Working on code</h2>')
    })
})

describe('what the next version changes', () => {
    const texts = () => [
        ...pages.map(page => [page, read(page)]),
        ['README.md', readFileSync(new URL('../README.md', import.meta.url), 'utf8')],
    ]

    it('never asks anyone to type "Go ahead" after approving a plan', () => {
        for (const [name, text] of texts()) expect(text, name).not.toContain('Go ahead')
    })

    // The engine's PDF reading may miss the release: each sentence about it is between
    // two markers, so dropping the marked parts leaves nothing that promises it.
    it('marks every sentence about reading PDFs', () => {
        const marked = /<!-- pdf -->[\s\S]*?<!-- \/pdf -->/g
        for (const [name, text] of texts()) {
            const rest = text.replace(marked, '')
            expect(rest, name).not.toMatch(/<!-- \/?pdf -->/)
            expect(
                rest.replaceAll(/Save as PDF|as PDF|a PDF\.|save a PDF|tables and PDF/g, ''),
                name
            ).not.toMatch(/PDF/)
        }
    })
})
