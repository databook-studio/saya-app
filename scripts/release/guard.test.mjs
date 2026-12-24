import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { guard, SECRETS } from './guard.mjs'

const real = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
const CONFIG = 'apps/desktop/src-tauri/tauri.conf.json'
const { version } = JSON.parse(real('apps/desktop/package.json'))

/** The repository with this public key in its config, whatever the committed one is. */
const withKey = key => path => {
    if (path !== CONFIG) return real(path)
    const config = JSON.parse(real(path))
    config.plugins.updater.pubkey = key
    return JSON.stringify(config, null, 4)
}
const keyed = withKey('dW50cnVzdGVk')
const unkeyed = withKey('NOT-A-KEY')
const all = Object.fromEntries(SECRETS.map(name => [name, true]))
const run = over =>
    guard({
        tag: `v${version}-beta`,
        publish: true,
        has: all,
        read: keyed,
        ...over,
    })

describe('release guard', () => {
    it('asks for the eight signing and update secrets and nothing else', () => {
        expect(SECRETS).toHaveLength(8)
        expect(SECRETS.filter(name => !/^(APPLE_|TAURI_SIGNING_)/.test(name))).toEqual([])
    })

    it('finds the real update key in the repository', () => {
        expect(run({ read: real }).missing).toEqual([])
    })

    it('lets a tag that names the version publish, on its channel', () => {
        expect(run({})).toMatchObject({
            errors: [],
            missing: [],
            version,
            channel: 'beta',
            signApple: true,
            signUpdate: true,
        })
        expect(run({ tag: `v${version}` }).channel).toBe('stable')
    })

    it.each(['v9.9.9', `v${version}-rc1`, version, `v${version}-beta2`, ''])(
        'refuses the tag %j when publishing',
        tag => expect(run({ tag }).errors.join(' ')).toMatch(/tag/)
    )

    it('names everything missing in one plain list, and stops', () => {
        const { errors, missing } = run({ has: {}, read: unkeyed })
        for (const name of SECRETS) expect(missing.join('\n')).toContain(name)
        expect(missing.join('\n')).toMatch(/update public key/)
        expect(errors.join('\n')).toMatch(/cannot publish/)
    })

    it('builds unsigned on a dry run with nothing set, and says so', () => {
        const result = run({ publish: false, tag: '', has: {}, read: unkeyed })
        expect(result.errors).toEqual([])
        expect(result).toMatchObject({ signApple: false, signUpdate: false, channel: 'beta' })
        expect(result.missing.length).toBeGreaterThan(SECRETS.length)
    })

    it('does not sign for Apple with only part of its secrets', () => {
        const has = { ...all, APPLE_API_ISSUER: false }
        expect(run({ publish: false, has }).signApple).toBe(false)
    })

    it('needs a pinned engine for every platform it builds', () => {
        const lock = JSON.parse(real('engine.lock'))
        delete lock.targets['x86_64-apple-darwin']
        const read = path => (path === 'engine.lock' ? JSON.stringify(lock) : keyed(path))
        expect(run({ read }).errors.join(' ')).toContain('x86_64-apple-darwin')
    })

    it('refuses a config that turns a transport check off or leaves our feed', () => {
        for (const change of [
            text => text.replace('"requireSignedVersion": true', '"requireSignedVersion": false'),
            text =>
                text.replace(
                    '"endpoints": [',
                    '"dangerousAcceptInvalidCerts": true, "endpoints": ['
                ),
            text => text.replace('saya.databookstudio.com', 'example.invalid'),
        ]) {
            const read = path => (path === CONFIG ? change(keyed(path)) : keyed(path))
            expect(run({ publish: false, read }).errors).not.toEqual([])
        }
    })
})
