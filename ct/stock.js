/* Stock: which stock levels are set wrong (tested in the background across the possible futures), and the details panel for one location. */
(function () {
  'use strict';
  var CT = window.CT, S = CT.state, NET = CT.NET, NODE = CT.NODE, E = NET.econ, P = NET.products, T = CT.TODAY, $ = CT.$, esc = CT.esc, money = CT.money, num = CT.num, C = CT.C;
  var LANE = {}; NET.lanes.forEach(function (l) { LANE[l.to] = l; });
  var MARKETS = NET.nodes.filter(function (n) { return n.type === 'market'; }), PN = {}; P.forEach(function (p) { PN[p.id] = p.name; });
  function dayWord(d) { var x = CT.fmtDay(d); return /\d/.test(x) ? x : x.toLowerCase(); }
  function stockOf(id) { return S.hist.days[T - 1].stock[id]; }
  function shortIn(runs, node, pid, from) { return runs.filter(function (r) { var s = 0; r.lostOn.forEach(function (o) { if (o[1] === node && o[2] === pid && o[0] > from) s += o[3]; }); return s > 1500; }).length; }

  // ---- weekly execution: what has drifted off plan, what to adjust for three weeks, and what to raise with S&OP.
  // A temporary change must pay back in at least half of the futures; a lasting one, which only S&OP can decide, in at least 12 of 20.
  var LV = { ready: false, adjust: [], tried: [], sop: [], tested: 0, done: {}, sent: {}, review: [] }, NEED = 0.6, HOLD = 21;
  function testLevels(done) {
    var runs = CT.outlook({ baseOnly: true }), jobs = [], rows = [];
    MARKETS.forEach(function (m) { P.forEach(function (p) {
      var q = CT.planFor(m.id, p.id), loss = 0; runs.forEach(function (r) { r.lostOn.forEach(function (o) { if (o[1] === m.id && o[2] === p.id && o[0] > T + 7) loss += o[3] / CT.FUTURES; }); });
      rows.push({ node: m.id, product: p.id, key: 'L:' + m.id + p.id, cover: stockOf(m.id)[p.id].daysCover, plan: q, wk: q.over(7), mo: q.over(28), before: shortIn(runs, m.id, p.id, T), loss: loss, value: q.mu * 7 * E.price });
    }); });
    var add = function (r, kind, act, note) { jobs.push([r, kind, act, note]); };
    var hot = rows.filter(function (r) { return r.before >= CT.FUTURES / 2 && r.wk.pct >= 25 && r.value > 15000; }).sort(function (x, y) { return y.loss - x.loss; }), seen = {};
    // a drift is several days above plan, not one big order; an early order covers the whole location, so show its most stretched product
    hot = hot.filter(function (r) { return r.wk.up >= 3; }); hot.forEach(function (r) { var o = hot.filter(function (q) { return q.node === r.node; }).sort(function (x, y) { return y.wk.pct - x.wk.pct; })[0]; r.lead = r.plan.every < 7 || o === r; });
    hot.filter(function (r) { return r.lead && r.mo.pct < 50; }).slice(0, 7).forEach(function (r) {
      if (r.plan.every < 7) [3, 6].forEach(function (d) { add(r, 'raise', { type: 'level', to: r.node, product: r.product, days: d, day: T, until: T + HOLD }, d); });
      else if (r.plan.nextOrder >= 3 && !seen[r.node]) { seen[r.node] = 1; add(r, 'early', { type: 'early', to: r.node, day: T }); }
    });
    // demand is on plan, or has been off it for a month, and it still runs short: the plan itself is wrong
    rows.filter(function (r) { return r.before >= CT.FUTURES / 2 && r.plan.every < 7 && (r.wk.pct < 25 || r.mo.pct >= 50); }).sort(function (x, y) { return y.loss - x.loss; }).slice(0, 5).forEach(function (r) { [3, 6].forEach(function (d) { add(r, 'low', { type: 'level', to: r.node, product: r.product, days: d, day: T }, d); }); });
    rows.filter(function (r) { return r.cover > 32 && r.before <= 2; }).sort(function (x, y) { return stockOf(y.node)[y.product].onHand - stockOf(x.node)[x.product].onHand; }).slice(0, 4).forEach(function (r) { [-7, -14].forEach(function (d) { add(r, 'high', { type: 'level', to: r.node, product: r.product, days: d, day: T }, d); }); });
    var next = function () {
      var j = jobs.shift(); if (!j) { finish(); return; }
      (j[0].tests = j[0].tests || []).push({ kind: j[1], act: j[2], days: j[3], o: CT.outlook({ stockActions: [j[2]], watch: [j[0].node, j[0].product, T + 7] }) }); LV.tested++;
      setTimeout(next, 0);
    };
    var finish = function () {
      rows.filter(function (r) { return r.tests; }).forEach(function (r) {
        var k = r.tests[0].kind; r.kind = k;
        var good = r.tests.filter(function (x) { return k === 'high' ? x.o.net > 0 && x.o.wins >= 0.9 * x.o.n && x.o.cash > 5000 && x.o.sales > -0.02 * x.o.cash : x.o.net > 500 && x.o.wins >= (k === 'low' ? NEED : 0.5) * x.o.n; });
        good.sort(function (x, y) { return k === 'high' ? y.o.cash - x.o.cash : y.o.net * y.o.wins - x.o.net * x.o.wins; });
        r.best = good[0] || null;
        if (k === 'raise' || k === 'early') { if (r.best) LV.adjust.push(r); else { r.no = r.tests.slice().sort(function (x, y) { return y.o.net - x.o.net; })[0]; LV.tried.push(r); } }
        else if (r.best) LV.sop.push(r);
      });
      LV.adjust.sort(function (x, y) { return y.best.o.net - x.best.o.net; });
      LV.sop.sort(function (x, y) { return (x.kind === 'high') - (y.kind === 'high') || y.best.o.net - x.best.o.net; });
      LV.ready = true; if (done) done();
    };
    next();
  }
  // last week against plan, for the whole network
  function level(q, cover) { return cover < q.safety * 0.5 ? 'below' : (cover > q.high * 1.15 ? 'above' : 'on'); }
  function week() {
    var d = [0, 0], sup = [0, 0], c = { below: 0, on: 0, above: 0 };
    MARKETS.forEach(function (m) { P.forEach(function (p) { var q = CT.planFor(m.id, p.id), o = q.over(7), v = stockOf(m.id)[p.id].daysCover; d[0] += o.actual; d[1] += o.plan; c[level(q, v)]++; }); });
    S.hist.trips.forEach(function (t) { var pl = t.milestones.arrived.planned, ac = CT.trip.fact(t.milestones.arrived); if (pl > T - 7 && pl <= T) sup[1] += t.load; if (ac !== null && ac > T - 7) sup[0] += t.load; });
    return { demand: 100 * (d[0] / d[1] - 1), sold: d[0], plan: d[1], supply: 100 * (sup[0] / sup[1] - 1), got: sup[0], due: sup[1], stock: c };
  }
  // two weeks of daily demand against the plan
  function spark(node, pid) {
    var q = CT.planFor(node, pid), n = 14, W = 240, Hh = 44, v = [], i, top, w = W / n; for (i = T - n + 1; i <= T; i++) v.push(S.hist.days[i - 1].stock[node][pid].demand);
    top = Math.max(q.mu * 1.6, Math.max.apply(null, v)); var y = function (x) { return Hh - (Hh - 3) * x / top; };
    return '<svg class="spk" viewBox="0 0 ' + W + ' ' + Hh + '" preserveAspectRatio="none" role="img" aria-label="Daily demand against plan, last 14 days">' + v.map(function (x, k) { return '<rect x="' + (k * w + 1.5) + '" y="' + y(x) + '" width="' + (w - 3) + '" height="' + (Hh - y(x)) + '" fill="' + (x > q.mu * 1.1 ? '#e8a13a' : '#b9c3d0') + '"/>'; }).join('') + '<line x1="0" x2="' + W + '" y1="' + y(q.mu) + '" y2="' + y(q.mu) + '" stroke="' + C.ink + '" stroke-width="1.4" stroke-dasharray="4 3"/></svg>';
  }

  // ---- one location in full
  function fan(node, pid) {
    var runs = CT.trackStock(node), past = 21, ahead = 21, hist = [], i, top = 1, W = 512, Hh = 190, L = 44, B = 24, x = function (d) { return L + (W - L - 8) * (d - (T - past)) / (past + ahead); };
    for (i = Math.max(1, T - past); i <= T; i++) hist.push([i, S.hist.days[i - 1].stock[node][pid].onHand]);
    hist.forEach(function (h) { top = Math.max(top, h[1]); }); runs.forEach(function (r) { r.slice(0, ahead).forEach(function (d) { top = Math.max(top, d[pid]); }); });
    var y = function (v) { return 8 + (Hh - B - 8) * (1 - v / top); }, line = function (pts, c, w, o) { return '<polyline fill="none" stroke="' + c + '" stroke-width="' + w + '" opacity="' + o + '" points="' + pts.map(function (q) { return x(q[0]).toFixed(1) + ',' + y(q[1]).toFixed(1); }).join(' ') + '"/>'; };
    var s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + Hh + '"><rect x="' + x(T) + '" y="8" width="' + (W - 8 - x(T)) + '" height="' + (Hh - B - 8) + '" fill="#f5f8ff"/>';
    [0, 0.5, 1].forEach(function (k) { s += '<line x1="' + L + '" x2="' + (W - 8) + '" y1="' + y(top * k) + '" y2="' + y(top * k) + '" stroke="' + C.grid + '"/><text x="' + (L - 6) + '" y="' + (y(top * k) + 4) + '" text-anchor="end">' + (top >= 2000 ? Math.round(top * k / 1000) + 'k' : Math.round(top * k)) + '</text>'; });
    runs.forEach(function (r) { var pts = [[T, hist[hist.length - 1][1]]]; r.slice(0, ahead).forEach(function (d, k) { pts.push([T + k + 1, d[pid]]); }); s += line(pts, C.accent, 1.1, 0.35); });
    s += line(hist, C.ink, 2.2, 1) + '<line x1="' + x(T) + '" x2="' + x(T) + '" y1="8" y2="' + (Hh - B) + '" stroke="' + C.ink + '" stroke-dasharray="2 3"/>';
    [[T - past, 'start'], [T, 'middle'], [T + ahead, 'end']].forEach(function (q) { s += '<text x="' + x(q[0]) + '" y="' + (Hh - 7) + '" text-anchor="' + q[1] + '">' + CT.fmtDay(q[0]) + '</text>'; });
    return s + '</svg><p class="mut">Black: the last three weeks. Blue: the next three weeks in each of ' + CT.FUTURES + ' possible futures.</p>';
  }
  function openStock(node, pid) {
    var n = NODE[node], st = stockOf(node), hub = n.type === 'hub', l = LANE[node], runs = CT.outlook({ baseOnly: true }), box = $('#sheet'), tot = 0, way = 0, sec = function (h, b) { return '<div class="ssec"><h3>' + h + '</h3>' + b + '</div>'; };
    P.forEach(function (p) { tot += st[p.id].onHand; way += st[p.id].inTransit; });
    if (!pid) pid = P.slice().sort(function (a, b) { return st[a.id].daysCover - st[b.id].daysCover; })[0].id;
    var inb = CT.tripsAt(S.hist, T, CT.clock()).filter(function (v) { return v.trip.to === node && v.status !== 'arrived'; }).sort(function (a, b) { return a.eta - b.eta; });
    var fct = function (a, b, c) { return '<div class="fact"><div class="lab">' + a + '</div><div class="val">' + b + '</div><div class="sub">' + (c || '') + '</div></div>'; };
    var sold = 0, lost = 0, i; if (!hub) for (i = Math.max(1, T - 27); i <= T; i++) P.forEach(function (p) { var x = S.hist.days[i - 1].stock[node][p.id]; sold += x.sold; lost += x.demand - x.sold; });
    var nextOrder = l ? T + l.departEveryDays - (((CT.ENG.WARM + T - 1 - l.offset) % l.departEveryDays + l.departEveryDays) % l.departEveryDays) : null;
    var feeds = hub ? MARKETS.filter(function (m) { return m.source === node; }).length : 0, promo = hub ? null : CT.nextPromo(node);
    CT.closeTrip(); ['#drawer', '#alerts', '#activity'].forEach(function (q) { $(q).classList.remove('open'); });
    $('#sheetHead').innerHTML = '<div><h2>' + esc(n.name) + '</h2><div class="mut">' + (hub ? 'Hub, feeds ' + feeds + ' markets' : (n.road ? 'Mainland city, by truck' : 'Island market, by sea') + ' from ' + esc(NODE[n.source].name)) + '</div></div>';
    $('#sheetBody').innerHTML = '<div class="facts">' + fct('Stock value', money(tot * E.cogs), num(tot) + ' cases, at cost') + fct('Tightest cover', Math.min.apply(null, P.map(function (p) { return st[p.id].daysCover; })) + ' days', esc(P.slice().sort(function (a, b) { return st[a.id].daysCover - st[b.id].daysCover; })[0].name)) + fct('On the way', num(way), 'cases, ' + money(way * E.cogs)) +
      (hub ? '' : fct('Sold, last 4 weeks', money(sold * E.price), num(sold) + ' cases') + fct('Lost sales, last 4 weeks', money(lost * E.price), (100 * sold / ((sold + lost) || 1)).toFixed(1) + '% of demand filled')) + fct('Next order', dayWord(nextOrder), 'every ' + (l.departEveryDays === 1 ? 'day' : l.departEveryDays + ' days')) + '</div>' +
      (hub ? '' : sec('Demand against plan', '<table class="grid small"><thead><tr><th>Product group</th><th class="r">Last 7 days</th><th class="r">Last 4 weeks</th><th class="r">Planned cover</th></tr></thead><tbody>' + P.map(function (p) { var q = CT.planFor(node, p.id), f = function (x) { return '<span class="' + (x >= 25 ? 'neg' : '') + '">' + (x > 0 ? '+' : '') + Math.round(x) + '%</span>'; }; return '<tr><td>' + p.name + '</td><td class="r">' + f(q.over(7).pct) + '</td><td class="r">' + f(q.over(28).pct) + '</td><td class="r">' + Math.round(q.safety) + ' to ' + Math.round(q.high) + ' days</td></tr>'; }).join('') + '</tbody></table>')) +
      sec('By product group', '<table class="grid small"><thead><tr><th>Product group</th><th class="r">On hand</th><th class="r">Cover</th><th class="r">On the way</th>' + (hub ? '' : '<th class="r">Runs short, 7 weeks</th>') + '</tr></thead><tbody>' + P.map(function (p) { var x = st[p.id]; return '<tr class="click' + (p.id === pid ? ' selrow' : '') + '" data-sp="' + p.id + '"><td><b>' + p.name + '</b></td><td class="r">' + num(x.onHand) + '</td><td class="r ' + (x.daysCover < 3 ? 'neg' : '') + '">' + x.daysCover + ' d</td><td class="r">' + num(x.inTransit) + '</td>' + (hub ? '' : '<td class="r">' + shortIn(runs, node, p.id, T) + ' of ' + CT.FUTURES + '</td>') + '</tr>'; }).join('') + '</tbody></table>') +
      sec(PN[pid] + ': cases on hand', fan(node, pid)) +
      (promo ? sec('Coming up', '<p>A promotion runs from <b>' + dayWord(promo[0]) + '</b> to <b>' + dayWord(promo[1]) + '</b>. The orders already allow for it.</p>') : '') +
      sec('Deliveries on the way', inb.length ? '<table class="grid small"><thead><tr><th>Trip</th><th>From</th><th>ETA</th><th class="r">Cases</th></tr></thead><tbody>' + inb.map(function (v) { return '<tr class="click" data-strip="' + v.id + '"><td><b>' + v.id + '</b></td><td>' + esc(NODE[v.trip.from].name) + '</td><td class="' + (v.late >= 1 ? 'neg' : '') + '">' + CT.fmtDay(v.eta) + (v.late >= 1 ? ', ' + v.late + ' d late' : '') + '</td><td class="r">' + num(v.trip.load) + '</td></tr>'; }).join('') + '</tbody></table>' : '<p>None right now.</p>');
    $('#sheetBody').scrollTop = 0; box.classList.add('open');
    $('#sheetBody').onclick = function (e) { var a = e.target.closest('[data-sp]'), b = e.target.closest('[data-strip]'); if (a) openStock(node, a.getAttribute('data-sp')); else if (b) CT.openTrip(b.getAttribute('data-strip')); };
  }
  CT.stock = { week: week, level: level, spark: spark, HOLD: HOLD, levels: LV, testLevels: testLevels, shortIn: shortIn, NEED: NEED }; CT.openStock = openStock;
})();
