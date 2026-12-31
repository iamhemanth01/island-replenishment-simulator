/* Control tower prototype: the live views (control tower, trips, inventory). */
(function () {
  'use strict';
  var CT = window.CT, S = CT.state, NET = CT.NET, NODE = CT.NODE, T = CT.TODAY, $ = CT.$, esc = CT.esc, money = CT.money, num = CT.num, C = CT.C;
  var P = NET.products, PN = {}; P.forEach(function (p) { PN[p.id] = p.name; });
  var MARKETS = NET.nodes.filter(function (n) { return n.type === 'market'; }), HUBS = NET.nodes.filter(function (n) { return n.type === 'hub'; });
  var price = NET.econ.price, margin = NET.econ.margin;
  var map = null, timer = null;

  // ---------------------------------------------------------------- today's numbers, now and at the end of the day
  var KPI_DEFAULT = ['deliveries', 'fill', 'sales', 'departures', 'cost', 'risk'];
  var kcfg = CT.load('kpis', null) || { on: KPI_DEFAULT.slice(), target: {} }, kpiEdit = false;
  function kpiAll(hx) {
    var h = hx || S.hist, f = CT.clock(), d = h.days[T - 1], dem = 0, sold = 0, demNow = 0, soldNow = 0, lowN = 0;
    MARKETS.forEach(function (mk) { P.forEach(function (p) { var x = d.stock[mk.id][p.id]; dem += x.demand; sold += x.sold; demNow += x.demand * f; soldNow += Math.min(x.sold, x.demand * f); }); });
    Object.keys(d.stock).forEach(function (id) { P.forEach(function (p) { if (d.stock[id][p.id].health === 'low') lowN++; }); });
    var now = {}, moving = 0, lateN = 0;
    CT.tripsAt(h, T, f).forEach(function (v) { now[v.id] = v.status; if (v.onMap) { moving++; if (v.trip.lateDays >= 1 || v.status === 'held') lateN++; } });
    var due = h.trips.filter(function (t) { return t.milestones.arrived.planned === T; });
    var delivered = due.filter(function (t) { var a = t.milestones.arrived.actual; return a !== null && (a < T || (a === T && now[t.id] === 'arrived')); }).length;
    var onTime = due.filter(function (t) { var a = t.milestones.arrived.actual; return a !== null && a <= T; }).length;
    var dep = h.trips.filter(function (t) { return t.milestones.departed.planned === T; });
    var gone = dep.filter(function (t) { var a = t.milestones.departed.actual; return a !== null && (a < T || (a === T && now[t.id] && now[t.id] !== 'loading' && now[t.id] !== 'planned')); }).length;
    var goneEod = dep.filter(function (t) { var a = t.milestones.departed.actual; return a !== null && a <= T; }).length;
    var cost = d.cost.freight + d.cost.holding + d.cost.writeoff + d.cost.extra;
    var w6 = CT.windowTotals(h, T - 6, T - 1), ctsNow = 100 * (w6['cost$'] + cost * f) / (w6['sales$'] + soldNow * price), cts = 100 * (w6['cost$'] + cost) / (w6['sales$'] + sold * price);
    var fillNow = demNow > 0 ? 100 * soldNow / demNow : 100, fillEod = dem > 0 ? 100 * sold / dem : 100, otEod = due.length ? 100 * onTime / due.length : 100;
    var mk = function (id, lab, val, sub, eod, n, unit, better, def) { return { id: id, lab: lab, val: val, sub: sub, eod: eod, n: n, unit: unit, better: better, def: def }; };
    var lateDue = due.filter(function (t) { var a = t.milestones.arrived.actual; return a === null || a > T; }), grp = {}, topG = null, short = null;
    lateDue.forEach(function (t) { var k = (t.mode === 'road' ? 'trucks' : 'sea deliveries') + ' from ' + NODE[t.from].name; grp[k] = (grp[k] || 0) + 1; if (!topG || grp[k] > grp[topG]) topG = k; });
    MARKETS.forEach(function (m2) { var g2 = 0; P.forEach(function (p) { var x = d.stock[m2.id][p.id]; g2 += (x.demand - x.sold) * price; }); if (g2 > 0 && (!short || g2 > short[1])) short = [m2.name, g2]; });
    var si = stockIssues()[0];
    var WHY = { deliveries: lateDue.length ? grp[topG] + ' of the ' + lateDue.length + ' late deliveries today are ' + topG + '.' : '', late: lateDue.length ? 'Most are ' + topG + '.' : '', fill: short ? short[0] + ' is the largest shortfall today, ' + money(short[1]) + ' short.' : '', lost: short ? short[0] + ' is the largest part, at ' + money(short[1]) + '.' : '', risk: si && si.value ? NODE[si.node].name + ' is ' + Math.round(100 * si.value / (d.kpi['atRisk$'] || 1)) + '% of it.' : '' };
    return [
      mk('deliveries', 'Deliveries today', delivered + ' of ' + due.length, 'delivered so far', CT.pct(otEod, 0) + ' on time', otEod, '%', 'high', 90),
      mk('fill', 'Order fill rate today', CT.pct(fillNow), 'of orders so far', CT.pct(fillEod), fillEod, '%', 'high', 97),
      mk('sales', 'Sales today', money(soldNow * price), 'shipped so far', money(sold * price) + ' of ' + money(dem * price) + ' ordered', sold * price, '$', 'high', Math.round(dem * price * 0.97 / 1000) * 1000),
      mk('departures', 'Departures today', gone + ' of ' + dep.length, 'dispatched so far', goneEod + ' of ' + dep.length + ' dispatched', dep.length ? 100 * goneEod / dep.length : 100, '%', 'high', 95),
      mk('cost', 'Cost to serve, last 7 days', CT.pct(ctsNow), money(cost * f) + ' spent so far today', CT.pct(cts) + ' of sales', cts, '%', 'low', 7.5),
      mk('risk', 'Sales at risk, next 4 weeks', money(d.kpi['atRisk$']), 'from projected stock-outs', null, d.kpi['atRisk$'], '$', 'low', 150000),
      mk('lost', 'Lost sales today', money((demNow - soldNow) * price), 'so far', money((dem - sold) * price), (dem - sold) * price, '$', 'low', 40000),
      mk('late', 'Trips behind plan', String(lateN), 'of ' + moving + ' on the move now', null, lateN, '', 'low', 6),
      mk('low', 'Stock positions low', String(lowN), 'location and product group pairs', null, lowN, '', 'low', 8),
      mk('dos', 'Days of stock', String(d.kpi.daysOfStock), 'network average', null, d.kpi.daysOfStock, ' d', 'low', 35),
      mk('stock', 'Stock value', money(d.kpi['stockValue$']), 'on hand and on the way', null, d.kpi['stockValue$'], '$', 'low', 35000000)
    ].map(function (k) {
      k.target = kcfg.target[k.id] !== undefined ? kcfg.target[k.id] : k.def;
      var gap = k.target ? (k.better === 'high' ? (k.target - k.n) / k.target : (k.n - k.target) / k.target) : 0;
      k.st = gap <= 0 ? 'ok' : (gap <= 0.1 ? 'warn' : 'bad');
      k.why = WHY[k.id] || '';
      k.tgt = 'Target ' + (k.better === 'high' ? 'at least ' : 'at most ') + (k.unit === '$' ? money(k.target) : k.target + k.unit);
      return k;
    });
  }
  function kpi(id) { return kpiAll().filter(function (k) { return k.id === id; })[0]; }
  function todayKpis() { var all = {}; kpiAll().forEach(function (k) { all[k.id] = k; }); return kcfg.on.filter(function (id) { return all[id]; }).map(function (id) { return all[id]; }); }
  // the same KPIs in a run of the twin where every open recommendation is approved
  var actCache = {};
  function actionsOf(list) {
    var sc = { tripActions: [], stockActions: [] };
    list.forEach(function (it) { var o = ranked(it)[0]; if (o.act.trip) sc.tripActions.push(o.act.trip); else sc.stockActions.push(o.act.stock); });
    return sc;
  }
  function ifAct() {
    var D = decisions().act;
    if (!D.length) return null;
    var sc = actionsOf(D);
    var key = JSON.stringify(sc) + JSON.stringify(S.live), by = {};
    if (!actCache[key]) actCache[key] = CT.runScenario(sc);
    kpiAll(actCache[key]).forEach(function (k) { by[k.id] = k; });
    return { n: D.length, by: by };
  }
  function tilesHtml() {
    var list = todayKpis(), fx = ifAct();
    $('#tiles').style.gridTemplateColumns = 'repeat(' + Math.max(1, Math.min(6, list.length)) + ', minmax(0, 1fr))';
    return list.map(function (k) {
      return '<div class="tile ' + k.st + '"><div class="lab">' + k.lab + '</div><div class="val">' + k.val + '</div><div class="sub">' + k.sub + '</div>' +
        (k.eod ? '<div class="eod"><span>Expected by end of day</span><b>' + k.eod + '</b></div>' : '<div class="eod"><span>&nbsp;</span><b>&nbsp;</b></div>') + '<div class="tgt">' + k.tgt + '</div>' + (function () { if (!fx) return ''; var a = k.eod || k.val, b = fx.by[k.id].eod || fx.by[k.id].val; return a === b ? '' : '<div class="kif ' + fx.by[k.id].st + '"><span>If you approve the ' + (fx.n > 1 ? fx.n + ' decisions' : 'decision') + '</span><b>' + b + '</b></div>'; })() + (k.why && k.st !== 'ok' ? '<div class="kwhy"><b>AI</b> ' + esc(k.why) + '</div>' : '') + '</div>';
    }).join('');
  }
  function kpiCfgHtml() {
    if (!kpiEdit) return '';
    var all = kpiAll(), by = {}; all.forEach(function (k) { by[k.id] = k; });
    var order = kcfg.on.concat(all.map(function (k) { return k.id; }).filter(function (id) { return kcfg.on.indexOf(id) < 0; }));
    return '<section class="card"><div class="chead"><h2>Choose the KPIs you track</h2><div class="tools"><button class="ghost small" data-kpi="reset">Back to the default set</button><button class="primary small" data-kpi="done">Done</button></div></div>' +
      '<p class="mut">Tick the measures you want on your control tower, set your own target for each, and use the arrows to order them. Your choice is saved in this browser.</p>' +
      '<table class="grid small"><thead><tr><th>Show</th><th>Measure</th><th>Now</th><th>Your target</th><th>Order</th></tr></thead><tbody>' + order.map(function (id) {
        var k = by[id], i = kcfg.on.indexOf(id), on = i >= 0;
        return '<tr><td><input type="checkbox" data-kon="' + id + '"' + (on ? ' checked' : '') + ' aria-label="Show ' + k.lab + '"></td><td><b>' + k.lab + '</b></td><td>' + (k.eod || k.val) + '</td>' +
          '<td>' + (k.better === 'high' ? 'at least ' : 'at most ') + '<input type="number" class="num" data-ktarget="' + id + '" value="' + k.target + '" step="any" aria-label="Target for ' + k.lab + '"> ' + (k.unit === '$' ? 'dollars' : k.unit) + '</td>' +
          '<td>' + (on ? '<button class="ghost small" data-kmove="' + id + ':-1"' + (i === 0 ? ' disabled' : '') + '>&uarr;</button> <button class="ghost small" data-kmove="' + id + ':1"' + (i === kcfg.on.length - 1 ? ' disabled' : '') + '>&darr;</button>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></section>';
  }

  // ---------------------------------------------------------------- what needs a decision
  function tripIssues() {
    return CT.tripsAt(S.hist, T, CT.clock()).filter(function (v) { return v.status !== 'arrived' && v.status !== 'planned' && (v.late >= 2 || v.status === 'held'); })
      .map(function (v) {
        var t = v.trip;
        return { key: 'T:' + v.id, kind: 'trip', trip: t, v: v, value: t.load * price,
          title: CT.modeName(t) + ' ' + v.id + ' to ' + NODE[t.to].name + (v.status === 'held' ? ' is held' : ' is ' + t.lateDays + ' days late'),
          meta: NODE[t.from].name + ' to ' + NODE[t.to].name + ' · planned ' + CT.fmtDay(t.milestones.arrived.planned) + ', now expected ' + CT.fmtDay(t.etaDay) + ' · cargo ' + money(t.load * price) };
      }).sort(function (a, b) { return b.value - a.value; });
  }
  function lowest(nodeId) {
    var st = S.hist.days[T - 1].stock[nodeId], best = null;
    P.forEach(function (p) { if (!best || st[p.id].daysCover < st[best].daysCover) best = p.id; });
    return best;
  }
  function stockIssues() {
    var d = S.hist.days[T - 1], out = [], seen = {};
    d.exceptions.forEach(function (e) {
      if (e.type !== 'stockout_risk') return;
      var pid = lowest(e.ref), x = d.stock[e.ref][pid]; seen[e.ref] = 1;
      out.push({ key: 'S:' + e.ref, kind: 'stock', node: e.ref, product: pid, value: e['atRisk$'], title: e.text,
        meta: PN[pid] + ': ' + num(x.onHand) + ' cases on hand, ' + x.daysCover + ' days of cover, ' + num(x.inTransit) + ' on the way · ' + money(e['atRisk$']) + ' of sales at risk' });
    });
    HUBS.forEach(function (hb) {
      P.forEach(function (p) {
        var x = d.stock[hb.id][p.id]; if (x.health !== 'low' || seen[hb.id]) return; seen[hb.id] = 1;
        out.push({ key: 'S:' + hb.id, kind: 'stock', node: hb.id, product: p.id, value: 0, title: hb.name + ': ' + p.name.toLowerCase() + ' are low',
          meta: p.name + ': ' + num(x.onHand) + ' cases on hand, ' + x.daysCover + ' days of cover, ' + num(x.inTransit) + ' on the way · feeds ' + MARKETS.filter(function (m) { return m.source === hb.id; }).length + ' markets' });
      });
    });
    return out.sort(function (a, b) { return b.value - a.value; });
  }
  var optCache = {};
  function options(it) {
    var k = it.key + '|' + JSON.stringify(S.live);
    if (!optCache[k]) { optCache[k] = it.kind === 'trip' ? tripOptions(it) : stockOptions(it); optCache[k].next = it.next; }
    it.next = optCache[k].next;   // items are rebuilt on every refresh, so carry the next delivery over from the cache
    return optCache[k];
  }
  function hurtText(o) { return o.hurt ? 'leaves ' + o.hurt.name + ' short in ' + o.hurt.times + ' of ' + o.n + ' futures, losing ' + money(o.hurt.lost) + ' of sales there on average' : ''; }
  function odds(o) { return o.wins + ' of ' + o.n; }
  function signed(v) { return Math.abs(v) < 0.5 ? '$0' : (v > 0 ? '+' : '') + money(v); }
  // cost, sales and profit are averages across the possible futures; the single live run only supplies the arrival day
  function evalOption(extra) { return Object.assign(extra, CT.outlook(extra.act.trip ? { tripActions: [extra.act.trip] } : { stockActions: [extra.act.stock] })); }
  function tripOptions(it) {
    var t = it.trip, out = [];
    if (!t.expedited) {
      var a = { tripId: t.id, action: 'expedite', day: T }, r = CT.runScenario({ tripActions: [a] }), t2 = CT.tripsById(r)[t.id];
      if (t2 && t2.etaDay < t.etaDay) out.push(evalOption({ label: 'Expedite', detail: 'priority handling and customs', eta: t2.etaDay, act: { trip: a } }));
    }
    if (NODE[t.to].type === 'hub' && t.milestones.customs.actual === null && !t.diverted && CT.ENG.otherHub(NET, t.to)) {
      var b = { tripId: t.id, action: 'divert', day: T }, r2 = CT.runScenario({ tripActions: [b] }), t3 = CT.tripsById(r2)[t.id];
      out.push(evalOption({ label: 'Re-route', detail: 'to ' + CT.ENG.otherHub(NET, t.to).name, eta: t3 ? t3.etaDay : t.etaDay, act: { trip: b } }));
    }
    return out;
  }
  function daily(x) { return x.daysCover > 0 ? x.onHand / x.daysCover : (x.demand || 0); }
  function family(id) { var n = NODE[id]; return n.road ? 'road:' + n.source : 'sea'; }
  function stockOptions(it) {
    var st = S.hist.days[T - 1].stock, me = st[it.node][it.product], out = [], best = null, bestKm = 1e9, bestSurplus = 0;
    var use = Math.max(daily(me), me.demand || 0), need = Math.max(0, 10 * use - me.onHand);
    Object.keys(st).forEach(function (id) {
      if (id === it.node || !NODE[id].road || family(id) !== family(it.node)) return;   // only within one country: between islands it means export and import
      var x = st[id][it.product], surplus = x.onHand - 14 * daily(x), km = NET.km(NODE[id], NODE[it.node]);
      if (surplus >= Math.min(need, 400) && km < bestKm) { bestKm = km; best = id; bestSurplus = surplus; }
    });
    var qty = Math.floor(Math.min(bestSurplus * 0.6, need) / 20) * 20;
    if (best && qty >= 100) {
      var a = { type: 'transfer', from: best, to: it.node, product: it.product, qty: qty, day: T }, r = CT.runScenario({ stockActions: [a] });
      var tr = r.trips.filter(function (x) { return x.transfer && x.to === it.node && x.orderDay === T; })[0];
      if (tr) out.push(evalOption({ label: 'Transfer ' + num(qty) + ' cases', detail: 'from ' + NODE[best].name, eta: tr.etaDay, act: { stock: a } }));
    }
    var inbound = CT.tripsAt(S.hist, T, CT.clock()).filter(function (v) { return v.trip.to === it.node && v.status !== 'arrived' && v.trip.contents[it.product] > 0 && !v.trip.expedited; })
      .sort(function (x, y) { return x.trip.etaDay - y.trip.etaDay; })[0];
    if (inbound) {
      var b = { tripId: inbound.id, action: 'expedite', day: T }, r2 = CT.runScenario({ tripActions: [b] }), t2 = CT.tripsById(r2)[inbound.id];
      if (t2 && t2.etaDay < inbound.trip.etaDay) out.push(evalOption({ label: 'Expedite inbound', detail: CT.modeName(inbound.trip).toLowerCase() + ' ' + inbound.id + ', ' + num(inbound.trip.contents[it.product]) + ' cases', eta: t2.etaDay, act: { trip: b } }));
    }
    var gap = (inbound ? inbound.trip.etaDay - T : 10) - 4, airQty = Math.floor(use * gap / 20) * 20;
    if (NODE[it.node].type === 'market' && airQty >= 100) {
      var c = { type: 'air', to: it.node, product: it.product, qty: airQty, day: T }, r3 = CT.runScenario({ stockActions: [c] });
      var at = r3.trips.filter(function (x) { return x.transfer && x.mode === 'air' && x.to === it.node && x.orderDay === T; })[0];
      if (at) out.push(evalOption({ label: 'Fly ' + num(airQty) + ' cases', detail: 'from ' + NODE[at.from].name, eta: at.etaDay, act: { stock: c } }));
    }
    it.next = inbound ? CT.modeName(inbound.trip) + ' ' + inbound.id + ' due ' + CT.fmtDay(inbound.eta) : 'nothing on the way';
    return out;
  }
  function work(key) { return S.work[key] || (S.work[key] = { status: 'New', owner: 'Unassigned' }); }
  function oddsHtml(o) { return '<span class="odds' + (o.ok ? ' ok' : '') + '"><i><u style="width:' + Math.round(100 * o.wins / o.n) + '%"></u></i>' + odds(o) + '</span>'; }
  // one bar per possible future, worst to best: green where the option pays back, red where it loses money
  function futuresHtml(o, small) {
    var W = 340, H = small ? 34 : 84, hi = Math.max(0, o.nets[o.n - 1]), lo = Math.min(0, o.nets[0]), span = (hi - lo) || 1, y = function (v) { return 2 + (H - 4) * (hi - v) / span; }, w = W / o.n;
    return '<figure class="fut' + (small ? ' sm' : '') + '"><svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Pays back in ' + odds(o) + ' possible futures">' +
      o.nets.map(function (v, i) { var a = y(Math.max(0, v)), b = y(Math.min(0, v)); return '<rect x="' + (i * w + 1.5).toFixed(1) + '" y="' + a.toFixed(1) + '" width="' + (w - 3).toFixed(1) + '" height="' + Math.max(1.5, b - a).toFixed(1) + '" fill="' + (v > 0 ? C.ok : C.bad) + '"><title>' + signed(v) + ' profit in this future</title></rect>'; }).join('') +
      '<line x1="0" x2="' + W + '" y1="' + y(0) + '" y2="' + y(0) + '" stroke="#667085" stroke-width="1"/></svg>' +
      '<figcaption><span>worst ' + signed(o.nets[0]) + '</span><span>best ' + signed(o.nets[o.n - 1]) + '</span></figcaption></figure>';
  }
  function apply(o, it, who) {
    if (o.act.trip) S.live.tripActions.push(o.act.trip); else S.live.stockActions.push(o.act.stock);
    work(it.key).status = 'Resolved';
    CT.log('Approved: ' + o.label.toLowerCase() + ' ' + o.detail + ' for "' + it.title + '": cost ' + money(o.cost) + ', average effect on profit ' + signed(o.net) + ', pays back in ' + odds(o) + ' futures' + (o.hurt ? ' (' + hurtText(o) + ')' : ''), who);
    CT.rerun();
    if (CT.flow) CT.flow.refresh();
  }
  function tripAct(id, action) {
    S.live.tripActions.push({ tripId: id, action: action, day: T });
    CT.log({ expedite: 'Expedited', hold: 'Held for 3 days', divert: 'Re-routed' }[action] + ' trip ' + id);
    CT.rerun();
  }
  function bestNet(it) { var b = 0; options(it).forEach(function (o) { if (o.ok && o.net > b) b = o.net; }); return b; }
  function itemsOf(kind) {
    var list = (kind === 'trip' ? tripIssues() : stockIssues()).slice(0, 8);
    list.forEach(function (it) { it.gain = bestNet(it); });
    return list.sort(function (a, b) { return (b.gain - a.gain) || (b.value - a.value); });
  }

  // ---------------------------------------------------------------- control tower
  var ai = { approved: 0, changed: 0, dismissed: 0 }, showWatch = false;
  var REASONS = ['The customer agreed to wait', 'Already handled outside the system', 'Not worth the cost', 'Other'];
  var learn = CT.load('learn', null) || { minNet: 0, n: 0 };
  function decisions() {
    var all = itemsOf('trip').concat(itemsOf('stock'));
    var open = all.filter(function (it) { var s = work(it.key).status; return s !== 'Resolved' && s !== 'Dismissed'; });
    var used = {};   // a late trip and the stock position it feeds can share one action: ask for it once
    return { all: all, act: open.filter(function (it) { return it.gain > learn.minNet; }).sort(function (a, b) { return b.gain - a.gain; }).filter(function (it) { var k = JSON.stringify(ranked(it)[0].act); if (used[k]) return false; return (used[k] = true); }), watch: open.filter(function (it) { return !(it.gain > learn.minNet); }) };
  }
  function ranked(it) { return options(it).slice().sort(function (a, b) { return (b.ok - a.ok) || (b.net - a.net); }); }
  // what the AI did to reach the briefing: counted, not written
  function aiRowHtml(D) {
    var moving = CT.tripsAt(S.hist, T, CT.clock()).filter(function (v) { return v.onMap; }).length, tested = 0;
    D.all.forEach(function (it) { tested += options(it).length; });
    var step = function (v, l) { return '<div><b>' + v + '</b><span>' + l + '</span></div>'; };
    return '<div class="airow"><div class="aiwork">' + step(moving, 'vehicles checked') + step(MARKETS.length * P.length, 'stock positions checked') + step(tested, 'options tested, each in ' + CT.FUTURES + ' possible futures') + step(D.act.length, D.act.length === 1 ? 'needs you' : 'need you') + '</div></div>';
  }
  function briefHtml(D) {
    var del = kpi('deliveries'), fill = kpi('fill'), n = D.act.length, all = n ? CT.outlook(actionsOf(D.act)) : null;
    var done = ai.approved + ai.changed + ai.dismissed, pred = CT.flow ? CT.flow.count('trip_predicted') : 0;
    return '<div class="brief"><span class="aitag">AI briefing</span><p>Today is on course to end at <b>' + del.eod + '</b> for deliveries (' + del.tgt.toLowerCase() + ') and <b>' + fill.eod + '</b> order fill (' + fill.tgt.toLowerCase() + '). ' +
      (n ? '<b>' + n + ' decision' + (n > 1 ? 's need' : ' needs') + ' you.</b> Approving ' + (n > 1 ? 'them' : 'it') + ' adds about <b>' + money(all.net) + ' of profit</b> on average and pays back in <b>' + odds(all) + '</b> possible futures.' : '<b>No decision needs you right now.</b>') +
      (pred ? ' I expect ' + pred + ' more trip' + (pred > 1 ? 's' : '') + ' to arrive late and have sent early warnings.' : '') +
      (D.watch.length ? ' I am watching ' + D.watch.length + ' other issue' + (D.watch.length > 1 ? 's' : '') + ' that need no action from you.' : '') + '</p>' +
      (learn.minNet > 0 ? '<p class="learned"><b>Learned from you:</b> you dismissed ' + learn.n + ' recommendation' + (learn.n > 1 ? 's' : '') + ' as not worth the cost, so I now bring you only decisions worth more than ' + money(learn.minNet) + ' of profit. <button class="link inline" data-learn="reset">Forget this</button></p>' : '') +
      aiRowHtml(D) + (done ? '<p class="mut">Today you approved ' + ai.approved + ', chose another option on ' + ai.changed + ' and dismissed ' + ai.dismissed + ' of my recommendations.</p>' : '') + '</div>';
  }
  function decisionsHtml(D) {
    var h = D.act.length ? '<ul class="attn">' + D.act.slice(0, 3).map(function (it) {
      var o = ranked(it)[0];
      return '<li class="' + (it.key === S.sel.decision ? 'on' : '') + '"><div><div class="t">' + esc(it.title) + '</div><div class="s"><b>' + esc(o.label) + '</b> ' + esc(o.detail) + '</div><div class="s"><b class="pos">+' + money(o.net) + ' profit on average</b> · costs ' + money(o.cost) + '</div><div class="s">' + oddsHtml(o) + ' futures pay back</div></div><button class="primary small" data-dec="' + it.key + '">Review</button></li>';
    }).join('') + '</ul>' + (D.act.length > 3 ? '<p class="mut">' + (D.act.length - 3) + ' more after these.</p>' : '') : '<p class="mut">Nothing needs you right now.</p>';
    if (D.watch.length) h += '<button class="link" data-watch="1">' + (showWatch ? 'Hide' : 'Show') + ' the ' + D.watch.length + ' issue' + (D.watch.length > 1 ? 's' : '') + ' the AI is watching</button>' +
      (showWatch ? '<ul class="attn quiet">' + D.watch.map(function (it) { return '<li><div><div class="t">' + esc(it.title) + '</div><div class="s">' + (it.gain > 0 ? 'Worth ' + money(it.gain) + ', below the ' + money(learn.minNet) + ' you act on' : 'No action pays back often enough') + '</div></div><button class="ghost small" data-dec="' + it.key + '">Why</button></li>'; }).join('') + '</ul>' : '');
    return h;
  }
  function coverAt(nodeId) { var st = S.hist.days[T - 1].stock[nodeId]; return st ? st[lowest(nodeId)].daysCover : null; }
  function cardHtml(it) {
    var opts = ranked(it), best = opts.length && opts[0].ok ? opts[0] : null, perm = it.kind === 'trip' ? 'act.trips' : 'act.stock', g = CT.guard(perm), why, rec;
    var sec = function (h, body) { return '<div class="dsec"><h3>' + h + '</h3>' + body + '</div>'; };
    if (it.kind === 'trip') { var c = coverAt(it.trip.to); why = 'It carries ' + money(it.value) + ' of stock for ' + NODE[it.trip.to].name + (c !== null ? ', where the lowest product group has ' + c + (c === 1 ? ' day' : ' days') + ' of cover' : '') + '. ' + (best ? 'Left alone, about ' + money(best.sales) + ' more sales are lost on average.' : (opts.length ? 'Acting pays back in too few of the ' + CT.FUTURES + ' futures to be worth it.' : 'No faster option is available.')); }
    else why = (it.value ? money(it.value) + ' of sales are at risk here over the next four weeks. ' : 'This hub feeds the markets around it. ') + 'Next delivery: ' + (it.next || 'none planned') + '. ' + (best ? 'Left alone, about ' + money(best.sales) + ' more sales are lost on average.' : 'No option pays back in at least half of the ' + CT.FUTURES + ' futures.');
    if (best) rec = '<p><b>' + esc(best.label) + '</b> ' + esc(best.detail) + '.</p><div class="kgrid four"><div class="k"><div class="lab">Arrives</div><div class="val">' + CT.fmtDay(best.eta) + '</div></div><div class="k"><div class="lab">Costs</div><div class="val">' + money(best.cost) + '</div></div><div class="k"><div class="lab">Protects</div><div class="val">' + money(best.sales) + '</div></div><div class="k"><div class="lab">Profit effect</div><div class="val pos">+' + money(best.net) + '</div></div></div><p class="oddsline"><b>Tested in ' + best.n + ' possible futures: pays back in ' + best.wins + '.</b> Each bar is one future. Profit is usually between ' + signed(best.lo) + ' and ' + signed(best.hi) + '; the figures above are averages.</p>' + futuresHtml(best);
    else rec = '<p><b>Take no action.</b> Keep the customer informed. I will raise it again if the picture changes.</p>';
    var alts = opts.filter(function (o) { return o !== best; }).sort(function (a, b) { return (b.hurt ? 1 : 0) - (a.hurt ? 1 : 0); }).map(function (o) {
      return '<li><b>' + esc(o.label) + '</b> ' + esc(o.detail) + ': ' + (!o.ok ? 'rejected, it pays back in ' + (o.wins ? 'only ' + odds(o) : 'none of the ' + o.n) + ' futures' + (o.hurt ? ' and ' + esc(hurtText(o)) : ', ' + signed(o.net) + ' on average') : 'second best, ' + signed(o.net) + ' on average against ' + signed(best.net)) + '.' + futuresHtml(o, true) + '</li>';
    });
    if (best) alts.push('<li><b>Do nothing</b>: rejected, about ' + money(best.sales) + ' more sales would be lost on average.</li>');
    var others = opts.filter(function (o) { return o !== best; });
    return '<div class="dcard"><div class="dhead"><span class="aitag">AI recommendation</span><button class="ghost small" data-clear="1">Close</button></div>' +
      sec('Situation', '<p>' + esc(it.title) + '. ' + esc(it.meta) + '.</p>') + sec('Why it matters', '<p id="aiwhy">' + esc(why) + '</p>') + sec('What I recommend', rec) +
      (alts.length ? sec('What else I tested', '<ul class="alts">' + alts.join('') + '</ul>') : '') +
      '<div class="iact">' + (best ? '<button class="primary" data-do="approve"' + g + '>Approve</button>' : '') +
      (others.length ? '<select id="altpick"' + g + '>' + opts.map(function (o, j) { return o === best ? '' : '<option value="' + j + '">' + esc(o.label + ' ' + o.detail) + '</option>'; }).join('') + '</select><button class="ghost small" data-do="alt"' + g + '>Use this instead</button>' : '') + '</div>' +
      '<div class="iact"><select id="whynot"' + g + '>' + REASONS.map(function (r) { return '<option>' + r + '</option>'; }).join('') + '</select><button class="ghost small" data-do="dismiss"' + g + '>Dismiss</button></div></div>';
  }
  // approve, use another option, or dismiss: the same on every screen
  function decide(a, cur) {
    var opts = ranked(cur);
    if (a === 'approve') { apply(opts[0], cur); ai.approved++; }
    else if (a === 'alt') { apply(opts[+$('#altpick').value], cur); ai.changed++; }
    else {
      work(cur.key).status = 'Dismissed'; ai.dismissed++; CT.log('Dismissed the AI recommendation for "' + cur.title + '". Reason: ' + $('#whynot').value);
      if ($('#whynot').value === 'Not worth the cost' && opts[0] && opts[0].ok) { learn.n++; learn.minNet = Math.max(learn.minNet, Math.ceil(opts[0].net / 1000) * 1000); CT.save('learn', learn); CT.log('The AI raised the value it acts on to ' + money(learn.minNet), 'AI'); }
    }
  }
  function findItem(key) { return decisions().all.filter(function (it) { return it.key === key; })[0]; }
  function ms(label, m) {
    m = { planned: m.planned, actual: CT.trip.fact(m) }; var late = m.actual !== null && m.actual > m.planned;
    return '<tr><td>' + label + '</td><td>' + CT.fmtDay(m.planned) + '</td><td class="' + (late ? 'neg' : '') + '">' + (m.actual === null ? '<span class="mut">pending</span>' : CT.fmtDay(m.actual)) + '</td></tr>';
  }
  // how sure the arrival day is: the same 20 futures as everywhere else
  function etaConf(v) {
    var r = CT.tripRisk().filter(function (x) { return x.v.id === v.id; })[0]; if (!r) return '';
    var day = v.eta, on = 0, d1 = 0; r.arr.forEach(function (a) { if (a <= day) on++; else if (a === day + 1) d1++; });
    var later = r.arr.length - on - d1, w = function (n) { return Math.round(100 * n / r.arr.length); };
    return '<div class="conf"><span class="aitag">AI prediction</span><p>Arrives by <b>' + CT.fmtDay(day) + '</b> in <b>' + on + ' of ' + CT.FUTURES + '</b> possible futures.' + (d1 ? ' A day later in ' + d1 + '.' : '') + (later ? ' Later still in ' + later + '.' : '') + '</p>' +
      '<div class="cbar"><i style="width:' + w(on) + '%;background:' + C.ok + '"></i><i style="width:' + w(d1) + '%;background:' + C.warn + '"></i><i style="width:' + w(later) + '%;background:' + C.bad + '"></i></div></div>';
  }
  function detailHtml() {
    var h = S.hist;
    if (S.sel.decision) { var it = findItem(S.sel.decision); if (it) return cardHtml(it); }
    if (S.sel.trip) {
      var t = CT.tripsById(h)[S.sel.trip], v = CT.tripsAt(h, T, CT.clock()).filter(function (x) { return x.id === S.sel.trip; })[0];
      if (!t || !v) return '<p class="mut">That trip is no longer active.</p>';
      var span = Math.max(1, t.etaDay - t.milestones.departed.planned), done = Math.max(0, Math.min(1, (T - 1 + CT.clock() - t.milestones.departed.planned) / span));
      var open = v.status !== 'arrived';
      return '<div class="dhead"><span class="mode" style="color:' + v.color + '">' + CT.glyph(t.mode) + '</span><div><b>' + CT.modeName(t) + ' ' + t.id + '</b><div class="mut">' + esc(NODE[t.from].name) + ' to ' + esc(NODE[t.to].name) + '</div></div><span class="pill" style="background:' + v.color + '1a;color:' + v.color + '">' + CT.STATUS[v.status] + '</span></div>' +
        '<div class="prog"><i style="width:' + Math.round(done * 100) + '%;background:' + v.color + '"></i></div><div class="progl"><span>' + esc(NODE[t.from].name) + '</span><span>' + (v.late >= 1 ? v.late + (v.late > 1 ? ' days' : ' day') + ' late · ' : 'on plan · ') + 'expected ' + CT.fmtDay(v.eta) + '</span></div>' +
        (open ? etaConf(v) : '') + '<table class="grid small"><thead><tr><th>Step</th><th>Planned</th><th>Actual</th></tr></thead><tbody>' + ms('Loading', t.milestones.loading) + ms('Departed', t.milestones.departed) + ms('Reached port or city', t.milestones.customs) + ms('Delivered', t.milestones.arrived) + '</tbody></table>' +
        '<p class="mut">Carrier ' + esc(CT.carrierOf(t)) + ' · ' + money(t.load * price) + ' · ' + CT.trip.tonnes(t.load) + ' · ' + CT.trip.volume(t.load) + '</p><button class="ghost small" data-sheet="' + t.id + '">Full trip details</button>' +
        (open ? '<div class="iact"><button class="ghost small" data-tripact="expedite" data-id="' + t.id + '"' + (t.expedited ? ' disabled' : CT.guard('act.trips')) + '>' + (t.expedited ? 'Expedited' : 'Expedite') + '</button><button class="ghost small" data-tripact="hold" data-id="' + t.id + '"' + CT.guard('act.trips') + '>Hold 3 days</button><button class="ghost small" data-clear="1">Clear</button></div>' : '');
    }
    if (S.sel.node) {
      var n = NODE[S.sel.node], st = h.days[T - 1].stock[n.id];
      var inbound = CT.tripsAt(h, T, CT.clock()).filter(function (x) { return x.trip.to === n.id && x.status !== 'arrived'; });
      return '<div class="dhead"><div><b>' + esc(n.name) + '</b><div class="mut">' + (n.type === 'factory' ? 'Plant' : (n.type === 'hub' ? 'Hub' : (n.road ? 'Customer city, served by truck' : 'Island market, served by sea'))) + '</div></div><button class="ghost small" data-clear="1">Clear</button></div>' +
        (st ? '<table class="grid small"><thead><tr><th>Product group</th><th class="r">On hand</th><th class="r">Cover</th><th></th></tr></thead><tbody>' + P.map(function (p) { var x = st[p.id]; return '<tr><td>' + p.name + '</td><td class="r">' + num(x.onHand) + '</td><td class="r">' + x.daysCover + ' d</td><td><span class="pill ' + x.health + '">' + x.health + '</span></td></tr>'; }).join('') + '</tbody></table>' : '') +
        '<p class="mut">' + (inbound.length ? inbound.length + ' inbound: ' + inbound.slice(0, 4).map(function (x) { return x.id + ' (' + CT.fmtDay(x.trip.etaDay) + ')'; }).join(', ') : 'No inbound trips right now.') + '</p>';
    }
    return '<p class="mut">Select Review on a decision to see the AI\'s reasoning, or select a vehicle or a location on the map.</p>';
  }
  function drawMap() {
    if (!map) return;
    var d = CT.mapData(S.hist, T, CT.clock(), { mode: S.mapFilter.mode, show: S.mapFilter.show, routes: false, selTrip: S.sel.trip, selNode: S.sel.node });
    map.draw(d);
    var n = d.vehicles.length, late = d.vehicles.filter(function (v) { return v.color !== C.ok; }).length;
    $('#mapcount').textContent = n + ' vehicle' + (n === 1 ? '' : 's') + ' on the move' + (late ? ', ' + late + ' behind plan' : ', all on time') + ' · select one to see its route';
  }
  function refreshTower() {
    if (!$('#tiles')) return;
    var D = decisions();
    $('#brief').innerHTML = briefHtml(D); $('#kpicfg').innerHTML = kpiCfgHtml(); $('#tiles').innerHTML = tilesHtml(); $('#attn').innerHTML = decisionsHtml(D);
    $('#dtitle').textContent = S.sel.decision ? 'Decision' : 'Selected';
    $('#detail').innerHTML = detailHtml(); drawMap();
    if (CT.flow) CT.flow.refresh();
    if (S.sel.decision && S.apiKey && CT.askModel) {
      var it = findItem(S.sel.decision), key = S.sel.decision;
      if (it) CT.askModel('In two or three plain sentences, explain to a planner why this issue matters and why the first option is recommended.', { issue: it.title, detail: it.meta, options_tested_in_the_digital_twin: ranked(it).map(function (o) { return { option: o.label + ' ' + o.detail, cost_usd: Math.round(o.cost), sales_protected_usd: Math.round(o.sales), average_profit_effect_usd: Math.round(o.net), pays_back_in_futures: odds(o), side_effect: hurtText(o) || 'none' }; }) })
        .then(function (text) { var el = $('#aiwhy'); if (el && S.sel.decision === key) el.textContent = text; }).catch(function () { /* keep the built-in explanation */ });
    }
  }
  function seg(name, cur, opts) { return '<div class="seg" data-seg="' + name + '">' + opts.map(function (o) { return '<button data-v="' + o[0] + '"' + (o[0] === String(cur) ? ' class="on"' : '') + '>' + o[1] + '</button>'; }).join('') + '</div>'; }
  function saveK() { CT.save('kpis', kcfg); }
  function renderTower(main) {
    main.innerHTML = '<section class="card" id="brief"></section><div class="khead"><h2>Today</h2><button class="ghost small" data-kpi="edit">Customise KPIs</button></div><div id="kpicfg"></div><div class="tiles" id="tiles"></div>' +
      '<div class="cols"><section class="card"><div class="chead"><h2>Vehicles on the move now</h2><span class="mut" id="mapcount"></span></div>' +
      '<div class="filters">' + seg('mode', S.mapFilter.mode, [['all', 'All'], ['road', 'Trucks'], ['sea', 'Vessels'], ['air', 'Air']]) + seg('show', S.mapFilter.show, [['all', 'All'], ['late', 'Behind plan only']]) + '</div>' +
      '<div id="map" class="map"></div>' + CT.legend() + '</section>' +
      '<div class="side"><section class="card"><div class="chead"><h2>Decisions for you</h2><span class="mut">ranked by what acting is worth</span></div><div id="attn"></div></section><section class="card"><div class="chead"><h2 id="dtitle">Selected</h2></div><div id="detail"></div></section></div></div>';
    map = new CT.MapView($('#map'), { onVehicle: function (id) { S.sel = { trip: id, node: null }; refreshTower(); }, onNode: function (id) { S.sel = { trip: null, node: id }; refreshTower(); } });
    CT.maps.push(map);
    refreshTower();
    main.onclick = function (e) {
      var t = e.target, sg = t.closest('[data-seg]'), a;
      if (t.disabled) return;
      if (sg && t.getAttribute('data-v')) { S.mapFilter[sg.getAttribute('data-seg')] = t.getAttribute('data-v'); sg.querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', b === t); }); drawMap(); return; }
      if ((a = t.getAttribute('data-kpi'))) { if (a === 'edit') kpiEdit = !kpiEdit; if (a === 'done') kpiEdit = false; if (a === 'reset') { kcfg = { on: KPI_DEFAULT.slice(), target: {} }; saveK(); } refreshTower(); return; }
      if ((a = t.getAttribute('data-kmove'))) { var p = a.split(':'), i = kcfg.on.indexOf(p[0]), j = i + (+p[1]); if (i >= 0 && j >= 0 && j < kcfg.on.length) { kcfg.on[i] = kcfg.on[j]; kcfg.on[j] = p[0]; saveK(); } refreshTower(); return; }
      if ((a = t.getAttribute('data-dec'))) { var it = findItem(a); S.sel = { decision: a, trip: it && it.kind === 'trip' ? it.trip.id : null, node: it && it.kind === 'stock' ? it.node : null }; refreshTower(); return; }
      if (t.getAttribute('data-sheet')) { CT.openTrip(t.getAttribute('data-sheet')); return; }
      if (t.getAttribute('data-learn')) { learn = { minNet: 0, n: 0 }; CT.save('learn', learn); refreshTower(); return; }
      if (t.getAttribute('data-watch')) { showWatch = !showWatch; refreshTower(); return; }
      if ((a = t.getAttribute('data-do'))) {
        var cur = findItem(S.sel.decision); if (!cur) return;
        decide(a, cur);
        S.sel = { trip: null, node: null }; refreshTower(); return;
      }
      if (t.getAttribute('data-clear')) { S.sel = { trip: null, node: null }; refreshTower(); return; }
      if (t.getAttribute('data-tripact')) { tripAct(t.getAttribute('data-id'), t.getAttribute('data-tripact')); refreshTower(); }
    };
    main.onchange = function (e) {
      var t = e.target, a;
      if ((a = t.getAttribute('data-kon'))) { var i = kcfg.on.indexOf(a); if (t.checked && i < 0) kcfg.on.push(a); if (!t.checked && i >= 0 && kcfg.on.length > 1) kcfg.on.splice(i, 1); saveK(); refreshTower(); }
      else if ((a = t.getAttribute('data-ktarget'))) { var v = parseFloat(t.value); if (isFinite(v) && v > 0) { kcfg.target[a] = v; saveK(); } refreshTower(); }
    };
    clearInterval(timer); timer = setInterval(function () { if (S.tab === 'tower' && !kpiEdit && !S.sel.decision) refreshTower(); }, 30000);
  }

  // ---------------------------------------------------------------- trips: will each delivery arrive in time to matter?
  var tripFilter = { mode: 'all', status: 'open' }, tripUi = { open: null, all: false, sent: {} };
  function planTrips() {
    var R = CT.tripRisk(), half = CT.FUTURES / 2, seen = {}, stock = {}, G = { act: [], chase: [], save: [], notSaved: [], keep: [], inform: [], stock: [], told: 0, lateFine: 0, all: R };
    var closed = function (k) { var w = S.work[k]; return !!w && (w.status === 'Resolved' || w.status === 'Dismissed'); };
    stockIssues().forEach(function (i) { stock[i.node] = i; });
    var st = S.hist.days[T - 1].stock, used = {};
    // 1. who will notice: destinations that run short while they wait
    R.slice().sort(function (x, y) { return y.loss - x.loss; }).forEach(function (r) {
      var t = r.v.trip, node = NODE[t.to];
      if (node.type !== 'market' || seen[t.to] || !(r.short >= half || (r.v.late >= 1 && r.short >= CT.FUTURES / 5))) return;
      var it = stock[t.to] || { key: 'S:' + t.to, kind: 'stock', node: t.to, product: r.prod, value: 0, title: node.name + ' may run short', meta: PN[r.prod] };
      seen[t.to] = true; used[t.id] = true;
      if (closed(it.key)) return;
      var row = { r: r, it: it, key: it.key, now: st[t.to][r.prod].onHand < 1 }, o = r.short >= half ? ranked(it)[0] : null;
      if (o && o.ok && o.net > learn.minNet) { row.best = o; if (o.act.trip) G.act.push(row); else G.stock.push(row); }      // moving stock is an inventory decision
      else if (tripUi.sent[t.id]) G.told++; else G.inform.push(row);
    });
    itemsOf('trip').forEach(function (it) { if (seen[it.trip.to] || !(it.gain > learn.minNet) || closed(it.key)) return; used[it.trip.id] = true; G.act.push({ it: it, key: it.key, best: ranked(it)[0], trip: it.trip }); });
    // 2. still on plan, but likely to slip, or stuck at customs: ask before it becomes a delay
    G.chase = R.filter(function (r) { var c = CT.trip.fact(r.v.trip.milestones.customs), stuck = r.v.status === 'at_customs' && c !== null && T - c >= 1; r.stuck = stuck ? T - c : 0; r.open = !CT.trip.confirmed(r.v); return !S.asked[r.v.id] && (stuck || r.open || (r.v.late < 1 && r.late >= 7)); }).sort(function (x, y) { return y.v.trip.load - x.v.trip.load; });
    // 3. trucks leaving tomorrow with room to spare
    var by = {};
    R.forEach(function (r) { var t = r.v.trip; if (t.mode === 'road' && !t.transfer && t.orderDay === T) (by[t.laneId] = by[t.laneId] || []).push(t); });
    Object.keys(by).forEach(function (k) {
      var x = by[k], tot = x.reduce(function (n, t) { return n + t.load; }, 0), cap = NET.econ.truckCases, last = x[x.length - 1], act = null, key = 'V:' + k;
      if (x.length > 1 && tot <= cap * (x.length - 1) * 1.15) act = { tripId: last.id, into: x.slice(0, -1).map(function (t) { return t.id; }), action: 'combine', day: T };
      else if (x.length === 1 && last.loadPct < 65) act = { tripId: last.id, action: 'skip', day: T };
      if (!act || closed(key)) return;
      var dry = P.some(function (p) { return last.contents[p.id] > 0 && st[last.to][p.id].daysCover < 3; });
      if (dry) { G.keep.push(NODE[last.to].name); return; }     // never hold cases back from a shelf that is nearly empty
      var row = { key: key, trips: x, act: act, wait: act.action === 'skip' ? last.load : Math.max(0, tot - cap * (x.length - 1)), o: CT.outlook({ tripActions: [act] }), to: NODE[last.to].name, next: last.milestones.departed.planned + NET.lanes.filter(function (l) { return l.id === k; })[0].departEveryDays };
      (row.o.ok ? G.save : G.notSaved).push(row);
    });
    G.save.sort(function (x, y) { return (CT.trip.loadBy(x.trips[0]).h - CT.trip.loadBy(y.trips[0]).h) || (y.o.net - x.o.net); });
    G.inform.sort(function (x, y) { return (x.r.v.trip.milestones.arrived.planned - y.r.v.trip.milestones.arrived.planned) || (y.r.loss - x.r.loss); });
    R.forEach(function (r) { if (r.v.late >= 1 && !used[r.v.id]) G.lateFine++; });
    return G;
  }
  function dayWord(d) { var x = CT.fmtDay(d); return /\d/.test(x) ? x : x.toLowerCase(); }
  // stock and delivery on one line: green while stock lasts, red while the shelf is empty, then the delivery
  function gapHtml(r, now) {
    var H = Math.max(7, r.arrive - T + 1), out = now ? 0 : Math.max(0, r.out - T), arr = r.arrive - T, pc = function (d) { return (100 * d / H).toFixed(1); };
    return '<div class="gap" role="img" aria-label="Stock lasts ' + out + ' days, delivery lands in ' + arr + ' days"><i class="g" style="width:' + pc(out) + '%"></i><i class="b" style="left:' + pc(out) + '%;width:' + pc(Math.max(0, arr - out)) + '%"></i><span class="m" style="left:' + pc(arr) + '%">' + CT.glyph(r.v.trip.mode) + '</span></div>' +
      '<div class="gapl"><span>' + (now ? 'Out of stock now' : 'Stock lasts until ' + dayWord(Math.max(T, r.out - 1))) + '</span><span>Delivery lands ' + dayWord(r.arrive) + '</span></div>';
  }
  function tripWord(v) { return CT.modeName(v.trip).toLowerCase() + ' ' + v.id; }
  function tripState(r) {
    var v = r.v, u = CT.trip.lastUpdate(v); if (v.late >= 1) return v.late + (v.late > 1 ? ' days' : ' day') + ' late, ' + CT.trip.cause(v) + ' · updated ' + u.text;
    var s = v.status === 'planned' ? 'not left yet, on plan' : (v.status === 'loading' ? 'still loading, on plan' : 'on plan'); return s + (r.late >= 5 ? ', but late in ' + r.late + ' of ' + CT.FUTURES + ' futures' : '');
  }
  function draft(row) {
    var r = row.r, t = r.v.trip;
    return 'To: ' + CT.trip.orders(t).map(function (o) { return o.name; }).join(', ') + '\n\nHello, an update on your delivery with ' + tripWord(r.v) + '. It was planned for ' + dayWord(t.milestones.arrived.planned) + ' and is now expected ' + dayWord(r.v.eta) + (CT.trip.cause(r.v) ? ', because of ' + ({ 'held by us': 'a change in our plan', 'breakdown': 'a breakdown', 'road closure': 'a road closure', 'missed berth slot': 'a missed berth slot at the port', 'waiting to unload': 'a wait to unload', 'import permit missing': 'a missing import document', 'customs backlog': 'a backlog at customs' }[CT.trip.cause(r.v)] || CT.trip.cause(r.v)) : '') + '. ' +
      (row.now ? PN[r.prod] + ' are out of stock at your location until it lands. ' : 'You may run short of ' + PN[r.prod].toLowerCase() + ' before it lands. ') + 'Please plan for this date. We will confirm on the day, and tell you at once if it changes.';
  }
  function byHtml(d) { return '<div class="by' + (d.now ? ' now' : '') + '">' + d.text + '</div>'; }
  function actRow(row) {
    var o = row.best, r = row.r, t = r ? r.v.trip : row.trip;
    return '<div class="trow"><div class="tmain"><div class="tt">' + esc(r ? NODE[t.to].name + (row.now ? ' is out of ' : ' will run out of ') + PN[r.prod].toLowerCase() + ' before its delivery lands' : row.it.title) + '</div><div class="ts">' + esc(CT.modeName(t) + ' ' + t.id) + ' · ' + money(t.load * price) + '</div></div><div class="tgap">' + (r ? gapHtml(r, row.now) : '') + '</div>' +
      '<div class="tdo"><div><b>' + esc(o.label) + '</b> ' + esc(o.detail) + '</div><div class="ts"><b class="pos">+' + money(o.net) + '</b> on average · ' + oddsHtml(o) + '</div></div>' +
      '<div class="tbtn"><button class="primary small" data-ok="' + row.key + '"' + CT.guard('act.trips') + '>Approve</button><button class="ghost small" data-trip="' + t.id + '">Details</button></div></div>';
  }
  function chaseHtml(G) {
    var L = G.chase, value = L.reduce(function (n, r) { return n + r.v.trip.load * price; }, 0), stuck = L.filter(function (r) { return r.stuck; }).length, unc = L.filter(function (r) { return r.open && !r.stuck; }).length, slip = L.length - stuck - unc, old = L.filter(function (r) { return CT.trip.lastUpdate(r.v).old; }).length, big = L[0], open = tripUi.open === 'chase';
    return '<div class="trow two"><div class="tmain"><div class="tt">' + (slip ? slip + ' trip' + (slip > 1 ? 's' : '') + ' on plan may slip' : '') + (slip && (stuck || unc) ? ', ' : '') + [stuck ? stuck + (stuck > 1 ? ' are' : ' is') + ' at customs longer than planned' : '', unc ? unc + (unc > 1 ? ' bookings are' : ' booking is') + ' not accepted yet' : ''].filter(Boolean).join(', ') + '</div>' +
      '<div class="ts">' + money(value) + ' of goods. The largest is ' + esc(CT.modeName(big.v.trip).toLowerCase() + ' ' + big.v.id) + ' to ' + esc(NODE[big.v.trip.to].name) + ', ' + money(big.v.trip.load * price) + ', late in ' + big.late + ' of ' + CT.FUTURES + ' futures.</div></div>' +
      '<div class="tdo"><div><b>Ask the carriers now</b></div><div class="ts">One message each is drafted' + (old ? ' · ' + old + ' have had no update for over 12 hours' : '') + '</div></div>' +
      '<div class="tbtn">' + byHtml(CT.trip.askBy()) + '<button class="primary small" data-askall="1"' + CT.guard('act.trips') + '>Ask all ' + L.length + '</button><button class="ghost small" data-why="chase">' + (open ? 'Hide' : 'See trips') + '</button></div>' +
      (open ? '<div class="tmore"><table class="grid small"><thead><tr><th>Trip</th><th>Route</th><th>Carrier</th><th class="r">Value</th><th>ETA</th><th>Last update</th><th>Why</th><th></th></tr></thead><tbody>' + L.map(function (r) { var t = r.v.trip; return '<tr><td><b>' + t.id + '</b></td><td>' + esc(NODE[t.from].name + ' to ' + NODE[t.to].name) + '</td><td>' + esc(CT.carrierOf(t)) + '</td><td class="r">' + money(t.load * price) + '</td><td>' + CT.fmtDay(r.v.eta) + '</td><td class="' + (CT.trip.lastUpdate(r.v).old ? 'neg' : '') + '">' + CT.trip.lastUpdate(r.v).text + '</td><td>' + (r.open && !r.stuck ? 'booking not accepted yet' : r.stuck ? r.stuck + (r.stuck > 1 ? ' days' : ' day') + ' at customs, ' + CT.trip.docs(r.v).filter(function (d) { return !d.ok; }).map(function (d) { return d.name.toLowerCase() + ' missing'; }).join('') : 'late in ' + r.late + ' of ' + CT.FUTURES + ' futures') + '</td><td class="r"><button class="ghost small" data-trip="' + t.id + '">Details</button></td></tr>'; }).join('') + '</tbody></table></div>' : '') + '</div>';
  }
  function truckHtml(row) {
    var cap = NET.econ.truckCases, bars = function (list) { return list.map(function (q) { return '<span class="trk"><i style="width:' + Math.min(100, 100 * q / cap).toFixed(0) + '%"></i></span>'; }).join(''); }, n = row.trips.length;
    var after = row.act.action === 'skip' ? [] : row.trips.slice(0, -1).map(function () { return Math.min(cap, row.trips.reduce(function (s, t) { return s + t.load; }, 0) / (n - 1)); });
    return '<div class="trks"><div>' + bars(row.trips.map(function (t) { return t.load; })) + '</div><b>&rarr;</b><div>' + (after.length ? bars(after) : '<span class="ts">no truck</span>') + '</div></div>';
  }
  function saveText(row) { var n = row.trips.length; return row.act.action === 'skip' ? 'Skip tomorrow\'s truck to ' + row.to : 'Send ' + (n - 1) + ' truck' + (n > 2 ? 's' : '') + ' to ' + row.to + ' tomorrow, not ' + n; }
  // this screen keeps today's trucks and routes; Simulation may also share trucks and use bigger ones, so it finds more
  function widerText() {
    if (!CT.lab) return ''; var v = CT.lab.trResult(CT.lab.mk('transport', {})).saves;
    return v > 500 ? '<p class="mut foot2">This uses the trucks and routes we have today. With shared trucks and up to 2 bigger ones, Simulation finds about ' + money(v) + ' on the same orders.</p>' : '';
  }
  function saveRow(row) {
    return '<div class="trow"><div class="tmain"><div class="tt">' + esc(saveText(row)) + '</div><div class="ts">' + (row.trips.length > 1 ? 'Each is ' : 'It is ') + Math.round(row.trips[0].loadPct) + '% full · ' + (row.wait > 5 ? num(row.wait) + ' cases go with the next one, ' + dayWord(row.next) : 'everything fits') + '</div></div><div class="tgap">' + truckHtml(row) + '</div>' +
      '<div class="tdo"><div><b class="pos">+' + money(row.o.net) + '</b> on average</div><div class="ts">' + oddsHtml(row.o) + ' futures pay back</div></div>' +
      '<div class="tbtn">' + byHtml(CT.trip.loadBy(row.trips[0])) + '<button class="primary small" data-save="' + row.key + '"' + CT.guard('act.trips') + '>Approve</button><button class="ghost small" data-trip="' + row.trips[0].id + '">Details</button></div></div>';
  }
  function whoHtml(t) { var o = CT.trip.orders(t), k = o.filter(function (x) { return x.key; })[0]; return money(t.load * price) + ' · ' + o.length + (o.length > 1 ? ' orders' : ' order') + (k ? ', including key account <b>' + esc(k.name) + '</b>' : ''); }
  function infoRow(row) {
    var r = row.r, open = tripUi.open === row.key;
    return '<div class="trow' + (open ? ' open' : '') + '"><div class="tmain"><div class="tt">' + esc(NODE[r.v.trip.to].name + (row.now ? ' is out of ' : ' may run short of ') + PN[r.prod].toLowerCase()) + '</div><div class="ts">' + esc(CT.modeName(r.v.trip) + ' ' + r.v.id) + ': ' + esc(tripState(r)) + ' · short in ' + r.short + ' of ' + CT.FUTURES + ' futures</div><div class="ts">' + whoHtml(r.v.trip) + '</div></div>' +
      '<div class="tgap">' + gapHtml(r, row.now) + '</div><div class="tdo"><div>New date <b>' + esc(dayWord(r.v.eta)) + '</b></div><div class="ts">was ' + esc(dayWord(r.v.trip.milestones.arrived.planned)) + ' · message drafted</div></div>' +
      '<div class="tbtn">' + byHtml(CT.trip.tellBy(r.v)) + '<button class="ghost small" data-why="' + row.key + '">' + (open ? 'Hide' : 'Review message') + '</button><button class="ghost small" data-trip="' + r.v.id + '">Details</button></div>' +
      (open ? '<div class="tmore"><textarea id="msgtext" rows="6" aria-label="Message to the customer">' + esc(draft(row)) + '</textarea><div class="iact"><button class="primary small" data-send="' + row.key + '"' + CT.guard('act.trips') + '>Send</button><span class="mut">In this prototype, Send records the message in the log.</span></div></div>' : '') + '</div>';
  }
  // which carrier is late more often than others doing the same kind of trip
  function carrierPattern() {
    var g = {}, best = null;
    S.hist.trips.forEach(function (t) { var a = t.milestones.arrived.actual, p = t.milestones.arrived.planned; if (p < 1 || p > T || t.transfer) return; var m = CT.modeName(t), c = CT.carrierOf(t); g[m] = g[m] || {}; g[m][c] = g[m][c] || [0, 0]; g[m][c][0]++; if (a === null || a > T || a > p) g[m][c][1]++; });
    Object.keys(g).forEach(function (m) { Object.keys(g[m]).forEach(function (c) { var x = g[m][c], n = 0, l = 0; Object.keys(g[m]).forEach(function (d) { if (d !== c) { n += g[m][d][0]; l += g[m][d][1]; } });
      if (x[0] < 20 || n < 20) return; var gap = x[1] / x[0] - l / n; if (!best || gap > best.gap) best = { gap: gap, c: c, m: m, rate: x[1] / x[0], other: l / n, n: x[0] }; }); });
    if (!best || best.gap < 0.08) return '';
    var next = CT.tripRisk().filter(function (r) { return CT.carrierOf(r.v.trip) === best.c; }).length;
    return '<section class="card pattern"><span class="aitag">Pattern</span><p><b>' + esc(best.c) + '</b> is late on ' + Math.round(100 * best.rate) + '% of its deliveries (' + best.n + ' so far), against ' + Math.round(100 * best.other) + '% for other ' + best.m.toLowerCase() + ' carriers. It has ' + next + ' more still to arrive. Worth raising with the carrier before the next ones leave.</p></section>';
  }
  // delivered trips and their proof of delivery
  function doneTable(list) {
    var L = (list || CT.trip.delivered()).filter(function (x) { return tripFilter.mode === 'all' || list || x.v.trip.mode === tripFilter.mode; });
    return '<div class="scroll tall"><table class="grid"><thead><tr><th>Trip</th><th>Route</th><th>Carrier</th><th>Delivered</th><th>Against plan</th><th class="r">Value</th><th class="r">Cases received</th><th>Proof of delivery</th><th>Signed by</th></tr></thead><tbody>' + L.map(function (x) {
      var t = x.v.trip, p = x.pod, has = ['in', 'issue', 'claimed'].indexOf(p.state) >= 0;
      return '<tr class="click" data-trip="' + t.id + '"><td><span class="mode" style="color:' + x.v.color + '">' + CT.glyph(t.mode) + '</span> <b>' + t.id + '</b></td><td>' + esc(NODE[t.from].name) + ' to ' + esc(NODE[t.to].name) + '</td><td>' + esc(CT.carrierOf(t)) + '</td><td>' + CT.fmtDay(p.day) + ', ' + p.at + '</td><td class="' + (x.v.late >= 1 ? 'neg' : 'pos') + '">' + (x.v.late >= 1 ? '+' + x.v.late + (x.v.late > 1 ? ' days' : ' day') : 'on time') + '</td><td class="r">' + money(t.load * price) + '</td>' +
        '<td class="r">' + (has ? num(p.got) + ' of ' + num(t.load) : '<span class="mut">not known yet</span>') + '</td><td>' + CT.trip.podPill(p) + (p.bad ? '<div class="ts">' + num(p.bad) + ' ' + p.kind + '</div>' : '') + '</td><td>' + (has ? esc(p.by) : '') + '</td></tr>';
    }).join('') + '</tbody></table></div>';
  }
  function closeHtml(C) {
    var open = tripUi.open === 'close', m = C.missing.length, i = C.issue.length, val = C.missing.reduce(function (n, x) { return n + (NODE[x.v.trip.to].type === 'market' ? x.v.trip.load * price : 0); }, 0), bad = C.issue.reduce(function (n, x) { return n + x.pod.bad * price; }, 0);
    return '<div class="trow two"><div class="tmain"><div class="tt">' + [m ? m + (m > 1 ? ' proofs of delivery are' : ' proof of delivery is') + ' missing' : '', i ? i + (i > 1 ? ' deliveries' : ' delivery') + ' arrived with damaged or missing cases' : ''].filter(Boolean).join(', ') + (m || i ? '' : 'Every delivery is closed or on its way to being closed') + '</div>' +
      '<div class="ts">' + C.today + ' trips delivered today, ' + C.all.length + ' in the last 7 days' + (C.due ? '. ' + C.due + ' proof' + (C.due > 1 ? 's are' : ' is') + ' due shortly' : '') + '</div></div>' +
      '<div class="tdo"><div class="ts">' + (m ? '<b>' + money(val) + '</b> cannot be invoiced without proof. ' : '') + (i ? '<b>' + money(bad) + '</b> to claim from carriers.' : '') + '</div></div>' +
      '<div class="tbtn">' + (m ? '<button class="primary small" data-pods="1"' + CT.guard('act.trips') + '>Ask for ' + m + ' proof' + (m > 1 ? 's' : '') + '</button>' : '') + (i ? '<button class="' + (m ? 'ghost' : 'primary') + ' small" data-claims="1"' + CT.guard('act.trips') + '>Open ' + i + ' claim' + (i > 1 ? 's' : '') + '</button>' : '') + '<button class="ghost small" data-why="close">' + (open ? 'Hide' : 'See trips') + '</button></div>' +
      (open ? '<div class="tmore">' + doneTable(C.missing.concat(C.issue).length ? C.missing.concat(C.issue) : C.all.slice(0, 12)) + '</div>' : '') + '</div>';
  }
  function allTripsHtml() {
    var risk = {}; CT.tripRisk().forEach(function (r) { risk[r.v.id] = r; });
    var rows = CT.tripsAt(S.hist, T, CT.clock()).filter(function (v) {
      if (tripFilter.mode !== 'all' && v.trip.mode !== tripFilter.mode) return false;
      if (tripFilter.status === 'open') return v.status !== 'arrived';
      if (tripFilter.status === 'late') return v.status !== 'arrived' && v.late >= 1;
      if (tripFilter.status === 'done') return v.status === 'arrived';
      return true;
    }).sort(function (a, b) { return ((risk[b.id] ? risk[b.id].loss : 0) - (risk[a.id] ? risk[a.id].loss : 0)) || (b.late - a.late) || (a.eta - b.eta); });
    return '<div class="filters">' + seg('mode', tripFilter.mode, [['all', 'All'], ['road', 'Trucks'], ['sea', 'Vessels'], ['air', 'Air']]) + seg('status', tripFilter.status, [['open', 'Open'], ['late', 'Late'], ['done', 'Delivered, last 7 days']]) + '</div>' +
      (tripFilter.status === 'done' ? doneTable() : 
      '<div class="scroll tall"><table class="grid"><thead><tr><th>Trip</th><th>Route</th><th>Status</th><th>ETD</th><th>ETA</th><th>Against plan</th><th class="r">Value</th><th class="r">Weight</th><th class="r">Volume</th><th class="r">Space used</th><th class="r">Late risk</th></tr></thead><tbody>' +
      rows.map(function (v) {
        var t = v.trip, r = risk[v.id], d = CT.trip.fact(t.milestones.departed);
        return '<tr class="click" data-trip="' + v.id + '"><td><span class="mode" style="color:' + v.color + '">' + CT.glyph(t.mode) + '</span> <b>' + t.id + '</b></td><td>' + esc(NODE[t.from].name) + ' to ' + esc(NODE[t.to].name) + '</td><td><span class="pill" style="background:' + v.color + '1a;color:' + v.color + '">' + CT.STATUS[v.status] + '</span></td>' +
          '<td>' + CT.fmtDay(d !== null ? d : v.etd) + '</td><td>' + CT.fmtDay(v.eta) + '</td><td class="' + (v.late >= 1 ? 'neg' : 'pos') + '">' + (v.late >= 1 ? '+' + v.late + (v.late > 1 ? ' days' : ' day') : 'on plan') + '</td><td class="r">' + money(t.load * price) + '</td><td class="r">' + CT.trip.tonnes(t.load) + '</td><td class="r">' + CT.trip.volume(t.load) + '</td><td class="r">' + Math.round(t.loadPct) + '%</td><td class="r">' + (r ? r.late + ' of ' + CT.FUTURES : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>');
  }
  function renderTrips(main) {
    var G = planTrips(), na = G.act.length, nc = G.chase.length, nv = G.save.length, ni = G.inform.length, ns = G.stock.length, b = function (n, one, many) { return '<b>' + n + ' ' + (n === 1 ? one : many) + '</b>'; };
    var sum = function (l, f) { return l.reduce(function (n, x) { return n + f(x); }, 0); }, value = sum(G.all, function (r) { return r.v.trip.load * price; }), fr = sum(G.all, function (r) { return CT.trip.freight(r.v.trip) || 0; }), saved = sum(G.save, function (x) { return x.o.net; });
    var D = CT.trip.delivered(), pick = function (k) { return D.filter(function (x) { return x.pod.state === k; }); }, Cl = { all: D, today: D.filter(function (x) { return x.pod.day === T; }).length, missing: pick('missing'), issue: pick('issue'), due: pick('due').length }, nd = Cl.missing.length + Cl.issue.length;
    var out = G.all.filter(function (r) { return r.v.trip.mode === 'road' && r.v.trip.orderDay === T; }), full = out.length ? sum(out, function (r) { return r.v.trip.loadPct; }) / out.length : 0;
    var say = (na ? b(na, 'trip is', 'trips are') + ' worth speeding up. ' : '') + (nc ? b(nc, 'trip needs', 'trips need') + ' a word with the carrier today. ' : (Object.keys(S.asked).length ? 'The carriers have been asked about every trip that may slip. ' : 'No trip needs chasing. ')) + (nv ? 'Tomorrow\'s trucks can be loaded better, saving about <b>' + money(saved) + '</b>' + (CT.trip.loadBy(G.save[0].trips[0]).now ? ', but loading has started: decide at once. ' : '; the first cut-off is <b>' + CT.trip.loadBy(G.save[0].trips[0]).text.replace(/^Decide by /, '').replace(' today', '') + '</b>. ') : '') + (ni ? b(ni, 'destination', 'destinations') + ' should hear about a delay today. ' : '') + (G.told ? b(G.told, 'destination has', 'destinations have') + ' been told. ' : '') + (nd ? b(nd, 'delivery needs', 'deliveries need') + ' closing. ' : '') +
      (G.lateFine ? G.lateFine + ' other late trip' + (G.lateFine > 1 ? 's' : '') + ' can wait: the stock lasts.' : 'Everything else is fine.');
    var sec = function (cls, n, title, sub, body, extra) { return '<section class="card tsec ' + cls + '"><div class="chead"><h2>' + title + ' <span class="cnt">' + n + '</span></h2><span class="mut">' + sub + '</span>' + (extra || '') + '</div>' + body + '</section>'; };
    var fact = function (v, l) { return '<div><b>' + v + '</b><span>' + l + '</span></div>'; };
    main.innerHTML = '<section class="card" id="brief"><div class="brief"><span class="aitag">AI look-ahead</span><p>I followed all ' + G.all.length + ' open trips through ' + CT.FUTURES + ' possible futures. ' + say + '</p><div class="airow"><div class="aiwork">' + fact(money(value), 'of goods moving') + fact(money(fr), 'freight on these trips') + fact(Math.round(full) + '%', 'average fill of tomorrow\'s trucks') + '</div></div></div></section>' +
      (na || nc ? sec('prevent', na + nc, 'Prevent', 'act before it becomes a delay', G.act.map(actRow).join('') + (nc ? chaseHtml(G) : '')) : '') +
      (nv || G.notSaved.length || G.keep.length ? sec('save', nv, 'Load better', 'trucks leaving tomorrow with room to spare', G.save.map(saveRow).join('') + widerText() + (G.notSaved.length ? '<p class="mut foot2">Also tested and rejected: ' + G.notSaved.map(function (x) { return esc(saveText(x).charAt(0).toLowerCase() + saveText(x).slice(1)) + ' (pays back in ' + odds(x.o) + ')'; }).join('; ') + '.</p>' : '') + (G.keep.length ? '<p class="mut foot2">Left alone: ' + G.keep.map(esc).join(', ') + '. The trucks have room, but the shelves there are nearly empty.</p>' : '')) : '') +
      (ni ? sec('inform', ni, 'Inform', 'speeding up does not pay back, so tell them early', G.inform.map(infoRow).join(''), ni > 1 ? '<button class="ghost small" data-sendall="1"' + CT.guard('act.trips') + '>Send all ' + ni + '</button>' : '') : '') +
      sec('close', nd, 'Close', 'delivered, but not finished until the proof is in', closeHtml(Cl)) +
      (ns ? '<section class="card slim2 link2"><span><b>' + ns + ' shortage' + (ns > 1 ? 's' : '') + '</b> (' + G.stock.map(function (x) { return esc(NODE[x.it.node].name); }).join(', ') + ') ' + (ns > 1 ? 'need' : 'needs') + ' a small air shipment, not a faster trip. The decision is on the Control tower.</span><button class="ghost small" data-inv="1">Open Control tower</button></section>' : '') +
      carrierPattern() +
      '<section class="card slim2"><button class="link" data-all="1">' + (tripUi.all ? 'Hide' : 'See') + ' all trips</button>' + (tripUi.all ? allTripsHtml() : '') + '</section>';
    var again = function () { renderTrips(main); }, find = function (l, k) { return l.filter(function (x) { return x.key === k; })[0]; };
    var send = function (x, text) { tripUi.sent[x.r.v.id] = true; CT.log('Told ' + NODE[x.r.v.trip.to].name + ' about ' + tripWord(x.r.v) + ': "' + text.replace(/\s*\n+\s*/g, ' ') + '"'); };
    main.onclick = function (e) {
      var t = e.target, sg = t.closest('[data-seg]'), a, x, tr = t.closest('[data-trip]');
      if (t.disabled) return;
      if (sg && t.getAttribute('data-v')) { tripFilter[sg.getAttribute('data-seg')] = t.getAttribute('data-v'); again(); return; }
      if (t.getAttribute('data-all')) { tripUi.all = !tripUi.all; again(); return; }
      if (t.getAttribute('data-inv')) { CT.setTab('tower'); return; }
      if ((a = t.getAttribute('data-why'))) { tripUi.open = tripUi.open === a ? null : a; again(); return; }
      if ((a = t.getAttribute('data-ok'))) { decide('approve', find(G.act, a).it); again(); return; }
      if ((a = t.getAttribute('data-save'))) { x = find(G.save, a); S.live.tripActions.push(x.act); work(a).status = 'Resolved'; CT.log('Approved: ' + saveText(x).charAt(0).toLowerCase() + saveText(x).slice(1) + '. Average effect on profit ' + signed(x.o.net) + ', pays back in ' + odds(x.o) + ' futures'); CT.rerun(); again(); return; }
      if (t.getAttribute('data-pods')) { Cl.missing.forEach(function (y) { CT.trip.askPod(y.v); }); again(); return; }
      if (t.getAttribute('data-claims')) { Cl.issue.forEach(function (y) { CT.trip.claim(y.v); }); again(); return; }
      if (t.getAttribute('data-askall')) { G.chase.forEach(function (r) { CT.trip.ask(r.v); }); tripUi.open = null; again(); return; }
      if ((a = t.getAttribute('data-send'))) { send(find(G.inform, a), $('#msgtext').value.trim()); tripUi.open = null; again(); return; }
      if (t.getAttribute('data-sendall')) { G.inform.forEach(function (y) { send(y, draft(y)); }); tripUi.open = null; again(); return; }
      if (tr) CT.openTrip(tr.getAttribute('data-trip'));
    };
    main.onchange = null;
  }

  // ---------------------------------------------------------------- inventory (S&OE): are the next weeks still on plan, and what do we adjust?
  var invUi = { all: false, where: 'all', view: 'low' };
  function pc(x) { return (x > 0 ? '+' : '') + Math.round(x) + '%'; }
  function placeOf(r) { return NODE[r.node].name + ', ' + PN[r.product].toLowerCase(); }
  function adjustText(r) { var x = r.best || r.no; return x.kind === 'early' ? 'Order now, not in ' + r.plan.nextOrder + ' days' : 'Order ' + x.days + ' more days\' worth for 3 weeks'; }
  function adjustRow(r) {
    var o = r.best.o, dry = r.cover < 1, early = r.best.kind === 'early';
    return '<div class="trow"><div class="tmain"><span class="pill sev-medium">' + (dry && early ? 'Demand above plan, shelf empty' : 'Demand above plan') + '</span><div class="tt">' + esc(placeOf(r)) + '</div><div class="ts">' + pc(r.wk.pct) + ' against plan last week, above plan on ' + r.wk.up + ' of 7 days</div><div class="ts">' + (dry && r.cover < 0.1 ? 'out of stock' : r.cover + ' days of stock left') + '</div></div>' +
      '<div class="tgap"><div class="ts0">Demand a day, last 2 weeks. Dashed line: plan</div>' + CT.stock.spark(r.node, r.product) + '</div>' +
      '<div class="tdo"><div><b>' + adjustText(r) + '</b></div><div class="ts">Runs short in ' + o.was + ' of ' + o.n + ' futures, ' + o.still + ' if we do</div><div class="ts"><b class="pos">+' + money(o.net) + '</b> on average' + (early ? ', after ' + money(o.cost) + ' of extra freight' : '') + ' · ' + oddsHtml(o) + '</div></div>' +
      '<div class="tbtn">' + byHtml({ text: early ? 'Decide today' : 'Before tomorrow\'s order' }) + '<button class="primary small" data-adjust="' + r.key + '"' + CT.guard('act.stock') + '>Approve</button>' + (CT.can('view.simulation') && CT.can('edit.scenarios') ? '<button class="ghost small" data-totest="' + r.key + '">Test in simulation</button>' : '') + '<button class="ghost small" data-stock="' + r.node + '|' + r.product + '">Details</button></div></div>';
  }
  function sopRow(r) {
    var x = r.best, o = x.o, LV = CT.stock.levels, sent = LV.sent[r.key], high = r.kind === 'high';
    return '<div class="trow"><div class="tmain"><div class="tt">' + esc(placeOf(r)) + '</div><div class="ts">' + (high ? r.cover + ' days of stock, and it does not run short' : (r.mo.pct >= 50 ? 'Demand has been ' + pc(r.mo.pct) + ' against plan for 4 weeks' : 'Runs short even when demand is not high: ' + pc(r.wk.pct) + ' last week, ' + pc(r.mo.pct) + ' over 4 weeks')) + '</div></div>' +
      '<div class="tgap"><div class="ts0">Runs short in the next 7 weeks</div>' + chanceHtml(o) + '</div>' +
      '<div class="tdo"><div><b>' + (high ? 'Plan ' + Math.abs(x.days) + ' days less stock' : 'Plan ' + x.days + ' more days of stock') + '</b></div><div class="ts">' + (high ? 'frees ' + money(o.cash) + ' of cash' : '<b class="pos">+' + money(o.net) + '</b> over 7 weeks, ties up ' + money(-o.cash)) + ' · ' + oddsHtml(o) + '</div></div>' +
      '<div class="tbtn"><button class="ghost small" data-sop="' + r.key + '"' + (sent ? ' disabled' : CT.guard('act.stock')) + '>' + (sent ? 'On the S&amp;OP agenda' : 'Send to S&amp;OP') + '</button><button class="ghost small" data-stock="' + r.node + '|' + r.product + '">Details</button></div></div>';
  }
  function chanceHtml(o) { var bar = function (n, c) { return '<div class="chb"><i style="width:' + (100 * n / o.n) + '%;background:' + c + '"></i></div>'; }; return '<div class="chance"><span>Now</span>' + bar(o.was, '#f0b4b4') + '<b>' + o.was + ' of ' + o.n + '</b><span>After</span>' + bar(o.still, '#a9c5f7') + '<b>' + o.still + ' of ' + o.n + '</b></div>'; }
  function allStockHtml(runs) {
    var st = S.hist.days[T - 1].stock, rows = [];
    Object.keys(st).forEach(function (id) { var n = NODE[id]; if (invUi.where === 'hub' ? n.type !== 'hub' : (invUi.where === 'city' ? !n.road : (invUi.where === 'island' ? n.type !== 'market' || n.road : false))) return; P.forEach(function (p) { rows.push({ id: id, p: p, x: st[id][p.id], hub: n.type === 'hub' }); }); });
    rows = rows.filter(function (r) { return invUi.view === 'low' ? r.x.daysCover < 7 : (invUi.view === 'high' ? r.x.daysCover > 30 : true); }).sort(function (a, b) { return invUi.view === 'high' ? b.x.daysCover - a.x.daysCover : a.x.daysCover - b.x.daysCover; });
    return '<div class="filters">' + seg('where', invUi.where, [['all', 'All'], ['island', 'Islands'], ['city', 'Cities'], ['hub', 'Hubs']]) + seg('view', invUi.view, [['low', 'Under 7 days'], ['high', 'Over 30 days'], ['every', 'Every position']]) + '<span class="mut">' + rows.length + ' positions</span></div><div class="scroll tall"><table class="grid"><thead><tr><th>Location</th><th>Product group</th><th class="r">On hand</th><th class="r">Value</th><th class="r">Cover</th><th class="r">On the way</th><th class="r">Runs short, 7 weeks</th></tr></thead><tbody>' +
      rows.map(function (r) { return '<tr class="click" data-stock="' + r.id + '|' + r.p.id + '"><td><b>' + esc(NODE[r.id].name) + '</b></td><td>' + r.p.name + '</td><td class="r">' + num(r.x.onHand) + '</td><td class="r">' + money(r.x.onHand * NET.econ.cogs) + '</td><td class="r ' + (r.x.daysCover < 3 ? 'neg' : '') + '">' + r.x.daysCover + ' d</td><td class="r">' + num(r.x.inTransit) + '</td><td class="r">' + (r.hub ? '' : CT.stock.shortIn(runs, r.id, r.p.id, T) + ' of ' + CT.FUTURES) + '</td></tr>'; }).join('') + '</tbody></table></div>';
  }
  function renderInventory(main) {
    var LV = CT.stock.levels, W = CT.stock.week(), G = planTrips(), runs = CT.outlook({ baseOnly: true }), adj = LV.adjust.filter(function (r) { return !LV.done[r.key]; }), low = LV.sop.filter(function (r) { return r.kind === 'low'; }), high = LV.sop.filter(function (r) { return r.kind === 'high'; }), wait = LV.sop.filter(function (r) { return !LV.sent[r.key]; }).length;
    var b = function (n, one, many) { return '<b>' + n + ' ' + (n === 1 ? one : many) + '</b>'; }, joint = adj.length ? CT.outlook({ stockActions: adj.map(function (r) { return r.best.act; }) }) : null, today = G.act.concat(G.stock), word = function (x) { return Math.abs(x) < 5 ? 'on plan' : (x > 0 ? 'above plan' : 'below plan'); };
    var calm = Math.abs(W.demand) < 5 && Math.abs(W.supply) < 5;
    var say = (calm ? 'The network as a whole is on plan, so a monthly review would see nothing wrong. ' : 'Last week, demand ran ' + pc(W.demand) + ' and supply ' + pc(W.supply) + ' against plan. ') +
      (!LV.ready ? 'I am still testing what to adjust. ' : (adj.length ? 'Underneath, ' + b(adj.length, 'place has', 'places have') + ' drifted and can be put back on plan this week, worth about <b>' + money(joint.net) + '</b>. ' : 'Nothing needs adjusting this week. ') + (wait ? b(wait, 'point', 'points') + ' should go to S&amp;OP, because the plan itself looks wrong. ' : ''));
    var sec = function (cls, n, title, sub, inner) { return '<section class="card tsec ' + cls + '"><div class="chead"><h2>' + title + ' <span class="cnt">' + n + '</span></h2><span class="mut">' + sub + '</span></div>' + inner + '</section>'; };
    var tile = function (lab, val, sub, st) { return '<div class="tile ' + st + '"><div class="lab">' + lab + '</div><div class="val">' + val + '</div><div class="sub">' + sub + '</div></div>'; }, st = function (x) { return Math.abs(x) < 5 ? 'ok' : (Math.abs(x) < 10 ? 'warn' : 'bad'); }, N = MARKETS.length * P.length;
    var pending = '<p class="mut">Testing adjustments across ' + CT.FUTURES + ' possible futures. This takes a few seconds.</p>';
    main.innerHTML = '<section class="card" id="brief"><div class="brief"><span class="aitag">AI plan check</span><p>' + say + '</p><p class="mut">Sales and operations execution: keeping the next 6 weeks on plan. Adjusted weekly, checked daily.</p></div></section>' +
      '<div class="khead"><h2>Last 7 days against plan</h2></div><div class="tiles three">' + tile('Demand', pc(W.demand), num(W.sold) + ' cases asked for, ' + num(W.plan) + ' planned: ' + word(W.demand), st(W.demand)) + tile('Supply', pc(W.supply), num(W.got) + ' cases arrived, ' + num(W.due) + ' due: ' + word(W.supply), st(W.supply)) +
        tile('Stock', W.stock.on + ' of ' + N + ' on plan', W.stock.below + ' positions below their planned level, ' + W.stock.above + ' above', W.stock.below > 10 ? 'bad' : (W.stock.below ? 'warn' : 'ok')) + '</div>' +
      sec('prevent', LV.ready ? adj.length : '…', 'Adjust this week', 'demand has moved, and the orders have not caught up', !LV.ready ? pending : (adj.length ? adj.map(adjustRow).join('') : '<p class="mut">Nothing to adjust.</p>') + (LV.tried.length ? '<p class="mut foot2">Also off plan, but no adjustment pays back often enough: ' + LV.tried.map(function (r) { return esc(placeOf(r)) + ' (' + adjustText(r).charAt(0).toLowerCase() + adjustText(r).slice(1) + ': ' + odds(r.no.o) + ')'; }).join('; ') + '.</p>' : '')) +
      (LV.review.length ? sec('', LV.review.length, 'In review', 'approved, and checked every week', LV.review.map(function (x) { return '<div class="trow two"><div class="tmain"><div class="tt">' + esc(x.what) + '</div><div class="ts">First check ' + dayWord(T + 7) + (x.until ? ', ends ' + dayWord(x.until) : '') + '</div></div><div class="tdo"><div class="ts">Back within 10% of plan: return to normal. Still above it: raise with S&amp;OP.</div></div><div></div></div>'; }).join('')) : '') +
      (today.length ? '<section class="card slim2 link2"><span><b>Cannot wait for a weekly fix:</b> ' + today.map(function (x) { return esc(NODE[x.it.node || x.it.trip.to].name); }).join(' and ') + '. The decisions are on the Control tower.</span><button class="ghost small" data-go="tower">Open Control tower</button></section>' : '') +
      sec('save', LV.ready ? LV.sop.length : '…', 'Raise with S&amp;OP', 'the plan itself looks wrong, so a weekly fix would only repeat', !LV.ready ? pending : (LV.sop.length ? low.concat(high).map(sopRow).join('') : '<p class="mut">Nothing to raise.</p>')) +
      '<section class="card slim2"><button class="link" data-all="1">' + (invUi.all ? 'Hide' : 'See') + ' all stock</button>' + (invUi.all ? allStockHtml(runs) : '') + '</section>';
    var again = function () { renderInventory(main); };
    main.onclick = function (e) {
      var t = e.target, sg = t.closest('[data-seg]'), a, x, row = t.closest('[data-stock]');
      if (t.disabled) return;
      if (sg && t.getAttribute('data-v')) { invUi[sg.getAttribute('data-seg')] = t.getAttribute('data-v'); again(); return; }
      if (t.getAttribute('data-all')) { invUi.all = !invUi.all; again(); return; }
      if ((a = t.getAttribute('data-go'))) { CT.setTab(a); return; }
      if ((a = t.getAttribute('data-totest'))) {
        x = LV.adjust.filter(function (r) { return r.key === a; })[0]; var pre = { product: x.product, len: CT.stock.HOLD }; pre['d:' + x.node] = 20;
        CT.lab.prefill('demand', pre, 'From Inventory (S&OE): ' + placeOf(x) + ', ' + pc(x.wk.pct) + ' against plan last week. That rise is already in the model. This tests what happens if demand climbs a further 20% for ' + CT.stock.HOLD / 7 + ' weeks. Change the value if you expect something else, then run it.');
        CT.openSim('demand'); window.scrollTo(0, 0); return;
      }
      if ((a = t.getAttribute('data-adjust'))) {
        x = adj.filter(function (r) { return r.key === a; })[0]; LV.done[a] = true; S.live.stockActions.push(x.best.act);
        LV.review.push({ what: placeOf(x) + ': ' + adjustText(x).charAt(0).toLowerCase() + adjustText(x).slice(1), until: x.best.act.until });
        CT.log('Approved for this week: ' + placeOf(x) + ', ' + adjustText(x).charAt(0).toLowerCase() + adjustText(x).slice(1) + '. Average effect on profit +' + money(x.best.o.net) + ', pays back in ' + odds(x.best.o) + ' futures. First check ' + dayWord(T + 7));
        CT.rerun(); again(); return;
      }
      if ((a = t.getAttribute('data-sop'))) { x = LV.sop.filter(function (r) { return r.key === a; })[0]; LV.sent[a] = true; CT.log('Sent to S&OP: ' + placeOf(x) + ', plan ' + Math.abs(x.best.days) + ' days ' + (x.best.days > 0 ? 'more' : 'less') + ' stock. Runs short in ' + x.best.o.was + ' of ' + x.best.o.n + ' futures now, ' + x.best.o.still + ' after'); again(); return; }
      if (row) { a = row.getAttribute('data-stock').split('|'); CT.openStock(a[0], a[1]); }
    };
    main.onchange = null;
  }

  CT.views.tower = renderTower; CT.views.trips = renderTrips; CT.views.inventory = renderInventory;
  function targets() { return kpiAll().map(function (k) { return { id: k.id, lab: k.lab, target: k.target, unit: k.unit, better: k.better, on: kcfg.on.indexOf(k.id) >= 0 }; }); }
  CT.live = { targets: targets, tripAct: tripAct, apply: apply, kpi: kpi, decisions: decisions, ranked: ranked, todayKpis: todayKpis, tripIssues: tripIssues, stockIssues: stockIssues, options: options, itemsOf: itemsOf };
})();
