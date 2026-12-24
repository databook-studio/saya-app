import type { SetupPlan, SetupPlanRequest } from '@saya/acp-client'
import { Disclosure } from '../settings/kit'
import { keyStoreName } from '../providers/key-store'
import { providerName } from '../utils/provider-name'
import { changeSentence, keySentence } from './change-words'
import { ChangeTable } from './ChangeTable'

export type Who = { name?: string | undefined; envVar?: string | undefined }

type Props = { plan: SetupPlan; request: SetupPlanRequest; who?: Who | undefined }

/** The sentences a person needs; the file and every line of the change are one press further. */
export function PlanSummary({ plan, request, who }: Props) {
    const store = keyStoreName()
    const { provider, model, baseUrl, keyName } = request
    const choice = provider !== undefined && model !== undefined
    const words = plan.changes.map(c => changeSentence(c, store))
    // Beyond what was asked for: something removed, or an address nobody typed.
    const also = choice
        ? plan.changes
              .filter(c => c.after === null || (c.path === 'ai.base_url' && !baseUrl))
              .map(c => changeSentence(c, store))
        : []
    const key = keySentence(keyName, who?.envVar, store)
    return (
        <>
            {plan.changes.length === 0 && (
                <p className="saya-lead">Nothing changes: this is already set up this way.</p>
            )}
            {choice && (
                <div className="saya-summary">
                    <p className="saya-lead">
                        {`New chats will use ${model} from ${who?.name ?? providerName(provider)}.`}
                    </p>
                    {key && <p className="saya-help">{key}</p>}
                    {baseUrl && <p className="saya-help">{`SAYA will reach it at ${baseUrl}.`}</p>}
                </div>
            )}
            {also.length > 0 && (
                <ul className="saya-banner saya-changes" aria-label="Also changes">
                    {also.map(text => (
                        <li key={text}>{text}</li>
                    ))}
                </ul>
            )}
            {!choice && words.length > 0 && (
                <ul className="saya-changes" aria-label="What changes">
                    {words.map(text => (
                        <li key={text}>{text}</li>
                    ))}
                </ul>
            )}
            {plan.changes.length > 0 && (
                <Disclosure label="Show the exact change">
                    <ChangeTable plan={plan} />
                </Disclosure>
            )}
        </>
    )
}
