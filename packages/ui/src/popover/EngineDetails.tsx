import type { SessionDetails } from '@saya/acp-client'
import { FileText, Sparkles } from 'lucide-react'
import { formatTokens } from '../utils/format'

/** The engine's lists are already bounded; the app draws no more than this of each. */
export const MAX_FILES = 20
export const MAX_SKILLS = 30

/** A file inside the folder can open in the Files pane; an absolute or escaping path cannot. */
export const inFolder = (path: string): boolean =>
    path !== '' && !/^([\\/]|~|[A-Za-z]:)/.test(path) && !path.split(/[\\/]/).includes('..')

const kb = (bytes: number) => (bytes < 1024 ? `${bytes} B` : `${formatTokens(bytes / 1024)} KB`)

type Props = {
    details: SessionDetails
    onOpenFile: ((path: string) => void) | undefined
}

/** What the session loaded: the context parts, instruction files, skills and memory. */
export function EngineDetails({ details, onOpenFile }: Props) {
    const { context, instructionFiles: files, skills, memory } = details
    const shownFiles = files.slice(0, MAX_FILES)
    const shownSkills = skills.slice(0, MAX_SKILLS)
    return (
        <>
            {context && context.parts.length > 0 && (
                <ul className="saya-popover-list" aria-label="Context breakdown">
                    {context.parts.map(part => (
                        <li key={part.kind} className="saya-popover-row">
                            <span>{part.kind}</span>
                            <span className="saya-mono">
                                {part.estimated ? '~' : ''}
                                {formatTokens(part.tokens)} tokens
                                {part.estimated ? ' (estimate)' : ''}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
            {files.length > 0 && (
                <>
                    <h3>Instruction files</h3>
                    <ul className="saya-popover-list">
                        {shownFiles.map(file => (
                            <li key={file.path}>
                                {onOpenFile && inFolder(file.path) ? (
                                    <button
                                        type="button"
                                        className="saya-popover-row"
                                        onClick={() => onOpenFile(file.path)}
                                    >
                                        <FileText size={16} aria-hidden="true" />
                                        <span className="saya-mono">{file.path}</span>
                                        <span className="saya-popover-aside">{kb(file.bytes)}</span>
                                    </button>
                                ) : (
                                    <div className="saya-popover-row">
                                        <FileText size={16} aria-hidden="true" />
                                        <span className="saya-mono">{file.path}</span>
                                        <span className="saya-popover-aside">{kb(file.bytes)}</span>
                                    </div>
                                )}
                            </li>
                        ))}
                    </ul>
                    {files.length > MAX_FILES && (
                        <p className="saya-empty">{`and ${files.length - MAX_FILES} more files`}</p>
                    )}
                </>
            )}
            {skills.length > 0 && (
                <>
                    <h3>Skills</h3>
                    <ul className="saya-popover-list">
                        {shownSkills.map(skill => (
                            <li key={skill.name} className="saya-popover-skill">
                                <Sparkles size={16} aria-hidden="true" />
                                <span>{skill.name}</span>
                                {skill.description && (
                                    <span className="saya-popover-aside">{skill.description}</span>
                                )}
                            </li>
                        ))}
                    </ul>
                    {skills.length > MAX_SKILLS && (
                        <p className="saya-empty">{`and ${skills.length - MAX_SKILLS} more skills`}</p>
                    )}
                </>
            )}
            <p className="saya-popover-row">
                {memory.enabled ? `Memory: on (${memory.mode})` : 'Memory: off'}
            </p>
        </>
    )
}
