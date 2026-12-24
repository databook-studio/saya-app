import { systemOf } from '../utils/platform'

/** What approving a command means, said plainly where the app is set up and in Settings. */
export function CommandsNote() {
    return (
        <p className="saya-field-hint">
            Commands you approve run on this computer with your rights.
            {systemOf() === 'windows' && ' On Windows there is no sandbox.'}
        </p>
    )
}
