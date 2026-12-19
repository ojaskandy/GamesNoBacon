import test from 'node:test'
import assert from 'node:assert/strict'
import { boxes, sites } from '../shared/arena.js'
import { createGame, joinGame, leaveGame, RULES, step } from '../shared/game.js'
import { botInput, botRoute, BOT_LEVELS } from '../shared/bots.js'
import { planRound } from '../shared/bot-openings.js'
import { decide } from '../shared/bot-objective.js'
import { clearPath, movePlayer, visible } from '../shared/physics.js'

const dt = 1 / 30
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

for (const map of ['cape', 'ridge']) {
  test(`${map} after losses, any two quiet defenders cover both approaches`, () => {
    for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) {
      const game = createGame({ map, seed: 5, level: 5 })
      game.phase = 'live'
      game.remaining = RULES.live
      for (const p of game.players) p.alive = p.team === 'b' && (p.index === i || p.index === j)
      const pair = game.players.filter(p => p.alive)
      // Isolate the guards from contacts. Let them finish the opening flank.
      for (let tick = 0; tick < 29 / dt; tick++) {
        for (const p of pair) movePlayer(p, botInput(game, p, dt), dt)
        game.time += dt
        game.remaining -= dt
      }
      for (const site of sites) {
        const watching = pair.some(p => distance(p, site) < 12 &&
          visible(p.x, p.z, site.x, site.z, p.crouch ? 1.02 : 1.55) &&
          Math.cos(Math.atan2(p.x - site.x, p.z - site.z) - p.yaw) > Math.cos(BOT_LEVELS[4].fov))
        assert.ok(watching, `survivors ${i}, ${j} left ${site.id} unguarded`)
      }
    }
  })

  test(`${map} a reported enemy on a stair draws a scout toward a reachable entrance`, () => {
    // Aphelion seed 617833510, round 3. A scout on Flight deck received an
    // upper contact that was unreachable through the 2D ground graph.
    const game = createGame({ map, level: 9, seed: 617833510 })
    Object.assign(game, { phase: 'live', round: 3, time: 126.8, remaining: 70 })
    const p = game.players[7]
    Object.assign(p, map === 'cape' ? { x: -5.101, z: 6.093 } : { x: 4.5, z: 6 })
    const mark = map === 'cape' ? { x: -34.84, z: -4.604 } : { x: 34.66, z: -14.2 }
    const radio = { ...planRound(game).b, report: { ...mark, by: 6, time: 126.4 }, rotation: 2 }
    const scout = { slot: 4, role: 'scout', buddy: 0, random: () => .5 }
    const goal = decide(game, p, scout, radio, BOT_LEVELS[8], 19)
    assert.ok(!clearPath(mark.x, mark.z, mark.x, mark.z, .35))
    assert.ok(distance(goal, mark) < 4)
    assert.ok(botRoute(p, goal).length)
    assert.equal(distance(radio.report, mark), 0)
  })

  test(`${map} a disconnected player's substitute can step off low cover and unlink either site`, () => {
    const inputs = new Map()
    createGame({ map })
    const props = boxes.filter(b => !b.y && b.h > .4 && b.h <= 1.02 && b.d >= .5 && b.w >= .5)
    assert.ok(props.length)
    for (const prop of props) for (const site of sites) {
      const game = createGame({ map, mode: 'lan', seed: 5, level: 5 })
      const owner = joinGame(game, { team: 'b' })
      for (const p of game.players) p.alive = p === owner
      Object.assign(owner, { x: prop.x, y: prop.h, z: prop.z })
      game.phase = 'live'
      game.remaining = RULES.signal
      game.device = { x: site.x, z: site.z, site: site.id, remaining: RULES.signal }
      leaveGame(game, owner.id)
      const standIn = game.players.find(p => p.alive)
      assert.ok(standIn.bot && standIn.y === prop.h)
      while (game.phase === 'live') step(game, inputs, dt)
      assert.equal(game.reason, 'Signal unlinked', `${prop.kind} at ${prop.x},${prop.z} to ${site.id}`)
      assert.equal(standIn.y, 0)
    }
  })
}
