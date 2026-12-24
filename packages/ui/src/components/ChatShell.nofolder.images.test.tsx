import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { box, engine, FOLDER, folders, mount, sent } from '../../test/no-folder-shell'
import { png } from '../composer/image-samples'
import { setChatsRoot } from '../utils/format'

const shot = () => new File([png(20, 10) as BlobPart], 'shot.png', { type: 'image/png' })

const attach = async () => {
    await userEvent.upload(screen.getByLabelText('Choose files'), shot())
    await screen.findByRole('button', { name: /Remove shot\.png/ })
}

afterEach(() => setChatsRoot(undefined))

describe('images in a chat without a folder', () => {
    it('go with the first message, into the folder made for it', async () => {
        const setup = engine('ask', true)
        const { chats } = await mount(setup)
        await box()
        await attach()
        expect(chats.create).not.toHaveBeenCalled()
        await userEvent.type(await box(), 'look{Enter}')
        await waitFor(() => expect(sent(setup, 'session/prompt')).toHaveLength(1))
        expect(sent(setup, 'session/new')[0]?.cwd).toBe(FOLDER)
        expect(sent(setup, 'session/prompt')[0]?.prompt).toEqual(
            expect.arrayContaining([expect.objectContaining({ type: 'image' })])
        )
    })

    it('stay in the box when the folder cannot be made', async () => {
        await mount(engine('ask', true), {
            chatFolders: folders({
                create: () => Promise.reject({ kind: 'workspace', message: 'the disk is full' }),
            }),
        })
        const field = await box()
        await attach()
        await userEvent.type(field, 'look{Enter}')
        expect(await screen.findByText(/the disk is full/)).toBeInTheDocument()
        expect(field).toHaveValue('look')
        expect(screen.getByRole('button', { name: /Remove shot\.png/ })).toBeInTheDocument()
    })
})
