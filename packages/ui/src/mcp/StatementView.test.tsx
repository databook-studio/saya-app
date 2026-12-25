import { render, screen } from '@testing-library/react'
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
