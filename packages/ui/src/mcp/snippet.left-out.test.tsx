import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { PasteSnippet } from './PasteSnippet'
import { parseSnippet } from './snippet'

const URL = 'https://mcp.example.com/mcp'
const left = (more: object, name = 'team') => {
    const read = parseSnippet(JSON.stringify({ mcpServers: { [name]: { url: URL, ...more } } }))
    return 'error' in read ? read.error : read.left
}

describe('a client ID in a pasted description', () => {
    it.each([
        [{ oauth: { clientId: 'abc-1' } }],
        [{ oauth: { client_id: 'abc-1' } }],
        [{ auth: { type: 'oauth', CLIENT_ID: 'abc-1' } }],
        [{ auth: 'oauth', oauth_client_id: 'abc-1' }],
    ])('is said to be left out, with what to do: %j', more => {
        const said = left(more)
        expect(said).toMatch(/^Its client ID was left out/)
        expect(said).toContain('add oauth_client_id under [mcp_servers.team] in your settings file')
        expect(said).not.toContain('abc-1')
    })

    it('goes with its secret, and never shows either', () => {
        const said = left({ oauth: { clientId: 'abc-1', clientSecret: 's3cret' } })
        expect(said).toMatch(/client ID and client secret were left out/)
        expect(said).toContain('oauth_client_id and oauth_client_secret')
        expect(said).not.toMatch(/abc-1|s3cret/)
    })

    it('is not spoken of where there is none', () => {
        for (const more of [{}, { oauth: true }, { oauth: { clientId: '' } }, { auth: 'oauth' }])
            expect(left(more)).toBeUndefined()
    })

    it('is said where the form is filled', async () => {
        const onFill = vi.fn()
        render(<PasteSnippet onFill={onFill} />)
        const user = userEvent.setup()
        await user.click(screen.getByRole('button', { name: 'Paste a description instead' }))
        await user.click(screen.getByRole('textbox'))
        await user.paste(JSON.stringify({ team: { url: URL, oauth: { clientId: 'abc-1' } } }))
        await user.click(screen.getByRole('button', { name: 'Fill the form' }))
        expect(screen.getByRole('status')).toHaveTextContent(
            /The form is filled. Check it below. Its client ID was left out/
        )
        expect(onFill).toHaveBeenCalledTimes(1)
    })
})
