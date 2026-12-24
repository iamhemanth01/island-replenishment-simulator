/* Data checks for the control tower engine. Run: node ct/check.js
   Exits with code 1 if any check fails. */
'use strict';
const net = require('./network-island.js');
const E = require('./engine.js');

let failed = 0;
function check(name, ok, detail) {
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (detail ? '  [' + detail + ']' : ''));
  if (!ok) failed++;
}
const f1 = x => x.toFixed(1), usd = x => '$' + Math.round(x).toLocaleString('en-US');
const SEED = 2026;
const none = { closeNode: null, closeFromDay: 0, closeWeeks: 0, response: 'wait', tripActions: [] };
const close = (resp, node) => ({ closeNode: node || 'H-KIN', closeFromDay: 15, closeWeeks: 2, response: resp, tripActions: [] });

const markets = net.nodes.filter(n => n.type === 'market');
const TOTAL = markets.reduce((s, m) => s + m.salesM, 0);
check('35 markets: 25 by sea, 10 by road', markets.length === 35 && markets.filter(m => m.road).length === 10, String(markets.length));
check('market sales sum to $648M', TOTAL === 648, String(TOTAL));
check('8 direct sea markets, 17 hub-fed', markets.filter(m => m.tier === 1).length === 8 && markets.filter(m => m.tier >= 2).length === 17);

const base = E.run(net, none, SEED), again = E.run(net, none, SEED);
check('same seed gives the same result', JSON.stringify(base.totals) === JSON.stringify(again.totals));
check('84 days recorded', base.days.length === 84, String(base.days.length));

let worst = 0, worstAt = '';
for (const k in base.ledger) {
  const l = base.ledger[k];
  const gap = Math.abs(l.opening + l.arrivals - l.sales - l.writeoffs - l.shipped - l.closing);
  if (gap > worst) { worst = gap; worstAt = k; }
}
check('stock balance holds for every node and product', worst <= 0.5, 'worst gap ' + worst.toFixed(3) + ' cases at ' + worstAt);

const over = base.trips.filter(t => t.load > t.capacity + 1e-6);
check('no trip is loaded above capacity', over.length === 0, over.length + ' over');
check('every trip has a load', base.trips.every(t => t.load > 0));

const sum = k => base.days.reduce((s, d) => s + d.cost[k], 0);
check('freight total equals the daily sum', Math.abs(sum('freight') - base.totals.freight$) < 1);
check('holding total equals the daily sum', Math.abs(sum('holding') - base.totals.holding$) < 1);
check('write-off total equals the daily sum', Math.abs(sum('writeoff') - base.totals.writeoff$) < 1);

const T = base.totals;
check('base fill rate is 90 to 99.5%', T.fillPct >= 90 && T.fillPct <= 99.5, f1(T.fillPct) + '%');
check('base cost-to-serve is 5 to 16%', T.costToServePct >= 5 && T.costToServePct <= 16, f1(T.costToServePct) + '%');
check('base days of stock is 20 to 110', T.daysOfStock >= 20 && T.daysOfStock <= 110, f1(T.daysOfStock));
check('base on-time trips is 55 to 95%', T.onTimeTripsPct >= 55 && T.onTimeTripsPct <= 95, f1(T.onTimeTripsPct) + '%');
check('sold never exceeds demand', T.sold <= T.demand + 1e-6);
check('annualised sales are close to $648M', Math.abs(T.demand * net.econ.price * 365 / 84 / 1e6 - TOTAL) < 90,
  usd(T.demand * net.econ.price * 365 / 84));

