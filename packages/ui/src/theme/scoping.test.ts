// @vitest-environment node
/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const here = new URL('./', import.meta.url)
const sheets = readdirSync(here).filter(name => name.endsWith('.css'))

/** Every selector of a sheet, without comments and keyframe steps. */
function selectors(name: string): string[] {
    const css = readFileSync(new URL(name, here), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, '')
    return [...css.matchAll(/([^{}@;]+)\{[^{}]*\}/g)]
        .flatMap(([, list]) => list!.split(/,(?![^()]*\))/))
        .map(selector => selector.trim())
        .filter(Boolean)
}

const classesOf = (selector: string) => [
    ...new Set([...selector.matchAll(/\.(-?[a-zA-Z_][\w-]*)/g)].map(m => m[1]!)),
]

/** Sheets that may name no class at all: the reset, the search marks and the printed page. */
const PLAIN = ['base.css', 'find.css', 'print.css', 'tokens.css']

/**
 * Parts whose own styles are split over these sheets on purpose. A new entry means two
 * sheets style the same thing everywhere it is used: scope it under the page's class instead.
 */
const SPLIT: Record<string, string[]> = {
    'saya-root': ['base.css', 'frame.css', 'tokens.css'],
    'saya-picker': ['composer.css', 'frame.css'],
    'saya-suggest': ['composer.css', 'pages.css'],
    'saya-settings': ['settings-controls.css', 'settings-frame.css'],
    'saya-settings-rows': ['providers.css', 'settings-controls.css', 'settings-pages.css'],
    'saya-row-text': ['settings-controls.css', 'settings-pages.css'],
    'saya-setup': ['settings-controls.css', 'setup.css'],
    'saya-back': ['settings-controls.css', 'settings-page.css'],
    'saya-back-narrow': ['settings-frame.css', 'settings-page.css'],
    'saya-page-head': ['settings-frame.css', 'settings-page.css'],
    'saya-page-body': ['settings-frame.css', 'settings-page.css'],
    'saya-page-foot': ['settings-frame.css', 'settings-page.css'],
    'saya-disclosure-body': ['settings-pages.css', 'settings-text.css'],
}

describe('stylesheets keep to their own parts', () => {
    it('styles a class on its own in one sheet only', () => {
        const owners = new Map<string, Set<string>>()
        for (const sheet of sheets)
            for (const selector of selectors(sheet)) {
                const classes = classesOf(selector)
                if (classes.length !== 1) continue
                owners.set(classes[0]!, (owners.get(classes[0]!) ?? new Set()).add(sheet))
            }
        const leaks = [...owners]
            .filter(([, files]) => files.size > 1)
            .filter(([name, files]) => [...files].some(f => !SPLIT[name]?.includes(f)))
            .map(([name, files]) => `.${name}: ${[...files].sort().join(', ')}`)
        expect(leaks).toEqual([])
    })

    it('styles no bare element outside the base sheets', () => {
        const bare = sheets
            .filter(sheet => !PLAIN.includes(sheet))
            .flatMap(sheet =>
                selectors(sheet)
                    .filter(selector => classesOf(selector).length === 0)
                    .map(selector => `${sheet}: ${selector}`)
            )
        expect(bare).toEqual([])
    })
})
