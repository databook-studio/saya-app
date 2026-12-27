import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ToolCallView } from '../state/types'
import { ToolCallCard } from './ToolCallCard'

const call = (status: ToolCallView['status'], output: string): ToolCallView => ({
    id: 't1',
    title: 'Run npm test',
    kind: 'execute',
    status,
    locations: [],
    content: [{ type: 'content', content: { type: 'text', text: output } }],
})
const draw = (tool: ToolCallView) => render(<ToolCallCard tool={tool} settled />)

describe('a command that did not succeed', () => {
    it.each([
        ['2 failing\nexit code 2', 'exit code 2'],
        ['timed out', 'timed out'],
    ])('says it failed and how it ended', (output, ended) => {
        draw(call('failed', output))
        expect(screen.getByRole('button')).toHaveAccessibleName(`Failed Run npm test ${ended}`)
        expect(screen.getByText(ended)).toBeVisible()
    })

    it('adds nothing for a search that found nothing, which did not fail', () => {
        draw(call('completed', 'exit code 1'))
        expect(screen.queryByText('exit code 1')).toBeNull()
    })

    it('adds nothing when a failure names no ending', () => {
        draw(call('failed', 'the file is outside the folder'))
        expect(screen.getByRole('button')).toHaveAccessibleName('Failed Run npm test')
    })
})
