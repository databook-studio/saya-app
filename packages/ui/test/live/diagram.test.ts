// @vitest-environment node
import { readFileSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { chromeBin, openPage, type Page } from './chrome'

/**
 * Drawing hostile diagrams in a real browser, built as the app is built and served with the
 * app's own content policy on the page, as the app serves it:
 * `npm run test:live --workspace @saya/ui` (needs Chrome).
 */
const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const config = readFileSync(here('../../../../apps/desktop/src-tauri/tauri.conf.json'), 'utf8')
const policy = (JSON.parse(config) as { app: { security: { csp: string } } }).app.security.csp
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript' }

describe.skipIf(!chromeBin)('live browser: diagrams (needs Chrome)', () => {
    let out: string
    let server: Server
    let page: Page
    let base: string
    /** Every address asked for: a picture that loaded or called anything would add one. */
    const asked: string[] = []

    beforeAll(async () => {
        out = await mkdtemp(join(tmpdir(), 'saya-app-diagram-'))
        await build({
            root: here('./diagram-page'),
            configFile: false,
            logLevel: 'silent',
            build: { outDir: out, emptyOutDir: true, target: 'safari15', modulePreload: false },
        })
        server = createServer((request, response) => {
            const path = new URL(request.url!, 'http://x').pathname
            asked.push(path)
            const file = path === '/' ? '/index.html' : path
            readFile(join(out, file)).then(
                body => {
                    const type = TYPES[extname(file)] ?? 'text/plain'
                    response.setHeader('content-type', type)
                    if (type === 'text/html') response.setHeader('content-security-policy', policy)
                    response.end(body)
                },
                () => response.writeHead(404).end()
            )
        })
        await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
        base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
        page = await openPage(`${base}/`)
    }, 120_000)
    afterAll(async () => {
        await page?.close()
        server?.close()
        if (out) await rm(out, { recursive: true, force: true })
    })

    type Shown = { why?: string; kind?: string; natural: number; png: number[]; bytes: number }
    const show = (source: string, theme = 'light') =>
        page.run<Shown>(`window.diagrams.show(${JSON.stringify(source)}, '${theme}')`)
    const PNG = [137, 80, 78, 71]

    it.each([
        ['Flowchart', 'graph LR\n a[One] -->|go| b{Two}\n subgraph s\n b --> c[(3)]\n end'],
        ['Sequence diagram', 'sequenceDiagram\n A->>+B: hi\n loop twice\n B-->>-A: ok\n end'],
        ['State diagram', 'stateDiagram-v2\n [*] --> A\n A --> [*]'],
        ['Class diagram', 'classDiagram\n class A { +x int }\n A <|-- B'],
        ['ER diagram', 'erDiagram\n A ||--o{ B : has'],
    ])('draws a %s as an image and a PNG', async (kind, source) => {
        for (const theme of ['light', 'dark']) {
            const shown = await show(source, theme)
            expect(shown).toMatchObject({ kind, png: PNG })
            expect(shown.natural).toBeGreaterThan(50)
        }
    })

    it('draws tricks as words: nothing runs, loads or links', async () => {
        const bait = `${base}/bait`
        const tricks = [
            `graph TD\n A["<img src='${bait}-img' onerror='window.ran=1'>"] --> B["<script>window.ran=1</script>"]`,
            `graph TD\n A["<iframe src=${bait}-frame></iframe>"] --> B["</text></svg><image href='${bait}-image'/>"]`,
            `graph TD\n A --> B\n click A href "javascript:window.ran=1"\n click B "${bait}-click"\n style A fill:url(${bait}-fill)\n classDef x background-image:url(${bait}-class)`,
            `%%{init: {"securityLevel":"loose","themeCSS":"@import url(${bait}-css)"}}%%\ngraph TD\n A -->|"javascript:window.ran=1"| B`,
            'graph TD\n __proto__ --> constructor\n constructor --> prototype',
            `sequenceDiagram\n A->>B: <img src=${bait}-seq onerror=window.ran=1>\n link A: Home @ ${bait}-menu`,
            'graph TD\n A["a\u0000\ud800\u202e\uffff&amp;&#x3c;\u000bb"]',
        ]
        for (const source of tricks) expect(await show(source)).toMatchObject({ png: PNG })
        expect(await page.run('window.ran')).toBeUndefined()
        expect(asked.filter(path => path.startsWith('/bait'))).toEqual([])
    })

    it('refuses input that would grow without end', async () => {
        const fan = Array.from({ length: 80 }, (_, i) => `n${i}`).join('&')
        expect(await show(`graph TD\n ${fan} --> ${fan}`)).toEqual({ why: 'large' })
        expect(await show(`graph TD\n A["${'ha'.repeat(30_000)}"]`)).toEqual({ why: 'large' })
    })

    it('gives up a drawing that never ends, and the page goes on meanwhile', async () => {
        const result = await page.run<{ drawn: unknown; ticks: number; ms: number }>(
            'window.diagrams.hang()'
        )
        expect(result.drawn).toEqual({ ok: false, why: 'time' })
        // A page that stood still would get one tick at the end; a slow machine gets fewer than it could.
        expect(result.ticks).toBeGreaterThan(3)
        expect(result.ms).toBeLessThan(5_000)
        expect(await show('graph TD\n a --> b')).toMatchObject({ kind: 'Flowchart' })
    })

    it('leaves the worker no app bridge, page, storage or network', async () => {
        const result = await page.run(`window.diagrams.probe('${base}/bait-from-worker')`)
        expect(result).toEqual({ reachable: [], asked: 'nothing to ask with', proto: 0 })
        expect(asked).not.toContain('/bait-from-worker')
    })
})
