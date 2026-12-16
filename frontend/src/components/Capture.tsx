import { useRef, useState } from 'react'
import type { ReferenceAnalysis, ReferencePhoto } from '../lib/analysis'
import { shootingSequence } from '../lib/capture'
import { cameraControls, type Inventory } from '../lib/inventory'
import type { PhotographySetup, SceneObject } from '../lib/setup'
import { Icon } from './Icon'
import capturePlan from '../assets/capture-plan.svg'

const relationshipLabels: Record<NonNullable<SceneObject['relation']>['kind'], string> = {
  on: 'On', inside: 'Inside', mounted: 'Mounted on', shapes: 'Shapes light from', covers: 'Covers',
  beneath: 'Beneath', behind: 'Behind', in_front_of: 'In front of', beside: 'Beside', attached: 'Attached to',
}

export function Capture({ setup, reference, analysis, inventory, onOpenStudio }: {
  setup: PhotographySetup | null
  reference: ReferencePhoto | null
  analysis: ReferenceAnalysis | null
  inventory: Inventory
  onOpenStudio: () => void
}) {
  const [index, setIndex] = useState(0)
  const [done, setDone] = useState<string[]>([])
  const [finished, setFinished] = useState(false)
  const activeHeading = useRef<HTMLHeadingElement>(null)
  const preview = useRef<HTMLDialogElement>(null)

  if (!setup || !reference) {
    return (
      <section className="capture-intro" aria-labelledby="capture-title">
        <div className="capture-intro-copy">
          <p className="small-label">Capture</p>
          <h1 id="capture-title">Take the photograph.</h1>
          <p>Turn your setup into a shooting sequence you can follow on set. Generate a setup in Reconstruct to get started.</p>
          <div><a className="button" href="#reconstruct">Go to Reconstruct <Icon name="arrow" /></a></div>
          <ol className="capture-intro-sequence" aria-label="What the shooting sequence covers">
            <li>Arrange the scene</li>
            <li>Match the framing</li>
            <li>Take a test shot</li>
          </ol>
        </div>
        <figure className="capture-intro-plate">
          <div className={reference ? 'capture-reference-study' : undefined}>
            <img src={reference?.url ?? capturePlan}
              alt={reference ? 'Your photograph, framed for the shooting sequence' : 'Illustrated overhead setup with a light, subject and camera'} />
            {reference && <span className="capture-frame-guides" aria-hidden="true"><i /><i /><i /><i /></span>}
          </div>
          <figcaption>{reference ? 'Your reference · Framing study' : 'Illustrated setup · Camera, subject and light'}</figcaption>
        </figure>
      </section>
    )
  }

  const steps = shootingSequence(setup, inventory)
  const active = steps[index]
  const marked = done.includes(active.id)
  const complete = done.length === steps.length
  const openDecisions = setup.reference_decisions?.filter(({ status }) => status !== 'represented') ?? []

  const confirmations = [...new Set([
    ...openDecisions.filter(({ status }) => status === 'unresolved').map(({ explanation }) => explanation),
    ...setup.clarifications,
    ...(setup.clearance_check ? [setup.clearance_check] : []),
  ])]

  function focusInstruction() {
    requestAnimationFrame(() => activeHeading.current?.focus())
  }

  function goTo(step: number) {
    setFinished(false)
    setIndex(step)
    focusInstruction()
  }

  function reset() {
    setDone([])
    goTo(0)
  }

  return (
    <section className="capture" aria-labelledby="capture-title">
      <header className="capture-heading">
        <div><p className="small-label">Capture</p><h1 id="capture-title">Take the photograph.</h1></div>
        <div className="capture-progress">
          <label htmlFor="shoot-progress" aria-live="polite">{done.length} of {steps.length} steps complete</label>
          <progress id="shoot-progress" value={done.length} max={steps.length} />
        </div>
      </header>

      <div className="capture-layout">
        <div className="capture-work">
          <div className="capture-shoot">
            <p>{setup.title || setup.direction}</p>
            <a href="#reconstruct" onClick={onOpenStudio}>Open studio <Icon name="arrow" /></a>
          </div>

          <article className="capture-instruction" aria-labelledby="capture-instruction">
            <p className="small-label">{finished ? 'Shoot complete' : `Step ${index + 1} of ${steps.length}`}</p>
            <h2 id="capture-instruction" ref={activeHeading} tabIndex={-1}>{finished ? 'Your first frame is ready.' : active.title}</h2>
            {finished ? (
              <p>Keep your first photograph for comparison with the reference. You can revisit any instruction below.</p>
            ) : (
              <>
                {active.instruction && <p className="capture-directive">{active.instruction}</p>}
                {active.id === 'framing' && analysis && <p>{analysis.observations.composition}</p>}
                {active.objects && <ul className="capture-placement">
                  {active.objects.map((object) => {
                    const parent = setup.scene.objects.find(({ id }) => id === object.relation?.parent_id)
                    return (
                      <li key={object.id}>
                        <strong>{object.label}</strong>
                        {object.relation && parent && <span>{relationshipLabels[object.relation.kind]} {parent.label}</span>}
                        <p>{object.placement}</p>
                        <details><summary>Reference cue</summary><p>{object.reference_cue}</p></details>
                      </li>
                    )
                  })}
                </ul>}
                {!!active.settings?.length && <dl className="capture-settings">
                  {active.settings.map(({ control, value, reason }) => (
                    <div key={control}><dt>{cameraControls[control]}</dt><dd><strong>{value}</strong><p>{reason}</p></dd></div>
                  ))}
                </dl>}
              </>
            )}
            <div className="capture-controls">
              {finished ? (
                <a className="button" href="#refine">Upload your attempt <Icon name="arrow" /></a>
              ) : (
                <>
                  <button type="button" className="planning-outline-button" disabled={index === 0} onClick={() => goTo(index - 1)}>Previous</button>
                  <button type="button" className="planning-outline-button" aria-pressed={marked}
                    onClick={() => setDone((previous) => marked ? previous.filter((id) => id !== active.id) : [...previous, active.id])}>
                    <Icon name="check" /> {marked ? 'Completed' : 'Mark complete'}
                  </button>
                  {index < steps.length - 1 && <button type="button" className="button" onClick={() => goTo(index + 1)}>Next <Icon name="arrow" /></button>}
                  {index === steps.length - 1 && <a className="button" href="#refine">Upload your attempt <Icon name="arrow" /></a>}
                  {complete && <button type="button" className="planning-outline-button" onClick={() => { setFinished(true); focusInstruction() }}>Finish capture</button>}
                </>
              )}
            </div>
          </article>
        </div>

        <aside className="capture-rail" aria-label="Reference and shooting notes">
          <figure>
            <button className="capture-reference" type="button" aria-label="Expand reference photograph" onClick={() => preview.current?.showModal()}>
              <img src={reference.url} alt="Reference photograph for this shoot" />
              <span><Icon name="expand" /> View reference</span>
            </button>
          </figure>
          <section className="capture-notes" aria-labelledby="capture-notes-heading">
            <h3 id="capture-notes-heading">Before you shoot</h3>
            {openDecisions.filter(({ status }) => status !== 'unresolved').map((decision) => <p key={decision.reference_id}>
              <strong>{decision.status === 'substitute' ? 'Substitute' : 'Unavailable'}</strong>
              {decision.explanation}
            </p>)}
            {!!confirmations.length && <div>
              <strong>Confirm before shooting</strong>
              <ul>{confirmations.map((note) => <li key={note}>{note}</li>)}</ul>
            </div>}
            <details open><summary>Expected compromises</summary><ul>{setup.compromises.map((note, position) => <li key={position}>{note}</li>)}</ul></details>
          </section>
        </aside>
        <nav className="capture-sequence" aria-label="Shooting steps">
          <div><h3>Shooting sequence</h3><button type="button" disabled={!done.length && index === 0} onClick={reset}>Reset progress</button></div>
          <ol>{steps.map((step, position) => (
            <li key={step.id}><button type="button" aria-current={!finished && index === position ? 'step' : undefined}
              onClick={() => goTo(position)}>
              <span aria-hidden="true">{done.includes(step.id) ? <Icon name="check" /> : position + 1}</span>
              {step.title}{done.includes(step.id) && <span className="capture-sr">, complete</span>}
            </button></li>
          ))}</ol>
        </nav>
      </div>

      <dialog ref={preview} className="capture-preview" aria-label="Expanded reference photograph">
        <button type="button" className="planning-outline-button" onClick={() => preview.current?.close()}><Icon name="close" /> Close reference</button>
        <img src={reference.url} alt="Reference photograph for this shoot" />
      </dialog>
    </section>
  )
}
