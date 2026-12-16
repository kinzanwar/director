import { surfaceNameSuggestion } from '../../lib/surfaceNames'
import {
  ambientOptions, cameraOptions, locationOptions, priorityOptions, sizeOptions, spaceOptions, subjectOptions,
  windowOptions, windowPlacementOptions, type CreativeConstraints, type Environment,
} from '../../lib/inventory'

export function SelectField<T extends string>({ label, options, value, onChange, emptyLabel = 'Unknown / not specified' }: {
  label: string
  options: Record<T, string>
  value: T | null
  onChange: (value: T | null) => void
  emptyLabel?: string
}) {
  return (
    <label className="planning-field">
      <span>{label}</span>
      <select value={value ?? ''} onChange={(event) => onChange((event.target.value || null) as T | null)}>
        <option value="">{emptyLabel}</option>
        {Object.entries<string>(options).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    </label>
  )
}

export function CameraChoice({ value, onChange }: {
  value: keyof typeof cameraOptions | null
  onChange: (value: keyof typeof cameraOptions | null) => void
}) {
  return (
    <fieldset className="camera-choice">
      <legend>Camera type</legend>
      <p className="planning-hint">Choose the camera you expect to use. A phone is enough to start.</p>
      <div className="camera-options">
        {Object.entries(cameraOptions).map(([key, label]) => (
          <label key={key}>
            <input type="radio" name="camera-type" checked={value === key}
              onChange={() => onChange(key as keyof typeof cameraOptions)} />
            <span>{label}</span>
          </label>
        ))}
      </div>
      {value && <button type="button" className="planning-text-button" onClick={() => onChange(null)}>Clear camera choice</button>}
    </fieldset>
  )
}

function NotesField({ label, value, hint, onChange }: {
  label: string
  value: string | null
  hint?: string
  onChange: (value: string | null) => void
}) {
  return (
    <label className="planning-field">
      <span>{label}</span>
      {hint && <small>{hint}</small>}
      <textarea value={value ?? ''} maxLength={1200} rows={3} onChange={(event) => onChange(event.target.value || null)} />
    </label>
  )
}

const dimensionLabels = { length: 'Length', width: 'Width', height: 'Height' } as const
const units = { m: 'Meters (m)', ft: 'Feet (ft)' }

function changeDimensionUnit(dimensions: Environment['dimensions'], unit: Environment['dimensions']['unit']) {
  if (!unit) return { unit, length: null, width: null, height: null }
  if (!dimensions.unit || unit === dimensions.unit) return { ...dimensions, unit }
  const ratio = unit === 'm' ? 0.3048 : 1 / 0.3048
  const convert = (value: number | null) => value === null ? null : Number((value * ratio).toPrecision(8))
  return { unit, length: convert(dimensions.length), width: convert(dimensions.width), height: convert(dimensions.height) }
}

export function EnvironmentFields({ value, onChange }: {
  value: Environment
  onChange: (value: Environment) => void
}) {
  const dimensions = value.dimensions
  const invalidDimensions = Object.keys(dimensionLabels).some((key) => {
    const dimension = dimensions[key as keyof typeof dimensionLabels]
    return dimension !== null && dimension <= 0
  })

  return (
    <>
      <div className="planning-section">
        <h3>Location &amp; working space</h3>
        <div className="planning-fields">
          <SelectField label="Shooting location" options={locationOptions} value={value.location}
            onChange={(location) => onChange({ ...value, location })} />
          <SelectField label="Approximate available space" options={spaceOptions} value={value.available_space}
            onChange={(available_space) => onChange({ ...value, available_space })} />
        </div>
        <details className="planning-disclosure">
          <summary>Measured dimensions <small>Optional</small></summary>
          <p className="planning-hint">Measure the area you can use. Leave any unknown dimension blank.</p>
          <SelectField label="Measurement units" options={units} value={dimensions.unit} emptyLabel="Choose meters or feet"
            onChange={(unit) => onChange({
              ...value,
              dimensions: changeDimensionUnit(dimensions, unit),
            })} />
          {dimensions.unit && (
            <div className="planning-fields dimensions-fields">
              {(Object.keys(dimensionLabels) as (keyof typeof dimensionLabels)[]).map((key) => (
                <label className="planning-field" key={key}>
                  <span>{dimensionLabels[key]} ({dimensions.unit})</span>
                  <input type="number" min="0" step="any" inputMode="decimal" value={dimensions[key] ?? ''}
                    onChange={(event) => onChange({
                      ...value,
                      dimensions: { ...dimensions, [key]: Number.isFinite(event.target.valueAsNumber) ? event.target.valueAsNumber : null },
                    })} />
                </label>
              ))}
            </div>
          )}
          {invalidDimensions && <p className="error" role="alert">Enter measurements greater than zero, or leave them blank.</p>}
        </details>
      </div>
      <div className="planning-section">
        <h3>Available light</h3>
        <div className="planning-fields">
          <SelectField label="Window light in this space" options={windowOptions} value={value.windows}
            onChange={(windows) => onChange({ ...value, windows, window_placement: windows === 'available' ? value.window_placement : null })} />
          {value.windows === 'available' && (
            <SelectField label="Window position" options={windowPlacementOptions} value={value.window_placement}
              onChange={(window_placement) => onChange({ ...value, window_placement })} />
          )}
          <SelectField label="Can you change the existing light?" options={ambientOptions} value={value.ambient_control}
            onChange={(ambient_control) => onChange({ ...value, ambient_control })} />
        </div>
      </div>
      <div className="planning-section">
        <h3>Subject &amp; surroundings</h3>
        <div className="planning-fields">
          <SelectField label="Subject type" options={subjectOptions} value={value.subject_type}
            onChange={(subject_type) => onChange({ ...value, subject_type })} />
          <SelectField label="Approximate subject size" options={sizeOptions} value={value.subject_size}
            onChange={(subject_size) => onChange({ ...value, subject_size })} />
          <NotesField label="Fixed backgrounds or surfaces" hint="For example, a white wall, kitchen counter, or patio."
            value={value.fixed_surfaces} onChange={(fixed_surfaces) => onChange({ ...value, fixed_surfaces })} />
          {value.fixed_surfaces && surfaceNameSuggestion(value.fixed_surfaces) &&
            <p className="planning-hint">Did you mean “{surfaceNameSuggestion(value.fixed_surfaces)}”?</p>}
          <NotesField label="Placement or movement limits" hint="For example, a walkway must stay clear or lights cannot be mounted."
            value={value.movement_restrictions} onChange={(movement_restrictions) => onChange({ ...value, movement_restrictions })} />
        </div>
      </div>
    </>
  )
}

const yesNo = { yes: 'Yes', no: 'No' }
const asOption = (value: boolean | null) => value === null ? null : value ? 'yes' : 'no'
const fromOption = (value: 'yes' | 'no' | null) => value === null ? null : value === 'yes'

export function CreativeFields({ value, onChange }: {
  value: CreativeConstraints
  onChange: (value: CreativeConstraints) => void
}) {
  return (
    <>
      <div className="planning-section">
        <h3>What should the setup prioritize?</h3>
        <fieldset className="priority-options">
          <legend className="visually-hidden">Creative priority</legend>
          {Object.entries(priorityOptions).map(([key, label]) => (
            <label key={key}>
              <input type="radio" name="creative-priority" checked={value.priority === key}
                onChange={() => onChange({ ...value, priority: key as keyof typeof priorityOptions })} />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
        {value.priority && <button className="planning-text-button" type="button" onClick={() => onChange({ ...value, priority: null })}>Clear priority</button>}
      </div>
      <div className="planning-section">
        <h3>Practical preferences</h3>
        <div className="planning-fields">
          <SelectField label="Use only equipment you already have?" options={yesNo}
            value={asOption(value.existing_equipment_only)} emptyLabel="No preference"
            onChange={(choice) => onChange({ ...value, existing_equipment_only: fromOption(choice) })} />
          <SelectField label="Are household alternatives acceptable?" options={yesNo}
            value={asOption(value.household_alternatives)} emptyLabel="No preference"
            onChange={(choice) => onChange({ ...value, household_alternatives: fromOption(choice) })} />
        </div>
        <NotesField label="Other practical constraints" hint="For example, a short setup window or equipment that has to travel."
          value={value.notes} onChange={(notes) => onChange({ ...value, notes })} />
      </div>
    </>
  )
}
