import type { Estimate, ReferenceAnalysis } from '../lib/analysis'
import { Icon } from './Icon'

const percent = new Intl.NumberFormat(undefined, { style: 'percent' })
const dimensions = new Intl.NumberFormat()

function InferenceNote({ title, estimate }: { title: string; estimate: Estimate }) {
  return (
    <div className="inference-note">
      <dt>{title}<span className="confidence">{estimate.confidence} confidence</span></dt>
      <dd>{estimate.assessment}</dd>
      <dd className="evidence">{estimate.evidence}</dd>
    </div>
  )
}

export function AnalysisResults({ result }: { result: ReferenceAnalysis }) {
  const { observations, inferences, measurements } = result
  const { luminance } = measurements
  const peak = Math.max(...luminance.histogram)
  const tones = [
    { label: 'Shadows', share: luminance.shadows, className: 'tone-shadow' },
    { label: 'Midtones', share: luminance.midtones, className: 'tone-mid' },
    { label: 'Highlights', share: luminance.highlights, className: 'tone-light' },
  ]

  return (
    <div className="results">
      <header className="results-header">
        <h2>Frame study</h2>
        <p>{dimensions.format(measurements.width)} × {dimensions.format(measurements.height)} px</p>
      </header>
      <a className="reconstruct-link" href="#reconstruct">Continue to Reconstruct <Icon name="arrow" /></a>
      <div className="study-index" role="group" aria-label="Jump to analysis section">
        {[['palette-study', 'Measurements'], ['observations-study', 'Observations'], ['setup-study', 'Setup']].map(([id, label]) => (
          <button key={id} type="button" onClick={() => document.getElementById(id)?.focus()}>{label}</button>
        ))}
      </div>
      <section id="palette-study" className="analysis-section" tabIndex={-1} aria-labelledby="measurements-title">
        <div className="section-heading">
          <h3 id="measurements-title">Palette &amp; tone</h3><span className="small-label">Measured</span>
        </div>
        <ul className="swatches" aria-label="Dominant colors">
          {measurements.palette.map(({ hex, share }, index) => (
            <li key={`${hex}-${index}`}>
              <span className="swatch-color" style={{ backgroundColor: hex }} />
              <span>{hex}</span>
              <span className="swatch-share">{percent.format(share)}</span>
            </li>
          ))}
        </ul>
        <figure className="histogram">
          <figcaption>Luminance distribution</figcaption>
          <div className="histogram-bars" aria-hidden="true">
            {luminance.histogram.map((share, index) => (
              <span key={index} style={{ height: `${peak > 0 ? share / peak * 100 : 0}%` }} />
            ))}
          </div>
          <dl className="tone-legend">
            {tones.map(({ label, share, className }) => (
              <div key={label}><dt><i className={className} />{label}</dt><dd>{percent.format(share)}</dd></div>
            ))}
          </dl>
        </figure>
        <dl className="measurement-meta">
          <div><dt>Mean luminance</dt><dd>{percent.format(luminance.mean)}</dd></div>
          <div><dt>Tonal contrast</dt><dd>{percent.format(luminance.contrast)}</dd></div>
        </dl>
      </section>
      <section id="observations-study" className="analysis-section" tabIndex={-1} aria-labelledby="observations-title">
        <div className="section-heading">
          <h3 id="observations-title">Inside the frame</h3><span className="small-label">AI observations</span>
        </div>
        <div className="lighting-notes">
          <Icon name="light" />
          <dl>
            <div><dt>Light</dt><dd>{observations.lighting}</dd></div>
            <div><dt>Shadow</dt><dd>{observations.shadows}</dd></div>
          </dl>
        </div>
        <dl className="observation-grid">
          <div><dt>Composition</dt><dd>{observations.composition}</dd></div>
          <div><dt>Background</dt><dd>{observations.background}</dd></div>
          <div><dt>Color temperature</dt><dd>{observations.color_temperature}</dd></div>
          <div><dt>Photographic aesthetic</dt><dd>{observations.aesthetic}</dd></div>
        </dl>
      </section>
      <section id="setup-study" className="analysis-section" tabIndex={-1} aria-labelledby="inferences-title">
        <div className="section-heading">
          <h3 id="inferences-title">Behind the frame</h3><span className="small-label">AI estimates</span>
        </div>
        <dl className="inference-list">
          <InferenceNote title="Light direction" estimate={inferences.light_direction} />
          <InferenceNote title="Light softness" estimate={inferences.light_softness} />
          <InferenceNote title="Camera perspective" estimate={inferences.camera_perspective} />
        </dl>
      </section>
    </div>
  )
}
