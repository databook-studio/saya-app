import type { SetupPlanRequest } from '@saya/acp-client'
import { useState } from 'react'
import { ModelPicker } from '../providers/ModelPicker'
import { useModels } from '../providers/useModels'
import { SettingsPage } from '../settings/kit'
import { isV2, type SetupApiPhased } from '../setup/types'
import type { defaultModelTarget } from './default-model'

type Props = {
    api: SetupApiPhased
    target: NonNullable<ReturnType<typeof defaultModelTarget>>
    model: string
    onBack(): void
    onReview(request: SetupPlanRequest): void
}

/** Another model of the provider in use. */
export function DefaultModelPage({ api, target, model: start, onBack, onReview }: Props) {
    const { provider, keyName } = target
    const [model, setModel] = useState(start)
    const v2 = isV2(api) ? api : undefined
    const models = useModels(v2, provider.id, undefined, keyName)
    return (
        <SettingsPage
            title="Default model"
            description={`The models ${provider.name} offers.`}
            back={{ to: 'Models', onBack }}
            footer={
                <div className="saya-actions">
                    <button
                        type="button"
                        className="saya-btn"
                        data-variant="primary"
                        disabled={model.trim() === '' || model.trim() === start}
                        onClick={() =>
                            onReview({
                                provider: provider.id,
                                model: model.trim(),
                                ...(keyName ? { keyName } : {}),
                            })
                        }
                    >
                        Review the change
                    </button>
                </div>
            }
        >
            <ModelPicker
                provider={provider}
                model={model}
                onModel={setModel}
                models={v2 ? models : undefined}
            />
        </SettingsPage>
    )
}
