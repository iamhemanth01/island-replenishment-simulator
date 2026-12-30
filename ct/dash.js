/* Analytics: how any period went, and why. Measures by dates and locations, dashboards, and full screen for each chart. */
(function () {
  'use strict';
  var CT = window.CT, S = CT.state, NET = CT.NET, NODE = CT.NODE, T = CT.TODAY, $ = CT.$, esc = CT.esc, money = CT.money, num = CT.num, C = CT.C, PAL = CT.PALETTE;
  var P = NET.products, price = NET.econ.price, LANE = {};
  NET.lanes.forEach(function (l) { LANE[l.id] = l; });
  var LANES_TO = {}; NET.lanes.forEach(function (l) { LANES_TO[l.to] = l; });
  var MARKETS = NET.nodes.filter(function (n) { return n.type === 'market'; });
  var pf = function (v) { return v.toFixed(1) + '%'; }, p0 = function (v) { return Math.round(v) + '%'; }, n0 = function (v) { return String(Math.round(v)); };
  var d1 = function (v) { return v.toFixed(1) + ' d'; }, kf = function (v) { return v >= 1000 ? Math.round(v / 1000) + 'k' : String(Math.round(v)); };
  var TINT = { good: '#dff3e8', mid: '#fdf0d5', bad: '#fbdcdc' };

  // ---------------------------------------------------------------- charts that core.js does not have
  function hbar(labels, data, opt) {
    var W = opt.w || 720, rh = 29, L = opt.w ? 138 : 170, R = 74, Hh = labels.length * rh + 8, hi = Math.max.apply(null, data.concat([0])) || 1, s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + Hh + '">';
    labels.forEach(function (l, i) {
      var w = (W - L - R) * data[i] / hi, y = 4 + i * rh;
      s += '<text x="' + (L - 8) + '" y="' + (y + 16) + '" text-anchor="end">' + esc(l) + '</text><rect x="' + L + '" y="' + (y + 4) + '" width="' + Math.max(1, w) + '" height="' + (rh - 10) + '" rx="2" fill="' + (opt.color || PAL[0]) + '"/><text x="' + (L + w + 6) + '" y="' + (y + 16) + '">' + opt.fmt(data[i]) + '</text>';
    });
    return s + '</svg>';
  }
  // bars to the right for above and to the left for below
  function devbar(labels, data, opt) {
    var W = opt.w || 720, rh = 27, L = opt.w ? 138 : 170, R = 50, Hh = labels.length * rh + 8, hi = Math.max(0, Math.max.apply(null, data)), lo = Math.min(0, Math.min.apply(null, data)), lx = L + (lo < 0 ? 44 : 0), sc = (W - lx - R) / ((hi - lo) || 1), x0 = lx - lo * sc, s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + Hh + '">';
    labels.forEach(function (l, i) { var v = data[i], y = 4 + i * rh, w = Math.abs(v) * sc; s += '<text x="' + (L - 8) + '" y="' + (y + 16) + '" text-anchor="end">' + esc(l) + '</text><rect x="' + (v < 0 ? x0 - w : x0) + '" y="' + (y + 4) + '" width="' + Math.max(1, w) + '" height="' + (rh - 10) + '" rx="2" fill="' + (v < 0 ? PAL[0] : '#e8a13a') + '"/><text x="' + (v < 0 ? x0 - w - 5 : x0 + w + 5) + '" y="' + (y + 16) + '" text-anchor="' + (v < 0 ? 'end' : 'start') + '">' + opt.fmt(v) + '</text>'; });
    return s + '<line x1="' + x0 + '" x2="' + x0 + '" y1="0" y2="' + Hh + '" stroke="' + C.ink + '"/></svg><div class="key"><span><i style="background:#e8a13a"></i>Above plan</span><span><i style="background:' + PAL[0] + '"></i>Below plan</span></div>';
  }
  function bullet(labels, data, opt) {
    var W = opt.w || 720, rh = 46, L = opt.w ? 128 : 150, R = 72, Hh = labels.length * rh + 4, lo = opt.lo || 0, hi = opt.hi || 100;
    var x = function (v) { return L + (W - L - R) * Math.max(0, Math.min(1, (v - lo) / (hi - lo))); }, s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + Hh + '">';
    labels.forEach(function (l, i) {
      var y = 6 + i * rh, v = data[i], good = opt.better === 'low' ? v <= opt.target : v >= opt.target, near = Math.abs(v - opt.target) / opt.target <= 0.05;
      s += '<text x="' + (L - 8) + '" y="' + (y + 20) + '" text-anchor="end">' + esc(l) + '</text><rect x="' + L + '" y="' + (y + 6) + '" width="' + (W - L - R) + '" height="20" rx="3" fill="#eef0f4"/>' +
        '<rect x="' + L + '" y="' + (y + 6) + '" width="' + Math.max(1, x(v) - L) + '" height="20" rx="3" fill="' + (good ? C.ok : (near ? C.warn : C.bad)) + '"/>' +
        '<line x1="' + x(opt.target) + '" x2="' + x(opt.target) + '" y1="' + y + '" y2="' + (y + 32) + '" stroke="' + C.ink + '" stroke-width="2.5"/>' +
        '<text x="' + (W - R + 10) + '" y="' + (y + 21) + '" style="font-size:12.5px;font-weight:700;fill:' + C.ink + '">' + opt.fmt(v) + '</text>';
    });
    return s + '</svg><div class="key"><span><i style="background:' + C.ink + ';width:3px"></i>Target ' + opt.fmt(opt.target) + '</span>' + (lo ? '<span>Scale starts at ' + opt.fmt(lo) + '</span>' : '') + '</div>';
  }
  function donut(labels, data, opt) {
    var tot = 0; data.forEach(function (v) { tot += v; }); tot = tot || 1;
    var r = 76, cx = opt.w ? 105 : 125, cy = 115, circ = 2 * Math.PI * r, off = 0, W = opt.w || 720, tx = W < 720 ? 240 : 280, s = '<svg class="chart" viewBox="0 0 ' + W + ' 230">', y0 = 115 - labels.length * 15 + 12;
    data.forEach(function (v, i) {
      var len = circ * v / tot, y = y0 + i * 30;
      s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + PAL[i % 6] + '" stroke-width="32" stroke-dasharray="' + len.toFixed(2) + ' ' + (circ - len).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 ' + cx + ' ' + cy + ')"/>';
      off += len;
      s += '<rect x="' + tx + '" y="' + (y - 11) + '" width="12" height="12" rx="2" fill="' + PAL[i % 6] + '"/><text x="' + (tx + 20) + '" y="' + y + '" style="font-size:12.5px;fill:' + C.ink + '">' + esc(labels[i]) + '</text>' +
        '<text x="' + (W - 16) + '" y="' + y + '" text-anchor="end" style="font-size:12.5px;fill:' + C.ink + '">' + opt.fmt(v) + ' · ' + Math.round(100 * v / tot) + '%</text>';
    });
    if (opt.center) s += '<text x="' + cx + '" y="' + (cy + 6) + '" text-anchor="middle" style="font-size:14px;font-weight:700;fill:' + C.ink + '">' + esc(opt.center) + '</text>';
    return s + '</svg>';
  }
  function stack(labels, series, opt) {
    var W = opt.w || 720, Hh = opt.h || 230, L = 52, R = 14, Tp = 18, B = 30, hi = 0, tot = labels.map(function (_, i) { var t = 0; series.forEach(function (se) { t += se.data[i]; }); hi = Math.max(hi, t); return t; });
    var tk = CT.ticks(0, hi * 1.08 || 1); hi = tk[tk.length - 1];
    var gw = (W - L - R) / labels.length, bw = Math.min(60, gw * 0.6), y = function (v) { return Tp + (Hh - Tp - B) * (1 - v / hi); }, s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + Hh + '">';
    tk.forEach(function (v) { s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="' + C.grid + '"/><text x="' + (L - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + opt.fmt(v) + '</text>'; });
    labels.forEach(function (lab, i) {
      var x0 = L + gw * i + (gw - bw) / 2, base = 0;
      series.forEach(function (se, j) { var v2 = se.data[i]; s += '<rect x="' + x0 + '" y="' + y(base + v2) + '" width="' + bw + '" height="' + Math.max(0, y(base) - y(base + v2)) + '" fill="' + (se.color || PAL[j % 6]) + '"><title>' + esc(lab + ' · ' + se.name) + ': ' + opt.fmt(v2) + '</title></rect>'; base += v2; });
      if (gw > 44) s += '<text x="' + (x0 + bw / 2) + '" y="' + (y(tot[i]) - 5) + '" text-anchor="middle">' + opt.fmt(tot[i]) + '</text>';
      if ((labels.length - 1 - i) % Math.ceil(46 / gw) === 0) s += '<text x="' + (x0 + bw / 2) + '" y="' + (Hh - 10) + '" text-anchor="middle">' + esc(lab) + '</text>';
    });
    return s + '</svg><div class="key">' + series.map(function (se, k) { return '<span><i style="background:' + (se.color || PAL[k % 6]) + '"></i>' + esc(se.name) + '</span>'; }).join('') + '</div>';
  }
  function heat(h) {
    return '<div class="scroll"><table class="heat"><thead><tr><th></th>' + h.cols.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      h.rows.map(function (r, i) { return '<tr><td class="rl">' + esc(r) + '</td>' + h.vals[i].map(function (v) { return '<td style="background:' + h.color(v) + '">' + h.fmt(v) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>' +
      '<div class="key">' + h.key.map(function (k) { return '<span><i style="background:' + k[0] + ';border:1px solid #c9cfd8;width:12px;height:12px;border-radius:2px"></i>' + k[1] + '</span>'; }).join('') + '</div>';
  }
  function tbl(t) {
    return '<div class="scroll"><table class="grid"><thead><tr>' + t.cols.map(function (c, i) { return '<th' + (t.right && t.right.indexOf(i) >= 0 ? ' class="r"' : '') + '>' + esc(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      t.rows.map(function (r) { return '<tr>' + r.map(function (c, i) { return '<td' + (t.right && t.right.indexOf(i) >= 0 ? ' class="r"' : '') + '>' + c + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
  }

  // ---------------------------------------------------------------- what is being looked at: a period and any set of locations
  var REG = [['MX', 'Mexico'], ['CO', 'Colombia'], ['ISL', 'Islands']], PER = [[7, 'Last 7 days'], [14, 'Last 14 days'], [30, 'Last 30 days']];
  var F = CT.load('ana2', null) || { days: 14, at: [] }, custom = null, full = false, MXP = NODE['R-01'].source, E = NET.econ;      // at: chosen locations; empty means all
  function regionOf(id) { var n = NODE[id]; return n.road ? (n.source === MXP ? 'MX' : 'CO') : 'ISL'; }
  function group(g) { return MARKETS.filter(function (m) { return regionOf(m.id) === g; }).map(function (m) { return m.id; }); }
  function inReg(id) { return !F.at.length || F.at.indexOf(id) >= 0; }
  function setAt(ids) { F.at = ids.length === MARKETS.length ? [] : MARKETS.map(function (m) { return m.id; }).filter(function (id) { return ids.indexOf(id) >= 0; }); }
  function whole() { return REG.filter(function (g) { var a = group(g[0]); return a.length === F.at.length && a.every(inReg); })[0]; }
  function regName() { var w = whole(); return !F.at.length ? 'the network' : (w ? w[1] : (F.at.length < 4 ? list(F.at.map(function (id) { return NODE[id].name; })) : F.at.length + ' locations')); }
  function places() { return MARKETS.filter(function (m) { return inReg(m.id); }); }
  function few() { return F.at.length > 1 && F.at.length <= 5; }      // few enough to draw one line for each
  // the groups a chart splits into: the chosen locations when they are few, otherwise the regions
  function splits() { return F.at.length && F.at.length <= 7 ? F.at.map(function (id) { return { name: NODE[id].name, ids: [id] }; }) : REG.map(function (g) { return { name: g[1], ids: group(g[0]).filter(inReg) }; }).filter(function (g) { return g.ids.length; }); }
  // whole days only, so the last one is yesterday
  // custom: first and last day picked in the calendar; it is not kept between visits, as the days move on
  function range() { return custom || [T - F.days, T - 1]; }
  function span() { var r = range(); return r[1] - r[0] + 1; }
  function before() { var r = range(), n = span(); return r[0] - n >= 1 ? [r[0] - n, r[0] - 1] : null; }
  function dates(r) { var a = CT.dateOf(r[0]), b = CT.dateOf(r[1]), m = function (d) { return d.toLocaleDateString('en-GB', { month: 'short' }); }; return a.getMonth() === b.getMonth() ? a.getDate() + ' to ' + b.getDate() + ' ' + m(b) : a.getDate() + ' ' + m(a) + ' to ' + b.getDate() + ' ' + m(b); }
  function perText() { return custom ? dates(custom) : 'last ' + F.days + ' days'; }
  // amounts: a column for each day, or for each full week once the period is three weeks or longer
  function weeks() { var r = range(), out = [], w, n; if (span() <= 20) { for (w = r[0]; w <= r[1]; w++) out.push([w, w]); return out; } n = Math.floor(span() / 7); for (w = n; w > 0; w--) out.push([r[1] - 7 * w + 1, r[1] - 7 * w + 7]); return out; }
  // rates: for shorter periods each point covers the 7 days up to its date, as single days jump about
  function rolling() { return span() <= 20; }
  function roll() { if (!rolling()) return weeks(); var r = range(), out = []; for (var d = r[0]; d <= r[1]; d++) out.push([Math.max(1, d - 6), d]); return out; }
  function heatW() { var r = range(), out = [], n = Math.floor(span() / 7), w; if (span() < 14) return weeks(); for (w = n; w > 0; w--) out.push([r[1] - 7 * w + 1, r[1] - 7 * w + 7]); return out; }
  function unit(W) { return W[0][0] === W[0][1] ? 'day' : 'week'; }
  function lim(n) { return full ? 15 : n; }      // full screen has room for more rows
  function short(day) { return CT.fmtDay(day).replace(/^\w+ /, ''); }
  function wlabel(w) { return CT.dateOf(w[1]).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }
  function top(map, n) { return Object.keys(map).map(function (k) { return [k, map[k]]; }).filter(function (x) { return x[1] > 0; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, n); }
  function pct(a, b) { return b ? 100 * a / b : 0; }
  function sum(a, f) { return a.reduce(function (t, x) { return t + (f ? f(x) : x); }, 0); }
  function list(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  function many(n, w) { return num(n) + ' ' + w + (n === 1 ? '' : 's'); }
  function pts(v) { return Math.abs(v).toFixed(1) + ' points'; }
  var memo = {};
  function once(key, fn) { if (memo.hist !== S.hist) memo = { hist: S.hist }; key += JSON.stringify(F); return memo[key] || (memo[key] = fn()); }

  // ---------------------------------------------------------------- figures for any span of days, in the region chosen
  var CAUSE = { late: 'A delivery was late', spike: 'Promotion or demand jump', low: 'Stock was set too low' }, CCOL = { late: PAL[0], spike: '#e8a13a', low: C.bad };
  function sales(r) {
    return once('sales' + r, function () {
      var o = { d: 0, s: 0, lines: 0, full: 0, lost: 0, why: { late: 0, spike: 0, low: 0 }, at: {}, prod: {} };
      places().forEach(function (m) { o.at[m.id] = { d: 0, s: 0, lines: 0, full: 0, lost: 0, why: { late: 0, spike: 0, low: 0 } }; }); P.forEach(function (p) { o.prod[p.id] = { d: 0, s: 0, lost: 0 }; });
      for (var i = r[0]; i <= r[1]; i++) {
        var day = S.hist.days[i - 1];
        places().forEach(function (m) { P.forEach(function (p) {
          var x = day.stock[m.id][p.id], a = o.at[m.id]; a.d += x.demand; a.s += x.sold; o.prod[p.id].d += x.demand; o.prod[p.id].s += x.sold; o.d += x.demand; o.s += x.sold; o.lines++; a.lines++; if (x.demand - x.sold <= Math.max(1, 0.001 * x.demand)) { o.full++; a.full++; }
        }); });
        day.why.forEach(function (w) { if (!inReg(w[0])) return; var v = w[2] * price; o.why[w[3]] += v; o.lost += v; o.prod[w[1]].lost += v; o.at[w[0]].lost += v; o.at[w[0]].why[w[3]] += v; });
      }
      o.fill = o.d ? 100 * o.s / o.d : 100; o.otif = pct(o.full, o.lines); o.sales = o.s * price; return o;
    });
  }
  // freight counts on the day an order is placed, holding on every day stock is on a shelf or on its way
  function cost(r) { return F.at.length ? costAt(r, F.at) : costAll(r); }
  // chosen locations: freight to each, plus the leg into the hub for what a hub sends them; hub stock is left out
  function costAt(r, ids) {
    return once('at' + r + ids, function () {
      var o = { freight: 0, fees: 0, holding: 0, extra: 0, units: 0, shelf: 0 }, seen = {}, n = r[1] - r[0] + 1, s = sales(r), d = 0, z = 0;
      S.hist.trips.forEach(function (t) {
        var l = LANE[t.laneId]; if (!l || t.orderDay < r[0] || t.orderDay > r[1] || ids.indexOf(t.to) < 0) return; var hub = NODE[t.from].type === 'hub' ? LANES_TO[t.from].costPerCase : 0; o.freight += t.load * (l.costPerCase + hub);
        var k = t.id.replace(/[a-z]$/, ''); if (!seen[k]) { seen[k] = 1; o.fees += E.shipmentFee; }
      });
      for (var i = r[0]; i <= r[1]; i++) { var st = S.hist.days[i - 1].stock; ids.forEach(function (id) { P.forEach(function (p) { o.units += st[id][p.id].onHand + st[id][p.id].inTransit; o.shelf += st[id][p.id].onHand; }); }); }
      ids.forEach(function (id) { d += s.at[id].d; z += s.at[id].s; });
      o.holding = o.units * E.cogs * E.carry / 365; o.total = o.freight + o.fees + o.holding; o.sold = z; o.pct = pct(o.total, z * price); o.days = d ? o.units / d : 0; o.turns = o.shelf ? z * 365 / (o.shelf / n) / n : 0; return o;
    });
  }
  function costAll(r) {
    return once('cost' + r, function () {
      var o = { freight: 0, fees: 0, holding: 0, extra: 0, units: 0, shelf: 0 }, seen = {}, n = r[1] - r[0] + 1;
      S.hist.trips.forEach(function (t) {
        var l = LANE[t.laneId]; if (!l || t.orderDay < r[0] || t.orderDay > r[1]) return; o.freight += t.load * l.costPerCase;
        var k = t.id.replace(/[a-z]$/, ''); if (!seen[k]) { seen[k] = 1; o.fees += E.shipmentFee; }
      });
      for (var i = r[0]; i <= r[1]; i++) { var st = S.hist.days[i - 1].stock; Object.keys(st).forEach(function (id) { P.forEach(function (p) { o.units += st[id][p.id].onHand + st[id][p.id].inTransit; o.shelf += st[id][p.id].onHand; }); }); o.extra += S.hist.days[i - 1].cost.extra + S.hist.days[i - 1].cost.writeoff; }
      o.holding = o.units * E.cogs * E.carry / 365; o.total = o.freight + o.fees + o.holding + o.extra; var s = sales(r); o.sold = s.s; o.pct = pct(o.total, s.sales); o.days = s.d ? o.units / s.d : 0; o.turns = o.shelf ? s.s * 365 / (o.shelf / n) / n : 0; return o;
    });
  }
  function due(r) { return once('due' + r, function () { return S.hist.trips.filter(function (t) { var p = t.milestones.arrived.planned; return p >= r[0] && p <= r[1] && LANE[t.laneId] && inReg(t.to); }); }); }
  function tkm(t) { var d = 0; for (var i = 1; i < t.path.length; i++) d += NET.km({ lat: t.path[i - 1][0], lon: t.path[i - 1][1] }, { lat: t.path[i][0], lon: t.path[i][1] }); return d * (t.mode === 'road' ? 1.25 : 1) * t.load * E.kgPerCase / 1000; }
  function carbon(r) { return once('co2' + r, function () { return sum(S.hist.trips.filter(function (t) { return LANE[t.laneId] && t.orderDay >= r[0] && t.orderDay <= r[1] && inReg(t.to); }), function (t) { return tkm(t) * E.co2[t.mode === 'sea' ? t.kind : t.mode] / 1000; }); }); }
  // demand and plan for any days; the plan includes promotions that were known ahead
  function planned(r, ids) { return once('plan' + r + ids, function () { var o = { d: 0, p: 0 }; ids.forEach(function (id) { P.forEach(function (p) { var q = CT.planFor(id, p.id), a = q.over(T - r[0] + 1), b = q.over(T - r[1]); o.d += a.actual - b.actual; o.p += a.plan - b.plan; }); }); return o; }); }
  // spells without enough stock: days in a row that a product was short in a place
  function spells(r) {
    return once('spell' + r, function () { var out = []; places().forEach(function (m) { P.forEach(function (p) { var n = 0; for (var i = r[0]; i <= r[1] + 1; i++) { var x = i <= r[1] && S.hist.days[i - 1].stock[m.id][p.id], miss = x && x.demand - x.sold > Math.max(1, 0.001 * x.demand); if (miss) n++; else if (n) { out.push({ m: m, n: n }); n = 0; } } }); }); return out; });
  }
  function isOn(t) { return t.milestones.arrived.actual !== null && t.lateDays <= 0; }
  function side(t) { return t.mode === 'road' ? 'Road' : 'Sea'; }
  function onPct(l) { return pct(l.filter(isOn).length, l.length); }
  // days each late delivery lost, by where it lost them
  function stages(l) {
    var o = { Road: [0, 0], Sea: [0, 0] };
    l.forEach(function (t) { var m = t.milestones, a = m.arrived; if (a.actual === null || a.actual <= a.planned) return; var all = a.actual - a.planned, port = m.customs && m.customs.actual !== null ? Math.max(0, Math.min(all, m.customs.actual - m.customs.planned)) : all; o[side(t)][0] += port; o[side(t)][1] += all - port; });
    return o;
  }
  // stock against the range each position is planned to hold
  function holding() {
    return once('holding', function () {
      var st = S.hist.days[T - 1].stock, o = { rows: [], over: 0, below: 0, on: 0, above: 0, at: {} };
      places().forEach(function (m) { P.forEach(function (p) {
        var x = st[m.id][p.id], q = CT.planFor(m.id, p.id), k = x.daysCover < q.safety * 0.5 ? 'below' : (x.daysCover > q.high * 1.15 ? 'above' : 'on'), cash = k === 'above' ? Math.max(0, x.onHand - q.high * q.mu) * E.cogs : 0;
        o[k]++; o.over += cash; if (cash) o.at[m.id] = (o.at[m.id] || 0) + cash; o.rows.push({ m: m, p: p, x: x, k: k, cash: cash, high: q.high });
      }); }); return o;
    });
  }
  function mainCause(why) { return Object.keys(why).sort(function (a, b) { return why[b] - why[a]; })[0]; }
  function carriers(r) {
    var g = {}; due(r).forEach(function (t) { var k = CT.carrierOf(t), x = g[k] || (g[k] = { name: k, n: 0, on: 0, late: 0, days: 0, mode: CT.modeName(t), lost: 0, load: 0, bill: 0 }); x.n++; x.load += t.load; x.bill += t.load * LANE[t.laneId].costPerCase; if (isOn(t)) x.on++; else { x.late++; x.days += Math.max(1, t.lateDays); } });
    // sales lost while one of a carrier's deliveries to that place was overdue
    var late = S.hist.trips.filter(function (t) { return LANE[t.laneId] && t.lateDays > 0; });
    for (var i = r[0]; i <= r[1]; i++) S.hist.days[i - 1].why.forEach(function (w) {
      if (w[3] !== 'late' || !inReg(w[0])) return; var t = late.filter(function (q) { var a = q.milestones.arrived; return q.to === w[0] && a.planned < i && (a.actual === null || a.actual >= i); })[0]; if (t && g[CT.carrierOf(t)]) g[CT.carrierOf(t)].lost += w[2] * price;
    });
    return Object.keys(g).map(function (k) { return g[k]; }).sort(function (a, b) { return a.on / a.n - b.on / b.n; });
  }

  // ---------------------------------------------------------------- the measures. Trends show every full week; the rest follow the period
  var KIND = { line: 'Trend line', bar: 'Columns', stack: 'Stacked columns', hbar: 'Ranked bars', bullet: 'Against target', donut: 'Share ring', heat: 'Heat map', table: 'Table', dev: 'Above and below', pair: 'Side by side' };
  function trend(vals, target, fmt, low) {      // where the figure started, where it ended, and whether that is on target
    var v = vals.filter(function (x) { return x !== null; }), a = v[0], b = v[v.length - 1], good = low ? b <= target : b >= target, now = good ? 'on target' : 'off target';
    if (v.length < 2 || fmt(a) === fmt(b)) return 'Level at ' + fmt(b) + ' over the period, ' + now + '.';
    return ((b > a) !== !!low ? 'Improved' : 'Slipped') + ' from ' + fmt(a) + ' to ' + fmt(b) + ' over the period, ' + (((b > a) !== !!low) === good ? 'and is ' : 'but is ' + (good || (low ? a > target : a < target) ? 'still ' : '')) + now + '.';
  }
  function lines(W, all, one) { return few() ? F.at.map(function (id, i) { return { name: NODE[id].name, color: PAL[i % 6], data: W.map(function (w) { return one(w, id); }) }; }) : [{ name: '', data: W.map(all) }]; }
  function gapNote(rows, fmt, word) { if (rows.length > 1 && fmt(rows[0][1]) === fmt(rows[rows.length - 1][1])) return 'All ' + rows.length + ' are level at ' + fmt(rows[0][1]) + '.'; return rows.length > 1 ? cap(word[0]) + ': ' + rows[0][0] + ' (' + fmt(rows[0][1]) + '). ' + cap(word[1]) + ': ' + rows[rows.length - 1][0] + ' (' + fmt(rows[rows.length - 1][1]) + ').' : ''; }
  var METRICS = {
    otif_week: { name: 'On time in full over time', group: 'Service', kind: 'line', get: function () {
      var W = roll(), v = W.map(function (w) { return sales(w).otif; }), c = sales(range());
      return { roll: rolling(), labels: W.map(wlabel), series: lines(W, function (w) { return sales(w).otif; }, function (w, id) { var a = sales(w).at[id]; return pct(a.full, a.lines); }), fmt: pf, target: 95, cap: 100, head: [pf(sales(range()).otif), 'of daily orders complete, ' + perText()], note: trend(v, 95, pf) + (c.lost > 1000 ? ' Main reason for misses: ' + CAUSE[mainCause(c.why)].toLowerCase() + '.' : '') };
    } },
    lost_cause: { name: 'Why sales were lost', group: 'Service', kind: 'stack', get: function () {
      var W = weeks(), s = sales(range()), k = mainCause(s.why);
      return { labels: W.map(wlabel), series: Object.keys(CAUSE).map(function (c) { return { name: CAUSE[c], color: CCOL[c], data: W.map(function (w) { return sales(w).why[c]; }) }; }), fmt: money, head: [money(s.lost), 'lost, ' + pf(pct(s.lost, s.lost + s.sales)) + ' of demand, ' + perText()],
        note: s.lost < 1000 ? 'Almost nothing was lost in this period.' : Math.round(pct(s.why[k], s.lost)) + '% of it: ' + CAUSE[k].toLowerCase() + '. ' + { late: 'Carriers and customs are the place to start.', spike: 'Better notice of promotions would help most.', low: 'Only S&OP can change planned stock.' }[k] };
    } },
    lost_market: { name: 'Where sales were lost', group: 'Service', kind: 'hbar', get: function () {
      var s = sales(range()), g = {}; Object.keys(s.at).forEach(function (id) { g[id] = s.at[id].lost; }); var x = top(g, lim(7)), t3 = sum(x.slice(0, 3), function (r) { return r[1]; });
      if (!x.length) return { labels: [], series: [], fmt: money, head: ['$0', 'lost, ' + perText()], note: 'No sales were lost here in this period.' };
      return { labels: x.map(function (r) { return NODE[r[0]].name; }), series: [{ name: 'Lost sales', data: x.map(function (r) { return r[1]; }), color: C.bad }], fmt: money, head: [money(x[0][1]), 'lost in ' + NODE[x[0][0]].name + ', ' + perText()],
        note: (x.length > 3 ? 'The top three make up ' + Math.round(pct(t3, s.lost)) + '% of the loss. ' : '') + NODE[x[0][0]].name + ': mostly ' + CAUSE[mainCause(s.at[x[0][0]].why)].toLowerCase() + '.' };
    } },
    fill_heat: { name: 'Fill rate by location', group: 'Service', kind: 'heat', get: function () {
      var W = heatW(), u = unit(W), by = W.map(function (w) { return sales(w).at; }), rows = places().map(function (m) { var a = sum(by, function (b) { return b[m.id].d; }), z = sum(by, function (b) { return b[m.id].s; }); return [m, pct(z, a)]; }).sort(function (a, b) { return a[1] - b[1]; }).slice(0, lim(7));
      var vals = rows.map(function (r) { return by.map(function (b) { return pct(b[r[0].id].s, b[r[0].id].d); }); }), rep = rows.filter(function (r, i) { return vals[i].filter(function (v) { return v < 97; }).length >= 2; });
      return { heat: { rows: rows.map(function (r) { return r[0].name; }), cols: W.map(wlabel), vals: vals, fmt: p0, color: function (v) { return v >= 97 ? TINT.good : (v >= 92 ? TINT.mid : TINT.bad); }, key: [[TINT.good, '97% or more'], [TINT.mid, '92% to 97%'], [TINT.bad, 'Under 92%']] },
        head: [pf(rows[0][1]), rows[0][0].name + ', the lowest, ' + perText()], note: rep.length ? list(rep.slice(0, 3).map(function (r) { return r[0].name; })) + (rep.length > 3 ? ' and ' + (rep.length - 3) + ' more' : '') + ' missed the 97% target ' + (u === 'day' ? 'on two days' : 'in two weeks') + ' or more, so look for a lasting fix.' : 'No place missed the 97% target ' + (u === 'day' ? 'on more than one day.' : 'in more than one week.') };
    } },
    place_score: { name: 'Location scorecard', group: 'Service', kind: 'table', get: function () {
      var r = range(), s = sales(r), l = due(r), h = holding(), rows = places().map(function (m) { var a = s.at[m.id], t = l.filter(function (q) { return q.to === m.id; }), c = costAt(r, [m.id]); return { m: m, otif: pct(a.full, a.lines), fill: pct(a.s, a.d), lost: a.lost, on: t.length ? onPct(t) : null, cts: c.pct, days: c.days, sales: a.s * price }; }).sort(function (x, y) { return y.lost - x.lost || x.otif - y.otif; });
      var show = F.at.length || full ? rows : rows.slice(0, 10), pill = function (x) { return x.otif >= 95 && x.fill >= 97 ? '<span class="pill healthy">On target</span>' : (x.otif >= 90 && x.fill >= 92 ? '<span class="pill excess">Watch</span>' : '<span class="pill low">Act</span>'); }, off = rows.filter(function (x) { return x.otif < 95 || x.fill < 97; }).length;
      return { labels: show.map(function (x) { return x.m.name; }), series: [{ name: 'Lost sales', data: show.map(function (x) { return x.lost; }) }], fmt: money,
        table: { cols: ['Location', 'Sales', 'On time in full', 'Fill rate', 'Lost sales', 'Deliveries on time', 'Cost to serve', 'Days of stock', 'Rating'], right: [1, 2, 3, 4, 5, 6, 7], rows: show.map(function (x) { return ['<b>' + esc(x.m.name) + '</b>', money(x.sales), pf(x.otif), pf(x.fill), x.lost > 500 ? money(x.lost) : '<span class="mut">none</span>', x.on === null ? '<span class="mut">none due</span>' : p0(x.on), pf(x.cts), x.days.toFixed(0), pill(x)]; }) },
        head: [(rows.length - off) + ' of ' + rows.length, 'locations on target for both on time in full and fill rate, ' + perText()], note: off ? list(rows.filter(function (x) { return x.otif < 95 || x.fill < 97; }).slice(0, 3).map(function (x) { return x.m.name; })) + (off > 1 ? ' lose the most among those off target.' : ' is off target.') + (F.at.length || full ? '' : ' Shown: the 10 that lost the most sales; open full screen for all.') : 'Every location here is on target.' };
    } },
    region_otif: { name: 'On time in full, compared', group: 'Service', kind: 'bullet', get: function () {
      var s = sales(range()), g = splits(), v = g.map(function (x) { return pct(sum(x.ids, function (id) { return s.at[id].full; }), sum(x.ids, function (id) { return s.at[id].lines; })); }), o = g.map(function (x, i) { return [x.name, v[i]]; }).sort(function (a, b) { return a[1] - b[1]; });
      return { labels: g.map(function (x) { return x.name; }), series: [{ name: 'On time in full', data: v }], fmt: pf, target: 95, lo: Math.min(85, Math.floor(o[0][1] / 5) * 5), hi: 100, head: [pf(o[0][1]), (g.length > 1 && pf(o[0][1]) === pf(o[g.length - 1][1]) ? 'in every one, ' : o[0][0] + (g.length > 1 ? ', the lowest, ' : ', ')) + perText()], note: gapNote(o, pf, ['lowest', 'highest']) + (o[0][1] >= 95 ? ' All are on target.' : ' Target is 95%.') };
    } },
    sales_plan: { name: 'Demand against plan', group: 'Service', kind: 'line', get: function () {
      var W = weeks(), ids = places().map(function (m) { return m.id; }), v = W.map(function (w) { return planned(w, ids); }), z = planned(range(), ids), d = 100 * (z.d / z.p - 1);
      return { labels: W.map(wlabel), series: [{ name: 'Demand', data: v.map(function (x) { return x.d * price; }) }, { name: 'Plan', color: C.muted, dash: true, data: v.map(function (x) { return x.p * price; }) }], fmt: money, head: [(d > 0 ? '+' : '') + pf(d), 'demand against plan, ' + perText()], note: 'Customers asked for ' + money(z.d * price) + ' against a plan of ' + money(z.p * price) + '. ' + (Math.abs(d) < 5 ? 'The plan is close overall, so losses come from single places, not the total.' : 'The plan is too ' + (d > 0 ? 'low' : 'high') + ' overall; that is a point for S&OP.') };
    } },
    plan_place: { name: 'Where demand is off plan', group: 'Service', kind: 'dev', get: function () {
      var x = places().map(function (m) { var z = planned(range(), [m.id]); return [m.name, 100 * (z.d / z.p - 1)]; }).sort(function (a, b) { return b[1] - a[1]; }), show = x.length > 8 && !full ? x.slice(0, 4).concat(x.slice(-4)) : x, off = x.filter(function (q) { return Math.abs(q[1]) > 20; }).length;
      return { labels: show.map(function (q) { return q[0]; }), series: [{ name: 'Against plan', data: show.map(function (q) { return q[1]; }) }], fmt: function (v) { return (v > 0 ? '+' : '') + v.toFixed(0) + '%'; }, head: [off + ' of ' + x.length, 'locations more than 20% off plan, ' + perText()], note: (function () {
        var a = x[0], b = x[x.length - 1], n = function (q) { return q[0] + ' (' + (q[1] > 0 ? '+' : '') + q[1].toFixed(0) + '%)'; };
        return (x.length === 1 ? a[0] + ' runs ' + Math.abs(a[1]).toFixed(0) + '% ' + (a[1] > 0 ? 'above' : 'below') + ' plan.' : (b[1] > 0 ? 'All are above plan, ' + n(a) + ' the most.' : (a[1] < 0 ? 'All are below plan, ' + n(b) + ' the most.' : 'Furthest above plan: ' + n(a) + '. Furthest below: ' + n(b) + '.'))) + (span() < 14 ? ' Small places swing a lot over a few days.' : '');
      })() };
    } },
    lost_product: { name: 'Lost sales by product group', group: 'Service', kind: 'donut', get: function () {
      var s = sales(range()), x = P.map(function (p) { return [p.name, s.prod[p.id].lost, s.prod[p.id].s]; }).filter(function (q) { return q[1] > 0; }).sort(function (a, b) { return b[1] - a[1]; }); if (!x.length) return { labels: [], series: [], fmt: money, head: ['$0', 'lost, ' + perText()], note: 'No sales were lost here in this period.' };
      var a = pct(x[0][1], s.lost), b = pct(x[0][2], s.s); return { labels: x.map(function (q) { return q[0]; }), series: [{ name: 'Lost sales', data: x.map(function (q) { return q[1]; }) }], fmt: money, center: money(s.lost), head: [money(s.lost), 'lost, ' + perText() + ', about ' + money(s.lost * E.margin) + ' of profit'], note: x[0][0] + ' are ' + p0(a) + ' of the loss and ' + p0(b) + ' of sales' + (a > b + 8 ? ', so they are short more often than they should be.' : (a < b - 8 ? ', so they are better protected than the rest.' : ', about their fair share.')) };
    } },
    short_len: { name: 'How long shortages last', group: 'Service', kind: 'bar', get: function () {
      var x = spells(range()), d = [0, 0, 0, 0]; x.forEach(function (q) { d[q.n === 1 ? 0 : (q.n <= 3 ? 1 : (q.n <= 6 ? 2 : 3))]++; }); var big = x.slice().sort(function (a, b) { return b.n - a.n; })[0];
      if (!x.length) return { labels: [], series: [], fmt: n0, head: [0, 'shortages, ' + perText()], note: 'No product ran short here in this period.' };
      return { labels: ['1 day', '2 to 3', '4 to 6', '7 or more'], series: [{ name: '', data: d, color: C.bad }], fmt: n0, head: [(sum(x, function (q) { return q.n; }) / x.length).toFixed(1) + ' days', 'average length of ' + many(x.length, 'shortage') + ', ' + perText()], note: 'The longest was ' + many(big.n, 'day') + ', in ' + big.m.name + '. ' + (d[2] + d[3] ? (d[2] + d[3]) + ' lasted 4 days or more.' : 'None lasted 4 days or more.') };
    } },
    fill_week: { name: 'Fill rate over time', group: 'Service', kind: 'line', get: function () {
      var W = roll(), v = W.map(function (w) { return sales(w).fill; });
      return { roll: rolling(), labels: W.map(wlabel), series: lines(W, function (w) { return sales(w).fill; }, function (w, id) { var a = sales(w).at[id]; return pct(a.s, a.d); }), fmt: pf, target: 97, cap: 100, head: [pf(sales(range()).fill), 'of demand filled, ' + perText()], note: trend(v, 97, pf) };
    } },
    fill_group: { name: 'Fill rate by product group', group: 'Service', kind: 'bullet', get: function () {
      var x = sales(range()).prod, data = P.map(function (p) { return pct(x[p.id].s, x[p.id].d); }), lo = data.indexOf(Math.min.apply(null, data));
      return { labels: P.map(function (p) { return p.name; }), series: [{ name: 'Fill rate', data: data }], fmt: pf, target: 97, lo: 85, hi: 100, head: [pf(data[lo]), (pf(data[lo]) === pf(Math.max.apply(null, data)) ? 'in every group, ' : P[lo].name.toLowerCase() + ', the weakest group, ') + perText()], note: data[lo] < 97 ? P[lo].name + ' are ' + pts(97 - data[lo]) + ' under target.' : 'Every group is on target.' };
    } },
    sales_week: { name: 'Sales over time', group: 'Service', kind: 'bar', get: function () {
      var W = weeks(), v = W.map(function (w) { return sales(w).sales; });
      return { labels: W.map(wlabel), series: few() ? lines(W, null, function (w, id) { return sales(w).at[id].s * price; }) : [{ name: '', data: v }], fmt: money, head: [money(sales(range()).sales), 'of sales, ' + perText()], note: (function () { var b = before(); if (!b) return 'There is no earlier period of this length to compare with.'; var c = 100 * (sales(range()).sales / sales(b).sales - 1); return (c >= 0 ? 'Up ' : 'Down ') + pf(Math.abs(c)) + ' on the ' + span() + ' days before.'; })() };
    } },
    // ---- transport
    ontime_week: { name: 'On-time delivery over time', group: 'Transport', kind: 'line', get: function () {
      var W = roll(), sides = ['Road', 'Sea'].filter(function (k) { return places().some(function (m) { return !!m.road === (k === 'Road'); }); }), all = due(range()), ser = sides.map(function (k, i) { return { name: sides.length > 1 ? k : '', color: k === 'Sea' ? PAL[5] : PAL[0], data: W.map(function (w) { var l = due(w).filter(function (t) { return side(t) === k; }); return l.length ? onPct(l) : null; }) }; });
      var g = sides.map(function (k) { return k.toLowerCase() + ' ' + p0(onPct(all.filter(function (t) { return side(t) === k; }))); });
      return { roll: rolling(), labels: W.map(wlabel), series: ser, fmt: p0, target: 90, cap: 100, head: [p0(onPct(all)), 'of ' + many(all.length, 'delivery').replace('deliverys', 'deliveries') + ' on time, ' + perText()], note: 'In this period: ' + list(g) + '. ' + (onPct(all) < 90 ? 'The target is 90%.' : 'That is on target.') };
    } },
    delay_stage: { name: 'Where late deliveries lose time', group: 'Transport', kind: 'hbar', get: function () {
      var o = stages(due(range())), rows = [['On the road', o.Road[0]], ['Sailing and port', o.Sea[0]], ['Customs', o.Sea[1]]].filter(function (r) { return r[1] > 0; }).sort(function (a, b) { return b[1] - a[1]; }), all = sum(rows, function (r) { return r[1]; }), sea = o.Sea[0] + o.Sea[1];
      return { labels: rows.map(function (r) { return r[0]; }), series: [{ name: 'Days lost', data: rows.map(function (r) { return r[1]; }), color: C.warn }], fmt: function (v) { return many(Math.round(v), 'day'); }, head: [many(all, 'day'), 'lost by late deliveries, ' + perText()],
        note: !all ? 'No delivery was late.' : (sea ? 'Customs takes ' + Math.round(pct(o.Sea[1], sea)) + '% of the time lost at sea. ' + (o.Sea[1] >= 0.4 * sea ? 'Clearing papers before arrival would help more than faster vessels.' : 'Most of it is lost before customs.') : 'All of it is lost on the road; loading left on time.') };
    } },
    carrier_score: { name: 'Carrier scorecard', group: 'Transport', kind: 'table', get: function () {
      var x = carriers(range()), pill = function (v) { return v >= 90 ? '<span class="pill healthy">On target</span>' : (v >= 80 ? '<span class="pill excess">Watch</span>' : '<span class="pill low">Review</span>'); }, big = x.slice().sort(function (a, b) { return b.lost - a.lost; })[0], on = function (c) { return pct(c.on, c.n); };
      if (!x.length) return { labels: [], series: [], fmt: p0, table: { cols: ['Carrier'], rows: [] }, head: ['None', 'no deliveries in this period'], note: 'Choose a longer period.' };
      return { labels: x.map(function (r) { return r.name; }), series: [{ name: 'On time', data: x.map(on) }], fmt: p0,
        table: { cols: ['Carrier', 'Type', 'Deliveries', 'On time', 'Average delay when late', 'Freight bill', 'Cost per case', 'Sales lost while late', 'Rating'], right: [2, 3, 4, 5, 6, 7], rows: x.map(function (r) { return ['<b>' + esc(r.name) + '</b>', r.mode, r.n, p0(on(r)), r.late ? (r.days / r.late).toFixed(1) + ' days' : '<span class="mut">none</span>', money(r.bill), '$' + (r.bill / r.load).toFixed(2), r.lost > 500 ? money(r.lost) : '<span class="mut">none</span>', pill(on(r))]; }) },
        head: [p0(on(x[0])), x[0].name + ', the lowest, ' + perText()], note: (big.lost > 500 ? big.name + '\'s late deliveries cost the most: ' + money(big.lost) + ' of sales.' : 'No sales were lost because of a late carrier.') + (x[0].n < 10 ? ' ' + x[0].name + ' made only ' + many(x[0].n, 'delivery').replace('deliverys', 'deliveries') + ', so read its rate with care.' : '') };
    } },
    load_mode: { name: 'How full the vehicles run', group: 'Transport', kind: 'bullet', get: function () {
      var g = {}; due(range()).forEach(function (t) { var k = CT.modeName(t); g[k] = g[k] || [0, 0]; g[k][0]++; g[k][1] += t.loadPct; });
      var ks = Object.keys(g), data = ks.map(function (k) { return g[k][1] / g[k][0]; }), lo = data.indexOf(Math.min.apply(null, data)), tr = g.Truck;
      if (!ks.length) return { labels: [], series: [], fmt: p0, head: ['None', 'no deliveries in this period'], note: 'Choose a longer period.' };
      return { labels: ks.map(function (l) { return l === 'Truck' ? 'Trucks' : l + ' containers'; }), series: [{ name: 'Average load', data: data }], fmt: p0, target: 85, lo: 50, hi: 100, head: [p0(data[lo]), 'average load on ' + ks[lo].toLowerCase() + 's, ' + perText()], note: tr && data[ks.indexOf('Truck')] < 85 ? Math.round((1 - data[ks.indexOf('Truck')] / 100) * tr[0]) + ' of ' + tr[0] + ' truckloads were empty space. Sharing trucks between cities on the same road would fill part of it.' : 'Every vehicle type is above the 85% target.' };
    } },
    cost_week: { name: 'Cost to serve over time', group: 'Transport', kind: 'stack', get: function () {
      var W = roll(), c = W.map(cost), sh = function (k) { return W.map(function (w, i) { return pct(k(c[i]), sales(w).sales); }); }, now = cost(range()), v = c.map(function (x) { return x.pct; });
      return { roll: rolling(), labels: W.map(wlabel), series: [{ name: 'Freight and fees', data: sh(function (x) { return x.freight + x.fees; }) }, { name: 'Holding stock', data: sh(function (x) { return x.holding; }), color: PAL[5] }].concat(!F.at.length ? [{ name: 'Expedites and write-offs', data: sh(function (x) { return x.extra; }), color: PAL[2] }] : []), fmt: pf, head: [pf(now.pct), 'of sales, ' + perText() + ', target 7.5%'], note: trend(v, 7.5, pf, true) + ' Freight is ' + Math.round(pct(now.freight + now.fees, now.total)) + '% of the cost and counts on the day an order is placed.' };
    } },
    cost_place: { name: 'Cost to serve by location', group: 'Transport', kind: 'hbar', get: function () {
      var r = range(), s = sales(r), x = places().filter(function (m) { return s.at[m.id].s > 0; }).map(function (m) { return [m.name, costAt(r, [m.id]).pct]; }).sort(function (a, b) { return b[1] - a[1]; }), over = x.filter(function (q) { return q[1] > 7.5; }).length;
      return { labels: x.slice(0, lim(7)).map(function (q) { return q[0]; }), series: [{ name: 'Cost to serve', data: x.slice(0, lim(7)).map(function (q) { return q[1]; }), color: PAL[5] }], fmt: pf, head: [over + ' of ' + x.length, 'locations cost more than 7.5% of their sales, ' + perText()], note: gapNote(x, pf, ['dearest', 'cheapest']) + (span() < 28 ? ' Places that order monthly look dear when an order falls in the period, so check 30 days.' : '') };
    } },
    load_week: { name: 'Truck fill over time', group: 'Transport', kind: 'line', get: function () {
      var W = roll(), tr = function (w, id) { return due(w).filter(function (t) { return t.mode === 'road' && (!id || t.to === id); }); }, av = function (l) { return l.length ? sum(l, function (t) { return t.loadPct; }) / l.length : null; }, all = tr(range());
      if (!all.length) return { labels: [], series: [], fmt: p0, head: ['None', 'no truck deliveries here'], note: 'Islands are supplied by sea.' };
      var ser = lines(W, function (w) { return av(tr(w)); }, function (w, id) { return av(tr(w, id)); }).filter(function (q) { return q.data.some(function (v) { return v !== null; }); }), v = W.map(function (w) { return av(tr(w)); });
      return { roll: rolling(), labels: W.map(wlabel), series: ser, fmt: p0, target: 85, cap: 100, head: [p0(av(all)), 'average load of ' + many(all.length, 'truck') + ', ' + perText()], note: trend(v, 85, p0) };
    } },
    co2_week: { name: 'Carbon from freight', group: 'Transport', kind: 'bar', get: function () {
      var W = weeks(), v = W.map(carbon), all = carbon(range()), s = sales(range()), t1 = function (x) { return x >= 10 ? num(x) + ' t' : x.toFixed(1) + ' t'; }, road = sum(S.hist.trips.filter(function (t) { return t.mode === 'road' && t.orderDay >= range()[0] && t.orderDay <= range()[1] && inReg(t.to); }), function (t) { return tkm(t) * E.co2.road / 1000; });
      return { labels: W.map(wlabel), series: [{ name: '', data: v, color: '#5b8c5a' }], fmt: t1, head: [t1(all), 'of CO₂, ' + perText() + ', ' + (1000 * all / (s.s || 1)).toFixed(2) + ' kg a case sold'], note: all ? 'Trucks make ' + p0(pct(road, all)) + ' of it. Counted on the day an order is placed, with standard factors for each type of transport.' : 'No freight was ordered in this period.' };
    } },
    late_dest: { name: 'Places with the most late deliveries', group: 'Transport', kind: 'hbar', get: function () {
      var g = {}, n = {}, l = due(range()); l.forEach(function (t) { n[t.to] = (n[t.to] || 0) + 1; if (!isOn(t)) g[t.to] = (g[t.to] || 0) + 1; }); var x = top(g, lim(7));
      if (!x.length) return { labels: [], series: [], fmt: n0, head: [0, 'late deliveries, ' + perText()], note: 'No late deliveries.' };
      return { labels: x.map(function (r) { return NODE[r[0]].name; }), series: [{ name: 'Late deliveries', data: x.map(function (r) { return r[1]; }), color: C.warn }], fmt: n0, head: [sum(Object.keys(g), function (k) { return g[k]; }), 'late deliveries, ' + perText()], note: NODE[x[0][0]].name + ' has the most: ' + x[0][1] + ' of its ' + many(n[x[0][0]], 'delivery').replace('deliverys', 'deliveries') + ' (' + p0(pct(x[0][1], n[x[0][0]])) + '), against ' + p0(100 - onPct(l)) + ' overall.' };
    } },
    delay_dist: { name: 'How late the late deliveries are', group: 'Transport', kind: 'bar', get: function () {
      var l = due(range()).filter(function (t) { return !isOn(t); }), d = [0, 0, 0]; l.forEach(function (t) { d[Math.min(3, Math.max(1, t.lateDays)) - 1]++; });
      return { labels: ['1 day', '2 days', '3 or more'], series: [{ name: '', data: d, color: C.warn }], fmt: n0, head: [l.length, 'late deliveries, ' + perText()], note: l.length ? p0(pct(d[0], l.length)) + ' of them are one day late; ' + (d[1] + d[2]) + ' are later than that.' : 'No late deliveries.' };
    } },
    freight_mode: { name: 'Freight spend by type of transport', group: 'Transport', kind: 'donut', get: function () {
      var g = {}, r = range(), s = sales(r); S.hist.trips.forEach(function (t) { var l = LANE[t.laneId]; if (!l || t.orderDay < r[0] || t.orderDay > r[1] || !inReg(t.to)) return; var k = t.mode === 'road' ? 'Trucks' : (t.kind === 'ocean' ? 'Ocean vessels' : 'Feeder vessels'); g[k] = (g[k] || 0) + t.load * l.costPerCase; });
      var x = top(g, 4), all = sum(x, function (q) { return q[1]; }) || 1; if (!x.length) return { labels: [], series: [], fmt: money, head: ['$0', 'freight ordered'], note: 'No orders in this period.' };
      return { labels: x.map(function (q) { return q[0]; }), series: [{ name: 'Freight', data: x.map(function (q) { return q[1]; }) }], fmt: money, center: money(all), head: [money(all), 'of freight ordered, ' + perText()], note: x[0][0] + ' take ' + Math.round(pct(x[0][1], all)) + '% of it. That is $' + (all / (s.s || 1)).toFixed(2) + ' for each case sold.' };
    } },
    // ---- inventory
    stock_plan: { name: 'Stock against plan', group: 'Inventory', kind: 'stack', get: function () {
      var h = holding(), rs = splits().map(function (g) { return [g.ids, g.name]; }), n = function (k) { return rs.map(function (r) { return h.rows.filter(function (x) { return x.k === k && r[0].indexOf(x.m.id) >= 0; }).length; }); };
      var total = h.rows.length;
      return { labels: rs.map(function (r) { return r[1]; }), series: [{ name: 'Below plan', data: n('below'), color: C.bad }, { name: 'On plan', data: n('on'), color: C.ok }, { name: 'Above plan', data: n('above'), color: '#e8a13a' }], fmt: n0, head: [h.on + ' of ' + total, 'stock positions are on plan today'], note: h.below + ' positions are below plan and ' + h.above + ' above. ' + (h.below && h.above ? 'Some positions run short while others hold too much.' : 'The two do not occur together here.') };
    } },
    excess: { name: 'Cash tied up above plan', group: 'Inventory', kind: 'hbar', get: function () {
      var h = holding(), x = top(h.at, lim(7)); if (!x.length) return { labels: [], series: [], fmt: money, head: ['$0', 'above plan today'], note: 'No place holds more than planned.' };
      return { labels: x.map(function (r) { return NODE[r[0]].name; }), series: [{ name: 'Above plan', data: x.map(function (r) { return r[1]; }), color: '#e8a13a' }], fmt: money, head: [money(h.over), 'of stock above plan today, at cost'], note: NODE[x[0][0]].name + ' holds the most. Holding all of this costs about ' + money(h.over * E.carry / 12) + ' a month.' };
    } },
    cash_week: { name: 'Cash in stock over time', group: 'Inventory', kind: 'stack', get: function () {
      var W = weeks(), len = function (w) { return w[1] - w[0] + 1; }, a = W.map(function (w) { return cost(w).shelf * E.cogs / len(w); }), b = W.map(function (w, i) { return cost(w).units * E.cogs / len(w) - a[i]; }), n = W.length - 1, z = a[n] + b[n], y = a[0] + b[0];
      return { labels: W.map(wlabel), series: [{ name: 'In stock', data: a }, { name: 'On the way', data: b, color: PAL[5] }], fmt: money, head: [money(z), 'at cost, ' + (unit(W) === 'day' ? 'on ' : 'average for the week to ') + wlabel(W[n])], note: (Math.abs(z / y - 1) < 0.02 ? 'About level over the period.' : (z > y ? 'Up ' : 'Down ') + money(Math.abs(z - y)) + ' over the period.') + ' ' + p0(pct(b[n], z)) + ' of it is on the way.' };
    } },
    turns_place: { name: 'Stock turns a year, slowest locations', group: 'Inventory', kind: 'hbar', get: function () {
      var r = range(), x = places().map(function (m) { return [m.name, costAt(r, [m.id]).turns]; }).filter(function (q) { return q[1] > 0; }).sort(function (a, b) { return a[1] - b[1]; }), all = cost(r).turns, t1 = function (v) { return v.toFixed(1); };
      return { labels: x.slice(0, lim(7)).map(function (q) { return q[0]; }), series: [{ name: 'Turns a year', data: x.slice(0, lim(7)).map(function (q) { return q[1]; }), color: PAL[0] }], fmt: t1, head: [t1(all), 'turns a year, at the pace of ' + (custom ? '' : 'the ') + perText()], note: gapNote(x, t1, ['slowest', 'fastest']) + ' Slow turns mean cash and shelf life at risk.' };
    } },
    risk_place: { name: 'Sales at risk, next 4 weeks', group: 'Inventory', kind: 'hbar', get: function () {
      var g = {}; CT.live.stockIssues().forEach(function (i) { if (i.value > 0 && NODE[i.node].type === 'market' && inReg(i.node)) g[i.node] = (g[i.node] || 0) + i.value; }); var x = top(g, lim(7)), all = sum(Object.keys(g), function (k) { return g[k]; });
      if (!x.length) return { labels: [], series: [], fmt: money, head: ['$0', 'at risk'], note: 'No location here is expected to run out.' };
      return { labels: x.map(function (q) { return NODE[q[0]].name; }), series: [{ name: 'At risk', data: x.map(function (q) { return q[1]; }), color: C.bad }], fmt: money, head: [money(all), 'of sales at risk if nothing is done'], note: NODE[x[0][0]].name + ' is ' + p0(pct(x[0][1], all)) + ' of it. Inventory (S&OE) has the fixes.' };
    } },
    mix_share: { name: 'Share of stock against share of sales', group: 'Inventory', kind: 'pair', get: function () {
      var st = S.hist.days[T - 1].stock, s = sales(range()), q = P.map(function (p) { return sum(places(), function (m) { return st[m.id][p.id].onHand; }); }), all = sum(q), a = q.map(function (v) { return pct(v, all); }), b = P.map(function (p) { return pct(s.prod[p.id].s, s.s); }), g = a.map(function (v, i) { return v - b[i]; }), k = g.indexOf(Math.max.apply(null, g));
      return { labels: P.map(function (p) { return p.name; }), series: [{ name: 'Share of stock', data: a, color: '#e8a13a' }, { name: 'Share of sales', data: b, color: PAL[0] }], fmt: p0, head: [p0(a[k]) + ' against ' + p0(b[k]), P[k].name.toLowerCase() + ': share of stock against sales'], note: P[k].name + ' take ' + Math.round(g[k]) + ' points more of the stock than of the sales. ' + (g[k] > 5 ? 'That is where stock can come down first.' : 'The mix is in balance.') };
    } },
    dos_place: { name: 'Days of stock by location', group: 'Inventory', kind: 'hbar', get: function () {
      var r = range(), x = places().map(function (m) { return [m.name, costAt(r, [m.id]).days]; }).sort(function (a, b) { return b[1] - a[1]; }), d0 = function (v) { return v.toFixed(0) + ' d'; };
      return { labels: x.slice(0, lim(7)).map(function (q) { return q[0]; }), series: [{ name: 'Days', data: x.slice(0, lim(7)).map(function (q) { return q[1]; }) }], fmt: d0, head: [d0(x[0][1]), 'in ' + x[0][0] + ', the most, ' + perText()], note: gapNote(x, d0, ['highest', 'lowest']) + ' On shelves and on the way.' };
    } },
    cover_heat: { name: 'Days of stock, tightest places', group: 'Inventory', kind: 'heat', get: function () {
      var st = S.hist.days[T - 1].stock, rows = places().map(function (m) { var v = P.map(function (p) { return st[m.id][p.id].daysCover; }); return [m.name, v, Math.min.apply(null, v)]; }).sort(function (a, b) { return a[2] - b[2]; }).slice(0, lim(7)), low = holding().rows.filter(function (r) { return r.x.daysCover < 3; });
      var isl = low.filter(function (r) { return !r.m.road; }).length;
      return { heat: { rows: rows.map(function (r) { return r[0]; }), cols: P.map(function (p) { return p.name; }), vals: rows.map(function (r) { return r[1]; }), fmt: function (v) { return v.toFixed(0) + ' d'; }, color: function (v) { return v < 3 ? TINT.bad : (v < 7 ? TINT.mid : TINT.good); }, key: [[TINT.bad, 'Under 3 days'], [TINT.mid, '3 to 7 days'], [TINT.good, '7 days or more']] },
        head: [low.length, 'positions under 3 days of stock today'], note: !low.length ? 'No position is under 3 days.' : (isl ? isl + ' of them ' + (isl > 1 ? 'are' : 'is') + ' on islands, where the next vessel is days away.' : '') + (low.length - isl ? (isl ? ' ' : '') + (low.length - isl) + ' in cities that get a truck every one to three days, where little stock is normal.' : '') };
    } },
    dos_day: { name: 'Days of stock over time', group: 'Inventory', kind: 'line', get: function () {
      var labels = [], v = [], i; for (i = range()[0]; i <= range()[1]; i++) { labels.push(wlabel([0, i])); v.push(cost([Math.max(1, i - 6), i]).days); }
      var a = v[v.length - 1], b = v[0]; return { roll: true, labels: labels, series: [{ name: '', data: v }], fmt: n0, target: F.at.length ? undefined : 30, head: [a.toFixed(0) + ' days', 'of stock, on shelves and on the way, ' + (custom ? 'to ' + wlabel(range()) : 'now')], note: 'Stock is ' + (Math.abs(a - b) < 1 ? 'about level' : many(Math.round(Math.abs(a - b)), 'day') + ' ' + (a > b ? 'higher' : 'lower')) + ' over the period.' + (F.at.length ? '' : ' The target is 30 days or fewer.') };
    } },
    stock_where: { name: 'Where the stock sits today', group: 'Inventory', kind: 'donut', get: function () {
      var st = S.hist.days[T - 1].stock, g = {}; Object.keys(st).forEach(function (id) { if (!inReg(id)) return; var n = NODE[id], k = n.type === 'hub' ? 'Hubs' : (n.road ? 'Cities' : 'Islands'); P.forEach(function (p) { g[k] = (g[k] || 0) + st[id][p.id].onHand * E.cogs; g['On the way'] = (g['On the way'] || 0) + st[id][p.id].inTransit * E.cogs; }); });
      var x = top(g, 4), all = sum(x, function (q) { return q[1]; }) || 1; return { labels: x.map(function (q) { return q[0]; }), series: [{ name: 'Stock value', data: x.map(function (q) { return q[1]; }) }], fmt: money, center: money(all), head: [money(all), 'of stock at cost'], note: Math.round(pct(g['On the way'] || 0, all)) + '% of it is on the way and cannot be sold yet.' };
    } },
    cover_dist: { name: 'How many days each position holds', group: 'Inventory', kind: 'bar', get: function () {
      var ed = [5, 10, 20, 30, 45], lab = ['Under 5', '5 to 10', '10 to 20', '20 to 30', '30 to 45', 'Over 45'], d = [0, 0, 0, 0, 0, 0], h = holding().rows; h.forEach(function (r) { var b = 0; while (b < 5 && r.x.daysCover >= ed[b]) b++; d[b]++; });
      return { labels: lab, series: [{ name: '', data: d }], fmt: n0, head: [d[4] + d[5], 'of ' + h.length + ' positions hold over 30 days'], note: d[0] + ' positions are under 5 days while ' + (d[4] + d[5]) + ' hold over 30.' };
    } }
  };

  // ---------------------------------------------------------------- dashboards
  var TEMPLATES = {
    service: { name: 'Service', tiles: ['otif_week', 'lost_cause', '*place_score', 'lost_market', 'fill_heat', 'sales_plan', 'plan_place', 'region_otif', 'fill_group', 'lost_product', 'short_len'] },
    transport: { name: 'Transport', tiles: ['ontime_week', 'cost_week', '*carrier_score', 'delay_stage', 'late_dest', 'load_week', 'load_mode', 'freight_mode', 'cost_place', 'delay_dist', 'co2_week'] },
    inventory: { name: 'Inventory', tiles: ['cash_week', 'dos_day', 'stock_plan', 'excess', 'risk_place', 'cover_heat', 'turns_place', 'mix_share', 'stock_where', 'cover_dist'] },
    blank: { name: 'New dashboard', tiles: [] }
  };
  function uid() { return 'd' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36); }
  function fromTemplate(k, name) { return { id: uid() + k, name: name || TEMPLATES[k].name, tiles: TEMPLATES[k].tiles.map(function (m) { return { m: m.replace('*', ''), v: 'chart', w: m.charAt(0) === '*' ? 2 : 1 }; }) }; }
  var dash = CT.load('dash5', null) || { cur: null, list: [fromTemplate('service'), fromTemplate('transport'), fromTemplate('inventory')] }, editing = false, fresh = null, said = '';
  dash.list.forEach(function (d) { d.tiles = d.tiles.filter(function (t) { return METRICS[t.m]; }); });
  function curDash() { for (var i = 0; i < dash.list.length; i++) if (dash.list[i].id === dash.cur) return dash.list[i]; return null; }
  if (!dash.cur || !curDash()) dash.cur = dash.list[0].id;
  function saveDash() { CT.save('dash5', dash); CT.save('ana2', F); }
  function sel(attrs, opts, cur, dis) { return '<select ' + attrs + (dis || '') + '>' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (String(o[0]) === String(cur) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>'; }

  // charts are drawn at the width they are shown, so their text is the same size as the text around them
  var size = { half: 500, full: 1000 }, lastW = 0;
  function measure(main) { var w = main.clientWidth - parseFloat(getComputedStyle(main).paddingLeft) - parseFloat(getComputedStyle(main).paddingRight); lastW = main.clientWidth; size.full = Math.max(260, w - 34); size.half = window.innerWidth > 820 ? Math.max(260, (w - 14) / 2 - 34) : size.full; }
  function chartHtml(kind, d, wide) {
    var o = { fmt: d.fmt, nice: true, cap: d.cap }; o.w = Math.round(wide ? size.full : size.half); if (full) { o.w = Math.max(320, window.innerWidth - 58); o.h = Math.max(260, Math.round(window.innerHeight * 0.5)); } if (d.target !== undefined) { o.target = d.target; o.targetLabel = 'target ' + d.fmt(d.target); }
    if (kind === 'heat') return heat(d.heat);
    if (kind === 'table') return tbl(d.table);
    if (!d.labels.length) return '<p class="mut">Nothing to show for this period and these locations.</p>';
    if (kind === 'line') return CT.lineChart(d.labels, d.series, o);
    if (kind === 'bar') return stack(d.labels, d.series, o);
    if (kind === 'stack') return stack(d.labels, d.series, o);
    if (kind === 'hbar') return hbar(d.labels, d.series[0].data, { w: o.w, fmt: d.fmt, color: d.series[0].color });
    if (kind === 'dev') return devbar(d.labels, d.series[0].data, { w: o.w, fmt: d.fmt });
    if (kind === 'pair') return CT.barChart(d.labels, d.series, o);
    if (kind === 'bullet') return bullet(d.labels, d.series[0].data, { w: o.w, fmt: d.fmt, target: d.target, lo: d.lo, hi: d.hi });
    return donut(d.labels, d.series[0].data, { w: full ? 720 : o.w, fmt: d.fmt, center: d.center });
  }
  function rollNote(d) { return d.roll && d.labels.length ? '<p class="mut rolln">Each point covers up to 7 days, ending on that date.</p>' : ''; }
  // ---- one chart over the whole window, with more rows and the figures under it
  function openFull(m) {
    var D = curDash(), ids = D.tiles.map(function (t) { return t.m; }), box = document.createElement('div'), back = document.activeElement;
    box.id = 'anfull'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); document.body.appendChild(box); document.body.style.overflow = 'hidden';
    var draw = function () {
      full = true; var M = METRICS[m], d = M.get(), flat = M.kind === 'heat' || M.kind === 'table', i = ids.indexOf(m), html = chartHtml(M.kind, d, true) + rollNote(d); full = false;
      box.setAttribute('aria-label', M.name);
      box.innerHTML = '<div class="fhead"><div><h2>' + esc(M.name) + '</h2><span class="mut">' + esc(cap(regName()) + ', ' + dates(range())) + '</span></div><div class="tools"><button class="ghost small" data-go="-1"' + (i <= 0 ? ' disabled' : '') + '>&larr; Previous</button><span class="mut">' + (i + 1) + ' of ' + ids.length + '</span><button class="ghost small" data-go="1"' + (i >= ids.length - 1 ? ' disabled' : '') + '>Next &rarr;</button><button class="primary small" data-shut="1">Close</button></div></div>' +
        '<div class="fbody"><div class="headline"><b>' + d.head[0] + '</b><span>' + esc(d.head[1]) + '</span></div><div class="fchart ' + M.kind + '">' + html + '</div><div class="why"><span class="src">AI insight</span>' + esc(d.note) + '</div>' + (flat || !d.labels.length ? '' : '<h3>Figures</h3>' + CT.dataTable(d.labels, d.series.map(function (x) { return x.name ? x : Object.assign({}, x, { name: M.name }); }), { fmt: d.fmt })) + '</div>';
    };
    var go = function (n) { var i = ids.indexOf(m) + n; if (i < 0 || i >= ids.length) return; m = ids[i]; draw(); box.querySelector('.fbody').scrollTop = 0; box.querySelector('[data-shut]').focus(); };
    var keys = function (e) {
      if (!document.body.contains(box)) { document.removeEventListener('keydown', keys); return; }
      if (e.key === 'Escape') shut(); else if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'Tab') { var f = [].slice.call(box.querySelectorAll('button:not(:disabled)')), k = f.indexOf(document.activeElement); e.preventDefault(); f[(k + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); }
    };
    var shut = function () { document.removeEventListener('keydown', keys); box.remove(); document.body.style.overflow = ''; if (back && document.body.contains(back)) back.focus(); };
    box.onclick = function (e) { var g = e.target.getAttribute('data-go'); if (g) go(+g); else if (e.target.getAttribute('data-shut')) shut(); };
    document.addEventListener('keydown', keys); draw(); box.querySelector('[data-shut]').focus();
  }
  function cap(x) { return x.charAt(0).toUpperCase() + x.slice(1); }
  function tileHtml(t, i, n) {
    var M = METRICS[t.m], d = M.get(), g = CT.guard('edit.dashboards'), flat = M.kind === 'heat' || M.kind === 'table', view = t.v === 'table' && flat ? 'chart' : t.v, body;
    if (view === 'number') body = '<div class="bignum">' + d.head[0] + '</div><div class="mut">' + esc(d.head[1]) + '</div>';
    else body = '<div class="headline"><b>' + d.head[0] + '</b><span>' + esc(d.head[1]) + '</span></div>' + (view === 'table' ? CT.dataTable(d.labels, d.series, { fmt: d.fmt }) : chartHtml(M.kind, d, t.w === 2) + rollNote(d));
    var views = [['chart', KIND[M.kind]]]; if (!flat) views.push(['table', 'Table']); views.push(['number', 'Single number']);
    return '<section class="card dtile w' + t.w + (fresh === t.m ? ' fresh' : '') + '" data-tile="' + t.m + '"><div class="chead"><h2>' + esc(M.name) + '</h2><button class="xpand" data-full="' + t.m + '" aria-label="Open ' + esc(M.name) + ' full screen" title="Full screen"><svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 2H2v4M10 2h4v4M6 14H2v-4M10 14h4v-4"/></svg></button>' + (editing ? '<div class="tools">' + sel('data-tv="' + i + '" aria-label="Show as"', views, view, g) +
      '<button class="ghost small" data-tm="w:' + i + '"' + g + '>' + (t.w === 2 ? 'Half' : 'Wide') + '</button><button class="ghost small" data-tm="l:' + i + '"' + (i === 0 ? ' disabled' : g) + ' aria-label="Move earlier">&larr;</button><button class="ghost small" data-tm="r:' + i + '"' + (i === n - 1 ? ' disabled' : g) + ' aria-label="Move later">&rarr;</button><button class="ghost small" data-tm="x:' + i + '"' + g + ' aria-label="Remove ' + esc(M.name) + '">&times;</button></div>' : '') + '</div>' +
      body + '<div class="why"><span class="src">AI insight</span>' + esc(d.note) + '</div></section>';
  }
  function editHtml(D) {
    var g = CT.guard('edit.dashboards');
    var pick = '<select id="am" aria-label="Chart to add"' + g + '>' + ['Service', 'Transport', 'Inventory'].map(function (gr) { return '<optgroup label="' + gr + '">' + Object.keys(METRICS).filter(function (k) { return METRICS[k].group === gr; }).map(function (k) { return '<option value="' + k + '">' + esc(METRICS[k].name) + '</option>'; }).join('') + '</optgroup>'; }).join('') + '</select>';
    return '<section class="card slim"><div class="dbar"><div class="tools"><b>Add a chart</b>' + pick + '<button class="primary small" data-da="add"' + g + '>Add</button></div><div class="tools"><b>New dashboard</b><input type="text" id="dname" placeholder="Name" aria-label="Name of the new dashboard"' + g + '>' + sel('id="dtpl" aria-label="Start from"', [['blank', 'Start blank'], ['service', 'Copy Service'], ['transport', 'Copy Transport'], ['inventory', 'Copy Inventory']], 'blank', g) + '<button class="ghost small" data-da="new"' + g + '>Create</button><button class="ghost small" data-da="del"' + (dash.list.length < 2 ? ' disabled' : g) + '>Delete ' + esc(D.name) + '</button></div></div></section>';
  }
  // ---- "show late deliveries by carrier": finds the measure, the region and the period in plain words
  var WORDS = [[/carrier|haulier/, 'carrier_score'], [/(why|cause|reason).*(lost|sale|stock.?out)|lost.*(why|cause|reason)/, 'lost_cause'], [/(where|why|stage|customs).*(late|delay|time)|customs/, 'delay_stage'], [/lost.*week|week.*lost/, 'lost_cause'], [/lost|missed sale/, 'lost_market'], [/otif|in full/, 'otif_week'], [/on.?time/, 'ontime_week'], [/how late|days late/, 'delay_dist'], [/late|delay/, 'late_dest'], [/product|group/, 'fill_group'], [/fill.*(place|location|city|island|market)|(place|location|market).*fill/, 'fill_heat'], [/how full|load|utili[sz]ation|empty/, 'load_mode'], [/fill|service level/, 'fill_week'], [/freight|spend/, 'freight_mode'], [/cost/, 'cost_week'], [/excess|too much|cash|above plan/, 'excess'], [/plan/, 'stock_plan'], [/days of stock|stock.*(week|time|trend)|cover.*time/, 'dos_day'], [/spread|how many days/, 'cover_dist'], [/cover|short|run out|low stock/, 'cover_heat'], [/stock|inventor/, 'stock_where'], [/sales|revenue/, 'sales_week']];
  WORDS.unshift([/scorecard|perform|compare.*(location|place)|how (is|are|did) .*(doing|perform)/, 'place_score'], [/carbon|co2|emission/, 'co2_week'], [/turn/, 'turns_place'], [/at risk/, 'risk_place'], [/off plan|against plan by (place|location)/, 'plan_place'], [/(demand|sales).*plan/, 'sales_plan'], [/how long.*short|shortage/, 'short_len'], [/cost.*(place|location|city|island)/, 'cost_place'], [/truck.*(week|trend)/, 'load_week'], [/lost.*product/, 'lost_product'], [/cash.*week|cash in stock/, 'cash_week'], [/share of stock|mix/, 'mix_share']);
  function ask(q) {                                                // used by the copilot: adds the chart to the open dashboard
    flt = null; sq = ''; job++; busy = '';
    if (!CT.can('edit.dashboards')) return (said = 'Your role cannot change dashboards.');
    var s = q.toLowerCase(), id = null, D = curDash(), extra = []; WORDS.forEach(function (w) { if (!id && w[0].test(s)) id = w[1]; });
    if (!id && (/compare|how (is|are|did)/.test(s) || MARKETS.some(function (m) { return s.indexOf(m.name.toLowerCase()) >= 0; }))) id = 'place_score';
    if (!id) return (said = 'I do not have a chart for that. Try late deliveries by carrier, why sales were lost, cost to serve, or days of stock.');
    var ids = []; REG.forEach(function (g) { if ({ MX: /mexico(?! city)|mexican/, CO: /colombia/, ISL: /islands\b(?! lines)|caribbean/ }[g[0]].test(s)) ids = ids.concat(group(g[0])); }); MARKETS.forEach(function (m) { if (s.indexOf(m.name.toLowerCase()) >= 0 && ids.indexOf(m.id) < 0) ids.push(m.id); });
    if (ids.length) { setAt(ids); extra.push('locations set to ' + regName()); } else if (/all locations|network|everywhere/.test(s) && F.at.length) { F.at = []; extra.push('locations set to all'); }
    [[/last week|7 days|one week/, 7], [/two weeks|2 weeks|14 days/, 14], [/month|30 days/, 30]].forEach(function (r) { if (r[0].test(s) && (custom || F.days !== r[1])) { F.days = r[1]; custom = null; extra.push('period set to the ' + perText()); } });
    var was = D.tiles.some(function (t) { return t.m === id; }), view = /\btable\b/.test(s) ? 'table' : (/\bnumber\b/.test(s) ? 'number' : 'chart');
    if (was) D.tiles.forEach(function (t) { if (t.m === id && view !== 'chart') t.v = view; }); else D.tiles.unshift({ m: id, v: view, w: 1 });
    CT.log('Asked for a chart: "' + q + '"', null, { quiet: true, kind: 'Analytics', place: F.at.length ? regName() : undefined }); fresh = id; saveDash(); return (said = '"' + METRICS[id].name + '" ' + (was ? 'is already on ' : 'was added to ') + D.name + (extra.length ? ', with the ' + extra.join(' and the ') : '') + '. ' + METRICS[id].get().note);
  }
  // ---- plain-English search: reads the topic, the places and the dates, and shows the charts that fit
  var flt = null, sq = '', adv = false, EG = ['Why did we lose sales in Mexico?', 'Late deliveries to the islands, last 7 days', 'Cost to serve by location, last 30 days', 'Days of stock in Jamaica and Barbados'];
  var TOPICS = [
    ['lost sales', /\blost\b|\bloss(es)?\b|\blos(e|ing)\b|missed sales|stock.?outs?|out of stock|ran out|shortages?/, ['lost_cause', 'lost_market', 'lost_product', 'short_len']],
    ['carbon', /carbon|co2|emissions?/, ['co2_week']], ['sales at risk', /at risk|\brisk/, ['risk_place', 'cover_heat']],
    ['carriers', /carriers?|hauliers?/, ['carrier_score', 'delay_stage', 'ontime_week']], ['on time in full', /otif|in full/, ['otif_week', 'region_otif']],
    ['late deliveries', /\blate\b|delay\w*|on.?time|punctual\w*/, ['ontime_week', 'late_dest', 'delay_stage', 'delay_dist', 'carrier_score']],
    ['vehicle fill', /how full|truck (fill|load)|\bload\w*|half.?empty|utili[sz]\w*/, ['load_week', 'load_mode']], ['fill rate', /fill.?rate|\bfill\b|service( level)?/, ['fill_week', 'fill_heat', 'fill_group']],
    ['cost', /\bcosts?\b|freight|spend\w*|expens\w*/, ['cost_week', 'cost_place', 'freight_mode']], ['cash in stock', /cash|excess|too much stock|overstock\w*/, ['cash_week', 'excess']], ['stock turns', /\bturn(s|over)?\b/, ['turns_place']],
    ['days of stock', /days of (stock|cover)|\bcover\b|running out|run out|low stock/, ['dos_day', 'dos_place', 'cover_heat', 'cover_dist']], ['the plan', /against plan|off plan|versus plan|vs plan|\bplan\b/, ['sales_plan', 'stock_plan', 'plan_place', 'excess']],
    ['stock', /stock|inventor\w*/, ['stock_where', 'stock_plan', 'dos_place', 'cover_heat', 'mix_share']], ['performance', /scorecard|perform\w*|compar\w*|how (is|are|did|was)\b/, ['place_score', 'otif_week', 'fill_week']], ['demand and sales', /demand|sales|sold|sell\w*|revenue/, ['sales_week', 'sales_plan', 'plan_place']]];
  var RWORD = { MX: 'mexico(?! city)|mexican', CO: 'colombia|colombian', ISL: 'islands?|caribbean' }, MN = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], NW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10, fourteen: 14, thirty: 30 };
  function swapped(a, b) { if (a.length !== b.length) return false; for (var i = 0; i < a.length - 1; i++) if (a[i] !== b[i]) return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2); return false; }      // two letters the wrong way round
  function off1(a, b) { if (Math.abs(a.length - b.length) > 1) return false; var i = 0, j = 0, e = 0; while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++e > 1) return false; if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; } } return e + (a.length - i) + (b.length - j) <= 1; }
  function parse(q) {
    var fold = function (x) { return x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }, names = MARKETS.map(function (m) { return { id: m.id, n: fold(m.name) }; }).sort(function (a, b) { return b.n.length - a.n.length; });
    var words = ['mexico', 'colombia', 'islands', 'carriers', 'deliveries', 'inventory'].concat(names.map(function (x) { return x.n; }).filter(function (x) { return x.indexOf(' ') < 0; }));
    var s = ' ' + fold(q).replace(/[’`]/g, '\'').replace(/[?!.,;]/g, ' ').replace(/\b[a-z]{5,}\b/g, function (w) { if (words.indexOf(w) >= 0) return w; for (var i = 0; i < words.length; i++) if (words[i][0] === w[0] && words[i].length > 4 && (off1(w, words[i]) || swapped(w, words[i]))) return words[i]; return w; }).replace(new RegExp('\\b(' + Object.keys(NW).join('|') + ')\\b(?=\\s+(weeks?|days?|months?))', 'g'), function (w) { return NW[w]; }) + ' ';
    var o = { at: [], r: null, days: 0, topic: '', ms: [], note: '' }, cut = s.search(/\b(except|excluding|without|but not|other than)\b/), inn = cut < 0 ? s : s.slice(0, cut), out = cut < 0 ? '' : s.slice(cut);
    function find(t) { var ids = []; names.forEach(function (x) { var e = new RegExp('\\b' + x.n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b'); if (e.test(t)) { ids.push(x.id); t = t.replace(e, ' '); } }); REG.forEach(function (g) { if (new RegExp('\\b(?:' + RWORD[g[0]] + ')\\b').test(t)) group(g[0]).forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); }); }); return ids; }
    var a = find(inn), b = find(out); if (b.length) a = (a.length ? a : MARKETS.map(function (m) { return m.id; })).filter(function (id) { return b.indexOf(id) < 0; }); o.at = a.length === MARKETS.length ? [] : a;
    var m, now = CT.dateOf(T), dn = function (d) { return T + Math.round((d - now) / 864e5); }, set = function (x, y) { x = Math.max(1, x); y = Math.min(T - 1, y); if (y < x) { o.note = 'I have figures from ' + wlabel([0, 1]) + ' to ' + wlabel([0, T - 1]) + ', so I kept the last 14 days.'; return; } if (y - x < 2) { x = Math.max(1, y - 2); y = Math.min(T - 1, x + 2); o.note = 'The shortest period is 3 days, so I show 3.'; } o.r = [x, y]; }, last = function (n) { if (n > T - 1) o.note = 'I have ' + (T - 1) + ' days of history, so I show all of them.'; n = Math.min(n, T - 1); if ([7, 14, 30].indexOf(n) >= 0) o.days = n; else set(T - n, T - 1); };
    var date = function (d, mm) { var mo = mm ? MN.indexOf(mm.slice(0, 3)) : now.getMonth(), y = now.getFullYear(), x = new Date(y, mo, +d, 12); if (dn(x) > 0 && x > now) x = new Date(mm ? y - 1 : y, mm ? mo : mo - 1, +d, 12); return dn(x); }, MR = '(' + MN.join('|') + ')[a-z]*';
    if ((m = s.match(new RegExp('(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:' + MR + ')?\\s*(?:to|-|until|and)\\s*(\\d{1,2})(?:st|nd|rd|th)?\\s+' + MR)))) set(date(m[1], m[2] || m[4]), date(m[3], m[4]));
    else if ((m = s.match(new RegExp('since\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s+' + MR)))) set(date(m[1], m[2]), T - 1);
    else if ((m = s.match(/(\d{1,3})\s*(day|week|month)s?\b/)) && +m[1] > 0) last(+m[1] * { day: 1, week: 7, month: 30 }[m[2]]); else if (/yesterday/.test(s)) set(T - 1, T - 1); else if (/(last|past|this) week/.test(s)) last(7); else if (/fortnight/.test(s)) last(14); else if (/(last|past) month/.test(s)) last(30); else if (/this month/.test(s)) set(T - now.getDate() + 1, T - 1);
    else MN.forEach(function (n, i) { if (!o.r && !o.note && new RegExp('\\b(in|for|during) ' + n + '[a-z]*\\b').test(s)) { var y = now.getFullYear() - (i > now.getMonth() ? 1 : 0); set(dn(new Date(y, i, 1, 12)), dn(new Date(y, i + 1, 0, 12))); } });
    for (var i = 0; i < TOPICS.length; i++) if (TOPICS[i][1].test(s)) { o.topic = TOPICS[i][0]; o.ms = TOPICS[i][2].slice(); break; }
    var by = /by (location|place|city|island|market|region|country)/.test(s) ? /place|market|heat|dest|region|where/ : /by (product|group)/.test(s) ? /product|group|share/ : /by (day|week)|over time|trend/.test(s) ? /week|day/ : /by carrier/.test(s) ? /carrier/ : null, keep = by ? o.ms.filter(function (k) { return by.test(k); }) : []; if (keep.length) o.ms = keep; o.ms = o.ms.filter(function (k) { return METRICS[k]; });
    if (!o.ms.length && o.at.length && o.at.length < 4 && !o.r && !o.days) { o.topic = 'performance'; o.ms = ['place_score', 'otif_week', 'fill_week']; }
    o.ok = !!(o.at.length || o.r || o.days || o.ms.length || o.note); return o;
  }
  function smart(q) {
    var o = parse(q); sq = q; if (!o.ok) return (said = 'I did not understand that. Try a topic, a place or a period, such as “late deliveries in Mexico, last 7 days”.');
    setAt(o.at.length ? o.at : MARKETS.map(function (m) { return m.id; })); F.days = o.days || 14; custom = o.r; flt = o.ms.length ? { ms: o.ms, topic: o.topic } : null; editing = false; openAt = openCal = false;
    CT.log('Searched analytics: "' + q + '"', null, { quiet: true, kind: 'Analytics', place: F.at.length ? regName() : undefined }); return (said = o.note);
  }
  // the search takes about 2 seconds and shows what it is doing
  var busy = '', job = 0, WAIT = 1900;
  function search(q, main) {
    var me = ++job; sq = q; said = ''; busy = 'Reading your question…'; render(main); $('#askq').focus();
    setTimeout(function () { if (me === job && $('#anStep')) $('#anStep').textContent = busy = 'Finding the charts that answer it…'; }, WAIT * 0.5);
    setTimeout(function () { if (me !== job) return; busy = ''; smart(q); saveDash(); if (S.tab === 'analytics' && $('#askq')) { render(main); $('#askq').focus(); } }, WAIT);
  }
  function tagsHtml() {
    if (busy) return '<div class="stags" role="status"><span class="dots" id="anStep">' + busy + '</span></div>';
    var t = [], add = function (k, n) { t.push('<span class="stag">' + esc(n) + '<button type="button" data-rm="' + k + '" aria-label="Remove ' + esc(n) + '">&times;</button></span>'); }, w = whole();
    if (flt) add('topic', cap(flt.topic)); if (F.at.length) { if (w) add('at', w[1]); else if (F.at.length <= 6) F.at.forEach(function (id) { add('l:' + id, NODE[id].name); }); else add('at', F.at.length + ' locations'); } if (custom || F.days !== 14) add('time', custom ? dates(custom) : 'Last ' + F.days + ' days');
    return t.length ? '<div class="stags"><span class="mut">' + (flt ? flt.ms.length + (flt.ms.length === 1 ? ' chart' : ' charts') + ' for' : 'Showing') + '</span>' + t.join('') + '<button type="button" class="slink" data-rm="all">Clear all</button></div>' : '<div class="stags">' + EG.map(function (x) { return '<button type="button" class="seg1" data-eg="' + esc(x) + '">' + esc(x) + '</button>'; }).join('') + '</div>';
  }
  var openAt = false, openCal = false, pick = [];
  function calHtml() {
    var a = CT.dateOf(1), z = CT.dateOf(T - 1), months = [], y = a.getFullYear(), m = a.getMonth(); while (y < z.getFullYear() || (y === z.getFullYear() && m <= z.getMonth())) { months.push([y, m]); if (++m > 11) { m = 0; y++; } }
    var dayNo = function (d) { return T + Math.round((d - CT.dateOf(T)) / 864e5); }, lo = pick[0], hi = pick.length > 1 ? pick[1] : pick[0], ok = pick.length === 2 && hi - lo >= 2;
    return '<div class="calbox" role="dialog" aria-label="Choose dates"><div class="months">' + months.map(function (q) {
      var first = new Date(q[0], q[1], 1, 12), n = new Date(q[0], q[1] + 1, 0).getDate(), pad = (first.getDay() + 6) % 7, h = ''; for (var i = 0; i < pad; i++) h += '<span></span>';
      for (var k = 1; k <= n; k++) { var d = new Date(q[0], q[1], k, 12), no = dayNo(d), off = no < 1 || no > T - 1, inn = pick.length && no >= lo && no <= hi; h += '<button type="button" data-day="' + no + '"' + (off ? ' disabled' : '') + ' class="' + (inn ? 'in' : '') + (inn && (no === lo || no === hi) ? ' end' : '') + '" aria-label="' + d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) + '"' + (inn ? ' aria-pressed="true"' : '') + '>' + k + '</button>'; }
      return '<div><b>' + first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) + '</b><div class="cal"><i>Mo</i><i>Tu</i><i>We</i><i>Th</i><i>Fr</i><i>Sa</i><i>Su</i>' + h + '</div></div>';
    }).join('') + '</div><div class="locact"><span class="mut" role="status">' + (!pick.length ? 'Select the first day.' : (pick.length === 1 ? 'Now select the last day.' : (ok ? dates(pick) + ', ' + (hi - lo + 1) + ' days' : 'Choose at least 3 days.'))) + '</span><button type="button" class="primary small" data-cal="ok"' + (ok ? '' : ' disabled') + '>Show these dates</button></div><p class="mut">We have figures from ' + wlabel([0, 1]) + ' to ' + wlabel([0, T - 1]) + '.</p></div>';
  }
  function pickerHtml() {
    var w = whole(), lab = !F.at.length ? 'All ' + MARKETS.length + ' locations' : (w ? 'All of ' + w[1] : (F.at.length === 1 ? NODE[F.at[0]].name : F.at.length + ' locations'));
    return '<div class="locs"><button type="button" class="ghost small" data-loc="open" aria-expanded="' + openAt + '">' + esc(lab) + ' &#9662;</button>' + (openAt ? '<div class="locbox" role="dialog" aria-label="Choose locations">' + REG.map(function (g) {
      var a = group(g[0]), all = a.every(function (id) { return !F.at.length || F.at.indexOf(id) >= 0; }); return '<fieldset><label class="lg"><input type="checkbox" data-lg="' + g[0] + '"' + (all ? ' checked' : '') + '> ' + g[1] + '</label><div>' + a.map(function (id) { return '<label><input type="checkbox" data-lo="' + id + '"' + (inReg(id) ? ' checked' : '') + '> ' + esc(NODE[id].name) + '</label>'; }).join('') + '</div></fieldset>';
    }).join('') + '<div class="locact"><button type="button" class="ghost small" data-loc="all">Select all</button><button type="button" class="ghost small" data-loc="none">Clear</button><span class="mut" id="locn"></span><button type="button" class="primary small" data-loc="ok">Show these</button></div></div>' : '') + '</div>';
  }
  function render(main) {
    var D = curDash(), g = CT.guard('edit.dashboards'), r = range(); measure(main); CT.dash.main = main;
    var tiles = flt ? flt.ms.map(function (k) { return { m: k, v: 'chart', w: /score$/.test(k) ? 2 : 1 }; }) : D.tiles;
    main.innerHTML = '<section class="card slim ansearch"><div class="dbar"><div><b>Analytics</b> <span class="mut">' + esc(cap(regName())) + ' · ' + dates(r) + ', ' + span() + ' days</span></div><button type="button" class="ghost small" data-adv="1" aria-expanded="' + adv + '">' + (adv ? 'Hide filters' : 'Filters') + '</button></div>' +
      '<form class="smart" id="askc"><svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5"/><path d="M12.3 12.3 17 17"/></svg><input type="text" id="askq" maxlength="160" autocomplete="off" placeholder="Search in plain English: late deliveries in Mexico, last 7 days" aria-label="Search analytics in plain English" value="' + esc(sq) + '"><button class="primary">Search</button></form>' + tagsHtml() + (said ? '<p class="said" role="status">' + esc(said) + '</p>' : '') +
      (adv ? '<div class="dbar advrow"><div class="tools"><b>Showing</b><div class="seg">' + PER.map(function (p) { return '<button data-per="' + p[0] + '"' + (!custom && F.days === p[0] ? ' class="on"' : '') + '>' + p[1].replace('Last ', '') + '</button>'; }).join('') + '</div><div class="locs"><button type="button" class="ghost small' + (custom ? ' sel' : '') + '" data-cal="open" aria-expanded="' + openCal + '">' + (custom ? dates(custom) : 'Choose dates') + ' &#9662;</button>' + (openCal ? calHtml() : '') + '</div>' + pickerHtml() + '</div></div>' : '') +
      '<div class="dbar tabrow"><div class="seg" id="dtabs">' + dash.list.map(function (x) { return '<button data-d="' + x.id + '"' + (!flt && x.id === D.id ? ' class="on"' : '') + '>' + esc(x.name) + '</button>'; }).join('') + '</div>' + (flt ? '' : '<button type="button" class="ghost small" data-da="edit"' + g + '>' + (editing ? 'Done' : 'Edit') + '</button>') + '</div></section>' + (editing && !flt ? editHtml(D) : '') +
      '<div class="dgrid' + (busy ? ' wait' : '') + '"' + (busy ? ' aria-busy="true"' : '') + '>' + (tiles.length ? tiles.map(function (t, i) { return tileHtml(t, i, tiles.length); }).join('') : '<section class="card w2"><p class="mut">This dashboard is empty. Search above, or select Edit to add a chart.</p></section>') + '</div>' +
      '<p class="mut anfoot">Charts follow the dates and locations above, except those marked today. Periods of three weeks or longer are shown by week, shorter ones by day. When 2 to 5 locations are chosen, trends show a line for each. Cost to serve for chosen locations includes the leg into the hub, but not the stock held there. On time in full is the share of daily orders, one for each product in each place, supplied complete the same day. A lost sale is put down to a late delivery when one was overdue there that day, then to a promotion or demand jump, and otherwise to planned stock.</p>';
    said = ''; var hot = fresh && main.querySelector('[data-tile="' + fresh + '"]'); fresh = null; if (hot) hot.scrollIntoView({ block: 'center', behavior: 'smooth' });
    var again = function () { saveDash(); render(main); };
    var boxes = function () { return [].slice.call(main.querySelectorAll('[data-lo]')); }, count = function () {
      var n = boxes().filter(function (b) { return b.checked; }).length, e = $('#locn'); if (e) { e.textContent = n + ' of ' + MARKETS.length + ' selected'; main.querySelector('[data-loc="ok"]').disabled = !n; }
      REG.forEach(function (g) { var b = main.querySelector('[data-lg="' + g[0] + '"]'); if (!b) return; var a = boxes().filter(function (z) { return regionOf(z.getAttribute('data-lo')) === g[0]; }), k = a.filter(function (z) { return z.checked; }).length; b.checked = k === a.length; b.indeterminate = k > 0 && k < a.length; });
    }; count();
    main.onkeydown = function (e) { if (e.key === 'Escape' && (openAt || openCal)) { var w = openAt ? 'data-loc' : 'data-cal'; openAt = openCal = false; render(main); main.querySelector('[' + w + '="open"]').focus(); } };
    $('#askc').onsubmit = function (e) { e.preventDefault(); var q = $('#askq').value.trim(); if (!q) return; search(q, main); };
    main.onclick = function (e) {
      var t = e.target, x; if (t.disabled) return;
      if (t.getAttribute('data-adv')) { adv = !adv; openAt = openCal = false; render(main); main.querySelector('[data-adv]').focus(); return; }
      if ((x = t.getAttribute('data-eg'))) { search(x, main); return; }
      if ((x = t.getAttribute('data-rm'))) { if (x === 'all' || x === 'topic') flt = null; if (x === 'all' || x === 'at') F.at = []; if (x === 'all' || x === 'time') { F.days = 14; custom = null; } if (x.slice(0, 2) === 'l:') F.at = F.at.filter(function (id) { return id !== x.slice(2); }); sq = ''; again(); $('#askq').focus(); return; }
      if (t.getAttribute('data-d')) { job++; busy = ''; flt = null; sq = ''; dash.cur = t.getAttribute('data-d'); var y = window.scrollY; again(); window.scrollTo(0, y); return; }
      if ((x = t.closest('[data-full]'))) { openFull(x.getAttribute('data-full')); return; }
      if ((x = t.getAttribute('data-per'))) { F.days = +x; custom = null; openCal = false; again(); return; }
      if ((x = t.getAttribute('data-day'))) { var no = +x; pick = pick.length === 1 ? [Math.min(pick[0], no), Math.max(pick[0], no)] : [no]; render(main); main.querySelector('[data-day="' + no + '"]').focus(); return; }
      if ((x = t.getAttribute('data-cal'))) { if (x === 'ok') { custom = pick.slice(); openCal = false; } else { openCal = !openCal; openAt = false; pick = range().slice(); } again(); return; }
      if ((x = t.getAttribute('data-loc'))) {
        if (x === 'open') { openAt = !openAt; openCal = false; render(main); } else if (x === 'ok') { setAt(boxes().filter(function (b) { return b.checked; }).map(function (b) { return b.getAttribute('data-lo'); })); openAt = false; again(); }
        else { boxes().forEach(function (b) { b.checked = x === 'all'; }); count(); } return;
      }
      if ((openAt || openCal) && !t.closest('.locs')) { openAt = openCal = false; render(main); return; }
      var act = t.getAttribute('data-da'), m = t.getAttribute('data-tm');
      if (act === 'edit') { editing = !editing; again(); }
      else if (act === 'new') { var nd = fromTemplate($('#dtpl').value, $('#dname').value.trim() || 'Dashboard ' + (dash.list.length + 1)); dash.list.push(nd); dash.cur = nd.id; CT.log('Created the dashboard "' + nd.name + '"', null, { quiet: true, kind: 'Analytics' }); again(); }
      else if (act === 'del') { CT.log('Deleted the dashboard "' + D.name + '"', null, { quiet: true, kind: 'Analytics' }); dash.list = dash.list.filter(function (z) { return z.id !== D.id; }); dash.cur = dash.list[0].id; again(); }
      else if (act === 'add') { var id = $('#am').value; if (!D.tiles.some(function (z) { return z.m === id; })) D.tiles.push({ m: id, v: 'chart', w: 1 }); CT.log('Added the chart "' + METRICS[id].name + '" to ' + D.name, null, { quiet: true, kind: 'Analytics' }); fresh = id; again(); }
      else if (m) {
        var k = m.split(':'), i = +k[1], tl = D.tiles;
        if (k[0] === 'x') { CT.log('Removed the chart "' + METRICS[tl[i].m].name + '" from ' + D.name, null, { quiet: true, kind: 'Analytics' }); tl.splice(i, 1); }
        else if (k[0] === 'w') tl[i].w = tl[i].w === 2 ? 1 : 2;
        else { var j = k[0] === 'l' ? i - 1 : i + 1; if (j >= 0 && j < tl.length) { var tmp = tl[i]; tl[i] = tl[j]; tl[j] = tmp; } }
        again();
      }
    };
    main.onchange = function (e) {
      var i = e.target.getAttribute('data-tv'), g = e.target.getAttribute('data-lg');
      if (g) { boxes().forEach(function (b) { if (regionOf(b.getAttribute('data-lo')) === g) b.checked = e.target.checked; }); count(); } else if (e.target.getAttribute('data-lo')) count(); else if (i !== null) { D.tiles[+i].v = e.target.value; again(); }
    };
  }
  CT.dash = { parse: parse, smart: smart, setDates: function (r) { custom = r; }, TEMPLATES: TEMPLATES, setAt: setAt, group: group, costAt: costAt, costAll: costAll, planned: planned, carbon: carbon, METRICS: METRICS, render: render, ask: ask, cur: curDash, F: F, sales: sales, cost: cost, due: due, range: range, before: before, holding: holding, carriers: carriers, weeks: weeks };
  var rz = 0; if (window.addEventListener) window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { var m = CT.dash.main; if (S.tab === 'analytics' && m && !document.getElementById('anfull') && Math.abs(m.clientWidth - lastW) > 8) render(m); }, 200); });
})();
