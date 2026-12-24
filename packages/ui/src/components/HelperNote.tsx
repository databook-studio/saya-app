type Props = {
    /** The chat that started the helper, when the engine said which. */
    parentId: string | undefined
    onOpenParent: (sessionId: string) => void
}

/** Takes the composer's place in a helper's record: it was one turn, and nothing can be sent. */
export function HelperNote({ parentId, onOpenParent }: Props) {
    return (
        <div className="saya-helper-note" role="status">
            <span>Worker chat — read only</span>
            {parentId && (
                <button
                    type="button"
                    className="saya-btn"
                    data-variant="ghost"
                    onClick={() => onOpenParent(parentId)}
                >
                    Back to the parent chat
                </button>
            )}
        </div>
    )
}
