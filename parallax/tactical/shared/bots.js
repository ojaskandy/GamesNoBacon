// Parallax's server-side players only know their own squad, the uplink state,
// and contacts acquired through sight, sound, or a delayed teammate report.
import { mapId, nav, relayShutter, spawns } from './arena.js'
import { planRound } from './bot-openings.js'
import { visible } from './physics.js'
import { dist, free, nextStep, point } from './bot-navigation.js'
import { decide, friendlyOperator, operate, squadSlot } from './bot-objective.js'
import { GEAR } from './gear.js'
import { canActivatePower, inPowerField, jumpBoost, powerSites } from './power.js'

export { botRoute } from './bot-navigation.js'

const names = ['Rookie', 'Cadet', 'Patrol', 'Scout', 'Regular', 'Specialist', 'Veteran', 'Elite', 'Ace', 'Tempest']
// Small changes to individual ability compound across a five-player side.
// Narrow the spacing around Regular so adjacent tiers stay competitive.
const ability = [0, .217, .288, .349, 4 / 9, .49, .533, .591, .645, 1]
export const BOT_LEVELS = names.map((name, i) => {
  const t = ability[i]
  return Object.freeze({
    name,
    reaction: .78 - .595 * t,
    scan: .25 - .184 * t,
    decision: .97 - .76 * t,
    memory: 1.25 + 4.25 * t,
    error: .073 - .065 * t,
    turn: 2.15 + 4.45 * t,
    fov: (52 + 29 * t) * Math.PI / 180,
    teamwork: .22 + .75 * t,
    hearing: 12 + 20 * t,
    accuracy: t,
  })
})

const heading = (a, b) => Math.atan2(a.x - b.x, a.z - b.z)
const angle = a => Math.atan2(Math.sin(a), Math.cos(a))
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))
const eye = p => (p.y || 0) + (p.crouch ? 1.02 : 1.55)

// Each route joins the normal street graph at both ends. Only the two turns
// and the stair centreline are authored. Aim midway between the first riser
// and the end wall so the bot can approach from either angle.
const upperRoutes = {
  quad: {
    site: 'A', top: 3.04, overlook: { x:-37.5, y:4.44, z:-7 },
    cover: {}, path: [
      { x:-38.5, z:10.3 }, { x:-41.4, z:10.3 },
      { x:-41.4, z:-19.5 }, { x:-38.5, z:-19.5 }
    ]
  },
  cape: {
    site: 'A', top: 3.04, overlook: { x: -31.12, y: 4.44, z: 4.1 },
    cover: { b: { x: -29.5, z: -23 } }, path: [
      { x: -32.65, z: 17.61 }, { x: -34.8, z: 17.61 },
      { x: -34.8, z: -6.58 }, { x: -32.45, z: -6.58 },
    ],
  },
  bay: {
    site: 'A', top: 3.42, overlook: { x: -35.48, y: 4.82, z: -11.1 },
    cover: {}, path: [
      { x: -36.26, z: 13.55 }, { x: -39, z: 13.55 },
      { x: -39, z: -22.5 }, { x: -36.5, z: -22.5 },
    ]
  },
  ridge: {
    site: 'B', top: 2.73, overlook: { x: 26.82, y: 4.13, z: -4.52 },
    cover: { a: { x: 22, z: 26.8 } }, path: [
      { x: 32, z: 2.725 }, { x: 34.66, z: 2.725 },
      { x: 34.66, z: -16.29 }, { x: 32, z: -16.29 },
    ],
  },
}

const ferryGallery = {
  site: 'B', top: 2.85, overlook: { x: 39.2, y: 4.25, z: -7.6 },
  cover: {}, path: [
    { x: 41.95, z: 12.86 }, { x: 39.6, z: 12.86 },
    { x: 39.6, z: -16.5 }, { x: 37.2, z: -16.5 }
  ]
}

function upperPlan(p, time, towardSouth, route, joining = false) {
  const path = route.path.slice()
  if (towardSouth) path.reverse()
  const cover = route.cover[p.team]
  return { path, cover, top: route.top, index: joining ? 2 : 0, check: time + 1, last: point(p), leaving: joining }
}