for (const hub of ['H-KIN', 'H-POS']) {
  const w = E.run(net, close('wait', hub), SEED), d = E.run(net, close('divert', hub), SEED), a = E.run(net, close('faster', hub), SEED);
  check(hub + ' closed, wait: fill falls below base', w.totals.fillPct < T.fillPct - 0.2, f1(w.totals.fillPct) + '% vs ' + f1(T.fillPct) + '%');
  check(hub + ' closed, divert: recovers fill', d.totals.fillPct > w.totals.fillPct + 0.1, f1(d.totals.fillPct) + '%');
  check(hub + ' closed, divert: has an extra cost', d.totals.extraCost$ > 0, usd(d.totals.extraCost$));
  check(hub + ' closed, faster mode: recovers fill', a.totals.fillPct > w.totals.fillPct + 0.1, f1(a.totals.fillPct) + '%');
  check(hub + ' closed, faster mode: has an extra cost', a.totals.extraCost$ > 0, usd(a.totals.extraCost$));
  check(hub + ' closed: a blocked-node exception appears', w.days[16].exceptions.some(x => x.type === 'blocked_node'));
  const cmp = E.compare(w, d);
  check(hub + ' closed: verdict names the recovered sales', /recovers/.test(cmp.verdict), cmp.verdict);
}

const modes = {}; base.trips.forEach(t => { modes[t.kind] = (modes[t.kind] || 0) + 1; });
check('trips run by road and by sea', modes.road > 100 && modes.ocean > 20 && modes.feeder > 50, JSON.stringify(modes));
check('no truck carries more than a truckload', base.trips.filter(t => t.kind === 'road').every(t => t.load <= net.econ.truckCases + 1e-6));
const dl = E.run(net, { ...none, delay: { mode: 'sea', days: 4, fromDay: 15, weeks: 3 } }, SEED);
check('sea delay scenario: more late trips and lower fill', dl.totals.lateTrips > T.lateTrips && dl.totals.fillPct < T.fillPct, dl.totals.lateTrips + ' late, ' + f1(dl.totals.fillPct) + '%');
const sp = E.run(net, { ...none, spike: { node: 'R-01', pct: 40, fromDay: 15, weeks: 2 } }, SEED);
check('demand spike scenario: more demand and lower fill', sp.totals.demand > T.demand && sp.totals.fillPct < T.fillPct, f1(sp.totals.fillPct) + '%');
const tf = E.run(net, { ...none, stockActions: [{ type: 'transfer', from: 'H-POS', to: 'H-KIN', product: 'fast', qty: 2000, day: 10 }] }, SEED);
const tft = tf.trips.find(t => t.transfer);
check('stock transfer creates a trip and an extra cost', !!tft && Math.abs(tft.load - 2000) < 1 && tf.totals.extraCost$ > 0, tft ? tft.id + ' ' + usd(tf.totals.extraCost$) : 'none');
let wg = 0; for (const k in tf.ledger) { const l = tf.ledger[k]; wg = Math.max(wg, Math.abs(l.opening + l.arrivals - l.sales - l.writeoffs - l.shipped - l.closing)); }
check('stock balance still holds after a transfer', wg <= 0.5, wg.toFixed(3));

let threw = '';
try { E.run(net, { closeNode: 'H-KIN', closeFromDay: 80, closeWeeks: 6, response: 'divert', tripActions: [] }, SEED); }
catch (e) { threw = e.message; }
check('closure running past the horizon is clipped', threw === '', threw);

threw = '';
let mk;
try { mk = E.run(net, close('divert', 'M-01'), SEED); } catch (e) { threw = e.message; }
check('closing a market with "divert" does not fail', threw === '', threw);
check('divert is reported as unavailable for a market', E.canDivert(net, 'M-01') === false && E.canDivert(net, 'H-KIN') === true);

const same = E.compare(base, again);
check('identical scenarios: all differences are zero', same.rows.every(r => r.diff === 0));
check('identical scenarios: verdict says they are the same', /same/.test(same.verdict), same.verdict);

const zero = base.days.every(d => Object.values(d.stock).every(n => Object.values(n).every(p =>
  isFinite(p.daysCover) && (p.onHand > 0 || p.daysCover === 0))));
check('days of cover is always a finite number, and 0 when stock is 0', zero);

