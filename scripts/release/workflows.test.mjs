import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The rules a public repository's workflows have to keep, read from the files themselves.
const root = new URL('../../', import.meta.url)
const read = path => readFileSync(new URL(path, root), 'utf8')
const names = readdirSync(new URL('.github/workflows/', root))
const workflow = name => read(`.github/workflows/${name}`)
const triggers = text => /^on:\n((?: .*\n|\n)+)/m.exec(text)?.[1] ?? ''

/** Each job's text by its name. */
const jobs = text => {
    const parts = text.slice(text.indexOf('\njobs:\n') + 7).split(/^ {4}([\w-]+):\n/m)
    return Object.fromEntries(parts.flatMap((part, i) => (i % 2 ? [[part, parts[i + 1]]] : [])))
}

describe('the workflows of a public repository', () => {
    it('never run code from a pull request with secrets or a write token', () => {
        for (const name of names) {
            const text = workflow(name)
            expect(text, name).not.toContain('pull_request_target')
            expect(text, name).toMatch(/^permissions:\n {4}contents: (read|write)$/m)
            if (!/pull_request/.test(triggers(text))) continue
            expect(text, name).not.toMatch(/secrets\b|:\s*write\b/)
            expect(text, name).toMatch(/^permissions:\n {4}contents: read$/m)
        }
    })

    it.each(['checks.yml', 'windows.yml'])('%s checks every pull request', name => {
        expect(triggers(workflow(name))).toMatch(/^ {4}pull_request:/m)
    })

    it('pin every action that is not ours to a commit', () => {
        const files = [
            ...names.map(n => `.github/workflows/${n}`),
            '.github/actions/checks/action.yml',
        ]
        const loose = files.flatMap(file =>
            [...read(file).matchAll(/uses: (\S+)/g)]
                .map(([, used]) => used)
                .filter(used => !used.startsWith('./') && !/@[0-9a-f]{40}$/.test(used))
        )
        expect(loose).toEqual([])
    })

    it('give a write token to the draft job alone, and draft the release here', () => {
        const text = workflow('release.yml')
        expect(triggers(text)).not.toContain('pull_request')
        const writers = Object.entries(jobs(text)).filter(([, job]) => /:\s*write\b/.test(job))
        expect(writers.map(([name]) => name)).toEqual(['draft'])
        const { draft } = jobs(text)
        expect(draft).toContain('GH_TOKEN: ${{ github.token }}')
        expect(draft).toContain('gh release create "$TAG" --repo "$GITHUB_REPOSITORY" --draft')
        expect(draft).toContain('--verify-tag')
        expect(draft).toContain('latest-json.mjs out "$VERSION" "$TAG" "$GITHUB_REPOSITORY"')
    })

    it('know of no second repository', () => {
        const scripts = readdirSync(new URL('scripts/release/', root))
            .filter(n => !n.endsWith('.test.mjs'))
            .map(n => `scripts/release/${n}`)
        const files = [...names.map(n => `.github/workflows/${n}`), ...scripts, 'docs/releasing.md']
        for (const file of files)
            expect(read(file), file).not.toMatch(
                /DOWNLOADS_REPOSITORY|COPY_TO_PUBLIC_REPO|saya-releases/
            )
        expect(existsSync(new URL('docs/releasing/feed.yml', root))).toBe(false)
    })
})
