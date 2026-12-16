import type { ReferenceAnalysis, ReferencePhoto } from '../../lib/analysis'
import {
  ambientOptions, cameraOptions, locationOptions, priorityOptions, sizeOptions, spaceOptions,
  subjectOptions, windowOptions, windowPlacementOptions, type Inventory,
} from '../../lib/inventory'
import { Icon } from '../Icon'

function InventorySummary({ inventory }: { inventory: Inventory }) {
  const { equipment, environment, creative } = inventory
  const { dimensions } = environment
  const measured = [
    ['L', dimensions.length], ['W', dimensions.width], ['H', dimensions.height],
  ].filter(([, value]) => typeof value === 'number' && value > 0)
    .map(([axis, value]) => `${axis} ${value} ${dimensions.unit}`).join(' · ')
  const space = [
    environment.location && locationOptions[environment.location],
    environment.available_space && spaceOptions[environment.available_space],
    measured,
  ].filter(Boolean).join(' · ')
  const subject = [
    environment.subject_type && subjectOptions[environment.subject_type],
    environment.subject_size && sizeOptions[environment.subject_size],
  ].filter(Boolean).join(' · ')
  const light = [
    environment.windows && `Window: ${windowOptions[environment.windows].toLowerCase()}`,
    environment.window_placement && windowPlacementOptions[environment.window_placement],
    environment.ambient_control && `Control: ${ambientOptions[environment.ambient_control].toLowerCase()}`,
  ].filter(Boolean).join(' · ')
  const priority = [
    creative.priority && priorityOptions[creative.priority],
    creative.existing_equipment_only === true && 'Existing equipment only',
    creative.household_alternatives !== null && (creative.household_alternatives ? 'Household alternatives welcome' : 'No household alternatives'),
  ].filter(Boolean).join(' · ')
  const camera = [equipment.camera_type && cameraOptions[equipment.camera_type], equipment.camera_model?.trim()].filter(Boolean).join(' · ')

  return (
    <section className="inventory-summary" aria-labelledby="inventory-summary-title">
      <h2 id="inventory-summary-title">Inventory at a glance</h2>
      <dl>
        <div><dt>Camera</dt><dd>{camera || 'Unspecified'}</dd></div>
        <div><dt>Space</dt><dd>{space || 'Unspecified'}</dd></div>
        {light && <div><dt>Light</dt><dd>{light}</dd></div>}
        {subject && <div><dt>Subject</dt><dd>{subject}</dd></div>}
        {environment.fixed_surfaces?.trim() && <div><dt>Surfaces</dt><dd>{environment.fixed_surfaces.trim()}</dd></div>}
        {environment.movement_restrictions?.trim() && <div><dt>Limits</dt><dd>{environment.movement_restrictions.trim()}</dd></div>}
        {priority && <div><dt>Brief</dt><dd>{priority}</dd></div>}
      </dl>
      {equipment.items.length > 0 && (
        <details className="summary-items">
          <summary>{equipment.items.length} gear {equipment.items.length === 1 ? 'entry' : 'entries'}</summary>
          <ul>{equipment.items.map((item) => <li key={item.id}>{item.quantity} × {item.name}</li>)}</ul>
        </details>
      )}
    </section>
  )
}

export function PlanningReference({ reference, analysis, inventory, showInventory = true }: {
  reference: ReferencePhoto | null
  analysis: ReferenceAnalysis | null
  inventory: Inventory
  showInventory?: boolean
}) {
  return (
    <aside className="planning-rail" aria-label="Reference and inventory summary">
      <section className={`planning-reference${reference ? '' : ' planning-reference--empty'}`} aria-labelledby="planning-reference-title">
        <div className="planning-reference-header">
          <h2 id="planning-reference-title">Reference</h2>
          <a href="#analyze">{analysis ? 'View analysis' : reference ? 'Analyze photograph' : 'Add a reference'} <Icon name="arrow" /></a>
        </div>
        {reference && <figure className="planning-reference-photo">
          <img src={reference.url} alt="Current reference photograph" />
          <figcaption>
            <span title={reference.file.name}>{reference.file.name}</span>
            {analysis && <span>{analysis.measurements.width} × {analysis.measurements.height} px</span>}
          </figcaption>
        </figure>}
        {analysis ? (
          <dl className="planning-reference-findings">
            <div><dt>Light</dt><dd>{analysis.observations.lighting}</dd></div>
            <div><dt>Composition</dt><dd>{analysis.observations.composition}</dd></div>
          </dl>
        ) : (
          reference ? (
            <p className="planning-reference-empty">Complete Analyze to bring lighting and composition notes into this workspace.</p>
          ) : (
            <div className="planning-reference-empty">
              <div className="planning-frame-mark"><Icon name="frame" /></div>
              <div>
                <p><strong>No reference yet</strong></p>
                <p>Start with your equipment. Add a reference to bring its lighting and composition into your plan.</p>
              </div>
            </div>
          )
        )}
      </section>
      {showInventory && <InventorySummary inventory={inventory} />}
    </aside>
  )
}
