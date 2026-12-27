import { ArrowLeft } from 'lucide-react'

type Props = {
    /** The page it goes to, shown beside the arrow. */
    to: string
    onClick(): void
    className?: string
}

/** Back, with the name of where it goes: never an arrow alone. */
export function BackButton({ to, onClick, className }: Props) {
    return (
        <button
            type="button"
            className={className ? `saya-back ${className}` : 'saya-back'}
            aria-label={`Back to ${to}`}
            onClick={onClick}
        >
            <ArrowLeft size={16} aria-hidden="true" />
            {to}
        </button>
    )
}
