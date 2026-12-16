import { useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import type { ReferenceAnalysis, ReferencePhoto } from '../lib/analysis'
import { cameraControls, type CameraControl, type EquipmentCategory, type Inventory } from '../lib/inventory'
import { generateSetup, type PhotographySetup } from '../lib/setup'
import { StudioWorkspace } from './studio/StudioWorkspace'
import { Icon } from './Icon'
import { EquipmentGroup } from './reconstruct/EquipmentGroup'
import { CameraChoice, CreativeFields, EnvironmentFields } from './reconstruct/PlanningFields'
import { PlanningReference } from './reconstruct/PlanningReference'

const sections = ['Equipment', 'Space & subject', 'Creative brief'] as const
type Section = (typeof sections)[number]

const extraKit: { category: EquipmentCategory; name: string }[] = [
  { category: 'modifier', name: 'Ways to shape light' },
  { category: 'support', name: 'Supports & accessories' },
  { category: 'background', name: 'Backgrounds & surfaces' },
  { category: 'prop', name: 'Props' },
]

export function Reconstruct({ reference, analysis, inventory, setInventory, setup, view, setView, onGenerated }: {
  reference: ReferencePhoto | null
  analysis: ReferenceAnalysis | null
  inventory: Inventory
  setInventory: Dispatch<SetStateAction<Inventory>>
  setup: PhotographySetup | null
  view: 'inventory' | 'setup'
  setView: (view: 'inventory' | 'setup') => void
  onGenerated: (setup: PhotographySetup) => void
}) {
  const [section, setSection] = useState<Section>('Equipment')
  const [status, setStatus] = useState<'idle' | 'generating' | 'error'>('idle')
  const [drafts, setDrafts] = useState<Partial<Record<EquipmentCategory, boolean>>>({})
  const [draftWarning, setDraftWarning] = useState(false)
  const hasDrafts = Object.values(drafts).some(Boolean)
  const [error, setError] = useState('')
  const studioOpen = view === 'setup' && Boolean(setup)
  const pending = useRef<AbortController | null>(null)
  const sectionHeading = useRef<HTMLHeadingElement>(null)
  const stageHeading = useRef<HTMLHeadingElement>(null)

  useLayoutEffect(() => {
    const heading = stageHeading.current
    if (studioOpen && heading?.getClientRects().length) {
      heading.focus({ preventScroll: true })
      heading.scrollIntoView({ block: 'nearest' })
    }
  }, [studioOpen])

  useLayoutEffect(() => {
    setStatus('idle')
    setError('')
    setView('inventory')
    return () => {
      pending.current?.abort()
      pending.current = null
    }
  }, [reference, analysis, setView])

  function canAdvance() {
    if (!hasDrafts) return true
    setDraftWarning(true)
    setView('inventory')
    setSection('Equipment')
    requestAnimationFrame(() => document.getElementById('pending-inventory')?.focus())
    return false
  }

  function openSection(next: Section, moveFocus = false) {
    if (next !== 'Equipment' && !canAdvance()) return
    setSection(next)
    if (moveFocus) requestAnimationFrame(() => sectionHeading.current?.focus())
  }

  function update<K extends keyof Inventory>(key: K, value: Inventory[K]) {
    pending.current?.abort()
    pending.current = null
    setStatus('idle')
    setError('')
    setInventory((previous) => ({ ...previous, [key]: value }))
  }

  async function runGeneration() {
    if (!canAdvance() || !analysis || !reference || pending.current) return
    const controller = new AbortController()
    const timeout = AbortSignal.timeout(95_000)
    pending.current = controller
    setStatus('generating')
    setError('')
    try {
      const setup = await generateSetup(analysis, inventory, AbortSignal.any([controller.signal, timeout]))
      if (pending.current !== controller) return
      onGenerated(setup)
      setStatus('idle')
      setView('setup')
    } catch (error) {
      if (pending.current !== controller) return
      setStatus('error')
      setError(timeout.aborted ? 'Setup generation took too long. Try again.'
        : error instanceof TypeError ? 'Director could not reach the setup service. Check your connection and try again.'
          : error instanceof Error ? error.message : 'Could not generate a setup. Try again.')
    } finally {
      if (pending.current === controller) pending.current = null
    }
  }

  const { equipment } = inventory
  const equipmentGroup = (category: EquipmentCategory) => (
    <EquipmentGroup category={category} items={equipment.items} showTitle={category === 'light' || category === 'lens'}
      onPending={(pending) => setDrafts((previous) => ({ ...previous, [category]: pending }))}
      onChange={(items) => update('equipment', { ...equipment, items })} />
  )

  return (
    <section className="reconstruct" aria-labelledby="reconstruct-title">
      <header className="reconstruct-heading">
        <div>
          <p className="small-label">Reconstruct</p>
          <h1 id="reconstruct-title" ref={stageHeading} tabIndex={-1}>{studioOpen ? 'The studio' : 'Plan your shoot.'}</h1>
        </div>
        <p>{studioOpen ? 'Select equipment in the diagram to see where it goes and why.' : 'Start with what you have. Add the gear, space, and preferences that will shape your setup.'}</p>
      </header>

      {setup && (
        <div hidden={!studioOpen}>
          <StudioWorkspace active={studioOpen} setup={setup} inventory={inventory} reference={reference} analysis={analysis}
            generating={status === 'generating'} error={status === 'error' ? error : ''}
            onEdit={() => setView('inventory')} onRegenerate={() => void runGeneration()} />
        </div>
      )}
      <div className="reconstruct-layout" hidden={studioOpen}>
        <div className="planning-work">
            {setup && <button className="planning-text-button setup-back" type="button" onClick={() => { if (canAdvance()) setView('setup') }}>View current setup</button>}
            <nav className="planning-nav" aria-label="Inventory sections">
              {sections.map((name, index) => (
                <button type="button" key={name} aria-current={section === name ? 'step' : undefined}
                  onClick={() => openSection(name)}><span aria-hidden="true">0{index + 1}</span>{name}</button>
              ))}
            </nav>
            <div className="planning-body">
              <h2 ref={sectionHeading} tabIndex={-1} className="planning-title">{section}</h2>
              <div hidden={section !== 'Equipment'}>
                {hasDrafts && draftWarning && <p className="error" id="pending-inventory" tabIndex={-1} role="alert">Save or cancel your draft inventory entries before continuing.</p>}
                <div className="planning-section">
                  <CameraChoice value={equipment.camera_type} onChange={(camera_type) => update('equipment', { ...equipment, camera_type, camera_controls: [] })} />
                  <details className="planning-disclosure">
                    <summary>Camera model &amp; lenses <small>Optional</small></summary>
                    <label className="planning-field">
                      <span>Camera model</span>
                      <input value={equipment.camera_model ?? ''} maxLength={120}
                        onChange={(event) => update('equipment', { ...equipment, camera_model: event.target.value || null })} />
                    </label>
                    {equipmentGroup('lens')}
                    <fieldset className="setup-capabilities">
                      <legend>Available camera controls</legend>
                      <p className="planning-hint">Select controls you know your camera or app offers. Leave the rest blank.</p>
                      {Object.entries(cameraControls).map(([key, label]) => {
                        const control = key as CameraControl
                        return (
                          <label key={control}><input type="checkbox" checked={equipment.camera_controls.includes(control)} onChange={({ target }) =>
                            update('equipment', { ...equipment, camera_controls: target.checked
                              ? [...equipment.camera_controls, control]
                              : equipment.camera_controls.filter((entry) => entry !== control) })} />{label}</label>
                        )
                      })}
                    </fieldset>
                  </details>
                </div>
                <div className="planning-section">{equipmentGroup('light')}</div>
                <div className="extra-kit">
                  {extraKit.map(({ category, name }) => {
                    const count = equipment.items.filter((item) => item.category === category).length
                    return (
                      <details className="planning-disclosure" key={category}>
                        <summary>{name} <small>{count ? `${count} selected` : 'Optional'}</small></summary>
                        {equipmentGroup(category)}
                      </details>
                    )
                  })}
                </div>
              </div>

              <div hidden={section !== 'Space & subject'}>
                <EnvironmentFields value={inventory.environment} onChange={(value) => update('environment', value)} />
              </div>
              <div hidden={section !== 'Creative brief'}>
                <CreativeFields value={inventory.creative} onChange={(value) => update('creative', value)} />
                {(!analysis || !reference) && <p className="planning-next">Complete <a href="#analyze">Analyze</a> to generate a setup. You can prepare the inventory first.</p>}
              </div>
              <footer className="planning-footer">
                {section !== 'Creative brief' ? (
                  <button className="button" type="button"
                    onClick={() => openSection(section === 'Equipment' ? 'Space & subject' : 'Creative brief', true)}>
                    {section === 'Equipment' ? 'Continue to space & subject' : 'Continue to creative brief'} <Icon name="arrow" />
                  </button>
                ) : (
                  <button className="button" type="button" disabled={!analysis || !reference || status === 'generating'}
                    onClick={() => void runGeneration()}>
                    {status === 'generating' ? 'Generating setup…' : status === 'error' ? 'Retry setup' : 'Generate setup'} <Icon name="arrow" />
                  </button>
                )}
                {section === 'Creative brief' && status === 'generating' && (
                  <div className="setup-status" role="status">
                    Matching the reference to your equipment and checking placement. This may take a minute.
                    <div className="reading-progress" aria-hidden="true"><span /></div>
                  </div>
                )}
                {section === 'Creative brief' && status === 'error' && <p className="error" role="alert">{error}</p>}
              </footer>
            </div>
        </div>
        {!studioOpen && <PlanningReference reference={reference} analysis={analysis} inventory={inventory} />}
      </div>
    </section>
  )
}
