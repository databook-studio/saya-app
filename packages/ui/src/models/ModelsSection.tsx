import { useState } from 'react'
import type { ModelProfile, SetupPlanRequest } from '@saya/acp-client'
import { named } from '../providers/model'
import { useLoad } from '../panel/useLoad'
import { ConfirmDialog } from '../primitives'
import type { ProvidersPage } from '../settings/host-types'
import { ReviewStep } from '../setup/ReviewStep'
import { isPhased } from '../setup/types'
import { ProfileForm, type ModelsPrefill } from './ProfileForm'
import { ProfileList } from './ProfileList'
import { removeRequest, rolesRequest } from './profile-model'
import { ReviewFallback } from './ReviewFallback'
import { RolesTable } from './RolesTable'

export type { ModelsPrefill } from './ProfileForm'

type View =
    | { at: 'list' }
    | { at: 'form'; edit?: ModelProfile; prefill?: ModelsPrefill }
    | { at: 'confirm'; profile: ModelProfile }
    | { at: 'review'; request: SetupPlanRequest; title: string; back: View }

type Props = {
    page: ProvidersPage
    /** The provider page sent a choice here: open the new-profile form with it filled in. */
    prefill?: ModelsPrefill | undefined
}

/** Settings > Models: named model profiles and the role each phase takes. Every change is reviewed first. */
export function ModelsSection({ page, prefill }: Props) {
    const { api, restart } = page
    const [view, setView] = useState<View>(prefill ? { at: 'form', prefill } : { at: 'list' })
    const info = useLoad(
        () => (isPhased(api) ? api.profiles() : Promise.reject(new Error('Not offered.'))),
        'profiles'
    )
    const providers = useLoad(() => api.providers().then(named), 'providers')
    if (!isPhased(api)) return null
    if (info.state === 'loading' || providers.state === 'loading')
        return <p role="status">Loading…</p>
    if (info.state === 'error' || providers.state === 'error')
        return (
            <p className="saya-banner" role="alert" data-level="error">
                {info.state === 'error'
                    ? info.message
                    : providers.state === 'error'
                      ? providers.message
                      : ''}
            </p>
        )
    const list: View = { at: 'list' }
    const review = (request: SetupPlanRequest, title: string, back: View) =>
        setView({ at: 'review', request, title, back })
    if (view.at === 'review')
        return (
            <ReviewStep
                api={api}
                request={view.request}
                title={view.title}
                onBack={() => setView(view.back)}
                onSaved={restart}
            />
        )
    if (view.at === 'form')
        return (
            <ProfileForm
                api={api}
                providers={providers.data}
                taken={info.data.profiles.map(p => p.name)}
                edit={view.edit}
                prefill={view.prefill}
                onCancel={() => setView(list)}
                onReview={request => review(request, 'What will change for this profile', view)}
            />
        )
    return (
        <>
            <ProfileList
                profiles={info.data.profiles}
                onNew={() => setView({ at: 'form' })}
                onEdit={edit => setView({ at: 'form', edit })}
                onRemove={profile => setView({ at: 'confirm', profile })}
            />
            <RolesTable
                info={info.data}
                onSave={changes =>
                    review(rolesRequest(changes), 'What will change for the roles', list)
                }
            />
            {api.reviewEscalate === true && (
                <ReviewFallback
                    info={info.data}
                    onSave={request =>
                        review(request, 'What will change for review and fallback', list)
                    }
                />
            )}
            {view.at === 'confirm' && (
                <ConfirmDialog
                    title={`Remove ${view.profile.name}?`}
                    description="The profile is taken out of your settings file once you have reviewed the change."
                    detail={view.profile.name}
                    confirmLabel="Remove"
                    onCancel={() => setView(list)}
                    onConfirm={() =>
                        review(
                            removeRequest(view.profile.name),
                            `What will change for ${view.profile.name}`,
                            list
                        )
                    }
                />
            )}
        </>
    )
}
