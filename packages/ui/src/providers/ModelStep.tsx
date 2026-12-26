import { useState } from 'react'
import { Group, SettingsPage, StepFooter, SwitchRow } from '../settings/kit'
import type { AddStepProps } from './add-steps'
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
    const finish = async () => {
        const choice = await c.choose()
        if (choice) onFinish(choice, use || !optional)
    }
    return (
        <SettingsPage
            {...header}
            title="Pick a model"
            description={`The models ${c.provider.name} offers.`}
            takesFocus
            footer={
                <StepFooter onBack={onBack}>
                    <button
                        type="button"
                        className="saya-btn"
                        data-variant="primary"
                        disabled={!c.ready}
                        onClick={() => void finish()}
                    >
                        {use || !optional ? 'Continue' : 'Finish'}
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
            {optional && (
                <Group>
                    <SwitchRow label="Use for new chats" checked={use} onChange={setUse} />
                </Group>
            )}
        </SettingsPage>
    )
}
