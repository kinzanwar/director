import { architecturalForms, type ArchitecturalForm } from './architecturalForms'
import type { Scene, SceneObject } from '../../lib/setup'
import { localPoint, type Point3 } from './projection'
import type { Glyph } from './StudioGlyph'

export type Face = { vertices: Point3[]; color: string }
type Facets = { width: number; depth: number; height: number; deck: number }
const shapes: Partial<Record<Glyph, [number, number, number, number?]>> = {
  table: [1.95, 1.16, .78, .78], chair: [.55, .57, .96, .48], surface: [1.2, .83, .7, .7], basket: [.68, .51, .23, .065],
  cat: [.42, .53, .47], dog: [.46, .63, .58], pet: [.41, .51, .48], person: [.53, .49, 1.68],
  product: [.32, .29, .42], camera: [.37, .42, .31], phone: [.23, .14, .41],
  stand: [.67, .63, 1.03, 1.03], window: [1.55, .12, 1.28], curtain: [1.64, .14, 1.32],
  backdrop: [2.15, .15, 1.92], led: [.64, .42, 1.43], softbox: [.78, .43, .65],
  reflector: [.74, .15, .93], diffuser: [.85, .13, 1.13], umbrella: [.9, .42, .71],
  ring: [.52, .35, 1.35], flash: [.32, .3, 1.36], lamp: [.42, .39, .77],
}

export function miniatureSize(kind: Glyph, object: SceneObject, bounds: Scene['bounds']): Facets {
  const unit = bounds.unit === 'relative' ? Math.min(bounds.width, bounds.depth) / 3.8 : bounds.unit === 'ft' ? 3.28084 : 1
  const form = architecturalForms[kind as ArchitecturalForm]
  const [width, depth, height, deck = height] = shapes[kind] ?? (form ? [form.width, form.depth, form.height] : [.48, .4, .5])
  const factor = object.size_hint === 'small' ? .78 : object.size_hint === 'large' ? 1.25 : 1
  return { width: object.footprint?.width ?? width * unit * factor, depth: object.footprint?.depth ?? depth * unit * factor,
    height: object.footprint?.height ?? height * unit * factor,
    deck: object.footprint?.height != null ? object.footprint.height * deck / height : deck * unit * factor }
}

export function miniatureBase(object: SceneObject, kind: Glyph, model: Facets, parentTop: number | undefined): number {
  if (object.base_elevation != null) return object.base_elevation
  if (parentTop !== undefined) return parentTop
  if (object.elevation !== null) {
    if (['camera', 'phone', 'softbox', 'reflector', 'diffuser', 'umbrella'].includes(kind)) return Math.max(0, object.elevation - model.height / 2)
    return Math.max(0, object.elevation - model.height * .84)
  }
  if (kind === 'phone' || kind === 'camera') return model.height * 2.1
  return kind === 'window' || kind === 'curtain' ? model.height * .54 : 0
}

const graphite = '#353c38'
const metal = '#747d70'
const cream = '#ddccab'
const dark = '#242822'

