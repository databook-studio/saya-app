import { describe, expect, it } from 'vitest'
import { NO_RECALL, promptsOf, recall } from './history'

const prompts = ['first', 'second', 'third']

describe('recall', () => {
    it('walks back from an empty composer, newest first, and stops at the oldest', () => {
        let step = recall(prompts, NO_RECALL, '', 'up')!
        expect(step.value).toBe('third')
        step = recall(prompts, step.state, step.value, 'up')!
        expect(step.value).toBe('second')
        step = recall(prompts, step.state, step.value, 'up')!
        expect(step.value).toBe('first')
        step = recall(prompts, step.state, step.value, 'up')!
        expect(step.value).toBe('first')
    })

    it('walks forward and ends on an empty composer', () => {
        const back = recall(prompts, { index: 1, shown: 'second' }, 'second', 'down')!
        expect(back.value).toBe('third')
        const end = recall(prompts, back.state, back.value, 'down')!
        expect(end).toEqual({ state: NO_RECALL, value: '' })
        expect(recall(prompts, end.state, '', 'down')).toBeUndefined()
    })

    it('leaves a draft the user typed or edited alone', () => {
        expect(recall(prompts, NO_RECALL, 'typing', 'up')).toBeUndefined()
        expect(recall(prompts, { index: 0, shown: 'third' }, 'third!', 'up')).toBeUndefined()
    })

    it('does nothing without history', () => {
        expect(recall([], NO_RECALL, '', 'up')).toBeUndefined()
    })
})

describe('promptsOf', () => {
    it('lists the chat’s own prompts in order, without consecutive repeats or blanks', () => {
        const items = [
            { kind: 'user', id: '1', text: 'a', origin: 'local' },
            { kind: 'agent', id: '2', text: 'reply' },
            { kind: 'user', id: '3', text: 'a', origin: 'engine' },
            { kind: 'user', id: '4', text: '  ', origin: 'local' },
            { kind: 'user', id: '5', text: 'b', origin: 'local' },
        ] as const
        expect(promptsOf(items)).toEqual(['a', 'b'])
        expect(promptsOf(undefined)).toEqual([])
    })
})
