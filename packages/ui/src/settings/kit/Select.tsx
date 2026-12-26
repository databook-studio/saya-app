import { ChevronDown } from 'lucide-react'
import { useId, type ComponentProps, type ReactNode } from 'react'
import { Row } from './Row'

/** The one kind of choice list in Settings: the system's menu in our own box. */
export function Select({ className, children, ...rest }: ComponentProps<'select'>) {
    return (
        <span className="saya-select-box">
            <select {...rest} className={className ? `saya-input ${className}` : 'saya-input'}>
                {children}
            </select>
            <ChevronDown size={16} aria-hidden="true" />
        </span>
    )
}

type RowProps = {
    label: string
    help?: ReactNode
    value: string | number
    disabled?: boolean
    onChange(value: string): void
    children: ReactNode
}

export function SelectRow({ label, help, value, disabled, onChange, children }: RowProps) {
    const id = useId()
    return (
        <Row label={label} labelFor={id} help={help} helpId={`${id}-help`}>
            <Select
                id={id}
                value={value}
                disabled={disabled}
                aria-describedby={help ? `${id}-help` : undefined}
                onChange={event => onChange(event.target.value)}
            >
                {children}
            </Select>
        </Row>
    )
}
