import type { ReferenceAnalysis } from '../../lib/analysis'
import { cameraControls, type Inventory } from '../../lib/inventory'
import type { PhotographySetup, SceneObject } from '../../lib/setup'
import { SetupOverview } from '../reconstruct/SetupOverview'
import { relationLabels } from './scenePresentation'
import { aimTarget, sceneHeading } from './sceneAim'
import { directionLabel } from './geometry'

const units = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 3 })
const objectNames = {
  camera: 'Camera', subject: 'Subject', light: 'Light', window: 'Window',
  modifier: 'Light modifier', background: 'Background', prop: 'Prop', support: 'Support',
}

export function StudioInspector({ id, setup, inventory, object, onSelect, analysis }: {
  analysis: ReferenceAnalysis | null
  id: string
  setup: PhotographySetup
  inventory: Inventory
  object: SceneObject | undefined
  onSelect: (id: string | null) => void
}) {
  const { bounds, objects } = setup.scene
  const parent = objects.find(({ id }) => id === object?.relation?.parent_id)
  const heading = object ? sceneHeading(object, setup.scene) : undefined
  const target = object ? aimTarget(object, objects) : undefined
  const inventoryItem = inventory.equipment.items.find((item) => item.id === object?.item_id)
  const lens = inventory.equipment.items.find(({ id }) => id === setup.lens_id)
  return (
    <section id={id} tabIndex={-1} className="studio-inspector" aria-label="Studio inspector">
      <header className="studio-inspector-header">
        <h2>Inspector</h2>
        <label><span className="visually-hidden">Inspect scene object</span>
          <select value={object?.id ?? ''} onChange={(event) => onSelect(event.target.value || null)}>
            <option value="">Setup overview</option>
            {objects.map(({ id, label }) => <option value={id} key={id}>{label}</option>)}
          </select>
        </label>
      </header>
      {object ? (
        <article className="studio-object-detail" aria-labelledby="studio-object-title">
          <p className="small-label">{objectNames[object.category]} · {object.fixed ? 'Fixed' : 'Movable'}
            {object.role ? ` · ${object.role} light` : ''}</p>
          <h3 id="studio-object-title">{object.label}</h3>
          {inventoryItem && <p className="studio-item-note">From your inventory · {inventoryItem.name}</p>}
          <dl>
            <div><dt>Placement</dt><dd>{object.placement}</dd></div>
            {parent && object.relation && <div><dt>{relationLabels[object.relation.kind]}</dt><dd>
              <button type="button" className="planning-text-button" onClick={() => onSelect(parent.id)}>{parent.label}</button>
            </dd></div>}
            <div><dt>{object.category === 'window' ? 'Light enters toward' : 'Faces'}</dt>
              <dd>{heading !== undefined && directionLabel(heading)}{target && ` · toward ${target.label}`}</dd></div>
            {object.elevation !== null && <div><dt>Proposed height</dt><dd>{units.format(object.elevation)} {bounds.unit}</dd></div>}
            {object.confidence && <div><dt>Placement confidence</dt><dd>{object.confidence}</dd></div>}
            <div><dt>Scale</dt><dd>{object.footprint ? `Supplied footprint · ${units.format(object.footprint.width)} × ${units.format(object.footprint.depth)} ${bounds.unit === 'relative' ? 'relative units' : bounds.unit}` : 'Illustrative proportions'}</dd></div>
            <div><dt>Purpose</dt><dd>{object.purpose}</dd></div>
            {object.category === 'camera' && <>
              <div><dt>Framing</dt><dd>{setup.framing}</dd></div>
              {lens && <div><dt>Lens</dt><dd>{lens.name}</dd></div>}
              {setup.settings.map(({ control, value, reason }) => (
                <div key={control}><dt>{cameraControls[control]}</dt><dd>{value} · {reason}</dd></div>
              ))}
            </>}
          </dl>
          <details className="studio-detail studio-object-extra">
            <summary>Reference cue</summary><p>{object.reference_cue}</p>
          </details>
          <details className="studio-detail studio-object-extra">
            <summary>Plan coordinates</summary>
            <p>{bounds.unit === 'relative'
              ? `${Math.round(object.x * 100)}% across from the left, ${Math.round(object.y * 100)}% from the near edge`
              : `${units.format(object.x)} ${bounds.unit} from the left, ${units.format(object.y)} ${bounds.unit} from the near edge`}{heading !== undefined && ` · ${units.format(heading)}° heading`}</p>
          </details>
        </article>
      ) : (
        <SetupOverview setup={setup} inventory={inventory} elements={analysis?.elements} />
      )}
    </section>
  )
}
