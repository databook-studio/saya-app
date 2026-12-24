type Props = {
    /** A turn runs or a change waits: neither action can start now. */
    busy: boolean
    /** The engine's sentence when a review cannot run here (no folder, not a git repository). */
    blocked?: string | undefined
    onReview(): void
}

/** One plain button under the box: a review of the changes (no model is named here). */
export function ReviewActions({ busy, blocked, onReview }: Props) {
    return (
        <>
            <button
                type="button"
                className="saya-btn saya-review-action"
                data-variant="ghost"
                disabled={busy || blocked !== undefined}
                title={blocked ?? 'Review the changes with the review model'}
                onClick={onReview}
            >
                Review
            </button>
        </>
    )
}
