import { FolderOpen } from 'lucide-react'
import type { ReactNode } from 'react'
import { baseName } from '../utils/format'

type Props = {
    /** Folders used before, newest first. */
    recent: readonly string[]
    onFolder: (folder: string) => void
    /** Absent: the host cannot choose a folder. */
    onChoose?: (() => void) | undefined
    /** Things to start with. */
    children?: ReactNode
}

/** How many folders the start screen shows; the rest are in the menu under the message box. */
const SHOWN = 3

/** The start: write at once, or work in a folder instead. */
export function StartChoices({ recent, onFolder, onChoose, children }: Props) {
    return (
        <section className="saya-hero saya-start-choices" aria-label="Get started">
            <span className="saya-logo" data-shape="stacked" aria-hidden="true" />
            <h2>What should we work on?</h2>
            <p>SAYA helps with code and with everyday work.</p>
            <p>
                Write below to start a chat without a folder. Its files stay in the chat until you
                save them somewhere.
            </p>
            {children}
            {(onChoose || recent.length > 0) && (
                <>
                    <p>Or choose a folder, to work with the files already in it.</p>
                    <div className="saya-start-folders">
                        {recent.slice(0, SHOWN).map(folder => (
                            <button
                                key={folder}
                                type="button"
                                className="saya-btn"
                                title={folder}
                                onClick={() => onFolder(folder)}
                            >
                                {baseName(folder)}
                            </button>
                        ))}
                        {onChoose && (
                            <button type="button" className="saya-btn" onClick={onChoose}>
                                <FolderOpen size={16} aria-hidden="true" />
                                Choose a folder
                            </button>
                        )}
                    </div>
                </>
            )}
        </section>
    )
}
