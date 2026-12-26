import { execFileSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

/** The one `run:` script of the feed workflow. */
function script() {
    const text = readFileSync(new URL('../../.github/workflows/feed.yml', import.meta.url), 'utf8')
    const lines = text.split('\n')
    const from = lines.findIndex(line => line.trim() === 'run: |') + 1
    const indent = lines[from].search(/\S/)
    const body = []
    for (const line of lines.slice(from)) {
        if (line.trim() && line.search(/\S/) < indent) break
        body.push(line.slice(indent))
    }
    return body.join('\n')
}

// The workflow runs on Linux; the script needs bash, jq and `sort -V`.
// Each case clones, commits and pushes: seconds, and several times that on a busy machine.
const options = { timeout: 30_000 }
describe.skipIf(process.platform === 'win32')(
    'publishing a release moves the feed',
    options,
    () => {
        let work, remote, env

        const git = (...args) =>
            execFileSync('git', args, { cwd: remote, env, encoding: 'utf8' }).trim()

        const publish = (tag, version, prerelease) => {
            const run = mkdtempSync(join(work, 'run-'))
            writeFileSync(join(work, 'latest.json'), JSON.stringify({ version }))
            execFileSync('bash', ['-e', '-c', script()], {
                cwd: run,
                stdio: 'pipe',
                env: {
                    ...env,
                    TAG: tag,
                    PRERELEASE: String(prerelease),
                    PAGE: `https://github.com/o/r/releases/tag/${tag}`,
                    REPO: 'o/r',
                    GH_TOKEN: 'token',
                },
            })
        }

        const offered = channel =>
            JSON.parse(git('show', `gh-pages:updates/${channel}/latest.json`)).version

        beforeEach(() => {
            work = mkdtempSync(join(tmpdir(), 'saya-feed-'))
            remote = join(work, 'remote.git')
            const bin = join(work, 'bin')
            mkdirSync(bin)
            writeFileSync(
                join(bin, 'gh'),
                `#!/bin/sh\nmkdir -p feed && cp "${join(work, 'latest.json')}" feed/latest.json\n`
            )
            chmodSync(join(bin, 'gh'), 0o755)
            const config = join(work, 'gitconfig')
            writeFileSync(
                config,
                `[url "${pathToFileURL(remote)}"]\n\tinsteadOf = https://x-access-token:token@github.com/o/r.git\n` +
                    '[user]\n\tname = t\n\temail = t@example.invalid\n[init]\n\tdefaultBranch = main\n'
            )
            env = {
                PATH: `${bin}:${process.env.PATH}`,
                HOME: work,
                GIT_CONFIG_GLOBAL: config,
                GIT_CONFIG_NOSYSTEM: '1',
            }
            execFileSync('git', ['init', '-q', '--bare', remote], { env })
            const source = join(work, 'source')
            execFileSync('git', ['init', '-q', source], { env })
            writeFileSync(join(source, 'source.rs'), 'fn main() {}\n')
            for (const args of [
                ['add', '-A'],
                ['commit', '-qm', 'source'],
                ['push', '-q', remote, 'main'],
            ])
                execFileSync('git', args, { cwd: source, env })
        })

        afterEach(() => rmSync(work, { recursive: true, force: true }))

        it('starts a branch holding the site only, and leaves main alone', () => {
            const main = git('rev-parse', 'main')
            publish('v0.1.0-beta', '0.1.0', true)
            expect(git('ls-tree', '-r', '--name-only', 'gh-pages').split('\n').sort()).toEqual([
                '.nojekyll',
                'CNAME',
                'releases/v0.1.0-beta/index.html',
                'updates/beta/latest.json',
            ])
            expect(git('show', 'gh-pages:CNAME')).toBe('saya.databookstudio.com')
            expect(git('rev-parse', 'main')).toBe(main)
        })

        it('writes both feeds for a full release and never moves one back', () => {
            publish('v0.2.0', '0.2.0', false)
            expect([offered('beta'), offered('stable')]).toEqual(['0.2.0', '0.2.0'])
            publish('v0.3.0-beta', '0.3.0', true)
            expect([offered('beta'), offered('stable')]).toEqual(['0.3.0', '0.2.0'])
            publish('v0.1.0', '0.1.0', false)
            expect([offered('beta'), offered('stable')]).toEqual(['0.3.0', '0.2.0'])
        })

        it('changes nothing when the same release is published again', () => {
            publish('v0.1.0', '0.1.0', false)
            const head = git('rev-parse', 'gh-pages')
            publish('v0.1.0', '0.1.0', false)
            expect(git('rev-parse', 'gh-pages')).toBe(head)
        })

        it('ignores a tag that is not an app release', () => {
            publish('docs-1', '0.1.0', false)
            expect(git('branch', '--list', 'gh-pages')).toBe('')
        })

        it('fetches the site branch alone, never the source history', () => {
            expect(script()).not.toMatch(/git clone/)
            expect(script()).toContain('git fetch -q --depth=1 origin gh-pages')
        })
    }
)
