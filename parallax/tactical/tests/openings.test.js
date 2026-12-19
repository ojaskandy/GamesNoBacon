import test from 'node:test'
import assert from 'node:assert/strict'
import { planRound } from '../shared/bot-openings.js'
import { createGame, joinGame, step, RULES } from '../shared/game.js'

const idle = new Map()

// Measure the live players, including pathfinding, stairs and early contacts.
// A role shuffle alone changes individual inputs but leaves this split intact.
function opening(game) {
  game.remaining = 1 / 60
  for (let frame = 0; frame < 300; frame++) step(game, idle)
  assert.equal(game.phase, 'live')
  return ['a', 'b'].map(team => {
    const counts = [0, 0, 0]
    for (const p of game.players) {
      if (!p.bot || p.team !== team) continue
      counts[p.x < -10 ? 0 : p.x > 10 ? 2 : 1]++
    }
    return counts.join('/')
  })
}

test('Aphelion varies actual lanes against a stationary solo player on either side', () => {
  for (const team of ['a', 'b']) {
    const formations = new Set(), sentA = new Set()
    for (let seed = 1; seed <= 24; seed++) {
      const game = createGame({ map: 'cape', level: 4, seed })
      joinGame(game, { team })
      const opposition = opening(game)[team === 'a' ? 1 : 0]
      formations.add(opposition)
      sentA.add(opposition[0])
    }
    assert.ok(formations.size >= 5, 'opposing openings: ' + [...formations].join(', '))
    assert.ok(sentA.size >= 3, 'A-side counts: ' + [...sentA].join(', '))
  }
})

test('a rematch changes the opening sequence and remains reproducible', () => {
  function run() {
    const g = createGame({ map: 'cape', seed: 17 })
    joinGame(g)
    const matches = []
    for (let match = 0; match < 2; match++) {
      const rounds = []
      for (let round = 1; round <= RULES.wins; round++) {
        assert.equal(g.round, round)
        rounds.push(opening(g))
        g.phase = round === RULES.wins ? 'finished' : 'end'
        g.remaining = 0
        step(g, idle)
      }
      matches.push(rounds)
    }
    return matches
  }
  const sequence = run()
  assert.notDeepEqual(sequence[0], sequence[1])
  assert.deepEqual(run(), sequence)
})

test('both squads skip their last two formations and guard both sites in every arena', () => {
  for (const map of ['cape', 'bay', 'ridge', 'quad']) {
    for (let seed = 0; seed < 32; seed++) {
      const game = createGame({ map, seed })
      const history = []
      for (let round = 1; round <= 12; round++) {
        game.round = round
        const plan = planRound(game, history.at(-1))
        for (const team of ['a', 'b']) {
          assert.equal(plan[team].orders.length, RULES.teamSize)
          for (const prior of history.slice(-2)) assert.notEqual(plan[team].split, prior[team].split)
        }
        const [a, , b] = plan.b.split.split('/').map(Number)
        assert.ok(a > 0 && b > 0)
        history.push(plan)
      }
      assert.equal(game.rng, seed)
    }
  }
})

test('defense can reinforce a lost terminal, then forgets the loss on a fresh match', () => {
  let counters = 0
  for (let seed = 0; seed < 32; seed++) {
    const g = createGame({ seed })
    const first = planRound(g)
    Object.assign(g, { phase: 'end', remaining: 0, device: { site: 'B' } })
    step(g)
    assert.equal(g.breachedSite, 'B')
    const lost = planRound(g, first)
    const held = planRound({ ...g, breachedSite: null }, first)
    assert.deepEqual(lost.a, held.a)
    if (lost.b.split !== held.b.split) {
      assert.ok(Number(lost.b.split.split('/')[2]) >= 3)
      counters++
    }
    Object.assign(g, { phase: 'finished', remaining: 0, device: { site: 'B' } })
    step(g)
    assert.equal(g.breachedSite, null)
    assert.equal(g.roundOffset, 2)
  }
  assert.ok(counters > 0 && counters < 32)
})