export function buildMiniature(kind: Glyph, center: Point3, heading: number, model: Facets): Face[] {
  const faces: Face[] = []
  const add = (vertices: number[][], color: string) => faces.push({
    vertices: vertices.map(([x, y, z]) => localPoint(center, heading, x * model.width, y * model.depth, z * model.height)), color,
  })
  function box(x: number, y: number, z: number, w: number, d: number, h: number, c: string, cap = true) {
    const a = [x, y, z], b = [x + w, y, z], p = [x + w, y + d, z], q = [x, y + d, z]
    const up = ([px, py, pz]: number[]) => [px, py, pz + h]
    add([a, b, up(b), up(a)], c); add([b, p, up(p), up(b)], c)
    add([p, q, up(q), up(p)], c); add([q, a, up(a), up(q)], c)
    if (cap) add([up(a), up(b), up(p), up(q)], c)
  }
  function ellipse(cx: number, cy: number, z: number, w: number, d: number, h: number, c: string, inner = 0) {
    const n = 16
    const p = (i: number, height: number, radius = 1) => [cx + Math.cos(i * 2 * Math.PI / n) * w * radius,
      cy + Math.sin(i * 2 * Math.PI / n) * d * radius, height]
    for (let i = 0; i < n; i++) {
      add([p(i, z), p(i + 1, z), p(i + 1, z + h), p(i, z + h)], c)
      if (inner) {
        add([p(i, z + h), p(i + 1, z + h), p(i + 1, z + h, inner), p(i, z + h, inner)], c)
        add([p(i + 1, z, inner), p(i, z, inner), p(i, z + h, inner), p(i + 1, z + h, inner)], '#82745f')
      }
    }
    if (!inner) add(Array.from({ length: n }, (_, i) => p(i, z + h)), c)
  }
  // A rounded solid, split into latitudinal facets rather than a screen-facing sprite.
  function rounded(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, color: string) {
    const rings = 6, spokes = 12
    const point = (i: number, j: number) => {
      const pitch = -Math.PI / 2 + i * Math.PI / rings
      const angle = j * 2 * Math.PI / spokes
      return [cx + rx * Math.cos(pitch) * Math.cos(angle), cy + ry * Math.cos(pitch) * Math.sin(angle), cz + rz * Math.sin(pitch)]
    }
    for (let i = 0; i < rings; i++) for (let j = 0; j < spokes; j++) {
      add([point(i, j), point(i, j + 1), point(i + 1, j + 1), point(i + 1, j)], color)
    }
  }
  function lens(y: number, z: number, rx: number, rz: number) {
    const outline = Array.from({ length: 18 }, (_, i) => {
      const a = -i * 2 * Math.PI / 18
      return [Math.cos(a) * rx, y, z + Math.sin(a) * rz]
    })
    add(outline, '#202625')
    add(outline.map(([x, py, pz]) => [x * .7, py + .002, z + (pz - z) * .7]), '#637e80')
  }
  function tripod(top = 1) {
    for (const [x, y] of [[-.42, -.36], [.42, -.36], [0, .46]]) {
      add([[x - .025, y, 0], [x + .025, y, 0], [.028, .02, top * .66], [-.028, .02, top * .66]], metal)
      add([[x + .025, y, 0], [x + .025, y + .04, 0], [.028, .06, top * .66], [.028, .02, top * .66]], graphite)
    }
    box(-.035, -.02, .48 * top, .07, .07, .52 * top, metal)
  }
  switch (kind) {
    case 'table': case 'surface':
      for (const x of [-.42, .35]) for (const y of [-.41, .34]) box(x, y, 0, .075, .075, .885, '#77573d', false)
      box(-.5, -.5, .88, 1, 1, .12, '#9c8664')
      for (const y of [-.31, -.14, .015, .24, .34]) box(-.47, y, 1, .94, .005, .001, '#a27952')
      break
    case 'chair':
      for (const x of [-.42, .34]) for (const y of [-.41, .34]) box(x, y, 0, .08, .08, .48, '#75563e', false)
      box(-.48, -.43, .46, .96, .91, .07, '#a6845d')
      for (const x of [-.4, .35]) box(x, -.41, .50, .07, .09, .5, '#8b694b')
      for (const z of [.66, .80, .94]) box(-.40, -.405, z, .82, .07, .048, '#ae8d65')
      break
    case 'basket':
      ellipse(0, 0, 0, .43, .44, .14, '#95836b')
      ellipse(0, 0, .1, .47, .48, .72, '#b6a184', .83)
      ellipse(0, 0, .8, .495, .5, .12, cream, .84)
      for (const x of [-.48, .44]) { box(x, -.17, .74, .045, .32, .08, '#d8c5a5') }
      break
    case 'cat': case 'dog': case 'pet': {
      const fur = '#95866b'
      rounded(0, -.08, .38, .37, .32, .36, fur)
      rounded(0, .17, .68, .32, .23, .235, '#b9a68c')
      rounded(0, .35, .63, .18, .105, .12, '#dfbf9d')
      for (const side of [-1, 1]) {
        const x = side * .19
        if (kind !== 'dog') {
          add([[x - .1, .14, .78], [x + .1, .14, .78], [x + side * .06, .15, 1.17]], '#c99c76')
          add([[x + .1, .14, .78], [x - .1, .14, .78], [x + side * .06, .15, 1.17]], '#ac7d5c')
        } else rounded(x * 1.45, .16, .67, .095, .13, .25, '#895d43')
        rounded(side * .105, .365, .735, .032, .024, .022, '#302a23')
        rounded(x, .235, .12, .12, .18, .095, '#d2a881')
      }
      rounded(0, .448, .65, .056, .027, .028, '#68473c')
      for (let i = 0; i < 5; i++) rounded(.36 + Math.sin(i * .48) * .12, -.26 + i * .085, .25 + i * .037, .085, .11, .075, '#9d7352')
      break
    }
    case 'group': case 'seated': case 'person': {
      const centers = kind === 'group' ? [-.31, 0, .31] : [0]
      const scale = kind === 'group' ? .35 : 1
      for (const x of centers) {
        const seat = kind === 'seated'
        rounded(x, seat ? -.07 : 0, seat ? .55 : .58, .29 * scale, .2, .24, '#747967')
        rounded(x, 0, .856, .18 * scale, .16, .112, '#b4a78e')
        for (const side of [-1, 1]) {
          rounded(x + side * .13 * scale, seat ? .20 : -.025, seat ? .045 : .26, .085 * scale, seat ? .24 : .14, .235, '#55584d')
        }
      }
      break
    }
    case 'plate':
      ellipse(0,0,0,.48,.48,.22,'#9c9b83')
      ellipse(0,0,.21,.48,.48,.2,'#c0baa0',.76)
      break
    case 'vessel':
      ellipse(0,0,0,.42,.42,.12,'#878b76')
      ellipse(0,0,.12,.48,.48,.79,'#a4a18a',.83)
      break
    case 'bottle':
      box(-.39,-.33,0,.78,.66,.74,'#9caa92')
      box(-.28,-.34,.21,.56,.018,.27,'#d3c7ac')
      ellipse(0,0,.74,.22,.22,.23,graphite)
      break
    case 'cylinder': ellipse(0,0,0,.45,.45,.88,'#949b87'); break
    case 'oval': rounded(0,0,.48,.47,.45,.48,'#939783'); break
    case 'tapered':
      for (let i=0;i<4;i++) ellipse(0,0,i*.22,.46-i*.07,.46-i*.07,.22,'#989782')
      break
    case 'plane': box(-.49,-.20,0,.98,.25,.94,'#949583'); break
    case 'terrain':
      rounded(-.22,.02,.07,.31,.47,.56,'#79816b')
      rounded(.18,.08,.05,.31,.43,.77,'#90917a')
      break
    case 'daylight': ellipse(0,0,0,.45,.45,.95,'#d3bd80'); break
    case 'block': box(-.45,-.41,0,.9,.82,.94,'#959780'); break
    case 'camera':
      box(-.49, -.4, .18, .98, .56, .61, graphite)
      box(-.19, -.3, .79, .38, .27, .13, '#545b52')
      box(.28, -.38, .11, .22, .53, .64, '#424b45')
      box(-.37, -.421, .295, .55, .025, .31, '#263737')
      box(-.32, -.434, .34, .45, .015, .21, '#52706e')
      box(-.29, .095, .23, .58, .31, .48, '#464e47')
      lens(.41, .48, .28, .237)
      break
    case 'phone':
      box(-.43, -.30, .05, .86, .53, .9, '#76837b')
      box(-.39, -.315, .095, .78, .045, .8, '#263334')
      box(-.32, .225, .67, .35, .07, .22, '#434c48')
      box(-.275, .296, .734, .095, .009, .072, '#93aba8')
      box(-.12, .296, .797, .085, .009, .064, '#71999b')
      break
    case 'stand': tripod(); break
    case 'window': {
      box(-.5, -.20, -.53, 1, .37, .54, '#777a69')
      box(-.51, -.13, -.045, 1.02, .26, .13, '#96978a')
      box(-.46, -.09, .06, .92, .13, .87, '#77999a')
      for (const x of [-.5, -.025, .445]) box(x, -.16, .045, .055, .25, .94, '#d0cdb7')
      for (const z of [.055, .48, .93]) box(-.48, -.16, z, .96, .245, .055, '#cccbb6')
      add([[-.41,.05,.19],[-.23,.05,.67],[-.1,.05,.84],[-.29,.05,.32]], '#a0b9b5')
      break
    }
    case 'curtain':
      for (const x of [-.48, -.4, -.32, .24, .32, .4]) box(x, .17 + Math.sin(x * 21) * .08, .01, .083, .19, .99, '#b5a17c')
      box(-.53, .14, .97, 1.06, .12, .035, metal)
      break
    case 'led': case 'flash': case 'light': case 'lamp': case 'ring':
      tripod(.82)
      if (kind === 'ring') {
        for (let i = 0; i < 16; i++) {
          const a = i * Math.PI / 8, b = (i + 1) * Math.PI / 8
          const front = [[.44 * Math.cos(a), .27, .8 + .19 * Math.sin(a)], [.44 * Math.cos(b), .27, .8 + .19 * Math.sin(b)],
            [.32 * Math.cos(b), .27, .8 + .14 * Math.sin(b)], [.32 * Math.cos(a), .27, .8 + .14 * Math.sin(a)]]
          add(front, cream)
          add([...front].reverse().map(([x, , z]) => [x, .20, z]), metal)
          add([front[0], front[1], [front[1][0], .20, front[1][2]], [front[0][0], .20, front[0][2]]], graphite)
        }
      } else {
        box(-.48, -.26, .65, .96, .55, .31, graphite)
        box(-.42, .291, .69, .84, .037, .23, '#d9b977')
        for (const x of [-.3, -.1, .1, .3]) box(x, .328, .71, .013, .006, .18, '#f1d895')
      }
      break
    case 'softbox': case 'umbrella':
      add([[-.5,.3,.05],[.5,.3,.05],[.25,-.33,.24],[-.25,-.33,.24]], graphite)
      add([[.5,.3,.05],[.5,.3,.94],[.25,-.33,.75],[.25,-.33,.24]], '#555b50')
      add([[-.5,.3,.94],[-.25,-.33,.75],[.25,-.33,.75],[.5,.3,.94]], '#686d5e')
      add([[-.5,.3,.05],[-.25,-.33,.24],[-.25,-.33,.75],[-.5,.3,.94]], '#414943')
      box(-.48, .3, .08, .96, .045, .84, cream)
      break
    case 'reflector': case 'diffuser': case 'backdrop':
      box(-.48, -.19, .03, .96, .18, .9, kind === 'backdrop' ? '#837f70' : cream)
      box(-.5, -.2, .91, 1, .19, .047, graphite)
      for (const x of [-.48, .43]) box(x, -.44, 0, .05, .77, .13, metal)
      break
    case 'product':
      box(-.45,-.36,0,.9,.72,.72,'#ad9376')
      box(-.32,.361,.17,.64,.018,.37,'#d0bda0')
      ellipse(0,0,.72,.23,.23,.25,graphite)
      break
    default:
      ellipse(0,0,0,.4,.42,.66,'#9f8870')
      ellipse(0,0,.65,.31,.32,.12,cream)
  }
  return faces
}
