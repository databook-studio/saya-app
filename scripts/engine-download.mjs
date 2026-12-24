// Downloads the released no-database engine archive and installs the pinned binary.
import { createHash } from 'node:crypto'
import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import { join } from 'node:path'
import { readEngineTar } from './engine-tar.mjs'
import { readEngineZip } from './engine-zip.mjs'

export const DEFAULT_BASE = 'https://github.com/databook-studio/saya-cli/releases/download'
const MAX_ARCHIVE = 200 * 1024 * 1024
const MAX_EXTRACTED = 1024 * 1024 * 1024
const MAX_BINARY = 512 * 1024 * 1024
const TIMEOUT_MS = 120_000
const MAX_REDIRECTS = 5
const EXTRAS = ['README.md', 'LICENSE', 'SECURITY.md']
const sha = bytes => createHash('sha256').update(bytes).digest('hex')

export function archiveName(version, triple) {
    return `saya-engine-${version}-${triple}.${triple.includes('windows') ? 'zip' : 'tar.gz'}`
}

function get(url, { allowHttp, maxBytes, timeoutMs, redirects = 0 }) {
    return new Promise((resolve, reject) => {
        const u = new URL(url)
        if (u.protocol !== 'https:' && !(allowHttp && u.protocol === 'http:')) {
            return reject(new Error(`refusing non-https URL: ${url}`))
        }
        const req = (u.protocol === 'https:' ? https : http).get(u, res => {
            const status = res.statusCode ?? 0
            if ([301, 302, 303, 307, 308].includes(status)) {
                res.resume()
                if (redirects >= MAX_REDIRECTS)
                    return reject(new Error(`too many redirects: ${url}`))
                if (!res.headers.location)
                    return reject(new Error(`redirect without location: ${url}`))
                const next = new URL(res.headers.location, u).href
                if (!next.startsWith('https:')) {
                    return reject(new Error(`refusing redirect to non-https URL: ${next}`))
                }
                return resolve(
                    get(next, { allowHttp: false, maxBytes, timeoutMs, redirects: redirects + 1 })
                )
            }
            if (status !== 200) {
                res.resume()
                return reject(new Error(`download failed: HTTP ${status} for ${url}`))
            }
            const declared = Number(res.headers['content-length'] ?? 0)
            if (declared > maxBytes) {
                res.destroy()
                return reject(
                    new Error(`archive exceeds ${maxBytes} bytes (declared ${declared}): ${url}`)
                )
            }
            const chunks = []
            let total = 0
            res.on('data', chunk => {
                total += chunk.length
                if (total > maxBytes) {
                    res.destroy()
                    return reject(new Error(`archive exceeds ${maxBytes} bytes: ${url}`))
                }
                chunks.push(chunk)
            })
            res.on('end', () => resolve(Buffer.concat(chunks)))
            res.on('error', reject)
        })
        req.setTimeout(timeoutMs, () => req.destroy(new Error(`download timed out: ${url}`)))
        req.on('error', reject)
    })
}

/** Downloads, verifies (archive then binary sha256) and atomically installs the sidecar. */
export async function downloadEngine({
    lockPath,
    outDir,
    triple,
    sidecar,
    baseUrl = process.env.SAYA_ENGINE_BASE_URL || DEFAULT_BASE,
    maxArchiveBytes = MAX_ARCHIVE,
    timeoutMs = TIMEOUT_MS,
}) {
    const lock = JSON.parse(readFileSync(lockPath, 'utf8'))
    const entry = lock.targets?.[triple]
    if (!entry?.sha256) throw new Error(`engine.lock has no sha256 for target ${triple}`)
    if (!entry.archiveSha256)
        throw new Error(`engine.lock has no archiveSha256 for target ${triple}`)
    const url = `${baseUrl.replace(/\/$/, '')}/v${lock.version}/${archiveName(lock.version, triple)}`
    const archive = await get(url, {
        allowHttp: baseUrl !== DEFAULT_BASE,
        maxBytes: maxArchiveBytes,
        timeoutMs,
    })
    const actualArchive = sha(archive)
    if (actualArchive !== entry.archiveSha256) {
        throw new Error(
            `archive sha256 mismatch for ${url}\n  engine.lock: ${entry.archiveSha256}\n  download: ${actualArchive}\nrefusing to install it`
        )
    }
    const windows = triple.includes('windows')
    const dir = `saya-engine-${lock.version}-${triple}`
    const name = windows ? 'saya.exe' : 'saya'
    const allowed = new Set([name, ...EXTRAS].map(f => `${dir}/${f}`))
    const limits = { dir, allowed, maxBytes: MAX_EXTRACTED, maxEntryBytes: MAX_BINARY }
    const files = windows ? readEngineZip(archive, limits) : readEngineTar(archive, limits)
    const bytes = files.get(`${dir}/${name}`)
    if (!bytes) throw new Error(`archive is missing ${dir}/${name}`)
    const actual = sha(bytes)
    if (actual !== entry.sha256) {
        throw new Error(
            `sha256 mismatch for ${name} from ${url}\n  engine.lock (${triple}): ${entry.sha256}\n  file: ${actual}\nrefusing to install it`
        )
    }
    mkdirSync(outDir, { recursive: true })
    const target = join(outDir, sidecar)
    const partial = `${target}.partial`
    try {
        writeFileSync(partial, bytes)
        chmodSync(partial, 0o755)
        renameSync(partial, target)
    } catch (error) {
        rmSync(partial, { force: true })
        throw error
    }
    return { target, version: lock.version, commit: lock.commit, build: lock.build, sha256: actual }
}
