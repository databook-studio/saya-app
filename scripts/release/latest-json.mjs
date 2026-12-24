#!/usr/bin/env node
// Writes the update feed for one release from the signatures beside its packages:
//   node scripts/release/latest-json.mjs <folder> <version> <tag> <owner/repository>
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export const SITE = 'https://saya.databookstudio.com'

export const assetNames = version => ({
    dmg: `SAYA_${version}_universal.dmg`,
    macUpdate: `SAYA_${version}_universal.app.tar.gz`,
    windows: `SAYA_${version}_x64-setup.exe`,
})

export function latestJson({ version, tag, repository, signatures, date }) {
    const names = assetNames(version)
    const entry = name => {
        const signature = signatures[name]?.trim()
        if (!signature) throw new Error(`no signature for ${name}`)
        return {
            signature,
            url: `https://github.com/${repository}/releases/download/${tag}/${name}`,
        }
    }
    const mac = entry(names.macUpdate)
    return {
        version,
        notes: `${SITE}/releases/${tag}/`,
        pub_date: date.toISOString(),
        platforms: {
            'darwin-aarch64': mac,
            'darwin-x86_64': mac,
            'windows-x86_64': entry(names.windows),
        },
    }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
    const [folder, version, tag, repository] = process.argv.slice(2)
    const names = assetNames(version)
    const signatures = Object.fromEntries(
        [names.macUpdate, names.windows].map(name => [
            name,
            readFileSync(join(folder, `${name}.sig`), 'utf8'),
        ])
    )
    const feed = latestJson({ version, tag, repository, signatures, date: new Date() })
    writeFileSync(join(folder, 'latest.json'), `${JSON.stringify(feed, null, 4)}\n`)
}
