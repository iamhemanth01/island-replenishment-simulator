/* Control tower prototype: shared state, helpers, charts and the map. Synthetic data. */
(function () {
  'use strict';
  var NET = window.CT_NETWORK, ENG = window.CTEngine, SEED = 2026, H = ENG.HORIZON;
  var TODAY = window.CT_TODAY || 33;                       // the simulated day that is shown as "today"
  var NODE = {}; NET.nodes.forEach(function (n) { NODE[n.id] = n; });
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var C = { ok: '#1a9c5b', warn: '#d98a00', bad: '#d93a3a', held: '#7a5af5', muted: '#98a2b3', accent: '#1f6feb', ink: '#1b2430', grid: '#e9ecf1' };
  var PALETTE = ['#1f6feb', '#1a9c5b', '#d98a00', '#7a5af5', '#d93a3a', '#0e9aa7'];

  // ---------------------------------------------------------------- helpers
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(v) {
    var a = Math.abs(v), s = v < 0 ? '-' : '';
    if (a >= 1e6) return s + '$' + (a / 1e6).toFixed(a >= 1e7 ? 1 : 2) + 'M';
    if (a >= 1e3) return s + '$' + Math.round(a / 1e3) + 'K';
    return s + '$' + Math.round(a);
  }
  function num(v) { return Math.round(v).toLocaleString('en-US'); }
  function pct(v, d) { return v.toFixed(d === undefined ? 1 : d) + '%'; }
  function hash01(str) { var h = 2166136261; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 10000) / 10000; }
  function clock() { var d = new Date(); return (d.getHours() * 60 + d.getMinutes()) / 1440; }
  function dateOf(day) { var d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + (day - TODAY)); return d; }
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fmtDate(day) { var d = dateOf(day); return d.getDate() + ' ' + MON[d.getMonth()] + ' ' + d.getFullYear(); }
  function fmtDay(day) {
    if (day === null || day === undefined) return '–';
    if (day === TODAY) return 'Today';
    if (day === TODAY + 1) return 'Tomorrow';
    if (day === TODAY - 1) return 'Yesterday';
    var d = dateOf(day); return DOW[d.getDay()] + ' ' + d.getDate() + ' ' + MON[d.getMonth()];
  }
  function fmtTime(f) { var m = Math.round(f * 1440); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }
  function nowText() { var d = new Date(); return DOW[d.getDay()] + ' ' + d.getDate() + ' ' + MON[d.getMonth()] + ' ' + d.getFullYear() + ' · ' + fmtTime(clock()); }
  function load(key, def) { try { var v = localStorage.getItem('ct2.' + key); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
  function save(key, val) { try { localStorage.setItem('ct2.' + key, JSON.stringify(val)); } catch (e) { /* storage is optional */ } }
  function modeName(t) { return t.mode === 'road' ? 'Truck' : (t.mode === 'air' ? 'Air' : (t.kind === 'ocean' ? 'Vessel' : 'Feeder')); }

  // carriers are made-up names, assigned to lanes so that each lane keeps the same carrier
  var CARRIERS = { 'F-VER': ['Sierra Road Freight', 'Golfo Express'], 'F-CTG': ['Altiplano Carga', 'Costa Norte Transportes'], feeder: ['Tradewind Feeders', 'Leeward Island Lines'], ocean: ['Blue Reef Lines', 'Meridian Ocean'], air: ['Caribair Cargo'] };
  var CARRIER_NAMES = Object.keys(CARRIERS).reduce(function (a, k) { return a.concat(CARRIERS[k]); }, []);
  function carrierOf(t) {
    var list = t.mode === 'air' ? CARRIERS.air : (t.mode === 'road' ? (CARRIERS[t.from] || CARRIERS['F-VER']) : (t.kind === 'ocean' ? CARRIERS.ocean : CARRIERS.feeder));
    return list[Math.floor(hash01(String(t.laneId || t.to)) * list.length) % list.length];
  }

  // ---------------------------------------------------------------- roles and permissions
  var ROLES = [
    { id: 'admin', name: 'Administrator', site: 'Head office', about: 'Full access, manages roles and settings' },
    { id: 'lead', name: 'Control tower lead', site: 'Mexico City', about: 'Runs the day: sees everything, acts on trips and stock' },
    { id: 'transport', name: 'Transport planner', site: 'Veracruz plant', about: 'Manages trips and carriers' },
    { id: 'inventory', name: 'Inventory planner', site: 'Kingston hub', about: 'Manages stock and replenishment' },
    { id: 'viewer', name: 'Viewer', site: 'Head office', about: 'Read-only access to the live view and dashboards' }
  ].concat(load('roles', null) || []);      // the administrator's own roles come after the built-in ones
  var PERMS = [
    { id: 'view.tower', name: 'See the control tower', group: 'See' },
    { id: 'view.trips', name: 'See trips', group: 'See' },
    { id: 'view.inventory', name: 'See inventory', group: 'See' },
    { id: 'view.simulation', name: 'See simulations', group: 'See' },
    { id: 'view.analytics', name: 'See analytics', group: 'See' },
    { id: 'view.data', name: 'See master data', group: 'See' },
    { id: 'act.trips', name: 'Act on trips (expedite, hold, re-route)', group: 'Do' },
    { id: 'act.stock', name: 'Adjust orders and stock', group: 'Do' },
    { id: 'edit.scenarios', name: 'Create and run scenarios', group: 'Do' },
    { id: 'edit.dashboards', name: 'Build dashboards', group: 'Do' },
    { id: 'use.copilot', name: 'Use the copilot', group: 'Do' },
    { id: 'edit.data', name: 'Upload master data', group: 'Do' },
    { id: 'manage.workflows', name: 'Set up alert and notification rules', group: 'Admin' },
    { id: 'view.audit', name: 'See the full audit log, not only own actions', group: 'Admin' },
    { id: 'manage.roles', name: 'Manage roles and settings', group: 'Admin' }
  ];
  function defaultPerms() {
    var all = {}, m = {};
    PERMS.forEach(function (p) { all[p.id] = true; });
    var set = function (ids) { var o = {}; PERMS.forEach(function (p) { o[p.id] = ids.indexOf(p.id) >= 0; }); return o; };
    m.admin = clone(all);
    m.lead = clone(all); m.lead['manage.roles'] = false;
    m.transport = set(['view.tower', 'view.trips', 'view.inventory', 'view.analytics', 'view.data', 'act.trips', 'use.copilot', 'view.simulation', 'edit.scenarios']);
    m.inventory = set(['view.tower', 'view.trips', 'view.inventory', 'view.simulation', 'view.analytics', 'view.data', 'act.stock', 'edit.scenarios', 'use.copilot']);
    m.viewer = set(['view.tower', 'view.analytics']);
    return m;
  }

  var state = {
    role: load('role', 'lead'), perms: load('perms', null) || defaultPerms(),
    tab: 'tower', live: { tripActions: [], stockActions: [] }, hist: null, plan: null,
    sel: { trip: null, node: null }, mapFilter: { mode: 'all', show: 'all', routes: false },
    work: {}, log: [], apiKey: ''
  };
  // settings saved before a permission existed get its default; a role that no longer exists falls back to the lead
  (function () { var d = defaultPerms(); Object.keys(d).forEach(function (r) { state.perms[r] = Object.assign({}, d[r], state.perms[r]); }); if (!ROLES.some(function (r) { return r.id === state.role; })) state.role = 'lead'; })();
  function can(p) { return state.role === 'admin' || !!(state.perms[state.role] && state.perms[state.role][p]); }
  function roleName(id) { for (var i = 0; i < ROLES.length; i++) if (ROLES[i].id === id) return ROLES[i].name; return id; }
  function saveRoles() { save('roles', ROLES.filter(function (r) { return r.custom; })); save('perms', state.perms); }
  function roleOf(id) { return ROLES.filter(function (r) { return r.id === id; })[0] || ROLES[1]; }
  // the place an entry is about: the trip's destination, or the places named in it
  function placeIn(text) {
    var t = text.match(/\b[TFVA]\d+-\d+[a-z]*\b/), by = t && state.hist && tripsById(state.hist)[t[0]]; if (by) return NODE[by.to].name;
    var hit = NET.nodes.map(function (n) { return [text.indexOf(n.name), n.name]; }).filter(function (x) { return x[0] >= 0; }).sort(function (a, b) { return a[0] - b[0]; }).map(function (x) { return x[1]; });
    return hit.length ? hit.slice(0, 2).join(', ') + (hit.length > 2 ? ' and ' + (hit.length - 2) + ' more' : '') : 'Whole network';
  }
  function kindOf(text) { return /^(Approved|Expedited|Held for|Re-routed|Dismissed)/.test(text) ? 'Decision' : (/the role "/.test(text) ? 'Access' : /scenario/.test(text) ? 'Simulation' : (/^(Asked|Told|Sent to|Opened a claim)/.test(text) ? 'Message' : (/^Downloaded/.test(text) ? 'Download' : 'Settings'))); }
  // every entry has the exact time, who did it (a person, the AI or a rule), where they are based and the place it concerns.
  // o: when, by, kind, place, quiet (no message at the bottom of the screen)
  function log(text, who, o) {
    o = o || {}; var p = function (n) { return String(n).padStart(2, '0'); }, d = o.when || new Date(), by = o.by || (!who ? 'Person' : 'AI'), i = 0;
    var e = { when: d, date: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), at: p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()), who: who || roleName(state.role), by: by, from: by === 'Person' ? roleOf(state.role).site : 'System', kind: o.kind || kindOf(text), place: o.place || placeIn(text), text: text };
    while (i < state.log.length && state.log[i].when > d) i++; state.log.splice(i, 0, e);
    if (!o.quiet && window.CT && window.CT.onLog) window.CT.onLog(e);
  }
  function guard(perm) { return can(perm) ? '' : ' disabled title="Your role cannot do this"'; }

  // ---------------------------------------------------------------- runs
  var cache = {};
  function runScenario(sc) {
    var full = Object.assign({ closeNode: null }, sc, {
      tripActions: state.live.tripActions.concat(sc.tripActions || []),
      stockActions: state.live.stockActions.concat(sc.stockActions || [])
    });
    var key = JSON.stringify(full);
    if (!cache[key]) cache[key] = ENG.run(NET, full, SEED);
    return cache[key];
  }
  function rerun() {
    state.hist = runScenario({});
    if (!state.plan) state.plan = ENG.run(NET, { closeNode: null }, SEED);   // the plan with no actions taken today
  }
  // Test actions across many possible futures. Everything up to today is the same in each; from tonight, demand, delays and
  // arrival estimates are drawn again. Each action is compared with doing nothing in the same future.
  var FUTURES = 20, snap = null, baseRuns = {}, outCache = {};
  function outlook(sc) {
    var live = state.live, lk = JSON.stringify(live), key = lk + JSON.stringify([sc.tripActions || [], sc.stockActions || []]), k;
    if (outCache[key]) return outCache[key];
    if (!snap) snap = ENG.run(NET, { closeNode: null }, SEED, { capture: ENG.WARM + TODAY - 1 }).snap;
    var go = function (extra, k) {
      return ENG.run(NET, { closeNode: null, tripActions: live.tripActions.concat(extra.tripActions || []), stockActions: live.stockActions.concat(extra.stockActions || []) }, SEED, { resume: snap, key: 'f' + k });
    };
    if (!baseRuns[lk]) { baseRuns[lk] = []; for (k = 0; k < FUTURES; k++) baseRuns[lk].push(go({}, k)); }
    if (sc.baseOnly) return baseRuns[lk];
    // when a departure is changed, trucks that have to run later because of it count against the saving
    var trucks = (sc.tripActions || []).some(function (a) { return a.action === 'combine' || a.action === 'skip'; });
    // a lasting change of stock level also changes what it costs to hold that stock
    var level = (sc.stockActions || []).some(function (a) { return a.type === 'level'; });
    var hold = 0, sales = 0, cost = 0, nets = [], wins = 0, hurt = {};
    var w = sc.watch, still = 0, was = 0, hit = function (run) { var q = 0; run.lostOn.forEach(function (o) { if (o[1] === w[0] && o[2] === w[1] && o[0] > w[2]) q += o[3]; }); return q > 1500 ? 1 : 0; };
    for (k = 0; k < FUTURES; k++) {
      var b = baseRuns[lk][k], r = go(sc, k), s = b['lostSales$'] - r['lostSales$'], c = r['extraCost$'] - b['extraCost$'] + (trucks ? r.laterTrucks - b.laterTrucks : 0) - (level ? b['holding$'] - r['holding$'] : 0), n = s * NET.econ.margin - c;
      if (w) { was += hit(b); still += hit(r); }
      sales += s; cost += c; hold += (b['holding$'] - r['holding$']) / FUTURES; nets.push(n); if (n > 0) wins++;
      Object.keys(r.lostAt).forEach(function (id) { var d = r.lostAt[id] - (b.lostAt[id] || 0); if (d > 1000) { hurt[id] = hurt[id] || { name: NODE[id].name, times: 0, lost: 0 }; hurt[id].times++; hurt[id].lost += d / FUTURES; } });
    }
    var worst = null, sorted = nets.slice().sort(function (x, y) { return x - y; }), cut = Math.floor(FUTURES * 0.1), net = nets.reduce(function (x, y) { return x + y; }, 0) / FUTURES;
    Object.keys(hurt).forEach(function (id) { var h = hurt[id]; if (h.times >= FUTURES / 4 && (!worst || h.lost > worst.lost)) worst = h; });
    // holding saved: the carrying cost of stock that is no longer there; cash: the average stock value it frees until the end of the model
    return (outCache[key] = { was: was, still: still, holding: hold, cash: hold * 365 / NET.econ.carry / (H - TODAY), sales: sales / FUTURES, cost: cost / FUTURES, net: net, wins: wins, n: FUTURES, nets: sorted, lo: sorted[cut], hi: sorted[FUTURES - 1 - cut],
      hurt: worst, ok: net > 0 && wins >= FUTURES / 2 });
  }
  // one scenario in every future: totals from today on, so a scenario can be compared with another in the same future
  var futCache = {}, netCache = {};
  // the network with other costs from today on: econ replaces figures, freight { road, sea } changes lane rates by a percentage
  function netWith(econ, freight) {
    if (!econ && !freight) return NET;
    var k = JSON.stringify([econ, freight]), f = freight || {}; if (netCache[k]) return netCache[k];
    return (netCache[k] = Object.assign({}, NET, { econ: Object.assign({}, NET.econ, econ || {}), lanes: NET.lanes.map(function (l) { return f[l.mode] ? Object.assign({}, l, { costPerCase: l.costPerCase * (1 + f[l.mode] / 100) }) : l; }) }));
  }
  function futures(sc) {
    var live = state.live, key = JSON.stringify([live, sc]), out = [], k;
    if (futCache[key]) return futCache[key];
    outlook({ baseOnly: true });
    var net = netWith(sc.econ, sc.freight), past = JSON.parse(snap.json).tot, gone = past.freight + past.holding + past.writeoff + past.extra;
    for (k = 0; k < FUTURES; k++) {
      var r = ENG.run(net, Object.assign({ closeNode: null, tripActions: live.tripActions, stockActions: live.stockActions }, sc), SEED, { resume: snap, key: 'f' + k });
      out.push({ demand: r.demand - past.demand, sold: r.sold - past.sold, cost: r['cost$'] - gone, late: r.late, margin: net.econ.margin, carry: net.econ.carry, hold: r['holding$'] - past.holding, lostAt: r.lostAt, demandAt: r.demandAt, linesAt: r.linesAt, fullAt: r.fullAt });
    }
    return (futCache[key] = out);
  }
  function averageOf(runs) {
    var o = { demand: 0, sold: 0, cost: 0, late: 0, hold: 0 }; runs.forEach(function (r) { Object.keys(o).forEach(function (k) { o[k] += r[k] / runs.length; }); });
    o.fill = 100 * o.sold / o.demand; o.lost = (o.demand - o.sold) * NET.econ.price;
    o.profit = o.sold * NET.econ.price * runs[0].margin - o.cost; o.cts = 100 * o.cost / (o.sold * NET.econ.price); o.stock = o.hold * 365 / runs[0].carry / (H - TODAY + 1);   // average value of the stock held
    return o;
  }
  // profit of a against b: margin on what is sold, less every running cost
  function versus(a, b) {
    var nets = a.map(function (x, i) { return NET.econ.price * (x.sold * x.margin - b[i].sold * b[i].margin) - (x.cost - b[i].cost); });
    return { net: nets.reduce(function (x, y) { return x + y; }, 0) / nets.length, wins: nets.filter(function (v) { return v > 0.5; }).length, n: nets.length };
  }
  // the plan a position is measured against: expected demand (promotions included), and the stock range the ordering rule aims for
  function planFor(node, pid) {
    outlook({ baseOnly: true });
    var m = NODE[node], p = NET.products.filter(function (x) { return x.id === pid; })[0], l = NET.lanes.filter(function (x) { return x.to === node; })[0], mu = m.salesM * 1e6 / NET.econ.price / 365 * p.share, lead = (l.prep === undefined ? 2 : l.prep) + l.transitDays + (l.customs === false ? 0 : 1);
    var safety = 1.65 * snap.cvOf[node] * p.cvMult * 7 * Math.sqrt((l.departEveryDays + lead) / 7);
    var over = function (n) { var a = 0, e = 0, up = 0; for (var d = Math.max(1, TODAY - n + 1); d <= TODAY; d++) { var x = state.hist.days[d - 1].stock[node][pid].demand, z = mu * (p.promoted && snap.promo[node][ENG.WARM + d - 1] ? 1.5 : 1); a += x; e += z; if (x > 1.1 * z) up++; } return { actual: a, plan: e, pct: 100 * (a / e - 1), up: up }; };
    var every = l.departEveryDays, t = ENG.WARM + TODAY - 1;
    return { mu: mu, safety: safety, high: safety + every, every: every, lead: lead, nextOrder: every - (((t - l.offset) % every + every) % every), over: over };
  }
  // one location's stock, day by day, in every future
  function trackStock(node) {
    var out = [], k; outlook({ baseOnly: true });
    for (k = 0; k < FUTURES; k++) out.push(ENG.run(NET, { closeNode: null, tripActions: state.live.tripActions, stockActions: state.live.stockActions }, SEED, { resume: snap, key: 'f' + k, track: node }).track);
    return out;
  }
  function nextPromo(node) {      // promotions are planned ahead, so the next one is known
    outlook({ baseOnly: true }); var p = snap.promo[node], i = snap.t, a; while (i < p.length && !p[i]) i++; if (i >= p.length || i > snap.t + 28) return null;
    a = i; while (i < p.length && p[i]) i++; return [a - ENG.WARM + 1, i - ENG.WARM];
  }
  // every open trip followed through the same futures: how often it is late, and how often its destination runs short while waiting for it
  var riskCache = {};
  function tripRisk() {
    var lk = JSON.stringify(state.live), runs = outlook({ baseOnly: true }), mid = function (a) { a.sort(function (x, y) { return x - y; }); return a[Math.floor((a.length - 1) / 2)]; };
    var open = tripsAt(state.hist, TODAY, clock()).filter(function (v) { var a = v.trip.milestones.arrived.actual; return v.status !== 'arrived' && (a === null || a > TODAY); });
    if (!riskCache[lk]) {
      var by = {};
      open.forEach(function (v) { by[v.id] = { late: 0, short: 0, loss: 0, outs: [], arr: [], prods: {} }; });
      runs.forEach(function (r) {
        var lost = {}, first = {};
        r.lostOn.forEach(function (x) {      // each lost sale is charged to the next delivery that brings that product
          var next = null, nd = 1e9;
          open.forEach(function (v) { var a = r.arrivedOn[v.id]; if (v.trip.to === x[1] && v.trip.contents[x[2]] > 0 && a > x[0] && a < nd) { nd = a; next = v.id; } });
          if (!next) return;
          lost[next] = (lost[next] || 0) + x[3]; if (first[next] === undefined) first[next] = x[0]; by[next].prods[x[2]] = (by[next].prods[x[2]] || 0) + x[3];
        });
        r.hubOut.forEach(function (x) {      // a hub that empties is charged to the next vessel that refills it
          var next = null, nd = 1e9;
          open.forEach(function (v) { var a = r.arrivedOn[v.id]; if (v.trip.to === x[1] && v.trip.contents[x[2]] > 0 && a > x[0] && a < nd) { nd = a; next = v.id; } });
          if (next && !lost[next]) { lost[next] = 2001; first[next] = x[0]; by[next].prods[x[2]] = (by[next].prods[x[2]] || 0) + 1; }
        });
        open.forEach(function (v) {
          var b = by[v.id], a = r.arrivedOn[v.id]; if (a === undefined) a = H;
          b.arr.push(a); if (a > v.trip.milestones.arrived.planned) b.late++;
          if (lost[v.id] > 2000) { b.short++; b.outs.push(first[v.id]); } b.loss += (lost[v.id] || 0) / FUTURES;
        });
      });
      Object.keys(by).forEach(function (id) { var b = by[id]; b.arrive = mid(b.arr); b.out = b.outs.length ? mid(b.outs) : null; b.prod = Object.keys(b.prods).sort(function (x, y) { return b.prods[y] - b.prods[x]; })[0] || null; });
      riskCache[lk] = by;
    }
    return open.filter(function (v) { return riskCache[lk][v.id]; }).map(function (v) { return Object.assign({ v: v }, riskCache[lk][v.id]); });
  }
  function tripsById(hist) {
    if (!hist._byId) { hist._byId = {}; hist.trips.forEach(function (t) { hist._byId[t.id] = t; }); }
    return hist._byId;
  }
  // totals for a window of days, used for "to date" and "ahead" views
  function windowTotals(hist, from, to) {
    var d = 0, s = 0, cost = 0, extra = 0, units = 0;
    for (var i = from; i <= to; i++) {
      var x = hist.days[i - 1]; d += x.demand; s += x.sold;
      cost += x.cost.freight + x.cost.holding + x.cost.writeoff + x.cost.extra; extra += x.cost.extra;
      units += x.kpi['stockValue$'];
    }
    var late = hist.trips.filter(function (t) { var p = t.milestones.arrived.planned; return p >= from && p <= to && t.lateDays >= 2; }).length;
    var sales = s * NET.econ.price;
    return { demand: d, sold: s, fillPct: d > 0 ? 100 * s / d : 100, 'lostSales$': (d - s) * NET.econ.price, 'sales$': sales,
      'cost$': cost, 'extra$': extra, costToServePct: sales > 0 ? 100 * cost / sales : 0, lateTrips: late,
      daysOfStock: d > 0 ? (units / (to - from + 1)) / NET.econ.cogs / (d / (to - from + 1)) : 0 };
  }

  // ---------------------------------------------------------------- where every trip is right now
  function bearing(a, b) { var dy = b[0] - a[0], dx = (b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180); return (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360; }
  function lateColor(t, status) { return status === 'held' ? C.held : (t.lateDays >= 2 ? C.bad : (t.lateDays >= 1 ? C.warn : C.ok)); }
  function tripsAt(hist, day, f) {
    // f: share of the day that has passed (1 = end of day). Returns one record per trip that exists on this day.
    var by = tripsById(hist), p1s = hist.days[day - 1].tripPos, p0s = day >= 2 ? hist.days[day - 2].tripPos : {}, out = [];
    Object.keys(p1s).forEach(function (id) {
      var t = by[id]; if (!t) return;
      var p1 = p1s[id], p0 = p0s[id], phase = 0.2 + 0.6 * hash01(id), status = p1.status;
      var a = p0 ? [p0.lat, p0.lon] : t.path[0].slice(), b = [p1.lat, p1.lon], pos = b, g = f;
      if (f < 1) {
        if (p1.status === 'arrived' && p1.arrived === day) {
          if (f < phase) { status = p0 && p0.status === 'at_customs' ? 'at_customs' : 'in_transit'; g = f / phase; } else { g = 1; }
        } else if (p1.departed === day) {
          if (f < phase) { status = 'loading'; g = 0; a = t.path[0].slice(); } else { g = (f - phase) / (1 - phase); a = t.path[0].slice(); }
        } else if (p0) { status = p1.status === 'at_customs' && p0.status !== 'at_customs' && f < phase ? 'in_transit' : p1.status; }
        pos = [a[0] + (b[0] - a[0]) * g, a[1] + (b[1] - a[1]) * g];
      }
      var dest = t.path[t.path.length - 1], moving = status === 'in_transit';
      var head = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) > 0.01 ? bearing(a, b) : bearing(pos, dest);
      // before it leaves, a trip is on plan: any delay is a risk, not yet a fact
      var left = status !== 'planned' && status !== 'loading', held = left ? 0 : 3 * state.live.tripActions.filter(function (a) { return a.tripId === id && a.action === 'hold'; }).length, late = left ? t.lateDays : held;
      out.push({ trip: t, id: id, lat: pos[0], lon: pos[1], heading: head, status: status, moving: moving, late: late, eta: left ? t.etaDay : t.milestones.arrived.planned + held, etd: t.milestones.departed.planned + held,
        onMap: status === 'in_transit' || status === 'at_customs' || status === 'held', color: left ? lateColor(t, status) : (held ? C.warn : C.ok),
        arrivesAt: p1.status === 'arrived' && p1.arrived === day ? phase : null });
    });
    return out;
  }
  var STATUS = { planned: 'Planned', loading: 'Loading', in_transit: 'On the way', at_customs: 'At customs', arrived: 'Delivered', held: 'Held' };

  // ---------------------------------------------------------------- charts
  function axisFmt(opt, v) { return opt.fmt ? opt.fmt(v) : v.toFixed(0) + (opt.unit || ''); }
  // round numbers for a chart's axis
  function ticks(lo, hi, n) {
    var raw = (hi - lo) / (n || 4) || 1, p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), f = raw / p, st = (f <= 1 ? 1 : (f <= 2 ? 2 : (f <= 2.5 ? 2.5 : (f <= 5 ? 5 : 10)))) * p, out = [], a = Math.floor(lo / st + 1e-9) * st;
    for (var v = a; v < hi + st * 0.999; v += st) out.push(+v.toFixed(10)); return out;
  }
  function lineChart(labels, series, opt) {
    opt = opt || {};
    var W = opt.w || 720, Hh = opt.h || 230, L = 52, R = 14, T = 12, B = 28, n = labels.length, lo = Infinity, hi = -Infinity;
    series.forEach(function (s) { s.data.forEach(function (v) { if (v === null) return; lo = Math.min(lo, v); hi = Math.max(hi, v); }); });
    if (opt.target !== undefined) { lo = Math.min(lo, opt.target); hi = Math.max(hi, opt.target); }
    var pad = (hi - lo) * 0.12 || 1; lo -= pad; hi += pad;
    if (opt.min !== undefined) lo = opt.min; if (opt.max !== undefined) hi = opt.max; if (hi <= lo) hi = lo + 1;
    var tk = null; if (opt.nice) { tk = ticks(lo, hi); if (opt.cap !== undefined) tk = tk.filter(function (v) { return v <= opt.cap + 1e-9; }); lo = tk[0]; hi = tk[tk.length - 1]; }
    var x = function (i) { return L + (W - L - R) * (n > 1 ? i / (n - 1) : 0.5); }, y = function (v) { return T + (Hh - T - B) * (1 - (v - lo) / (hi - lo)); };
    var s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + Hh + '">';
    if (opt.band) s += '<rect x="' + x(opt.band[0]) + '" y="' + T + '" width="' + Math.max(2, x(opt.band[1]) - x(opt.band[0])) + '" height="' + (Hh - T - B) + '" fill="' + C.held + '" opacity="0.10"/>';
    (tk || [0, 1, 2, 3, 4].map(function (g) { return lo + (hi - lo) * g / 4; })).forEach(function (v) { s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="' + C.grid + '"/><text x="' + (L - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + axisFmt(opt, v) + '</text>'; });
    if (opt.target !== undefined && opt.target > lo && opt.target < hi) s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(opt.target) + '" y2="' + y(opt.target) + '" stroke="' + C.ink + '" stroke-dasharray="6 4" stroke-width="1.2"/><text x="' + (W - R - 4) + '" y="' + (y(opt.target) - 5) + '" text-anchor="end" style="fill:' + C.ink + '">' + esc(opt.targetLabel || 'target') + '</text>';
    var step = Math.ceil(n / (opt.w && opt.w < 720 ? 7 : (opt.w ? 20 : 12)));
    for (var i = 0; i < n; i += step) s += '<text x="' + x(i) + '" y="' + (Hh - 8) + '" text-anchor="' + (i === n - 1 && n > 1 ? 'end' : 'middle') + '">' + esc(labels[i]) + '</text>';
    series.forEach(function (se, k) {      // a missing value breaks the line; a value on its own is drawn as a dot
      var col = se.color || PALETTE[k % 6], run = [], flush = function () {
        if (run.length === 1) s += '<circle cx="' + run[0][0] + '" cy="' + run[0][1] + '" r="3" fill="' + col + '"/>';
        else if (run.length) s += '<polyline fill="none" stroke="' + col + '" stroke-width="2.2" ' + (se.dash ? 'stroke-dasharray="5 4" ' : '') + 'points="' + run.map(function (q) { return q.join(','); }).join(' ') + '"/>'; run = []; };
      se.data.forEach(function (v, i) { if (v === null) flush(); else run.push([x(i).toFixed(1), y(Math.max(lo, Math.min(hi, v))).toFixed(1)]); }); flush();
    });
    if (opt.marker !== undefined) s += '<line x1="' + x(opt.marker) + '" x2="' + x(opt.marker) + '" y1="' + T + '" y2="' + (Hh - B) + '" stroke="' + C.ink + '" stroke-dasharray="2 3"/><text x="' + (x(opt.marker) + 4) + '" y="' + (T + 10) + '">' + esc(opt.markerLabel || 'today') + '</text>';
    return s + '</svg>' + key(series);
  }
  function key(series) {
    return series.length > 1 || series[0].name ? '<div class="key">' + series.map(function (se, k) { return '<span><i style="background:' + (se.color || PALETTE[k % 6]) + '"></i>' + esc(se.name) + '</span>'; }).join('') + '</div>' : '';
  }
  function barChart(labels, series, opt) {
    opt = opt || {};
    var W = opt.w || 720, Hh = opt.h || 230, L = 52, R = 14, T = 16, B = 44, hi = 0;
    series.forEach(function (s) { s.data.forEach(function (v) { hi = Math.max(hi, v); }); }); hi = hi * 1.15 || 1; var tk = opt.nice ? ticks(0, hi) : null; if (tk) hi = tk[tk.length - 1];
    var gw = (W - L - R) / labels.length, bw = Math.min(46, gw * 0.72 / series.length);
    var y = function (v) { return T + (Hh - T - B) * (1 - v / hi); }, s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + Hh + '">';
    (tk || [0, 1, 2, 3, 4].map(function (g) { return hi * g / 4; })).forEach(function (v) { s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="' + C.grid + '"/><text x="' + (L - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + axisFmt(opt, v) + '</text>'; });
    labels.forEach(function (lab, i) {
      var x0 = L + gw * i + (gw - bw * series.length) / 2;
      series.forEach(function (se, j) {
        var v = se.data[i];
        s += '<rect x="' + (x0 + bw * j) + '" y="' + y(v) + '" width="' + (bw - 3) + '" height="' + Math.max(0, Hh - B - y(v)) + '" fill="' + (se.color || PALETTE[j % 6]) + '" rx="2"><title>' + esc(lab) + ': ' + axisFmt(opt, v) + '</title></rect>';
        if (labels.length * series.length <= 16) s += '<text x="' + (x0 + bw * j + (bw - 3) / 2) + '" y="' + (y(v) - 4) + '" text-anchor="middle">' + axisFmt(opt, v) + '</text>';
      });
      var words = String(lab).split(' '), half = Math.ceil(words.length / 2);
      s += '<text x="' + (L + gw * i + gw / 2) + '" y="' + (Hh - 26) + '" text-anchor="middle">' + esc(words.slice(0, half).join(' ')) + '</text>';
      if (words.length > 1) s += '<text x="' + (L + gw * i + gw / 2) + '" y="' + (Hh - 13) + '" text-anchor="middle">' + esc(words.slice(half).join(' ')) + '</text>';
    });
    return s + '</svg>' + key(series);
  }
  function dataTable(labels, series, opt) {
    opt = opt || {};
    return '<div class="scroll"><table class="grid"><thead><tr><th></th>' + series.map(function (s) { return '<th class="r">' + esc(s.name || 'Value') + '</th>'; }).join('') + '</tr></thead><tbody>' +
      labels.map(function (l, i) { return '<tr><td>' + esc(l) + '</td>' + series.map(function (s) { return '<td class="r">' + (s.data[i] === null ? '' : axisFmt(opt, s.data[i])) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
  }

  // ---------------------------------------------------------------- map (Leaflet when it loads, a drawn map when it does not)
  var GLYPH = {
    road: '<path d="M1 4h9v7H1zM10.6 6h2.6L15 8.4V11h-4.4zM4 11.3a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm8 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z"/>',
    sea: '<path d="M1.5 9h13l-2 4.2h-9zM5 5.2h6V8H5zM7 2.2h2v2.4H7z"/>',
    air: '<path d="M8 1l1.2 5 5.3 3v1.5L9.2 9l-.4 3.5 1.7 1.2V15L8 14.2 5.5 15v-1.3l1.7-1.2L6.8 9 1.5 10.5V9l5.3-3z"/>'
  };
  function glyph(mode) { return '<svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true">' + (GLYPH[mode] || GLYPH.sea) + '</svg>'; }
  var BOUNDS = [[1.5, -106], [28, -58]];
  function MapView(el, opt) {
    this.el = el; this.opt = opt || {}; this.bounds = this.opt.bounds || BOUNDS;
    if (window.L) {
      var m = this.map = window.L.map(el, { zoomSnap: 0.25, scrollWheelZoom: false, attributionControl: true });
      window.L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', { maxZoom: 9, attribution: 'Tiles &copy; Esri' }).addTo(m);
      this.layer = window.L.layerGroup().addTo(m);
      m.fitBounds(this.bounds, { animate: false });
      var self = this; setTimeout(function () { if (self.map) { m.invalidateSize({ animate: false }); m.fitBounds(self.bounds, { animate: false }); } }, 80);
    } else {
      el.innerHTML = '<svg class="svgmap" viewBox="0 0 1000 540" preserveAspectRatio="xMidYMid meet"></svg>';
      var me = this;
      el.onclick = function (e) {
        var g = e.target.closest ? e.target.closest('[data-v],[data-n]') : null; if (!g) return;
        if (g.getAttribute('data-v') && me.opt.onVehicle) me.opt.onVehicle(g.getAttribute('data-v'));
        else if (g.getAttribute('data-n') && me.opt.onNode) me.opt.onNode(g.getAttribute('data-n'));
      };
    }
  }
  MapView.prototype.destroy = function () { if (this.map) { this.map.stop(); this.map.remove(); this.map = null; } };
  MapView.prototype.draw = function (d) {
    // d: {nodes:[{id,lat,lon,kind,name,color,label}], vehicles:[{id,lat,lon,heading,mode,color,title,sel}], routes:[{path,color,dash,weight}]}
    var self = this, L = window.L;
    if (this.map) {
      this.layer.clearLayers();
      d.routes.forEach(function (r) { L.polyline(r.path, { color: r.color, weight: r.weight || 2, dashArray: r.dash || null, opacity: r.opacity || 0.9, interactive: false }).addTo(self.layer); });
      d.nodes.forEach(function (n) {
        var html = '<span class="nd nd-' + n.kind + '" style="--c:' + n.color + '"></span>' + (n.label ? '<span class="ndl">' + esc(n.name) + '</span>' : '');
        var mk = L.marker([n.lat, n.lon], { icon: L.divIcon({ className: 'ndwrap', html: html, iconSize: [12, 12], iconAnchor: [6, 6] }), zIndexOffset: n.kind === 'market' ? 0 : 200 }).addTo(self.layer);
        mk.bindTooltip(n.title || n.name);
        if (self.opt.onNode) mk.on('click', function () { self.opt.onNode(n.id); });
      });
      d.vehicles.forEach(function (v) {
        var html = '<div class="veh' + (v.sel ? ' sel' : '') + '" style="--c:' + v.color + '"><span class="ptr" style="transform:rotate(' + Math.round(v.heading) + 'deg)"></span>' + glyph(v.mode) + '</div>';
        var mk = L.marker([v.lat, v.lon], { icon: L.divIcon({ className: 'vehwrap', html: html, iconSize: [24, 24], iconAnchor: [12, 12] }), zIndexOffset: v.sel ? 900 : 500 }).addTo(self.layer);
        mk.bindTooltip(v.title);
        if (self.opt.onVehicle) mk.on('click', function () { self.opt.onVehicle(v.id); });
      });
      return;
    }
    var b = this.bounds, X = function (lon) { return 1000 * (lon - b[0][1]) / (b[1][1] - b[0][1]); }, Y = function (lat) { return 540 * (1 - (lat - b[0][0]) / (b[1][0] - b[0][0])); };
    var s = '<rect width="1000" height="540" fill="#f1f4f8"/>';
    d.routes.forEach(function (r) { s += '<polyline fill="none" stroke="' + r.color + '" stroke-width="' + (r.weight || 2) + '" ' + (r.dash ? 'stroke-dasharray="' + r.dash + '" ' : '') + 'points="' + r.path.map(function (p) { return X(p[1]).toFixed(1) + ',' + Y(p[0]).toFixed(1); }).join(' ') + '"/>'; });
    d.nodes.forEach(function (n) {
      var x = X(n.lon), y = Y(n.lat);
      s += '<g data-n="' + n.id + '" style="cursor:pointer"><title>' + esc(n.title || n.name) + '</title>' + (n.kind === 'market' ? '<circle cx="' + x + '" cy="' + y + '" r="4" fill="' + n.color + '" stroke="#fff"/>' : '<rect x="' + (x - 6) + '" y="' + (y - 6) + '" width="12" height="12" fill="' + n.color + '" stroke="#fff" ' + (n.kind === 'hub' ? 'transform="rotate(45 ' + x + ' ' + y + ')"' : '') + '/>') +
        (n.label ? '<text x="' + (x + 10) + '" y="' + (y + 4) + '" font-size="11" fill="#475467">' + esc(n.name) + '</text>' : '') + '</g>';
    });
    d.vehicles.forEach(function (v) {
      s += '<g data-v="' + v.id + '" style="cursor:pointer" transform="translate(' + X(v.lon).toFixed(1) + ',' + Y(v.lat).toFixed(1) + ')"><title>' + esc(v.title) + '</title><g transform="rotate(' + Math.round(v.heading) + ')"><path d="M0-15l5 7h-10z" fill="' + v.color + '"/></g><circle r="8" fill="#fff" stroke="' + v.color + '" stroke-width="' + (v.sel ? 4 : 2.5) + '"/><text y="3.5" text-anchor="middle" font-size="9" font-weight="700" fill="' + v.color + '">' + (v.mode === 'road' ? 'T' : (v.mode === 'air' ? 'A' : 'S')) + '</text></g>';
    });
    $('.svgmap', this.el).innerHTML = s;
  };
  // builds what a map shows for one run on one day
  function mapData(hist, day, f, o) {
    o = o || {};
    var st = hist.days[day - 1].stock, sc = hist.scenario, closed = sc.closeNode && day >= sc.closeFromDay && day <= sc.closeToDay ? sc.closeNode : null;
    var nodes = NET.nodes.map(function (n) {
      var low = 0; if (st[n.id]) Object.keys(st[n.id]).forEach(function (p) { if (st[n.id][p].health === 'low') low++; });
      var color = n.id === closed ? C.held : (n.type === 'factory' ? C.ink : (low ? C.bad : (n.type === 'hub' ? C.accent : C.muted)));
      return { id: n.id, lat: n.lat, lon: n.lon, kind: n.type === 'factory' ? 'plant' : n.type, name: n.name, color: color,
        label: n.type !== 'market' || n.id === o.selNode, title: n.name + (n.id === closed ? ' (closed)' : (low ? ' · ' + low + ' product group' + (low > 1 ? 's' : '') + ' low' : '')) };
    });
    var all = tripsAt(hist, day, f), routes = [], vehicles = [];
    all.forEach(function (v) {
      if (!v.onMap) return;
      if (o.mode && o.mode !== 'all' && v.trip.mode !== o.mode) return;
      if (o.show === 'late' && v.trip.lateDays < 1 && v.status !== 'held') return;
      var sel = v.id === o.selTrip || (o.selNode && v.trip.to === o.selNode);
      if (o.routes || sel) routes.push({ path: v.trip.path, color: sel ? C.accent : '#c3cad5', dash: sel ? null : '3 5', weight: sel ? 3 : 1.2 });
      vehicles.push({ id: v.id, lat: v.lat, lon: v.lon, heading: v.heading, mode: v.trip.mode, color: v.color, sel: v.id === o.selTrip,
        title: modeName(v.trip) + ' ' + v.id + ' · ' + NODE[v.trip.from].name + ' to ' + NODE[v.trip.to].name + ' · ' + STATUS[v.status] + (v.trip.lateDays >= 1 ? ', ' + v.trip.lateDays + (v.trip.lateDays > 1 ? ' days' : ' day') + ' late' : ', on time') });
    });
    return { nodes: nodes, vehicles: vehicles, routes: routes, all: all };
  }
  function legend() {
    return '<div class="legend"><span><i style="background:' + C.ok + '"></i>On time</span><span><i style="background:' + C.warn + '"></i>1 day late</span><span><i style="background:' + C.bad + '"></i>2+ days late</span><span><i style="background:' + C.held + '"></i>Held or closed</span>' +
      '<span class="g">' + glyph('road') + 'Truck</span><span class="g">' + glyph('sea') + 'Vessel</span><span class="g">' + glyph('air') + 'Air</span></div>';
  }

  window.CT = { saveRoles: saveRoles, roleOf: roleOf, ticks: ticks, dateOf: dateOf, NET: NET, ENG: ENG, H: H, TODAY: TODAY, NODE: NODE, C: C, PALETTE: PALETTE, STATUS: STATUS, ROLES: ROLES, PERMS: PERMS, state: state, views: {},
    $: $, clone: clone, esc: esc, money: money, num: num, pct: pct, hash01: hash01, clock: clock, fmtDay: fmtDay, fmtDate: fmtDate, fmtTime: fmtTime, nowText: nowText, load: load, save: save,
    modeName: modeName, carrierOf: carrierOf, carrierNames: CARRIER_NAMES, outlook: outlook, futures: futures, averageOf: averageOf, versus: versus, trackStock: trackStock, planFor: planFor, nextPromo: nextPromo, tripRisk: tripRisk, FUTURES: FUTURES, defaultPerms: defaultPerms, can: can, roleName: roleName, log: log, guard: guard, runScenario: runScenario, rerun: rerun, tripsById: tripsById,
    windowTotals: windowTotals, tripsAt: tripsAt, lineChart: lineChart, barChart: barChart, dataTable: dataTable, MapView: MapView, mapData: mapData, legend: legend, glyph: glyph, SEED: SEED };
})();
