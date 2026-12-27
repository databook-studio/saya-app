import { Brain } from 'lucide-react'
import type { MemoryItem, MemoryScope } from '@saya/acp-client'
import { useState } from 'react'
import { FileActions } from '../pages/FileActions'
import { describe } from '../panel/useLoad'
import { ConfirmDialog } from '../primitives'
import type { SetupApiV2 } from '../setup/types'
import type { ChatPages } from './chat-pages'
import { EmptyState, Group, SettingsPage } from './kit'
import { MemoryList } from './MemoryList'
import { SettingSwitch } from './SettingSwitch'

type Props = {
    pages: ChatPages & Required<Pick<ChatPages, 'memory'>>
    /** Present when the engine's setup can be used to change `[memory] choices`. */
    setup?: { api: SetupApiV2; restart(): void } | undefined
}

const SECTIONS: readonly { scope: MemoryScope; title: string; add: string; empty: string }[] = [
    {
        scope: 'everywhere',
        title: 'Everywhere',
        add: 'Remember everywhere',
        empty: 'Nothing is remembered everywhere yet.',
    },
    {
        scope: 'project',
        title: 'This project',
        add: 'Remember for this project',
        empty: 'Nothing is remembered for this folder yet.',
    },
]

/** What SAYA remembers from your choices: listed by scope, added to, and forgotten after asking. */
export function MemorySection({ pages, setup }: Props) {
    const { details, memory, sessionId, files = {}, cwd = '', noFolder = false } = pages
    const [asking, setAsking] = useState<MemoryItem>()
    const [failure, setFailure] = useState<string>()
    const forget = async (item: MemoryItem) => {
        setAsking(undefined)
        setFailure(undefined)
        try {
            await memory.forget(item.id)
        } catch (e) {
            setFailure(describe(e))
        }
    }
    const loaded = sessionId ? details?.memory : undefined
    const items = loaded?.items ?? []
    // An older engine keeps only the folder's lines and cannot add one.
    const scoped = memory.add !== undefined
    // Without a folder there is no project: only what holds everywhere.
    const sections = noFolder ? SECTIONS.slice(0, 1) : SECTIONS
    const file = loaded?.file
    return (
        <SettingsPage
            title="Memory"
            description="Choices SAYA remembers and applies in its chats. Forgetting one removes the line."
        >
            {loaded?.choices === false && (
                <p className="saya-banner" data-level="warning">
                    Chats are not using MEMORY.md: your settings turn it off.
                </p>
            )}
            {failure && (
                <p className="saya-banner" role="alert" data-level="error">
                    {failure}
                </p>
            )}
            {!sessionId && (
                <EmptyState icon={Brain} title="Open a chat to see what is remembered.">
                    Lasting choices you state in a chat are kept here.
                </EmptyState>
            )}
            {sessionId && !loaded && <p className="saya-help">Loading…</p>}
            {loaded && !scoped && (
                <MemoryList
                    label="Remembered preferences"
                    items={items}
                    empty={noFolder ? SECTIONS[0]!.empty : SECTIONS[1]!.empty}
                    onForget={setAsking}
                />
            )}
            {loaded &&
                scoped &&
                sections.map(section => (
                    <Group key={section.scope} title={section.title} card={false}>
                        <MemoryList
                            label={`Remembered: ${section.title.toLowerCase()}`}
                            items={items.filter(i => (i.scope ?? 'project') === section.scope)}
                            empty={section.empty}
                            onForget={setAsking}
                            add={{
                                label: section.add,
                                onAdd: text => memory.add!(text, section.scope === 'everywhere'),
                            }}
                        />
                    </Group>
                ))}
            {setup && (
                <SettingSwitch
                    {...setup}
                    field="memoryChoices"
                    label="Remember my choices in chats"
                    hint="Chats read MEMORY.md and may add a line when you state a lasting choice."
                />
            )}
            {file && (
                <p className="saya-help">
                    <span className="saya-mono">{file}</span>{' '}
                    <FileActions
                        key={items.length}
                        path={file}
                        folder={cwd}
                        host={files}
                        openLabel="Open MEMORY.md"
                        subject="MEMORY.md"
                    />
                </p>
            )}
            {asking && (
                <ConfirmDialog
                    title="Forget this preference?"
                    description={
                        asking.scope === 'everywhere' || noFolder
                            ? 'SAYA stops applying it in every chat.'
                            : 'SAYA stops applying it in this folder.'
                    }
                    detail={asking.text}
                    confirmLabel="Forget"
                    onConfirm={() => void forget(asking)}
                    onCancel={() => setAsking(undefined)}
                />
            )}
        </SettingsPage>
    )
}
