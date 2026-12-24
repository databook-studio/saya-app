import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { openSettings, openShell } from '../../test/pages-engine'
import type { FakeEngine } from '../../test/fake-engine'

const FILE = {
    file: '/cfg/instructions.md',
    text: 'Prefer tabs.\n',
    digest: 'd1',
    maxBytes: 100,
    enabled: true,
}
const advertised = { instructions: { maxBytes: 100 } }

async function page(wire: (e: FakeEngine) => void = () => undefined) {
    const ctx = await openShell(
        advertised,
        e => {
            e.on('_saya/instructions/get', () => FILE)
            e.on('_saya/instructions/set', p => ({ ...FILE, text: p.text, digest: 'd2' }))
            wire(e)
        },
        {},
        { chat: false }
    )
    await openPage()
    return { ...ctx, box: await screen.findByRole('textbox', { name: 'Your instructions' }) }
}

async function openPage() {
    openSettings()
    await userEvent.click(await screen.findByRole('tab', { name: 'Instructions' }))
}

const save = () => screen.getByRole('button', { name: 'Save' })

describe('Settings > Instructions', () => {
    it('is absent when the engine does not offer it', async () => {
        await openShell({}, undefined, {}, { chat: false })
        openSettings()
        await screen.findByRole('tab', { name: 'General' })
        expect(screen.queryByRole('tab', { name: 'Instructions' })).toBeNull()
    })

    it('shows the file and the size left, and saves against the digest it read', async () => {
        const { engine, box } = await page()
        expect(box).toHaveValue('Prefer tabs.\n')
        const panel = screen.getByRole('tabpanel')
        expect(panel).toHaveTextContent('/cfg/instructions.md')
        expect(panel).toHaveTextContent('87 bytes left of 100')
        expect(save()).toBeDisabled()
        await userEvent.type(box, 'More.')
        expect(panel).toHaveTextContent('82 bytes left of 100')
        await userEvent.click(save())
        await waitFor(() => expect(panel).toHaveTextContent('Saved.'))
        const set = engine.received.find(f => f.method === '_saya/instructions/set')
        expect(set?.params).toEqual({ text: 'Prefer tabs.\nMore.', expectedDigest: 'd1' })
    })

    it('does not save text over the limit', async () => {
        const { box } = await page()
        await userEvent.click(box)
        await userEvent.paste('x'.repeat(100))
        expect(screen.getByRole('tabpanel')).toHaveTextContent('13 bytes over the limit of 100')
        expect(save()).toBeDisabled()
    })

    it('says when the file changed elsewhere, and keeps what was typed', async () => {
        let changed = false
        const { engine, box } = await page(e => {
            e.on('_saya/instructions/get', () =>
                changed ? { ...FILE, text: 'Theirs.\n', digest: 'd9' } : FILE
            )
            e.on('_saya/instructions/set', p => {
                if (p.expectedDigest !== 'd9') {
                    changed = true
                    throw { code: -32602, message: 'stale digest' }
                }
                return { ...FILE, text: p.text, digest: 'd10' }
            })
        })
        await userEvent.type(box, 'Mine.')
        await userEvent.click(save())
        const alert = await screen.findByRole('alert')
        expect(alert).toHaveTextContent('changed elsewhere')
        expect(box).toHaveValue('Prefer tabs.\nMine.')
        await userEvent.click(within(alert).getByRole('button', { name: 'Save mine over it' }))
        await waitFor(() => expect(screen.getByRole('tabpanel')).toHaveTextContent('Saved.'))
        expect(engine.count('_saya/instructions/set')).toBe(2)
        expect(screen.queryByRole('alert')).toBeNull()
    })

    it('can take the other version instead', async () => {
        let reads = 0
        const { box } = await page(e => {
            e.on('_saya/instructions/get', () =>
                reads++ ? { ...FILE, text: 'Theirs.\n', digest: 'd9' } : FILE
            )
            e.on('_saya/instructions/set', () => {
                throw { code: -32602, message: 'stale digest' }
            })
        })
        await userEvent.type(box, 'Mine.')
        await userEvent.click(save())
        await userEvent.click(await screen.findByRole('button', { name: 'Load that version' }))
        expect(box).toHaveValue('Theirs.\n')
    })

    it('shows the engine words for any other refusal', async () => {
        const { box } = await page(e =>
            e.on('_saya/instructions/set', () => {
                throw { code: -32602, message: 'the text looks like it holds a secret' }
            })
        )
        await userEvent.type(box, 'key')
        await userEvent.click(save())
        expect(await screen.findByRole('alert')).toHaveTextContent('holds a secret')
    })

    it('keeps unsaved text while the dialog is closed', async () => {
        const { box } = await page()
        await userEvent.type(box, 'Draft.')
        await userEvent.keyboard('{Escape}')
        await openPage()
        expect(await screen.findByRole('textbox', { name: 'Your instructions' })).toHaveValue(
            'Prefer tabs.\nDraft.'
        )
    })

    it('says when the settings keep the file out of requests', async () => {
        await page(e => e.on('_saya/instructions/get', () => ({ ...FILE, enabled: false })))
        expect(screen.getByRole('tabpanel')).toHaveTextContent('not sent with requests')
    })
})
