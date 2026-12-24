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
})
