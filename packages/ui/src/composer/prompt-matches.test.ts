import { describe, expect, it } from 'vitest'
import { matchPrompts } from './prompt-matches'

const prompts = ['Weekly report', 'Reply politely', 'Explain'].map(name => ({
    id: name,
    name,
    text: name,
}))
const names = (draft: string) => matchPrompts(draft, prompts).map(p => p.name)

describe('saved prompts typed after "/"', () => {
    it('matches the start of a word or of the name without spaces', () => {
        expect(names('/rep')).toEqual(['Weekly report', 'Reply politely'])
        expect(names('/weeklyr')).toEqual(['Weekly report'])
        expect(names('/')).toHaveLength(3)
    })
    it('matches nothing once the draft is more than the one word', () => {
        for (const draft of ['', 'rep', '/rep now', 'see /rep']) expect(names(draft)).toEqual([])
    })
})