// Slots are stable even after a squadmate is eliminated. Each squad has an
// independent radio, so a sighting never leaks across teams.
const roles = ['runner', 'inside', 'flank', 'support', 'scout']
const matches = new WeakMap()
function squadFor(game, p) {
  let state = matches.get(game)
  if (!state || state.round !== game.round || state.map !== mapId || game.time < state.start) {
    const previous = state?.map === mapId && game.time >= state.start ? state : undefined
    state = {
      ...planRound(game, previous),
      round: game.round, start: game.time, map: mapId, minds: new WeakMap(),
    }
    matches.set(game, state)
  }
  let b = state.minds.get(p)
  if (!b) {
    const radio = state[p.team]
    const slot = squadSlot(game, p, radio)
    let seed = state.plan ^ (173 * (slot + 1))
    for (const c of String(p.id)) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619)
    const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296)
    b = {
      random, slot, nav, scan: 0, think: 0, route: [], memory: new Map(),
      pause: 0, burst: 0, noiseAt: 0, dodgeAt: 0, dodge: 1, check: 0,
      buddy: random(), crouchBias: random(), role: roles[slot], entry: 0,
    }
    // Use the same squad assignment as the main planner. No extra random
    // draw, and never divert a replacement bot joining away from spawn.
    if (b.role === 'flank' && !game.device && game.time - state.start < 1 && dist(p, spawns[p.team][0]) < 9) {
      const assigned = radio.orders[slot].site
      const route = mapId === 'bay' && assigned.id === 'B' ? ferryGallery : upperRoutes[mapId]
      if (route.site === assigned.id) {
        b.flank = upperPlan(p, game.time, p.team === 'b', route)
        // Rotate the exposed lift approach with the covered stair climb.
        if (mapId === 'cape' && p.team === 'a' && (state.plan & 0x2000) && game.power) {
          b.flank.pad = powerSites.cape
        }
      }
    }
    state.minds.set(p, b)
  } else if (b.nav !== nav) {
    // The Relay changes routes and cover mid-round. Keep contacts, squad
    // assignments and stair progress, but replan on this bot's next tick.
    b.nav = nav
    b.route = []
    b.last = b.goal = b.post = b.retreat = null
    b.check = b.retryAt = b.think = 0
    state[p.team].posts?.delete(p.id)
  }
  return [b, state[p.team], game.time - state.start]
}

function perceive(game, p, b, radio, skill) {
  const now = game.time
  b.scan = now + skill.scan * (.8 + .4 * b.random())
  let best = null, bestScore = Infinity
  const sourceY = eye(p)
  for (const foe of game.players) {
    if (foe.team === p.team || !foe.alive) continue
    const d = dist(p, foe)
    const previous = b.memory.get(foe.id)
    const recent = previous && now - previous.time < .55
    const heard = now - foe.lastShot < .35 && d < skill.hearing
    const footsteps = !foe.walk && !foe.crouch && d < skill.hearing * .32 &&
      Math.hypot(foe.vx, foe.vz) > 3.4 && (!b.sound || now - b.sound.time > .38)
    if ((heard && (!b.sound || b.sound.time < foe.lastShot)) || footsteps) {
      // Hearing draws attention to a general direction, including around corners.
      b.sound = { x: foe.x + (b.random() - .5) * 4, z: foe.z + (b.random() - .5) * 4, time: now }
    }
    const halfArc = Math.min(Math.PI * .45, skill.fov + (recent ? .11 : 0))
    if (Math.abs(angle(heading(p, foe) - p.yaw)) > halfArc) continue
    const top = eye(foe)
    if (!visible(p.x, p.z, foe.x, foe.z, sourceY, top)) continue
    const chest = top - (foe.crouch ? .22 : .31)
    const height = visible(p.x, p.z, foe.x, foe.z, sourceY, chest) ? chest : top
    const elapsed = recent ? Math.max(.04, now - previous.time) : 1
    const record = {
      ...point(foe), height, time: now, id: foe.id,
      ready: recent ? previous.ready : now + skill.reaction * (.87 + .28 * b.random()),
      vx: recent ? clamp((foe.x - previous.x) / elapsed, -6, 6) : 0,
      vz: recent ? clamp((foe.z - previous.z) / elapsed, -6, 6) : 0,
    }
    b.memory.set(foe.id, record)
    const priority = d * (foe.id === b.focus?.id ? .72 : 1) * (heard ? .83 : 1)
    if (priority < bestScore) { bestScore = priority; best = record }
  }
  b.focus = best
  if (best) {
    b.contact = best
    if (now >= best.ready && (!radio.report || now - radio.report.time > .35)) {
      radio.report = { ...point(best), time: now, by: p.id }
    }
  }
  for (const [id, record] of b.memory) {
    if (now - record.time > skill.memory) b.memory.delete(id)
  }
}

