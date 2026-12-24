import { SettingsPage, StepFooter } from '../settings/kit'
import { CheckNotice } from './CheckNotice'
import { cloudNeedsKey } from './cloud'
import { ConnectionFields } from './ConnectionFields'
import { KeyPanel } from './KeyPanel'
import type { AddStepProps } from './add-steps'

/** Step two: only what this provider needs. Continue stores the key and tests the connection. */
export function ConnectStep({ candidate: c, header, onBack, onNext }: AddStepProps) {
    const needsKey = !c.cloud || cloudNeedsKey(c.provider, c.route)
    const failed = c.result && ('error' in c.result || !c.result.ok)
    const next = async () => {
        // Without a model, or an engine that can check, there is nothing to ask the provider yet.
        if (!c.canCheck || c.model.trim() === '') {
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
                        <button type="button" className="saya-btn" onClick={onNext}>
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
                        Continue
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
                />
            )}
            {c.busy && c.canCheck && <p role="status">Testing the connection…</p>}
            <CheckNotice candidate={c} />
            <ConnectionFields candidate={c} />
        </SettingsPage>
    )
}
