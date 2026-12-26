import { X } from 'lucide-react'
import { useState, type RefObject } from 'react'
import { FormError } from '../primitives/FormError'
import { SettingsPage, StepFooter } from '../settings/kit'
import { AccessChoice } from './AccessChoice'
import { KeyRows } from './KeyRows'
import { incomplete, type Draft } from './model'
import { PasteSnippet } from './PasteSnippet'
import type { McpConfig } from './types'

type Props = {
    api: McpConfig
    draft: Draft
    onDraft(draft: Draft): void
    valuesRef: RefObject<Map<number, string>>
    busy: boolean
    failure: string | undefined
    onCancel(): void
    onContinue(): void
}

/**
 * The field a refusal is about: the one whose value it quotes, or the name when it speaks of
 * that. The engine names no field, and the rules stay its own.
 */
function fieldOf(message: string, draft: Draft): string | undefined {
    const fields = [
        ['saya-mcp-name', draft.name],
        ['saya-mcp-url', draft.kind === 'web' ? draft.url : ''],
        ['saya-mcp-command', draft.kind === 'program' ? draft.command : ''],
    ] as const
    if (/^That name /.test(message)) return 'saya-mcp-name'
    return fields.find(([, typed]) => typed.trim() && message.includes(typed.trim()))?.[0]
}

/** Step one: how the server is reached. Nothing is started or saved here. */
export function ServerForm(props: Props) {
    const { api, draft, onDraft, valuesRef, busy, failure } = props
    const [problem, setProblem] = useState<string>()
    const [tries, setTries] = useState(0)
    /** Pasted values replace what the fields hold, so they are built again. */
    const [filled, setFilled] = useState(0)
    const set = (patch: Partial<Draft>) => onDraft({ ...draft, ...patch })

    const submit = () => {
        const wrong = incomplete(draft, valuesRef.current)
        setProblem(wrong)
        setTries(n => n + 1)
        if (!wrong) props.onContinue()
    }
    const said = problem ?? failure
    const about = said ? fieldOf(said, draft) : undefined
    /** The refusal, placed after the field it is about, or at the end. */
    const refusal = (field: string | undefined) =>
        said && about === field ? (
            <FormError key={tries} {...(field ? { field } : {})}>
                {said}
            </FormError>
        ) : null
    const choose = async () => {
        const path = await api.pickProgram?.()
        if (path) set({ command: path })
    }
    return (
        <SettingsPage
            title={draft.original ? `Change ${draft.original}` : 'Add a server'}
            description="An MCP server gives SAYA more tools."
            back={{ to: 'MCP servers', onBack: props.onCancel }}
            takesFocus
            footer={
                <StepFooter onBack={props.onCancel}>
                    <button
                        type="button"
                        className="saya-btn"
                        data-variant="primary"
                        disabled={busy}
                        onClick={submit}
                    >
                        Continue
                    </button>
                </StepFooter>
            }
        >
            {!draft.original && (
                <PasteSnippet
                    onFill={read => {
                        valuesRef.current = read.values
                        setFilled(n => n + 1)
                        onDraft(read.draft)
                    }}
                />
            )}
            <div className="saya-setup-field">
                <label htmlFor="saya-mcp-name">Name</label>
                <input
                    id="saya-mcp-name"
                    className="saya-input"
                    value={draft.name}
                    readOnly={draft.original !== undefined}
                    spellCheck={false}
                    autoCapitalize="none"
                    aria-describedby="saya-mcp-name-help"
                    onChange={e => set({ name: e.target.value })}
                />
                <p id="saya-mcp-name-help" className="saya-help">
                    Small letters and digits, with - or _ in place of spaces.
                </p>
            </div>
            {refusal('saya-mcp-name')}
            <fieldset className="saya-setup-field saya-mcp-kind">
                <legend>What it is</legend>
                {(['program', 'web'] as const).map(kind => (
                    <label key={kind}>
                        <input
                            type="radio"
                            name="saya-mcp-kind"
                            checked={draft.kind === kind}
                            onChange={() => set({ kind })}
                        />
                        {kind === 'program' ? 'A program on this computer' : 'A web address'}
                    </label>
                ))}
            </fieldset>
            {draft.kind === 'program' ? (
                <>
                    <div className="saya-setup-field">
                        <label htmlFor="saya-mcp-command">Program</label>
                        <div className="saya-setup-key">
                            <input
                                id="saya-mcp-command"
                                className="saya-input"
                                placeholder="npx"
                                spellCheck={false}
                                autoCapitalize="none"
                                value={draft.command}
                                onChange={e => set({ command: e.target.value })}
                            />
                            {api.pickProgram && (
                                <button
                                    type="button"
                                    className="saya-btn"
                                    onClick={() => void choose()}
                                >
                                    Choose…
                                </button>
                            )}
                        </div>
                    </div>
                    {refusal('saya-mcp-command')}
                    <fieldset className="saya-setup-field">
                        <legend>Arguments</legend>
                        <p className="saya-help">One in each box, without quotes. No keys here.</p>
                        {draft.args.map((arg, i) => (
                            <div key={i} className="saya-setup-key saya-mcp-arg">
                                <input
                                    className="saya-input"
                                    aria-label={`Argument ${i + 1}`}
                                    spellCheck={false}
                                    autoCapitalize="none"
                                    value={arg}
                                    onChange={e =>
                                        set({
                                            args: draft.args.map((a, at) =>
                                                at === i ? e.target.value : a
                                            ),
                                        })
                                    }
                                />
                                <button
                                    type="button"
                                    className="saya-icon-btn"
                                    aria-label={`Remove argument ${i + 1}`}
                                    onClick={() =>
                                        set({ args: draft.args.filter((_, at) => at !== i) })
                                    }
                                >
                                    <X size={16} aria-hidden="true" />
                                </button>
                            </div>
                        ))}
                        <div className="saya-actions">
                            <button
                                type="button"
                                className="saya-btn"
                                onClick={() => set({ args: [...draft.args, ''] })}
                            >
                                Add an argument
                            </button>
                        </div>
                    </fieldset>
                </>
            ) : (
                <div className="saya-setup-field">
                    <label htmlFor="saya-mcp-url">Web address</label>
                    <input
                        id="saya-mcp-url"
                        className="saya-input"
                        placeholder="https://"
                        spellCheck={false}
                        autoCapitalize="none"
                        value={draft.url}
                        onChange={e => set({ url: e.target.value })}
                    />
                    {refusal('saya-mcp-url')}
                </div>
            )}
            {draft.kind === 'web' && (
                <AccessChoice
                    draft={draft}
                    signs={api.signIn !== undefined}
                    values={valuesRef}
                    onChange={set}
                />
            )}
            {(draft.kind === 'program' ||
                draft.access === 'key' ||
                (draft.access === 'signIn' && draft.keys.length > 0)) && (
                <KeyRows
                    key={filled}
                    kind={draft.kind}
                    rows={draft.keys}
                    values={valuesRef}
                    onChange={keys => set({ keys })}
                />
            )}
            {refusal(undefined)}
        </SettingsPage>
    )
}
