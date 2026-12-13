import { stages, type Stage } from '../lib/stages'
import { Icon } from './Icon'

export function StageNavigation({ current, analyzed }: { current: Stage['id']; analyzed: boolean }) {
  return (
    <nav className="stage-nav" aria-label="Photography workflow">
      {stages.map(({ id, title }, index) => {
        const complete = analyzed && id === 'analyze'
        return (
          <a key={id} href={`#${id}`} aria-current={current === id ? 'step' : undefined}
            className={complete ? 'stage-complete' : undefined}
            aria-label={complete ? `${title}, complete` : undefined}>
            <span className="stage-index" aria-hidden="true">{complete ? <Icon name="check" /> : `0${index + 1}`}</span>
            {title}
          </a>
        )
      })}
    </nav>
  )
}
