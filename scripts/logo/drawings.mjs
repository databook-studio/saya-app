// The owner's drawings in assets/logo, turned into the variant each place needs. Only ring
// thickness and scale differ between sizes; the shapes and colours are the sources'.
import { readFileSync } from 'node:fs'

const source = name =>
    readFileSync(new URL(`../../assets/logo/${name}.svg`, import.meta.url), 'utf8')

/** Which drawing an icon of `size` pixels uses. */
export const drawingFor = size => (size <= 24 ? 'tiny' : size <= 64 ? 'small' : 'large')

// Ring thickness, in the units of each source. White on lavender is faint when small: the
// small and tiny rings are as heavy as they can be with about a pixel of lavender between.
const heavy = size => (size <= 24 ? 28 : size < 48 ? 13 : 17)
/** The large drawing's thickness where it is still drawn small. */
const LARGE = { 128: 9, 256: 7 }
/** Small and tiny are drawn slightly bigger in their tile than in the sources. */
const SCALE = 3.3

const stroke = (svg, width) => svg.replace(/stroke-width="[\d.]+"/g, `stroke-width="${width}"`)

/** Everything between the root element's tags, its title left out. */
const inner = svg =>
    svg.replace(/^<svg[^>]*>(<title>[^<]*<\/title>)?/, '').replace(/<\/svg>\s*$/, '')

const wrap = (body, viewBox = '0 0 1024 1024') =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"><title>SAYA</title>${body}</svg>\n`

/**
 * A square icon of `size` pixels. `mac` keeps the standard margin around the tile; without
 * it the tile fills the picture. `square` also takes the round corners off (iOS rounds).
 */
export function tile(size, { mac = false, square = false } = {}) {
    const which = drawingFor(size)
    let body
    if (which === 'large') {
        body = inner(stroke(source('icon-A-large'), LARGE[size] ?? 5))
    } else {
        const move = Math.round(512 - 220 * SCALE)
        body = inner(stroke(source(`icon-A-${which}`), heavy(size))).replace(
            /translate\([^)]*\) scale\([^)]*\)/,
            `translate(${move} ${move}) scale(${SCALE})`
        )
        // These sources fill the picture; the Mac tile sits inside a margin.
        if (mac) body = `<g transform="translate(100 100) scale(0.8046875)">${body}</g>`
    }
    if (square) body = body.replace(/ rx="\d+"/, ' rx="0"')
    const viewBox = which === 'large' && !mac ? '100 100 824 824' : undefined
    return wrap(body, viewBox)
}

/** A lockup (rings and the word), its rings made heavy enough to be drawn small. */
export function lockup(shape, theme) {
    const svg = source(`${shape}-${theme}`)
    return stroke(svg, shape === 'stacked' ? 6 : 8)
}

/** A lockup placed in a box of another picture. */
function placed(shape, theme, x, y, width, height) {
    const svg = lockup(shape, theme)
    const viewBox = svg.match(/viewBox="([^"]+)"/)[1]
    return `<svg x="${x}" y="${y}" width="${width}" height="${height}" viewBox="${viewBox}">${inner(svg)}</svg>`
}

/** 1200 by 1200; the middle 630 rows are the social preview. */
export function social() {
    const gradient =
        '<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="#b9a6da"/><stop offset="1" stop-color="#a48ec8"/>' +
        '</linearGradient></defs><rect width="1200" height="1200" fill="url(#bg)"/>'
    // The words are set in a system font, so make the pictures on a Mac.
    const line =
        '<text x="600" y="838" text-anchor="middle" font-family="Georgia, serif" font-size="44" ' +
        'fill="#ffffff">A desktop agent for code and everyday work</text>'
    const logo = placed('stacked', 'dark', 411, 322, 378, 450)
    return wrap(gradient + logo + line, '0 0 1200 1200')
}

/** 150 by 150; the top 57 rows are the installer's header. */
export function installerHeader() {
    const white = '<rect width="150" height="150" fill="#ffffff"/>'
    return wrap(white + placed('horizontal', 'light', 16, 10, 118, 37), '0 0 150 150')
}

/** The menu-bar and tray glyphs: the tiny drawing's two rings, one colour. */
export function tray(state) {
    const tiny = source('icon-A-tiny')
    const outer = tiny.match(/<path d="([^"]+)"/)[1]
    const ring = width =>
        `fill="none" stroke="#000" stroke-width="${width}" stroke-linejoin="round"`
    const rings = `<circle cx="220" cy="220" r="65.4" ${ring(24)}/><path d="${outer}" ${ring(24)}/>`
    const body = {
        idle: rings,
        // Work is going on: a dot in the middle.
        running: `${rings}<circle cx="220" cy="220" r="32" fill="#000"/>`,
        // It wants you: the mark filled solid, the inner ring cut out of it.
        'needs-you':
            '<mask id="cut" maskUnits="userSpaceOnUse" x="80" y="80" width="280" height="280">' +
            '<rect x="80" y="80" width="280" height="280" fill="#fff"/>' +
            '<circle cx="220" cy="220" r="65.4" fill="none" stroke="#000" stroke-width="20"/></mask>' +
            `<path d="${outer}" fill="#000" stroke="#000" stroke-width="24" mask="url(#cut)"/>`,
    }[state]
    return wrap(body, '85 85 270 270')
}
