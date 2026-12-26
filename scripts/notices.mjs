#!/usr/bin/env node
// Writes apps/desktop/THIRD-PARTY-NOTICES.txt: every package the app ships, its licence and the
// licence texts. Run after a dependency or engine change, with the engine's source checked out
// at the commit in engine.lock:  node scripts/notices.mjs --engine <saya-cli checkout>
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inputsLine, render } from './notices-lib.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const TARGETS = [
    'aarch64-apple-darwin',
    'x86_64-apple-darwin',
    'x86_64-pc-windows-msvc',
    'x86_64-unknown-linux-gnu',
]
const LICENCE_FILE = /^(licen[cs]e|copying|notice|unlicense|copyright)/i

const texts = dir =>
    readdirSync(dir)
        .filter(name => LICENCE_FILE.test(name) && statSync(join(dir, name)).isFile())
        .sort()
        .map(name => readFileSync(join(dir, name), 'utf8'))

const sorted = entries =>
    [...new Map(entries.map(e => [`${e.name} ${e.version}`, e])).entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([, e]) => e)

function npmEntries() {
    const { packages } = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'))
    return sorted(
        Object.entries(packages)
            .filter(([path, p]) => path.includes('node_modules/') && !p.dev && !p.link)
            .map(([path, p]) => {
                const dir = join(root, path)
                return {
                    name: path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length),
                    version: p.version,
                    license: p.license ?? 'not stated',
                    // An optional package of another system is in the lock but not installed.
                    texts: existsSync(dir) ? texts(dir) : [],
                    authors: [],
                }
            })
    )
}

/** The maths fonts have their own licence; the package's licence file covers only its code. */
function mathFonts() {
    const { packages } = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'))
    return {
        name: 'KaTeX fonts',
        version: packages['node_modules/katex'].version,
        license: 'OFL-1.1',
        texts: [readFileSync(join(root, 'scripts/licenses/katex-fonts-OFL.txt'), 'utf8')],
        authors: [],
    }
}

/** The crates compiled into the programs of `manifest`: normal dependencies, per target. */
function crates(manifest, member) {
    const found = []
    for (const target of TARGETS) {
        const metadata = JSON.parse(
            execFileSync(
                'cargo',
                [
                    'metadata',
                    '--locked',
                    '--format-version',
                    '1',
                    '--filter-platform',
                    target,
                    '--manifest-path',
                    manifest,
                ],
                { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
            )
        )
        const packages = new Map(metadata.packages.map(p => [p.id, p]))
        const nodes = new Map(metadata.resolve.nodes.map(n => [n.id, n]))
        const stack = metadata.workspace_members.filter(id => packages.get(id).name === member)
        if (!stack.length) throw new Error(`${member} is not a member of ${manifest}`)
        const seen = new Set()
        while (stack.length) {
            const id = stack.pop()
            if (seen.has(id)) continue
            seen.add(id)
            for (const dep of nodes.get(id).deps) {
                if (dep.dep_kinds.some(k => k.kind === null)) stack.push(dep.pkg)
            }
        }
        for (const id of seen) {
            const p = packages.get(id)
            if (p.source === null) continue
            found.push({
                name: p.name,
                version: p.version,
                license: p.license ?? 'see its licence file',
                texts: texts(dirname(p.manifest_path)),
                authors: p.authors,
                source: `https://crates.io/crates/${p.name}/${p.version}`,
            })
        }
    }
    return sorted(found)
}

const at = process.argv.indexOf('--engine')
const engine = at > 0 ? process.argv[at + 1] : undefined
if (!engine) {
    console.error('usage: notices.mjs --engine <saya-cli checkout at the engine.lock commit>')
    process.exit(2)
}
const { version } = JSON.parse(readFileSync(join(root, 'engine.lock'), 'utf8'))
const manifest = readFileSync(join(engine, 'crates/saya-cli/Cargo.toml'), 'utf8')
if (!manifest.includes(`version = "${version}"`)) {
    throw new Error(`the source at ${engine} is not engine ${version}`)
}
const out = join(root, 'apps/desktop/THIRD-PARTY-NOTICES.txt')
const notices = render({
    inputs: inputsLine(path => readFileSync(join(root, path), 'utf8')),
    groups: [
        {
            title: 'The bundled engine (saya-engine)',
            entries: [
                {
                    name: 'saya-cli',
                    version,
                    license: 'Apache-2.0',
                    texts: texts(engine),
                    authors: [],
                },
            ],
        },
        { title: 'JavaScript packages in the app', entries: npmEntries() },
        { title: 'Fonts in the app', entries: [mathFonts()] },
        {
            title: 'Rust crates in the app',
            entries: crates(join(root, 'apps/desktop/src-tauri/Cargo.toml'), 'saya-desktop'),
        },
        {
            title: 'Rust crates in the engine',
            entries: crates(join(engine, 'Cargo.toml'), 'saya-cli'),
        },
    ],
})
writeFileSync(out, notices)
console.log(`${out}: ${Buffer.byteLength(notices)} bytes`)
