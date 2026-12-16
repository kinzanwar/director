import type { ReactNode } from 'react'
import { filePickerTypes } from '../lib/analysis'

export function PhotographPicker({ id, descriptionId, className, onChoose, children }: {
  id?: string
  descriptionId?: string
  className: string
  onChoose: (file: File) => void
  children: ReactNode
}) {
  return (
    <label className={`photograph-picker ${className}`}>
      <span>{children}</span>
      <input id={id} aria-describedby={descriptionId} type="file" accept={filePickerTypes} onChange={({ currentTarget }) => {
        const file = currentTarget.files?.[0]
        currentTarget.value = ''
        if (file) onChoose(file)
      }} />
    </label>
  )
}
