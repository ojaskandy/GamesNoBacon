import { spawns, sites, activateMap } from './arena.js'
import { botInput } from './bots.js'
import { GEAR, ARMOR_PRICE } from './gear.js'
import { movePlayer, eyeHeight, traceShot, visible } from './physics.js'
import {
  POWER_HOLD, powerSites, freshPower, tickPower, canActivatePower, activatePower, jumpBoost, inPowerField
} from './power.js'
import { takeHit, recoverHealth } from './health.js'
import { RULES } from './rules.js'

export { RULES }

const names = ['Piper', 'Cove', 'Kite', 'Osei', 'Saffron', 'Juno', 'Ciro', 'Bay', 'Sora', 'Reef']
const zero = { forward: 0, strafe: 0, yaw: 0, pitch: 0 }
const capped = amount => Math.min(RULES.maxMoney, amount)
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
function random(g) {
  g.rng = (Math.imul(g.rng, 1664525) + 1013904223) >>> 0
  return g.rng / 4294967296
}

function event(g, details) {
  g.events.push({ n: ++g.eventId, time: g.time, ...details })
  if (g.events.length > 80) g.events.shift()
}

function supply(id) {
  const gear = GEAR[id]
  return { ammo: gear.mag, reserve: gear.reserve }
}

function select(p, id) {
  if (p.gun && p.inventory[p.gun]) {
    Object.assign(p.inventory[p.gun], { ammo: p.ammo, reserve: p.reserve })
  }
  p.gun = id
  p.ammo = p.inventory[id].ammo
  p.reserve = p.inventory[id].reserve
  p.reload = 0
  p.bloom = 0
  p.cooldown = Math.max(p.cooldown, 0.2)
}

function resetPlayer(p, fresh) {
  const survivor = !fresh && p.alive
  if (fresh) {
    p.kills = p.deaths = p.assists = 0
    p.money = RULES.startMoney
  }
  if (!survivor) {
    p.primary = null
    p.armor = 0
  }
  const gun = p.primary || 'pulse'
  const inventory = { pulse: supply('pulse') }
  if (p.primary) inventory[gun] = supply(gun)
  Object.assign(p, spawns[p.team][p.index], {
    y: 0, pitch: 0, vx: 0, vy: 0, vz: 0, grounded: true, jumpHeld: false, walk: false,
    crouch: false, aim: false, hp: RULES.maxHealth, alive: true, gun, inventory,
    ...inventory[gun], cooldown: 0, reload: 0, interact: 0, action: '',
    hitsTaken: 0, woundedAt: -100, healing: 0, killGun: '',
    lastShot: -100, lastHurt: -100, bloom: 0, trigger: false, attackers: {},
    wave: 0, waveReady: 0, waveHeld: false, replyAt: 0, eliminatedAt: -100, killBy: '', lastSeq: 0
  })
}

function beginRound(g, fresh = false) {
  if (g.phase === 'finished') g.roundOffset += g.round
  // A linked terminal still present at round end was lost by the defense.
  g.breachedSite = fresh ? null : g.device?.site ?? null
  g.phase = 'buy'
  g.remaining = RULES.buy
  g.device = null
  g.power = freshPower()
  g.round = fresh ? 1 : g.round + 1
  if (fresh) g.score = { a: 0, b: 0 }
  g.winner = null
  g.reason = ''
  g.feed.length = 0
  for (const p of g.players) resetPlayer(p, fresh)
  // Only reseal the Arcade after every player has returned to spawn.
  activateMap(g.map, g.power)
  event(g, { type: 'round', round: g.round })
}

export function createGame({ level = 4, mode = 'solo', seed = 1, map = 'cape' } = {}) {
  activateMap(map)
  const game = {
    mode, map, level: Math.max(1, Math.min(10, Math.round(Number(level) || 4))),
    time: 0, phase: 'buy', remaining: RULES.buy, round: 1, roundOffset: 0,
    score: { a: 0, b: 0 }, winner: null, reason: '', device: null,
    players: names.map((name, i) => ({
      name, id: i + 1, team: i < RULES.teamSize ? 'a' : 'b',
      index: i % RULES.teamSize, bot: true
    })),
    feed: [], events: [], eventId: 0, seed: seed >>> 0, rng: seed >>> 0, ticks: 0, nextId: 11
  }
  beginRound(game, true)
  return game
}

