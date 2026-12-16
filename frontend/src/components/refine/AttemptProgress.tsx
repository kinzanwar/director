import { useState } from 'react'
import type { ReferencePhoto } from '../../lib/analysis'
import type { ComparisonResult } from '../../lib/critique'

type AnalyzedAttempt = ReferencePhoto & { id: number; label: string; result: ComparisonResult }

const properties = [
  ['mean', 'Luminance'], ['contrast', 'Contrast'], ['shadows', 'Shadows'],
  ['midtones', 'Midtones'], ['highlights', 'Highlights'], ['aspect_ratio', 'Aspect ratio'],
] as const

export function AttemptProgress({ reference, current, earlier }: {
  reference: ReferencePhoto
  current: AnalyzedAttempt
  earlier: AnalyzedAttempt[]
}) {
  const [earlierId, setEarlierId] = useState<number>()
  const previous = earlier.find(({ id }) => id === earlierId) ?? earlier.at(-1)
  if (!previous) return null

  const changes = properties.map(([key, label]) => {
    const before = Math.abs(previous.result.measurements.difference[key])
    const after = Math.abs(current.result.measurements.difference[key])
    const tolerance = 8 * Number.EPSILON * Math.max(1, before, after)
    const direction = Math.abs(before - after) <= tolerance ? 'Unchanged' : after < before ? 'Closer' : 'Farther'
    return { label, direction }
  })

  return (
    <section className="attempt-progress" aria-labelledby="attempt-progress-title">
      <header>
        <div><h2 id="attempt-progress-title">Between attempts</h2><p>{current.label} compared with {previous.label}</p></div>
        <label>Compare with <select value={previous.id} onChange={(event) => setEarlierId(Number(event.currentTarget.value))}>
          {earlier.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select></label>
      </header>
      <div className="attempt-progress-photos">
        {[{ ...reference, label: 'Reference' }, previous, current].map(({ label, url }) => (
          <figure key={label}><img src={url} alt={label} loading="lazy" /><figcaption>{label}</figcaption></figure>
        ))}
      </div>
      <p>Changes in measured distance from the reference. A closer value alone says little about photographic quality.</p>
      <dl className="attempt-progress-measures">
        {changes.map(({ label, direction }) => <div key={label}><dt>{label}</dt><dd data-direction={direction}>{direction}</dd></div>)}
      </dl>
      <details open>
        <summary>Advice from {previous.label}</summary>
        {previous.result.critique.actions.length ? <ol>
          {previous.result.critique.actions.map(({ action }, index) => <li key={index}>{action}</li>)}
        </ol> : <p>The earlier critique offered no corrective actions.</p>}
      </details>
    </section>
  )
}
