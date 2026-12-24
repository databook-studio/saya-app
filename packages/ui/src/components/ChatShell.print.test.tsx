import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { box, engine, mount } from '../../test/no-folder-shell'
import { png } from '../composer/image-samples'
import { setChatsRoot } from '../utils/format'

afterEach(() => setChatsRoot(undefined))

const rowMenu = async () =>
    userEvent.click(await screen.findByRole('button', { name: /^Actions for / }))

const page = () => document.querySelector<HTMLElement>('body > .saya-print')

describe('ChatShell: saving a chat as PDF', () => {
    it('lays the chat out beside the app, then asks the host to print', async () => {
        const seen: string[] = []
        const printPage = vi.fn(async () => void seen.push(page()?.textContent ?? ''))
        await mount(engine('ask', true), { printPage })
        await box()
        const shot = new File([png(20, 10) as BlobPart], 'shot.png', { type: 'image/png' })
        await userEvent.upload(screen.getByLabelText('Choose files'), shot)
        await screen.findByRole('button', { name: /Remove shot\.png/ })
        await userEvent.type(await box(), 'look here{Enter}')
        await rowMenu()
        const item = await screen.findByRole('menuitem', { name: /Save as PDF…/ })
        expect(item).toHaveTextContent('Messages, code, tables, pictures sent this session')
        await userEvent.click(item)
        await waitFor(() => expect(printPage).toHaveBeenCalledTimes(1))
        expect(seen[0]).toContain('look here')
        expect(page()?.querySelector('img')?.getAttribute('src')).toMatch(
            /^data:image\/png;base64,/
        )
        expect(page()?.querySelector('button')).toBeNull()
        await userEvent.click(screen.getByRole('button', { name: 'New chat' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'Without a folder' }))
        await waitFor(() => expect(page()).toBeNull())
    })

    it('has no such item when the host cannot print', async () => {
        await mount(engine())
        await userEvent.type(await box(), 'hi{Enter}')
        await rowMenu()
        expect(await screen.findByRole('menuitem', { name: 'Rename' })).toBeInTheDocument()
        expect(screen.queryByRole('menuitem', { name: /PDF/ })).toBeNull()
    })
})
