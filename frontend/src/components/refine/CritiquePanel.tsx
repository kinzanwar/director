import { useId, useEffect, useRef, useState } from 'react'
import { comparePhotographs, type ComparisonResult, type CritiqueContext } from '../../lib/critique'
import { Icon } from '../Icon'

const rows = [
  ['mean', 'Mean luminance'], ['contrast', 'Tonal contrast'], ['shadows', 'Shadows'],
  ['midtones', 'Midtones'], ['highlights', 'Highlights'], ['aspect_ratio', 'Aspect ratio'],
] as const
const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 })
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })
const ratioChange = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 3, signDisplay: 'exceptZero' })
const signed = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1, signDisplay: 'exceptZero' })

export function CritiquePanel({ reference, attempt, context, result, onResult }: {
  reference: File
  attempt: File
  context: CritiqueContext | null
  result?: ComparisonResult
  onResult: (result: ComparisonResult) => void
}) {
  const titleId = useId()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)

  useEffect(() => () => {
    request.current?.abort()
    request.current = null
  }, [])

  async function run() {
    if (request.current) return
    const controller = new AbortController()
    const timeout = AbortSignal.timeout(100_000)
    request.current = controller
    setLoading(true)
    setError('')
    try {
      const response = await comparePhotographs(reference, attempt, context, AbortSignal.any([controller.signal, timeout]))
      if (request.current === controller) onResult(response)
    } catch (error) {
      if (request.current !== controller) return
      setError(timeout.aborted ? 'The comparison timed out. Try again.'
        : error instanceof TypeError ? 'Could not reach the comparison service. Check your connection and try again.'
          : error instanceof Error ? error.message : 'Could not compare the photographs. Try again.')
    } finally {
      if (request.current === controller) {
        request.current = null
        setLoading(false)
      }
    }
  }

  return (
    <section className="critique" aria-labelledby={titleId}>
      <header className="critique-heading">
        <div><h2 id={titleId}>Photographic critique</h2>
          <p>Comparing sends both prepared photographs to the configured AI gateway.</p></div>
        {(!result || error) && <button className="button" type="button" disabled={loading} onClick={() => void run()}>
          {loading ? 'Comparing photographs…' : error ? 'Retry comparison' : 'Compare photographs'} <Icon name="arrow" />
        </button>}
      </header>
      {loading && <p className="critique-status" role="status">Examining both frames for the differences that matter most.</p>}
      {error && <p className="error critique-status" role="alert">{error}</p>}
      {result && <CritiqueResult result={result} />}
    </section>
  )
}

function CritiqueResult({ result: { critique, measurements } }: { result: ComparisonResult }) {
  return (
    <div className="critique-result">
      <section className="critique-assessment">
        <p className="small-label">Overall assessment</p><p>{critique.assessment}</p>
      </section>
      <div className="critique-findings">
        {([['What you matched', critique.matches], ['What needs adjustment', critique.adjustments]] as const).map(([title, findings]) => (
          <section key={title}>
            <h3>{title}</h3>
            {findings.length ? <ul>{findings.map(({ observation, evidence }, index) => (
              <li key={index}><strong>{observation}</strong><p>{evidence}</p></li>
            ))}</ul> : <p>{title === 'What you matched' ? 'No clear matches stood out in this comparison.' : 'No major differences stood out.'}</p>}
          </section>
        ))}
      </div>
      {!!critique.actions.length && <section className="critique-next">
        <h3>Try this next</h3>
        <ol>{critique.actions.map(({ action, expected_improvement }, index) => (
          <li key={index}><strong>{action}</strong><p>Expected change · {expected_improvement}</p></li>
        ))}</ol>
      </section>}
      <section className="critique-measures">
        <h3>Measured differences</h3>
        <p>Whole-image measurements. Change is your attempt minus the reference. “pp” means percentage points.</p>
        <table>
          <thead><tr><th scope="col">Measure</th><th scope="col">Reference</th><th scope="col">Your attempt</th><th scope="col">Change</th></tr></thead>
          <tbody>{rows.map(([id, label]) => {
            const ratio = id === 'aspect_ratio'
            const format = (value: number) => ratio ? `${number.format(value)}:1` : percent.format(value)
            return <tr key={id}>
              <th scope="row">{label}</th>
              {(['reference', 'attempt'] as const).map((key) => <td key={key}>
                {!ratio && <meter min={0} max={1} value={measurements[key][id]} aria-label={`${key} ${label}`} />}
                {format(measurements[key][id])}
              </td>)}
              <td>{ratio ? ratioChange.format(measurements.difference[id]) : `${signed.format(measurements.difference[id] * 100)} pp`}</td>
            </tr>
          })}</tbody>
        </table>
        <div className="critique-palettes">
          {([['Reference palette', measurements.reference_palette], ['Your attempt palette', measurements.attempt_palette]] as const).map(([label, palette]) => (
            <div key={label}><p>{label}</p><div className="critique-swatches" role="list" aria-label={label}>
              {palette.map(({ hex, share }) => <span role="listitem" aria-label={`${hex}, ${percent.format(share)}`} key={hex}
                title={`${hex} · ${percent.format(share)}`} style={{ backgroundColor: hex, flexGrow: share }} />)}
            </div></div>
          ))}
        </div>
      </section>
    </div>
  )
}
