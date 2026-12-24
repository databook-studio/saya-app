import { useState } from 'react'
import type { ModelProfile, ProfilesInfo, SetupPlanRequest } from '@saya/acp-client'
import { named } from '../providers/model'
import { useLoad } from '../panel/useLoad'
import { ConfirmDialog } from '../primitives'
import type { ProvidersPage } from '../settings/host-types'
import { Disclosure, SettingsPage } from '../settings/kit'
import { useReturnFocus } from '../settings/useReturnFocus'
import { ReviewStep } from '../setup/ReviewStep'
import { isPhased } from '../setup/types'
import { defaultModelTarget, ONLY_THE_MODEL } from './default-model'
import { DefaultModel } from './DefaultModel'
import { DefaultModelPage } from './DefaultModelPage'
import { JobModels } from './JobModels'
import { ProfileForm, type ModelsPrefill } from './ProfileForm'
import { removeRequest, rolesRequest } from './profile-model'
import { ReviewFallback } from './ReviewFallback'
import { SavedModels } from './SavedModels'

export type { ModelsPrefill } from './ProfileForm'

type View =
    | { at: 'list' }
    | { at: 'default' }
    | { at: 'form'; edit?: ModelProfile; prefill?: ModelsPrefill }
    | { at: 'confirm'; profile: ModelProfile }
    | {
          at: 'review'
          request: SetupPlanRequest
          title: string
          back: View
          only?: readonly string[] | undefined
      }

type Props = {
    page: ProvidersPage
    /** The provider page sent a choice here: open the new-profile form with it filled in. */
    prefill?: ModelsPrefill | undefined
    /** The model the Chats page sets for new chats. */
    chatModel?: string | undefined
    /** The default model cannot be changed here: its provider's page can. */
    onOpenProvider?(id: string): void
}

/** A job already has a model of its own. */
const inUse = (info: ProfilesInfo): boolean =>
    Object.keys(info.roles).length > 0 || (info.fallback?.profiles.length ?? 0) > 0

/** The default model, a model for each job, and saved models. Every change is reviewed first. */
export function ModelsSection({ page, prefill, chatModel, onOpenProvider }: Props) {
    const { api, restart } = page
    const [view, setView] = useState<View>(prefill ? { at: 'form', prefill } : { at: 'list' })
    const info = useLoad(
        () => (isPhased(api) ? api.profiles() : Promise.reject(new Error('Not offered.'))),
        'profiles'
    )
    const providers = useLoad(() => api.providers().then(named), 'providers')
    const status = useLoad(() => api.status(), 'status')
    const ready = info.state === 'ready' && providers.state === 'ready'
    const showing = view.at === 'list' || view.at === 'confirm'
    const { root, returnTo } = useReturnFocus(showing, ready)
    if (!isPhased(api)) return null
    const list: View = { at: 'list' }
    const toList = () => setView(list)
    const back = { to: 'Models', onBack: toList }
    const review = (
        request: SetupPlanRequest,
        title: string,
        from: View,
        only?: readonly string[]
    ) => setView({ at: 'review', request, title, back: from, only })

    if (ready && view.at === 'review')
        return (
            <SettingsPage title="Review the change" back={back} takesFocus>
                <ReviewStep
                    api={api}
                    request={view.request}
                    title={view.title}
                    only={view.only}
                    onBack={() => setView(view.back)}
                    onSaved={restart}
                />
            </SettingsPage>
        )
    if (ready && view.at === 'form')
        return (
            <ProfileForm
                api={api}
                providers={providers.data}
                taken={info.data.profiles.map(p => p.name)}
                edit={view.edit}
                prefill={view.prefill}
                onCancel={toList}
                onReview={request => review(request, 'What will change for this saved model', view)}
            />
        )
    const current = status.state === 'ready' ? status.data : undefined
    const target = ready && current ? defaultModelTarget(providers.data, current) : undefined
    if (view.at === 'default' && target)
        return (
            <DefaultModelPage
                api={api}
                target={target}
                model={current?.model ?? ''}
                onBack={toList}
                onReview={request =>
                    review(request, 'What will change for new chats', view, ONLY_THE_MODEL)
                }
            />
        )
    return (
        <SettingsPage title="Models" description="Which model answers, and for which job.">
            <div ref={root} className="saya-page-column">
                {[info, providers, status].map(
                    (load, i) =>
                        load.state === 'error' && (
                            <p key={i} className="saya-banner" role="alert" data-level="error">
                                {load.message}
                            </p>
                        )
                )}
                {(info.state === 'loading' || providers.state === 'loading') && (
                    <p role="status">Loading…</p>
                )}
                {ready && current && (
                    <DefaultModel
                        status={current}
                        chatModel={chatModel}
                        onChange={() => {
                            if (!target) return onOpenProvider?.(current.provider ?? '')
                            returnTo('default')
                            setView({ at: 'default' })
                        }}
                    />
                )}
                {ready && (
                    <>
                        <Disclosure
                            label="Different models for different jobs"
                            open={inUse(info.data)}
                        >
                            <JobModels
                                info={info.data}
                                onSave={changes =>
                                    review(
                                        rolesRequest(changes),
                                        'What will change for the jobs',
                                        list
                                    )
                                }
                            />
                            {api.reviewEscalate === true && (
                                <ReviewFallback
                                    info={info.data}
                                    onSave={request =>
                                        review(
                                            request,
                                            'What will change for review and fallback',
                                            list
                                        )
                                    }
                                />
                            )}
                        </Disclosure>
                        <SavedModels
                            profiles={info.data.profiles}
                            onNew={() => {
                                returnTo('add')
                                setView({ at: 'form' })
                            }}
                            onEdit={edit => {
                                returnTo(edit.name)
                                setView({ at: 'form', edit })
                            }}
                            onRemove={profile => setView({ at: 'confirm', profile })}
                        />
                    </>
                )}
            </div>
            {view.at === 'confirm' && (
                <ConfirmDialog
                    title={`Remove ${view.profile.name}?`}
                    description="It is taken out of your settings file once you have reviewed the change."
                    detail={view.profile.name}
                    confirmLabel="Remove"
                    onCancel={toList}
                    onConfirm={() =>
                        review(
                            removeRequest(view.profile.name),
                            `What will change for ${view.profile.name}`,
                            list
                        )
                    }
                />
            )}
        </SettingsPage>
    )
}
