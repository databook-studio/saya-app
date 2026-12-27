import { ConfirmDialog } from '../primitives'
import type { Candidate } from './useCandidate'

/**
 * Takes a provider that is not in use off the list: its stored key goes, after asking. The engine
 * keeps no other record of it.
 */
export function RemoveProvider({
    candidate: c,
    onRemoved,
}: {
    candidate: Candidate
    onRemoved(): void
}) {
    const { key } = c
    const remove = async () => {
        if (await key.remove()) onRemoved()
    }
    return (
        <>
            <div className="saya-actions">
                <button
                    type="button"
                    className="saya-btn"
                    data-variant="danger-text"
                    onClick={() => key.setAsking(true)}
                >
                    Remove provider
                </button>
            </div>
            {key.asking && c.keyName && (
                <ConfirmDialog
                    title={`Remove ${c.provider.name}?`}
                    description="Its stored key is deleted. Saved models that use it stop working until you add a key again."
                    detail={c.keyName}
                    confirmLabel="Remove"
                    onConfirm={() => void remove()}
                    onCancel={() => key.setAsking(false)}
                />
            )}
        </>
    )
}
