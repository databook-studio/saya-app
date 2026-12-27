import type { ReactNode } from 'react'

type Props = {
    label: ReactNode
    /** The control the label names. */
    labelFor?: string | undefined
    help?: ReactNode
    helpId?: string | undefined
    /** More under the help: a status line, a restart button. */
    extra?: ReactNode
    /** Drawn as a warning (a risky setting that is on). */
    danger?: boolean
    /** The control, on the right. */
    children?: ReactNode
}

/** Label and help on the left, the control on the right. */
export function Row({ label, labelFor, help, helpId, extra, danger = false, children }: Props) {
    return (
        <div className="saya-settings-row" data-danger={danger || undefined}>
            <div className="saya-row-text">
                {labelFor ? (
                    <label className="saya-label" htmlFor={labelFor}>
                        {label}
                    </label>
                ) : (
                    <span className="saya-label">{label}</span>
                )}
                {help && (
                    <p id={helpId} className="saya-help">
                        {help}
                    </p>
                )}
                {extra}
            </div>
            {children && <div className="saya-row-control">{children}</div>}
        </div>
    )
}
