import { useContext, useState } from 'react'
import { describe } from '../panel/useLoad'
import { ConfirmDialog } from '../primitives'
import { rememberedLine } from '../state/tool-labels'
import type { ToolCallView } from '../state/types'
import { ForgetContext } from './forget-context'

/** "Forget" beside a saved choice. It asks first, then says what happened. */
export function ForgetRemembered({ tool }: { tool: ToolCallView }) {
    const forget = useContext(ForgetContext)
    const entry = rememberedLine(tool)
    const [asking, setAsking] = useState(false)
    const [done, setDone] = useState(false)
    const [said, setSaid] = useState<string>()
    if (!forget || !entry) return null
    const run = async () => {
        setAsking(false)
        setSaid(undefined)
        try {
            if (await forget(entry)) setDone(true)
            else setSaid('That line is not in MEMORY.md any more.')
        } catch (error) {
            setSaid(describe(error))
        }
    }
    return (
        <p className="saya-remembered">
            <button
                type="button"
                className="saya-btn"
                data-variant="ghost"
                disabled={done}
                aria-label={`Forget ${entry.line}`}
                onClick={() => setAsking(true)}
            >
                {done ? 'Forgotten' : 'Forget'}
            </button>
            <span role="status">{said}</span>
            {asking && (
                <ConfirmDialog
                    title="Forget this preference?"
                    description={
                        entry.everywhere
                            ? 'SAYA stops applying it in every chat.'
                            : 'SAYA stops applying it in this folder.'
                    }
                    detail={entry.line}
                    confirmLabel="Forget"
                    onConfirm={() => void run()}
                    onCancel={() => setAsking(false)}
                />
            )}
        </p>
    )
}
