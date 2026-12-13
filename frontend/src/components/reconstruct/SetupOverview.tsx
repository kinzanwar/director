import type { ReferenceAnalysis } from '../../lib/analysis'
import { cameraControls, type Inventory } from '../../lib/inventory'
import type { PhotographySetup, SceneObject } from '../../lib/setup'

const groups = [
  { title: 'Camera & framing', categories: ['camera'] },
  { title: 'Subject', categories: ['subject'] },
  { title: 'Lighting & modifiers', categories: ['light', 'window', 'modifier'] },
  { title: 'Environment & supports', categories: ['background', 'prop', 'support'] },
]

function Placement({ object, unit, itemName }: { object: SceneObject; unit: string; itemName?: string }) {
  return (
    <li>
      <h4>{object.label}</h4>
      <p className="small-label">{[object.role === 'primary' ? 'Primary light' : object.role === 'supplementary' ? 'Supplementary light' : null,
        object.fixed ? 'Fixed' : null, itemName && itemName !== object.label ? itemName : null].filter(Boolean).join(' · ')}</p>
      <p>{object.placement}{object.elevation !== null && ` Proposed height: ${object.elevation} ${unit}.`}</p>
      <p>{object.purpose}</p>
      <p className="setup-cue"><strong>Reference cue</strong> {object.reference_cue}</p>
    </li>
  )
}

export function SetupOverview({ setup, inventory, elements }: { setup: PhotographySetup; inventory: Inventory; elements?: ReferenceAnalysis['elements'] }) {
  const { bounds, objects } = setup.scene
  const items = new Map(inventory.equipment.items.map(({ id, name }) => [id, name]))
  return (
    <article className="setup-overview" aria-labelledby="setup-title">
      <header>
        <p className="small-label">Proposed setup</p>
        <h2 id="setup-title">{setup.title ?? 'Shoot plan'}</h2>
        <p>{setup.direction}</p>
        <p>{setup.strategy}</p>
        <p className="setup-layout-label">{bounds.unit === 'relative'
          ? 'Relative placement guide · distances are unspecified'
          : `Working area ${bounds.width} × ${bounds.depth} ${bounds.unit} · placements are proposed`}</p>
      </header>
      {groups.map(({ title, categories }, index) => {
        const placements = objects.filter(({ category }) => categories.includes(category))
        if (!placements.length) return null
        return (
          <details className="setup-section studio-detail" key={title}>
            <summary>{title} <small>{placements.length}</small></summary>
            {index === 0 && (
              <>
                <p>{setup.framing}</p>
                {setup.lens_id && <p><strong>Lens</strong> {items.get(setup.lens_id)}</p>}
                {setup.settings.length > 0 && <dl className="setup-settings">
                  {setup.settings.map(({ control, value, reason }) => (
                    <div key={control}><dt>{cameraControls[control]} · {value}</dt><dd>{reason}</dd></div>
                  ))}
                </dl>}
              </>
            )}
            <ul>{placements.map((object) => (
              <Placement key={object.id} object={object} unit={bounds.unit} itemName={items.get(object.item_id ?? '')} />
            ))}</ul>
          </details>
        )
      })}
      {setup.reference_decisions?.some((decision) => decision.status !== 'represented') && (
        <details className="setup-section studio-detail reference-compromises" open>
          <summary>Reference compromises</summary>
          <ul>{setup.reference_decisions.filter((decision) => decision.status !== 'represented').map((decision) => (
            <li key={decision.reference_id}>
              <strong>{elements?.find(({ id }) => id === decision.reference_id)?.label ?? decision.reference_id} · {decision.status === 'unavailable' ? 'Unavailable' : decision.status === 'unresolved' ? 'Confirm before shooting' : 'Substitute'}</strong>
              <p>{decision.explanation}</p>
            </li>
          ))}</ul>
        </details>
      )}
      <details className="setup-section setup-tradeoffs studio-detail">
        <summary>Tradeoffs &amp; checks</summary>
        <ul>{setup.compromises.map((note, index) => <li key={index}>{note}</li>)}</ul>
        {setup.clearance_check && <p><strong>Check on site.</strong> {setup.clearance_check}</p>}
        {setup.clarifications.length > 0 && <div>
          <h4>Confirm before shooting</h4>
          <ul>{setup.clarifications.map((note, index) => <li key={index}>{note}</li>)}</ul>
        </div>}
        {setup.optional_household_alternative && <p><strong>Optional household alternative.</strong> {setup.optional_household_alternative}</p>}
      </details>
    </article>
  )
}
