import { useState } from 'react'
import { useLoad } from '../panel/useLoad'
import { ReviewStep } from '../setup/ReviewStep'
import type { SetupApiV2 } from '../setup/types'
import { changesOf, definitionOf } from './advanced-model'
import { SettingRow } from './SettingRow'

type Props = {
    api: SetupApiV2
    /** The settings are written; the owner restarts the engine. */
    onSaved(): void
}

function Editor({ api, onSaved }: Props) {
    const loaded = useLoad(() => api.settings(), 'settings')
    const [draft, setDraft] = useState<Record<string, string>>({})
    const [reviewing, setReviewing] = useState(false)
    if (loaded.state === 'loading') return <p role="status">Loading settings…</p>
    if (loaded.state === 'error')
        return (
            <p className="saya-banner" role="alert" data-level="error">
                {loaded.message}
            </p>
        )
    const values = loaded.data.values
    const outcome = changesOf(values, draft)
    const changes = outcome.ok ? outcome.changes : {}
    const count = Object.keys(changes).length
    if (reviewing)
        return (
            <ReviewStep
                api={api}
                request={{ settings: changes }}
                title="What will change in your settings"
                onBack={() => setReviewing(false)}
                onSaved={onSaved}
            />
        )
    return (
        <>
            <ul className="saya-setting-list">
                {values.flatMap(current => {
                    const def = definitionOf(current.path)
                    return def
                        ? [
                              <SettingRow
                                  key={current.path}
                                  def={def}
                                  current={current}
                                  draft={draft[current.path]}
                                  onChange={text => setDraft(d => ({ ...d, [current.path]: text }))}
                              />,
                          ]
                        : []
                })}
            </ul>
            <div className="saya-field-actions">
                <button
                    type="button"
                    className="saya-btn"
                    data-variant="primary"
                    disabled={!outcome.ok || count === 0}
                    onClick={() => setReviewing(true)}
                >
                    Save changes
                </button>
            </div>
        </>
    )
}

/**
 * The `[ai]` settings behind a disclosure: typed inputs, the layer that set each value, and a
 * review of the change before anything is written. A value a stronger layer owns is read-only.
 */
export function Advanced({ api, onSaved }: Props) {
    const [open, setOpen] = useState(false)
    return (
        <section className="saya-provider-advanced" aria-label="Advanced settings">
            <button
                type="button"
                className="saya-btn"
                data-variant="ghost"
                aria-expanded={open}
                onClick={() => setOpen(o => !o)}
            >
                Advanced
            </button>
            {open && <Editor api={api} onSaved={onSaved} />}
        </section>
    )
}
