import { useState } from 'react'
import { ReviewStep } from '../setup/ReviewStep'
import { Steps } from '../settings/kit'
import { STEPS, type StepHeader } from './add-steps'
import { ConnectStep } from './ConnectStep'
import { ModelStep } from './ModelStep'
import { requestOf, type Choice } from './types'
import { useCandidate, type CandidateProps } from './useCandidate'

type Props = CandidateProps & {
    back: StepHeader['back']
    firstRun: boolean
    onBack(): void
    /** `used` is false when the person only kept the key. */
    onSaved(choice: Choice, used: boolean): void
}

type At = { step: 'connect' } | { step: 'model' } | { step: 'review'; choice: Choice }

/** Connect and pick a model for one provider; what was typed stays while moving between them. */
export function AddProvider(props: Props) {
    const { back, firstRun, onBack, onSaved } = props
    const candidate = useCandidate(props)
    const [at, setAt] = useState<At>({ step: 'connect' })
    const header: StepHeader = {
        back,
        above: (
            <Steps
                names={STEPS}
                current={at.step === 'connect' ? 1 : at.step === 'model' ? 2 : 3}
            />
        ),
    }
    if (at.step === 'connect')
        return (
            <ConnectStep
                candidate={candidate}
                header={header}
                onBack={onBack}
                onNext={() => setAt({ step: 'model' })}
            />
        )
    if (at.step === 'model')
        return (
            <ModelStep
                candidate={candidate}
                header={header}
                firstRun={firstRun}
                onBack={() => {
                    // What the check said was answered by the step being left.
                    candidate.abandon()
                    setAt({ step: 'connect' })
                }}
                onNext={() => undefined}
                onFinish={(choice, used) =>
                    used ? setAt({ step: 'review', choice }) : onSaved(choice, false)
                }
            />
        )
    const { choice } = at
    const env = choice.provider.connection?.envKey ? choice.provider.keyEnvVar : undefined
    return (
        <ReviewStep
            api={props.api}
            request={requestOf(choice)}
            who={{ name: choice.label ?? choice.provider.name, envVar: env }}
            page={{ ...header, title: 'Confirm', takesFocus: true }}
            onBack={() => setAt({ step: 'model' })}
            onSaved={() => onSaved(choice, true)}
        />
    )
}
