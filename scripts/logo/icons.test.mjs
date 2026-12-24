import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { drawingFor } from './drawings.mjs'
import { icnsEntries, icoEntries, pngSize } from './formats.mjs'

const root = new URL('../../', import.meta.url)
const bytes = path => readFileSync(new URL(path, root))
const icon = name => bytes(`apps/desktop/src-tauri/icons/${name}`)

/** The placeholder's files, by content: none of them may come back. */
const PLACEHOLDER = new Set(
    readFileSync(new URL('placeholder.sha256', import.meta.url), 'utf8').match(/^[0-9a-f]{64}/gm)
)
const isNew = data => !PLACEHOLDER.has(createHash('sha256').update(data).digest('hex'))

describe('the app icons', () => {
    it.each([
        ['32x32.png', 32],
        ['64x64.png', 64],
        ['128x128.png', 128],
        ['128x128@2x.png', 256],
        ['icon.png', 512],
    ])('%s is %d pixels square and not the placeholder', (name, size) => {
        expect(pngSize(icon(name))).toEqual([size, size])
        expect(isNew(icon(name))).toBe(true)
    })

    it('icon.ico holds every size Windows asks for', () => {
        const sizes = icoEntries(icon('icon.ico')).map(entry => entry.size)
        expect(sizes).toEqual([16, 20, 24, 32, 40, 48, 64, 256])
        expect(isNew(icon('icon.ico'))).toBe(true)
    })

    it('icon.icns holds every size macOS asks for', () => {
        const types = icnsEntries(icon('icon.icns')).map(entry => entry.type)
        expect(types.sort()).toEqual(
            'ic07 ic08 ic09 ic10 ic11 ic12 ic13 ic14 il32 is32 l8mk s8mk'.split(' ')
        )
        expect(isNew(icon('icon.icns'))).toBe(true)
    })

    it('icon.icns has a picture, not an empty square, at 16 and 32 pixels', () => {
        const file = icon('icon.icns')
        for (const type of ['s8mk', 'l8mk']) {
            const at = file.indexOf(type)
            const alpha = file.subarray(at + 8, at + file.readUInt32BE(at + 4))
            expect(Math.max(...alpha)).toBe(255)
        }
    })

    it('uses the drawing made for each size', () => {
        expect([16, 20, 24].map(drawingFor)).toEqual(['tiny', 'tiny', 'tiny'])
        expect([32, 40, 48, 64].map(drawingFor)).toEqual(['small', 'small', 'small', 'small'])
        expect([128, 256, 512, 1024].map(drawingFor)).toEqual(['large', 'large', 'large', 'large'])
    })

    it('has a mask for each tray state, all different', () => {
        const masks = ['idle', 'running', 'needs-you'].map(n =>
            bytes(`apps/desktop/src-tauri/icons/tray/${n}.a8`)
        )
        for (const mask of masks) {
            expect(mask).toHaveLength(32 * 32)
            // Solid ink somewhere, and clear corners: not an empty or a filled square.
            expect(Math.max(...mask)).toBe(255)
            expect([mask[0], mask[31], mask[992], mask[1023]]).toEqual([0, 0, 0, 0])
        }
        expect(new Set(masks.map(m => m.toString('base64'))).size).toBe(3)
    })

    it('has the installer header at the size the installer draws', () => {
        const bmp = bytes('apps/desktop/src-tauri/windows/header.bmp')
        expect(bmp.subarray(0, 2).toString()).toBe('BM')
        expect([bmp.readInt32LE(18), bmp.readInt32LE(22)]).toEqual([150, 57])
    })
})

describe('the logo drawings', () => {
    const svgs = [
        ['assets/logo/', readdirSync(new URL('assets/logo/', root))],
        ['packages/ui/src/theme/logo/', readdirSync(new URL('packages/ui/src/theme/logo/', root))],
        ['site/', readdirSync(new URL('site/', root))],
    ].flatMap(([dir, names]) => names.filter(n => n.endsWith('.svg')).map(n => `${dir}${n}`))

    it('are there', () => expect(svgs.length).toBeGreaterThanOrEqual(11))

    it.each(svgs)('%s has a name for a screen reader and loads nothing', path => {
        const svg = bytes(path).toString()
        expect(svg).toMatch(/<title>SAYA<\/title>|<title>Saya<\/title>|aria-hidden="true"/)
        expect(svg).not.toMatch(/(href|src)=|<script|<image|@import|<!ENTITY/i)
    })
})

describe('the installer and the README', () => {
    it('gives the Windows installer and uninstaller the icon and header', () => {
        const { bundle } = JSON.parse(bytes('apps/desktop/src-tauri/tauri.conf.json').toString())
        expect(bundle.windows.nsis).toMatchObject({
            installerIcon: 'icons/icon.ico',
            uninstallerIcon: 'icons/icon.ico',
            headerImage: 'windows/header.bmp',
            uninstallerHeaderImage: 'windows/header.bmp',
        })
    })

    it('shows the logo at the top of the README, light and dark', () => {
        const top = bytes('README.md').toString().split('\n').slice(0, 10).join('\n')
        expect(top).toContain('packages/ui/src/theme/logo/horizontal-dark.svg')
        expect(top).toContain('packages/ui/src/theme/logo/horizontal-light.svg')
        expect(top).toContain('alt="SAYA"')
    })
})
