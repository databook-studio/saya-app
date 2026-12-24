import { CircleCheck } from 'lucide-react'
import type { Choice } from '../providers/types'
import { SettingsPage } from './kit'

type Props = {
    choice: Choice
    /** New chats use it; otherwise only its key was kept. */
    used: boolean
    onBack(): void
    onStartChat(): void
}

/** The last word of adding a provider. */
export function ProviderAdded({ choice, used, onBack, onStartChat }: Props) {
    const name = choice.label ?? choice.provider.name
    return (
        <SettingsPage
            title={`${name} is ready`}
            back={{ to: 'Providers', onBack }}
            footer={
                <div className="saya-actions">
                    <button
                        type="button"
                        className="saya-btn"
                        data-variant="primary"
                        onClick={onStartChat}
                    >
                        Start a chat
                    </button>
                </div>
            }
        >
            <div className="saya-done" role="status">
                <CircleCheck size={28} aria-hidden="true" />
                <p className="saya-help">
                    {used
                        ? `New chats use ${choice.model}.`
                        : 'Its key is kept. New chats keep using the model they used before.'}
                </p>
            </div>
        </SettingsPage>
    )
}
