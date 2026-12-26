import { CircleCheck } from 'lucide-react'
import type { Choice } from '../providers/types'
import { SettingsPage } from './kit'

type Props = {
    choice: Choice
    /** New chats use it; otherwise only its key was kept. */
    used: boolean
    onBack(): void
    onStartChat(): void
    onAdd(): void
}

/** The last word of adding a provider. */
export function ProviderAdded({ choice, used, onBack, onStartChat, onAdd }: Props) {
    const name = choice.label ?? choice.provider.name
    const title = `${name} is ready`
    return (
        <SettingsPage
            title={title}
            hero={<CircleCheck size={32} aria-hidden="true" />}
            description={
                used
                    ? `New chats use ${choice.model}.`
                    : 'Its key is kept. New chats keep using the model they used before.'
            }
            back={{ to: 'Providers', onBack }}
            footer={
                <div className="saya-actions">
                    <button type="button" className="saya-btn" onClick={onAdd}>
                        Add another provider
                    </button>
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
            {null}
        </SettingsPage>
    )
}
