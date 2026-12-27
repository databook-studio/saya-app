// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const here = new URL('./', import.meta.url)
const read = (name: string) =>
    readFileSync(new URL(name, here), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

/** Every sheet in the order the app loads them. */
const css = [...read('index.css').matchAll(/@import '\.\/([\w-]+\.css)'/g)]
    .map(([, name]) => read(name!))
    .join('\n')
const tokens = read('tokens.css')

interface Rule {
    selector: string
    weight: number
    at: number
    body: string
}

/**
 * The rules that can reach a button of the kit on a page: a `.saya-btn` with at most a
 * variant and states, alone or under `.saya-page` / `.saya-settings` / `.saya-setup`.
 */
const KIT =
    /^(?:\.saya-(?:page|settings|setup) )?\.saya-btn(?:\[data-variant(?:='[\w-]+')?\]|:hover|:active|:focus-visible|:not\([^)]*\)|:disabled)*$/

const rules: Rule[] = [...css.matchAll(/([^{}@;]+)\{([^{}]*)\}/g)].flatMap(([, list, body], at) =>
    list!
        .split(/,(?![^()]*\))/)
        .map(s => s.trim())
        .filter(s => KIT.test(s))
        .map(selector => ({
            selector,
            body: body!,
            at,
            weight: (selector.match(/\.[\w-]+|\[[^\]]*\]|:(?!not\()[\w-]+/g) ?? []).length,
        }))
)

type State = 'rest' | 'hover' | 'focus-visible' | 'active'

function matches(selector: string, variant: string | undefined, state: State): boolean {
    const bare = selector.replace(/^\.saya-\w+ /, '')
    // The button is enabled, so `:not(:disabled)` holds; the other `:not` is about variants.
    if (bare.includes(':not([data-variant]') && variant) return false
    const plain = bare.replace(/:not\([^)]*\)/g, '')
    if (plain.includes(':disabled')) return false
    for (const [, wanted] of plain.matchAll(/\[data-variant(?:='([\w-]+)')?\]/g))
        if (!variant || (wanted && wanted !== variant)) return false
    // A pressed or keyboard-focused button may also be under the pointer.
    const on = state === 'rest' ? [] : [state, ...(state === 'active' ? ['hover'] : [])]
    return [...plain.matchAll(/:(hover|active|focus-visible)/g)].every(([, s]) => on.includes(s!))
}

/** The winning value of a property, by weight and then order. */
function won(variant: string | undefined, state: State, property: string): string | undefined {
    return rules
        .filter(r => matches(r.selector, variant, state))
        .sort((a, b) => a.weight - b.weight || a.at - b.at)
        .map(r => new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`).exec(r.body)?.[1]?.trim())
        .filter(Boolean)
        .pop()
}

function colours(theme: 'light' | 'dark'): Map<string, string> {
    const found = (block: string) =>
        [...block.matchAll(/(--saya-[\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map(
            m => [m[1]!, m[2]!] as const
        )
    const blocks = [...tokens.matchAll(/([^{}]*)\{([^{}]*)\}/g)]
    const light = blocks.filter(b => !/dark/.test(b[1]!)).flatMap(b => found(b[2]!))
    const dark = blocks.filter(b => /data-theme='dark'/.test(b[1]!)).flatMap(b => found(b[2]!))
    return new Map(theme === 'light' ? light : [...light, ...dark])
}

const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map(i => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

const contrast = (a: string, b: string) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
    return (hi! + 0.05) / (lo! + 0.05)
}

const KINDS = [undefined, 'primary', 'danger', 'ghost', 'danger-text']
const STATES: State[] = ['rest', 'hover', 'focus-visible', 'active']

describe('a button’s label can be read', () => {
    for (const theme of ['light', 'dark'] as const)
        for (const variant of KINDS)
            it(`${theme}, ${variant ?? 'plain'}: at rest, hovered, focused and pressed`, () => {
                const palette = colours(theme)
                const resolve = (value: string | undefined, fallback: string) => {
                    const name = /var\((--saya-[\w-]+)/.exec(value ?? '')?.[1]
                    // Transparent, or nothing said: what shows is the page behind.
                    return palette.get(name ?? fallback)!
                }
                const read = STATES.map(state => {
                    const ink = resolve(won(variant, state, 'color'), '--saya-text-primary')
                    const paper = resolve(won(variant, state, 'background'), '--saya-bg-primary')
                    return { state, ratio: Math.round(contrast(ink, paper) * 100) / 100 }
                })
                expect(read.filter(r => !(r.ratio >= 4.5))).toEqual([])
            })
})