const late = base.trips.find(t => t.lateDays >= 2 && t.milestones.departed.actual >= 5 && t.milestones.departed.actual <= 30);
if (late) {
  const day = late.milestones.departed.actual + 1;
  const ex = E.run(net, { ...none, tripActions: [{ tripId: late.id, action: 'expedite', day }] }, SEED);
  const t2 = ex.trips.find(t => t.id === late.id);
  check('expediting a late trip brings its arrival forward', t2 && t2.milestones.arrived.actual < late.milestones.arrived.actual,
    late.id + ': day ' + late.milestones.arrived.actual + ' to ' + (t2 && t2.milestones.arrived.actual));
  check('expediting has an extra cost', ex.totals.extraCost$ > 0, usd(ex.totals.extraCost$));
} else check('a late trip exists to expedite', false);

// an action on a trip booked the same day must take effect
{
  const same = base.trips.find(t => t.kind === 'road' && t.orderDay === 33), h = E.run(net, { ...none, tripActions: [{ tripId: same.id, action: 'hold', day: 33 }] }, SEED).trips.find(t => t.id === same.id);
  check('holding a trip booked today moves its arrival', h.milestones.arrived.actual === same.milestones.arrived.actual + 3, same.id + ': day ' + same.milestones.arrived.actual + ' to ' + h.milestones.arrived.actual);
}
// combining and skipping half-empty trucks
const pair = (() => { const g = {}; base.trips.forEach(t => { if (t.kind === 'road' && t.orderDay >= 20 && t.orderDay <= 60) (g[t.laneId + t.orderDay] = g[t.laneId + t.orderDay] || []).push(t); }); return Object.values(g).find(x => x.length === 2 && x[0].load + x[1].load < 3300); })();
if (pair) {
  const c = E.run(net, { ...none, tripActions: [{ tripId: pair[1].id, into: [pair[0].id], action: 'combine', day: pair[0].orderDay }] }, SEED), a = c.trips.find(t => t.id === pair[0].id);
  check('combining two trucks removes one and fills the other', !c.trips.some(t => t.id === pair[1].id) && a.load > pair[0].load && a.load <= net.econ.truckCases + 0.01, pair[0].id + ': ' + Math.round(pair[0].load) + ' to ' + Math.round(a.load) + ' cases');
  check('combining saves money', c.totals.extraCost$ < 0, usd(c.totals.extraCost$));
  let w2 = 0; for (const k in c.ledger) { const l = c.ledger[k]; w2 = Math.max(w2, Math.abs(l.opening + l.arrivals - l.sales - l.writeoffs - l.shipped - l.closing)); }
  check('stock balance still holds after combining', w2 <= 0.5, w2.toFixed(3));
} else check('two half-empty trucks exist to combine', false);

// possible futures, used to test options
const Fday = E.WARM + 32, cap = E.run(net, none, SEED, { capture: Fday }), S0 = cap.snap;
const cont = E.run(net, none, SEED, { resume: S0 });
check('continuing from the snapshot gives the same result as the full run', Math.abs(cont.lostSales$ - T.lostSales$) < 0.01 && Math.abs(cont.extraCost$ - T.extraCost$) < 0.01);
const fr = k => E.run(net, none, SEED, { resume: S0, key: 'f' + k }), fut = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(fr);
check('the same future gives the same result twice', fr(3).lostSales$ === fut[3].lostSales$);
check('different futures differ', new Set(fut.map(f => Math.round(f.lostSales$))).size === fut.length);
check('demand up to today is the same in every future', Object.keys(S0.fd.f1).every(m => net.products.every(p => S0.fd.f1[m][p.id].slice(0, Fday + 1).every((v, i) => v === S0.demand[m][p.id][i]))));
const ratio = Object.keys(S0.fd.f1).reduce((a, m) => { net.products.forEach(p => { for (let k = 0; k < 10; k++) for (let i = Fday + 1; i < 168; i++) { a[0] += S0.fd['f' + k][m][p.id][i]; a[1] += S0.demand[m][p.id][i]; } }); return a; }, [0, 0]);
check('future demand averages close to the live run (within 10%)', Math.abs(ratio[0] / ratio[1] - 1) < 0.10, f1(100 * ratio[0] / ratio[1]) + '%');

