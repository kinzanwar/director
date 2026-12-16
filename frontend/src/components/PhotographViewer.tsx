import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'
import { PhotographPicker } from './PhotographPicker'

type Size = { width: number; height: number }
const zoomLevels = [1, 1.5, 2, 3, 4] as const

function PhotoSurface({ url, zoom, grid, onPreviewError }: {
  url: string
  zoom: number
  grid: boolean
  onPreviewError?: () => void
}) {
  const viewport = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<Size>()
  const [imageSize, setImageSize] = useState<Size>()
  const [broken, setBroken] = useState(false)
  const scale = size && imageSize
    ? Math.min(size.width / imageSize.width, size.height / imageSize.height) * zoom
    : 0

  useEffect(() => {
    const node = viewport.current
    if (!node) return
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const node = viewport.current
    if (node) node.scrollTo((node.scrollWidth - node.clientWidth) / 2, (node.scrollHeight - node.clientHeight) / 2)
  }, [scale])

  return (
    <div ref={viewport} className="photo-viewport" tabIndex={zoom > 1 ? 0 : undefined}
      aria-label={zoom > 1 ? 'Zoomed photograph. Scroll to pan.' : undefined}>
      {broken ? <p className="preview-message">Preview unavailable in this browser.</p> : (
        <div className="photo-frame" style={{
          width: imageSize ? imageSize.width * scale : undefined,
          height: imageSize ? imageSize.height * scale : undefined,
        }}>
          <img src={url} alt="Selected reference photograph" draggable={false}
            onLoad={({ currentTarget }) => setImageSize({
              width: currentTarget.naturalWidth, height: currentTarget.naturalHeight,
            })}
            onError={() => { setBroken(true); onPreviewError?.() }} />
          {grid && <span className="thirds-grid" aria-hidden="true"><i /><i /><i /><i /></span>}
        </div>
      )}
    </div>
  )
}

export function PhotographViewer({ url, filename, onChoose, onPreviewError, onRemove }: {
  url: string
  filename: string
  onChoose: (file: File) => void
  onPreviewError: () => void
  onRemove: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const closePreview = useRef<HTMLButtonElement>(null)
  const [zoom, setZoom] = useState(0)
  const [grid, setGrid] = useState(false)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    const preview = dialog.current
    if (expanded && preview && !preview.open) {
      preview.showModal()
      closePreview.current?.focus()
    }
  }, [expanded])

  function toolbar(inDialog: boolean) {
    return (
      <div className="viewer-toolbar" role="group" aria-label="Photograph viewing controls">
        <button type="button" onClick={() => setZoom(0)} aria-pressed={zoom === 0} title="Fit photograph to viewer">Fit</button>
        <span className="toolbar-divider" />
        <button type="button" aria-label="Zoom out" title="Zoom out" disabled={zoom === 0}
          onClick={() => setZoom(zoom - 1)}><Icon name="minus" /></button>
        <output aria-label="Zoom relative to fit">{zoomLevels[zoom] * 100}%</output>
        <button type="button" aria-label="Zoom in" title="Zoom in" disabled={zoom === zoomLevels.length - 1}
          onClick={() => setZoom(zoom + 1)}><Icon name="plus" /></button>
        <span className="toolbar-divider" />
        <button type="button" aria-pressed={grid} onClick={() => setGrid(!grid)}
          aria-label="Rule-of-thirds grid" title="Rule-of-thirds grid"><Icon name="grid" /></button>
        {inDialog ? (
          <button ref={closePreview} type="button" aria-label="Close expanded preview" onClick={() => dialog.current?.close()}>
            <Icon name="close" />
          </button>
        ) : (
          <button type="button" aria-label="Expand preview" title="Expand preview" onClick={() => {
            setExpanded(true)
          }}><Icon name="expand" /></button>
        )}
      </div>
    )
  }

  return (
    <section className="viewer" aria-label="Reference viewer">
      <header className="viewer-header">
        <span className="viewer-filename" title={filename}><Icon name="frame" />{filename}</span>
        <div className="viewer-file-actions">
          <PhotographPicker className="replace-picker" onChoose={onChoose}><Icon name="replace" /> Replace</PhotographPicker>
          <button type="button" onClick={onRemove} aria-label="Remove photograph" title="Remove photograph"><Icon name="close" /></button>
        </div>
      </header>
      <PhotoSurface url={url} zoom={zoomLevels[zoom]} grid={grid} onPreviewError={onPreviewError} />
      <footer className="viewer-footer">{toolbar(false)}</footer>
      <dialog ref={dialog} className="viewer-dialog" aria-label="Expanded photograph preview" onClose={() => setExpanded(false)}>
        {expanded && <PhotoSurface url={url} zoom={zoomLevels[zoom]} grid={grid} />}
        <footer className="viewer-footer">{toolbar(true)}</footer>
      </dialog>
    </section>
  )
}
