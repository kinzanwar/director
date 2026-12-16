import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { ReferenceAnalysis, ReferencePhoto } from '../../lib/analysis'
import type { Inventory } from '../../lib/inventory'
import type { PhotographySetup } from '../../lib/setup'
import { Icon } from '../Icon'
import { PlanningReference } from '../reconstruct/PlanningReference'
import { defaultOverlays, StudioCanvas, type Overlays } from './StudioCanvas'
import { fittedViewport, zoomAt, zoomLimits, type Viewport } from './geometry'
import { initialOrbit, type StudioMode } from './projection'
import { StudioInspector } from './StudioInspector'

const overlayControls: { id: keyof Overlays; label: string }[] = [
  { id: 'grid', label: 'Grid' }, { id: 'labels', label: 'Labels' },
  { id: 'coverage', label: 'Light coverage' }, { id: 'framing', label: 'Camera framing' },
]
const numbers = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 4 })

export function StudioWorkspace({ active, setup, inventory, reference, analysis, generating, error, onEdit, onRegenerate }: {
  active: boolean
  setup: PhotographySetup
  inventory: Inventory
  reference: ReferencePhoto | null
  analysis: ReferenceAnalysis | null
  generating: boolean
  error: string
  onEdit: () => void
  onRegenerate: () => void
}) {
  const [mode, setMode] = useState<StudioMode>('studio')
  const [orbit, setOrbit] = useState(initialOrbit)
  const [view, setView] = useState<Viewport>(fittedViewport)
  const [overlays, setOverlays] = useState<Overlays>(defaultOverlays)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)
  const inspectorId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const preview = dialog.current
    if (expanded && preview && !preview.open) preview.showModal()
  }, [expanded])
  const selected = setup.scene.objects.find(({ id }) => id === selectedId)
  const { bounds } = setup.scene

  useLayoutEffect(() => {
    setSelectedId(null)
    setView(fittedViewport)
  }, [setup])

  function reset() {
    setView(fittedViewport)
    setOrbit(initialOrbit)
    setOverlays(defaultOverlays)
    setSelectedId(null)
  }

  function plate(isExpanded: boolean) {
    return (
      <section className="studio-plate" aria-label={isExpanded ? 'Expanded studio canvas' : 'Studio canvas'}>
        <header className="studio-plate-header">
          <div><h2>{mode === 'studio' ? 'Studio view' : 'Overhead plan'}</h2><p>{bounds.unit === 'relative'
            ? inventory.environment.location === 'outdoor' ? 'Outdoor working area · relative scale' : 'Relative layout'
            : `${numbers.format(bounds.width)} × ${numbers.format(bounds.depth)} ${bounds.unit} working area`}</p></div>
          <div className="studio-view-actions">
            <div role="group" className="studio-mode-switch" aria-label="Studio view">
              <button type="button" aria-pressed={mode === 'studio'} onClick={() => { setMode('studio'); setView(fittedViewport) }}>Studio</button>
              <button type="button" aria-pressed={mode === 'overhead'} onClick={() => { setMode('overhead'); setView(fittedViewport) }}>Overhead</button>
            </div>
          {isExpanded
            ? <button type="button" onClick={() => dialog.current?.close()}><Icon name="close" /> Close preview</button>
            : <button type="button" onClick={() => { setExpanded(true) }}><Icon name="expand" /> Expand</button>}
          </div>
        </header>
        <StudioCanvas scene={setup.scene} inventory={inventory} view={view} setView={setView}
          selected={selected?.id ?? null} onSelect={setSelectedId} overlays={overlays} mode={mode} orbit={orbit} />
        <div className="studio-tools">
          <div role="group" aria-label="Viewport controls" className="studio-tool-group">
            <button type="button" aria-label="Zoom out" disabled={view.zoom <= zoomLimits.min}
              onClick={() => setView((previous) => zoomAt(previous, 0.8, { width: 0, height: 0 }))}><Icon name="minus" /></button>
            <output aria-label="Studio zoom">{Math.round(view.zoom * 100)}%</output>
            <button type="button" aria-label="Zoom in" disabled={view.zoom >= zoomLimits.max}
              onClick={() => setView((previous) => zoomAt(previous, 1.25, { width: 0, height: 0 }))}><Icon name="plus" /></button>
            <button type="button" onClick={() => setView(fittedViewport)}>Fit scene</button>
            <button type="button" onClick={reset}>Reset view</button>
            {mode === 'studio' && <>
              <button type="button" aria-label="Orbit left" title="Orbit left" onClick={() => setOrbit((value) => (value - 30) % 360)}>↶</button>
              <button type="button" aria-label="Orbit right" title="Orbit right" onClick={() => setOrbit((value) => (value + 30) % 360)}>↷</button>
            </>}
          </div>
          <div role="group" aria-label="Diagram overlays" className="studio-tool-group">
            {overlayControls.map(({ id, label }) => (
              <button type="button" key={id} aria-pressed={overlays[id]}
                onClick={() => setOverlays((previous) => ({ ...previous, [id]: !previous[id] }))}>{label}</button>
            ))}
          </div>
        </div>
        <footer className="studio-plate-footer">
          {!isExpanded && <a className="studio-inspector-jump" href={`#${inspectorId}`} onClick={(event) => {
            event.preventDefault()
            document.getElementById(inspectorId)?.focus()
          }}>Inspect {selected ? 'selection' : 'setup'} <Icon name="arrow" /></a>}
          {isExpanded && selected && <span>{selected.label} · {selected.fixed ? 'Fixed' : 'Movable'}</span>}
          <span>Drag empty space to pan</span>
          <span>Placement and light guides are illustrative</span>
        </footer>
      </section>
    )
  }

  return (
    <>
      <div className="studio-workspace">
        <div className="studio-main">
          <div className="setup-actions studio-actions">
            <button type="button" className="planning-outline-button" onClick={onEdit}>Edit inventory</button>
            <button type="button" className="planning-outline-button" disabled={generating} onClick={onRegenerate}>Regenerate setup</button>
            <a className="button" href="#capture">Continue to Capture <Icon name="arrow" /></a>
          </div>
          {generating && <p className="setup-status" role="status">Reworking the setup around your inventory…</p>}
          {error && <p className="error" role="alert">{error}</p>}
          {plate(false)}
        </div>
        <div className="studio-rail">
          {active && <PlanningReference reference={reference} analysis={analysis} inventory={inventory} showInventory={false} />}
          <StudioInspector analysis={analysis} id={inspectorId} setup={setup} inventory={inventory} object={selected} onSelect={setSelectedId} />
        </div>
      </div>
      <dialog ref={dialog} className="studio-dialog" aria-label="Expanded photography studio" onClose={() => setExpanded(false)}>
        {expanded && plate(true)}
      </dialog>
    </>
  )
}
