// Automatic diagram layout for the Canvas tab: card sizes from their text, layers from the connections,
// one lane per group (so group frames never overlap), and ports chosen from where the cards ended up.

const BASE = { card: { w: 240, h: 110 }, sticky: { w: 180, h: 180 }, shape: { w: 220, h: 160 }, text: { w: 260, h: 40 } }
const LAYER_GAP = 96
const CARD_GAP = 40
const LANE_GAP = 72
const ORIGIN = 80

/** Height the editor will need: header + wrapped body lines (14px text, 20.3px line height). */
export function cardSize(node) {
  const kind = node.kind ?? 'card'
  const base = BASE[kind] ?? BASE.card
  const perLine = Math.max(10, Math.floor((base.w - 30) / 7.8))
  const lines = String(node.text ?? '')
    .split('\n')
    .reduce((n, line) => n + Math.max(1, Math.ceil(line.length / perLine)), 0)
  const header = kind === 'text' ? 12 : 37
  const minBody = kind === 'text' ? 28 : kind === 'sticky' ? 88 : 72
  const body = Math.max(minBody, Math.ceil(lines * 20.3) + 26)
  return { w: base.w, h: Math.max(base.h, header + body + 2) }
}

/** Layer = longest path from a start card; edges that close a cycle are ignored for layering. */
function assignLayers(ids, edges) {
  const out = new Map(ids.map((id) => [id, []]))
  for (const e of edges) out.get(e.from)?.push(e.to)
  const state = new Map()
  const back = new Set()
  const order = []
  const visit = (id) => {
    state.set(id, 1)
    for (const to of out.get(id)) {
      if (state.get(to) === 1) back.add(`${id}>${to}`)
      else if (!state.has(to)) visit(to)
    }
    state.set(id, 2)
    order.unshift(id)
  }
  // Start from cards nothing points at, so chains read in their natural direction.
  const targets = new Set(edges.map((e) => e.to))
  for (const id of [...ids.filter((i) => !targets.has(i)), ...ids]) if (!state.has(id)) visit(id)
  const layer = new Map(ids.map((id) => [id, 0]))
  for (const id of order) {
    for (const to of out.get(id)) {
      if (!back.has(`${id}>${to}`)) layer.set(to, Math.max(layer.get(to), layer.get(id) + 1))
    }
  }
  return layer
}

const average = (list) => list.reduce((s, v) => s + v, 0) / list.length

/**
 * @param nodes     [{ id, kind, text, ... }]
 * @param edges     [{ from, to }]
 * @param sections  [{ id, title, nodeIds }]
 * @param direction 'right' | 'down' (follow the connections) | 'columns' (each group is a column, top to bottom)
 * @returns nodes with x, y, w, h
 */
export function layoutNodes(nodes, edges, sections, direction = 'right') {
  if (!nodes.length) return []
  const sized = nodes.map((n) => ({ ...n, ...cardSize(n) }))
  const byId = new Map(sized.map((n) => [n.id, n]))
  const groupOf = new Map()
  sections.forEach((s) => s.nodeIds.forEach((id) => groupOf.set(id, s.id)))
  const laneKeys = [...sections.map((s) => s.id), null].filter((key) => sized.some((n) => (groupOf.get(n.id) ?? null) === key))
  const members = (key) => sized.filter((n) => (groupOf.get(n.id) ?? null) === key)

  if (direction === 'columns') {
    let x = ORIGIN
    for (const key of laneKeys) {
      let y = ORIGIN
      const list = members(key)
      for (const n of list) {
        n.x = x
        n.y = y
        y += n.h + CARD_GAP
      }
      x += Math.max(...list.map((n) => n.w)) + LANE_GAP
    }
    return sized
  }

  const down = direction === 'down'
  const main = (n) => (down ? n.h : n.w) // size along the flow
  const cross = (n) => (down ? n.w : n.h)
  const layer = assignLayers(sized.map((n) => n.id), edges.filter((e) => byId.has(e.from) && byId.has(e.to)))
  const layers = Math.max(...layer.values()) + 1

  // Order inside each (lane, layer) cell by the average position of the neighbours.
  const rank = new Map(sized.map((n, i) => [n.id, i]))
  const neighbours = (id) => edges.flatMap((e) => (e.from === id ? [e.to] : e.to === id ? [e.from] : [])).filter((o) => byId.has(o))
  for (let pass = 0; pass < 4; pass++) {
    const score = new Map(
      sized.map((n) => {
        const near = neighbours(n.id)
        return [n.id, near.length ? average(near.map((o) => rank.get(o))) : rank.get(n.id)]
      })
    )
    ;[...sized].sort((a, b) => score.get(a.id) - score.get(b.id)).forEach((n, i) => rank.set(n.id, i))
  }

  const layerSize = Array.from({ length: layers }, (_, i) => Math.max(0, ...sized.filter((n) => layer.get(n.id) === i).map(main)))
  const layerStart = []
  layerSize.reduce((at, size, i) => {
    layerStart[i] = at
    return at + size + LAYER_GAP
  }, ORIGIN)

  const lanes = [...laneKeys].sort((a, b) => average(members(a).map((n) => layer.get(n.id))) - average(members(b).map((n) => layer.get(n.id))))
  let laneStart = ORIGIN
  for (const key of lanes) {
    const cells = Array.from({ length: layers }, (_, i) =>
      members(key)
        .filter((n) => layer.get(n.id) === i)
        .sort((a, b) => rank.get(a.id) - rank.get(b.id))
    )
    const extent = (list) => list.reduce((s, n) => s + cross(n), 0) + CARD_GAP * Math.max(0, list.length - 1)
    const thickness = Math.max(...cells.map(extent))
    cells.forEach((list, i) => {
      let at = laneStart + (thickness - extent(list)) / 2
      for (const n of list) {
        const along = layerStart[i] + (layerSize[i] - main(n)) / 2
        n.x = Math.round(down ? at : along)
        n.y = Math.round(down ? along : at)
        at += cross(n) + CARD_GAP
      }
    })
    laneStart += thickness + LANE_GAP
  }
  return sized
}

/** Ports so the curve leaves and enters on the facing sides. */
export function portsFor(from, to) {
  const gapX = to.x >= from.x + from.w ? 1 : from.x >= to.x + to.w ? -1 : 0
  const gapY = to.y >= from.y + from.h ? 1 : from.y >= to.y + to.h ? -1 : 0
  const horizontal = gapX !== 0 && (gapY === 0 || Math.abs(to.x - from.x) >= Math.abs(to.y - from.y))
  if (horizontal) return gapX > 0 ? { fromSide: 'e', toSide: 'w' } : { fromSide: 'w', toSide: 'e' }
  return gapY >= 0 ? { fromSide: 's', toSide: 'n' } : { fromSide: 'n', toSide: 's' }
}
