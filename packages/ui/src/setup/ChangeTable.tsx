import type { SetupPlan } from '@saya/acp-client'
import { keyStoreName } from '../providers/key-store'
import { settingName, valueWords } from './change-words'

/** The keys a setup will set in the config file, and the file. The key text is never in it. */
export function ChangeTable({ plan }: { plan: SetupPlan }) {
    return (
        <>
            <p className="saya-field-hint">
                <code className="saya-mono">{plan.file}</code>
                <br />
                {plan.created ? 'Will create this file' : 'Will change this file'}
            </p>
            <table className="saya-change-table" aria-label={`Changes to ${plan.file}`}>
                <thead>
                    <tr>
                        <th scope="col">Setting</th>
                        <th scope="col">Before</th>
                        <th scope="col">After</th>
                    </tr>
                </thead>
                <tbody>
                    {plan.changes.map(change => (
                        <tr key={change.path}>
                            <th scope="row">{settingName(change.path)}</th>
                            <td>
                                {change.before === undefined
                                    ? ''
                                    : valueWords(change.path, change.before, keyStoreName())}
                            </td>
                            <td>
                                {change.after === null ? (
                                    <em>removed</em>
                                ) : (
                                    valueWords(change.path, change.after, keyStoreName())
                                )}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </>
    )
}
