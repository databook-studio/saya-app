import { execFileSync, spawnSync } from 'node:child_process'
import {
    copyFileSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    rmSync,
    writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const script = fileURLToPath(new URL('./macos-package.sh', import.meta.url))

describe.skipIf(process.platform !== 'darwin')('macOS packaging, ad hoc', () => {
    it('re-signs the app and makes the image and the update package from it', () => {
        const work = mkdtempSync(join(tmpdir(), 'saya-pack-'))
        try {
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
            for (const path of [join(bin, 'saya-engine'), app])
                execFileSync('codesign', ['--force', '--sign', '-', '--options', 'runtime', path], {
                    stdio: 'pipe',
                })
            const out = join(work, 'out')
            const env = { ...process.env, SAYA_SIGN_IDENTITY: '', SAYA_NOTARY_KEY: '' }
            const run = spawnSync('bash', [script, app, '0.1.0', out], { env, encoding: 'utf8' })
            expect(run.status, run.stdout + run.stderr).toBe(0)
            expect(readdirSync(out).sort()).toEqual([
                'SAYA_0.1.0_universal.app.tar.gz',
                'SAYA_0.1.0_universal.dmg',
            ])
            expect(run.stdout).toContain('NOT notarised')
            const volume = join(work, 'volume')
            execFileSync('hdiutil', [
                'attach',
                '-quiet',
                '-nobrowse',
                '-readonly',
                '-mountpoint',
                volume,
                join(out, 'SAYA_0.1.0_universal.dmg'),
            ])
            try {
                expect(existsSync(join(volume, '.VolumeIcon.icns'))).toBe(true)
                const info = execFileSync('xattr', ['-px', 'com.apple.FinderInfo', volume])
                // "Has a custom icon", or Finder ignores the file.
                expect(info.toString().replace(/\s/g, '').slice(16, 20)).toBe('0400')
                expect(existsSync(join(volume, 'SAYA.app'))).toBe(true)
            } finally {
                execFileSync('hdiutil', ['detach', '-quiet', '-force', volume])
            }
            const unpacked = join(work, 'unpacked')
            mkdirSync(unpacked)
            execFileSync('tar', [
                '-xzf',
                join(out, 'SAYA_0.1.0_universal.app.tar.gz'),
                '-C',
                unpacked,
            ])
            expect(readdirSync(unpacked)).toEqual(['SAYA.app'])
            const engine = join(unpacked, 'SAYA.app', 'Contents', 'MacOS', 'saya-engine')
            const shown = spawnSync('codesign', ['-dv', engine], { encoding: 'utf8' }).stderr
            expect(shown).toMatch(/^Identifier=saya$/m)
            expect(existsSync(join(unpacked, '._SAYA.app'))).toBe(false)
        } finally {
            rmSync(work, { recursive: true, force: true })
        }
    }, 60_000)
})
