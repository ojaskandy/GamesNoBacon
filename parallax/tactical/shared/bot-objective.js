import { sites } from './arena.js'
import { visible, eyeHeight } from './physics.js'
import { RULES } from './rules.js'
import {
  dist, entryRoute, findCover, free, holdPosition, lane, nearAnchor, nearestTo, watchPosition
} from './bot-navigation.js'

// Only the runner's own squad sees the handoff. A power hold or an idle
// human at the site must never keep the next teammate from stepping in.
export function friendlyOperator(game, p) {
  if ((p.team === 'b') !== !!game.device) return
  return game.players.find(q => q !== p && q.alive && q.team === p.team &&
    q.interact > 0 && q.action !== 'power')
}

const holdSeconds = game => game.device ? RULES.unlink : RULES.link

// A call from an upper landing can put its x,z inside a solid stair.
// Approach the nearest street entrance without changing the sighting used to aim.
const approach = contact => free(contact, contact, .35) ? contact : nearAnchor(contact.x, contact.z)

export function squadSlot(game, p, radio) {
  const order = p.index ?? game.players.filter(q => q.team === p.team).indexOf(p)
  return (order + radio.rotation) % RULES.teamSize
}

function defend(game, p, b, radio, allies, elapsed) {
  const original = radio.orders[b.slot].site
  const bots = allies.filter(q => q.bot)
  if (allies.length === 1 && elapsed > 25) return sites[Math.floor(elapsed / 12) % sites.length]
  if (bots.length === 1) {
    const held = allies.find(q => q !== p && sites.some(s => dist(q, s) < 9))
    return held ? sites.find(s => s !== nearestTo(sites, held)) : original
  }
  // After losses, a rotation can leave every survivor on one side. Only
  // the teammate nearest the vacant terminal should cross to the other side.
  const vacant = sites.find(s => s !== original)
  const assigned = q => radio.orders[squadSlot(game, q, radio)].site
  if (bots.every(q => assigned(q) === original) && nearestTo(bots, vacant) === p) return vacant
  return original
}

function lastApproach(game, p, radio) {
  if ((p.team === 'b') !== !!game.device) return
  const left = game.device?.remaining ?? game.remaining
  if (left > 20) return
  const nearest = game.device || nearestTo(sites, p)
  const recent = radio.deploy && game.time - radio.deploy.time < 6
  const planned = game.device || (recent ? radio.deploy.site : radio.main)
  // Include a braking and detour allowance. If the planned push is too
  // far away, take the nearer terminal while still aiming at seen contacts.
  const needed = holdSeconds(game) + dist(p, planned) / 5 + 1.5
  if (left <= Math.max(game.device ? 9 : 6, needed)) return nearest
}

function cover(game, p, b, radio, target, mobile = false) {
  const site = nearestTo(sites, target)
  if (!b.post || (mobile && game.time >= b.rotateAt && !b.focus && game.device.remaining > 6)) {
    radio.posts ??= new Map()
    radio.posts.delete(p.id)
    const guard = holdPosition(site, b.slot, p.team === 'a')
    b.post = watchPosition(target, guard, b.post, [...radio.posts.values()])
    radio.posts.set(p.id, b.post)
    if (mobile) b.rotateAt = game.time + (b.role === 'scout' ? 6 : 9) + b.random()
  }
  return b.post
}

