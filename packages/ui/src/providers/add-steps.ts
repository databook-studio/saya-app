import type { SettingsPageProps } from '../settings/kit'
import type { Candidate } from './useCandidate'

export const STEPS = ['Choose', 'Connect', 'Pick a model', 'Confirm'] as const

/** The part of the page header that is the same on every step. */
export type StepHeader = Pick<SettingsPageProps, 'back' | 'above'>

export type AddStepProps = {
    candidate: Candidate
    header: StepHeader
    onBack(): void
    onNext(): void
}
