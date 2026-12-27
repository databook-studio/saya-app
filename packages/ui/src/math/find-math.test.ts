import { describe, expect, it } from 'vitest'
import { findMath, MAX_FORMULAS, MAX_TEX } from './find-math'

const found = (text: string) =>
    findMath(text, []).map(m => [m.tex.trim(), m.display ? 'block' : 'line'])

describe('findMath', () => {
    it.each([
        ['so $x^2 + y$ holds', 'x^2 + y', 'line'],
        ['$$\n\\sum_{i} a_i\n$$', '\\sum_{i} a_i', 'block'],
        ['and \\(a_1\\) here', 'a_1', 'line'],
        ['\\[\n E = mc^2 \n\\]', 'E = mc^2', 'block'],
        ['$\\text{if the sum is} > 0$.', '\\text{if the sum is} > 0', 'line'],
        ['($n$-th)', 'n', 'line'],
    ])('reads %j as a formula', (text, tex, kind) => {
        expect(found(text)).toEqual([[tex, kind]])
    })

    it.each([
        '$5 and $10',
        'from $5-$10 a seat',
        'it costs $10/month, paid in US$.',
        'set $HOME/$USER and $PATH',
        'an escaped \\$x\\$ stays',
        'a lone $ sign, or 5$ later',
        '$ x $',
        '$$\n\nnot across a blank line\n\n$$',
        '\\(never closed',
        '$one\ntwo$',
        '$100 (was $120)',
    ])('leaves %j as words', text => {
        expect(found(text)).toEqual([])
    })

    it('looks nowhere it was told to skip, and does not close inside it', () => {
        expect(findMath('`$x$`', [[0, 5]])).toEqual([])
        expect(findMath('$a `b$` c', [[3, 7]])).toEqual([])
    })

    it('has limits on the size and number of formulas', () => {
        expect(found(`$$${'x'.repeat(MAX_TEX + 1)}$$`)).toEqual([])
        expect(found('$x$ '.repeat(MAX_FORMULAS + 5))).toHaveLength(MAX_FORMULAS)
    })
})
