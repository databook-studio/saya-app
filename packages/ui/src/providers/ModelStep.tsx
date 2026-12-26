import { useState } from 'react'
import { Group, SettingsPage, StepFooter, SwitchRow } from '../settings/kit'
import type { AddStepProps } from './add-steps'
import { CheckNotice } from './CheckNotice'
import { ModelPicker } from './ModelPicker'
import type { Choice } from './types'

type Props = AddStepProps & {
    /** At first run the model is always the one new chats use. */
    firstRun: boolean
    onFinish(choice: Choice, used: boolean): void
}

/** Step three: the model, and whether new chats use it. */
export function ModelStep({ candidate: c, header, onBack, firstRun, onFinish }: Props) {
    const [use, setUse] = useState(true)
    // Only a stored key leaves something to keep when the settings are not changed.
    const optional = !firstRun && c.canCheck && c.kind === 'key' && c.key.stored && !c.baseUrl
    /** A test with this model that failed: the person may go on all the same. */
    const [refused, setRefused] = useState<string>()
    const failed = refused === c.model && c.result && ('error' in c.result || !c.result.ok)
    const finish = async (anyway = false) => {
        if (c.own && !anyway) {
            const answer = await c.check()
            if (!answer) return
            if ('error' in answer || !answer.ok) return setRefused(c.model)
        }
        const choice = await c.choose()
        if (choice) onFinish(choice, use || !optional)
    }
    return (
        <SettingsPage
            {...header}
            title="Pick a model"
            description={`The models ${c.name} offers.`}
            takesFocus
            footer={
                <StepFooter onBack={onBack}>
                    {failed && (
                        <button
                            type="button"
                            className="saya-btn"
                            data-variant="ghost"
                            disabled={c.busy}
                            onClick={() => void finish(true)}
                        >
                            Continue anyway
                        </button>
                    )}
                    <button
                        type="button"
                        className="saya-btn"
                        data-variant="primary"
                        disabled={!c.ready}
                        onClick={() => void finish()}
                    >
                        {failed ? 'Try again' : use || !optional ? 'Continue' : 'Finish'}
                    </button>
                </StepFooter>
            }
        >
            <ModelPicker
                provider={c.provider}
                model={c.model}
                onModel={c.setModel}
                models={c.models}
            />
            {c.busy && c.own && <p role="status">Testing the model…</p>}
            {failed && <CheckNotice candidate={c} />}
            {optional && (
                <Group>
                    <SwitchRow label="Use for new chats" checked={use} onChange={setUse} />
                </Group>
            )}
        </SettingsPage>
    )
}
