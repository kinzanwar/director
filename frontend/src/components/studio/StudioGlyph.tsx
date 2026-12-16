import { architecturalForms, type ArchitecturalForm } from './architecturalForms'
import { surfaceNameSuggestion } from '../../lib/surfaceNames'
import type { Inventory } from '../../lib/inventory'
import type { SceneObject } from '../../lib/setup'

export type Glyph = ArchitecturalForm | 'phone' | 'camera' | 'person' | 'pet' | 'product' | 'window' | 'softbox' | 'ring'
  | 'led' | 'flash' | 'lamp' | 'diffuser' | 'reflector' | 'umbrella' | 'backdrop' | 'surface' | 'stand' | 'prop' | 'light' | 'table' | 'basket' | 'curtain' | 'cat' | 'dog' | 'chair'

export function objectGlyph(object: SceneObject, inventory: Inventory, objects: readonly SceneObject[] = []): Glyph {
  const item = inventory.equipment.items.find(({ id }) => id === object.item_id)
  const name = `${item?.name ?? ''} ${object.label}`.toLowerCase()
  if (object.source === 'ambient') return 'daylight'
  if (object.form && object.form in architecturalForms &&
    ['subject', 'prop', 'background', 'support'].includes(object.category)) return object.form
  if (object.appearance && (
    (object.category === 'subject' && ['cat', 'dog', 'person', 'product'].includes(object.appearance))
    || (object.category === 'background' && object.appearance === 'table')
    || (object.category === 'prop' && object.appearance === 'basket')
    || (object.category === 'modifier' && object.appearance === 'curtain')
  )) return object.appearance
  switch (object.category) {
    case 'camera': return inventory.equipment.camera_type === 'smartphone' ? 'phone' : 'camera'
    case 'subject':
      if (/group|team|crowd/.test(name)) return 'group'
      if (/seated|sitting person/.test(name)) return 'seated'
      if (/bottle|perfume/.test(name)) return 'bottle'
      if (/plate|dish|food/.test(name)) return 'plate'
      if (/mountain|landscape|dune|tree/.test(name)) return 'terrain'
      if (/facade|building|structure|architecture/.test(name)) return 'block'
      if (/\bcat\b/.test(name)) return 'cat'
      if (/\bdog\b/.test(name)) return 'dog'
      if (inventory.environment.subject_type === 'animal') return 'pet'
      if (inventory.environment.subject_type === 'object' || inventory.environment.subject_type === 'food') return 'product'
      return inventory.environment.subject_type === 'person' || /portrait|person|model|human/.test(name) ? 'person' : 'block'
    case 'window': return 'window'
    case 'light':
      if (/ring/.test(name)) return 'ring'
      if (/flash|strobe/.test(name)) return 'flash'
      if (/led|panel/.test(name)) return 'led'
      if (/lamp/.test(name)) return 'lamp'
      return 'light'
    case 'modifier':
      if (/curtain|drape/.test(name)) return 'curtain'
      if (/soft.?box/.test(name)) return 'softbox'
      if (/umbrella/.test(name)) return 'umbrella'
      if (/reflect|bounce/.test(name)) return 'reflector'
      return 'diffuser'
    case 'background': {
      if (objects.some(({ relation }) => relation?.kind === 'on' && relation.parent_id === object.id)) {
        return /\btable\b/.test(surfaceNameSuggestion(name) ?? name) ? 'table' : 'surface'
      }
      const surfaceName = surfaceNameSuggestion(name) ?? name
      return /hill|terrain|tree|rock|ground|landscape/.test(surfaceName) ? 'terrain' : /wall|facade/.test(surfaceName) ? 'plane' : /chair|stool/.test(surfaceName) ? 'chair' : /table\b/.test(surfaceName) ? 'table' : /backdrop|fabric|curtain|paper/.test(surfaceName) ? 'backdrop' : 'surface'
    }
    case 'support': return 'stand'
    case 'prop': return /basket/.test(name) ? 'basket' : /chair|stool/.test(name) ? 'chair' : /bottle|perfume/.test(name) ? 'bottle' : /plate|dish/.test(name) ? 'plate' : /bowl|container|planter/.test(name) ? 'vessel' : 'block'
  }
}

