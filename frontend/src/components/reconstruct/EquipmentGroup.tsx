import { useId, useState, type FormEvent } from 'react'
import { surfaceNameSuggestion } from '../../lib/surfaceNames'
import { Icon } from '../Icon'
import { equipmentGroups, maxInventoryItems, maxItemQuantity, type EquipmentCategory, type EquipmentItem } from '../../lib/inventory'

export function EquipmentGroup({ category, items, onChange, onPending, showTitle = true }: {
  category: EquipmentCategory
  items: EquipmentItem[]
  onPending: (pending: boolean) => void
  showTitle?: boolean
  onChange: (items: EquipmentItem[]) => void
}) {
  const group = equipmentGroups[category]
  const titleId = useId()
  const [editor, setEditor] = useState<{ id: string | null; name: string } | null>(null)
  const [feedback, setFeedback] = useState('')
  const [error, setError] = useState('')
  const selected = items.filter((item) => item.category === category)

  const suggestion = category === 'background' && editor ? surfaceNameSuggestion(editor.name) : undefined

  function closeEditor() {
    setEditor(null)
    onPending(false)
  }

  function add(item: EquipmentItem) {
    if (items.length >= maxInventoryItems) {
      setError('Remove an item before adding another. This inventory can hold up to 80 entries.')
      return false
    }
    onChange([...items, item])
    setFeedback(`Added ${item.name} to inventory.`)
    setError('')
    return true
  }

  function update(item: EquipmentItem) {
    onChange(items.map((current) => current.id === item.id ? item : current))
    setError('')
  }

  function remove(id: string) {
    onChange(items.filter((item) => item.id !== id))
    if (editor?.id === id) closeEditor()
    setError('')
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor) return
    const name = editor.name.trim()
    if (!name) {
      setError('Enter a name for the item.')
      return
    }
    const existing = selected.find((item) => item.id === editor.id)
    if (existing) update({ ...existing, name })
    else if (!add({ id: crypto.randomUUID(), category, name, quantity: 1 })) return
    if (existing) setFeedback(`Saved ${name}.`)
    closeEditor()
  }

  return (
    <section className="kit-group" aria-labelledby={showTitle ? titleId : undefined} aria-label={showTitle ? undefined : group.title}>
      {showTitle && <h3 id={titleId}>{group.title}</h3>}
      <p className="planning-hint">{group.hint}</p>
      {group.presets.length > 0 && (
        <div className="kit-presets" role="group" aria-label={group.title}>
          {group.presets.map((name) => {
            const id = `${category}:${name}`
            const active = selected.some((item) => item.id === id)
            return (
              <button key={name} type="button" aria-pressed={active}
                onClick={() => active ? remove(id) : add({ id, category, name, quantity: 1 })}>
                <Icon name={active ? 'check' : 'plus'} />{name}
              </button>
            )
          })}
        </div>
      )}
      {selected.length > 0 && (
        <ul className="kit-items">
          {selected.map((item) => {
            const isPreset = group.presets.some((name) => item.id === `${category}:${name}`)
            return (
              <li key={item.id}>
                <span className="kit-item-name">{item.name}</span>
                <div className="kit-item-actions">
                  <div className="kit-quantity" role="group" aria-label={`Quantity for ${item.name}`}>
                    <button type="button" disabled={item.quantity <= 1} aria-label={`Decrease quantity for ${item.name}`}
                      onClick={() => update({ ...item, quantity: item.quantity - 1 })}><Icon name="minus" /></button>
                    <output aria-label={`${item.name} quantity`}>{item.quantity}</output>
                    <button type="button" disabled={item.quantity >= maxItemQuantity} aria-label={`Increase quantity for ${item.name}`}
                      onClick={() => update({ ...item, quantity: item.quantity + 1 })}><Icon name="plus" /></button>
                  </div>
                  {!isPreset && <button className="planning-text-button" type="button" disabled={!!editor} aria-label={`Edit ${item.name}`} onClick={() => {
                    setError('')
                    setEditor({ id: item.id, name: item.name })
                  }}>Edit</button>}
                  <button className="planning-icon-button" type="button" aria-label={`Remove ${item.name}`} onClick={() => remove(item.id)}><Icon name="close" /></button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {editor ? (
        <form className="kit-editor" onSubmit={save}>
          <label>
            <span>{editor.id ? 'Edit item name' : 'Custom item name'}</span>
            <input autoFocus value={editor.name} maxLength={120} onChange={(event) => {
              const name = event.target.value
              setEditor({ ...editor, name })
              onPending(name.trim() !== (selected.find(({ id }) => id === editor.id)?.name ?? ''))
            }} />
          </label>
          <p className="planning-hint">Draft · Press Enter or use the save button to update your inventory.</p>
          {suggestion && <p className="planning-hint">Did you mean “{suggestion}”?</p>}
          <div>
            <button className="planning-outline-button" type="submit">{editor.id ? 'Save edit' : 'Add item'}</button>
            <button className="planning-text-button" type="button" onClick={() => { closeEditor(); setError('') }}>Cancel</button>
          </div>
        </form>
      ) : (
        <button className="planning-text-button kit-add" type="button" aria-label={`Add custom item to ${group.title}`}
          onClick={() => { setError(''); setEditor({ id: null, name: '' }) }}>
          <Icon name="plus" /> Add custom item
        </button>
      )}
      <p className="planning-hint" role="status">{feedback}</p>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