function takeSlot(g, p, id, name) {
  // A stand-in keeps this identity when leaveGame swaps its public id to
  // the bot's. A new owner of the same slot gets a fresh assist history.
  Object.assign(p, { id, assistId: id, name, bot: false, waiting: false, trigger: false, lastSeq: 0, interact: 0 })
  event(g, { type: 'join', id, name, team: p.team })
  return p
}

function sameSlot(a, b) {
  return a.team === b.team && a.index === b.index
}

export function joinGame(g, { team = 'auto', name = '' } = {}, reserved = []) {
  const open = g.players.filter(p => p.bot && !reserved.some(q => sameSlot(p, q)))
  const a = open.filter(p => p.team === 'a')
  const b = open.filter(p => p.team === 'b')
  const available = team === 'a' ? a : team === 'b' ? b : a.length >= b.length ? a : b
  const p = available.find(p => p.alive) || available[0]
  if (!p) return null
  const base = String(name).replace(/[\p{Cc}<>]/gu, '').trim().slice(0, 18) || 'Rookie'
  let unique = base
  const claimed = [...g.players, ...reserved]
  for (let i = 2; names.includes(unique) || claimed.some(other => other.name === unique); ++i) {
    unique = base.slice(0, 14) + ' ' + i
  }
  const id = g.nextId++
  if (g.mode === 'lan') {
    // Only a reserved owner's resume inherits the substitute's state. A new
    // player waiting for the round gets their own record, leaving the bot alive.
    const waiting = g.phase !== 'buy'
    const owner = waiting ? { team: p.team, index: p.index } : p
    activateMap(g.map, g.power)
    resetPlayer(owner, true)
    if (waiting) return { ...owner, name: unique, id, bot: false, alive: false, waiting, hp: 0 }
  }
  return takeSlot(g, p, id, unique)
}

export function resumeGame(g, owner) {
  if (owner.waiting && g.phase !== 'buy') return owner
  const p = g.players.find(candidate => sameSlot(candidate, owner))
  if (!p?.bot) return null
  if (owner.waiting) {
    // This is the player's first round. Never grant a bot's previous earnings.
    activateMap(g.map, g.power)
    resetPlayer(p, true)
  }
  // A disconnected player takes back the exact slot the substitute played,
  // including any damage, elimination, spending or progress since the drop.
  return takeSlot(g, p, owner.id, owner.name)
}

export function leaveGame(g, id) {
  const p = g.players.find(player => player.id === id)
  if (!p || p.bot) return
  event(g, { type: 'leave', id: p.id, name: p.name, team: p.team })
  const index = g.players.indexOf(p)
  g.players[index] = { ...p, bot: true, name: names[index], id: index + 1, interact: 0, trigger: false }
}

export function buy(g, p, id) {
  if (!p?.alive || g.phase !== 'buy' || !g.players.includes(p)) return false
  if (id === 'armor') {
    if (p.armor >= 100 || p.money < ARMOR_PRICE) return false
    p.armor = 100
    p.money -= ARMOR_PRICE
    return true
  }
  if (!Object.hasOwn(GEAR, id) || id === 'pulse' || id === p.primary) return false
  const gear = GEAR[id]
  if (p.money < gear.price) return false
  p.money -= gear.price
  if (p.primary) delete p.inventory[p.primary]
  p.primary = id
  p.inventory[id] = supply(id)
  select(p, id)
  return true
}

function buyForBots(g) {
  for (const p of g.players) {
    if (!p.bot) continue
    if (!p.primary) {
      const roll = random(g)
      if (roll < 0.14 && p.money >= GEAR.prism.price) buy(g, p, 'prism')
      else if (roll < 0.68 && p.money >= GEAR.vector.price) buy(g, p, 'vector')
      else buy(g, p, 'gust')
    }
    buy(g, p, 'armor')
  }
}

function finish(g, winner, reason) {
  ++g.score[winner]
  g.winner = winner
  g.reason = reason
  g.phase = g.score[winner] >= RULES.wins ? 'finished' : 'end'
  g.remaining = RULES[g.phase]
  g.power.active = false
  g.power.remaining = 0
  for (const p of g.players) {
    p.money = capped(p.money + (p.team === winner ? 2800 : 1950))
    p.interact = 0
    p.action = ''
    p.vx = p.vz = 0
    p.reload = 0
  }
  event(g, { type: 'result', winner, reason })
}

