import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Snippet, trimLead } from './Snippet'

/** About how many characters of a snippet a row shows at these sidebar widths. */
const SHOWN = [
    [200, 22],
    [260, 32],
] as const

const engine = '…and after reading the whole module I found the parser drops quoted commas.'

describe('the start of a snippet', () => {
    it.each(SHOWN)('shows the first marked word in full at %i px', (_width, chars) => {
        for (const query of ['parser', 'quoted commas', 'module I']) {
            const shown = trimLead(engine, query).slice(0, chars)
            expect(shown.toLowerCase()).toContain(query.toLowerCase())
        }
    })

    it('keeps a few whole words before it, after an ellipsis', () => {
        expect(trimLead(engine, 'parser')).toBe('…I found the parser drops quoted commas.')
        expect(trimLead('an extraordinarily-long-compound parser', 'parser')).toBe('…parser')
    })

    it('leaves a short lead, or a snippet without the words, as it came', () => {
        expect(trimLead('…the parser', 'PARSER')).toBe('…the parser')
        expect(trimLead(engine, 'nowhere')).toBe(engine)
    })

    it('marks the word and keeps the whole snippet in the tooltip', () => {
        const { container } = render(<Snippet text={engine} query="parser" />)
        expect(container.querySelector('mark')).toHaveTextContent('parser')
        expect(container.firstChild).toHaveAttribute('title', engine)
    })
})
