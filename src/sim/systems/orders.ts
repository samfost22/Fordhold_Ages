import { UNITS } from '../data';
import { len } from '../math';
import { noteOrder } from '../near';
import { afloat, tileOf } from '../world';
import type { Order, Unit, World } from '../types';
import { acquire, attack, idle } from './combat';
import { construct } from './construction';
import { gather, returnCargo } from './gathering';
import { follow, heal, rest } from './healing';
import { sight, travel } from './movement';
import { findWork } from './production';
import { astray, haul } from './towns';
import { ferry, freight, waitAshore } from './crossings';
import { escort, patrol } from './seafight';
import { board, fetch, land } from './ships';
import { soldier } from './soldiers';
import { trade } from './trade';

export function setOrder(u: Unit, o: Order | null): void { noteOrder(u, o); u.order = o; u.goal = null; u.path = []; u.state = o ? u.state : 'idle'; }

/** Unit state machine: the order says what the unit wants, `state` records what it did this tick. */
export function stepUnit(w: World, u: Unit): void {
  if (u.cooldown > 0) u.cooldown--;
  if (u.volley > 0) u.volley--;
  if (u.block !== undefined) return soldier(w, u);
  const o = u.order;
  if (!o) return u.type === 'healer' ? rest(w, u) : idle(w, u);
  switch (o.kind) {
    case 'gather': return gather(w, u, o);
    case 'return': return returnCargo(w, u, o);
    case 'build': return construct(w, u, o);
    case 'attack': return attack(w, u, o);
    case 'heal': return heal(w, u, o);
    case 'haul': return haul(w, u, o);
    case 'trade': return trade(w, u, o);
    case 'board': return board(w, u, o);
    case 'fetch': return fetch(w, u, o);
    case 'land': return land(w, u, o);
    case 'cross': return waitAshore(w, u, o);
    case 'ferry': return ferry(w, u, o);
    case 'freight': return freight(w, u, o);
    case 'patrol': return patrol(w, u, o);
    case 'escort': return escort(w, u, o);
    case 'rank': return;
    case 'move':
      if (o.to !== undefined && astray(w, u, o.to)) return;
      if (o.aggressive && u.type === 'healer') { if (!follow(w, u, o)) return; }
      else if (o.aggressive && --u.think <= 0) {
        u.think = 8;
        const t = acquire(w, u, UNITS[u.type].sight, !afloat(u));
        if (t) return setOrder(u, { kind: 'attack', target: t.id, resume: o });
      }
      u.state = 'moving';
      if (o.via) {
        const { x, y, near } = o.via;
        if (len(tileOf(u.x) - x, tileOf(u.y) - y) > near && !travel(w, u, { x, y, size: 0 })) return;
        u.order = { kind: 'move', x: o.x, y: o.y, aggressive: o.aggressive, ...(o.to !== undefined && { to: o.to }) };
        if (sight(w, u, o.x, o.y)) { u.goal = { x: o.x, y: o.y, size: 0 }; u.path = [o.y * w.size + o.x]; return; }
      }
      if (travel(w, u, { x: o.x, y: o.y, size: 0 })) { setOrder(u, null); if (o.to !== undefined && u.type === 'villager') findWork(w, u); }
  }
}
