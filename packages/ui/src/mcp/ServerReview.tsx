import { useState } from 'react'
import type { McpTestResult, SetupPlan } from '@saya/acp-client'
import { describe } from '../panel/useLoad'
import { SettingsPage, StepFooter } from '../settings/kit'
import { StatementView } from './StatementView'
import { cancelledText, TestWaiting } from './TestWaiting'
import { useServerTest } from './useServerTest'
import { TestOutcome } from './TestOutcome'
import type { McpConfig } from './types'

type Props = {
    api: McpConfig
    name: string
    plan: SetupPlan
    /** The plan writes over a saved server, though this was an add. */
    replaces?: boolean
    onBack(): void
    onSaved(): void
    /** Plans it again, set to sign in. Absent: it cannot be. */
    onSetSignIn: (() => void) | undefined
    onTested(digest: string, result: McpTestResult): void
}

/** Step two: what would happen, before anything is started or saved. */
export function ServerReview(props: Props) {
    const { api, name, plan, replaces, onBack, onSaved, onSetSignIn, onTested } = props
    const [busy, setBusy] = useState<'test' | 'save'>()
    const [result, setResult] = useState<McpTestResult>()
    const [failure, setFailure] = useState<string>()
    const [cancelled, setCancelled] = useState(false)
    const tester = useServerTest(api)
    const statement = plan.mcp?.find(s => s.name === name)
    const act = async (what: 'test' | 'save') => {
        setBusy(what)
        setFailure(undefined)
        try {
            if (what === 'save') {
                await api.apply(plan.planId)
                return onSaved()
            }
            setCancelled(false)
            const found = await tester.run({ planId: plan.planId, name })
            if (!found) return setCancelled(true)
            setResult(found)
            if (statement) onTested(statement.digest, found)
        } catch (e) {
            setFailure(describe(e))
        } finally {
            setBusy(undefined)
        }
    }
    const button = (what: 'test' | 'save', words: string, during: string) => (
        <button
            type="button"
            className="saya-btn"
            data-variant={what === 'save' ? 'primary' : undefined}
            disabled={busy !== undefined || !statement}
            onClick={() => void act(what)}
        >
            {busy === what ? during : words}
        </button>
    )
    return (
        <SettingsPage
            title={`Check ${name}`}
            description={
                result || cancelled
                    ? 'It was used once for the test. It is not saved yet.'
                    : 'Nothing has been started or saved yet.'
            }
            back={{ to: 'Details', onBack }}
            takesFocus
            footer={
                <StepFooter onBack={onBack}>
                    {button('test', 'Test', 'Testing…')}
                    {button('save', 'Save', 'Saving…')}
                </StepFooter>
            }
        >
            {statement && <StatementView statement={statement} />}
            {replaces && (
                <p className="saya-banner" role="status" data-level="warning">
                    A server is already saved under this name. Saving replaces it.
                </p>
            )}
            {tester.running && statement && (
                <TestWaiting
                    kind={statement.kind}
                    seconds={api.testSeconds}
                    onCancel={tester.cancel}
                />
            )}
            {cancelled && !tester.running && (
                <p className="saya-help" role="status">
                    {cancelledText(api.cancelTest !== undefined)}
                </p>
            )}
            {result && (
                <TestOutcome
                    result={result}
                    signsIn={statement?.kind === 'web' && statement.signIn}
                    onSetSignIn={onSetSignIn}
                />
            )}
            {failure && (
                <p className="saya-banner" role="alert" data-level="error">
                    {failure}
                </p>
            )}
            <p className="saya-help">
                Once saved, it starts in new chats. Chats that are open keep the servers they have.
            </p>
        </SettingsPage>
    )
}
