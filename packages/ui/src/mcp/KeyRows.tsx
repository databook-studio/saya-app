import { X } from 'lucide-react'
import type { RefObject } from 'react'
import { keyStoreName } from '../providers/key-store'
import { Select } from '../settings/kit'
import { row, type Draft, type KeyRow } from './model'

type Props = {
    kind: Draft['kind']
    rows: KeyRow[]
    /** Typed and pasted values, by row: they are in no state and in no plan. */
    values: RefObject<Map<number, string>>
    onChange(rows: KeyRow[]): void
}

/** The variables or headers a server is given, each naming where its value comes from. */
export function KeyRows({ kind, rows, values, onChange }: Props) {
    const noun = kind === 'program' ? 'variable' : 'header'
    const set = (at: number, patch: Partial<KeyRow>) =>
        onChange(rows.map((r, i) => (i === at ? { ...r, ...patch } : r)))
    return (
        <fieldset className="saya-setup-field">
            <legend>{kind === 'program' ? 'Variables' : 'Headers'}</legend>
            <p className="saya-help">
                {`Values are kept in ${keyStoreName()}. They are never written into your settings file.`}
            </p>
            {rows.map((k, i) => {
                const label = k.name.trim() || `${noun} ${i + 1}`
                return (
                    <div key={k.id} className="saya-mcp-key">
                        <input
                            className="saya-input"
                            aria-label={`Name of ${noun} ${i + 1}`}
                            placeholder={kind === 'program' ? 'API_TOKEN' : 'Authorization'}
                            spellCheck={false}
                            value={k.name}
                            onChange={e => set(i, { name: e.target.value })}
                        />
                        <Select
                            aria-label={`Where ${label} comes from`}
                            value={k.source}
                            onChange={e => {
                                values.current.delete(k.id)
                                const source = e.target.value as KeyRow['source']
                                set(i, { source, ref: '' })
                            }}
                        >
                            {k.source === 'keep' && <option value="keep">The saved one</option>}
                            <option value="new">A value I give now</option>
                            <option value="env">An environment variable</option>
                        </Select>
                        {k.source === 'new' && (
                            <input
                                className="saya-input"
                                type="password"
                                aria-label={`Value of ${label}`}
                                autoComplete="off"
                                defaultValue={values.current.get(k.id)}
                                onChange={e => values.current.set(k.id, e.target.value)}
                            />
                        )}
                        {k.source === 'env' && (
                            <input
                                className="saya-input"
                                aria-label={`Environment variable for ${label}`}
                                placeholder="MY_TOKEN"
                                spellCheck={false}
                                value={k.ref}
                                onChange={e => set(i, { ref: e.target.value })}
                            />
                        )}
                        {k.source === 'keep' && <code className="saya-help">{k.ref}</code>}
                        <button
                            type="button"
                            className="saya-icon-btn"
                            aria-label={`Remove ${label}`}
                            onClick={() => {
                                values.current.delete(k.id)
                                onChange(rows.filter((_, at) => at !== i))
                            }}
                        >
                            <X size={16} aria-hidden="true" />
                        </button>
                    </div>
                )
            })}
            <div className="saya-actions">
                <button
                    type="button"
                    className="saya-btn"
                    onClick={() => onChange([...rows, row('', 'new')])}
                >
                    {`Add a ${noun}`}
                </button>
            </div>
        </fieldset>
    )
}
