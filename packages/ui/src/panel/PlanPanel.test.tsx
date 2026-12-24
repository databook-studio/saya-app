import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PlanPanel } from './PlanPanel'

describe('PlanPanel', () => {
    const entries = [
        { content: 'Read the notes', priority: 'high', status: 'completed' as const },
        { content: 'Write the summary', priority: 'high', status: 'in_progress' as const },
        { content: 'Report back', priority: 'low', status: 'pending' as const },
    ]

    it('renders nothing without a plan', () => {
        const { container } = render(<PlanPanel entries={[]} />)
        expect(container).toBeEmptyDOMElement()
    })

    it('lists entries with their state in words, and counts the done ones', () => {
        render(<PlanPanel entries={entries} />)
        expect(screen.getByRole('region', { name: 'Plan' })).toBeInTheDocument()
        expect(screen.getByText('1 of 3 done')).toBeInTheDocument()
        expect(screen.getAllByRole('listitem').map(li => li.textContent)).toEqual([
            'Done: Read the notes',
            'In progress: Write the summary',
            'Not started: Report back',
        ])
    })
})
