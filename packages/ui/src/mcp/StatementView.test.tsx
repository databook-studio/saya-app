import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { McpStatement } from '@saya/acp-client'
import { StatementView } from './StatementView'

const program = (command: string): McpStatement => ({
    name: 'a',
    kind: 'program',
    command,
    args: [],
    folder: '/h',
    alsoPassed: [],
    env: [],
    warnings: [],
    digest: 'd',
})

describe('StatementView', () => {
    it('shows where the engine found the program, or that it is used as written', () => {
        const view = render(<StatementView statement={program('/usr/bin/tool')} />)
        expect(screen.getByText('Used as written')).toBeInTheDocument()
        view.rerender(
            <StatementView statement={{ ...program('npx'), foundAt: '/usr/bin/npx' } as never} />
        )
        expect(screen.getByText('/usr/bin/npx')).toBeInTheDocument()
    })

    it('shows the folder put first on PATH, and says when the program is not there', () => {
        const found = { ...program('/opt/bin/npx'), foundAt: '/opt/bin/npx', pathAdds: '/opt/bin' }
        const view = render(<StatementView statement={found} />)
        expect(screen.getByText('Put first on PATH')).toBeInTheDocument()
        expect(screen.getByText('/opt/bin')).toBeInTheDocument()
        view.rerender(<StatementView statement={{ ...program('nope'), found: false } as never} />)
        expect(screen.getByText('Not found on this computer')).toBeInTheDocument()
        expect(screen.queryByText('Put first on PATH')).toBeNull()
    })
})

describe('what else a program is given', () => {
    const given = (alsoPassed: string[], usualSettings: string[]) =>
        render(
            <StatementView statement={{ ...program('x'), alsoPassed, usualSettings } as never} />
        )

    it('sums up the usual system settings, with their names behind a button', async () => {
        given(['PATH', 'SystemRoot', 'TEMP'], ['PATH', 'SystemRoot', 'TEMP'])
        expect(screen.getByText('The usual system settings')).toBeInTheDocument()
        expect(screen.queryByText('SystemRoot')).toBeNull()
        await userEvent.click(screen.getByRole('button', { name: 'Show their names' }))
        expect(screen.getByText('SystemRoot')).toBeInTheDocument()
    })

    it('names at once whatever is not one of them', () => {
        given(['PATH', 'GITHUB_TOKEN'], ['PATH'])
        expect(screen.getByText('GITHUB_TOKEN')).toBeInTheDocument()
        expect(screen.getByText('The usual system settings')).toBeInTheDocument()
        expect(screen.queryByText('PATH')).toBeNull()
    })

    it('says nothing of a search path the entry sets itself', () => {
        given(['HOME'], ['HOME'])
        expect(screen.queryByText('Put first on PATH')).toBeNull()
        expect(screen.queryByText('PATH')).toBeNull()
    })

    it('calls nothing usual that the engine did not', () => {
        given(['PATH', 'HOME'], [])
        expect(screen.getByText('PATH')).toBeInTheDocument()
        expect(screen.getByText('HOME')).toBeInTheDocument()
        expect(screen.queryByText('The usual system settings')).toBeNull()
    })
})
