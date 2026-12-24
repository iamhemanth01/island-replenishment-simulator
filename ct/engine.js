/* Control tower engine: a day-by-day model of a supply network.
   No DOM access, so the same file runs in Node (ct/check.js) and in the browser.
   Synthetic data: every figure is an assumption. */
(function (root) {
  'use strict';

  var WARM = 84, HORIZON = 84, Z = 1.65;

  // ---------------------------------------------------------------- random numbers
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function gauss(r) {
    var u = 0; while (u === 0) u = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
  }
  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function draw(r, table) {
    var x = r(), acc = 0;
    for (var i = 0; i < table.length; i++) { acc += table[i][1]; if (x < acc) return table[i][0]; }
    return table[table.length - 1][0];
  }

  // ---------------------------------------------------------------- helpers
  function otherHub(net, id) {
    var hubs = net.nodes.filter(function (n) { return n.type === 'hub' && n.id !== id; });
    return hubs.length ? hubs[0] : null;
  }
  function canDivert(net, nodeId) {
    var n = net.nodes.filter(function (x) { return x.id === nodeId; })[0];
    return !!(n && n.type === 'hub' && otherHub(net, nodeId));
  }
  function along(path, f) {
    if (f <= 0) return path[0];
    if (f >= 1) return path[path.length - 1];
    var seg = [], total = 0, i;
    for (i = 1; i < path.length; i++) {
      var d = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
      seg.push(d); total += d;
    }
    var want = f * total;
    for (i = 0; i < seg.length; i++) {
      if (want <= seg[i] || i === seg.length - 1) {
        var g = seg[i] ? want / seg[i] : 0;
        return [path[i][0] + (path[i + 1][0] - path[i][0]) * g, path[i][1] + (path[i + 1][1] - path[i][1]) * g];
      }
      want -= seg[i];
    }
    return path[path.length - 1];
  }

  // ---------------------------------------------------------------- run
  // demand in one possible future: today and before stay as they were, promotions are already planned, the rest is drawn again
  function futureDemand(net, snap, key) {
    snap.fd = snap.fd || {};
    if (snap.fd[key]) return snap.fd[key];
    var E = net.econ, out = {}, rho = Math.pow(0.95, 1 / 7), sd = Math.sqrt(0.0256 * (1 - rho * rho));
    net.nodes.forEach(function (mk) {
      if (mk.type !== 'market') return;
      var r = mulberry32(hash(key + '|demand|' + mk.id)), n = snap.level[mk.id].length, level = [], x = Math.log(snap.level[mk.id][snap.t]);
      for (var t = snap.t + 1; t < n; t++) { x = rho * x + sd * gauss(r); level[t] = Math.exp(x); }
      out[mk.id] = {};
      net.products.forEach(function (p) {
        var mu = mk.salesM * 1e6 / E.price / 365 * p.share, cvd = snap.cvOf[mk.id] * p.cvMult * Math.sqrt(7), s2 = Math.log(1 + cvd * cvd);
        var arr = snap.demand[mk.id][p.id].slice(0, snap.t + 1);
        for (var d = snap.t + 1; d < n; d++) arr.push(mu * level[d] * Math.exp(-0.5 * s2 + Math.sqrt(s2) * gauss(r)) * (p.promoted && snap.promo[mk.id][d] ? 1.5 : 1));
        out[mk.id][p.id] = arr;
      });
    });
    return (snap.fd[key] = out);
  }
  // opts.capture: day index at whose start a snapshot is kept in hist.snap
  // opts.resume: a snapshot to continue from, with only the totals returned; opts.key: names one possible future after that day
  function run(net, scenario, seed, opts) {
    scenario = scenario || {}; opts = opts || {};
    var snap = opts.resume || null, fut = snap && opts.key ? opts.key : null, F = snap ? snap.t : -1;
    var E = net.econ, P = net.products, T = WARM + HORIZON;
    var nodes = {}; net.nodes.forEach(function (n) { nodes[n.id] = n; });
    var markets = net.nodes.filter(function (n) { return n.type === 'market'; });
    var hubs = net.nodes.filter(function (n) { return n.type === 'hub'; });
    var laneTo = {}; net.lanes.forEach(function (l) { laneTo[l.to] = l; });
    var laneIdx = {}; net.lanes.forEach(function (l, i) { laneIdx[l.id] = i; });

    // closure window, in simulation days, clipped to the horizon
    var cNode = scenario.closeNode && nodes[scenario.closeNode] && nodes[scenario.closeNode].type !== 'factory' ? scenario.closeNode : null;
    var c0 = -1, c1 = -1;
    if (cNode) {
      var from = Math.min(HORIZON, Math.max(1, Math.round(scenario.closeFromDay || 1)));
      var weeks = Math.min(6, Math.max(1, Math.round(scenario.closeWeeks || 1)));
      c0 = WARM + from - 1; c1 = Math.min(T, c0 + (scenario.closeLen ? Math.min(42, Math.max(1, Math.round(scenario.closeLen))) : weeks * 7));
    }
    var response = scenario.response || 'wait';
    var alt = cNode && nodes[cNode].type === 'hub' ? otherHub(net, cNode) : null;
    if (response === 'divert' && !alt) response = 'wait';
    var diverts = !!alt && response.split('+').indexOf('divert') >= 0;
    function closed(id, t) { return id === cNode && t >= c0 && t < c1; }
    // optional extras: a delay on one mode, a demand spike at one market, stock transfers
    function win(o) { var a = WARM + Math.min(HORIZON, Math.max(1, Math.round(o.fromDay || 1))) - 1; return [a, Math.min(T, a + (o.len ? Math.min(56, Math.max(1, Math.round(o.len))) : Math.min(8, Math.max(1, Math.round(o.weeks || 1))) * 7))]; }
    // delay.by { road, sea } gives each mode its own days; spike.pcts { node: % } gives each place its own change
    var dly = scenario.delay && (scenario.delay.days > 0 || scenario.delay.by) ? scenario.delay : null, dWin = dly ? win(dly) : null;
    var spk = scenario.spike && (scenario.spike.pct || scenario.spike.pcts) && (scenario.spike.nodes || [scenario.spike.node]).every(function (id) { return nodes[id]; }) ? scenario.spike : null, sWin = spk ? win(spk) : null;
    var spkAt = {}; if (spk) (spk.nodes || [spk.node]).forEach(function (id) { spkAt[id] = true; });
    function dDays(mode) { return !dly ? 0 : Math.round(dly.by ? dly.by[mode] || 0 : (dly.mode === 'all' || dly.mode === mode ? dly.days : 0)); }
    function pctAt(id) { return spk.pcts ? spk.pcts[id] || 0 : spk.pct; }
    // scenario.dry: keep the response but leave the event out, to see what the response is worth on its own
    var dry = !!scenario.dry;
    function spikeOn(id, t, pid) { return !dry && spk && spkAt[id] && (!pid || !spk.product || spk.product === pid) && t >= sWin[0] && t < sWin[1]; }
    // the response to a delay or a demand change: 'more' changes the orders from planDay until it ends, 'fly' covers the gaps by air,
    // 'early' places the next order of weekly or slower lanes on planDay. Several can be joined, as in 'more+fly'
    function does(k) { return response.split('+').indexOf(k) >= 0; }
    var planT = WARM + (scenario.planDay || 1) - 1;
    function affected(mk) { return cNode && (mk.id === cNode || mk.source === cNode); }

    // -------- demand, identical for every scenario with the same seed
    var demand = {}, promo = {}, cvOf = {}, levelX = {};
    if (snap) { demand = fut ? futureDemand(net, snap, fut) : snap.demand; promo = snap.promo; cvOf = snap.cvOf; }
    else markets.forEach(function (mk) {
      var r = mulberry32(hash(seed + '|demand|' + mk.id));
      var cv = 0.20 + 0.40 * Math.exp(-mk.salesM / 15);
      var rho = Math.pow(0.95, 1 / 7), sd = Math.sqrt(0.0256 * (1 - rho * rho));
      var x = 0, level = [], pr = [], t = 0;
      for (t = 0; t < T; t++) { x = rho * x + sd * gauss(r); level.push(Math.exp(x)); pr.push(false); }
      levelX[mk.id] = level; t = 0;
      while (t < T) {
        if (r() < 0.06) { for (var j = t; j < Math.min(T, t + 14); j++) pr[j] = true; t += 14; }
        else t += 7;
      }
      promo[mk.id] = pr; cvOf[mk.id] = cv; demand[mk.id] = {};
      P.forEach(function (p) {
        var mu = mk.salesM * 1e6 / E.price / 365 * p.share;
        var cvd = cv * p.cvMult * Math.sqrt(7), s2 = Math.log(1 + cvd * cvd), arr = [];
        for (var d = 0; d < T; d++) {
          var noise = Math.exp(-0.5 * s2 + Math.sqrt(s2) * gauss(r));
          arr.push(mu * level[d] * noise * (p.promoted && pr[d] ? 1.5 : 1));
        }
        demand[mk.id][p.id] = arr;
      });
    });

    // -------- state
    var st = {};
    function meanDaily(mk, p) { return mk.salesM * 1e6 / E.price / 365 * p.share; }
    function prepOf(lane) { return lane.prep === undefined ? 2 : lane.prep; }
    function leadOf(lane) { return prepOf(lane) + lane.transitDays + (lane.customs === false ? 0 : 1); }
    var initRng = mulberry32(hash(seed + '|init'));
    markets.forEach(function (mk) {
      st[mk.id] = {};
      var lane = laneTo[mk.id], H = lane.departEveryDays / 2 + leadOf(lane);
      P.forEach(function (p) {
        var mu = meanDaily(mk, p);
        var q = mu * H + Z * cvOf[mk.id] * p.cvMult * mu * 7 * Math.sqrt((lane.departEveryDays + leadOf(lane)) / 7);
        st[mk.id][p.id] = { batches: [{ made: -(40 + initRng() * 60), qty: q }], onHand: q, fc: mu };
      });
    });
    function fedBy(hubId) { return markets.filter(function (mk) { return mk.source === hubId; }); }
    hubs.forEach(function (h) {
      st[h.id] = {};
      P.forEach(function (p) {
        var out = fedBy(h.id).reduce(function (s, mk) { return s + meanDaily(mk, p); }, 0);
        var q = out * 21;
        st[h.id][p.id] = { batches: [{ made: -(40 + initRng() * 60), qty: q }], onHand: q, fc: out };
      });
    });

    var trips = [], active = [];
    var ledger = {}, hist = { days: [], trips: [], totals: null, drivers: null, ledger: ledger };
    var tot = { demand: 0, sold: 0, freight: 0, holding: 0, writeoff: 0, extra: 0, ageSum: 0, stockDays: 0, written: 0 };
    var linesMk = {}, fullMk = {};      // daily orders per market, one per product, and those supplied complete the same day
    var lostBy = { closure: 0, late: 0, spike: 0, normal: 0 };
    var extraBy = { divert: 0, air: 0, expedite: 0, transfer: 0 };
    var dayCost, log7 = [], lostMk = {}, demMk = {}, lostOn = [], arrivedOn = {}, hubOut = [], laterTrucks = 0;
    if (snap) { var keep = JSON.parse(snap.json); st = keep.st; active = keep.active; tot = keep.tot; extraBy = keep.extraBy; trips = active.slice(); }

    function rec(t) { return t - WARM + 1; }
    function inTransitTo(id, pid) {
      var s = 0;
      for (var i = 0; i < active.length; i++) if (active[i].to === id) s += active[i].contents[pid] || 0;
      return s;
    }
    function take(node, pid, qty) {               // oldest first
      var s = st[node][pid], out = [], need = qty;
      while (need > 1e-9 && s.batches.length) {
        var b = s.batches[0], x = Math.min(b.qty, need);
        out.push({ made: b.made, qty: x }); need -= x; b.qty -= x; s.onHand -= x;
        if (b.qty <= 1e-9) s.batches.shift();
      }
      if (s.onHand < 1e-9) s.onHand = 0;
      return out;
    }
    function led(node, pid) {
      var k = node + '|' + pid;
      return ledger[k] || (ledger[k] = { opening: 0, arrivals: 0, sales: 0, writeoffs: 0, shipped: 0, closing: 0 });
    }
    function addCost(kind, v, t) {
      if (t < WARM) return;
      tot[kind] += v; dayCost[kind] += v;
    }

    function makeTrip(t, o) {
      // o: lane, from, to, mode, kind, transit, delayTable, costPerCase, capacity, path, want {pid: cases}, tag, prep, customs
      var total = 0, pid;
      for (pid in o.want) total += o.want[pid];
      if (total <= 0) return null;
      var scale = total > o.capacity ? o.capacity / total : 1, lot = o.lot || 20;
      var contents = {}, batches = {}, load = 0;
      var fromStock = nodes[o.from].type !== 'factory';
      P.forEach(function (p) {
        var q = (o.want[p.id] || 0) * scale;
        q = Math.floor(q / lot + 1e-9) * lot;
        if (scale === 1 && q < o.want[p.id]) q = Math.ceil(o.want[p.id] / lot - 1e-9) * lot;
        if (load + q > o.capacity) q = Math.floor((o.capacity - load) / lot + 1e-9) * lot;
        if (fromStock) q = Math.min(q, Math.floor(st[o.from][p.id].onHand / lot + 1e-9) * lot);
        if (q <= 0) return;
        if (fromStock) {
          batches[p.id] = take(o.from, p.id, q);
          if (t >= WARM) led(o.from, p.id).shipped += q;
        } else {
          var r0 = mulberry32(hash(seed + '|made|' + o.lane + '|' + t + '|' + p.id));
          batches[p.id] = [{ made: t - (28 + r0() * 84), qty: q }];
        }
        contents[p.id] = q; load += q;
      });
      if (load <= 0) return null;
      addCost('freight', load * o.costPerCase + E.shipmentFee, t);
      if (o.extraPerCase) { addCost('extra', load * o.extraPerCase, t); if (t >= WARM) extraBy[o.extraKind] += load * o.extraPerCase; }
      var prep = o.prep === undefined ? 2 : o.prep, hasCustoms = o.customs !== false;
      var prefix = o.mode === 'air' ? 'A' : (o.kind === 'road' ? 'T' : (o.kind === 'feeder' ? 'F' : 'V'));
      var num = laneIdx[o.lane] !== undefined ? laneIdx[o.lane] + 1 : 0;
      // a road departure is split into trucks; everything else is one trip
      var parts = o.kind === 'road' ? Math.ceil(load / E.truckCases - 1e-9) : 1, first = null;
      if (snap && t > F && o.kind === 'road' && !o.transfer) laterTrucks += parts * E.truckCases * o.costPerCase;
      for (var i = 0; i < parts; i++) {
        var tag = (o.tag || '') + (parts > 1 || o.kind === 'road' ? String.fromCharCode(97 + (i % 26)) + (i >= 26 ? Math.floor(i / 26) : '') : '');
        var r = mulberry32(hash((fut && t > F ? fut : seed) + '|trip|' + o.lane + '|' + o.to + '|' + t + '|' + tag));
        var delay = draw(r, o.delayTable), customs = hasCustoms ? draw(r, net.customsTable) : 0;
        if (dly && !dry && dDays(o.mode) > 0 && t + prep >= dWin[0] && t + prep < dWin[1]) { delay += dDays(o.mode); var struck = true; }
        var c = {}, bt = {}, ld = 0;
        for (pid in contents) {
          c[pid] = contents[pid] / parts; ld += c[pid];
          bt[pid] = batches[pid].map(function (b) { return { made: b.made, qty: b.qty / parts }; });
        }
        // capacity shown on a trip is what was booked for it: a truck, whole containers at sea, whole pallets otherwise
        var unit = o.kind === 'ocean' ? E.containerCases : (o.kind === 'road' ? E.truckCases : E.palletCases);
        var booked = o.kind === 'road' ? E.truckCases : Math.min(o.capacity, Math.ceil(ld / unit - 1e-9) * unit);
        var cap = Math.max(booked, ld);
        var trip = {
          id: prefix + String(num).padStart(2, '0') + '-' + String(t).padStart(3, '0') + tag,
          laneId: o.lane, from: o.from, to: o.to, mode: o.mode, kind: o.kind, tag: tag,
          capacity: cap, load: ld, loadPct: Math.round(1000 * ld / cap) / 10, contents: c,
          hit: !!struck, batches: bt, costPerCase: o.costPerCase, path: o.path, delay: delay, delayTable: o.delayTable,
          orderDay: t, loadDay: t + Math.max(0, prep - 1), departDay: t + prep, portDay: t + prep + o.transit + delay, customsDays: customs,
          planned: { loading: t + Math.max(0, prep - 1), departed: t + prep, customs: t + prep + o.transit, arrived: t + prep + o.transit + (hasCustoms ? 1 : 0) },
          actual: { loading: null, departed: null, customs: null, arrived: null },
          heldDays: 0, holdReason: '', done: false, status: 'planned', expedited: false, diverted: false, transfer: !!o.transfer
        };
        trips.push(trip); active.push(trip);
        first = first || trip;
      }
      return first;
    }

    // a planner's change to the orders: so many days of demand more or fewer, for orders placed after that day and, if set, up to `until`
    var levels = {};
    (scenario.stockActions || []).forEach(function (a) { if (a.type === 'level') { var k = a.to + '|' + a.product; (levels[k] = levels[k] || []).push({ days: a.days, after: WARM + a.day - 1, until: a.until ? WARM + a.until - 1 : T }); } });
    function levelDays(id, pid, t) { var l = levels[id + '|' + pid], n = 0; if (l) l.forEach(function (x) { if (t > x.after && t <= x.until) n += x.days; }); return n; }
    function upBy(mk, t, pid) { return does('more') && spk && (!spk.product || spk.product === pid) && spkAt[mk.id] && t >= planT && t < sWin[1] ? 1 + pctAt(mk.id) / 100 : 1; }
    function delayDays(mk, t) { return does('more') && dly && t >= planT && t < dWin[1] ? dDays(laneTo[mk.id].mode) : 0; }
    // fly the fast sellers a location needs before its next delivery can arrive, using only what is known on the day
    function flyGap(mk, t) {
      var hit = dDays(laneTo[mk.id].mode) > 0, up = spk && spkAt[mk.id], shut = closed(mk.id, t);
      if (!shut && !(hit && t < dWin[1] + 7) && !(up && t < sWin[1])) return;
      var lane = laneTo[mk.id], pid = P[0].id, s = st[mk.id][pid], next = Infinity, air = 0;
      active.forEach(function (x) {
        if (x.to !== mk.id || !x.contents[pid]) return;
        if (x.mode === 'air') { air += x.contents[pid]; return; }
        next = Math.min(next, Math.max(t + 1, x.planned.arrived + (x.hit ? dDays(x.mode) : 0)));
      });
      if (next === Infinity) { var g = lane.departEveryDays - (((t - lane.offset) % lane.departEveryDays + lane.departEveryDays) % lane.departEveryDays); next = t + g + leadOf(lane) + (hit && t + g < dWin[1] ? dDays(lane.mode) : 0); }
      if (shut) next = Math.max(next, c1 + 1);
      var need = 0, late = 0; for (var d = t + 1; d < next; d++) { var x = s.fc * (spikeOn(mk.id, d, pid) ? 1 + pctAt(mk.id) / 100 : 1); need += x; if (d > t + E.airDays + 1) late += x; }
      var q = Math.min(late, need - s.onHand - air); if (q < 400) return;
      var src = nodes[mk.source], plant = src.type === 'factory' ? src : nodes[src.source], w = {}; w[pid] = q;
      makeTrip(t, { lane: 'airtop', from: plant.id, to: mk.id, mode: 'air', kind: 'air', transit: E.airDays, prep: 1, customs: false, delayTable: [[0, 1]], costPerCase: 0, extraPerCase: E.airPerCase, extraKind: 'air',
        capacity: 1e9, lot: 20, path: [[plant.lat, plant.lon], [mk.lat, mk.lon]], want: w, tag: 'y', transfer: true });
    }
    function target(mk, p, H, t) {
      var s = st[mk.id][p.id], exp = 0, pr = promo[mk.id];
      for (var j = 1; j <= H; j++) exp += s.fc * (p.promoted && j <= 21 && pr[Math.min(T - 1, t + j)] ? 1.5 : 1);
      return Math.max(0, exp + Z * cvOf[mk.id] * p.cvMult * s.fc * 7 * Math.sqrt(H / 7) + levelDays(mk.id, p.id, t) * s.fc) * upBy(mk, t, p.id) + delayDays(mk, t) * s.fc;
    }
    function orderMarket(mk, t, lane, opt) {
      opt = opt || {};
      var review = opt.review || lane.departEveryDays, transit = opt.transit !== undefined ? opt.transit : lane.transitDays;
      var prep = opt.from ? 2 : prepOf(lane), hasC = opt.from ? true : lane.customs !== false;
      var H = review + prep + transit + (hasC ? 1 : 0), want = {};
      P.forEach(function (p) {
        if (opt.only && opt.only !== p.id) return;
        var q = target(mk, p, H, t) - st[mk.id][p.id].onHand - inTransitTo(mk.id, p.id);
        if (q > 0) want[p.id] = q;
      });
      return makeTrip(t, {
        lane: lane.id, from: opt.from || lane.from, to: mk.id, mode: opt.mode || lane.mode, kind: opt.kind || lane.kind,
        transit: transit, delayTable: opt.delayTable || lane.delayTable, costPerCase: opt.costPerCase !== undefined ? opt.costPerCase : lane.costPerCase,
        capacity: opt.capacity || lane.capacityCases, lot: opt.lot || lane.lot, path: opt.path || lane.path, want: want,
        tag: opt.tag, extraPerCase: opt.extraPerCase, extraKind: opt.extraKind, prep: prep, customs: hasC
      });
    }
    function altLane(mk) {                        // feeder from the other hub while this market's hub is closed
      var d = net.km(alt, mk), base = E.feederBase + E.feederPerKm * d, normal = laneTo[mk.id];
      return { from: alt.id, transit: Math.round(E.feederDaysBase + d / E.feederKmPerDay), kind: 'feeder', mode: 'sea',
        costPerCase: base, extraPerCase: base * E.divertSurcharge, extraKind: 'divert',
        capacity: normal.capacityCases * 2, path: [[alt.lat, alt.lon], [mk.lat, mk.lon]], tag: 'd' };
    }
    function airLane(mk) {
      var f = nodes[nodes[mk.source].type === 'factory' ? mk.source : nodes[mk.source].source], normal = laneTo[mk.id];
      return { from: f.id, transit: E.airDays, kind: 'air', mode: 'air', review: 7, only: P[0].id,
        delayTable: [[0, 0.9], [1, 0.1]], costPerCase: normal.costPerCase,
        extraPerCase: Math.max(0, E.airPerCase - normal.costPerCase), extraKind: 'air',
        capacity: Math.max(1200, Math.ceil(meanDaily(mk, P[0]) * 10 / 20) * 20), lot: 20,
        path: [[f.lat, f.lon], [mk.lat, mk.lon]], tag: 'a' };
    }
    function orderHub(h, t, lane) {
      var H = lane.departEveryDays + leadOf(lane), want = {};
      var fed = fedBy(h.id);
      if (diverts && alt.id === h.id && t >= c0 && t < c1) fed = fed.concat(fedBy(cNode));
      P.forEach(function (p) {
        var out = 0, v = 0;
        fed.forEach(function (mk) {
          var fc = st[mk.id][p.id].fc; out += fc;
          v += Math.pow(cvOf[mk.id] * p.cvMult * fc * 7, 2);
        });
        var tgt = out * (H + 7) + Z * Math.sqrt(v) * Math.sqrt(H / 7);
        var q = tgt - st[h.id][p.id].onHand - inTransitTo(h.id, p.id);
        if (q > 0) want[p.id] = q;
      });
      var boost = (diverts && alt.id === h.id && t >= c0 && t < c1) ? 2 : 1;
      return makeTrip(t, { lane: lane.id, from: lane.from, to: h.id, mode: lane.mode, kind: lane.kind, transit: lane.transitDays,
        delayTable: lane.delayTable, costPerCase: lane.costPerCase, capacity: lane.capacityCases * boost, lot: lane.lot, path: lane.path, want: want });
    }

    function statusOf(tr, t) {
      if (tr.done) return 'arrived';
      if (tr.holdReason && t >= tr.orderDay) {
        if (t >= tr.departDay - 1 && tr.actual.departed === null && tr.holdReason === 'origin') return 'held';
        if (tr.holdReason === 'port' && t >= tr.portDay - 1) return 'held';
        if (tr.holdReason === 'manual' && tr.manualUntil > t) return 'held';
      }
      if (tr.actual.customs !== null) return 'at_customs';
      if (tr.actual.departed !== null) return 'in_transit';
      if (t >= tr.loadDay) return 'loading';
      return 'planned';
    }
    function eta(tr) { return tr.portDay + tr.customsDays; }
    // tonight, in one possible future: every trip still open gets its own remaining luck
    function reroll(tr, t) {
      var r = mulberry32(hash(fut + '|slip|' + tr.id)), slip = net.future.slip[tr.mode] || net.future.slip.sea;
      if (tr.actual.departed === null) {
        var nd = tr.delayTable.length > 1 ? draw(r, tr.delayTable) : Math.max(0, draw(r, slip));
        tr.portDay = Math.max(tr.departDay + 1, tr.portDay + nd - tr.delay); tr.delay = nd;
        if (tr.customsDays > 0 && !tr.expedited) tr.customsDays = draw(r, net.customsTable);
      } else if (tr.actual.customs === null) tr.portDay = Math.max(t + 1, tr.portDay + draw(r, slip));
      else if (r() < net.future.customsSlip) tr.customsDays++;
    }

    // -------- trip actions, keyed by simulation day
    var actions = {};
    (scenario.tripActions || []).forEach(function (a) {
      var t = WARM + a.day - 1; (actions[t] = actions[t] || []).push(a);
    });
    function applyAction(a, t) {
      var tr = null;
      for (var i = 0; i < active.length; i++) if (active[i].id === a.tripId) tr = active[i];
      if (!tr) return false;
      if (a.action === 'expedite' && !tr.expedited) {
        var gain = Math.min(2, Math.max(0, tr.portDay - (tr.actual.departed !== null ? t : t + 1)));
        if (fut && gain > 0 && mulberry32(hash(fut + '|exp|' + tr.id))() < net.future.expediteShort) gain--;
        tr.portDay -= gain; tr.customsDays = Math.min(tr.customsDays, 1); tr.expedited = true;
        var fee = tr.load * E.expeditePerCase;
        addCost('extra', fee, t); if (t >= WARM) extraBy.expedite += fee;
      } else if (a.action === 'hold') {
        if (tr.actual.departed === null) tr.departDay += 3;
        tr.portDay += 3; tr.holdReason = 'manual'; tr.manualUntil = t + 3;
      } else if (a.action === 'divert' && nodes[tr.to].type === 'hub' && tr.actual.customs === null && !tr.diverted) {
        var o = otherHub(net, tr.to);
        if (!o) return true;
        tr.to = o.id; tr.portDay += 3; tr.diverted = true;
        tr.path = tr.path.slice(0, -1).concat([[o.lat, o.lon]]);
        var f2 = Math.ceil(tr.load / E.containerCases) * E.rerouteFeePerContainer;
        addCost('extra', f2, t); if (t >= WARM) extraBy.divert += f2;
      }
      return true;
    }

    // changes to a departure that was only booked today, so they apply once today's orders exist
    function changeDeparture(a, t) {
      var get = function (id) { for (var i = 0; i < active.length; i++) if (active[i].id === id) return active[i]; return null; };
      var tr = get(a.tripId); if (!tr || tr.actual.departed !== null) return;
      var into = (a.into || []).map(get).filter(Boolean), left = tr.load, pid;
      into.forEach(function (x) {
        var f = Math.min(1, Math.max(0, (E.truckCases - x.load) / tr.load), left / tr.load); if (f <= 0) return;
        for (pid in tr.contents) {
          x.contents[pid] = (x.contents[pid] || 0) + tr.contents[pid] * f;
          x.batches[pid] = (x.batches[pid] || []).concat(tr.batches[pid].map(function (b) { return { made: b.made, qty: b.qty * f }; }));
        }
        x.load += tr.load * f; left -= tr.load * f; x.loadPct = Math.round(1000 * x.load / x.capacity) / 10;
      });
      addCost('freight', -left * tr.costPerCase, t);
      // the carrier bills a truck, not the cases in it: one truck fewer saves a full truckload at the lane rate
      var saved = E.truckCases * tr.costPerCase; addCost('extra', -saved, t);
      active = active.filter(function (x) { return x !== tr; }); trips = trips.filter(function (x) { return x !== tr; });
    }

    // ---------------------------------------------------------------- the daily loop
    for (var t = snap ? F : 0; t < T; t++) {
      if (opts.capture === t) hist.snap = { t: t, demand: demand, promo: promo, cvOf: cvOf, level: levelX,
        json: JSON.stringify({ st: st, active: active, tot: tot, extraBy: extraBy }) };
      dayCost = { freight: 0, holding: 0, writeoff: 0, extra: 0 };
      var live = t >= WARM, i, k;
      if (t === WARM) {
        hubs.concat(markets).forEach(function (n) { P.forEach(function (p) { led(n.id, p.id).opening = st[n.id][p.id].onHand; }); });
      }
      var a_done = [];     // an action on a trip that is only booked later today is applied once today's orders exist
      (actions[t] || []).forEach(function (a) { if (a.action !== 'combine' && a.action !== 'skip') a_done.push(applyAction(a, t)); else a_done.push(true); });
      (scenario.stockActions || []).forEach(function (a) {
        if (WARM + a.day - 1 !== t || !st[a.to] || !st[a.to][a.product]) return;
        if (a.type === 'air') {
          // an air top-up from the plant that supplies this location
          var src = nodes[nodes[a.to].source], plant = src.type === 'factory' ? src : nodes[src.source], w2 = {};
          w2[a.product] = a.qty;
          makeTrip(t, { lane: 'airtop', from: plant.id, to: a.to, mode: 'air', kind: 'air', transit: E.airDays, prep: 1, customs: false,
            delayTable: [[0, 1]], costPerCase: 0, extraPerCase: E.airPerCase, extraKind: 'air', capacity: 1e9, lot: 20,
            path: [[plant.lat, plant.lon], [nodes[a.to].lat, nodes[a.to].lon]], want: w2, tag: 'y', transfer: true });
          return;
        }
        if (a.type !== 'transfer' || !st[a.from] || !st[a.from][a.product]) return;
        var byRoad = !!(nodes[a.from].road && nodes[a.to].road), d = net.km(nodes[a.from], nodes[a.to]) * (byRoad ? 1.25 : 1), want = {};
        var cost = byRoad ? E.roadBase + E.roadPerKm * d : E.feederBase + E.feederPerKm * d;
        want[a.product] = a.qty;
        makeTrip(t, { lane: 'transfer', from: a.from, to: a.to, mode: byRoad ? 'road' : 'sea', kind: byRoad ? 'road' : 'feeder',
          transit: byRoad ? Math.max(1, Math.round(d / E.roadKmPerDay)) : Math.round(E.transferDaysBase + d / E.feederKmPerDay),
          prep: 1, customs: !byRoad,
          delayTable: [[0, 1]], costPerCase: 0, extraPerCase: cost, extraKind: 'transfer', capacity: 1e9, lot: 20,
          path: [[nodes[a.from].lat, nodes[a.from].lon], [nodes[a.to].lat, nodes[a.to].lon]], want: want, tag: 'x', transfer: true });
      });

      // closure starts: with "divert", trips still heading for the closed hub go to the other hub
      if (cNode && t === c0 && diverts) {
        active.forEach(function (tr) {
          if (tr.to === cNode && tr.actual.customs === null && !tr.diverted) {
            tr.to = alt.id; tr.portDay = Math.max(tr.portDay, t) + 3; tr.diverted = true;
            tr.path = tr.path.slice(0, -1).concat([[alt.lat, alt.lon]]);
            var fee = Math.ceil(tr.load / E.containerCases) * E.rerouteFeePerContainer;
            addCost('extra', fee, t); extraBy.divert += fee;
          }
        });
      }

      // 1. trips move
      for (i = 0; i < active.length; i++) {
        var tr = active[i];
        if (tr.actual.loading === null && t >= tr.loadDay) tr.actual.loading = rec(tr.loadDay);
        if (tr.actual.departed === null && t >= tr.departDay) {
          if (closed(tr.from, t)) { tr.departDay++; tr.portDay++; tr.heldDays++; tr.holdReason = 'origin'; }
          else { tr.actual.departed = rec(t); if (tr.holdReason === 'origin') tr.holdReason = ''; }
        }
        if (tr.actual.departed !== null && tr.actual.customs === null && t >= tr.portDay) {
          if (closed(tr.to, t) && tr.mode !== 'air') { tr.portDay++; tr.heldDays++; tr.holdReason = 'port'; }
          else { tr.actual.customs = rec(t); if (tr.holdReason === 'port') tr.holdReason = ''; }
        }
        if (tr.actual.customs !== null && !tr.done && t >= tr.portDay + tr.customsDays) {
          tr.actual.arrived = rec(t); tr.done = true; arrivedOn[tr.id] = t;
          for (k in tr.batches) {
            var s0 = st[tr.to][k];
            tr.batches[k].forEach(function (b) { s0.batches.push({ made: b.made, qty: b.qty }); s0.onHand += b.qty; });
            s0.batches.sort(function (a, b) { return a.made - b.made; });
            if (live) led(tr.to, k).arrivals += tr.contents[k];
          }
        }
        tr.status = statusOf(tr, t);
      }
      active = active.filter(function (x) { return !x.done; });

      // 2. stock too old to sell is written off
      hubs.concat(markets).forEach(function (n) {
        P.forEach(function (p) {
          var s = st[n.id][p.id];
          while (s.batches.length && t - s.batches[0].made > E.maxAgeDays) {
            var b = s.batches.shift(); s.onHand -= b.qty;
            addCost('writeoff', b.qty * E.cogs, t);
            if (live) { led(n.id, p.id).writeoffs += b.qty; tot.written += b.qty; }
          }
          if (s.onHand < 1e-9) s.onHand = 0;
        });
      });

      // 3. demand and sales, oldest stock first
      var whyDay = [];      // each lost sale today: place, product, cases, and what was behind it
      var dDemand = 0, dSold = 0, dayDS = {};
      markets.forEach(function (mk) {
        var overdue = false;
        for (i = 0; i < active.length; i++) if (active[i].to === mk.id && active[i].planned.arrived < t) overdue = true;
        P.forEach(function (p) {
          var s = st[mk.id][p.id], d = demand[mk.id][p.id][t] * (spikeOn(mk.id, t, p.id) ? 1 + pctAt(mk.id) / 100 : 1);
          var got = take(mk.id, p.id, d), sold = 0;
          got.forEach(function (b) { sold += b.qty; if (live) tot.ageSum += b.qty * (t - b.made); });
          var up = p.promoted && promo[mk.id][t] ? 1.5 : 1;
          var lost = d - sold;
          if (live) {
            tot.demand += d; tot.sold += sold; dDemand += d; dSold += sold;
            if (!snap || t > F) { linesMk[mk.id] = (linesMk[mk.id] || 0) + 1; if (lost <= 0.001 * d) fullMk[mk.id] = (fullMk[mk.id] || 0) + 1; }
            led(mk.id, p.id).sales += sold; demMk[mk.id] = (demMk[mk.id] || 0) + d;
            if (lost > 1e-9) {
              lostMk[mk.id] = (lostMk[mk.id] || 0) + lost * E.price;
              if (snap && t > F && lost * E.price > 1) lostOn.push([t, mk.id, p.id, lost * E.price]);
              var lane = laneTo[mk.id];
              if (!snap) whyDay.push([mk.id, p.id, lost, overdue ? 'late' : (up > 1 || d > 1.6 * s.fc || spikeOn(mk.id, t, p.id) ? 'spike' : 'low')]);
              if (affected(mk) && t >= c0 && t < c1 + leadOf(lane) + 7) lostBy.closure += lost;
              else if (overdue) lostBy.late += lost;
              else if (up > 1 || d > 1.6 * s.fc || spikeOn(mk.id, t, p.id)) lostBy.spike += lost;
              else lostBy.normal += lost;
            }
          }
          if (live) { dayDS[mk.id] = dayDS[mk.id] || {}; dayDS[mk.id][p.id] = [d, sold]; }
          s.fc += 0.03 * (d / up - s.fc);
        });
      });

      // 4. orders: markets first, then the hubs
      markets.forEach(function (mk) {
        var lane = laneTo[mk.id];
        var due = ((t - lane.offset) % lane.departEveryDays + lane.departEveryDays) % lane.departEveryDays === 0;
        var hubShut = closed(mk.source, t), portShut = closed(mk.id, t);
        var reopen = cNode && t === c1 && affected(mk);
        if (affected(mk) && t >= c0 && t < c1) {
          if (does('faster') && (t - c0) % 7 === 0) orderMarket(mk, t, lane, airLane(mk));
          if (diverts && hubShut && due) orderMarket(mk, t, lane, altLane(mk));
        }
        if ((due || reopen) && !hubShut && !portShut) orderMarket(mk, t, lane);
      });
      hubs.forEach(function (h) {
        var lane = laneTo[h.id];
        var due = ((t - lane.offset) % lane.departEveryDays + lane.departEveryDays) % lane.departEveryDays === 0;
        if ((due || (cNode === h.id && t === c1)) && !closed(h.id, t)) orderHub(h, t, lane);
      });

      (actions[t] || []).forEach(function (a, i) { if (a.action === 'combine' || a.action === 'skip') changeDeparture(a, t); else if (!a_done[i]) applyAction(a, t); });
      if (snap && t > F) hubs.forEach(function (h) { P.forEach(function (p) { if (st[h.id][p.id].onHand < 1) hubOut.push([rec(t), h.id, p.id]); }); });

      // the next order placed today, on an off-schedule departure at a premium
      (scenario.stockActions || []).forEach(function (a) {
        if (a.type !== 'early' || WARM + a.day - 1 !== t) return;
        var ln = laneTo[a.to], tr = orderMarket(nodes[a.to], t, ln, { tag: 'e' });
        if (tr) { addCost('extra', E.shipmentFee + E.earlyPremium * tr.load * ln.costPerCase, t); }
      });

      if (does('early') && t === planT) markets.forEach(function (mk) {
        var ln = laneTo[mk.id], hit = scenario.earlyAt ? scenario.earlyAt.indexOf(mk.id) >= 0 : (spk && spkAt[mk.id]) || dDays(ln.mode) > 0;
        if (!hit || closed(mk.source, t) || closed(mk.id, t) || ln.departEveryDays < 7 || ((t - ln.offset) % ln.departEveryDays + ln.departEveryDays) % ln.departEveryDays === 0) return;
        var tr = orderMarket(mk, t, ln, { tag: 'e' });
        if (tr) addCost('extra', E.shipmentFee + E.earlyPremium * tr.load * ln.costPerCase, t);
      });
      if (does('fly') && t >= planT && (t - planT) % 3 === 0) markets.forEach(function (mk) { flyGap(mk, t); });

      // 5. holding cost on all stock, on shelves and on the water
      var units = 0, marketStock = 0;
      hubs.concat(markets).forEach(function (n) { P.forEach(function (p) { units += st[n.id][p.id].onHand; }); });
      active.forEach(function (x) { units += x.load; });
      addCost('holding', units * E.cogs * E.carry / 365, t);

      if (fut && t === F) active.forEach(function (x) { reroll(x, t); });
      if (snap && opts.track && t > F) (hist.track = hist.track || []).push(P.reduce(function (o, p) { o[p.id] = Math.round(st[opts.track][p.id].onHand); return o; }, {}));
      if (!live || snap) continue;

      // 6. record the day
      tot.stockDays += units;
      log7.push({ d: dDemand, s: dSold });
      var w = log7.slice(-7), wd = 0, ws = 0;
      w.forEach(function (x) { wd += x.d; ws += x.s; });
      var avgDemand = tot.demand / (t - WARM + 1);

      var stock = {}, exceptions = [], riskTotal = 0, riskOf = {};
      hubs.forEach(function (h) {
        stock[h.id] = {};
        P.forEach(function (p) {
          var s = st[h.id][p.id], it = inTransitTo(h.id, p.id), cover = s.fc > 0 ? s.onHand / s.fc : 0;
          stock[h.id][p.id] = { onHand: Math.round(s.onHand), inTransit: Math.round(it), daysCover: Math.round(cover * 10) / 10,
            health: cover < 7 ? 'low' : (cover > 45 ? 'excess' : 'healthy') };
        });
      });
      markets.forEach(function (mk) {
        stock[mk.id] = {};
        var lane = laneTo[mk.id], lead = leadOf(lane);
        // days until an order that does not exist yet could arrive
        var next = lane.departEveryDays - (((t - lane.offset) % lane.departEveryDays + lane.departEveryDays) % lane.departEveryDays);
        var expo = next + lead;
        if (affected(mk) && t >= c0 && t < c1 && response === 'wait') expo = (c1 - t) + lead;
        expo = Math.min(28, expo);
        var risk = 0, firstOut = 99, firstProd = '', outNow = false;
        P.forEach(function (p) {
          var s = st[mk.id][p.id], it = inTransitTo(mk.id, p.id), cover = s.fc > 0 ? s.onHand / s.fc : 0;
          var safety = Z * cvOf[mk.id] * p.cvMult * 7 * Math.sqrt((lane.departEveryDays + lead) / 7);
          var hi = lane.departEveryDays + lead + safety * 2 + 6;
          stock[mk.id][p.id] = { onHand: Math.round(s.onHand), inTransit: Math.round(it), daysCover: Math.round(cover * 10) / 10,
            health: cover < Math.min(5, safety, 0.6 * (lane.departEveryDays + lead)) ? 'low' : (cover > hi ? 'excess' : 'healthy'),
            demand: Math.round(dayDS[mk.id][p.id][0]), sold: Math.round(dayDS[mk.id][p.id][1]) };
          var x = s.onHand, lostP = 0;
          for (var d = 1; d <= expo; d++) {
            for (var q = 0; q < active.length; q++) {
              var a = active[q];
              if (a.to !== mk.id || !a.contents[p.id]) continue;
              var e = eta(a);
              if (a.mode !== 'air' && a.actual.customs === null && cNode && t >= c0 && t < c1 && (a.to === cNode || a.from === cNode) && e < c1 + a.customsDays) e = c1 + a.customsDays + (a.from === cNode ? a.portDay - a.departDay : 0);
              if (e === t + d) x += a.contents[p.id];
            }
            x -= s.fc;
            if (x < 0) { lostP += -x; x = 0; if (d < firstOut) { firstOut = d; firstProd = p.name; outNow = s.onHand < 1; } }
          }
          risk += lostP * E.price;
        });
        if (risk > 5000) {
          riskOf[mk.id] = risk; riskTotal += risk;
          exceptions.push({ type: 'stockout_risk', ref: mk.id, atRisk$: Math.round(risk),
            text: mk.name + ': ' + firstProd.toLowerCase() + (outNow ? ' are out of stock now' : ' run out in ' + firstOut + (firstOut === 1 ? ' day' : ' days')) });
        }
      });
      active.forEach(function (a) {
        var lateBy = eta(a) - a.planned.arrived;
        if (lateBy >= 2 && nodes[a.to]) exceptions.push({ type: 'late_trip', ref: a.id, atRisk$: Math.round(a.load * E.price),
          text: 'Trip ' + a.id + ' to ' + nodes[a.to].name + ' is running ' + lateBy + ' days late' });
      });
      if (cNode && t >= c0 && t < c1) {
        var hit = markets.filter(affected), sumRisk = 0;
        hit.forEach(function (mk) { sumRisk += riskOf[mk.id] || 0; });
        exceptions.push({ type: 'blocked_node', ref: cNode, atRisk$: Math.round(sumRisk),
          text: nodes[cNode].name + ' is closed, reopening in ' + (c1 - t) + (c1 - t === 1 ? ' day' : ' days') + ': ' + hit.length + (hit.length === 1 ? ' market' : ' markets') + ' affected' });
      }
      exceptions.sort(function (a, b) { return (b.type === 'blocked_node') - (a.type === 'blocked_node') || b.atRisk$ - a.atRisk$; });

      var tripPos = {};
      trips.forEach(function (x) {
        if (x.done && x.actual.arrived < rec(t)) return;
        if (x.orderDay > t) return;
        var f = x.actual.departed === null ? 0 : (x.actual.customs !== null ? 1 : (t - (x.departDay)) / Math.max(1, x.portDay - x.departDay));
        var pos = along(x.path, f);
        tripPos[x.id] = { lat: pos[0], lon: pos[1], status: x.done ? 'arrived' : x.status, eta: rec(eta(x)), to: x.to,
          departed: x.actual.departed, customs: x.actual.customs, arrived: x.actual.arrived, loading: x.actual.loading };
      });

      var arrived = trips.filter(function (x) { return x.done && x.actual.arrived >= 1; });
      var onTime = arrived.filter(function (x) { return x.actual.arrived - rec(x.planned.arrived) <= 1; }).length;
      var sales$ = tot.sold * E.price;
      hist.days.push({ why: whyDay,
        day: rec(t),
        kpi: {
          fill: wd > 0 ? Math.round(1000 * ws / wd) / 10 : 100,
          fillCum: tot.demand > 0 ? Math.round(1000 * tot.sold / tot.demand) / 10 : 100,
          costToServePct: sales$ > 0 ? Math.round(1000 * (tot.freight + tot.holding + tot.writeoff + tot.extra) / sales$) / 10 : 0,
          daysOfStock: avgDemand > 0 ? Math.round(units / avgDemand) : 0,
          onTimeTripsPct: arrived.length ? Math.round(1000 * onTime / arrived.length) / 10 : 100,
          stockValue$: Math.round(units * E.cogs),
          'atRisk$': Math.round(riskTotal)
        },
        cost: dayCost, demand: dDemand, sold: dSold, stock: stock, exceptions: exceptions, tripPos: tripPos
      });
    }

    // ---------------------------------------------------------------- totals
    hubs.concat(markets).forEach(function (n) { P.forEach(function (p) { led(n.id, p.id).closing = st[n.id][p.id].onHand; }); });

    if (snap) return { track: hist.track, 'lostSales$': (tot.demand - tot.sold) * E.price, 'extraCost$': tot.extra, 'holding$': tot.holding, 'cost$': tot.freight + tot.holding + tot.writeoff + tot.extra, sold: tot.sold,
      late: trips.filter(function (x) { return x.planned.arrived > F && rec(x.planned.arrived) <= HORIZON && (x.done ? x.actual.arrived : rec(eta(x))) - rec(x.planned.arrived) >= 2; }).length, demand: tot.demand, lostAt: lostMk, demandAt: demMk, linesAt: linesMk, fullAt: fullMk, hubOut: hubOut, laterTrucks: laterTrucks,
      lostOn: lostOn.map(function (x) { return [rec(x[0]), x[1], x[2], x[3]]; }), arrivedOn: Object.keys(arrivedOn).reduce(function (o, id) { o[id] = rec(arrivedOn[id]); return o; }, {}) };

    hist.trips = trips.filter(function (x) { return !(x.done && x.actual.arrived < 1); }).map(function (x) {
      var m = {};
      ['loading', 'departed', 'customs', 'arrived'].forEach(function (k) { m[k] = { planned: rec(x.planned[k]), actual: x.actual[k] }; });
      var etaDay = rec(eta(x));
      return { id: x.id, laneId: x.laneId, from: x.from, to: x.to, mode: x.mode, kind: x.kind, transfer: x.transfer, capacity: x.capacity, load: x.load,
        loadPct: x.loadPct, contents: x.contents, milestones: m, status: x.done ? 'arrived' : x.status, etaDay: etaDay,
        lateDays: (x.done ? x.actual.arrived : etaDay) - rec(x.planned.arrived), expedited: x.expedited, diverted: x.diverted,
        orderDay: rec(x.orderDay), path: x.path };
    });

    var done = hist.trips.filter(function (x) { return x.status === 'arrived'; });
    var lateTrips = hist.trips.filter(function (x) { return x.lateDays >= 2 && x.milestones.arrived.planned <= HORIZON; }).length;
    var sales = tot.sold * E.price, lost$ = (tot.demand - tot.sold) * E.price;
    hist.totals = {
      demand: tot.demand, sold: tot.sold, 'lostSales$': lost$, 'lostMargin$': lost$ * E.margin,
      'freight$': tot.freight, 'holding$': tot.holding, 'writeoff$': tot.writeoff, 'extraCost$': tot.extra,
      lateTrips: lateTrips, trips: hist.trips.length,
      fillPct: 100 * tot.sold / tot.demand,
      costToServePct: 100 * (tot.freight + tot.holding + tot.writeoff + tot.extra) / sales,
      daysOfStock: (tot.stockDays / HORIZON) / (tot.demand / HORIZON),
      onTimeTripsPct: done.length ? 100 * done.filter(function (x) { return x.lateDays <= 1; }).length / done.length : 100,
      shelfLeftPct: 100 * (1 - tot.ageSum / tot.sold / 364),
      'sales$': sales
    };
    var pts = function (v) { return Math.round(1000 * v / tot.demand) / 10; };
    hist.drivers = {
      fill: [
        { label: cNode ? nodes[cNode].name + ' closure' : 'Node closure', points: pts(lostBy.closure) },
        { label: 'Late trips', points: pts(lostBy.late) },
        { label: 'Promotions and demand spikes', points: pts(lostBy.spike) },
        { label: 'Normal demand swings', points: pts(lostBy.normal) }
      ].sort(function (a, b) { return b.points - a.points; }),
      cost: [
        { label: 'Freight and shipment fees', dollars: Math.round(tot.freight) },
        { label: 'Stock holding', dollars: Math.round(tot.holding) },
        { label: 'Write-offs', dollars: Math.round(tot.writeoff) },
        { label: 'Diverting trips', dollars: Math.round(extraBy.divert) },
        { label: 'Air freight premium', dollars: Math.round(extraBy.air) },
        { label: 'Expediting', dollars: Math.round(extraBy.expedite) },
        { label: 'Stock transfers', dollars: Math.round(extraBy.transfer) }
      ].sort(function (a, b) { return b.dollars - a.dollars; })
    };
    hist.scenario = { closeNode: cNode, closeFromDay: cNode ? rec(c0) : 0, closeToDay: cNode ? rec(c1) - 1 : 0, response: response,
      closeName: cNode ? nodes[cNode].name : '',
      delay: dly ? { mode: dly.mode, days: Math.round(dly.days || 0), fromDay: rec(dWin[0]), toDay: rec(dWin[1]) - 1 } : null,
      spike: spk ? { node: spk.node, nodes: Object.keys(spkAt), pct: spk.pct, fromDay: rec(sWin[0]), toDay: rec(sWin[1]) - 1 } : null };
    return hist;
  }

  // ---------------------------------------------------------------- compare two runs
  function compare(a, b) {
    var A = a.totals, B = b.totals;
    function row(metric, x, y, digits, better) {
      var f = Math.pow(10, digits);
      x = Math.round(x * f) / f; y = Math.round(y * f) / f;
      return { metric: metric, a: x, b: y, diff: Math.round((y - x) * f) / f, better: better };
    }
    var rows = [
      row('Fill rate (%)', A.fillPct, B.fillPct, 1, 'high'),
      row('Lost sales ($)', A['lostSales$'], B['lostSales$'], 0, 'low'),
      row('Extra cost of the response ($)', A['extraCost$'], B['extraCost$'], 0, 'low'),
      row('Cost-to-serve (% of sales)', A.costToServePct, B.costToServePct, 1, 'low'),
      row('Days of stock', A.daysOfStock, B.daysOfStock, 0, 'low'),
      row('Late trips', A.lateTrips, B.lateTrips, 0, 'low')
    ];
    var k = function (v) { v = Math.abs(v); return '$' + (v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : Math.round(v / 1000) + 'K'); };
    var verdict;
    if (rows.every(function (r) { return r.diff === 0; })) verdict = 'Scenarios A and B are the same.';
    else {
      var sales = rows[1].a - rows[1].b, cost = rows[2].b - rows[2].a;
      var who = sales >= 0 ? 'B' : 'A', other = sales >= 0 ? 'A' : 'B';
      var c = sales >= 0 ? cost : -cost;
      verdict = who + ' recovers ' + k(sales) + ' of sales compared with ' + other +
        (c > 0 ? ', for ' + k(c) + ' of extra cost.' : (c < 0 ? ', and costs ' + k(c) + ' less.' : ', at the same cost.'));
    }
    return { rows: rows, verdict: verdict };
  }

  var api = { run: run, WARM: WARM, compare: compare, canDivert: canDivert, otherHub: otherHub, HORIZON: HORIZON };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CTEngine = api;
})(typeof window !== 'undefined' ? window : this);
