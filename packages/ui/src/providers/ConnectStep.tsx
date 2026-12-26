import { SettingsPage, StepFooter } from '../settings/kit'
import { CheckNotice, keyProblem } from './CheckNotice'
import { cloudNeedsKey } from './cloud'
import { ConnectionFields } from './ConnectionFields'
import { KeyPanel } from './KeyPanel'
import { useKeyFocus } from './useKeyFocus'
import type { AddStepProps } from './add-steps'

/** Step two: only what this provider needs. Continue stores the key and tests the connection. */
export function ConnectStep({ candidate: c, header, onBack, onNext }: AddStepProps) {
    const needsKey = !c.cloud || cloudNeedsKey(c.provider, c.route)
    useKeyFocus(c)
    const failed = c.result && ('error' in c.result || !c.result.ok)
    const next = async () => {
        // The service is asked for its list: a model it may not have would prove nothing.
        if (c.own) {
            const answer = await c.check('address')
            if (answer && !('error' in answer) && answer.ok) onNext()
            return
        }
        // Without a model, or an engine that can check, there is nothing to ask the provider yet.
        if (!c.canCheck || c.probeModel === '') {
            if (await c.choose()) onNext()
            return
        }
        const answer = await c.check()
        // A model the provider does not have is picked on the next step.
        if (answer && !('error' in answer) && (answer.ok || answer.code === 'model')) onNext()
    }
    return (
        <SettingsPage
            {...header}
            title={`Connect ${c.provider.name}`}
            description="SAYA tests the connection when you continue."
            takesFocus
            footer={
                <StepFooter
                    onBack={() => {
                        c.abandon()
                        onBack()
                    }}
                >
                    {failed && (
                        <button
                            type="button"
                            className="saya-btn"
                            data-variant="ghost"
                            onClick={onNext}
                        >
                            Continue anyway
                        </button>
                    )}
                    <button
                        type="button"
                        className="saya-btn"
                        data-variant="primary"
                        disabled={!c.reachable}
                        onClick={() => void next()}
                    >
                        {failed ? 'Try again' : 'Continue'}
                    </button>
                </StepFooter>
            }
        >
            {needsKey && (
                <KeyPanel
                    provider={c.provider}
                    keys={c.keys}
                    keyName={c.keyName}
                    state={c.key}
                    busy={c.busy}
                    problem={keyProblem(c) ? <CheckNotice candidate={c} /> : undefined}
                />
            )}
            {c.busy && c.canCheck && <p role="status">Testing the connection…</p>}
            {!(needsKey && keyProblem(c)) && <CheckNotice candidate={c} />}
            <ConnectionFields candidate={c} />
        </SettingsPage>
    )
}
