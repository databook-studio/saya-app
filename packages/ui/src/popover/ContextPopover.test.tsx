import type { SessionDetails } from '@saya/acp-client'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ContextPopover } from './ContextPopover'

type Props = Parameters<typeof ContextPopover>[0]
type Host = Props['host']

function open(host: Host, usage?: { used: number; size: number }, folder = '/work/notes') {
    render(
        <ContextPopover
            open
            onOpenChange={() => undefined}
            folder={folder}
            usage={usage}
            host={host}
        >
            <button type="button">Context</button>
        </ContextPopover>
    )
}

describe('ContextPopover', () => {
    it('shows the folder and the context total the engine reported, and nothing it cannot know', () => {
        open({}, { used: 70_000, size: 200_000 })
        const box = screen.getByRole('dialog', { name: 'Environment and context' })
        expect(box).toHaveTextContent('/work/notes')
        expect(box).toHaveTextContent('35% used')
        expect(box).toHaveTextContent('70k / 200k')
        expect(screen.queryByText('Show in file manager')).toBeNull()
        expect(screen.queryByText('main')).toBeNull()
        expect(screen.getByRole('button', { name: 'Memory' })).toBeDisabled()
    })

    it('says when the engine has not reported usage', () => {
        open({})
        expect(screen.getByText('The engine has not reported usage yet.')).toBeInTheDocument()
    })

    it('reads the branch and instruction files from the host, once opened', async () => {
        const host: Host = {
            gitBranch: vi.fn().mockResolvedValue('feature/x'),
            instructionFiles: vi.fn().mockResolvedValue(['AGENTS.md']),
        }
        open(host)
        expect(await screen.findByText('feature/x')).toBeInTheDocument()
        expect(screen.getByText('AGENTS.md')).toBeInTheDocument()
        expect(host.gitBranch).toHaveBeenCalledWith('/work/notes')
    })

    it('copes with a host that fails or finds nothing', async () => {
        open({
            gitBranch: vi.fn().mockRejectedValue(new Error('not a repo')),
            instructionFiles: vi.fn().mockResolvedValue([]),
        })
        await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument())
        expect(screen.queryByText('AGENTS.md')).toBeNull()
    })

    it('shows the folder in the file manager when the host can', async () => {
        const revealPath = vi.fn()
        open({ revealPath })
        await userEvent.click(screen.getByRole('button', { name: 'Show in file manager' }))
        expect(revealPath).toHaveBeenCalledWith('/work/notes')
    })

    it('shows nothing until opened', () => {
        render(
            <ContextPopover
                open={false}
                onOpenChange={() => undefined}
                folder="/w"
                usage={undefined}
                host={{}}
            >
                <button type="button">Context</button>
            </ContextPopover>
        )
        expect(screen.queryByRole('dialog')).toBeNull()
    })
})

const DETAILS: SessionDetails = {
    instructionFiles: [
        { path: 'AGENTS.md', bytes: 2048 },
        { path: '/home/me/.saya/AGENTS.md', bytes: 12 },
    ],
    skills: [
        { name: 'tidy', description: 'Tidies a parser' },
        { name: 'review', description: '' },
    ],
    context: {
        windowTokens: 128000,
        usedTokens: 10,
        parts: [
            { kind: 'instructions', tokens: 3, estimated: true },
            { kind: 'messages', tokens: 1200, estimated: true },
        ],
    },
    memory: { enabled: true, mode: 'assisted', items: [] },
    mcpServers: [],
}

function openWith(details: SessionDetails | undefined, extra: Partial<Props> = {}) {
    render(
        <ContextPopover
            open
            onOpenChange={() => undefined}
            folder="/work/notes"
            usage={{ used: 10, size: 128000 }}
            host={{}}
            details={details}
            {...extra}
        >
            <button type="button">Context</button>
        </ContextPopover>
    )
    return screen.getByRole('dialog', { name: 'Environment and context' })
}

describe('ContextPopover: what the engine loaded', () => {
    it('lists the context parts, each labelled as an estimate', () => {
        const box = openWith(DETAILS)
        const parts = within(box).getByRole('list', { name: 'Context breakdown' })
        const rows = within(parts).getAllByRole('listitem')
        expect(rows.map(r => r.textContent)).toEqual([
            'instructions~3 tokens (estimate)',
            'messages~1.2k tokens (estimate)',
        ])
    })

    it('lists instruction files; a folder file opens in the Files pane, an outside one cannot', async () => {
        const onOpenFile = vi.fn()
        const box = openWith(DETAILS, { onOpenFile })
        await userEvent.click(within(box).getByRole('button', { name: /AGENTS\.md/ }))
        expect(onOpenFile).toHaveBeenCalledWith('AGENTS.md')
        expect(within(box).getByText('/home/me/.saya/AGENTS.md')).toBeInTheDocument()
        expect(within(box).queryByRole('button', { name: /home\/me/ })).toBeNull()
    })

    it('lists the skills and says whether memory is on', () => {
        const box = openWith(DETAILS)
        expect(within(box).getByText('tidy')).toBeInTheDocument()
        expect(within(box).getByText('Tidies a parser')).toBeInTheDocument()
        expect(within(box).getByText('review')).toBeInTheDocument()
        expect(within(box).getByText('Memory: on (assisted)')).toBeInTheDocument()
    })

    it('says memory is off, and shows the engine files instead of the host list', async () => {
        const host = { instructionFiles: vi.fn().mockResolvedValue(['OTHER.md']) }
        const box = openWith(
            { ...DETAILS, memory: { enabled: false, mode: 'off', items: [] } },
            { host }
        )
        expect(within(box).getByText('Memory: off')).toBeInTheDocument()
        await waitFor(() => expect(host.instructionFiles).toHaveBeenCalled())
        expect(within(box).queryByText('OTHER.md')).toBeNull()
    })

    it('bounds the lists it draws', () => {
        const many: SessionDetails = {
            ...DETAILS,
            instructionFiles: Array.from({ length: 30 }, (_, i) => ({
                path: `f${i}.md`,
                bytes: 1,
            })),
            skills: Array.from({ length: 80 }, (_, i) => ({ name: `s${i}`, description: '' })),
        }
        const box = openWith(many)
        expect(within(box).getByText('and 10 more files')).toBeInTheDocument()
        expect(within(box).getByText('and 50 more skills')).toBeInTheDocument()
        expect(within(box).queryByText('s79')).toBeNull()
    })

    it('shows no breakdown when the engine does not know the window, and no sections when it offers none', () => {
        const box = openWith({ ...DETAILS, context: null, skills: [], instructionFiles: [] })
        expect(within(box).queryByRole('list', { name: 'Context breakdown' })).toBeNull()
        expect(within(box).queryByText('Skills')).toBeNull()
    })
})
