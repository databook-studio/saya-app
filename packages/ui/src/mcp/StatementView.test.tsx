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
    it('says where a program was found only when it had to be looked for', () => {
        const view = render(<StatementView statement={program('npx')} />)
        expect(screen.getByText('Not found')).toBeInTheDocument()
        view.rerender(<StatementView statement={program('/usr/bin/tool')} />)
        expect(screen.queryByText('Found at')).not.toBeInTheDocument()
        view.rerender(<StatementView statement={program('C:\\tools\\tool.exe')} />)
        expect(screen.queryByText('Found at')).not.toBeInTheDocument()
    })
})
