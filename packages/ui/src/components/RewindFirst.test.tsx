import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { RewindResult } from '@saya/acp-client'
import { describe, expect, it, vi } from 'vitest'
import { messageBox, openShell } from '../../test/pages-engine'
import { RewindDialog } from './RewindDialog'

const preview = (over: Partial<RewindResult> = {}): RewindResult => ({
    dryRun: true,
    turnsRemoved: 1,
    files: [],
    skipped: [],
    ...over,
})

const dialog = (result: RewindResult) =>
    render(
        <RewindDialog
            scopes={['conversation', 'files', 'both']}
            onRewind={async () => result}
            onClose={vi.fn()}
            onDone={vi.fn()}
        />
    )

const WARNING = 'Files changed by commands are not put back.'

describe('commands run since the message', () => {
    it('warns for the scopes that touch files, not for the conversation alone', async () => {
        dialog(preview({ commandsRan: true }))
        expect(await screen.findByText(WARNING)).toBeInTheDocument()
        await userEvent.click(screen.getByRole('radio', { name: /^Files/ }))
        expect(screen.getByText(WARNING)).toBeInTheDocument()
        await userEvent.click(screen.getByRole('radio', { name: /^Conversation/ }))
        expect(screen.queryByText(WARNING)).toBeNull()
    })

    it.each([false, undefined])('says nothing when commandsRan is %s', async commandsRan => {
        dialog(preview(commandsRan === undefined ? {} : { commandsRan }))
        expect(await screen.findByText('No files would change.')).toBeInTheDocument()
        expect(screen.queryByText(WARNING)).toBeNull()
    })
})

async function chat(rewind: object, firstId: string) {
    const meta = { rewind: { scopes: ['conversation'], ...rewind } }
    const ctx = await openShell(
        meta,
        engine => {
            engine.on('_saya/rewind', () => preview())
            engine.on('session/prompt', p => {
                const messageId = { _meta: { saya: { messageId: firstId } } }
                engine.update(p.sessionId as string, {
                    sessionUpdate: 'agent_message_chunk',
                    content: { type: 'text', text: 'done' },
                    ...messageId,
                })
                return { stopReason: 'end_turn', ...messageId }
            })
        },
        {},
        { chat: false }
    )
    await userEvent.type(messageBox(), 'tidy the parser{Enter}')
    await screen.findByText('done')
    return ctx
}

const rewindButton = () => screen.queryByRole('button', { name: /rewind/i })

describe('rewinding to before the first message', () => {
    it('asks for msg-0', async () => {
        const { engine } = await chat({ beforeFirst: 'msg-0' }, 'msg-1')
        await userEvent.click(rewindButton()!)
        await waitFor(() => expect(engine.count('_saya/rewind')).toBe(1))
        expect(engine.received.find(f => f.method === '_saya/rewind')?.params).toMatchObject({
            messageId: 'msg-0',
        })
        within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Rewind' })
    })

    it('is not offered by an engine without it', async () => {
        await chat({}, 'msg-1')
        expect(rewindButton()).toBeNull()
    })

    it('is not offered when earlier turns are not on screen', async () => {
        await chat({ beforeFirst: 'msg-0' }, 'msg-21')
        expect(rewindButton()).toBeNull()
    })
})
