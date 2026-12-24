import type { SetupPlan } from '@saya/acp-client'

const LABELS: Record<string, string> = {
    'ai.provider': 'Provider',
    'ai.model': 'Model',
    'ai.base_url': 'Endpoint',
    'ai.api_key': 'API key',
    'ai.review.auto': 'Review after changes',
    'ai.escalation.when': 'When stuck',
}

const ROLE_LABELS: Record<string, string> = {
    plan: 'Planning model',
    build: 'Building model',
    side: 'Summaries model',
    review: 'Review model',
    escalate: 'Stronger model',
    fallback: 'Fallback models',
}

export const labelOf = (path: string): string =>
    LABELS[path] ?? (path.startsWith('ai.roles.') ? ROLE_LABELS[path.slice(9)] : undefined) ?? path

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
                            <th scope="row">{labelOf(change.path)}</th>
                            <td>{change.before ?? ''}</td>
                            <td>{change.after ?? <em>removed</em>}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </>
    )
}