function upperStep(game, p, b, radio, elapsed) {
  const f = b.flank, now = game.time
  const stop = () => {
    b.flank = null
    b.route = []
    b.retryAt = b.think = 0
    b.entry = 1 // Do not double back to the ordinary ground entrance.
  }
  const stalled = now >= f.check && dist(p, f.last) < .48
  if (now >= f.check) {
    f.last = point(p)
    f.check = now + 1
  }
  const report = radio.report
  // A glimpse across the central avenue is not a reason to abandon cover.
  // The bot still aims and fires normally while closing on the flank.
  const assist = report && now - report.time < .8 && dist(p, report) < 7
  const threatened = b.focus && (dist(p, b.focus) < 7.5 || now - p.lastHurt < 1)
  const alarm = game.device || b.operator || threatened || assist || stalled || game.remaining < 16
  if (!f.index) {
    if (alarm || elapsed > (mapId === 'bay' ? 16 : 13)) return stop()
    if (f.cover && dist(p, f.cover) > 1.2) return nextStep(b, p, now, f.cover)
    f.cover = null
    if (f.pad && !game.power.used && dist(p, f.pad) > .61) return nextStep(b, p, now, f.pad)
    f.pad = null
    if (dist(p, f.path[0]) > .61) return nextStep(b, p, now, f.path[0])
    f.index = 1
  }
  // A healthy climber already over halfway up can take the lip for one
  // burst. Low health, a link or a blocked stair still calls for an exit.
  if (threatened && !f.leaving && !game.device && game.remaining > 16 && !stalled &&
      f.index === 2 && dist(p, f.path[1]) < 9 && p.hp > 50 && !p.reload && p.y > 1.5) {
    if (p.y < f.top) return f.path[2]
    f.holdUntil ??= now + .85
    if (now < f.holdUntil) {
      f.check = now + 1
      return null
    }
  }
  // The 2D planner cannot route from a riser. On an interruption, clear
  // the nearest landing first. Perception, aiming and firing remain live.
  if (alarm && !f.leaving) {
    f.leaving = true
    if (f.index === 1 || (f.index === 2 && dist(p, f.path[1]) < dist(p, f.path[2]))) {
      f.path.reverse()
      if (f.index === 1) f.index = 3
    }
  }
  if (dist(p, f.path[f.index]) < .32) f.index++
  if (f.index === f.path.length || (stalled && !p.y && free(p, p, .36))) return stop()
  return f.path[f.index]
}

// Scan a fixed, visible architectural feature on a staggered patrol rhythm.
// Opponents must still enter the ordinary view cone and pass reaction delay.
function checkOverlook(game, p, b) {
  const post = mapId === 'bay' && p.x > 0 ? ferryGallery.overlook : upperRoutes[mapId].overlook
  if (p.y > .4 || game.device?.remaining < 10 || (game.time + b.slot * 1.17) % 5.6 > 1.55 ||
      dist(p, post) > 15 || !visible(p.x, p.z, post.x, post.z, eye(p), post.y)) return null
  return post
}

function aim(game, p, b, skill, waypoint, u, dt) {
  const now = game.time
  const focus = b.focus
  const memory = b.contact && now - b.contact.time < Math.min(skill.memory, 1.7) && b.contact
  const sound = b.sound && now - b.sound.time < 1.1 && b.sound
  const watch = !focus && !memory && !sound && checkOverlook(game, p, b)
  let yaw = p.yaw, pitch = -.01
  if (focus && now >= focus.ready - skill.reaction * .55) {
    // Use a sampled track and independent drift, never an unseen live position.
    const elapsed = (now - focus.time) * skill.accuracy
    const tracked = { x: focus.x + focus.vx * elapsed, z: focus.z + focus.vz * elapsed }
    const range = Math.max(.2, dist(p, tracked))
    if (now >= b.noiseAt) {
      b.noiseAt = now + .16 + b.random() * .22
      b.noiseX = (b.random() * 2 - 1) * skill.error
      b.noiseY = (b.random() * 2 - 1) * skill.error * .67
    }
    yaw = heading(p, tracked) + b.noiseX
    pitch = Math.atan2(focus.height - eye(p), range) + b.noiseY
    if (now >= focus.ready && p.ammo > 0 && !p.reload && p.cooldown <= 0 &&
        now >= b.pause && Math.abs(angle(yaw - p.yaw)) < .012 + .3 / range &&
        Math.abs(pitch - p.pitch) < .022 + .31 / range &&
        visible(p.x, p.z, tracked.x, tracked.z, eye(p), focus.height)) {
      if (b.burst <= 0) {
        b.burst = range < 11 ? 5 + Math.floor(b.random() * 4) : 2 + Math.floor(b.random() * 3)
      }
      u.fire = true
      b.burst--
      if (!b.burst) b.pause = now + .56 - .34 * skill.accuracy + .17 * b.random()
    }
  } else if (memory && !focus) {
    yaw = heading(p, memory)
  } else if (sound && !focus) {
    yaw = heading(p, sound)
  } else if (watch) {
    yaw = heading(p, watch)
    pitch = Math.atan2(watch.y - eye(p), dist(p, watch))
  } else if (waypoint && !focus) {
    yaw = heading(p, waypoint)
  } else if (!focus) {
    const guard = b.watch || (game.device && p.team === 'a' ? game.device : spawns[p.team === 'a' ? 'b' : 'a'][0])
    yaw = heading(p, guard) + Math.sin(now * .88 + b.slot) * .76
  }
  const maxTurn = Math.max(0, dt) * skill.turn
  u.yaw = p.yaw + clamp(angle(yaw - p.yaw) * Math.min(1, dt * (7 + 13 * skill.accuracy)), -maxTurn, maxTurn)
  u.pitch = p.pitch + clamp((pitch - p.pitch) * Math.min(1, dt * 15), -maxTurn, maxTurn)
}

