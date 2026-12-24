import type { PermissionRequest } from '@saya/acp-client'
import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SetupFlow } from '../setup/SetupFlow'
import { ApprovalCard } from '../transcript/ApprovalCard'
import { DEFAULT_SETTINGS } from './settings-store'
import { GeneralSection } from './GeneralSection'

const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'

afterEach(() => void vi.restoreAllMocks())
const on = (agent: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(agent)

const general = () =>
    render(
        <GeneralSection
            settings={DEFAULT_SETTINGS}
            onChange={vi.fn()}
            canNotify={false}
            canKeepAwake={false}
            canTray={false}
            canCheckPrs={false}
        />
    )

const firstRun = () =>
    render(
        <SetupFlow
            api={{ probe: () => new Promise(() => {}) } as never}
            keys={{} as never}
            startAt="test"
            onSaved={vi.fn()}
            onDone={vi.fn()}
        />
    )

describe.each([
    ['Settings', general],
    ['the first run', firstRun],
])('%s', (_name, show) => {
    it('says that approved commands run with your rights', () => {
        show()
        expect(
            screen.getByText(/Commands you approve run on this computer with your rights\./)
        ).toBeInTheDocument()
        expect(screen.queryByText(/no sandbox/)).toBeNull()
    })

    it('says on Windows that there is no sandbox', () => {
        on(WINDOWS)
        show()
        expect(screen.getByText(/On Windows there is no sandbox\./)).toBeInTheDocument()
    })
})

describe('an approval for a command', () => {
    const card = (rawInput: object, kind: PermissionRequest['toolCall']['kind'] = 'execute') =>
        render(
            <ApprovalCard
                approval={{
                    id: 1,
                    request: {
                        sessionId: 's1',
                        toolCall: { toolCallId: 't', title: 'ls', kind, rawInput },
                        options: [],
                    },
                }}
                waiting={0}
                folder="/w"
                onChoose={vi.fn()}
                onDeny={vi.fn()}
            />
        )

    it('says it runs on your computer when it is not sandboxed', () => {
        card({ command: 'ls' })
        expect(screen.getByText('Runs on your computer')).toBeInTheDocument()
    })

    it.each([
        ['a sandboxed command', { command: 'ls', sandbox: true }, 'execute' as const],
        ['a read', { path: 'a' }, 'read' as const],
    ])('does not say so for %s', (_name, rawInput, kind) => {
        card(rawInput, kind)
        expect(screen.queryByText('Runs on your computer')).toBeNull()
    })
})