function tag(g, p, target, head) {
  takeHit(target, GEAR[p.gun].damage, head, g.time)
  target.attackers[p.assistId ?? p.id] = g.time
  if (target.hp > 0) return false
  target.alive = false
  target.deaths++
  target.eliminatedAt = g.time
  target.killBy = p.name
  target.killGun = p.gun
  target.interact = 0
  target.action = ''
  target.vx = target.vz = 0
  p.kills++
  p.money = capped(p.money + 300)
  for (const ally of g.players) {
    if (ally !== p && ally.team === p.team && g.time - target.attackers[ally.assistId ?? ally.id] < 8) {
      ally.assists++
      ally.money = capped(ally.money + 100)
    }
  }
  g.feed.push({ time: g.time, killer: p.name, victim: target.name, team: p.team, gun: p.gun, head })
  if (g.feed.length > 5) g.feed.shift()
  return true
}

function shoot(g, p) {
  const gear = GEAR[p.gun]
  --p.ammo
  p.cooldown = gear.interval
  p.lastShot = g.time
  const speed = Math.hypot(p.vx, p.vz)
  const spread = (gear.spread + p.bloom + speed * 0.0022 + (p.grounded ? 0 : 0.025)) *
    (p.crouch ? 0.77 : 1) * (p.aim ? 0.61 : 1)
  const offset = Math.sqrt(random(g)) * spread
  const theta = random(g) * 2 * Math.PI
  const result = traceShot(p, g.players, p.yaw + Math.sin(theta) * offset,
    p.pitch + Math.cos(theta) * offset + p.bloom * 0.38)
  p.bloom = Math.min(0.036, p.bloom + gear.kick * 0.56)
  const kill = result.hit ? tag(g, p, result.hit, result.head) : false
  event(g, {
    type: 'shot', id: p.id, team: p.team, gun: p.gun,
    x: p.x, y: p.y + eyeHeight(p), z: p.z, tx: result.x, ty: result.y, tz: result.z,
    hit: result.hit?.id || null, kill, head: Boolean(result.head)
  })
}

function load(g, p) {
  const gear = GEAR[p.gun]
  if (p.reload > 0 || p.ammo >= gear.mag || p.reserve <= 0) return
  p.reload = gear.reload
  event(g, { type: 'reload', id: p.id, gun: p.gun })
}

function equipment(g, p, input, dt) {
  p.cooldown = Math.max(0, p.cooldown - dt)
  p.bloom = Math.max(0, p.bloom - dt * 0.046)
  const slot = input.slot === 1 ? p.primary : input.slot === 2 ? 'pulse' : null
  if (slot && slot !== p.gun) {
    select(p, slot)
    event(g, { type: 'swap', id: p.id, gun: p.gun })
  }
  if (p.reload > 0) {
    const charged = powerSites[g.map].effect === 'charge' && inPowerField(g.power, g.map, p)
    p.reload = Math.max(0, p.reload - dt * (charged ? 2 : 1))
    if (!p.reload) {
      const count = Math.min(GEAR[p.gun].mag - p.ammo, p.reserve)
      p.ammo += count
      p.reserve -= count
    }
  }
  if (g.phase !== 'live' || p.interact > 0) return
  if (input.reload || p.ammo === 0) load(g, p)
  const pressed = input.fire && (GEAR[p.gun].auto || p.bot || !p.trigger)
  if (pressed && p.reload <= 0 && p.cooldown <= 0 && p.ammo > 0) shoot(g, p)
  p.trigger = Boolean(input.fire)
}

function objective(g, p, input, dt) {
  const s = p.team === 'a' && p.y <= 0.02 && !g.device && sites.find(site => distance(p, site) <= site.r)
  const canUnlink = p.team === 'b' && g.device && distance(p, g.device) <= 2.5 &&
    visible(p.x, p.z, g.device.x, g.device.z, p.y + eyeHeight(p), 0.44)
  const action = s ? 'Link ' + s.id : canUnlink ? 'Unlink ' + g.device.site : canActivatePower(g, p) ? 'power' : ''
  if (p.action !== action) p.interact = 0
  p.action = action
  if (!p.action || !p.grounded || !input.interact || Math.hypot(p.vx, p.vz) > 1.15) {
    p.interact = 0
    return
  }
  p.reload = 0
  p.interact += dt / (s ? RULES.link : canUnlink ? RULES.unlink : POWER_HOLD)
  if (p.interact < 1 - 1e-8) return
  if (action === 'power') {
    if (activatePower(g, p)) {
      event(g, { type: 'power', id: p.id, team: p.team, effect: powerSites[g.map].effect })
      // Clear all concurrent holds, including players already simulated on this tick.
      for (const player of g.players) {
        if (player.action !== 'power') continue
        player.interact = 0
        player.action = ''
      }
    }
    return
  }
  p.money = capped(p.money + 400)
  p.interact = 0
  p.action = ''
  if (s) {
    g.device = { x: p.x, z: p.z, site: s.id, remaining: RULES.signal }
    g.remaining = RULES.signal
    event(g, { type: 'link', id: p.id, site: s.id })
  } else {
    event(g, { type: 'unlink', id: p.id, site: g.device.site })
    g.device = null
    finish(g, 'b', 'Signal unlinked')
  }
}

