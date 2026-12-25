import { CloudFields } from './CloudFields'
import { AddressField } from './AddressField'
import type { Candidate } from './useCandidate'

/** A name for an own address, then the address or the cloud route's questions. */
export function ConnectionFields({ candidate: c }: { candidate: Candidate }) {
    return (
        <>
            {c.kind === 'compatible' && (
                <div className="saya-setup-field">
                    <label htmlFor="saya-setup-label">Name</label>
                    <input
                        id="saya-setup-label"
                        className="saya-input"
                        value={c.label}
                        onChange={event => c.setLabel(event.target.value)}
                    />
                    <p className="saya-help">Only shown here, to tell your own services apart.</p>
                </div>
            )}
            {c.cloud ? (
                <CloudFields provider={c.provider} values={c.route} onChange={c.setRoute} />
            ) : (
                <AddressField
                    provider={c.provider}
                    value={c.address}
                    onChange={c.setAddress}
                    onTyping={c.setTyping}
                    required={c.urlRequired}
                />
            )}
        </>
    )
}
