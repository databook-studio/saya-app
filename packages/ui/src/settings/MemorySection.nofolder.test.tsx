import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ChatPages } from './chat-pages'
import { MemorySection } from './MemorySection'

const items = [{ id: 'a', text: 'Use British spelling.', scope: 'everywhere' as const }]

const mount = (noFolder: boolean, add = true) => {
    const memory: NonNullable<ChatPages['memory']> = { forget: vi.fn() }
    if (add) memory.add = vi.fn()
    render(
        <MemorySection
            pages={{
                sessionId: 's1',
                folder: noFolder ? 'this chat' : 'site',
                noFolder,
                memory,
                details: {
                    memory: { enabled: true, mode: 'off', choices: true, items },
                } as never,
            }}
        />
    )
}

describe('Memory for a chat without a folder', () => {
    it('has nothing about a project', () => {
        mount(true)
        expect(screen.getByRole('textbox', { name: 'Remember everywhere' })).toBeInTheDocument()
        expect(screen.queryByText('This project')).toBeNull()
        expect(screen.queryByText('Remember for this project')).toBeNull()
        expect(screen.queryByText(/this folder/)).toBeNull()
    })

    it('says nothing is remembered without speaking of a folder, on an older engine', () => {
        mount(true, false)
        expect(screen.queryByText(/this folder/)).toBeNull()
    })

    it('keeps the project section for a chat in a folder', () => {
        mount(false)
        expect(screen.getByRole('region', { name: 'This project' })).toBeInTheDocument()
    })
})