// responses to delays and demand jumps
{
  const day = { fromDay: 34, weeks: 3 }, ev = { road: { delay: { mode: 'road', days: 2, ...day } }, sea: { delay: { mode: 'sea', days: 4, ...day } }, jump: { spike: { nodes: ['R-01', 'R-02', 'R-03'], pct: 40, ...day } } };
  for (const k in ev) {
    const run = o => E.run(net, { ...none, ...ev[k], planDay: 34, ...o }, SEED), w = run({ response: 'wait' }), m = run({ response: 'more' });
    check(k + ': ordering more recovers sales', m.totals.lostSales$ < w.totals.lostSales$, usd(w.totals.lostSales$) + ' to ' + usd(m.totals.lostSales$));
    check(k + ': nothing changes before the plan day', m.days.slice(0, 33).every((d, i) => d.sold === base.days[i].sold));
    check(k + ': leaving the event out gives the base case', Math.abs(run({ response: 'wait', dry: true }).totals.lostSales$ - T.lostSales$) < 1);
  }
  const f = E.run(net, { ...none, ...ev.sea, planDay: 34, response: 'fly' }, SEED);
  const p = r => E.run(net, { ...none, closeNode: 'M-05', closeFromDay: 34, closeWeeks: 3, response: r, planDay: 34 }, SEED), pw = p('wait'), pf = p('fly');
  check('port closed: flying recovers sales', pf.totals.lostSales$ < pw.totals.lostSales$, usd(pw.totals.lostSales$) + ' to ' + usd(pf.totals.lostSales$));
  check('sea: flying covers gaps and costs extra', f.totals.extraCost$ > 0 && f.trips.some(t => t.mode === 'air'), usd(f.totals.extraCost$));
}
// an order placed ahead of its usual departure, and a raise that ends
{
  const e = E.run(net, { ...none, stockActions: [{ type: 'early', to: 'M-19', day: 33 }] }, SEED), x = e.trips.filter(t => t.kind !== 'road' && /e$/.test(t.id));
  check('an early order adds one trip and costs a premium', x.length === 1 && x[0].orderDay === 33 && x[0].to === 'M-19' && e.totals.extraCost$ > 0, x.length ? x[0].id + ' ' + usd(e.totals.extraCost$) : 'none');
  const f = u => E.run(net, { ...none, stockActions: [{ type: 'level', to: 'R-02', product: 'fast', days: 6, day: 33, until: u }] }, SEED), av = (r, a, b) => r.days.slice(a, b).reduce((s, d) => s + d.stock['R-02'].fast.onHand, 0);
  check('a temporary raise ends after its last day', av(f(54), 40, 56) > av(base, 40, 56) && av(f(54), 66, 84) < av(f(undefined), 66, 84));
}
// a lasting change of stock level
const lvl = d => E.run(net, { ...none, stockActions: [{ type: 'level', to: 'R-02', product: 'fast', days: d, day: 33 }] }, SEED);
const up3 = lvl(3), dn3 = lvl(-3), mean = r => r.days.slice(40).reduce((s, x) => s + x.stock['R-02'].fast.onHand, 0) / r.days.slice(40).length;
check('raising a stock level raises the stock, lowering it lowers it', mean(up3) > mean(base) && mean(dn3) < mean(base), Math.round(mean(dn3)) + ' / ' + Math.round(mean(base)) + ' / ' + Math.round(mean(up3)) + ' cases');
check('a stock level change leaves the days before it untouched', up3.days.slice(0, 33).every((d, i) => d.stock['R-02'].fast.onHand === base.days[i].stock['R-02'].fast.onHand));

