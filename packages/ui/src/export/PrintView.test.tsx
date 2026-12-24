import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { emptySession } from '../state/session-view'
import type { SessionView } from '../state/types'
import { PrintDocument } from './PrintView'

const chat: SessionView = {
    ...emptySession('s1'),
    items: [
        {
            kind: 'user',
            id: 'u1',
            origin: 'local',
            text: 'Look at this',
            images: ['shot.png'],
            pictures: ['data:image/png;base64,AAAA'],
        },
        { kind: 'thought', id: 't', text: 'secret thought' },
        { kind: 'tool', id: 'r', toolCallId: 'c1' },
        { kind: 'agent', id: 'a', text: '| a |\n| - |\n| 1 |\n\n```sh\nls\n```' },
        { kind: 'notice', id: 'n', level: 'info', text: 'a notice' },
    ],
    tools: {
        c1: {
            id: 'c1',
            title: 'Read\nnotes.md',
            kind: 'read',
            status: 'completed',
            content: [{ type: 'content', content: { type: 'text', text: 'the whole file' } }],
            locations: [],
        },
    },
}

describe('PrintDocument', () => {
    const show = () => render(<PrintDocument title="Plan" session={chat} />)

    it('has the title, both sides, the sent picture, tables and code', () => {
        show()
        expect(screen.getByRole('heading', { level: 1, name: 'Plan' })).toBeInTheDocument()
        expect(screen.getByRole('heading', { name: 'You' })).toBeInTheDocument()
        expect(screen.getByRole('heading', { name: 'SAYA' })).toBeInTheDocument()
        expect(screen.getByText('Look at this')).toBeInTheDocument()
        expect(screen.getByRole('img', { name: 'shot.png' })).toHaveAttribute(
            'src',
            'data:image/png;base64,AAAA'
        )
        expect(screen.getByRole('table')).toBeInTheDocument()
        expect(screen.getByRole('article')).toHaveTextContent('ls')
    })

    it('puts each step on one line and leaves out its output, thinking and notices', () => {
        show()
        const page = screen.getByRole('article')
        expect(within(page).getByRole('listitem')).toHaveTextContent('Read notes.md (completed)')
        for (const left of ['the whole file', 'secret thought', 'a notice'])
            expect(page).not.toHaveTextContent(left)
    })

    it('names a picture that was not kept, and says when there is nothing', () => {
        const items: SessionView['items'] = [
            { kind: 'user', id: 'u', origin: 'engine', text: 'hi', images: ['old.png'] },
        ]
        const view = render(<PrintDocument title="x" session={{ ...chat, items }} />)
        expect(view.container).toHaveTextContent('Attached: old.png')
        view.rerender(<PrintDocument title="x" session={{ ...chat, items: [] }} />)
        expect(view.container).toHaveTextContent('No messages.')
    })
})
