import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { keepEngineIdentifier } from './macos-engine-identifier.mjs'

/** What `codesign -dv` says, which it says on stderr. */
const signature = path => spawnSync('codesign', ['-dv', path], { encoding: 'utf8' }).stderr
const sign = (path, ...args) =>
    execFileSync('codesign', ['--force', '--sign', '-', ...args, path], { stdio: 'pipe' })

/** An app bundle signed as a build signs it: everything under its file name. */
function bundle() {
    const work = mkdtempSync(join(tmpdir(), 'saya-sign-'))
    const app = join(work, 'SAYA.app')
    const bin = join(app, 'Contents', 'MacOS')
    mkdirSync(bin, { recursive: true })
    writeFileSync(
        join(app, 'Contents', 'Info.plist'),
        `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>saya-desktop</string>
<key>CFBundleIdentifier</key><string>com.databookstudio.saya</string>
</dict></plist>`
    )
    for (const name of ['saya-engine', 'saya-desktop'])
        copyFileSync('/usr/bin/true', join(bin, name))
    sign(join(bin, 'saya-engine'), '--options', 'runtime')
    sign(app, '--options', 'runtime')
    return { work, app, engine: join(bin, 'saya-engine') }
}

describe.skipIf(process.platform !== 'darwin')('the engine keeps the identifier "saya"', () => {
    it('re-signs the renamed engine, keeps the hardened runtime and leaves the app valid', () => {
        const { work, app, engine } = bundle()
        try {
            expect(signature(engine)).toMatch(/Identifier=saya-engine/)
            keepEngineIdentifier(app, '-')
            expect(signature(engine)).toMatch(/^Identifier=saya$/m)
            expect(signature(engine)).toMatch(/flags=0x[0-9a-f]+\(.*runtime.*\)/)
            expect(signature(app)).toMatch(/^Identifier=com\.databookstudio\.saya$/m)
            const verify = spawnSync('codesign', ['--verify', '--strict', '--deep', app])
            expect(verify.status).toBe(0)
        } finally {
            rmSync(work, { recursive: true, force: true })
        }
    })

    it('fails loudly on a bundle with no engine', () => {
        expect(() => keepEngineIdentifier('/nowhere/SAYA.app', '-')).toThrow()
    })
})
