import { useEffect, useState } from 'react'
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
  const [reference, setReference] = useState<ReferencePhoto | null>(null)
  const [analysis, setAnalysis] = useState<ReferenceAnalysis | null>(null)

  useEffect(() => {
    function updateStage() {
      setStage(readStage())
    }
    window.addEventListener('hashchange', updateStage)
    return () => window.removeEventListener('hashchange', updateStage)
  }, [])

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
      <main id="workspace" className="workspace" tabIndex={-1}>
        <div hidden={stage.id !== 'analyze'}>
          <ReferencePanel reference={reference} setReference={setReference} result={analysis} setResult={setAnalysis} />
        </div>
        <div hidden={stage.id !== 'reconstruct'}>
          <Reconstruct reference={reference} analysis={analysis} />
        </div>
        {(stage.id === 'capture' || stage.id === 'refine') && (
          <section className="planned-panel" aria-label={`${stage.title} availability`}>
            <p className="small-label">{stage.title}</p>
            <h1>{stage.heading}</h1>
            <p>{stage.description}</p>
            <p>{stage.planned}</p>
          </section>
        )}
      </main>
    </>
  )
}