export function decide(game, p, b, radio, skill, elapsed) {
  const now = game.time
  b.think = now + skill.decision * (.78 + .48 * b.random())
  b.retreat = b.watch = null
  const helping = b.operator
  if (helping && !game.device) {
    radio.deploy = { site: nearestTo(sites, helping), time: now, by: helping.id }
  }
  b.urgent = helping ? null : lastApproach(game, p, radio)
  if (b.urgent) return b.urgent
  if (b.focus && (p.reload > 0 || !p.ammo || p.hp < 30) && b.random() < .45 + skill.accuracy * .55) {
    b.retreat = findCover(p, b.focus)
    if (b.retreat) return b.retreat
  }
  const allies = game.players.filter(q => q.team === p.team && q.alive)
  if (helping) return cover(game, p, b, radio, game.device || helping)
  if (!b.focus && b.role === 'support' && game.remaining > 12) {
    const injured = allies.find(q => q !== p && now - q.lastHurt > skill.scan &&
      now - q.lastHurt < skill.memory && dist(p, q) > 4 && dist(p, q) < 28 &&
      (!game.device || dist(q, game.device) < 10))
    if (injured) return nearAnchor(injured.x, injured.z)
  }
  const report = radio.report
  const help = report && report.by !== p.id && b.buddy < skill.teamwork &&
    now - report.time < skill.memory && now - report.time > skill.scan
  if (game.device) {
    const site = sites.find(s => s.id === game.device.site) || nearestTo(sites, game.device)
    if (p.team === 'b') {
      // A nearby human might be covering the approach, not unlinking.
      const closest = nearestTo(allies.filter(q => q.bot), game.device)
      if (closest === p || game.device.remaining < 10 || dist(closest, game.device) > 7) return game.device
    }
    if (help && dist(report, site) < 11 && dist(report, p) > 5) return approach(report)
    if (p.team === 'b') return holdPosition(site, b.slot, false)
    const mobile = b.role === 'scout' || (b.role === 'flank' && skill.accuracy > .3)
    return cover(game, p, b, radio, game.device, mobile)
  }
  if (p.team === 'b') {
    const assigned = defend(game, p, b, radio, allies, elapsed)
    const last = b.contact && now - b.contact.time < skill.memory ? b.contact : help ? report : null
    if (last && dist(p, last) > 4 && (b.slot >= 2 || dist(last, assigned) < 15 || allies.length < 3)) return approach(last)
    const order = radio.orders[b.slot]
    if (order.mid && assigned === order.site && allies.length > 2 && elapsed < radio.hold - (b.slot === 3 ? 2 : 0)) {
      return lane(order.mid)
    }
    // A shortest path to an inside post can lead the whole stack through
    // mid. Clear the outer doorway first, then fan out to watch the site.
    if (b.entry === 0 && !order.mid && order.rank && elapsed < 5 && allies.length > 2) {
      if (!last && assigned === order.site && Math.abs(p.x) < Math.abs(assigned.x) * .55 &&
          dist(p, lane(1)) < 19) return lane(.9, assigned)
      b.entry++
    }
    b.watch = assigned
    // A stack needs distinct angles, even where two map anchors coincide.
    if (b.guardSite !== assigned || b.guardNav !== b.nav) {
      radio.guards ??= new Map()
      const others = allies.filter(q => q !== p && q.bot).map(q => radio.guards.get(q.id)).filter(Boolean)
      const post = holdPosition(assigned, order.rank, false)
      b.guard = watchPosition(assigned, post, null, others)
      b.guardSite = assigned
      b.guardNav = b.nav
      radio.guards.set(p.id, b.guard)
    }
    return b.guard
  }

  const order = radio.orders[b.slot]
  const regroup = radio.deploy && now - radio.deploy.time < 6
  const rotating = order.away && (allies.length <= 2 || elapsed >= (order.feint ?? 16))
  const site = regroup ? radio.deploy.site : rotating ? radio.main : order.site
  if (!regroup && !rotating && elapsed < 14 && game.remaining > 16) {
    const entry = entryRoute(order.via, site)
    while (b.entry < entry.length && dist(p, entry[b.entry]) < 2.5) b.entry++
    if (b.entry < entry.length) return entry[b.entry]
  }
  if (help && dist(report, site) < 10 && dist(p, report) > 9 && b.role === 'support') return approach(report)
  return site
}

export function operate(game, p, b, radio, operator) {
  const site = p.team === 'a'
    ? !game.device && sites.find(s => dist(p, s) < s.r - .25)
    : game.device && dist(p, game.device) < 2.28 &&
      visible(p.x, p.z, game.device.x, game.device.z, (p.y || 0) + eyeHeight(p), .44) && game.device
  if (!site || p.y > .08 || p.grounded === false) {
    b.working = null
    return false
  }
  const now = game.time
  // Reserve the terminal briefly while the runner brakes. Once a human
  // joins, yield unless their new hold would run out the clock.
  if (!p.interact && radio.deploy && radio.deploy.by !== p.id && now - radio.deploy.time < .15 &&
      game.players.some(q => q.id === radio.deploy.by && q.bot && q.alive && Math.hypot(q.vx, q.vz) > 1.15)) {
    return false
  }
  const left = game.device?.remaining ?? game.remaining
  const mustFinish = operator && p.interact > operator.interact &&
    left <= (1 - operator.interact) * holdSeconds(game) + .1
  if (operator && !mustFinish) {
    b.working = null
    return false
  }
  const urgent = p.team === 'a' ? game.remaining < 6 : game.device.remaining < 7
  if (b.focus && !urgent && (b.working == null || now - b.working < .8)) {
    b.working = null
    return false
  }
  b.working ??= now
  radio.deploy = { site, time: now, by: p.id }
  return true
}
