import { useId, type ComponentProps, type ReactNode } from 'react'
import { Row } from './Row'

/** On or off: a checkbox announced and drawn as a switch. */
export function Switch({
    onChange,
    ...rest
}: Omit<ComponentProps<'input'>, 'onChange' | 'type' | 'role' | 'className'> & {
    onChange(checked: boolean): void
}) {
    return (
        <input
            {...rest}
            type="checkbox"
            role="switch"
            className="saya-switch"
            onChange={event => onChange(event.target.checked)}
        />
    )
}

type RowProps = {
    label: string
    help?: ReactNode
    checked: boolean
    disabled?: boolean
    danger?: boolean
    extra?: ReactNode
    onChange(checked: boolean): void
}

export function SwitchRow({ label, help, checked, disabled, danger, extra, onChange }: RowProps) {
    const id = useId()
    return (
        <Row
            label={label}
            labelFor={id}
            help={help}
            helpId={`${id}-help`}
            extra={extra}
            danger={danger ?? false}
        >
            <Switch
                id={id}
                checked={checked}
                disabled={disabled}
                aria-describedby={help ? `${id}-help` : undefined}
                onChange={onChange}
            />
        </Row>
    )
}
