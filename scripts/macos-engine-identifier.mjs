#!/usr/bin/env node
// The bundled engine is the file `saya-engine`, and a build signs it under that name. macOS ties
// saved Keychain keys to the signing identifier, which was `saya`, so this signs the engine again
// as `saya` and then the app around it. Run it on the built .app, before making the .dmg and
// notarizing:  node scripts/macos-engine-identifier.mjs <SAYA.app> "<signing identity>"
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export const ENGINE_IDENTIFIER = 'saya'

export function keepEngineIdentifier(app, identity) {
    // "-" is an ad-hoc signature, which takes no timestamp.
    const timestamp = identity === '-' ? [] : ['--timestamp']
    const sign = (path, ...more) =>
        execFileSync('codesign', ['--force', '--sign', identity, ...timestamp, ...more, path], {
            stdio: 'pipe',
        })
    const keep = 'entitlements,flags,runtime'
    sign(
        join(app, 'Contents', 'MacOS', 'saya-engine'),
        '--identifier',
        ENGINE_IDENTIFIER,
        `--preserve-metadata=${keep}`
    )
    // The app's seal covers the engine's signature, so it is made again.
    sign(app, `--preserve-metadata=identifier,${keep}`)
    execFileSync('codesign', ['--verify', '--strict', '--deep', app], { stdio: 'pipe' })
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    const [app, identity] = process.argv.slice(2)
    if (!app || !identity) {
        console.error('usage: macos-engine-identifier.mjs <SAYA.app> <signing identity>')
        process.exit(2)
    }
    keepEngineIdentifier(app, identity)
    console.log(`the engine in ${app} is signed as "${ENGINE_IDENTIFIER}"`)
}