// One short visual greeting during the buy phase. Never replicate the
// tracking method or any body measurements. A nearby bot can wave back.
function greet(g,p,input,dt) {
  if (g.phase !== 'buy' || input.aim || input.fire || input.interact || p.reload) {
    p.wave=p.replyAt=0
    p.waveHeld=!!input.wave
    return
  }
  p.wave=Math.max(0,p.wave-dt)
  const raised=!p.bot && input.wave && !p.waveHeld && g.time>=p.waveReady
  p.waveHeld=!!input.wave
  if(raised || (p.bot && p.replyAt && g.time>=p.replyAt)){
    p.wave=1.6
    p.replyAt=0
    p.waveReady=g.time+2.8
    if(raised && g.mode==='solo'){
      const neighbor=g.players.filter(q=>q.bot&&q.team===p.team&&q.alive&&g.time>=q.waveReady)
        .sort((a,b)=>distance(a,p)-distance(b,p))[0]
      if(neighbor)neighbor.replyAt=g.time+.52
    }
  }
}

function tickPlayer(g, p, input, dt) {
  if (g.phase==='buy' || p.wave)greet(g,p,input,dt)
  if (!p.alive) return
  if (input.seq != null) p.lastSeq = input.seq
  p.aim = Boolean(input.aim)
  if (g.phase === 'live') {
    movePlayer(p, input, dt, jumpBoost(g.power, g.map, p))
    objective(g, p, input, dt)
  } else {
    p.yaw = input.yaw ?? p.yaw
    p.pitch = input.pitch ?? p.pitch
  }
  equipment(g, p, input, dt)
}

export function step(g, inputs = new Map(), dt = 1 / 60) {
  if (!Number.isFinite(dt) || dt <= 0 || dt > 0.1) throw new RangeError('Expected a 0–100 ms step')
  activateMap(g.map, g.power)
  g.time += dt
  g.ticks++
  g.remaining -= dt
  if (g.phase === 'end' || g.phase === 'finished') {
    if (g.remaining <= 1e-8) beginRound(g, g.phase === 'finished')
    return
  }
  if (g.phase === 'buy' && g.remaining <= 1e-8) {
    buyForBots(g)
    g.phase = 'live'
    g.remaining = RULES.live
    event(g, { type: 'start' })
  }
  if (g.device) g.device.remaining = Math.max(0, g.remaining)
  tickPower(g.power, dt)
  // Apply recovery before any shots so the order of the players cannot affect it.
  if (g.phase === 'live') {
    for (const p of g.players) if (p.alive && !p.bot) recoverHealth(p, g.time, dt)
  }
  // Rotate the first update so neither team consistently wins same-tick contacts.
  for (let i = 0; i < g.players.length; ++i) {
    const p = g.players[(i + g.ticks) % g.players.length]
    if (!p.alive) continue
    let input = p.bot && g.phase === 'live' ? botInput(g, p, dt) : inputs.get(p.id)
    if (!input) input = { ...zero, yaw: p.yaw, pitch: p.pitch }
    tickPlayer(g, p, input, dt)
    if (g.phase === 'end' || g.phase === 'finished') return
  }
  if (g.phase !== 'live') return
  if (!g.players.some(p => p.team === 'b' && p.alive)) finish(g, 'a', 'Tide eliminated')
  else if (!g.device && !g.players.some(p => p.team === 'a' && p.alive)) finish(g, 'b', 'Ember eliminated')
  else if (g.remaining <= 1e-8) {
    if (g.device) finish(g, 'a', 'Uplink complete')
    else finish(g, 'b', 'Time expired')
  }
}
