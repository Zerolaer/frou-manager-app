// Canvas tab: boards of cards, connections and groups, stored as JSON in canvas_projects.board_state
// (shape in src/features/canvas/types.ts).
import { cardSize, layoutNodes, portsFor } from './canvas-layout.mjs'
import { DESTRUCTIVE, READ, WRITE, deleteByIds, getOrThrow, unwrap } from './util.mjs'

const KINDS = ['card', 'sticky', 'shape', 'text']
const ACCENTS = ['default', 'red', 'blue', 'green']
const LAYOUTS = ['right', 'down', 'columns']
const VIEWPORT = { tx: 80, ty: 72, scale: 1 }

export const CANVAS_GUIDE = `Frou Canvas is an infinite board of cards joined by curved connections, with dashed frames ("groups") around cards.
You give cards, connections and groups; positions, sizes and ports are computed by the server.

Cards
- kind "card": title + body (default). "sticky": yellow note for risks, questions, assumptions. "shape": dashed box for an external system or boundary. "text": free caption (no title is shown).
- accent: "default", "blue", "green", "red". Give colors one meaning per board (e.g. blue = start/input, green = result, red = risk or failure).
- title: short, up to ~30 characters. body: a few short lines, plain text (Markdown is NOT rendered; start list lines with "• ").

Connections are arrows without labels. When a branch needs a condition, make it a card: "Оплата прошла?" → "Да: выдать доступ" / "Нет: письмо с повтором".

Making a diagram that actually works
1. From what the user said, list the actors, the steps in order, the decisions with every outcome, the data stored and the external services. Ask only if the start, the end or a key branch is unclear.
2. One card per step or entity; every card connected (except captions and risk notes). A process has a clear start and end, every branch leads somewhere, loops point back to the step that repeats.
3. Connect only real relations, in the direction of flow. Do not chain cards just to line them up.
4. Groups are stages, roles or subsystems; each needs 2+ cards and a card belongs to one group.
5. layout: "right" for processes and user flows, "down" for hierarchies and decision trees, "columns" for maps/roadmaps where each group is a column.
6. Keep one board readable (about 40 cards at most); split bigger subjects into several boards.
After creating, check the returned warnings and fix them.`