function steer(game, p, b, skill, waypoint, u) {
  const now = game.time
  // Walking straight through a narrow landing takes precedence over the
  // usual sidestep. Still turn and fire independently at visible contacts.
  if (b.flank?.index) {
    if (!waypoint) return
    const turn = heading(p, waypoint) - u.yaw
    u.forward = Math.cos(turn)
    u.strafe = -Math.sin(turn)
    b.moving = true
    return
  }
  let dx = 0, dz = 0
  if (waypoint) {
    const d = Math.max(.01, dist(waypoint, p))
    dx = (waypoint.x - p.x) / d
    dz = (waypoint.z - p.z) / d
    // Give runners room in lanes. Do not sidestep into a wall.
    let sx = dx, sz = dz
    for (const ally of game.players) {
      if (ally === p || !ally.alive || ally.team !== p.team) continue
      const distance = dist(p, ally)
      if (distance > 0 && distance < 1.6) {
        const w = (1.6 - distance) * .48 / distance
        sx += (p.x - ally.x) * w
        sz += (p.z - ally.z) * w
      }
    }
    if (free(p, { x: p.x + sx * .55, z: p.z + sz * .55 }, .41)) {
      dx = sx
      dz = sz
    }
  }
  if (b.focus && now >= b.focus.ready && !b.retreat && !b.urgent) {
    if (now >= b.dodgeAt) {
      b.dodge = b.random() < .5 ? -1 : 1
      b.dodgeAt = now + .5 + b.random() * .82
      b.stand = b.random() > .27 + .58 * skill.accuracy
    }
    const d = dist(b.focus, p)
    const side = b.stand ? 0 : b.dodge
    const close = d < 3 ? -.4 : d > 20 ? .32 : 0
    dx = Math.cos(u.yaw) * side - Math.sin(u.yaw) * close
    dz = -Math.sin(u.yaw) * side - Math.cos(u.yaw) * close
    if (!free(p, { x: p.x + dx * .64, z: p.z + dz * .64 }, .36)) {
      b.dodge *= -1
      dx = dz = 0
    }
    u.crouch = d > 8 && b.stand && skill.accuracy > .3 && !p.reload
    u.walk = d > 11 && !p.reload
  } else if (!waypoint && p.team === 'b' && skill.accuracy > .4) {
    u.crouch = b.crouchBias > .5
  }
  const n = Math.max(1, Math.hypot(dx, dz))
  u.forward = (-Math.sin(u.yaw) * dx - Math.cos(u.yaw) * dz) / n
  u.strafe = (Math.cos(u.yaw) * dx - Math.sin(u.yaw) * dz) / n
  b.moving = Math.abs(u.forward) + Math.abs(u.strafe) > .25
}