// one day of trucks: every case is carried once, no truck is overfilled, and the best plan is never dearer
{
  const D = require('./day.js'), O = [['R-01', 'MX', 5040, .605, 1, 9], ['R-02', 'MX', 3360, 1.119, 1, 2], ['R-05', 'MX', 3120, 1.046, 2, 0], ['R-06', 'MX', 1320, .658, 3, 8.2], ['R-09', 'CO', 1680, 1.129, 2, 5]].map(x => ({ id: x[0], fleet: x[1], cases: x[2], rate: x[3], every: x[4], cover: x[5], price: 25, trucks: Math.ceil(x[2] / 3000) }));
  let bad = 0, runs = 0;
  for (const vol of [-20, -10, 0, 5, 10, 20, 30]) for (const fuel of [-10, 0, 30]) for (const short of [0, 2, 4]) {
    const ch = { vol, fuel, rate: 0, short, shortAt: 'MX' }, now = D.current(O, ch); let last = null;
    for (const o of [{}, { two: true }, { two: true, big: 2 }, { two: true, big: 2, hold: 50 }]) {
      const p = D.best(O, ch, o), got = {}; runs++;
      p.trucks.forEach(t => { t.stops.forEach(s => { got[s.id] = (got[s.id] || 0) + s.cases; }); if (t.stops.reduce((a, s) => a + s.cases, 0) > t.size + .01) bad++; }); p.held.forEach(h => { got[h.id] = (got[h.id] || 0) + h.cases; });
      if (O.some(x => Math.abs(got[x.id] - x.cases * (1 + vol / 100)) > .01) || p.cost > now.cost + .01 || (last !== null && p.cost > last + .51) || p.bigs > (o.big || 0)) bad++;
      last = p.cost;
    }
  }
  check('truck plans: all cases carried, none overfilled, more options never cost more', bad === 0, runs + ' plans');
  const z = D.current(O, {}), f = D.current(O, { fuel: 10 });
  check('truck plans: 10% dearer fuel adds 2.1% to the cost', Math.abs(f.cost / z.cost - 1.021) < 1e-6);
  check('truck plans: a place short of stock never has its load held', !D.best(O, {}, { hold: 50 }).held.some(h => h.id === 'R-05' || h.id === 'R-02') && D.best(O, {}, { hold: 50 }).held.some(h => h.id === 'R-06'));
  check('truck plans: missing trucks cost more to replace', D.current(O, { short: 2, shortAt: 'MX' }).cost === z.cost + 2000);
}
// the cost parts of a truck, and changes that differ by place or by mode
{
  const D = require('./day.js'), O = [{ id: 'R-01', fleet: 'MX', cases: 6000, trucks: 2, rate: 1, every: 1, cover: 9, price: 25 }], c = ch => D.current(O, ch).cost, z = c({});
  check('truck cost parts add up to the whole', Math.abs(Object.values(D.A.share).reduce((a, b) => a + b, 0) - 1) < 1e-9 && Math.abs(c({ fuel: 10, wage: 10, lease: 10, maint: 10, ins: 10, toll: 10, other: 10 }) / z - 1.1) < 1e-9);
  const P = (o, ch) => D.current([{ ...O[0], ...o }], ch || {}).otif;
  check('on time in full: the lane rate by itself, lower with last-minute trucks or a longer road, and a waiting load counts as missed', Math.abs(P({}) - 86) < 1e-9 && P({}, { missing: { MX: 1 } }) < 86 && P({}, { longer: { 'R-01': 20 } }) < 86 && D.best([{ ...O[0], cases: 6300, every: 1 }], {}, { hold: 50 }).otif < 86);
  check('better mileage saves fuel, a longer road costs more', c({ mpg: 10 }) < z && c({ longer: { 'R-01': 10 } }) > z && c({ longer: { 'R-02': 10 } }) === z);
  const g = x => E.run(net, { ...none, planDay: 34, response: 'wait', ...x }, SEED), dem = (h, id) => h.days.reduce((a, d) => a + d.stock[id].fast.demand, 0);
  const two = g({ spike: { nodes: ['R-01', 'M-19'], pcts: { 'R-01': 30, 'M-19': -20 }, fromDay: 34, len: 10 } });
  check('places can change by different amounts', dem(two, 'R-01') > dem(base, 'R-01') && dem(two, 'M-19') < dem(base, 'M-19') && dem(two, 'R-02') === dem(base, 'R-02'));
  const same = g({ delay: { by: { road: 2, sea: 0 }, fromDay: 34, len: 14 } }), old = g({ delay: { mode: 'road', days: 2, fromDay: 34, weeks: 2 } });
  const eo = x => g({ response: 'early', planDay: 33, ...x }).trips.filter(t => /e$/.test(t.id) && t.kind !== 'road').length;
  check('ordering early works for a delay on its own', eo({ delay: { by: { road: 0, sea: 4 }, fromDay: 34, len: 14 }, earlyAt: ['M-19'] }) === 1 && eo({ delay: { by: { road: 0, sea: 4 }, fromDay: 34, len: 14 } }) > 1);
  const cl = (r, n) => E.run(net, { closeNode: 'H-KIN', closeFromDay: 34, ...n, response: r, planDay: 34 }, SEED).totals;
  check('a closure in days matches one in weeks, and diverting joins other responses', cl('divert', { closeLen: 21 }).lostSales$ === cl('divert', { closeWeeks: 3 }).lostSales$ && cl('more+divert', { closeLen: 21 }).lostSales$ === cl('divert', { closeLen: 21 }).lostSales$);
  check('delays set by mode match a delay on one mode', same.totals.lostSales$ === old.totals.lostSales$ && same.totals.lostSales$ !== base.totals.lostSales$);
}
// every lost sale has a cause, and the causes add up to what was lost
{
  let bad = 0; base.days.forEach(d => { const w = d.why.reduce((a, x) => a + x[2], 0); if (Math.abs(w - (d.demand - d.sold)) > 0.5 || d.why.some(x => !['late', 'spike', 'low'].includes(x[3]))) bad++; });
  check('lost sales by cause add up to all lost sales, every day', bad === 0 && base.days.some(d => d.why.length), base.days.length + ' days');
}
// demand changes for one product, joined responses, and falling demand
{
  const sp = (o, r, x) => E.run(net, { ...none, spike: { nodes: ['R-01', 'M-19'], pct: 30, fromDay: 34, weeks: 2, ...o }, planDay: 34, response: r || 'wait', ...x }, SEED), sum = (h, p) => h.days.reduce((a, d) => a + d.stock['R-01'][p].demand, 0);
  check('a change can be limited to one product', sum(sp({ product: 'slow' }), 'slow') > sum(base, 'slow') && sum(sp({ product: 'slow' }), 'fast') === sum(base, 'fast'));
  check('demand can fall as well as rise', sum(sp({ pct: -20 }), 'fast') < sum(base, 'fast'));
  const j = sp({}, 'more+early'), k = sp({}, 'more');
  check('responses can be joined', j.trips.filter(t => t.to === 'M-19' && /e$/.test(t.id)).length === 1 && !k.trips.some(t => t.to === 'M-19' && /e$/.test(t.id)));
}

console.log('\nBase case: fill ' + f1(T.fillPct) + '%, cost-to-serve ' + f1(T.costToServePct) + '%, days of stock ' + f1(T.daysOfStock) +
  ', on-time trips ' + f1(T.onTimeTripsPct) + '%, shelf life left ' + f1(T.shelfLeftPct) + '%, trips ' + base.trips.length);
console.log(failed ? '\n' + failed + ' check(s) FAILED' : '\nAll checks passed');
process.exit(failed ? 1 : 0);
