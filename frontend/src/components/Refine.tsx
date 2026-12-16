import { useEffect, useRef, useState, type DragEvent } from 'react'
import { maxUploadBytes, previewMediaType, type ReferencePhoto } from '../lib/analysis'
import type { ComparisonResult, CritiqueContext } from '../lib/critique'
import { AttemptProgress } from './refine/AttemptProgress'
import { CritiquePanel } from './refine/CritiquePanel'
import { Icon } from './Icon'
import comparisonExample from '../assets/last-light.webp'
import { PhotographPicker } from './PhotographPicker'
import { Comparison, initialComparison, type ComparisonView } from './refine/Comparison'

type PhotoAttempt = ReferencePhoto & { id: number; result?: ComparisonResult }
const attemptLabel = (id: number) => `Attempt ${String(id).padStart(2, '0')}`

export function Refine({ reference, context }: { reference: ReferencePhoto | null; context: CritiqueContext | null }) {
  const [history, setHistory] = useState<{ attempts: PhotoAttempt[]; selected: number | null }>({ attempts: [], selected: null })
  const attempt = history.attempts.find(({ id }) => id === history.selected)
  const nextAttempt = useRef(1)
  const [view, setView] = useState(initialComparison)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const selection = useRef(0)
  const attemptUrls = useRef(new Set<string>())
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const preview = dialog.current
    if (expanded && preview && !preview.open) preview.showModal()
  }, [expanded])

  useEffect(() => () => {
    selection.current += 1
    attemptUrls.current.forEach((url) => URL.revokeObjectURL(url))
    attemptUrls.current.clear()
  }, [])

  if (!reference) return (
    <section className="refine-intro" aria-labelledby="refine-title">
      <header className="refine-intro-heading">
        <div>
          <p className="small-label">Refine</p>
          <h1 id="refine-title">Refine your shot.</h1>
        </div>
        <div className="refine-intro-action">
          <p>Add a reference photograph to start a comparison.</p>
          <a className="button" href="#analyze">Go to Analyze <Icon name="arrow" /></a>
        </div>
      </header>
      <figure className="refine-example">
        <figcaption><span>Tonal comparison</span><span className="small-label">Illustrative example</span></figcaption>
        <div className="refine-example-pair">
          <div><img src={comparisonExample} alt="Illustrative portrait with softly lifted shadows" /><span>Lifted shadows</span></div>
          <div><img src={comparisonExample} alt="The same illustrative portrait with deeper shadows and stronger contrast" /><span>Deeper shadows</span></div>
        </div>
      </figure>
    </section>
  )

  async function select(file: File) {
    const ticket = selection.current
    setError('')
    if (!file.size || file.size > maxUploadBytes) {
      setError('Choose a photograph between 1 byte and 12 MiB.')
      return
    }
    setLoading((pending) => pending + 1)
    let url: string | undefined
    let adopted = false
    try {
      const type = await previewMediaType(file)
      if (ticket !== selection.current) return
      if (!type) {
        setError('Export the attempt as a JPEG, PNG, or WebP and try again.')
        return
      }
      url = URL.createObjectURL(file.slice(0, file.size, type))
      const image = new Image()
      image.src = url
      await image.decode()
      if (ticket !== selection.current) return
      attemptUrls.current.add(url)
      adopted = true
      const added = { id: nextAttempt.current++, file, url }
      setHistory(({ attempts }) => ({ attempts: [...attempts, added], selected: added.id }))
    } catch {
      if (ticket === selection.current) setError('The browser could not open this attempt. Export it again or choose another file.')
    } finally {
      if (url && !adopted) URL.revokeObjectURL(url)
      if (ticket === selection.current) setLoading((pending) => pending - 1)
    }
  }

  function remove(removed: PhotoAttempt) {
    URL.revokeObjectURL(removed.url)
    attemptUrls.current.delete(removed.url)
    setHistory(({ attempts, selected }) => {
      const index = attempts.findIndex(({ id }) => id === removed.id)
      const remaining = attempts.filter(({ id }) => id !== removed.id)
      return { attempts: remaining, selected: selected === removed.id
        ? (remaining[index] ?? remaining[index - 1])?.id ?? null : selected }
    })
    requestAnimationFrame(() => {
      const target = document.querySelector<HTMLButtonElement>('.attempt-select[aria-pressed="true"]')
        ?? document.getElementById('choose-attempt')
      target?.focus()
    })
  }

  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragging(false)
    const { files } = event.dataTransfer
    if (files.length > 1) {
      setError('Drop one attempt photograph at a time.')
    } else if (files[0]) {
      void select(files[0])
    }
  }

  function update(patch: Partial<ComparisonView>) {
    setView((previous) => ({ ...previous, ...patch }))
  }

  return (
    <section className="refine" aria-labelledby="refine-title">
      <header className="refine-heading">
        <div><p className="small-label">Refine</p><h1 id="refine-title">Refine your shot.</h1></div>
      </header>
      <div className={`refine-work${dragging ? ' is-dragging' : ''}`}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes('Files')) return
          event.preventDefault()
          event.dataTransfer.dropEffect = 'copy'
          setDragging(true)
        }}
        onDragLeave={(event) => {
          if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false)
        }}
        onDrop={drop}>
        {attempt ? (
          <>
            <div className="refine-attempt-bar">
              <p><strong>{attemptLabel(attempt.id)}</strong><span title={attempt.file.name}>{attempt.file.name}</span></p>
              <div>
                <PhotographPicker className="button" onChoose={select}><Icon name="plus" /> Add attempt</PhotographPicker>
              </div>
            </div>
            <Comparison reference={reference} attempt={attempt} view={view} update={update}
              onExpand={() => { setExpanded(true) }} />
            <ul className="attempt-filmstrip" aria-label="Attempt history">
              {history.attempts.map((entry) => (
                <li key={entry.id}>
                  <button className="attempt-select" type="button" aria-pressed={entry.id === attempt.id}
                    onClick={() => setHistory((previous) => ({ ...previous, selected: entry.id }))}>
                    <img src={entry.url} alt="" loading="lazy" /><span>{attemptLabel(entry.id)}</span>
                  </button>
                  <button className="attempt-remove" type="button" aria-label={`Remove ${attemptLabel(entry.id).toLowerCase()}`}
                    onClick={() => remove(entry)}><Icon name="close" /></button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <div className="refine-start">
            <figure><img src={reference.url} alt="Reference photograph" /><figcaption>Reference</figcaption></figure>
            <div className="refine-drop">
              <h2>Compare your first frame.</h2>
              <p>Drop your attempt here, or choose a file.</p>
              <PhotographPicker className="button" id="choose-attempt" descriptionId="attempt-file-guidance" onChoose={select}><Icon name="upload" /> Choose attempt</PhotographPicker>
              <p id="attempt-file-guidance" className="file-guidance">JPEG, PNG, or WebP · Up to 12 MiB</p>
            </div>
          </div>
        )}
        {loading > 0 && <p className="refine-status" role="status">Opening attempt…</p>}
        {error && <p className="error refine-status" role="alert">{error}</p>}
      </div>
      {attempt?.result && <AttemptProgress key={attempt.id} reference={reference}
        current={{ ...attempt, label: attemptLabel(attempt.id), result: attempt.result }}
        earlier={history.attempts.flatMap((entry) => entry.id < attempt.id && entry.result
          ? [{ ...entry, label: attemptLabel(entry.id), result: entry.result }] : [])} />}
      {history.attempts.map((entry) => (
        <div key={entry.id} hidden={entry.id !== attempt?.id}>
          <CritiquePanel reference={reference.file} attempt={entry.file} context={context} result={entry.result}
            onResult={(result) => setHistory((previous) => ({
              ...previous,
              attempts: previous.attempts.map((candidate) => candidate.id === entry.id ? { ...candidate, result } : candidate),
            }))} />
        </div>
      ))}
      <dialog ref={dialog} className="refine-dialog" aria-label="Expanded photograph comparison" onClose={() => setExpanded(false)}>
        {expanded && attempt && <Comparison reference={reference} attempt={attempt} view={view} update={update}
          onClose={() => dialog.current?.close()} />}
      </dialog>
    </section>
  )
}
