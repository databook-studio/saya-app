import { FolderOpen } from 'lucide-react'

/** The first launch, before any folder: one clear next step instead of a blocking screen. */
export function StartScreen({ onChooseFolder }: { onChooseFolder: (() => void) | undefined }) {
    return (
        <section className="saya-start" aria-label="Get started">
            <span className="saya-logo" data-shape="stacked" aria-hidden="true" />
            <h2>Choose a folder to start</h2>
            <p>SAYA helps with code and with everyday work.</p>
            <p>SAYA works inside a folder you pick. Each folder keeps its own chats.</p>
            {onChooseFolder && (
                <button
                    type="button"
                    className="saya-btn"
                    data-variant="primary"
                    onClick={onChooseFolder}
                >
                    <FolderOpen size={16} aria-hidden="true" />
                    Choose folder
                </button>
            )}
        </section>
    )
}