export function registerCanvasTools({ tool, supabase, z }) {
  const getBoard = async (id) => {
    const row = await getOrThrow(supabase, 'canvas_projects', id, 'id,name,board_state,updated_at', 'Canvas board')
    const state = row.board_state ?? {}
    return {
      ...row,
      board_state: {
        nodes: Array.isArray(state.nodes) ? state.nodes : [],
        edges: Array.isArray(state.edges) ? state.edges : [],
        sections: Array.isArray(state.sections) ? state.sections : [],
        viewport: state.viewport ?? VIEWPORT,
      },
    }
  }

  const ref = z.string().min(1).max(64)
  const cardInput = z.object({
    id: ref.describe('Your own short id, used in connections and groups'),
    title: z.string().max(120).default(''),
    text: z.string().max(2000).default(''),
    kind: z.enum(KINDS).default('card'),
    accent: z.enum(ACCENTS).default('default'),
  })
  const connectionInput = z.object({ from: ref, to: ref })
  const groupInput = z.object({ title: z.string().max(120).default(''), cards: z.array(ref).min(2).max(60) })

  function makeNode(card, id) {
    return {
      id,
      title: card.title,
      text: card.text,
      kind: card.kind,
      ...(card.accent !== 'default' ? { accent: card.accent } : {}),
    }
  }

  function makeEdges(existing, connections, resolve) {
    const edges = [...existing]
    const seen = new Set(edges.map((e) => `${e.from}>${e.to}`))
    for (const c of connections) {
      const from = resolve(c.from)
      const to = resolve(c.to)
      if (from === to) throw new Error(`A card cannot connect to itself: ${c.from}`)
      if (seen.has(`${from}>${to}`)) continue
      seen.add(`${from}>${to}`)
      edges.push({ id: crypto.randomUUID(), from, to })
    }
    return edges
  }

  /** A card sits in at most one group, and a group needs two cards (the app drops smaller ones). */
  function makeSections(existing, groups, resolve) {
    const sections = existing.map((s) => ({ ...s, nodeIds: [...s.nodeIds] }))
    for (const g of groups) {
      const nodeIds = [...new Set(g.cards.map(resolve))]
      const same = sections.find((s) => g.title && s.title === g.title)
      sections.forEach((s) => {
        if (s !== same) s.nodeIds = s.nodeIds.filter((id) => !nodeIds.includes(id))
      })
      if (same) same.nodeIds = [...new Set([...same.nodeIds, ...nodeIds])]
      else sections.push({ id: crypto.randomUUID(), ...(g.title ? { title: g.title } : {}), nodeIds })
    }
    return sections.filter((s) => s.nodeIds.length >= 2)
  }

  function resolver(nodes, aliases) {
    const ids = new Set(nodes.map((n) => n.id))
    return (key) => {
      const id = aliases.get(key) ?? key
      if (!ids.has(id)) throw new Error(`Unknown card id: ${key}`)
      return id
    }
  }

  const withPorts = (nodes, edges) => {
    const byId = new Map(nodes.map((n) => [n.id, n]))
    return edges.map((e) => ({ ...e, ...portsFor(byId.get(e.from), byId.get(e.to)) }))
  }

  function warnings(state) {
    const linked = new Set(state.edges.flatMap((e) => [e.from, e.to]))
    const out = []
    const lonely = state.edges.length ? state.nodes.filter((n) => !linked.has(n.id) && (n.kind ?? 'card') === 'card') : []
    if (lonely.length) out.push(`Cards with no connections: ${lonely.map((n) => n.title || n.id).join(', ')}`)
    if (state.nodes.length > 40) out.push('More than 40 cards: consider splitting the board.')
    const overlap = []
    state.nodes.forEach((a, i) =>
      state.nodes.slice(i + 1).forEach((b) => {
        if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) overlap.push(`${a.title || a.id} / ${b.title || b.id}`)
      })
    )
    if (overlap.length) out.push(`Overlapping cards (run arrange_canvas): ${overlap.slice(0, 10).join('; ')}`)
    return out
  }

  async function save(id, state, extra = {}) {
    unwrap(
      await supabase
        .from('canvas_projects')
        .update({ board_state: state, updated_at: new Date().toISOString(), ...extra })
        .eq('id', id)
        .select('id')
        .single()
    )
    return {
      canvas_id: id,
      cards: state.nodes.length,
      connections: state.edges.length,
      groups: state.sections.length,
      warnings: warnings(state),
      note: 'If this board is open in the app, reload the page before editing it there, or the old copy may overwrite these changes.',
    }
  }

  tool(
    'canvas_guide',
    { title: 'Canvas guide', description: 'How the Canvas tab works and how to build a correct, readable diagram. Read before creating or changing a board.', annotations: READ },
    async () => CANVAS_GUIDE
  )

  tool('list_canvases', { title: 'List canvases', description: 'Canvas boards with card counts.', annotations: READ }, async () => {
    const rows = unwrap(await supabase.from('canvas_projects').select('id,name,board_state,updated_at').order('updated_at', { ascending: false }))
    return (rows ?? []).map(({ board_state, ...r }) => ({ ...r, cards: board_state?.nodes?.length ?? 0, connections: board_state?.edges?.length ?? 0 }))
  })

  tool(
    'get_canvas',
    { title: 'Read canvas', description: 'Cards, connections and groups of a board.', input: { canvas_id: z.string().uuid() }, annotations: READ },
    async ({ canvas_id }) => {
      const { id, name, board_state: s } = await getBoard(canvas_id)
      const title = new Map(s.nodes.map((n) => [n.id, n.title]))
      return {
        canvas_id: id,
        name,
        cards: s.nodes.map((n) => ({ id: n.id, title: n.title, text: n.text, kind: n.kind ?? 'card', accent: n.accent ?? 'default', x: n.x, y: n.y, w: n.w, h: n.h })),
        connections: s.edges.map((e) => ({ id: e.id, from: e.from, to: e.to, from_title: title.get(e.from), to_title: title.get(e.to) })),
        groups: s.sections.map((g) => ({ id: g.id, title: g.title ?? '', cards: g.nodeIds })),
      }
    }
  )

  tool(
    'create_canvas',
    {
      title: 'Create canvas',
      description: 'Create a board with a laid-out diagram. Call canvas_guide first.',
      input: {
        name: z.string().min(1).max(120),
        layout: z.enum(LAYOUTS).default('right'),
        cards: z.array(cardInput).max(60).default([]),
        connections: z.array(connectionInput).max(120).default([]),
        groups: z.array(groupInput).max(12).default([]),
      },
      annotations: WRITE,
    },
    async ({ name, layout, cards, connections, groups }, user) => {
      const aliases = new Map()
      for (const c of cards) {
        if (aliases.has(c.id)) throw new Error(`Duplicate card id: ${c.id}`)
        aliases.set(c.id, crypto.randomUUID())
      }
      const plain = cards.map((c) => makeNode(c, aliases.get(c.id)))
      const resolve = resolver(plain, aliases)
      const links = makeEdges([], connections, resolve)
      const sections = makeSections([], groups, resolve)
      const nodes = layoutNodes(plain, links, sections, layout)
      const state = { nodes, edges: withPorts(nodes, links), sections, viewport: VIEWPORT }
      const row = unwrap(
        await supabase.from('canvas_projects').insert({ user_id: user.id, name: name.trim(), board_state: state }).select('id').single()
      )
      return { canvas_id: row.id, cards: nodes.length, connections: state.edges.length, groups: sections.length, warnings: warnings(state) }
    }
  )

  tool(
    'edit_canvas',
    {
      title: 'Edit canvas',
      description:
        'Change a board: add, change or remove cards, connections and groups. Existing cards keep their places (the user may have arranged them by hand); new ones are placed beside the card they connect to. Use arrange_canvas for a full re-layout.',
      input: {
        canvas_id: z.string().uuid(),
        add_cards: z.array(cardInput).max(60).default([]),
        update_cards: z
          .array(z.object({ id: ref, title: z.string().max(120).optional(), text: z.string().max(2000).optional(), kind: z.enum(KINDS).optional(), accent: z.enum(ACCENTS).optional() }))
          .max(60)
          .default([]),
        remove_cards: z.array(ref).max(60).default([]),
        connect: z.array(connectionInput).max(120).default([]),
        disconnect: z.array(connectionInput).max(120).default([]),
        set_groups: z.array(groupInput).max(12).default([]).describe('Creates a group, or adds cards to the group with the same title'),
        remove_groups: z.array(ref).max(12).default([]).describe('Group ids or titles; cards stay'),
      },
      annotations: DESTRUCTIVE,
    },
    async ({ canvas_id, add_cards, update_cards, remove_cards, connect, disconnect, set_groups, remove_groups }) => {
      const { board_state: s } = await getBoard(canvas_id)
      const known = resolver(s.nodes, new Map())
      const removed = new Set(remove_cards.map(known))
      let nodes = s.nodes.filter((n) => !removed.has(n.id))

      for (const u of update_cards) {
        const id = resolver(nodes, new Map())(u.id)
        nodes = nodes.map((n) => {
          if (n.id !== id) return n
          const next = { ...n }
          for (const key of ['title', 'text', 'kind']) if (u[key] !== undefined) next[key] = u[key]
          if (u.accent === 'default') delete next.accent
          else if (u.accent) next.accent = u.accent
          if (u.text !== undefined || u.kind !== undefined) next.h = Math.max(next.h, cardSize(next).h)
          return next
        })
      }

      const aliases = new Map()
      for (const c of add_cards) {
        if (aliases.has(c.id) || nodes.some((n) => n.id === c.id)) throw new Error(`Duplicate card id: ${c.id}`)
        aliases.set(c.id, crypto.randomUUID())
      }
      const added = add_cards.map((c) => ({ ...makeNode(c, aliases.get(c.id)) }))
      const resolve = resolver([...nodes, ...added], aliases)

      const cut = new Set(disconnect.map((c) => `${resolve(c.from)}>${resolve(c.to)}`))
      let edges = s.edges.filter((e) => !removed.has(e.from) && !removed.has(e.to) && !cut.has(`${e.from}>${e.to}`))
      const before = new Set(edges.map((e) => e.id))
      edges = makeEdges(edges, connect, resolve)

      // Place each new card next to a connected card that already has a place, without covering others.
      const hits = (a, b) => a.x < b.x + b.w + 24 && b.x < a.x + a.w + 24 && a.y < b.y + b.h + 24 && b.y < a.y + a.h + 24
      for (const node of added) {
        const size = cardSize(node)
        const parent = nodes.find((n) => edges.some((e) => e.from === n.id && e.to === node.id))
        const child = nodes.find((n) => edges.some((e) => e.from === node.id && e.to === n.id))
        const spot = parent
          ? { x: parent.x + parent.w + 96, y: parent.y }
          : child
            ? { x: child.x - size.w - 96, y: child.y }
            : { x: nodes.length ? Math.min(...nodes.map((n) => n.x)) : 80, y: nodes.length ? Math.max(...nodes.map((n) => n.y + n.h)) + 72 : 80 }
        const placed = { ...node, ...spot, ...size }
        for (let guard = 0; guard < 200; guard++) {
          const blocker = nodes.find((n) => hits(placed, n))
          if (!blocker) break
          placed.y = blocker.y + blocker.h + 40
        }
        nodes.push(placed)
      }

      const gone = new Set(remove_groups)
      let sections = s.sections
        .filter((g) => !gone.has(g.id) && !gone.has(g.title))
        .map((g) => ({ ...g, nodeIds: g.nodeIds.filter((id) => !removed.has(id)) }))
      sections = makeSections(sections, set_groups, resolve)

      // Keep hand-picked ports of untouched connections.
      const routed = withPorts(nodes, edges).map((e, i) => (before.has(e.id) ? edges[i] : e))
      return save(canvas_id, { nodes, edges: routed, sections, viewport: s.viewport })
    }
  )

  tool(
    'arrange_canvas',
    {
      title: 'Arrange canvas',
      description: 'Re-layout every card of a board (this discards hand-made positions, so only when asked or when you just built the board).',
      input: { canvas_id: z.string().uuid(), layout: z.enum(LAYOUTS).default('right') },
      annotations: DESTRUCTIVE,
    },
    async ({ canvas_id, layout }) => {
      const { board_state: s } = await getBoard(canvas_id)
      const nodes = layoutNodes(s.nodes, s.edges, s.sections, layout)
      return save(canvas_id, { nodes, edges: withPorts(nodes, s.edges), sections: s.sections, viewport: VIEWPORT })
    }
  )

  tool(
    'rename_canvas',
    { title: 'Rename canvas', description: 'Rename a board.', input: { canvas_id: z.string().uuid(), name: z.string().min(1).max(120) }, annotations: WRITE },
    async ({ canvas_id, name }) => {
      await getBoard(canvas_id)
      return unwrap(await supabase.from('canvas_projects').update({ name: name.trim() }).eq('id', canvas_id).select('id,name').single())
    }
  )

  tool(
    'delete_canvas',
    { title: 'Delete canvas', description: 'Permanently delete a board.', input: { canvas_id: z.string().uuid() }, annotations: DESTRUCTIVE },
    async ({ canvas_id }) => {
      const { name } = await getBoard(canvas_id)
      await deleteByIds(supabase, 'canvas_projects', [canvas_id])
      return { deleted: name }
    }
  )
}
