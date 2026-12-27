/** Shown once something was changed: keep it, or put it back. */
export function DraftActions({ onDiscard, onSave }: { onDiscard(): void; onSave(): void }) {
    return (
        <div className="saya-actions">
            <button type="button" className="saya-btn" data-variant="ghost" onClick={onDiscard}>
                Discard
            </button>
            <button type="button" className="saya-btn" onClick={onSave}>
                Save
            </button>
        </div>
    )
}
