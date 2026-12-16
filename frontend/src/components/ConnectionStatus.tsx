import { useEffect, useState } from 'react'
import { checkHealth, type Connection } from '../lib/health'

const labels: Record<Connection, string> = {
  checking: 'Connecting…',
  online: 'Connected',
  offline: 'Connection unavailable',
}

export function ConnectionStatus() {
  const [status, setStatus] = useState<Connection>('checking')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const timeout = AbortSignal.timeout(5000)

    void checkHealth(AbortSignal.any([controller.signal, timeout]))
      .then((healthy) => {
        if (!controller.signal.aborted) setStatus(healthy ? 'online' : 'offline')
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus('offline')
      })

    return () => controller.abort()
  }, [attempt])

  return (
    <div className="connection">
      <span className="connection-label" role="status">
        <span className={`status-dot status-dot--${status}`} />
        {labels[status]}
      </span>
      {status === 'offline' && (
        <button className="text-button" type="button" aria-label="Retry connection" onClick={() => {
          setStatus('checking')
          setAttempt((previous) => previous + 1)
        }}>
          Retry
        </button>
      )}
    </div>
  )
}
