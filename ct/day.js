/* Control tower prototype: one day of trucks. Prices tomorrow's departures the way a carrier bills them, per truck,
   and finds the cheapest plan using only the options the planner allows. No DOM access, so it also runs in Node.
   Synthetic data: every figure is an assumption. */
(function (root) {
  'use strict';
  var A = {
    truck: 3000, big: 3400, bigCost: 1.08,     // cases in a standard and a bigger truck, and what the bigger one costs against it
    // what a truck's cost is made of, as shares; the parts marked in `far` grow with the distance driven
    share: { fuel: 0.21, wage: 0.43, lease: 0.17, maint: 0.11, ins: 0.05, toll: 0.02, other: 0.01 }, far: { fuel: 1, wage: 1, maint: 1, toll: 1 },
    stopFee: 75, hireFee: 1000,                // $ for a second stop, and $ more for a truck hired on the day
    onTime: 0.86, secondLate: 0.05, hiredLate: 0.10, farLate: 0.002,   // chance a truck is on time, and how much a second stop, a last-minute truck and each 1% of extra road take off it
    minCover: 3,                               // days of stock a place must keep if its load waits
    pairs: [['R-06', 'R-05'], ['R-01', 'R-02'], ['R-04', 'R-01'], ['R-04', 'R-02'], ['R-08', 'R-09']]   // the first is on the road to the second
  };
  var EPS = 1e-6;
  // the assumptions with the planner's own values in place of ours
  function conf(ch) {
    var or = function (v, d) { return v === undefined || v === null ? d : v; }, size = or(ch.size, A.truck);
    return { truck: size, big: Math.max(size, or(ch.bigSize, A.big)), bigCost: 1 + or(ch.bigCost, 100 * (A.bigCost - 1)) / 100, stop: or(ch.stop, A.stopFee), hire: or(ch.hire, A.hireFee), cover: or(ch.cover, A.minCover), price: ch.price };
  }
  // cost of a truck to place o against today: each part moves by its own percentage, better mileage burns less fuel, a longer road adds distance
  function unit(ch, o) {
    var far = 1 + ((ch.longer && ch.longer[o.id]) || 0) / 100, sum = 0;
    Object.keys(A.share).forEach(function (k) { sum += A.share[k] * (1 + (ch[k] || 0) / 100) * (A.far[k] ? far : 1) / (k === 'fuel' ? 1 + (ch.mpg || 0) / 100 : 1); });
    return sum * (1 + (ch.rate || 0) / 100);
  }
  // trucks each country has booked today; ch.short takes some away from ch.shortAt
  function limits(orders, ch) {
    var l = {}; orders.forEach(function (o) { l[o.fleet] = (l[o.fleet] || 0) + o.trucks; });
    if (ch.short) l[ch.shortAt] = Math.max(0, (l[ch.shortAt] || 0) - ch.short);
    Object.keys(ch.missing || {}).forEach(function (f) { if (l[f]) l[f] = Math.max(0, l[f] - ch.missing[f]); });
    return l;
  }
  function finish(trucks, held, orders, ch) {
    var K = conf(ch), lim = limits(orders, ch), n = {}, price = K.price || (orders.length ? orders[0].price : 0);
    var r = { trucks: trucks, held: held, cost: 0, freight: 0, hired: 0, cases: 0, room: 0, moved: 0 };
    trucks.forEach(function (t) { n[t.fleet] = (n[t.fleet] || 0) + 1; r.freight += t.cost; r.room += t.size; r.moved += t.stops.reduce(function (s, x) { return s + x.cases; }, 0); });
    Object.keys(n).forEach(function (f) { r.hired += Math.max(0, n[f] - lim[f]); });
    // on time in full: share of cases expected to arrive tomorrow as planned; a load that waits counts as missed
    var at = {}, ok = 0; orders.forEach(function (o) { at[o.id] = (o.onTime || A.onTime) - A.farLate * ((ch.longer && ch.longer[o.id]) || 0); });
    trucks.forEach(function (t) { var h = Math.max(0, n[t.fleet] - lim[t.fleet]) / n[t.fleet]; t.stops.forEach(function (x, i) { ok += x.cases * Math.max(0, at[x.id] - (i ? A.secondLate : 0) - h * A.hiredLate); }); });
    r.waiting = held.reduce(function (s, h) { return s + h.cases; }, 0);
    r.later = held.reduce(function (s, h) { return s + h.cost; }, 0);
    r.cases = r.moved + r.waiting; r.otif = r.cases ? 100 * ok / r.cases : 100; r.hireCost = r.hired * K.hire; r.cost = r.freight + r.hireCost + r.later;
    r.perCase = r.cases ? r.cost / r.cases : 0; r.pct = r.cases ? 100 * r.cost / (r.cases * price) : 0;
    r.fill = r.room ? 100 * r.moved / r.room : 0; r.n = trucks.length;
    r.two = trucks.filter(function (t) { return t.stops.length > 1; }).length;
    r.bigs = trucks.filter(function (t) { return t.big; }).length;
    return r;
  }
  function truck(o, big, K, stops) {
    return { fleet: o.fleet, big: big, size: big ? K.big : K.truck, stops: stops, cost: A.truck * o.rate * o.u * (big ? K.bigCost : 1) + (stops.length > 1 ? K.stop : 0) };
  }
  function volume(orders, ch) { return orders.map(function (o) { return Object.assign({}, o, { u: unit(ch, o), q: o.cases * (1 + ((ch.volAt && ch.volAt[o.id] !== undefined ? ch.volAt[o.id] : ch.vol) || 0) / 100) }); }); }
  // today's way of working: every place gets its own standard trucks, loaded evenly
  function current(orders, ch) {
    var K = conf(ch), list = [];
    volume(orders, ch).forEach(function (o) {
      var n = Math.ceil(o.q / K.truck - EPS);
      for (var i = 0; i < n; i++) list.push(truck(o, false, K, [{ id: o.id, cases: o.q / n }]));
    });
    return finish(list, [], orders, ch);
  }
  // fill b bigger and s standard trucks in turn
  function direct(o, b, s, K, q) {
    var out = [], left = q;
    for (var i = 0; i < b + s; i++) {
      var c = Math.min(left, i < b ? K.big : K.truck); if (c <= EPS) return null;
      out.push(truck(o, i < b, K, [{ id: o.id, cases: c }])); left -= c;
    }
    return out;
  }
  function alone(o, K, opt) {
    var out = [], top = Math.ceil(o.q / K.truck - EPS), b, s;
    for (b = 0; b <= Math.min(opt.big || 0, top); b++) for (s = 0; s <= top; s++) {
      var room = b * K.big + s * K.truck, left = o.q - room, list;
      if (left <= EPS) { list = direct(o, b, s, K, o.q); if (list) out.push({ trucks: list, held: [], big: b }); break; }
      if (opt.hold && left <= opt.hold / 100 * K.truck + EPS && o.cover >= K.cover + o.every) {
        out.push({ trucks: direct(o, b, s, K, room) || [], held: [{ id: o.id, cases: left, days: o.every, cost: left * o.rate * o.u }], big: b });
      }
    }
    return out;
  }
  // full trucks go direct, the last part-loads of two places share one truck
  function joined(a, b, K, opt) {
    var out = [], max = opt.big || 0, na = Math.ceil(a.q / K.truck - EPS), nb = Math.ceil(b.q / K.truck - EPS);
    for (var ba = 0; ba <= Math.min(max, na); ba++) for (var sa = 0; sa < na; sa++) for (var bb = 0; bb <= Math.min(max, nb); bb++) for (var sb = 0; sb < nb; sb++) {
      var x = a.q - ba * K.big - sa * K.truck, y = b.q - bb * K.big - sb * K.truck;
      if (x <= EPS || y <= EPS) continue;
      for (var j = 0; j < 2; j++) {
        if (x + y > (j ? K.big : K.truck) + EPS || ba + bb + j > max) continue;
        out.push({ big: ba + bb + j, held: [], trucks: (direct(a, ba, sa, K, a.q - x) || []).concat(direct(b, bb, sb, K, b.q - y) || [], [truck(b, !!j, K, [{ id: a.id, cases: x }, { id: b.id, cases: y }])]) });
      }
    }
    return out;
  }
  // opt: two (allow two-stop runs), big (bigger trucks available), hold (% of a truck below which a load may wait)
  function best(orders, ch, opt) {
    var K = conf(ch), lim = limits(orders, ch), fleets = Object.keys(lim), top = null;
    var list = volume(orders, ch).filter(function (o) { return o.q > EPS; });
    function total(st) { return st.cost + fleets.reduce(function (s, f) { return s + Math.max(0, (st.n[f] || 0) - lim[f]) * K.hire; }, 0); }
    function add(states, cands) {
      var next = {};
      states.forEach(function (s) {
        cands.forEach(function (c) {
          if (s.big + c.big > (opt.big || 0)) return;
          var n = Object.assign({}, s.n), v = s.cost;
          c.trucks.forEach(function (t) { n[t.fleet] = (n[t.fleet] || 0) + 1; v += t.cost; });
          c.held.forEach(function (h) { v += h.cost; });
          var key = (s.big + c.big) + '|' + fleets.map(function (f) { return n[f] || 0; }).join('|');
          if (!next[key] || v < next[key].cost - EPS) next[key] = { big: s.big + c.big, n: n, cost: v, trucks: s.trucks.concat(c.trucks), held: s.held.concat(c.held) };
        });
      });
      return Object.keys(next).map(function (k) { return next[k]; });
    }
    function walk(left, states) {
      if (!left.length) { states.forEach(function (s) { var c = total(s); if (!top || c < top.total - 0.5) top = { total: c, s: s }; }); return; }
      var o = left[0], rest = left.slice(1);
      walk(rest, add(states, alone(o, K, opt)));
      if (opt.two) rest.forEach(function (p) {
        A.pairs.forEach(function (x) {
          var a = x[0] === o.id && x[1] === p.id ? o : (x[0] === p.id && x[1] === o.id ? p : null); if (!a) return;
          var c = joined(a, a === o ? p : o, K, opt);
          if (c.length) walk(rest.filter(function (y) { return y !== p; }), add(states, c));
        });
      });
    }
    walk(list, [{ big: 0, n: {}, cost: 0, trucks: [], held: [] }]);
    return finish(top ? top.s.trucks : [], top ? top.s.held : [], orders, ch);
  }
  // the shape of a plan, to see whether a change of conditions changes the decision
  function shape(p) {
    return p.trucks.map(function (t) { return (t.big ? 'B' : 'S') + t.stops.map(function (s) { return s.id; }).join('>'); }).sort().join(',') + '|' + p.held.map(function (h) { return h.id; }).sort().join(',');
  }

  var api = { A: A, conf: conf, current: current, best: best, shape: shape };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CTDay = api;
})(typeof window !== 'undefined' ? window : this);
