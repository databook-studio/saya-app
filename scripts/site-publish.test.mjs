import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const script = fileURLToPath(new URL('site-publish.sh', import.meta.url))
const workflow = name =>
    readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), 'utf8')

// The workflow runs on Linux; the script needs bash.
describe.skipIf(process.platform === 'win32')('publishing the site', () => {
    let work, remote, source, env

    const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim()
    const put = (root, name, text) => {
        mkdirSync(dirname(join(root, name)), { recursive: true })
        writeFileSync(join(root, name), text)
    }
    const publish = () =>
        execFileSync('bash', [script, source, remote], {
            cwd: mkdtempSync(join(work, 'run-')),
            env,
            stdio: 'pipe',
        })
    const published = () => git(remote, 'ls-tree', '-r', '--name-only', 'gh-pages').split('\n')
    const content = name => git(remote, 'show', `gh-pages:${name}`)

    /** A site branch as the feed workflow leaves it. */
    const feed = () => {
        const clone = mkdtempSync(join(work, 'feed-'))
        git(clone, 'init', '-q', '-b', 'gh-pages')
        put(clone, 'CNAME', 'saya.databookstudio.com\n')
        put(clone, '.nojekyll', '')
        put(clone, 'updates/beta/latest.json', '{"version":"0.1.0"}\n')
        put(clone, 'releases/v0.1.0-beta/index.html', 'notes\n')
        git(clone, 'add', '-A')
        git(clone, 'commit', '-qm', 'feed')
        git(clone, 'push', '-q', remote, 'gh-pages')
        return git(remote, 'rev-parse', 'gh-pages')
    }

    beforeEach(() => {
        work = mkdtempSync(join(tmpdir(), 'saya-site-'))
        remote = join(work, 'remote.git')
        source = join(work, 'source')
        const config = join(work, 'gitconfig')
        writeFileSync(config, '[user]\n\tname = t\n\temail = t@example.invalid\n')
        env = { ...process.env, GIT_CONFIG_GLOBAL: config, GIT_CONFIG_NOSYSTEM: '1' }
        git(work, 'init', '-q', '--bare', remote)
        put(source, 'index.html', 'home\n')
        put(source, 'style.css', 'body{}\n')
    })

    afterEach(() => rmSync(work, { recursive: true, force: true }))

    it('adds the pages and leaves the feed exactly as it was', () => {
        const before = feed()
        publish()
        expect(git(remote, 'diff', '--name-status', before, 'gh-pages').split('\n')).toEqual([
            'A\tindex.html',
            'A\tstyle.css',
        ])
        put(source, 'index.html', 'home, again\n')
        publish()
        expect(content('index.html')).toBe('home, again')
        expect(content('updates/beta/latest.json')).toBe('{"version":"0.1.0"}')
        expect(content('CNAME')).toBe('saya.databookstudio.com')
        expect(published()).toContain('releases/v0.1.0-beta/index.html')
    })

    it('starts the branch when no release has made it yet', () => {
        publish()
        expect(published().sort()).toEqual(['.nojekyll', 'index.html', 'style.css'])
    })

    it('commits nothing when nothing changed', () => {
        publish()
        const before = git(remote, 'rev-parse', 'gh-pages')
        publish()
        expect(git(remote, 'rev-parse', 'gh-pages')).toBe(before)
    })

    it.each(['CNAME', 'updates/beta/latest.json', 'releases/x/index.html', 'Updates/a'])(
        'refuses pages that hold %s, and pushes nothing',
        name => {
            const before = feed()
            put(source, name, 'mine\n')
            expect(publish).toThrow()
            expect(git(remote, 'rev-parse', 'gh-pages')).toBe(before)
        }
    )

    it('waits its turn behind the feed, and never takes its place in the line', () => {
        for (const name of ['feed.yml', 'site.yml']) {
            expect(workflow(name), name).toMatch(
                /^concurrency:\n {4}group: feed\n {4}cancel-in-progress: false\n(?: {4}#.*\n)* {4}queue: max$/m
            )
        }
        const site = workflow('site.yml')
        expect(site).toContain("if: github.ref == 'refs/heads/main'")
        expect(site).toContain('scripts/site-publish.sh')
    })
})
