import { useEffect, useRef, useState, type DragEvent } from 'react'
import { AnalysisResults } from './AnalysisResults'
import { Icon } from './Icon'
import { PhotographPicker } from './PhotographPicker'
import { PhotographViewer } from './PhotographViewer'
import { AnalysisRequestError, analyzePhotograph, maxUploadBytes, previewMediaType, type ReferenceAnalysis, type ReferencePhoto } from '../lib/analysis'
import inspiration from '../assets/last-light.webp'

export function ReferencePanel({ reference, setReference, result, setResult }: {
  reference: ReferencePhoto | null
  setReference: (reference: ReferencePhoto | null) => void
  result: ReferenceAnalysis | null
  setResult: (result: ReferenceAnalysis | null) => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  const selectionAttempt = useRef(0)
  const pending = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [fileError, setFileError] = useState('')
  const [analysisError, setAnalysisError] = useState<{ message: string; needsReplacement: boolean } | null>(null)

  useEffect(() => {
    if (!reference) return
    const title = heading.current
    if (title?.getClientRects().length) {
      title.focus({ preventScroll: true })
      title.scrollIntoView({ block: 'nearest' })
    }
    return () => URL.revokeObjectURL(reference.url)
  }, [reference])

  useEffect(() => () => {
    pending.current?.abort()
    selectionAttempt.current += 1
  }, [])

  function resetAnalysis() {
    pending.current?.abort()
    pending.current = null
    setBusy(false)
    setResult(null)
    setAnalysisError(null)
  }

  async function selectFile(file: File) {
    const attempt = ++selectionAttempt.current
    if (!file.size || file.size > maxUploadBytes) {
      setFileError('Choose a photograph between 1 byte and 12 MiB.')
      return
    }

    let mediaType: string | null
    try {
      mediaType = await previewMediaType(file)
    } catch {
      if (attempt === selectionAttempt.current) {
        setFileError('This file could not be read. Select it again or choose another photograph.')
      }
      return
    }
    if (attempt !== selectionAttempt.current) return
    if (!mediaType) {
      setFileError('This file is not a readable JPEG, PNG, or WebP. Export it in a supported format and try again.')
      return
    }

    const url = URL.createObjectURL(file.slice(0, file.size, mediaType))
    const image = new Image()
    image.src = url
    try {
      await image.decode()
    } catch {
      URL.revokeObjectURL(url)
      if (attempt === selectionAttempt.current) setFileError('This photograph could not be opened. Export it again or choose another file.')
      return
    }
    if (attempt !== selectionAttempt.current) {
      URL.revokeObjectURL(url)
      return
    }
    resetAnalysis()
    setFileError('')
    setReference({ file, url })
  }

  function dropFile(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragging(false)
    if (event.dataTransfer.files.length > 1) {
      selectionAttempt.current += 1
      setFileError('Choose one reference photograph.')
      return
    }
    const selected = event.dataTransfer.files[0]
    if (selected) void selectFile(selected)
  }

  async function runAnalysis() {
    if (!reference || pending.current) return
    const controller = new AbortController()
    const timeout = AbortSignal.timeout(90_000)
    pending.current = controller
    setBusy(true)
    setAnalysisError(null)

    try {
      const data = await analyzePhotograph(reference.file, AbortSignal.any([controller.signal, timeout]))
      if (pending.current === controller) {
        setResult(data)
      }
    } catch (error) {
      if (pending.current !== controller) return
      const message = timeout.aborted
        ? 'Analysis took too long. Try analyzing the photograph again.'
        : error instanceof TypeError
          ? 'Director could not reach the analysis service. Check your connection and try again.'
          : error instanceof Error && !(error instanceof SyntaxError)
            ? error.message
            : 'The analysis response could not be read. Try again.'
      setAnalysisError({ message, needsReplacement: error instanceof AnalysisRequestError && error.needsReplacement })
    } finally {
      if (pending.current === controller) {
        pending.current = null
        setBusy(false)
      }
    }
  }

  const dragHandlers = {
    onDragOver(event: DragEvent<HTMLDivElement>) {
      if (!event.dataTransfer.types.includes('Files')) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
      setDragging(true)
    },
    onDragLeave(event: DragEvent<HTMLDivElement>) {
      if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
        setDragging(false)
      }
    },
    onDrop: dropFile,
  }

  return (
    <>
      {reference ? (
        <>
          <div className="workspace-heading">
            <h1 ref={heading} tabIndex={-1}>Reference analysis</h1>
            <p className="small-label">{result ? 'Analysis complete' : 'Analyze'}</p>
          </div>
          <div className="analysis-layout">
            <div className={`viewer-column${dragging ? ' is-dragging' : ''}`} {...dragHandlers}>
              <PhotographViewer key={reference.url} url={reference.url} filename={reference.file.name}
                onChoose={selectFile}
                onPreviewError={() => setFileError('The browser could not open this preview. Try exporting the photograph again or choose another file.')}
                onRemove={() => {
                  selectionAttempt.current += 1
                  resetAnalysis()
                  setReference(null)
                  setFileError('')
                  requestAnimationFrame(() => document.getElementById('choose-reference')?.focus())
                }} />
              {fileError && <p className="error" role="alert">{fileError}</p>}
            </div>
            <aside className="analysis-notes" aria-label="Analysis notes">
              <span className="visually-hidden" role="status">
                {busy ? 'Photograph analysis in progress.' : result ? 'Photograph analysis complete.' : ''}
              </span>
              {result ? <AnalysisResults result={result} /> : (
                <div className="reading-panel" aria-busy={busy}>
                  <div className={`reading-icon${busy ? ' reading-icon--busy' : ''}`}>
                    <Icon name={busy ? 'light' : 'frame'} />
                  </div>
                  <p className="small-label">{busy ? 'Analysis in progress' : 'Reference study'}</p>
                  <h2>{busy ? 'Reading the photograph' : analysisError ? 'Analysis interrupted' : 'Look closer.'}</h2>
                  <p role={analysisError ? 'alert' : undefined} className={analysisError ? 'error' : undefined}>{busy
                    ? 'Director is measuring the tones and palette, then examining light, framing, and camera perspective.'
                    : analysisError?.message || 'Study the light, composition, and color before planning how to recreate the frame.'}</p>
                  {busy ? (
                    <div className="reading-progress" aria-hidden="true"><span /></div>
                  ) : (
                    <>
                      {analysisError?.needsReplacement ? (
                        <PhotographPicker className="button" onChoose={selectFile}>
                          Choose another photograph <Icon name="arrow" />
                        </PhotographPicker>
                      ) : (
                        <button className="button" type="button" onClick={() => void runAnalysis()}>
                          {analysisError ? 'Retry analysis' : 'Analyze photograph'} <Icon name="arrow" />
                        </button>
                      )}
                      {!analysisError && <p className="privacy-note">Analysis sends a prepared copy to the course AI gateway.</p>}
                    </>
                  )}
                </div>
              )}
            </aside>
          </div>
        </>
      ) : (
        <div className="welcome">
          <figure className="inspiration">
            <img src={inspiration} alt="A warm shaft of light falls across a portrait against a dark studio wall." />
            <figcaption>
              <span>Last light</span>
              <span className="small-label">AI-generated inspiration</span>
            </figcaption>
          </figure>
          <section className="welcome-copy" aria-labelledby="welcome-title">
            <p className="small-label welcome-kicker">The reference studio</p>
            <h1 id="welcome-title">Read the light.</h1>
            <p className="welcome-description">Bring a photograph you want to recreate. Study how the frame was made, from the fall of a shadow to the placement of the camera.</p>
            <div className={`drop-target${dragging ? ' is-dragging' : ''}`} {...dragHandlers}>
              <PhotographPicker id="choose-reference" descriptionId="reference-file-guidance" className="button" onChoose={selectFile}>
                <Icon name="upload" /> Choose photograph
              </PhotographPicker>
              <div className="drop-instructions">
                <p>Or drop a reference here</p>
                <p id="reference-file-guidance" className="file-guidance">JPEG, PNG, or WebP · Up to 12 MiB</p>
              </div>
            </div>
            {fileError && <p className="error" role="alert">{fileError}</p>}
            <ul className="study-topics" aria-label="What Director analyzes">
              <li><Icon name="light" /> Light &amp; shadow</li>
              <li><Icon name="frame" /> Composition</li>
              <li><Icon name="tone" /> Color &amp; tone</li>
            </ul>
          </section>
        </div>
      )}
    </>
  )
}
