import type { SetupStatus } from '@saya/acp-client'
import { Group, Row } from '../settings/kit'
import { providerName } from '../utils/provider-name'

type Props = {
    status: SetupStatus
    /** What the person called the service in use. */
    name?: string | undefined
    /** The model chosen on the Chats page, which wins over this one in the app. */
    chatModel?: string | undefined
    onChange(): void
}

/** The model new chats use. */
export function DefaultModel({ status, name, chatModel, onChange }: Props) {
    const words = status.model
        ? [name ?? (status.provider && providerName(status.provider)), status.model]
              .filter(Boolean)
              .join(' · ')
        : 'Not set'
    return (
        <Group title="Default model">
            <Row
                label={words}
                help={
                    chatModel
                        ? `New chats start with ${chatModel}, chosen on the Chats page.`
                        : 'New chats use this model.'
                }
            >
                {status.provider && (
                    <button
                        type="button"
                        className="saya-btn"
                        data-return="default"
                        aria-label="Change the default model"
                        onClick={onChange}
                    >
                        Change
                    </button>
                )}
            </Row>
        </Group>
    )
}
