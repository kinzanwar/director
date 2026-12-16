import { useEffect, useRef, useState } from 'react'
import { Refine } from './components/Refine'
import { Capture } from './components/Capture'
import { emptyInventory, type Inventory } from './lib/inventory'
import type { PhotographySetup } from './lib/setup'
import { ConnectionStatus } from './components/ConnectionStatus'
import { Reconstruct } from './components/Reconstruct'
import type { ReferenceAnalysis, ReferencePhoto } from './lib/analysis'
import { ReferencePanel } from './components/ReferencePanel'
import { StageNavigation } from './components/StageNavigation'
import { stages } from './lib/stages'

function readStage() {
  return stages.find(({ id }) => window.location.hash === `#${id}`) ?? stages[0]
}

export function App() {
  const [stage, setStage] = useState(readStage)
  const previousStage = useRef(stage.id)
  const workspace = useRef<HTMLElement>(null)
  const [reference, setReference] = useState<ReferencePhoto | null>(null)
  const [analysis, setAnalysis] = useState<ReferenceAnalysis | null>(null)

  const [inventory, setInventory] = useState<Inventory>(emptyInventory)
  const [reconstructView, setReconstructView] = useState<'inventory' | 'setup'>('inventory')
  const [generated, setGenerated] = useState<{
    reference: ReferencePhoto; analysis: ReferenceAnalysis; inventory: Inventory; setup: PhotographySetup; revision: number
  }>()
  const current = generated?.reference === reference && generated?.analysis === analysis && generated?.inventory === inventory
    ? generated : undefined

  useEffect(() => {
    function updateStage() {
      setStage(readStage())
    }
    window.addEventListener('hashchange', updateStage)
    return () => window.removeEventListener('hashchange', updateStage)
  }, [])

  useEffect(() => {
    if (previousStage.current === stage.id) return
    previousStage.current = stage.id
    // Hidden native modals still block interaction with the destination stage.
    workspace.current?.querySelectorAll<HTMLDialogElement>(':scope > div[hidden] dialog[open]')
      .forEach((dialog) => dialog.close())
    const heading = workspace.current?.querySelector<HTMLHeadingElement>(':scope > div:not([hidden]) h1')
    if (heading) {
      heading.tabIndex = -1
      heading.focus({ preventScroll: true })
      window.scrollTo(0, 0)
    }
  }, [stage.id])

  return (
    <>
      <a className="skip-link" href="#workspace" onClick={(event) => {
        event.preventDefault()
        document.getElementById('workspace')?.focus()
      }}>Skip to workspace</a>
      <header className="site-header">
        <div className="header-inner">
          <a className="wordmark" href="#analyze" aria-label="Director home">director.</a>
          <StageNavigation current={stage.id} analyzed={analysis !== null} />
          <ConnectionStatus />
        </div>
      </header>
      <main ref={workspace} id="workspace" className="workspace" tabIndex={-1}>
        <div hidden={stage.id !== 'analyze'}>
          <ReferencePanel reference={reference} setReference={setReference} result={analysis} setResult={setAnalysis} />
        </div>
        <div hidden={stage.id !== 'reconstruct'}>
          <Reconstruct reference={reference} analysis={analysis} inventory={inventory} setInventory={setInventory}
            setup={current?.setup ?? null} view={reconstructView} setView={setReconstructView}
            onGenerated={(setup) => {
              if (reference && analysis) setGenerated((previous) => ({
                reference, analysis, inventory, setup, revision: (previous?.revision ?? 0) + 1,
              }))
            }} />
        </div>
        <div hidden={stage.id !== 'capture'}>
          <Capture key={current?.revision ?? 'empty'} setup={current?.setup ?? null} reference={reference}
            analysis={analysis} inventory={inventory} onOpenStudio={() => setReconstructView('setup')} />
        </div>
        <div hidden={stage.id !== 'refine'}>
          <Refine key={reference?.url ?? 'empty'} reference={reference}
            context={current ? { setup: current.setup, inventory } : null} />
        </div>
      </main>
    </>
  )
}
