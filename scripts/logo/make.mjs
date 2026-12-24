// Makes every logo file from the drawings in assets/logo:
//
//     node scripts/logo/make.mjs
//
// The renderer is the Tauri CLI that the repository already uses (`tauri icon`).
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { installerHeader, lockup, social, tile, tray } from './drawings.mjs'
import { bmp, icns, ico, pixels, pngSize } from './formats.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const cli = join(root, 'node_modules/@tauri-apps/cli/tauri.js')
const work = mkdtempSync(join(tmpdir(), 'saya-logo-'))
let count = 0

/** A square picture of `svg`, `size` pixels on a side, as PNG. */
function render(svg, size) {
    const dir = join(work, String(++count))
    mkdirSync(dir)
    writeFileSync(join(dir, 'in.svg'), svg)
    execFileSync(process.execPath, [cli, 'icon', join(dir, 'in.svg'), '-o', dir, '-p', `${size}`], {
        stdio: 'ignore',
    })
    return readFileSync(join(dir, `${size}x${size}.png`))
}

const put = (path, data) => {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), data)
}

/** The rows `from` to `from + height` of a picture, as PNG. */
function crop(png, from, height) {
    const [width] = pngSize(png)
    const rgba = pixels(png)
    const rows = Buffer.alloc((width * 4 + 1) * height)
    for (let y = 0; y < height; y++) {
        const start = (from + y) * width * 4
        rgba.copy(rows, y * (width * 4 + 1) + 1, start, start + width * 4)
    }
    const chunk = (type, data) => {
        const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
        let crc = 0xffffffff
        for (const byte of body) {
            crc ^= byte
            for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
        }
        const out = Buffer.alloc(body.length + 8)
        out.writeUInt32BE(data.length, 0)
        body.copy(out, 4)
        out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, out.length - 4)
        return out
    }
    const header = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 8, 6, 0, 0, 0])
    header.writeUInt32BE(width, 0)
    header.writeUInt32BE(height, 4)
    return Buffer.concat([
        png.subarray(0, 8),
        chunk('IHDR', header),
        chunk('IDAT', deflateSync(rows, { level: 9 })),
        chunk('IEND', Buffer.alloc(0)),
    ])
}

const app = 'apps/desktop/src-tauri'
for (const [name, size] of [
    ['32x32', 32],
    ['64x64', 64],
    ['128x128', 128],
    ['128x128@2x', 256],
    ['icon', 512],
]) {
    put(`${app}/icons/${name}.png`, render(tile(size), size))
}
put(`${app}/icons/icon.ico`, ico([16, 20, 24, 32, 40, 48, 64, 256].map(s => render(tile(s), s))))
const mac = [16, 32, 64, 128, 256, 512, 1024].map(s => [s, render(tile(s, { mac: true }), s)])
put(`${app}/icons/icon.icns`, icns(Object.fromEntries(mac)))

for (const state of ['idle', 'running', 'needs-you']) {
    const rgba = pixels(render(tray(state), 32))
    put(`${app}/icons/tray/${state}.a8`, Buffer.from(rgba.filter((_, i) => i % 4 === 3)))
}
put(`${app}/windows/header.bmp`, bmp(render(installerHeader(), 150), 150, 57))

// The page of the app and the README draw the lockups themselves.
for (const shape of ['stacked', 'horizontal']) {
    for (const theme of ['light', 'dark']) {
        put(`packages/ui/src/theme/logo/${shape}-${theme}.svg`, lockup(shape, theme))
    }
}
put('site/favicon.svg', tile(24))
put('site/icon.png', render(tile(64), 64))
put('site/apple-touch-icon.png', render(tile(180, { square: true }), 180))
put('site/social.png', crop(render(social(), 1200), 285, 630))
rmSync(work, { recursive: true, force: true })
console.log(`made ${count} renderings`)
