import { useState } from 'react'
import type { ModelProfile } from '@saya/acp-client'
import { addFallback, MAIN_MODEL, MAX_FALLBACK, moveFallback } from './review-model'

type Props = {
    list: readonly string[]
    /** The profiles that can be added: the usable ones. */
    profiles: readonly ModelProfile[]
    /** A project file set the list: it is shown, not changed. */
    locked: boolean
    onChange(next: string[]): void
}

const nameOf = (entry: string) => (entry === MAIN_MODEL ? 'Main model' : entry)

/** An ordered list of models to try, in turn, when one is unavailable. Up to four. */
export function FallbackList({ list, profiles, locked, onChange }: Props) {
    const [pick, setPick] = useState('')
    const choices = [
        ...profiles.map(p => p.name).filter(n => !list.includes(n)),
        ...(list.includes(MAIN_MODEL) ? [] : [MAIN_MODEL]),
    ]
    const full = list.length >= MAX_FALLBACK
    return (
        <div>
            <ol className="saya-fallback-list" aria-label="Fallback models">
                {list.map((entry, index) => (
                    <li key={entry} className="saya-fallback-row">
                        <span>{nameOf(entry)}</span>
                        {!locked && (
                            <span className="saya-fallback-actions">
                                <button
                                    type="button"
                                    className="saya-btn"
                                    data-variant="ghost"
                                    aria-label={`Move ${nameOf(entry)} up`}
                                    disabled={index === 0}
                                    onClick={() => onChange(moveFallback(list, index, -1))}
                                >
                                    Up
                                </button>
                                <button
                                    type="button"
                                    className="saya-btn"
                                    data-variant="ghost"
                                    aria-label={`Move ${nameOf(entry)} down`}
                                    disabled={index === list.length - 1}
                                    onClick={() => onChange(moveFallback(list, index, 1))}
                                >
                                    Down
                                </button>
                                <button
                                    type="button"
                                    className="saya-btn"
                                    data-variant="ghost"
                                    aria-label={`Remove ${nameOf(entry)}`}
                                    onClick={() => onChange(list.filter(e => e !== entry))}
                                >
                                    Remove
                                </button>
                            </span>
                        )}
                    </li>
                ))}
            </ol>
            {list.length === 0 && <p className="saya-empty">No fallback models.</p>}
            {!locked && (
                <div className="saya-field-actions">
                    <select
                        className="saya-input"
                        aria-label="Add a fallback model"
                        value={pick}
                        disabled={full}
                        onChange={event => setPick(event.target.value)}
                    >
                        <option value="">Choose a model</option>
                        {choices.map(name => (
                            <option key={name} value={name}>
                                {nameOf(name)}
                            </option>
                        ))}
                    </select>
                    <button
                        type="button"
                        className="saya-btn"
                        disabled={full || pick === ''}
                        onClick={() => {
                            onChange(addFallback(list, pick))
                            setPick('')
                        }}
                    >
                        Add fallback
                    </button>
                    {full && (
                        <span className="saya-field-hint">{`Up to ${MAX_FALLBACK} models.`}</span>
                    )}
                </div>
            )}
        </div>
    )
}
