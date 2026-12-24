#!/usr/bin/env node
// Decides, before anything is built, whether a release may go ahead: the tag names the version,
// every platform has a pinned published engine, and everything publishing needs is there. It is
// given only whether each secret is set, never its value.
import { appendFileSync, readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { archiveName, DEFAULT_BASE } from '../engine-download.mjs'

const APPLE = [
    'APPLE_CERTIFICATE',
    'APPLE_CERTIFICATE_PASSWORD',
    'APPLE_SIGNING_IDENTITY',
    'APPLE_API_ISSUER',
    'APPLE_API_KEY',
    'APPLE_API_KEY_BASE64',
]
const UPDATE = ['TAURI_SIGNING_PRIVATE_KEY', 'TAURI_SIGNING_PRIVATE_KEY_PASSWORD']
export const SECRETS = [...APPLE, ...UPDATE]

/** The platforms a release builds. */
export const TARGETS = [
    'aarch64-apple-darwin',
    'x86_64-apple-darwin',
    'x86_64-pc-windows-msvc',
    'x86_64-unknown-linux-gnu',
]

export const FEED = channel => `https://saya.databookstudio.com/updates/${channel}/latest.json`

export function guard({ tag, publish, has, read }) {
    const errors = []
    const { version } = JSON.parse(read('apps/desktop/package.json'))

    let channel = 'beta'
    if (tag === `v${version}`) channel = 'stable'
    else if (tag !== `v${version}-beta` && (tag || publish))
        errors.push(
            `the tag "${tag}" is not v${version} or v${version}-beta, the version in apps/desktop/package.json`
        )

    const { targets } = JSON.parse(read('engine.lock'))
    for (const target of TARGETS) {
        const pinned = targets?.[target]
        const whole = [pinned?.sha256, pinned?.archiveSha256].every(h => /^[0-9a-f]{64}$/.test(h))
        if (!whole) errors.push(`engine.lock does not pin a published engine for ${target}`)
    }

    const { updater } = JSON.parse(read('apps/desktop/src-tauri/tauri.conf.json')).plugins
    if (updater.requireSignedVersion !== true)
        errors.push('tauri.conf.json must require a signed version for updates')
    if (/dangerous|allowDowngrades/i.test(JSON.stringify(updater)))
        errors.push('tauri.conf.json turns a check of the updater off')
    if (updater.endpoints.join() !== FEED('beta'))
        errors.push(`tauri.conf.json must name ${FEED('beta')} and nothing else`)

    const keyed = Boolean(updater.pubkey) && !updater.pubkey.startsWith('NOT-A-KEY')
    const missing = SECRETS.filter(name => !has[name]).map(name => `secret ${name}`)
    if (!keyed) missing.push('the real update public key in tauri.conf.json')
    if (publish && missing.length)
        errors.push(`cannot publish, missing:\n  ${missing.join('\n  ')}`)

    return {
        errors,
        missing,
        version,
        channel,
        tag: tag || `v${version}-beta`,
        signApple: APPLE.every(name => has[name]),
        signUpdate: keyed && UPDATE.every(name => has[name]),
    }
}

/** The pinned archives that are not where the lock says they are published. */
async function unpublished() {
    const lock = JSON.parse(readFileSync('engine.lock', 'utf8'))
    const missing = []
    for (const target of TARGETS) {
        const url = `${DEFAULT_BASE}/v${lock.version}/${archiveName(lock.version, target)}`
        const answer = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(30_000) })
        if (!answer.ok) missing.push(`no published engine at ${url} (HTTP ${answer.status})`)
    }
    return missing
}

async function main() {
    process.chdir(fileURLToPath(new URL('../..', import.meta.url)))
    const env = process.env
    const result = guard({
        tag: env.RELEASE_TAG ?? '',
        publish: env.PUBLISH === 'true',
        has: Object.fromEntries(SECRETS.map(name => [name, env[`HAS_${name}`] === 'true'])),
        read: path => readFileSync(path, 'utf8'),
    })
    result.errors.push(...(await unpublished()))
    if (result.missing.length) console.log(`Not set up yet:\n  ${result.missing.join('\n  ')}`)
    if (!result.signApple) console.log('The Mac build will NOT be signed or notarised.')
    if (!result.signUpdate) console.log('The update packages will NOT be signed.')
    for (const error of result.errors) console.error(`::error::${error.replaceAll('\n', '%0A')}`)
    if (result.errors.length) process.exit(1)
    const outputs = ['version', 'channel', 'tag', 'signApple', 'signUpdate']
    if (env.GITHUB_OUTPUT)
        appendFileSync(env.GITHUB_OUTPUT, outputs.map(k => `${k}=${result[k]}\n`).join(''))
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main()
