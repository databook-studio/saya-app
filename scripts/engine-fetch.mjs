#!/usr/bin/env node
// Places the pinned `saya` engine where the Tauri shell expects its sidecar:
//   apps/desktop/src-tauri/binaries/saya-engine-<target-triple>[.exe]
//
// Default: download the released engine archive (engine-download.mjs); the archive and the binary
// sha256 must both equal engine.lock. SAYA_ENGINE_BIN installs a locally built binary instead
// (its sha256 must equal the lock's), or nothing is written.
import { createHash } from 'node:crypto'
import { chmodSync, copyFileSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { downloadEngine as download } from './engine-download.mjs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const TRIPLES = {
    'darwin:arm64': 'aarch64-apple-darwin',
    'darwin:x64': 'x86_64-apple-darwin',
    'linux:x64': 'x86_64-unknown-linux-gnu',
    'linux:arm64': 'aarch64-unknown-linux-gnu',
    'win32:x64': 'x86_64-pc-windows-msvc',
    'win32:arm64': 'aarch64-pc-windows-msvc',
}

export function hostTriple(platform = process.platform, arch = process.arch) {
    const triple = TRIPLES[`${platform}:${arch}`]
    if (!triple) throw new Error(`no known target triple for ${platform}/${arch}`)
    return triple
}

export function sha256Of(path) {
    return createHash('sha256').update(readFileSync(path)).digest('hex')
}

export function sidecarName(triple) {
    return `saya-engine-${triple}${triple.includes('windows') ? '.exe' : ''}`
}

/** Copies `bin` to `<outDir>/saya-engine-<triple>` after checking it against the lock. */
export function fetchEngine({ lockPath, bin, outDir, triple }) {
    const lock = JSON.parse(readFileSync(lockPath, 'utf8'))
    const entry = lock.targets?.[triple]
    if (!entry?.sha256) throw new Error(`engine.lock has no sha256 for target ${triple}`)
    const actual = sha256Of(bin)
    if (actual !== entry.sha256) {
        throw new Error(
            `sha256 mismatch for ${bin}\n  engine.lock (${triple}): ${entry.sha256}\n  file: ${actual}\nrefusing to install it`
        )
    }
    mkdirSync(outDir, { recursive: true })
    const target = join(outDir, sidecarName(triple))
    const partial = `${target}.partial`
    try {
        copyFileSync(bin, partial)
        chmodSync(partial, 0o755)
        renameSync(partial, target)
    } catch (error) {
        rmSync(partial, { force: true })
        throw error
    }
    return { target, version: lock.version, commit: lock.commit, build: lock.build, sha256: actual }
}

/** Downloads the released engine for `triple` into the sidecar location. */
export function downloadEngine(options) {
    return download({ ...options, sidecar: sidecarName(options.triple) })
}

async function main() {
    const bin = process.env.SAYA_ENGINE_BIN
    try {
        const base = {
            lockPath: join(root, 'engine.lock'),
            outDir: join(root, 'apps/desktop/src-tauri/binaries'),
            triple: process.env.SAYA_ENGINE_TARGET ?? hostTriple(),
        }
        const result = bin
            ? fetchEngine({ ...base, bin: resolve(bin) })
            : await downloadEngine(base)
        console.warn(
            `installed saya ${result.version} (${result.commit}, ${result.build}) -> ${result.target}`
        )
    } catch (error) {
        console.error(error instanceof Error ? error.message : String(error))
        process.exit(1)
    }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main()