// Power is optional. The match owns the hold timer, charge and lift impulse,
// exactly as for a human. Cross only after clearing the edge of the deck.
function usePower(game, p, b, radio, skill, u, dt) {
  const f = b.flank
  if (b.launched != null) {
    if (!p.grounded) {
      aim(game, p, b, skill, f.path[2], u, dt)
      if (game.time - b.launched > .29) {
        const west = clamp((p.x - f.path[2].x) * 1.8, 0, 1)
        u.forward = Math.sin(u.yaw) * west
        u.strafe = -Math.cos(u.yaw) * west
      }
      return true
    }
    b.launched = null
    f.check = game.time + 1
    if (p.y > 2.7) f.index = 2
  }
  if (!game.power) return false
  const pad = powerSites[mapId]
  if (pad.effect === 'lift') {
    if (!f?.pad || dist(p, f.pad) > 2.5) return false
  } else if (!canActivatePower(game, p)) return false
  if (game.device || b.operator || b.focus || p.reload || game.remaining < 25 || game.time - p.lastHurt < 1 ||
      game.players.some(q => q !== p && q.team === p.team && q.alive && q.interact > 0 &&
        (!q.bot || pad.effect === 'lift'))) {
    if (f) f.pad = null
    return false
  }
  if (pad.effect === 'lift') {
    if (dist(p, pad) > .65) return false
    if (jumpBoost(game.power, mapId, p) > 1 && game.power.remaining > .2) {
      u.jump = true
      b.launched = game.time
      f.pad = null
      return true
    }
    if (!canActivatePower(game, p)) return false
  } else {
    // A passing B flanker opens the Arcade for a teammate in the west
    // approach. No detour, and a human at the panel gets first choice.
    if (game.players.some(q => q !== p && q.alive && q.action === 'power' &&
        (q.interact > 0 || (!q.bot && q.team === p.team)))) return false
    const gear = GEAR[p.gun]
    const holding = p.action === 'power' && p.interact > 0
    if (!holding && p.reserve > gear.reserve - gear.mag) {
      if (mapId !== 'ridge' || p.team !== 'a' || b.role !== 'flank' || radio.main.id !== 'B') return false
      if (!game.players.some(q => q !== p && q.team === p.team && q.alive &&
          q.x > 4 && q.x < relayShutter.x && q.z > -2.5 && q.z < relayShutter.z + 6)) return false
    }
  }
  if (f) f.check = game.time + 1
  u.yaw += clamp(angle(heading(p, pad.console) - p.yaw), -skill.turn * dt, skill.turn * dt)
  u.interact = true
  return true
}

export function botInput(game, p, dt) {
  const u = {
    forward: 0, strafe: 0, yaw: p.yaw, pitch: p.pitch,
    fire: false, reload: false, interact: false, crouch: false, walk: false, jump: false, slot: 0,
  }
  if (!p.alive || game.phase !== 'live') return u
  const skill = BOT_LEVELS[clamp(Math.round(game.level) - 1, 0, 9)]
  const [b, radio, elapsed] = squadFor(game, p)
  const now = game.time
  if (now >= b.scan) perceive(game, p, b, radio, skill)
  const operator = friendlyOperator(game, p)
  if (operate(game, p, b, radio, operator)) {
    u.interact = true
    return u
  }
  if (operator !== b.operator) {
    b.operator = operator
    b.think = b.retryAt = 0
    b.post = null
    radio.posts?.delete(p.id)
  }
  if (usePower(game, p, b, radio, skill, u, dt)) return u
  // A human can disconnect on a stair. Route the substitute to the closer
  // foot rather than asking the street graph to start inside a solid riser.
  if (!b.flank && p.grounded && p.y > .08) {
    const route = mapId === 'bay' && p.x > 0 ? ferryGallery : upperRoutes[mapId]
    const [, south, north] = route.path
    const width = mapId === 'bay' ? 2 : 1.3
    // The west trestle projects over the wharf beyond the stair width.
    // A replacement there must back away from the solid guard first.
    const onPier = mapId === 'bay' && route === upperRoutes.bay &&
      p.y >= route.top && dist(p, route.overlook) < 4
    if (onPier || (Math.abs(p.x - south.x) < width && p.z < south.z && p.z > north.z)) {
      b.flank = upperPlan(p, now, dist(p, south) < dist(p, north), route, true)
    }
  }
  let waypoint
  if (b.flank) waypoint = upperStep(game, p, b, radio, elapsed)
  if (!b.flank) {
    if (now >= b.think || !!game.device !== b.planted) {
      b.planted = !!game.device
      b.goal = decide(game, p, b, radio, skill, elapsed)
    }
    waypoint = nextStep(b, p, now, b.goal)
  }
  aim(game, p, b, skill, waypoint, u, dt)
  steer(game, p, b, skill, waypoint, u)
  const backup = p.inventory?.pulse
  if (p.gun !== 'pulse' && !p.ammo && !p.reserve && (backup?.ammo || backup?.reserve)) u.slot = 2
  const charging = powerSites[mapId].effect === 'charge' && inPowerField(game.power, mapId, p)
  const low = p.ammo <= GEAR[p.gun].mag * (charging ? .75 : .34)
  const safe = !b.focus && (!b.contact || now - b.contact.time > 1.2)
  u.reload = !p.reload && p.reserve > 0 && (!p.ammo || (low && safe))
  return u
}
