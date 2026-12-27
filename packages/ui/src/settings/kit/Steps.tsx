import { Check } from 'lucide-react'

/** Where a short flow stands. */
export function Steps({ names, current }: { names: readonly string[]; current: number }) {
    return (
        <ol className="saya-steps" aria-label="Steps">
            {names.map((name, index) => (
                <li
                    key={name}
                    aria-current={index === current ? 'step' : undefined}
                    data-done={index < current || undefined}
                >
                    <span className="saya-step-mark" aria-hidden="true">
                        {index < current ? <Check size={12} /> : index + 1}
                    </span>
                    <span>{name}</span>
                </li>
            ))}
        </ol>
    )
}
