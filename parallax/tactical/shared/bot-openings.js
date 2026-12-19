import { sites } from './arena.js'

// One order per stable squad slot. The runner and flanker take the main
// approach. The other three can split wide, sell a fake, or attack inside.
// A feint expires before the runner normally reaches the far uplink.
const wide = { via: 'runner' }
const inside = { via: 'inside' }
const support = { via: 'support' }
const opposite = { via: 'runner', away: true }
const flank = { via: 'flank' }
const attacks = [
  [wide, inside, flank, support, opposite],                       // split
  [wide, inside, flank, wide, wide],                              // fast stack
  [wide, opposite, flank, wide, { ...opposite, feint: 5 }],       // two-wide fake
  [wide, inside, flank, support, { ...inside, away: true }],      // mid control
  [wide, wide, flank, support, { ...opposite, feint: 7 }],        // late pinch
]

// One anchor at each site, a flanker on the strong side, and two mobile
// defenders. Mid players screen different depths before falling back.
const strong = {}
const weak = { away: true }
const defenses = [
  [strong, weak, strong, weak, strong],
  [strong, weak, strong, strong, { mid: .61 }],
  [strong, weak, strong, { away: true, mid: .73 }, { mid: .55 }],
  [strong, weak, strong, weak, { mid: .65 }],
  [strong, weak, strong, strong, strong],
]

function formation(plays, index, primary, previous, reinforce = false) {
  // Compare lane counts, so swapping two names or mirroring a balanced
  // setup cannot sneak the same opening back in on the following round.
  const choices = []
  for (const side of [primary, 1 - primary]) {
    for (let i = 0; i < plays.length; i++) {
      const orders = plays[(index + i) % plays.length]
      const counts = [0, 0, 0]
      for (const order of orders) {
        const mid = order.mid || order.via === 'inside' || order.via === 'support'
        counts[mid ? 1 : (order.away ? 1 - side : side) * 2]++
      }
      const split = counts.join('/')
      if (split === previous?.split || split === previous?.lastSplit) continue
      choices.push({ orders, side, split, countA: counts[0], strength: counts[side * 2] })
    }
  }
  // Break three-in-a-row streaks on the same side, without forcing a
  // predictable A/B alternation. Each playbook has multiple legal choices.
  const eligible = choices.filter(c =>
    (c.side !== previous?.side || c.side !== previous?.lastSide) &&
    (c.countA !== previous?.countA || c.countA !== previous?.lastCountA))
  const stack = reinforce && eligible.find(c => c.side === primary && c.strength >= 3)
  const { orders, side, split, countA } = stack || eligible[0] || choices[0]
  const ranks = [0, 0]
  return {
    main: sites[side], side, split, countA,
    lastSplit: previous?.split, lastSide: previous?.side, lastCountA: previous?.countA,
    orders: orders.map(order => {
      const target = order.away ? 1 - side : side
      return { ...order, site: sites[target], rank: ranks[target]++ }
    }),
  }
}

export function planRound(game, previous = undefined) {
  // A rematch resets the scoreboard. Its playbook keeps advancing. The
  // match RNG for weapon purchases, shot spread and scoring is untouched.
  const turn = game.round + (game.roundOffset ?? 0)
  let plan = (game.seed ?? 1) ^ Math.imul(turn, 0x9e3779b9)
  plan = Math.imul(plan ^ (plan >>> 16), 0x7feb352d)
  plan = Math.imul(plan ^ (plan >>> 15), 0x846ca68b)
  plan = (plan ^ (plan >>> 16)) >>> 0
  const a = formation(attacks, plan >>> 24, plan & 1, previous?.a)
  // Sometimes reinforce the site lost last round. Only the previous public
  // outcome informs this choice. The attacking orders stay private.
  const breach = sites.findIndex(s => s.id === game.breachedSite)
  const reinforce = breach >= 0 && (plan & 0x800) !== 0
  const side = reinforce ? breach : (plan >>> 20) & 1
  const b = formation(defenses, (plan >>> 14) & 63, side, previous?.b, reinforce)
  return {
    plan,
    a: { ...a, rotation: (plan >>> 2) % 5 },
    b: { ...b, rotation: (plan >>> 8) % 5, hold: 7 + ((plan >>> 21) % 7) },
  }
}
