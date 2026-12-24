import { FileText, X } from 'lucide-react'
import { IconButton } from '../primitives'
import { baseName } from '../utils/format'

type Props = { paths: readonly string[]; onRemove: (path: string) => void }

/** The files the next prompt mentions. The engine reads them; this only names them. */
export function MentionChips({ paths, onRemove }: Props) {
    if (paths.length === 0) return null
    return (
        <ul className="saya-chips" aria-label="Mentioned files">
            {paths.map(path => (
                <li key={path} className="saya-chip" title={path}>
                    <FileText size={12} aria-hidden="true" />
                    <span>{baseName(path)}</span>
                    <IconButton
                        label={`Remove ${path}`}
                        icon={X}
                        size={10}
                        onClick={() => onRemove(path)}
                    />
                </li>
            ))}
        </ul>
    )
}