export function StudioGlyph({ kind, materials }: { kind: Glyph; materials: string }) {
  const body = '#42463e'
  const deep = '#232820'
  const edge = '#a8ae96'
  const glass = '#80959a'
  const amber = '#d9bc79'
  const cream = '#e4d9bd'
  return <g className="studio-symbol" stroke={edge} strokeWidth="1.2" strokeLinejoin="round" strokeLinecap="round">
    {kind in architecturalForms && (
      <g fill={`url(#${materials}-metal)`}>
        {kind === 'group' ? [-12, 0, 12].map((x) => <g key={x}><ellipse cx={x} cy="3" rx="6" ry="11" /><circle cx={x} cy="-5" r="4" fill="#b9aa8d" /></g>)
          : kind === 'seated' ? <><rect x="-10" y="-8" width="20" height="21" rx="3" /><ellipse cy="-3" rx="7" ry="9" fill="#b9aa8d" /></>
          : kind === 'bottle' ? <><rect x="-10" y="-11" width="20" height="24" rx="3" /><rect x="-5" y="-13" width="10" height="10" rx="2" fill="#b9aa8d" /></>
          : kind === 'plane' ? <path d="M-25-3h50v6h-50z" />
          : kind === 'terrain' ? <path d="M-23 8l5-17 18-6 20 7 4 16-18 7z" />
          : kind === 'block' || kind === 'tapered' ? <rect x="-17" y="-10" width="34" height="20" rx={kind === 'tapered' ? '5' : '2'} />
          : <><ellipse rx={kind === 'daylight' ? 9 : 17} ry={kind === 'daylight' ? 9 : 12} fill={kind === 'daylight' ? '#bdaf7d' : undefined} />
              {(kind === 'plate' || kind === 'vessel') && <ellipse rx="13" ry="8" fill="#827e68" />}</>}
      </g>
    )}
    {kind === 'chair' && <>
      <rect x="-15" y="-13" width="30" height="29" rx="3" fill={`url(#${materials}-wood)`} />
      <path d="M-13-14h26M-13-10h26M-12 13v5m24-5v5" stroke="#c5a77e" strokeWidth="2"/>
    </>}
    {kind === 'table' && <>
      <rect x="-25" y="-17" width="50" height="36" rx="5" fill="#372319" stroke="#3e2a1f"/>
      <path d="M-23 16v4m46-4v4M-23-13v-4m46 4v-4" stroke="#402a20" strokeWidth="4"/>
      <rect x="-25" y="-20" width="50" height="34" rx="4" fill={`url(#${materials}-wood)`} stroke="#b79465"/>
      <path d="M-22-11q12-1 23 0t20 0M-22-3q7 2 18 0t25 0M-22 6q11-2 20 0t23-1" stroke="#60422b" strokeWidth=".55" opacity=".65"/>
      <path d="M-20-18H19" stroke="#dac29b" strokeWidth=".65" opacity=".75"/>
    </>}
    {kind === 'basket' && <>
      <ellipse cx="0" cy="4" rx="22" ry="14" fill="#4f4436" stroke="#44392c"/>
      <path d="M-20-4q-8-4-8 3t7 4m41-7q8-4 8 3t-7 4" stroke="#c5a77e" strokeWidth="2.2" fill="none"/>
      <ellipse cx="0" cy="0" rx="22" ry="15" fill={`url(#${materials}-cloth)`} stroke="#d7c2a2" strokeWidth="1.2"/>
      <ellipse cx="0" cy="-.5" rx="17.5" ry="11" fill="#877862" stroke="#554a3b"/>
      <ellipse cx="0" cy="1" rx="14" ry="8" fill="#9d8b71" stroke="#625340" strokeWidth=".5"/>
      <ellipse cx="0" cy="0" rx="20.2" ry="13.4" fill="none" stroke="#705c47" strokeDasharray=".8 1.1" strokeWidth=".7"/>
    </>}
    {kind === 'curtain' && <>
      <path d="M-26 0q4 4 9 0t9 0t9 0t9 0t9 0t7 0v8q-3 3-7 0t-9 0t-9 0t-9 0t-9 0t-9 0z" fill={`url(#${materials}-cloth)`} stroke="#d4c1a0"/>
      <path d="M-20 1v7m9-8v7m9-7v8m9-7v7m9-7v7" stroke="#695a46" opacity=".7" />
    </>}
    {(kind === 'cat' || kind === 'dog') && <>
      <path d="M7 9q15 8 17-2 1-4-3-4" fill="none" stroke="#7c543b" strokeWidth="3.5"/>
      <ellipse cx="3" cy="5" rx="12" ry="8.8" fill={`url(#${materials}-fur)`} stroke="#69462f"/>
      <path d="M-1 9q5 4 11 0M4 1l2 4m2-6 1 4" fill="none" stroke="#925f3c" strokeWidth=".8"/>
      {kind === 'cat' ? <path d="M-13-8l-2-10 9 5 8-5v10q4 5 0 9-6 6-13 0-4-3-2-9z" fill="#d4a47a" stroke="#6c4a34"/>
        : <path d="M-13-10q2-7 6-4 8-3 10 4l-1 7-6 5-9-5z" fill="#d4a47a" stroke="#6c4a34"/>}
      {kind === 'cat' && <path d="m-13-14 4 3-3 2zm13 0-4 3 4 2z" fill="#997052" stroke="none"/>}
      <path d="M-10-5h1m6 0h1m-5 3h2m-8-1-4-2m5 4-5 1m17-2 5-2" stroke="#4d3323" strokeWidth="1.05"/>
      <ellipse cx="-4" cy="8" rx="3" ry="1.5" fill="#d4a47a" stroke="#815b43" strokeWidth=".6"/>
    </>}
    {kind === 'camera' && <>
      <path d="M-20 1h8l4-5H7l5 5h6l4 4v13h-42z" fill="#151916" stroke="#20251e" strokeWidth="2" transform="translate(0 2)"/>
      <path d="M-20 1h8l4-5H7l5 5h6l4 4v13h-42z" fill={`url(#${materials}-metal)`} />
      <circle cx="-14" cy="8" r="3" fill="#1c211d"/><circle cx="14" cy="9" r="4" fill="#222621" /><path d="M12 9h4m-2-2v4" />
      <path d="M-8 3v-13l3-4H5l3 4V3z" fill={deep} />
      <path d="M-9-9H9v4H-9z" fill={glass} /><path d="M-16 6h4m25 0h4m-30 8h26" opacity=".65" />
      <rect x="12" y="-2" width="6" height="3" rx="1" fill={cream} />
    </>}
    {kind === 'phone' && <>
      <rect x="-10" y="-16" width="20" height="32" rx="4" fill={body} />
      <rect x="-7" y="-12" width="14" height="23" rx="2" fill={deep} />
      <rect x="-6" y="-11" width="9" height="9" rx="2" fill="#58625c"/>
      <circle cx="-3.6" cy="-8.5" r="1.7" fill="#adc1b9"/><circle cx="-.1" cy="-5.2" r="1.7" fill="#789d9a"/><path d="M-3 13h6" />
      <path d="M-4-2h8M0-5v6" stroke={glass} opacity=".65" />
    </>}
    {kind === 'person' && <>
      <path d="M-21 13q2-11 13-12h16q11 1 13 12l-5 5h-32z" fill={`url(#${materials}-metal)`} />
      <path d="M-15 9q4-4 8-4l7 8 7-8q5 0 8 4" fill="none" stroke="#b7b9a2" strokeWidth="1"/>
      <ellipse cx="0" cy="-5" rx="9" ry="11" fill={cream} />
      <path d="M-8-5q-3-10 8-12 10 1 9 10l-4-3-8 2z" fill={deep} />
      <path d="M-3-3h1m4 0h1m-5 6q2 1 4 0" stroke={deep} />
    </>}
    {kind === 'pet' && <>
      <path d="M0 10q13 11 19 1" stroke={cream} strokeWidth="3" fill="none" />
      <ellipse cx="0" cy="6" rx="11" ry="12" fill={body} />
      <path d="M-9-7-13-17l9 5h8l8-5-3 10q3 11-9 12-12-1-9-12z" fill={cream} />
      <path d="M-4-5h1m6 0h1m-5 4h2" stroke={deep} />
    </>}
    {kind === 'product' && <>
      <path d="m-17-6 15-10 18 8v17l-17 9-16-9z" fill={body} />
      <path d="m-17-6 16 8 17-10M-1 2v16m-9-28L7-2v6" fill="none" />
      <path d="m-13 2 7 4v5l-7-4z" fill={cream} />
    </>}
    {kind === 'window' && <>
      <path d="M-26 0h52" stroke={deep} strokeWidth="11" />
      <rect x="-26" y="-3.5" width="52" height="7" fill="#455f64" stroke={glass} />
      <path d="M-24 0h48M0-3.5v7m-14-8-5-7M0-5v-9M14-4l5-7" fill="none" stroke="#bdc9bd" />
    </>}
    {kind === 'softbox' && <>
      <path d="m-21-12 42 0-10 20h-22z" fill={body} /><path d="M-21-12h42v5h-42z" fill={cream} />
      <path d="M-14-7-7 5m21-12L7 5M0 8v7m-7 3 7-3 7 3" fill="none" />
    </>}
    {kind === 'ring' && <>
      <circle cx="0" cy="-3" r="15" fill={deep} stroke={amber} strokeWidth="4" />
      <circle cx="0" cy="-3" r="9" fill="none" /><path d="M0 12v6m-6 2 6-2 6 2" />
    </>}
    {kind === 'led' && <>
      <rect x="-19" y="-12" width="38" height="16" rx="2" fill={body} />
      <rect x="-16" y="-10" width="32" height="8" rx="1" fill={amber} />
      <path d="M-11-9v5m7-5v5m7-5v5m7-5v5M0 4v10m-9 4 9-4 9 4" stroke={edge} />
    </>}
    {kind === 'flash' && <>
      <path d="M-10-14h20v17H6v13H-6V3h-4z" fill={body} />
      <rect x="-8" y="-12" width="16" height="5" fill={cream} /><path d="M-4 8h8" />
    </>}
    {kind === 'lamp' && <>
      <path d="M-16-13h32L9 3H-9z" fill={amber} /><path d="M-12-9h24M0 3v10" />
      <ellipse cx="0" cy="15" rx="9" ry="3" fill={body} />
    </>}
    {kind === 'light' && <>
      <path d="M-13-12q13-7 26 0v7l-5 7H-8l-5-7z" fill={body} />
      <path d="M-11-11q11-5 22 0" fill="none" stroke={amber} strokeWidth="3" /><path d="M0 2v13m-8 3 8-3 8 3" />
    </>}
    {kind === 'umbrella' && <>
      <path d="M-21-3q4-15 21-16 17 1 21 16-5-4-10 0Q5-7 0-3q-5-4-11 0-5-4-10 0z" fill={cream} />
      <path d="M-11-4q3-10 11-15 8 5 11 15M0-18v32q1 5 7 2" fill="none" stroke={body} />
    </>}
    {kind === 'reflector' && <>
      <ellipse cx="0" cy="0" rx="19" ry="12" fill={cream} />
      <ellipse cx="0" cy="0" rx="15" ry="9" fill="none" stroke={body} strokeDasharray="3 2" />
      <path d="M-6 4 6-4m-2 8 6-4" stroke={body} />
    </>}
    {kind === 'diffuser' && <>
      <path d="m-19-10 38 0-4 18h-30z" fill="#adad96" />
      <path d="m-12 5 13-13m-4 13 13-13m-4 13 11-11M0 8v7" stroke={body} />
    </>}
    {kind === 'backdrop' && <>
      <path d="M-24-7Q0 3 24-7v8Q0 12-24 1z" fill={body} />
      <path d="M-24-9v14m48-14V5M-17-2Q0 4 17-2" fill="none" />
    </>}
    {kind === 'surface' && <>
      <path d="M-18-12h36v24h-36z" fill={body} /><path d="M-15-6h30m-30 6h30m-30 6h30" opacity=".6" />
    </>}
    {kind === 'stand' && <>
      <path d="M0 0V-17M0 0l-15 12M0 0l15 12" strokeWidth="3" />
      <circle cx="0" cy="0" r="5" fill={body} /><path d="M-3 0h6" />
    </>}
    {kind === 'prop' && <>
      <path d="m-13-5 7-6h13l6 6-4 18H-9z" fill={body} /><ellipse cx="0" cy="-5" rx="13" ry="4" fill={deep} />
      <path d="M-5 1v6m5-6v8m5-8v6" />
    </>}
  </g>
}
