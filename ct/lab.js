/* Control tower prototype: the scenario builder. The planner picks a parameter, types a value, adds it, and runs the
   scenario. Runs are kept in a list, and two named sides, A and B, are compared below it.
   Transport plans one day of trucks (ct/day.js); Demand runs the digital twin in every possible future. */
(function () {
  'use strict';
  var CT = window.CT, DAY = window.CTDay, NET = CT.NET, NODE = CT.NODE, T = CT.TODAY, H = CT.H, $ = CT.$, esc = CT.esc, money = CT.money, num = CT.num, C = CT.C;
  var E = NET.econ, MARKETS = NET.nodes.filter(function (n) { return n.type === 'market'; });
  var GROUPS = [['MX', 'All Mexican cities'], ['CO', 'All Colombian cities'], ['ISL', 'All islands'], ['ALL', 'Everywhere']];
  function country(n) { return n.road ? (n.source === NODE['R-01'].source ? 'MX' : 'CO') : 'ISL'; }
  function groupNodes(id) { return NODE[id] ? [id] : MARKETS.filter(function (n) { return id === 'ALL' || country(n) === id; }).map(function (n) { return n.id; }); }
  function placeName(id) { var g = GROUPS.filter(function (x) { return x[0] === id; })[0]; return g ? g[1] : NODE[id].name; }
  function name(id) { return NODE[id].name; }
  function sel(attrs, opts, cur, dis) { return '<select ' + attrs + (dis || '') + '>' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (String(o[0]) === String(cur) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>'; }
  function uid() { return 'n' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36); }
  function plus(v, u) { return (v > 0 ? '+' : (v < 0 ? '-' : '')) + Math.abs(v) + (u === undefined ? '%' : u); }
  function sgn(v) { return (v < 0 ? '-' : '+') + money(Math.abs(v)); }
  function usd(v) { return (v < 0 ? '-' : '') + '$' + num(Math.abs(v)); }          // small sums in full
  function cap(x) { return x.charAt(0).toUpperCase() + x.slice(1); }
  function low(x) { return x.charAt(0).toLowerCase() + x.slice(1); }
  function many(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function list(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }

  // ================================================================ parameters
  // k key, t name, s short name for titles, u unit, lo/hi limits, base today's value (without one, the value typed is a change in %)
  function fedBy(id) { return MARKETS.filter(function (n) { return n.source === id; }); }
  function pc(k, t, s, note, lo, hi) { return { k: k, t: t, s: s, u: '%', lo: lo === undefined ? -50 : lo, hi: hi || 100, note: note || '' }; }
  function val(k, t, s, u, base, lo, hi, note) { return { k: k, t: t, s: s, u: u, base: base, lo: lo, hi: hi, note: note || '' }; }
  var A = DAY.A, share = function (k) { return Math.round(100 * A.share[k]) + '% of a truck\'s cost'; }, ord = null, defs = {};
  function params(kind) {
    if (defs[kind]) return defs[kind];
    if (kind === 'transport') {
      var o = orders(), booked = function (f) { return many(o.reduce(function (x, y) { return x + (y.fleet === f ? y.trucks : 0); }, 0), 'truck') + ' booked'; };
      return (defs.transport = [
        ['Truck running costs', [pc('fuel', 'Fuel price', 'fuel', share('fuel')), pc('mpg', 'Fuel mileage, km per litre', 'mileage', 'a minus means trucks burn more'), pc('wage', 'Driver wages', 'driver wages', share('wage')), pc('maint', 'Maintenance and tyres', 'maintenance', share('maint')), pc('toll', 'Tolls', 'tolls', share('toll')), pc('ins', 'Insurance', 'insurance', share('ins')), pc('lease', 'Truck lease', 'truck lease', share('lease'))]],
        ['Carrier prices and fees', [pc('rate', 'Carrier rates, all lanes', 'carrier rates', 'on top of the costs above'), val('hire', 'Hiring a truck on the day', 'last-minute truck', '$', A.hireFee, 0, 10000, 'extra each, if trucks are short'), val('stop', 'Fee for a second stop', 'second stop', '$', A.stopFee, 0, 5000, 'per shared truck'), val('bigCost', 'Bigger truck, extra cost', 'bigger truck cost', '% more', Math.round(100 * (A.bigCost - 1)), 0, 100, 'against a standard truck')]],
        ['Orders', [pc('vol', 'Orders, all places', 'orders', num(o.reduce(function (x, y) { return x + y.cases; }, 0)) + ' cases booked')].concat(o.map(function (x) { return pc('q:' + x.id, 'Orders, ' + name(x.id), name(x.id) + ' orders', num(x.cases) + ' cases booked'); }))],
        ['Trucks', [val('missMX', 'Trucks missing, Mexico', 'short in Mexico', 'trucks', 0, 0, 10, booked('MX')), val('missCO', 'Trucks missing, Colombia', 'short in Colombia', 'trucks', 0, 0, 10, booked('CO')), val('size', 'Cases in a standard truck', 'standard truck', 'cases', A.truck, 1000, 6000), val('bigSize', 'Cases in a bigger truck', 'bigger truck', 'cases', A.big, 1000, 8000, 'only if bigger trucks are allowed')]],
        ['Roads', o.map(function (x) { return pc('far:' + x.id, 'Longer road to ' + name(x.id), name(x.id) + ' road', 'detour or road works', 0, 200); })],
        ['Rules', [val('cover', 'Stock left before a load may wait', 'stock rule', 'days', A.minCover, 0, 30, 'only if part loads may wait'), val('wait', 'Largest load that may wait', 'waiting load', '% of a truck', 50, 5, 100, 'only if part loads may wait'), val('price', 'Sales value of a case', 'case value', '$', E.price, 1, 500)]]
      ]);
    }
    return (defs.demand = [
      ['Demand', GROUPS.map(function (g) { return pc('d:' + g[0], 'Demand, ' + low(g[1]).replace('mexican', 'Mexican').replace('colombian', 'Colombian'), { MX: 'Mexico', CO: 'Colombia', ISL: 'islands', ALL: 'demand everywhere' }[g[0]], 'against the forecast', -80); }).concat([{ k: 'product', t: 'Products that change', s: '', opts: PROD, base: 'all', note: 'applies to every demand change' }])],
      // a hub sells nothing itself: its demand is that of the islands it feeds
      ['Demand by hub', NET.nodes.filter(function (n) { return n.type === 'hub'; }).map(function (n) { return pc('d:' + n.id, 'Demand, islands fed by ' + n.name, n.name + ' area', 'all ' + fedBy(n.id).length + ' islands fed by this hub', -80); })],
      ['Demand in one place', MARKETS.map(function (n) { return pc('d:' + n.id, 'Demand, ' + n.name, n.name, 'replaces the regional figure here', -80); })],
      ['Closures, one at a time', NET.nodes.filter(function (n) { return n.type === 'hub'; }).concat(MARKETS.filter(function (n) { return !n.road; })).map(function (n) { return val('c:' + n.id, 'Closed: ' + n.name + (n.type === 'hub' ? '' : ' port'), n.name, 'days', 0, 0, 42, n.type === 'hub' ? 'no vessel can use the hub' : 'no vessel can unload'); })],
      ['Supply', [val('road', 'Trucks late', 'trucks', 'days', 0, 0, 10), val('sea', 'Vessels late', 'vessels', 'days', 0, 0, 21)]],
      ['Costs, from tomorrow', [pc('fRoad', 'Truck freight', 'truck freight'), pc('fSea', 'Vessel freight', 'vessel freight'), val('air', 'Air freight', 'air freight', '$ a case', E.airPerCase, 0, 100), val('early', 'Extra freight to order early', 'early orders', '%', Math.round(100 * E.earlyPremium), 0, 200), val('fee', 'Fee per shipment', 'shipment fee', '$', E.shipmentFee, 0, 10000), val('carry', 'Cost of holding stock', 'holding cost', '% a year', Math.round(100 * E.carry), 1, 60), val('margin', 'Margin on sales', 'margin', '%', Math.round(100 * E.margin), 1, 90)]],
      ['Timing', [val('len', 'How long the change lasts', '', 'days', 14, 1, 42, 'for demand and late deliveries; costs stay changed'), val('start', 'When it starts', 'starts in', 'days', 0, 0, 14, 'days from tomorrow, for everything except costs')]]
    ]);
  }
  function par(kind, k) { var f = null; params(kind).forEach(function (g) { g[1].forEach(function (x) { if (x.k === k) f = x; }); }); return f; }
  function get(kind, s, k) { var v = s.v[k], x; if (v !== undefined) return v; x = par(kind, k); return x.base === undefined ? 0 : x.base; }
  function live(kind, s, k) { return s.v[k] !== undefined && s.v[k] !== (par(kind, k).base === undefined ? 0 : par(kind, k).base); }
  function changed(kind, s) { var a = []; params(kind).forEach(function (g) { g[1].forEach(function (x) { if (live(kind, s, x.k)) a.push(x); }); }); return a; }
  function words(kind, s, x) {
    var v = get(kind, s, x.k);
    if (x.k.slice(0, 2) === 'c:') return x.s + ' closed ' + many(v, 'day');
    if (x.k === 'missMX' || x.k === 'missCO') return many(v, 'truck') + ' ' + x.s; if (x.k === 'road' || x.k === 'sea') return x.s + ' ' + many(v, 'day') + ' late';
    if (x.opts) return low(x.opts.filter(function (o) { return o[0] === v; })[0][1]); if (x.base === undefined) return x.s + ' ' + plus(v);
    return x.s + ' ' + (x.u.charAt(0) === '$' ? '$' + num(v) + x.u.slice(1) : num(v) + (x.u.charAt(0) === '%' ? '' : ' ') + x.u);
  }

  var OPTS0 = { transport: { two: true, big: 2, hold: false }, demand: { more: true, early: true, fly: true, divert: true } };
  function mk(kind, v, nm, id) { return Object.assign({ id: id || uid(), name: nm || '', v: v }, OPTS0[kind]); }
  var TEMPLATES = {
    transport: [['Busy day', { vol: 10, fuel: 10 }], ['Running costs rise', { fuel: 10, mpg: -5, wage: 4, maint: 8 }], ['2 trucks missing', { missMX: 2 }], ['Orders jump', { vol: 20 }], ['Quiet day', { vol: -20 }], ['Older trucks', { mpg: -10, maint: 20 }], ['Road works to Merida', { 'far:R-05': 25 }], ['Carriers raise prices', { rate: 5, hire: 1500 }]],
    demand: [['Mexico up, trucks late', { 'd:MX': 20, road: 1 }], ['Islands up, vessels late', { 'd:ISL': 30, sea: 4 }], ['Kingston closed for 3 weeks', { 'c:H-KIN': 21 }], ['Kingston closed, islands up', { 'c:H-KIN': 21, 'd:ISL': 20 }], ['Mexico up, islands down', { 'd:MX': 25, 'd:ISL': -10 }], ['Demand falls everywhere', { 'd:ALL': -20 }], ['Vessels a week late', { sea: 7 }], ['Freight and stock cost more', { fRoad: 10, fSea: 15, carry: 15 }]]
  };
  function first() {
    var o = {}; ['transport', 'demand'].forEach(function (k) {
      var l = TEMPLATES[k].slice(0, 3).map(function (t, i) { return mk(k, CT.clone(t[1]), t[0], k.charAt(0) + i); }); o[k] = { list: l, show: l[0].id, left: 'same', form: mk(k, {}, '', 'new'), day: T + 7 };
    }); return o;
  }
  var RUNMS = 6500, MAXS = 8, lab = CT.load('lab4', null) || first(), job = 0, maps = [], memo = {};
  function save() { CT.save('lab4', lab); }
  function inputs(s) { return JSON.stringify([Object.keys(s.v).sort().map(function (k) { return [k, s.v[k]]; }), s.two, s.big, s.hold, s.more, s.early, s.fly, s.divert]); }
  function key(s) { return inputs(s) + JSON.stringify(CT.state.live); }      // results also depend on the decisions already taken today
  function shown(k) { return lab[k].list.filter(function (x) { return x.id === lab[k].show; })[0] || lab[k].list[0] || null; }
  function auto(kind, s) { return kind === 'transport' ? trName(s) : deName(s); }
  function title(kind, s) { var n = s.name || auto(kind, s), same = lab[kind].list.filter(function (x) { return (x.name || auto(kind, x)) === n; }); return n + (same.length > 1 && same.indexOf(s) >= 0 ? ' (' + (same.indexOf(s) + 1) + ')' : ''); }
  function short(a) { return a.length > 4 ? a.slice(0, 3).join(', ') + ' and ' + (a.length - 3) + ' more' : a.join(', '); }

  // ================================================================ transport: tomorrow's trucks
  function orders() {
    if (ord && ord.h === CT.state.hist) return ord.list; var h = CT.runScenario({}), by = {};
    h.trips.forEach(function (t) {
      if (t.kind !== 'road' || t.transfer || t.milestones.departed.planned !== T + 1) return;
      var lane = NET.lanes.filter(function (l) { return l.to === t.to; })[0], st = h.days[T - 1].stock[t.to];
      var o = by[t.to] = by[t.to] || { id: t.to, fleet: country(NODE[t.to]), rate: lane.costPerCase, every: lane.departEveryDays, onTime: lane.delayTable[0][1], price: E.price, cases: 0, trucks: 0,
        cover: Math.min.apply(null, Object.keys(st).map(function (p) { return st[p].daysCover; })) };
      o.cases += t.load; o.trucks++; o.arrives = t.milestones.arrived.planned; o.carrier = CT.carrierOf(t); o.mix = o.mix || {}; Object.keys(t.contents).forEach(function (p) { o.mix[p] = (o.mix[p] || 0) + t.contents[p]; });
    });
    ord = { h: CT.state.hist, list: Object.keys(by).sort().map(function (k) { return by[k]; }) }; delete defs.transport; return ord.list;
  }
  function changes(s) {
    var c = { missing: {}, volAt: {}, longer: {} };
    Object.keys(s.v).forEach(function (k) {
      if (!live('transport', s, k)) { if (k.slice(0, 2) === 'q:') c.volAt[k.slice(2)] = s.v[k]; return; } var v = s.v[k];
      if (k.slice(0, 2) === 'q:') c.volAt[k.slice(2)] = v; else if (k.slice(0, 4) === 'far:') c.longer[k.slice(4)] = v; else if (k === 'missMX') c.missing.MX = v; else if (k === 'missCO') c.missing.CO = v; else c[k] = v;
    });
    return c;
  }
  function allowed(s) { return { two: !!s.two, big: +s.big || 0, hold: s.hold ? get('transport', s, 'wait') : 0 }; }
  function trText(s) { return short(changed('transport', s).map(function (x) { return words('transport', s, x); })); }
  function trName(s) { return cap(trText(s)) || 'No change'; }
  function trResult(s) {
    var o = orders(), ch = changes(s), r = { s: s, orders: o, base: DAY.current(o, {}), plain: DAY.best(o, {}, allowed(s)), same: DAY.current(o, ch), best: DAY.best(o, ch, allowed(s)) };
    if (r.same.cost - r.best.cost < 1) r.best = r.same;
    r.keep = r.best === r.same; r.saves = r.same.cost - r.best.cost; return r;
  }
  function trTitle(r) {
    if (r.keep) return 'Keep the current truck plan';
    var b = r.best, a = [];
    if (b.two) a.push('join part loads on ' + many(b.two, 'two-stop run')); if (b.bigs) a.push('use ' + many(b.bigs, 'bigger truck')); if (b.held.length) a.push('let ' + many(b.held.length, 'load') + ' wait');
    return cap(list(a)) + (b.n < r.same.n ? ': ' + b.n + ' trucks instead of ' + r.same.n : '');
  }
  function trWhy(r) {
    var b = r.best, out = [], K = DAY.conf(changes(r.s));
    if (r.keep) return ['No option you allowed makes tomorrow cheaper.'];
    // one reason per group of places, with what it saves; together they add up to the whole saving
    lanes(r.same, b).filter(function (x) { return !x.same; }).forEach(function (x) {
      var pair = x.r.trucks.filter(function (t) { return t.stops.length > 1; })[0], bg = x.r.trucks.filter(function (t) { return t.big; }).length, h = x.r.held[0], names = esc(list(x.ids.map(name))), head, tail = '';
      if (pair) { head = names + ' share a truck' + (bg ? ', and ' + (bg > 1 ? bg + ' trucks are' : 'one truck is') + ' bigger' : ''); tail = esc(name(pair.stops[0].id)) + ' (' + num(pair.stops[0].cases) + ' cases) is on the road to ' + esc(name(pair.stops[1].id)) + ' (' + num(pair.stops[1].cases) + ').'; }
      else if (h) { head = names + ' waits for ' + num(h.cases) + ' cases'; tail = 'It has ' + Math.floor(r.orders.filter(function (o) { return o.id === h.id; })[0].cover) + ' days of stock left, so they can go ' + many(h.days, 'day') + ' later.'; }
      else if (bg) { head = names + ' gets ' + (bg > 1 ? bg + ' bigger trucks' : 'a bigger truck'); tail = 'It costs ' + Math.round(100 * (K.bigCost - 1)) + '% more but carries ' + num(K.big - K.truck) + ' more cases, so ' + many(x.r.trucks.length, 'truck') + ' can do the work of ' + x.l.trucks.length + '.'; }
      else { head = names + ' uses fuller trucks'; }
      out.push('<b>' + head + ': ' + (x.d < 0 ? 'saves ' + usd(-x.d) : 'costs ' + usd(x.d) + ' more') + '.</b> ' + tail);
    });
    var hd = Math.round(r.same.hireCost - b.hireCost); if (hd > 0) out.push('<b>' + (b.hired ? 'Fewer' : 'No') + ' last-minute trucks: saves ' + usd(hd) + '.</b> ' + (b.hired ? 'It hires ' + b.hired + ' instead of ' + r.same.hired + '.' : 'The current plan has to hire ' + r.same.hired + '.'));
    var od = +b.otif.toFixed(1) - +r.same.otif.toFixed(1); if (Math.abs(od) > 0.04) out.push('<b>On time in full ' + (od > 0 ? 'rises' : 'falls') + ' from ' + r.same.otif.toFixed(1) + '% to ' + b.otif.toFixed(1) + '%.</b> ' + (od > 0 ? 'Last-minute trucks are late more often.' : (b.held.length ? 'A load that waits counts as missed' + (b.two ? ', and a second stop is late more often.' : '.') : 'The second stop on a shared truck is late more often.')));
    var any = changed('transport', r.s).length, v0 = r.base.cost - r.plain.cost;
    if (any && v0 > 1) out.push(DAY.shape(r.plain) === DAY.shape(b) ? '<b>Good with or without the change.</b> The same plan would save ' + usd(v0) + ' under today\'s conditions.' : '<b>This plan fits this scenario.</b> Under today\'s conditions a different plan is best, with ' + r.plain.n + ' trucks.');
    return out;
  }
  function trCheck(r) {
    var b = r.best, a = [];
    if (b.two) a.push('tell the second stop on each shared truck to expect it a few hours later'); if (b.bigs) a.push('ask the carrier to confirm the bigger trucks'); if (b.hired) a.push('book ' + many(b.hired, 'extra truck') + ' today');
    return a.length ? 'Before you do it: ' + list(a) + '.' : '';
  }
  // what the planner has not allowed, if it would save more
  function trMissing(r) {
    var o = allowed(r.s), best = null;
    [['two', 'two-stop runs', { two: true }], ['big', '2 bigger trucks', { big: 2 }], ['hold', 'holding part loads', { hold: get('transport', r.s, 'wait') }]].forEach(function (x) {
      if (o[x[0]]) return; var p = DAY.best(r.orders, changes(r.s), Object.assign({}, o, x[2])), v = r.best.cost - p.cost; if (v > 100 && (!best || v > best.v)) best = { v: v, t: x[1] };
    });
    return best ? 'Not allowed in this run: ' + best.t + ' would save another ' + usd(best.v) + '.' : '';
  }
  // rows of measures for the comparison table: name, left, right, the difference in words, and whether it is good
  function trRows(a, b) {
    var pts = +(b.pct.toFixed(1)) - +(a.pct.toFixed(1)), pc = +(b.perCase.toFixed(2)) - +(a.perCase.toFixed(2)), n = b.n - a.n, f = Math.round(b.fill) - Math.round(a.fill), c = Math.round(b.cost) - Math.round(a.cost);
    return [['Cases to deliver', num(a.cases), num(b.cases), diff(Math.round(b.cases - a.cases), num, ' more', ' fewer'), null], ['Truck cost', usd(a.cost), usd(b.cost), diff(c, usd, ' more', ' less'), c < 0], ['Cost to serve', a.pct.toFixed(1) + '%', b.pct.toFixed(1) + '%', diff(+pts.toFixed(1), function (v) { return v.toFixed(1) + ' points'; }, ' higher', ' lower'), pts < 0],
      ['Cost per case', '$' + a.perCase.toFixed(2), '$' + b.perCase.toFixed(2), diff(+pc.toFixed(2), function (v) { return '$' + v.toFixed(2); }, ' more', ' less'), pc < 0], ['On time in full', a.otif.toFixed(1) + '%', b.otif.toFixed(1) + '%', diff(+(+b.otif.toFixed(1) - +a.otif.toFixed(1)).toFixed(1), function (v) { return v.toFixed(1) + ' points'; }, ' higher', ' lower'), b.otif > a.otif], ['Trucks', a.n, b.n, diff(n, num, ' more', ' fewer'), n < 0], ['How full they are', Math.round(a.fill) + '%', Math.round(b.fill) + '%', diff(f, function (v) { return v + ' points'; }, ' fuller', ' emptier'), f > 0]];
  }
  // the same places in both plans, side by side: places that share a truck in either plan form one row
  function lanes(a, b) {
    var top = {}, find = function (x) { return top[x] === x ? x : find(top[x]); }, g = {};
    [a, b].forEach(function (p) {
      p.trucks.forEach(function (t) { t.stops.forEach(function (s) { top[s.id] = top[s.id] || s.id; }); if (t.stops.length > 1) top[find(t.stops[1].id)] = find(t.stops[0].id); });
      p.held.forEach(function (h) { top[h.id] = top[h.id] || h.id; });
    });
    Object.keys(top).sort().forEach(function (id) { var k = find(id); (g[k] = g[k] || []).push(id); });
    return Object.keys(g).map(function (k) {
      var part = function (p) {
        var x = { trucks: p.trucks.filter(function (t) { return find(t.stops[0].id) === k; }), held: p.held.filter(function (h) { return find(h.id) === k; }) };
        x.cost = x.trucks.reduce(function (s, t) { return s + t.cost; }, 0) + x.held.reduce(function (s, h) { return s + h.cost; }, 0); return x;
      }, l = part(a), r = part(b);
      return { ids: g[k], l: l, r: r, d: Math.round(r.cost) - Math.round(l.cost), same: DAY.shape(l) === DAY.shape(r) && Math.abs(l.cost - r.cost) < 1 };
    }).sort(function (x, y) { return x.d - y.d; });
  }
  function truckRows(p) {
    var by = {}; p.trucks.forEach(function (t) { var k = t.stops.map(function (s) { return s.id; }).join('>'); (by[k] = by[k] || []).push(t); });
    var row = function (k, l) {
      var joint = k.indexOf('>') > 0;
      return '<div class="trow2' + (joint ? ' joint' : '') + '"><span>' + esc(k.split('>').map(name).join(', then ')) + '</span><div>' + l.map(function (t) {
        var n = t.stops.reduce(function (s, x) { return s + x.cases; }, 0), acc = 0;
        return '<span class="trk' + (t.big ? ' big' : '') + '" title="' + num(n) + ' of ' + num(t.size) + ' cases, ' + usd(t.cost) + '">' + t.stops.map(function (s, i) { var w = 100 * s.cases / t.size, h = '<i class="s' + i + '" style="left:' + acc.toFixed(1) + '%;width:' + w.toFixed(1) + '%"></i>'; acc += w; return h; }).join('') + '</span>';
      }).join('') + '</div></div>';
    };
    return '<div class="tlist">' + Object.keys(by).sort(function (a, b) { return (a.indexOf('>') > 0) - (b.indexOf('>') > 0) || (a < b ? -1 : 1); }).map(function (k) { return row(k, by[k]); }).join('') +
      p.held.map(function (h) { return '<div class="trow2"><span>' + esc(name(h.id)) + '</span><div class="mut">' + num(h.cases) + ' cases wait ' + many(h.days, 'day') + '</div></div>'; }).join('') + '</div>';
  }
  function trMap(el, p) {
    var m = new CT.MapView(el, { bounds: [[2.5, -104.5], [26.5, -73]] }), seen = {}, routes = [], ends = {}; CT.maps.push(m); maps.push(m);
    p.trucks.forEach(function (t) {
      var k = t.stops.map(function (s) { return s.id; }).join('>'), from = NODE[NODE[t.stops[0].id].source]; ends[from.id] = 1; t.stops.forEach(function (s) { ends[s.id] = 1; });
      if (!seen[k]) routes.push(seen[k] = { n: 0, joint: t.stops.length > 1, path: [[from.lat, from.lon]].concat(t.stops.map(function (s) { return [NODE[s.id].lat, NODE[s.id].lon]; })) }); seen[k].n++;
    });
    p.held.forEach(function (h) { ends[h.id] = 1; });
    m.draw({ vehicles: [], routes: routes.sort(function (a, b) { return a.joint - b.joint; }).map(function (r) { return { path: r.path, color: r.joint ? C.ok : C.accent, weight: 1 + 1.6 * r.n, opacity: r.joint ? 0.95 : 0.55 }; }),
      nodes: Object.keys(ends).map(function (id) { var n = NODE[id]; return { id: id, lat: n.lat, lon: n.lon, kind: n.type === 'factory' ? 'plant' : 'market', name: n.name, color: n.type === 'factory' ? C.ink : C.accent, label: n.type !== 'factory' }; }) });
  }
  function usedText(b) { var a = []; if (b.two) a.push('two-stop runs'); if (b.bigs) a.push('bigger trucks'); if (b.held.length) a.push('waiting loads'); return cap(a.join(' + ')) || 'Fuller trucks'; }
  function trOptions(r) {
    var ch = changes(r.s), al = allowed(r.s), rows = [['Current plan', null, r.same], ['Two-stop runs only', 'two', { two: true }], [many(al.big || 2, 'bigger truck') + ' only', 'big', { big: al.big || 2 }], ['Hold part loads only', 'hold', { hold: get('transport', r.s, 'wait') }]];
    var html = rows.map(function (x) {
      var p = x[1] ? DAY.best(r.orders, ch, x[2]) : x[2], v = r.same.cost - p.cost, off = x[1] && !al[x[1]];
      return '<tr><td>' + x[0] + (off ? ' <span class="pill">not allowed</span>' : '') + '</td><td class="r">' + p.n + '</td><td class="r">' + p.pct.toFixed(1) + '%</td><td class="r">' + p.otif.toFixed(1) + '%</td><td class="r">' + (x[1] ? (v > 1 ? '<span class="pos">' + usd(v) + '</span>' : '<span class="mut">nothing</span>') : '<span class="mut">starting point</span>') + '</td></tr>';
    }).join('');
    return '<table class="grid small"><thead><tr><th>Option</th><th class="r">Trucks</th><th class="r">Cost to serve</th><th class="r">On time in full</th><th class="r">Saves</th></tr></thead><tbody>' + html +
      '<tr class="selrow"><td><b>' + (r.keep ? 'Current plan' : esc(usedText(r.best))) + '</b> <span class="pill resolved">recommended</span></td><td class="r">' + r.best.n + '</td><td class="r"><b>' + r.best.pct.toFixed(1) + '%</b></td><td class="r">' + r.best.otif.toFixed(1) + '%</td><td class="r">' + (r.keep ? '<span class="mut">nothing</span>' : '<b class="pos">' + usd(r.saves) + '</b>') + '</td></tr></tbody></table>';
  }
  // each cost parameter raised by 10 points in turn, everything else as in this scenario
  function trMoves(r) {
    var ch = changes(r.s), al = allowed(r.s), kinds = {}, at = function (k, d) { var o = Object.assign({}, ch); o[k] = (o[k] || 0) + d; return DAY.best(r.orders, o, al); };
    var l = ['fuel', 'mpg', 'wage', 'maint', 'toll', 'ins', 'lease'].map(function (k) { return { t: par('transport', k).t.replace(', km per litre', ''), d: at(k, 10).cost - r.best.cost }; }).sort(function (a, b) { return Math.abs(b.d) - Math.abs(a.d); }), top = Math.abs(l[0].d) || 1;
    [-20, -10, 0, 10, 20].forEach(function (x) { kinds[DAY.shape(at('vol', x))] = 1; }); var n = Object.keys(kinds).length;
    return '<ul class="moves">' + l.map(function (x) { return '<li><span>' + x.t + '</span><i><u class="' + (x.d < 0 ? 'dn' : '') + '" style="width:' + (100 * Math.abs(x.d) / top).toFixed(0) + '%"></u></i><b>' + (x.d < 0 ? '-' : '+') + usd(Math.abs(Math.round(x.d))) + '</b></li>'; }).join('') + '</ul>' +
      '<p class="mut">These change the bill for every plan. ' + (n > 1 ? 'Order volume is what changes the plan itself: between 20% fewer and 20% more orders, ' + n + ' different truck plans are best.' : 'The same truck plan stays best from 20% fewer to 20% more orders.') + '</p>';
  }

  // ================================================================ demand: the next weeks, in every possible future
  var PROD = [['all', 'All products']].concat(NET.products.map(function (p) { return [p.id, p.name]; }));
  function pctsOf(s) {       // the most specific figure counts: a place, then its hub, then its region, then everywhere
    var o = {}; MARKETS.forEach(function (n) { var v = [s.v['d:' + n.id], s.v['d:' + n.source], s.v['d:' + country(n)], s.v['d:ALL']].filter(function (x) { return x !== undefined; })[0]; if (v) o[n.id] = v; }); return o;
  }
  function lateOf(s) { var a = get('demand', s, 'road'), b = get('demand', s, 'sea'); return a || b ? { road: a, sea: b } : null; }
  function shutOf(s) { var k = Object.keys(s.v).filter(function (x) { return x.slice(0, 2) === 'c:' && s.v[x] > 0; })[0]; return k ? { id: k.slice(2), days: s.v[k], hub: NODE[k.slice(2)].type === 'hub', key: k } : null; }
  function otherHub(id) { return NET.nodes.filter(function (n) { return n.type === 'hub' && n.id !== id; })[0]; }
  function hit(s) {      // the places the change reaches
    var c = shutOf(s), on = {}, l = lateOf(s), p = pctsOf(s); Object.keys(p).forEach(function (id) { on[id] = 1; });
    if (l) MARKETS.forEach(function (n) { if (n.road ? l.road : l.sea) on[n.id] = 1; });
    if (c) MARKETS.forEach(function (n) { if (n.id === c.id || n.source === c.id) on[n.id] = 1; }); return Object.keys(on);
  }
  function deName(s) { return cap(deText(s)) || 'No change'; }
  function deText(s) {      // what lasts for the same number of days first, then the rest
    var timed = [], rest = [], st = get('demand', s, 'start'), at = function (x) { return /^d:/.test(x.k) ? 0 : (x.k === 'product' ? 1 : 2); }; changed('demand', s).sort(function (a, b) { return at(a) - at(b); }).forEach(function (x) { if (x.k !== 'len' && x.k !== 'start') (/^(d:|product$|road$|sea$)/.test(x.k) ? timed : rest).push(words('demand', s, x)); });
    return [timed.length ? short(timed) + ' for ' + many(get('demand', s, 'len'), 'day') : '', short(rest), st && hit(s).length ? 'starting in ' + many(st, 'day') : ''].filter(Boolean).join(', ');
  }
  // costs hold from tomorrow for the rest of the period; they are part of the scenario, not of the response
  function costs(s) {
    var e = {}, f = {}, o = {}, on = function (k) { return live('demand', s, k); }, v = function (k) { return get('demand', s, k); };
    if (on('air')) e.airPerCase = v('air'); if (on('early')) e.earlyPremium = v('early') / 100; if (on('fee')) e.shipmentFee = v('fee'); if (on('carry')) e.carry = v('carry') / 100; if (on('margin')) e.margin = v('margin') / 100;
    if (on('fRoad')) f.road = v('fRoad'); if (on('fSea')) f.sea = v('fSea'); if (Object.keys(e).length) o.econ = e; if (Object.keys(f).length) o.freight = f; return o;
  }
  function twin(s, resp) {
    var e = Object.assign({ planDay: T + 1, response: resp || 'wait' }, costs(s)), c = shutOf(s), day0 = T + 1 + get('demand', s, 'start'), l = lateOf(s), p = pctsOf(s), len = get('demand', s, 'len'), pr = get('demand', s, 'product');
    if (Object.keys(p).length) { e.spike = { nodes: Object.keys(p), pcts: p, fromDay: day0, len: len }; if (pr !== 'all') e.spike.product = pr; }
    if (l) e.delay = { by: l, fromDay: day0, len: len };
    if (/early/.test(e.response)) e.earlyAt = hit(s);      // named, so the test without the event places them too
    if (c) { e.closeNode = c.id; e.closeFromDay = day0; e.closeLen = c.days; if (c.hub) e.response = e.response.split('+').map(function (k) { return k === 'fly' ? 'fly+faster' : k; }).join('+'); } return e;
  }
  // the response without the event, to see what it costs if the event never comes
  function dryRun(s, resp) { var e = Object.assign(twin(s, resp), { dry: true }); delete e.closeNode; return e; }
  function signs(s) { var p = pctsOf(s), a = { up: 0, down: 0 }; Object.keys(p).forEach(function (id) { a[p[id] > 0 ? 'up' : 'down']++; }); return a; }
  function optName(s, k) { var g = signs(s); return { more: lateOf(s) || !g.down ? (g.down ? 'Adjust orders' : 'Order more') : (g.up ? 'Adjust orders' : 'Order less'), early: 'Order early', fly: 'Fly fast sellers', divert: 'Use the other hub' }[k]; }
  // options that can make a difference here
  function usable(s, k) {
    var ids = hit(s), l = lateOf(s), p = pctsOf(s), pr = get('demand', s, 'product'), c = shutOf(s); if (k === 'more') return !!l || Object.keys(p).length > 0;
    if (k === 'divert') return !!c && c.hub && CT.ENG.canDivert(NET, c.id); if (c && (k === 'fly' || get('demand', s, 'start') > 0)) return true;
    var up = ids.some(function (id) { return !NODE[id].road && p[id] > 0; }), late = !!(l && l.sea);
    return k === 'early' ? up || late : late || (up && (pr === 'all' || pr === NET.products[0].id));
  }
  function mixes(s) {
    var on = ['divert', 'more', 'early', 'fly'].filter(function (k) { return s[k] && usable(s, k); }), out = [];
    for (var b = 1; b < 1 << on.length; b++) out.push(on.filter(function (k, i) { return b >> i & 1; }));
    return out.sort(function (x, y) { return x.length - y.length; });
  }
  function mixName(s, m) { return m.length ? cap(m.map(function (k) { return low(optName(s, k)); }).join(' + ')) : 'Current plan'; }
  function scope(runs, ids) {       // sales and orders in the places affected, average of the futures
    var d = 0, l = 0, n = 0, f = 0; runs.forEach(function (r) { ids.forEach(function (id) { n += r.linesAt[id] || 0; f += r.fullAt[id] || 0; d += (r.demandAt[id] || 0) / runs.length; l += (r.lostAt[id] || 0) / runs.length; }); });
    return { lost: l, otif: n ? 100 * f / n : 100, fill: d ? 100 - 100 * l / (d * E.price) : 100 };
  }
  function pack(runs, ids) { return Object.assign(CT.averageOf(runs), { runs: runs, at: scope(runs, ids) }); }
  // one step at a time, so the page never freezes
  function deRun(s, done, alive, now) {      // now: all at once, for the copilot
    var cs = costs(s), ids = hit(s), M = mixes(s), r = { s: s, ids: ids, opts: [], best: null }, steps = [function () { r.base = pack(CT.futures({}), ids.length ? ids : groupNodes('ALL')); }, function () { r.same = pack(CT.futures(ids.length ? twin(s) : cs), ids.length ? ids : groupNodes('ALL')); }];
    M.forEach(function (m) { steps.push(function () { var x = pack(CT.futures(twin(s, m.join('+'))), ids); x.mix = m; x.v = CT.versus(x.runs, r.same.runs); r.opts.push(x); }); });
    var later = function (f) { if (now) f(); else setTimeout(f, 0); }, next = function () {
      if (alive && !alive()) return;
      var f = steps.shift(); if (f) { f(); later(next); return; }
      if (r.dry === undefined) r.opts.forEach(function (o) { if (o.v.net > 500 && o.v.wins >= o.v.n / 2 && (!r.best || o.v.net > r.best.v.net + 1000)) r.best = o; });
      if (r.best && r.dry === undefined) { r.dry = CT.versus(CT.futures(dryRun(s, r.best.mix.join('+'))), CT.futures(cs)).net; later(next); return; }
      r.keep = !r.best; r.rec = r.best || r.same;
      r.service = null; r.opts.forEach(function (o) { if (o !== r.best && o.v.net > 0 && o.v.wins >= o.v.n / 2 && r.rec.at.lost - o.at.lost > 50000 && (!r.service || o.at.lost < r.service.at.lost)) r.service = o; });
      done(r);
    };
    next();
  }
  function moreText(s) {
    var g = signs(s), l = lateOf(s), d = changed('demand', s).filter(function (x) { return x.k.slice(0, 2) === 'd:'; }), one = d.length === 1 ? d[0] : null, out = [];
    if (one) { var v = get('demand', s, one.k), id = one.k.slice(2); out.push('order ' + Math.abs(v) + '% ' + (v < 0 ? 'less' : 'more') + ' for ' + (id === 'ALL' ? 'every place' : (NODE[id] ? (NODE[id].type === 'hub' ? 'the islands fed by ' : '') + name(id) : placeName(id).replace('All', 'all')))); }
    else if (g.up || g.down) out.push('change orders in step with demand in each place');
    if (l && l.road) out.push((out.length ? '' : 'order ') + many(l.road, 'extra day') + ' of stock where trucks run late'); if (l && l.sea) out.push((out.length ? '' : 'order ') + many(l.sea, 'extra day') + ' of stock where vessels run late');
    return list(out);
  }
  function doing(s, m) { return list(m.map(function (k) { return { more: moreText(s), early: 'bring the next vessel orders forward to tomorrow', fly: 'fly fast sellers where stock will run out first', divert: shutOf(s) ? 'send vessels through ' + otherHub(shutOf(s).id).name + ' while ' + name(shutOf(s).id) + ' is closed' : '' }[k]; })); }
  function deTitle(r) {
    if (!r.ids.length) return changed('demand', r.s).length ? 'Keep the current orders' : 'Nothing has changed, so keep the current plan';
    if (r.keep) return 'Keep the current orders';
    return cap(doing(r.s, r.best.mix)) + (r.best.mix.indexOf('more') >= 0 ? ', from tomorrow until the change ends' : '');
  }
  function deWhy(r) {
    var s = r.s, out = [], b = r.best, sm = r.same, margin = b ? (b.sold - sm.sold) * E.price * get('demand', s, 'margin') / 100 : 0, cost = b ? b.cost - sm.cost : 0;
    if (!r.ids.length) {
      var hurt = r.same.profit - r.base.profit; if (!changed('demand', s).length) return ['Add a change to see what it does.'];
      return ['<b>Only costs change here.</b> No place needs different stock, so ordering differently would not help.', '<b>What it costs us:</b> ' + (Math.abs(hurt) < 500 ? 'almost nothing.' : money(Math.abs(hurt)) + (hurt < 0 ? ' less' : ' more') + ' profit than today over the next ' + Math.round((H - T) / 7) + ' weeks.')];
    }
    if (r.keep) {
      if (!r.opts.length) return ['No option is allowed, so there is nothing to compare.'];
      var o = r.opts.slice().sort(function (x, y) { return y.v.net - x.v.net; })[0];
      return ['<b>No option pays back.</b> The closest, ' + low(mixName(s, o.mix)) + ', ' + (o.v.net < 0 ? 'loses ' + money(-o.v.net) + ' of profit on average' : 'gains only ' + money(o.v.net) + ' on average') + ' and is better in ' + o.v.wins + ' of ' + o.v.n + ' futures.',
        signs(s).down && !signs(s).up ? 'The stock already ordered will still sell once demand returns.' : shutOf(s) ? 'The stock already on the shelves carries most places through.' : 'Stock already on the way covers most of the change.'];
    }
    out.push(b.at.lost < sm.at.lost ? '<b>Fewer lost sales.</b> ' + money(b.at.lost) + ' in the places affected, instead of ' + money(sm.at.lost) + ' if we change nothing.' : '<b>Less stock to carry.</b> Lost sales stay about the same.');
    out.push('<b>It pays for itself.</b> It earns ' + money(margin) + ' more margin and costs ' + (cost > 0 ? money(cost) + ' more' : money(-cost) + ' less') + ' to run.');
    out.push('<b>' + (b.v.wins >= 0.8 * b.v.n ? 'It is a safe bet.' : 'It is likely, not certain.') + '</b> Better than changing nothing in ' + b.v.wins + ' of ' + b.v.n + ' possible futures.');
    if (r.dry > 2000 && r.dry > 0.25 * b.v.net) out.push('<b>Part of this is a planning gap.</b> ' + (r.dry >= b.v.net ? 'All' : money(r.dry)) + ' of the gain is there even without the change, because planned stock is low here. Raise that with S&amp;OP.');
    else out.push('<b>If the change never comes:</b> ' + (r.dry < -500 ? 'it costs ' + money(-r.dry) + '.' : 'it makes almost no difference.'));
    if (r.service) out.push('<b>If service matters more:</b> ' + low(mixName(s, r.service.mix)) + ' cuts lost sales by a further ' + money(b.at.lost - r.service.at.lost) + ', for ' + money(b.v.net - r.service.v.net) + ' less profit.');
    return out;
  }
  function deRows(a, b) {
    var m = function (v, up, dn) { return diff(Math.abs(v) >= 500 ? v : 0, money, up, dn); }, f = +(b.at.fill.toFixed(1)) - +(a.at.fill.toFixed(1)), c = +(b.cts.toFixed(1)) - +(a.cts.toFixed(1)), pt = function (v) { return v.toFixed(1) + ' points'; };
    return [['Profit', money(a.profit), money(b.profit), m(b.profit - a.profit, ' more', ' less'), b.profit > a.profit], ['Lost sales *', money(a.at.lost), money(b.at.lost), m(b.at.lost - a.at.lost, ' more', ' less'), b.at.lost < a.at.lost], ['On time in full *', a.at.otif.toFixed(1) + '%', b.at.otif.toFixed(1) + '%', diff(+(+b.at.otif.toFixed(1) - +a.at.otif.toFixed(1)).toFixed(1), pt, ' higher', ' lower'), b.at.otif > a.at.otif], ['Order fill *', a.at.fill.toFixed(1) + '%', b.at.fill.toFixed(1) + '%', diff(+f.toFixed(1), pt, ' higher', ' lower'), f > 0],
      ['Cash in stock', money(a.stock), money(b.stock), m(b.stock - a.stock, ' more', ' less'), null], ['Cost to serve', a.cts.toFixed(1) + '%', b.cts.toFixed(1) + '%', diff(+c.toFixed(1), pt, ' higher', ' lower'), c < 0]];
  }
  function deOptions(r) {
    var s = r.s, row = function (o) {
      return '<tr' + (o === r.best || (!o.mix && r.keep) ? ' class="selrow"' : '') + '><td>' + (o === r.best || (!o.mix && r.keep) ? '<b>' + mixName(s, o.mix || []) + '</b> <span class="pill resolved">recommended</span>' : mixName(s, o.mix || [])) + '</td><td class="r">' + money(o.at.lost) + '</td><td class="r">' + o.at.otif.toFixed(1) + '%</td><td class="r">' + (o.mix ? '<span class="' + (o.v.net >= 0 ? 'pos' : 'neg') + '">' + sgn(o.v.net) + '</span>' : '<span class="mut">starting point</span>') + '</td><td>' + (o.mix ? '<span class="odds' + (o.v.net > 0 && o.v.wins >= o.v.n / 2 ? ' ok' : '') + '"><i><u style="width:' + 100 * o.v.wins / o.v.n + '%"></u></i>' + o.v.wins + ' of ' + o.v.n + '</span>' : '') + '</td></tr>';
    };
    var off = ['divert', 'more', 'early', 'fly'].filter(function (k) { return s[k] && !usable(s, k) && (k !== 'divert' || shutOf(s)); });
    var best4 = r.opts.slice().sort(function (a, b) { return (b === r.best) - (a === r.best) || b.v.net - a.v.net; }), cutN = Math.max(0, best4.length - 4); best4 = best4.slice(0, 4);
    return '<table class="grid small"><thead><tr><th>Option</th><th class="r">Lost sales *</th><th class="r">On time in full *</th><th class="r">Profit</th><th>Better in</th></tr></thead><tbody>' + [r.same].concat(best4).map(row).join('') + '</tbody></table>' + (cutN ? '<p class="mut" style="margin-top:8px">' + many(cutN, 'weaker mix').replace('mixs', 'mixes') + ' also tested and not shown.</p>' : '') +
      (off.length && r.ids.length ? '<p class="mut" style="margin-top:8px">Not tested here: ' + list(off.map(function (k) { return low(optName(s, k)); })) + '. ' + (hit(s).every(function (id) { return NODE[id].road; }) ? 'Trucks already leave every 1 to 3 days.' : 'It would not help with this change.') + '</p>' : '');
  }
  function deWhen(r, alive) {
    var el = $('#labwhen'), s = r.s, mix = (r.best ? r.best.mix : (r.opts[0] || { mix: ['more'] }).mix).join('+'), out = {}, shut = shutOf(s), by = shut && !lateOf(s) && !Object.keys(pctsOf(s)).length ? shut.key : 'len', now = get('demand', s, by), xs = [7, 14, 21, 28], jobs, vary = {}; if (xs.indexOf(now) < 0) xs = xs.concat(now).sort(function (a, b) { return a - b; });
    if (!r.ids.length) { el.innerHTML = '<p class="mut">Nothing to test: no place sells or receives differently.</p>'; return; }
    jobs = xs.map(function (x) { return function () { var q = Object.assign({}, s, { v: (vary[by] = x, Object.assign({}, s.v, vary)) }); out[x] = CT.versus(CT.futures(twin(q, mix)), CT.futures(twin(q))).net; }; });
    var next = function () {
      if (!alive()) return; var f = jobs.shift(); if (f) { f(); setTimeout(next, 0); return; }
      var act = low(mixName(s, mix.split('+'))), all = xs.every(function (x) { return out[x] > 500; }), none = xs.every(function (x) { return out[x] <= 500; }), one = xs.filter(function (x) { return out[x] > 500; })[0];
      $('#labwhen').innerHTML = '<p><b>' + (all ? cap(act) + ' pays however long it lasts.' : (none ? cap(act) + ' does not pay at any length tested.' : cap(act) + ' pays from ' + many(one, 'day') + '.')) + '</b></p>' +
        CT.lineChart(xs.map(function (x) { return x + ' days'; }), [{ name: '', color: C.ok, data: xs.map(function (x) { return out[x]; }) }], { fmt: money, target: 0, targetLabel: 'same as changing nothing', marker: xs.indexOf(now), markerLabel: 'this scenario' });
    };
    setTimeout(next, 0);
  }

  // ================================================================ the Excel file: summary, the plan itself, every assumption
  var view = null;      // what is on screen below the list: { kind, s, r, left }
  function plain(t) { return t.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&rarr;/g, '→').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'"); }
  function longDate(d) { return CT.dateOf(d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); }
  // a full table on its own sheet. cols: [heading, width, style, total?]; a cell with f is a formula, where # stands for its row
  function tableSheet(nm, head, sub, cols, body, land) {
    var rows = [[{ v: head, s: 'title' }], [{ v: sub, s: 'sub' }], [], cols.map(function (c) { return { v: c[0], s: c[2] === 'text' || c[2] === 'date' ? 'head' : 'headr' }; })], X = window.CTXlsx, first = 5, last = 4 + body.length;
    body.forEach(function (b) { var n = rows.length + 1; rows.push(b.map(function (c, i) { return c && typeof c === 'object' && !(c instanceof Date) ? { v: c.v, s: c.s || cols[i][2], f: c.f && c.f.replace(/#/g, n) } : { v: c, s: cols[i][2] }; })); });
    if (body.length > 1 && cols.some(function (c) { return c[3]; })) rows.push(cols.map(function (c, i) {
      if (!c[3]) return { v: i ? '' : 'Total', s: 'ttext' }; var st = { int: 'tint', usd: 'tusd', dint: 'tdint', dusd: 'tdusd', dec: 'tdec' }[c[2]];
      return { v: body.reduce(function (t, b) { var x = b[i]; return t + +(x && typeof x === 'object' ? x.v : x); }, 0), s: st, f: 'SUM(' + X.col(i) + first + ':' + X.col(i) + last + ')' };
    }));
    return { name: nm, cols: cols.map(function (c) { return c[1]; }), rows: rows, freeze: 4, land: land !== false, grid: true, heights: { 3: 30 }, filter: body.length > 1 ? 'A4:' + X.col(cols.length - 1) + last : '' };
  }
  function prod(id) { return NET.products.filter(function (p) { return p.id === id; })[0].name; }
  function region(n) { return { MX: 'Mexico', CO: 'Colombia', ISL: 'Islands' }[country(n)]; }
  function roadKm(id) { return Math.round(NET.km(NODE[NODE[id].source], NODE[id]) * 1.25); }
  var kg = E.kgPerCase / 1000, SAMPLE = ' Synthetic data, sample carrier names.';
  // both plans: one row per truck, then what is on each truck, each place, each cost, and every scenario so far
  function trSheets(v) {
    var s = v.s, r = v.r, ch = changes(s), K = DAY.conf(ch), day = longDate(T + 1), by = {}; r.orders.forEach(function (o) { by[o.id] = o; });
    var ref = function (i) { return 'TR-' + (i < 9 ? '0' : '') + (i + 1); }, far = function (t) { var a = t.stops[0].id, b = t.stops[1]; return b ? roadKm(a) + Math.round(NET.km(NODE[a], NODE[b.id]) * 1.25) : roadKm(a); }, late = function (t) { return CT.dateOf(Math.max.apply(null, t.stops.map(function (x) { return by[x.id].arrives; }))); };
    var hired = function (p, f) { var lim = 0, n = 0; r.orders.forEach(function (o) { if (o.fleet === f) lim += o.trucks; }); lim = Math.max(0, lim - (ch.missing[f] || 0)); p.trucks.forEach(function (t) { if (t.fleet === f) n++; }); return Math.max(0, n - lim) / (n || 1); };
    var plan = function (nm, head, p) {
      return tableSheet(nm, head, 'Leaving ' + day + '. Cost is what the carrier bills for each truck.' + (p.hired ? ' ' + many(p.hired, 'truck') + ' must be hired on the day, for ' + usd(p.hireCost) + ' more.' : '') + SAMPLE,
        [['Truck', 9, 'text'], ['Carrier', 20, 'text'], ['From', 16, 'text'], ['Route', 28, 'text'], ['Stops', 7, 'int'], ['Truck type', 11, 'text'], ['Cases', 9, 'int', 1], ['Pallets', 8, 'int', 1], ['Weight, t', 9, 'dec', 1], ['Volume, m³', 9, 'dec', 1], ['Truck holds, cases', 11, 'int', 1], ['How full', 8, 'pct'], ['Distance, km', 10, 'int', 1], ['Last stop on', 18, 'date'], ['Sales value', 12, 'usd', 1], ['Cost', 11, 'usd', 1], ['Cost to serve', 9, 'pct'], ['On time chance', 9, 'pct']],
        p.trucks.map(function (t, i) {
          var q = Math.round(t.stops.reduce(function (x, y) { return x + y.cases; }, 0)), ok = t.stops.reduce(function (x, y, j) { return x + y.cases * Math.max(0, by[y.id].onTime - DAY.A.farLate * (ch.longer[y.id] || 0) - (j ? DAY.A.secondLate : 0) - hired(p, t.fleet) * DAY.A.hiredLate); }, 0) / (q || 1), price = K.price || E.price;
          return [ref(i), by[t.stops[t.stops.length - 1].id].carrier, name(NODE[t.stops[0].id].source), t.stops.map(function (x) { return name(x.id); }).join(', then '), t.stops.length, t.big ? 'Bigger' : 'Standard', q, Math.ceil(q / E.palletCases - 1e-9), { v: q * kg, f: 'G#*' + kg }, { v: q * E.m3PerCase, f: 'G#*' + E.m3PerCase }, t.size, { v: q / t.size, f: 'G#/K#' }, far(t), late(t), { v: q * price, f: 'G#*' + price }, t.cost, { v: t.cost / (q * price), f: 'P#/O#' }, Math.min(1, ok)];
        }));
    };
    var out = [plan('Truck plan', 'Recommended truck plan', r.best)], loads = [];
    // products share the space on a truck in the same proportions as the orders for that place
    r.best.trucks.forEach(function (t, i) { t.stops.forEach(function (x, j) { var o = by[x.id], all = Object.keys(o.mix), left = Math.round(x.cases); all.forEach(function (pid, n) { var q = n === all.length - 1 ? left : Math.min(left, Math.round(x.cases * o.mix[pid] / o.cases)); left -= q; if (q > 0) loads.push([ref(i), j + 1, name(x.id), region(NODE[x.id]), prod(pid), q, Math.ceil(q / E.palletCases - 1e-9), { v: q * kg, f: 'F#*' + kg }, { v: q * (K.price || E.price), f: 'F#*' + (K.price || E.price) }, CT.dateOf(o.arrives)]); }); }); });
    out.push(tableSheet('Load list', 'What goes on each truck', 'Recommended plan, leaving ' + day + '. Products are split as in the orders for each place. Synthetic data.', [['Truck', 9, 'text'], ['Stop', 7, 'int'], ['Deliver to', 18, 'text'], ['Country', 12, 'text'], ['Product', 18, 'text'], ['Cases', 10, 'int', 1], ['Pallets', 9, 'int', 1], ['Weight, t', 10, 'dec', 1], ['Sales value', 13, 'usd', 1], ['Arrives on', 18, 'date']], loads));
    out.push(plan('Current plan', 'Current truck plan, same scenario', r.same));
    var share = function (p, id, f) { return p.trucks.reduce(function (x, t) { var q = t.stops.reduce(function (y, z) { return y + z.cases; }, 0); return x + t.stops.reduce(function (y, z) { return y + (z.id === id ? f(t, z.cases / q) : 0); }, 0); }, 0) + p.held.reduce(function (x, h) { return x + (h.id === id && f === money1 ? h.cost : 0); }, 0); }, money1 = function (t, w) { return t.cost * w; };
    out.push(tableSheet('By place', 'Each place, current against recommended', 'Leaving ' + day + '. The cost of a shared truck is split by cases. Hired trucks are not included. Synthetic data.', [['Place', 18, 'text'], ['Country', 12, 'text'], ['Supplied from', 17, 'text'], ['Orders booked', 10, 'int', 1], ['Orders in this scenario', 12, 'int', 1], ['Days of stock left', 10, 'dec'], ['Truck every, days', 10, 'int'], ['Distance, km', 10, 'int'], ['Trucks booked', 9, 'int', 1], ['Cost, current plan', 13, 'usd', 1], ['Cost, recommended', 14, 'usd', 1], ['Difference', 12, 'dusd', 1]],
      r.orders.map(function (o) { var q = o.cases * (1 + ((ch.volAt[o.id] !== undefined ? ch.volAt[o.id] : ch.vol) || 0) / 100), a = share(r.same, o.id, money1), b = share(r.best, o.id, money1); return [name(o.id), region(NODE[o.id]), name(NODE[o.id].source), o.cases, Math.round(q), o.cover, o.every, roadKm(o.id), o.trucks, a, b, { v: b - a, f: 'K#-J#' }]; })));
    // the bill, part by part
    var parts = function (p, c2) {
      var o = {}, k2 = DAY.conf(c2), add = function (k, x) { o[k] = (o[k] || 0) + x; };
      p.trucks.forEach(function (t) { var id = t.stops[t.stops.length - 1].id, f2 = 1 + ((c2.longer && c2.longer[id]) || 0) / 100; Object.keys(DAY.A.share).forEach(function (k) { add(k, DAY.A.truck * by[id].rate * (t.big ? k2.bigCost : 1) * (1 + (c2.rate || 0) / 100) * DAY.A.share[k] * (1 + (c2[k] || 0) / 100) * (DAY.A.far[k] ? f2 : 1) / (k === 'fuel' ? 1 + (c2.mpg || 0) / 100 : 1)); }); if (t.stops.length > 1) add('stop', k2.stop); });
      o.hire = p.hireCost; o.wait = p.later; return o;
    }, z = parts(r.base, {}), a = parts(r.same, ch), b = parts(r.best, ch), LAB = { fuel: 'Fuel', wage: 'Driver wages', lease: 'Truck lease', maint: 'Maintenance and tyres', ins: 'Insurance', toll: 'Tolls', other: 'Permits and other', stop: 'Second-stop fees', hire: 'Trucks hired on the day', wait: 'Loads sent later' };
    out.push(tableSheet('Cost breakdown', 'Where the truck cost goes', 'Leaving ' + day + '. Cost shares are assumed.', [['Cost', 26, 'text'], ['Today', 13, 'usd', 1], ['Current plan, this scenario', 16, 'usd', 1], ['Recommended plan', 16, 'usd', 1], ['Difference', 13, 'dusd', 1], ['Share of recommended', 14, 'pct']], Object.keys(LAB).map(function (k) { return [LAB[k], z[k] || 0, a[k] || 0, b[k] || 0, { v: (b[k] || 0) - (a[k] || 0), f: 'D#-C#' }, (b[k] || 0) / r.best.cost]; }), false));
    var L = lab.transport.list.indexOf(s) >= 0 ? lab.transport.list : [s];
    out.push(tableSheet('All scenarios', 'Every scenario run so far', 'Tomorrow\'s trucks. Synthetic data.', [['Scenario', 30, 'text'], ['What changes', 44, 'text'], ['Cost, current plan', 13, 'usd'], ['Cost, recommended', 14, 'usd'], ['Saves', 12, 'usd'], ['Cost to serve, current', 11, 'pct'], ['Cost to serve, recommended', 14, 'pct'], ['On time in full, current', 11, 'pct'], ['On time in full, recommended', 14, 'pct'], ['Trucks, current', 9, 'int'], ['Trucks, recommended', 14, 'int']],
      L.map(function (x) { var q = trResult(x); return [title('transport', x), auto('transport', x), q.same.cost, q.best.cost, { v: q.same.cost - q.best.cost, f: 'C#-D#' }, q.same.pct / 100, q.best.pct / 100, q.same.otif / 100, q.best.otif / 100, q.same.n, q.best.n]; })));
    return out;
  }
  function deSheets(v) {
    var s = v.s, r = v.r, len = get('demand', s, 'len'), out = [], N = CT.FUTURES;
    var ord = function (sc) { var o = {}; CT.runScenario(sc).trips.forEach(function (t) {
      if (t.orderDay <= T || t.orderDay > T + len || NODE[t.to].type !== 'market' || (t.transfer && t.kind !== 'air')) return; var how = t.kind === 'road' ? 'Truck' : (t.kind === 'air' ? 'Air' : 'Vessel'), k = [1000 + t.orderDay, t.to, how].join('|'), x = o[k] = o[k] || { n: 0, at: 0, from: t.from, by: CT.carrierOf(t) };
      x.n += t.load; x.at = Math.max(x.at, t.milestones.arrived.planned); Object.keys(t.contents).forEach(function (p) { x[p] = (x[p] || 0) + t.contents[p]; }); }); return o; };
    var A0 = ord(r.ids.length ? twin(s) : {}), B0 = r.best ? ord(twin(s, r.best.mix.join('+'))) : A0, none = { n: 0 }, ks = Object.keys(Object.assign({}, A0, B0)).sort();
    out.push(tableSheet('Orders', 'Every order over the next ' + many(len, 'day'), 'Shaded places have an order that changes. Cases, in one example of the ' + N + ' possible futures.' + SAMPLE, [['Order on', 18, 'date'], ['Place', 22, 'text'], ['Region', 11, 'text'], ['From', 17, 'text'], ['Goes by', 9, 'text'], ['Carrier', 20, 'text'], ['Planned arrival', 18, 'date'], ['Current plan', 11, 'int', 1], ['Recommended plan', 14, 'int', 1], ['Change', 10, 'dint', 1]].concat(NET.products.map(function (p) { return [p.name + ', recommended', 14, 'int', 1]; }), [['Weight, t', 10, 'dec', 1], ['Sales value', 13, 'usd', 1]]),
      ks.map(function (k) { var x = k.split('|'), a = A0[k] || none, b = B0[k] || none, q = b.n ? b : a, i = Math.round(a.n), j = Math.round(b.n); return [CT.dateOf(+x[0] - 1000), { v: name(x[1]), s: i !== j ? 'mark' : 'text' }, region(NODE[x[1]]), name(q.from), x[2], q.by, CT.dateOf(q.at), i, j, { v: j - i, f: 'I#-H#' }].concat(NET.products.map(function (p) { return Math.round(b[p.id] || 0); }), [{ v: j * kg, f: 'I#*' + kg }, { v: j * E.price, f: 'I#*' + E.price }]); })));
    var mean = function (runs, k, id) { return runs.reduce(function (t, x) { return t + (x[k][id] || 0); }, 0) / runs.length; }, pc2 = pctsOf(s), a = r.same.runs, b = r.rec.runs, now = CT.runScenario({}).days[T - 1].stock;
    out.push(tableSheet('By place', 'Each place, current against recommended', 'Averages of ' + N + ' possible futures over the next ' + Math.round((H - T) / 7) + ' weeks. Synthetic data.', [['Place', 24, 'text'], ['Region', 11, 'text'], ['Supplied from', 18, 'text'], ['Demand change, %', 10, 'num'], ['Demand, cases', 12, 'int', 1], ['Lost sales, current', 13, 'usd', 1], ['Lost sales, recommended', 14, 'usd', 1], ['Difference', 13, 'dusd', 1], ['Order fill, current', 10, 'pct'], ['Order fill, recommended', 14, 'pct'], ['On time in full, current', 11, 'pct'], ['On time in full, recommended', 14, 'pct']],
      MARKETS.map(function (n) { var d = mean(b, 'demandAt', n.id), la = mean(a, 'lostAt', n.id), lb = mean(b, 'lostAt', n.id); return [n.name, region(n), name(n.source), pc2[n.id] || 0, d, la, lb, { v: lb - la, f: 'G#-F#' }, { v: 1 - la / (d * E.price), f: '1-F#/(E#*' + E.price + ')' }, { v: 1 - lb / (d * E.price), f: '1-G#/(E#*' + E.price + ')' }, mean(a, 'fullAt', n.id) / mean(a, 'linesAt', n.id), mean(b, 'fullAt', n.id) / mean(b, 'linesAt', n.id)]; })));
    var st = []; MARKETS.forEach(function (n) { NET.products.forEach(function (p) { var x = now[n.id][p.id]; st.push([n.name, region(n), p.name, x.onHand, x.inTransit, x.daysCover, x.demand, { v: (x.onHand + x.inTransit) * E.price, f: '(D#+E#)*' + E.price }, { healthy: 'Healthy', low: 'Low', out: 'Out of stock', excess: 'Too much' }[x.health] || cap(String(x.health).replace(/_/g, ' '))]); }); });
    out.push(tableSheet('Stock today', 'Stock in every place, by product', 'At the end of ' + longDate(T) + '. Synthetic data.', [['Place', 24, 'text'], ['Region', 11, 'text'], ['Product', 17, 'text'], ['On hand, cases', 12, 'int', 1], ['On the way, cases', 12, 'int', 1], ['Days of stock', 10, 'dec'], ['Sold today, cases', 12, 'int', 1], ['Sales value of stock', 14, 'usd', 1], ['Status', 14, 'text']], st, false));
    var m = get('demand', s, 'margin') / 100, pf = function (x) { return x.sold * E.price * m - x.cost; }, lost = function (x) { return r.ids.length ? r.ids.reduce(function (t, id) { return t + (x.lostAt[id] || 0); }, 0) : (x.demand - x.sold) * E.price; };
    out.push(tableSheet('Futures', 'Every possible future, one by one', 'Each future has its own demand and delays. Both plans face the same ones. Lost sales are for the places affected. Synthetic data.', [['Future', 10, 'text'], ['Profit, current plan', 15, 'usd'], ['Profit, recommended', 15, 'usd'], ['Difference', 13, 'dusd'], ['Better?', 9, 'text'], ['Lost sales, current', 14, 'usd'], ['Lost sales, recommended', 14, 'usd'], ['Difference', 13, 'dusd'], ['Late trips, current', 10, 'int'], ['Late trips, recommended', 14, 'int']],
      a.map(function (x, i) { var y = b[i], p1 = pf(x), p2 = pf(y), l1 = lost(x), l2 = lost(y); return ['Future ' + (i + 1), p1, p2, { v: p2 - p1, f: 'C#-B#' }, p2 - p1 > 0.5 ? 'Yes' : (r.keep ? 'Same' : 'No'), l1, l2, { v: l2 - l1, f: 'G#-F#' }, x.late, y.late]; })));
    var L = lab.demand.list.filter(function (x) { return memo[key(x)]; }); if (L.indexOf(s) < 0) L = [s];
    out.push(tableSheet('All scenarios', 'Every scenario run so far', 'Averages of ' + N + ' possible futures. Lost sales and on time in full are for the places affected. Synthetic data.', [['Scenario', 30, 'text'], ['What changes', 44, 'text'], ['We recommend', 34, 'text'], ['Lost sales, current', 14, 'usd'], ['Lost sales, recommended', 14, 'usd'], ['Profit it adds', 13, 'dusd'], ['Better in, futures', 10, 'int'], ['On time in full, current', 11, 'pct'], ['On time in full, recommended', 14, 'pct']],
      L.map(function (x) { var q = x === s ? r : memo[key(x)]; return [title('demand', x), auto('demand', x), q.keep ? 'Keep current orders' : mixName(x, q.best.mix), q.same.at.lost, q.rec.at.lost, q.keep ? 0 : q.best.v.net, q.keep ? 0 : q.best.v.wins, q.same.at.otif / 100, q.rec.at.otif / 100]; })));
    return out;
  }
  function sheets(v) {
    var kind = v.kind, s = v.s, r = v.r, out, road = kind === 'transport', left = v.left, right = road ? r.best : r.rec, c = function (x, st, f) { return { v: x, s: st, f: f }; };
    // ---- summary
    var rows = [[c('Scenario: ' + title(kind, s), 'title')], [c((road ? 'Trucks leaving ' : 'Changes from ') + longDate(T + 1) + '. Made with Foresight, a prototype with synthetic data.', 'sub')], [], [c('What changes', 'bold'), auto(kind, s)],
      [c('We recommend', 'bold'), c((road ? trTitle(r) : deTitle(r)), 'mark')], []], tall = {}, merge = ['B4:D4', 'B5:D5'], long = function (t) { var i = rows.length; rows.push([c(t, 'text')]); merge.push('A' + (i + 1) + ':D' + (i + 1)); tall[i] = 14 * Math.ceil(t.length / 118) + 3; };
    tall[3] = 14 * Math.ceil(auto(kind, s).length / 78) + 3; tall[4] = 14 * Math.ceil((road ? trTitle(r) : deTitle(r)).length / 82) + 3;
    rows.push([c('', 'head'), c(nameA(kind, s), 'headr'), c(nameB(kind, s), 'headr'), c('Difference', 'headr')]); tall[rows.length - 1] = 15 * Math.ceil(Math.max(nameA(kind, s).length, nameB(kind, s).length) / 24) + 4;
    // rounded as on screen, so the difference matches what the reader sees
    var add = function (t, a, b, st, d, q) { var n = rows.length + 1, k = q || { int: 1, usd: 1, usd2: 100, pct: 1000 }[st], pt = d === 'dpct'; a = Math.round(a * k) / k; b = Math.round(b * k) / k; rows.push([c(t, 'bold'), c(a, st), c(b, st), c(+((b - a) * (pt ? 100 : 1)).toFixed(4), d, pt ? 'ROUND((C' + n + '-B' + n + ')*100,1)' : 'C' + n + '-B' + n)]); };
    if (road) {
      add('Cases to deliver', left.cases, right.cases, 'int', 'dint'); add('Truck cost', left.cost, right.cost, 'usd', 'dusd'); add('Cost to serve', left.pct / 100, right.pct / 100, 'pct', 'dpct'); add('Cost per case', left.perCase, right.perCase, 'usd2', 'dusd2');
      add('On time in full', left.otif / 100, right.otif / 100, 'pct', 'dpct'); add('Trucks', left.n, right.n, 'int', 'dint'); add('How full they are', left.fill / 100, right.fill / 100, 'pct', 'dpct', 100);
    } else {
      add('Profit', left.profit, right.profit, 'usd', 'dusd'); add('Lost sales, places affected', left.at.lost, right.at.lost, 'usd', 'dusd'); add('On time in full, places affected', left.at.otif / 100, right.at.otif / 100, 'pct', 'dpct');
      add('Order fill, places affected', left.at.fill / 100, right.at.fill / 100, 'pct', 'dpct'); add('Cash in stock', left.stock, right.stock, 'usd', 'dusd'); add('Cost to serve', left.cts / 100, right.cts / 100, 'pct', 'dpct');
    }
    rows.push([], [c('Why', 'sec')]); (road ? trWhy(r) : deWhy(r)).forEach(function (w) { long(plain(w)); });
    rows.push([], [c('Options tested', 'sec')]);
    if (road) {
      rows.push([c('Option', 'head'), c('Trucks', 'headr'), c('Truck cost', 'headr'), c('On time in full', 'headr'), c('Cost to serve', 'headr'), c('Saves', 'headr')]);
      var al = allowed(s), ch = changes(s), opt = function (t, p, st) { rows.push([c(t, st || 'text'), c(p.n, 'int'), c(p.cost, 'usd'), c(p.otif / 100, 'pct'), c(p.pct / 100, 'pct'), c(r.same.cost - p.cost, 'usd')]); };
      opt('Current plan', r.same); if (al.two) opt('Two-stop runs only', DAY.best(r.orders, ch, { two: true })); if (al.big) opt('Bigger trucks only', DAY.best(r.orders, ch, { big: al.big })); if (al.hold) opt('Hold part loads only', DAY.best(r.orders, ch, { hold: al.hold })); if (!r.keep) opt(usedText(r.best) + ' (recommended)', r.best, 'mark');
    } else {
      rows.push([c('Option', 'head'), c('Lost sales', 'headr'), c('Profit against current plan', 'headr'), c('Better in, of ' + CT.FUTURES + ' futures', 'headr'), c('On time in full', 'headr'), c('Cost to serve', 'headr')]); tall[rows.length - 1] = 28;
      rows.push([c('Current plan', 'text'), c(r.same.at.lost, 'usd'), c('starting point', 'num'), c('–', 'num'), c(r.same.at.otif / 100, 'pct'), c(r.same.cts / 100, 'pct')]); r.opts.slice().sort(function (a, b) { return b.v.net - a.v.net; }).forEach(function (o) { rows.push([c(mixName(s, o.mix) + (o === r.best ? ' (recommended)' : ''), o === r.best ? 'mark' : 'text'), c(o.at.lost, 'usd'), c(o.v.net, 'dusd'), c(o.v.wins, 'int'), c(o.at.otif / 100, 'pct'), c(o.cts / 100, 'pct')]); });
    }
    out = [{ name: 'Summary', cols: [44, 27, 27, 22, 15, 13], rows: rows, heights: tall, merge: merge }];
    out = out.concat(road ? trSheets(v) : deSheets(v));
    // ---- assumptions
    var g = [[c('Assumptions', 'title')], [c('Every parameter in this run. Shaded rows were changed for this scenario. All figures are assumed.', 'sub')], [], [c('Parameter', 'head'), c('Today', 'headr'), c('This scenario', 'headr'), c('Unit', 'head'), c('Note', 'head')]];
    params(kind).forEach(function (q) {
      g.push([c(q[0], 'sec')]); q[1].forEach(function (x) { var on = live(kind, s, x.k), val2 = x.opts ? c(x.opts.filter(function (o) { return o[0] === get(kind, s, x.k); })[0][1], 'num') : c(get(kind, s, x.k), 'num'); g.push([c(x.t, on ? 'mark' : 'text'), x.opts ? c(x.opts[0][1], 'num') : c(x.base === undefined ? 0 : x.base, 'num'), val2, x.opts ? 'choice' : (x.base === undefined ? '% change' : x.u), x.note ? cap(x.note) : (x.base === undefined ? '0 means as today' : 'Typed value replaces today\'s')]); });
    });
    g.push([c('What we can do', 'sec')]); OPTION[kind].forEach(function (o) { g.push([o[1], c('not used', 'num'), c(o[0] === 'big' ? (+s.big ? 'up to ' + s.big : 'not allowed') : (s[o[0]] ? 'allowed' : 'not allowed'), 'num'), 'choice', o[2]]); });
    g.push([c('Fixed in the model', 'sec')]);
    (road ? [['Truck on time, by lane', 100 * DAY.A.onTime, '%', 'Share of trucks that arrive on the planned day'], ['A second stop takes off', 100 * DAY.A.secondLate, 'points', 'From on time in full'], ['A truck hired on the day takes off', 100 * DAY.A.hiredLate, 'points', 'From on time in full'], ['10% longer road takes off', 1000 * DAY.A.farLate, 'points', 'From on time in full'], ['Other truck costs', 100 * DAY.A.share.other, '%', 'Share of a truck\'s cost'], ['Not checked in this model', 'no', '', 'Unloading slots and driver hours']] :
      [['Possible futures', CT.FUTURES, '', 'Results are the average of these'], ['Period measured', Math.round((H - T) / 7), 'weeks', 'Vessel orders placed now can arrive after the change ends'], ['Price of a case', E.price, '$', ''], ['Not checked in this model', 'no', '', 'Plant stock and vessel space']]).forEach(function (x) { var y = c(typeof x[1] === 'number' ? +x[1].toFixed(2) : x[1], 'num'); g.push([x[0], y, y, x[2] || '–', x[3] || 'Same in every scenario']); });
    out.push({ name: 'Assumptions', cols: [36, 16, 16, 14, 48], rows: g, freeze: 4, land: true, grid: true });
    return out;
  }
  function download() {
    if (!view) return; var v = view, d = new Date(), two = function (n) { return (n < 10 ? '0' : '') + n; };
    var file = v.kind + '-' + (title(v.kind, v.s).toLowerCase().replace(/\+/g, ' up ').replace(/ -(?=\d)/g, ' down ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'scenario') + '-' + d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + '.xlsx';
    var url = URL.createObjectURL(new Blob([window.CTXlsx.build(sheets(v))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })), a = document.createElement('a');
    a.href = url; a.download = file; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 10000); CT.log('Downloaded ' + file);
  }

  // ================================================================ the page
  var OPTION = {
    transport: [['two', 'Two-stop runs', 'Two places on the same road share a truck.'], ['big', 'Bigger trucks', 'Type how many the carrier can offer, 1 to 4.'], ['hold', 'Hold part loads', 'A small load waits for the next truck if stock allows.']],
    demand: [['more', 'Change order size', 'Orders move in step with the change.'], ['early', 'Order early', 'The next vessel orders go tomorrow.'], ['fly', 'Fly fast sellers', 'Air freight where stock runs out first.'], ['divert', 'Use the other hub', 'Only when a hub is closed: its vessels go through the other one.']]
  };
  function unitOf(x) { return x.base === undefined ? '%' : x.u; }
  function today(x) { return x.opts ? x.opts[0][1] : (x.base === undefined ? '' : (x.u.charAt(0) === '$' ? '$' + num(x.base) + x.u.slice(1) : num(x.base) + (x.u.charAt(0) === '%' ? '' : ' ') + x.u)); }
  function hint(x) { return x ? [x.base === undefined ? 'Type the change, such as 10 or -5.' : 'Today: ' + today(x) + '.', x.note ? cap(x.note) + '.' : ''].join(' ') : 'Start with a parameter or a place, type a value and add it.'; }
  // the builder: one line to add a change, the changes so far, and what the plan may use
  // parameters that need a place: one entry in the first drop-down, the places in the second
  var PLACED = {
    transport: [{ id: 'f:orders', t: 'Orders', has: /^(vol$|q:)/ }, { id: 'f:road', t: 'Longer road', has: /^far:/ }, { id: 'f:miss', t: 'Trucks missing', has: /^miss/ }],
    demand: [{ id: 'f:demand', t: 'Demand', has: /^d:/ }, { id: 'f:closed', t: 'Closed hub or port', has: /^c:/ }]
  };
  function placed(kind, k) { return PLACED[kind].filter(function (f) { return f.id === k || f.has.test(k); })[0] || null; }
  function placeKeys(kind, f) { var a = []; params(kind).forEach(function (g) { g[1].forEach(function (x) { if (f.has.test(x.k)) a.push(x.k); }); }); return a; }
  function placeOfKey(k) { return k === 'vol' ? 'All places' : (k === 'missMX' ? 'Mexico' : (k === 'missCO' ? 'Colombia' : placeName(k.slice(k.indexOf(':') + 1)))); }
  function whereSel(kind, f, cur, g) {
    if (!f && cur) return '<select data-where="1" aria-label="Place" disabled><option>No place needed</option></select>';
    var ask = !f; if (ask) f = PLACED[kind][0];      // a place picked first means its demand, or its orders on Transport
    var set = [['', []], ['Hubs', []], ['Mexico', []], ['Colombia', []], ['Islands', []]];
    placeKeys(kind, f).forEach(function (k) { var n = NODE[k.slice(k.indexOf(':') + 1)]; set[!n || k === 'vol' ? 0 : (n.type === 'hub' ? 1 : { MX: 2, CO: 3, ISL: 4 }[country(n)])][1].push(k); });
    return '<select data-where="1" aria-label="Place"' + g + '>' + (ask ? '<option value="">Choose a place</option>' : '') + set.map(function (q) { var o = q[1].map(function (k) { return '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' + esc(placeOfKey(k)) + '</option>'; }).join(''); return o && q[0] ? '<optgroup label="' + q[0] + '">' + o + '</optgroup>' : o; }).join('') + '</select>';
  }
  function optOf(kind, k) { return k.slice(0, 2) === 'o:' ? OPTION[kind].filter(function (o) { return o[0] === k.slice(2); })[0] : null; }
  function builder(kind) {
    var L = lab[kind], f = L.form, g = CT.guard('edit.scenarios'), edit = f.id !== 'new', o = L.pick ? optOf(kind, L.pick) : null, x = L.pick && !o ? par(kind, L.pick) : null, big = o && o[0] === 'big', typed = x || big;
    var chip = function (k, text, rm, cls) { return '<span class="chip ' + cls + '"><button data-chip="' + k + '"' + g + '>' + esc(text) + '</button><button class="x" data-off="' + k + '" aria-label="Remove ' + esc(rm) + '"' + g + '>&times;</button></span>'; };
    var a = changed(kind, f).map(function (y) { return chip(y.k, cap(words(kind, f, y)), y.t, ''); }).join(''), b = OPTION[kind].filter(function (q) { return f[q[0]] && (q[0] !== 'divert' || (shutOf(f) || {}).hub); }).map(function (q) { return chip('o:' + q[0], q[0] === 'big' ? 'Up to ' + many(+f.big, 'bigger truck') : q[1], q[1], 'do'); }).join('');
    var fam = L.pick && !o ? placed(kind, L.pick) : null, seen = {}, opt = function (v, t) { return '<option value="' + v + '"' + (v === (fam ? fam.id : L.pick) ? ' selected' : '') + '>' + esc(t) + '</option>'; };
    return '<div class="chead"><h2>' + (edit ? 'Change scenario: ' + esc(title(kind, L.list.filter(function (s) { return s.id === f.id; })[0] || f)) : 'New scenario') + '</h2>' + sel('data-tpl="1" aria-label="Start from a template"', [['', 'Start from a template']].concat(TEMPLATES[kind].map(function (t, i) { return [i, t[0]]; })), '', g) + '</div>' +
      '<div class="bline"><select data-pick="1" aria-label="Parameter"' + g + '><option value="">Choose a parameter</option><optgroup label="What we can do">' + OPTION[kind].map(function (q) { return opt('o:' + q[0], q[1]); }).join('') + '</optgroup>' + params(kind).map(function (q) { var in1 = q[1].map(function (y) { var f = placed(kind, y.k); if (!f) return opt(y.k, y.t); if (seen[f.id]) return ''; seen[f.id] = 1; return opt(f.id, f.t); }).join(''); return in1 ? '<optgroup label="What changes: ' + low(q[0].replace(', one at a time', '')) + '">' + in1 + '</optgroup>' : ''; }).join('') + '</select>' + whereSel(kind, fam, L.pick, g) +
      (x && x.opts ? sel('data-val="1" aria-label="Value"', x.opts, get(kind, f, x.k), g) : '<span class="num"><input type="text" inputmode="decimal" autocomplete="off" data-val="1" aria-label="Value"' + (typed ? '' : ' disabled') + g + ' value="' + (big ? f.big || '' : (x && f.v[x.k] !== undefined ? f.v[x.k] : '')) + '" placeholder="' + (o && !big ? 'No value needed' : 'Value') + '"><em>' + (big ? 'trucks' : (x ? unitOf(x) : '')) + '</em></span>') +
      '<button class="ghost" data-put="1"' + (x || o ? '' : ' disabled') + g + '>Add</button><span class="mut" id="labhint">' + esc(o ? o[2] : hint(x)) + '</span></div>' +
      '<div class="bfoot"><div class="chips">' + (a || '<span class="mut">No changes yet</span>') + '<span class="bar"></span>' + (b || '<span class="mut">No options, so the current plan stays</span>') + '</div>' +
      (edit ? '<button class="ghost" data-cancel="1">Cancel</button>' : '') + '<button class="primary" data-go="1"' + g + '>' + (edit ? 'Run again' : 'Run scenario') + '</button></div>' +
      '<div class="legend keyl"><span><i class="k1"></i>What changes</span><span><i class="k2"></i>What we can do</span></div>';
  }
  // runs the steps one by one and shows each result as it comes; the steps are spread over `total` ms so they can be read
  function progress(el, head, steps, total, done, cancel) {
    var i = 0, t0, each = total / steps.length, stop = false;
    el.innerHTML = '<div class="chead"><h2>Running: ' + esc(head) + '</h2><button class="ghost" data-stop="1">Cancel</button></div><div class="pbar" role="progressbar" aria-label="Simulation progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div><ol class="psteps" aria-live="polite">' + steps.map(function (s) { return '<li><span class="dot"></span><span>' + esc(s[0]) + '</span><b></b></li>'; }).join('') + '</ol>';
    var li = el.querySelectorAll('.psteps li'), bar = el.querySelector('.pbar'), here = function () { return !stop && document.body.contains(bar); };
    el.querySelector('[data-stop]').onclick = function (e) { e.stopPropagation(); stop = true; cancel(); };
    var next = function () {
      if (!here()) return; if (i === steps.length) { done(); return; }
      li[i].className = 'now'; t0 = Date.now(); bar.firstChild.style.transitionDuration = each + 'ms'; bar.firstChild.style.width = 100 * (i + 1) / steps.length + '%'; bar.setAttribute('aria-valuenow', Math.round(100 * i / steps.length));
      setTimeout(function () {
        if (!here()) return; var r = steps[i][1]();
        setTimeout(function () { if (!here()) return; li[i].className = 'ok'; li[i].querySelector('b').textContent = r || ''; i++; next(); }, Math.max(0, each - (Date.now() - t0)));
      }, 30);
    };
    next();
  }
  function trSteps(s) {
    var o = orders(), ch = changes(s), al = allowed(s), now = DAY.current(o, ch), cost = function (p) { return many(p.n, 'truck') + ', ' + usd(p.cost); }, gain = function (opt) { return function () { var v = now.cost - DAY.best(o, ch, opt).cost; return v > 1 ? 'saves ' + usd(v) : 'saves nothing'; }; };
    var l = [['Reading tomorrow\'s orders', function () { return many(o.length, 'place') + ', ' + num(now.cases) + ' cases'; }], ['Pricing the current plan', function () { return cost(DAY.current(o, ch)); }]];
    if (al.two) l.push(['Testing two-stop runs', gain({ two: true })]); if (al.big) l.push(['Testing bigger trucks', gain({ big: al.big })]); if (al.hold) l.push(['Testing loads that wait', gain({ hold: al.hold })]);
    return l.concat([['Finding the cheapest mix', function () { return cost(trResult(s).best); }], ['Checking on time in full', function () { return trResult(s).best.otif.toFixed(1) + '%'; }]]);
  }
  function deSteps(s) {
    var ids = hit(s), M = mixes(s), all = ids.length ? ids : groupNodes('ALL'), same, F = CT.FUTURES + ' possible futures', l = [];
    l.push(['Drawing ' + F, function () { return many(pack(CT.futures({}), all).runs.length, 'future'); }], ['Running the current plan through them', function () { same = pack(CT.futures(ids.length ? twin(s) : costs(s)), all); return money(same.at.lost) + ' lost sales'; }]);
    var try1 = function (m) { return CT.versus(CT.futures(twin(s, m.join('+'))), same.runs); }, say = function (v) { return sgn(v.net) + ' profit, better in ' + v.wins + ' of ' + v.n; }, pairs = M.filter(function (m) { return m.length > 1; });
    M.forEach(function (m) { if (m.length === 1 || pairs.length < 4) l.push(['Testing: ' + low(mixName(s, m)), function () { return say(try1(m)); }]); });
    // many mixes: a few at a time, showing the best so far
    if (pairs.length > 3) for (var i = 0, n = Math.ceil(pairs.length / 3), top = null; i < pairs.length; i += n) (function (set) { l.push(['Testing ' + many(set.length, 'combination'), function () { set.forEach(function (m) { var v = try1(m); if (!top || v.net > top.v.net) top = { m: m, v: v }; }); return 'best so far: ' + low(mixName(s, top.m)) + ', ' + sgn(top.v.net); }]); })(pairs.slice(i, i + n));
    l.push(['Choosing the best and checking on time in full', function () { return M.length ? 'done' : 'no option applies'; }]); return l;
  }
  function badge(k) { return '<span class="ab ' + k + '">' + k.toUpperCase() + '</span>'; }
  function runsHtml(kind, res, base) {
    var L = lab[kind], cur = shown(kind), can = CT.can('edit.scenarios'), road = kind === 'transport', two = function (a, b) { return a + '<div class="mut">' + b + '</div>'; }, cols = road ? ['Current plan', 'Recommended plan', 'On time in full', 'Trucks', 'You save'] : ['Current plan', 'Recommended plan', 'On time in full', 'Profit it adds'], move = function (a, b) { a = a.toFixed(1); b = b.toFixed(1); return a === b ? a + '%' : a + ' &rarr; <b>' + b + '%</b>'; }, pair = function (on, k, html) { return '<div class="ptd">' + (on ? badge(k) : '') + '<div>' + html + '</div></div>'; };
    var row = function (s) {
      var r = res[s.id], c, isA = s === cur && L.left === 'same', isB = s === cur, isB2 = L.left === s.id;
      if (!r) c = '<td class="mut" colspan="' + cols.length + '">Testing…</td>';
      else if (road) c = '<td>' + pair(isA, 'a', two(usd(r.same.cost), r.same.pct.toFixed(1) + '% cost to serve')) + '</td><td>' + pair(isB || isB2, isB ? 'b' : 'a', two('<b>' + usd(r.best.cost) + '</b>', r.best.pct.toFixed(1) + '% cost to serve')) + '</td><td>' + move(r.same.otif, r.best.otif) + '</td><td>' + (r.keep ? r.same.n : r.same.n + ' &rarr; ' + r.best.n) + '</td><td>' + (r.keep ? '<span class="mut">nothing</span>' : '<b class="pos">' + usd(r.saves) + '</b>') + '</td>';
      else c = '<td>' + pair(isA, 'a', two(money(r.same.at.lost), 'lost sales')) + '</td><td>' + pair(isB || isB2, isB ? 'b' : 'a', two('<b>' + (r.keep ? 'Keep current orders' : mixName(s, r.best.mix)) + '</b>', money(r.rec.at.lost) + ' lost sales')) + '</td><td>' + move(r.same.at.otif, r.rec.at.otif) + '</td><td>' + (r.keep ? '<span class="mut">nothing</span>' : two('<b class="pos">' + money(r.best.v.net) + '</b>', 'better in ' + r.best.v.wins + ' of ' + r.best.v.n + ' futures')) + '</td>';
      var text = auto(kind, s), nm = title(kind, s);
      return '<tr class="click' + (s === cur ? ' selrow' : '') + '" data-open="' + s.id + '"><td><button class="nmb" data-open="' + s.id + '"' + (s === cur ? ' aria-current="true"' : '') + '>' + esc(nm) + '</button>' + (nm === text ? '' : '<div class="mut">' + esc(text) + '</div>') + '</td>' + c + '<td class="r acts">' + (can ? '<button data-edit="' + s.id + '" aria-label="Edit ' + esc(nm) + '">Edit</button><button data-rm="' + s.id + '" aria-label="Remove ' + esc(nm) + '">&times;</button>' : '') + '</td></tr>';
    };
    var t0 = '<tr><td><b>Today</b><div class="mut">no changes, current plan</div></td>' + (road ? '<td>' + pair(L.left === 'base', 'a', two(usd(base.cost), base.pct.toFixed(1) + '% cost to serve')) + '</td><td></td><td>' + base.otif.toFixed(1) + '%</td><td>' + base.n + '</td><td></td>' : '<td>' + (base ? pair(L.left === 'base', 'a', two(money(base.whole), 'lost sales, whole network')) : '') + '</td><td></td><td>' + (base ? base.wotif.toFixed(1) + '%' : '') + '</td><td></td>') + '<td></td></tr>';
    return '<div class="chead"><h2>Your scenarios</h2><span class="mut">Select one to compare it below</span></div><div class="scroll"><table class="grid runs"><thead><tr><th>Scenario</th>' + cols.map(function (c) { return '<th>' + c + '</th>'; }).join('') + '<th></th></tr></thead><tbody>' + t0 + L.list.map(row).join('') + '</tbody></table></div>';
  }
  function diff(v, fmt, up, dn) { return v ? fmt(Math.abs(v)) + (v > 0 ? up : dn) : ''; }
  function diffCell(t, good) { return '<td class="' + (!t || good === null ? 'mut' : (good ? 'pos' : 'neg')) + '">' + (t || 'Same') + '</td>'; }
  function verdict(who, head, gain, why, foot, options) {
    return '<div class="recbox"><div class="rech"><div><span class="aitag">We recommend</span> <b class="forsc">For: ' + esc(who) + '</b><h2>' + head + '</h2></div>' + (gain ? '<div class="gain"><b>' + gain[0] + '</b><span>' + gain[1] + '</span></div>' : '') + '</div><ul class="alts">' + why.map(function (w) { return '<li>' + w + '</li>'; }).join('') + '</ul>' + '<h3>Why this plan and not another</h3><div class="scroll optbox">' + options + '</div>' + '<div class="recfoot"><p class="mut">' + (foot || '') + '</p><button class="ghost" data-xls="1">Download Excel</button></div></div>';
  }
  function nameA(kind, s) { var v = lab[kind].left, o = lab[kind].list.filter(function (x) { return x.id === v; })[0]; return v === 'base' ? 'Current plan: Today' : (o ? 'Recommended plan: ' + title(kind, o) : 'Current plan: ' + title(kind, s)); }
  function nameB(kind, s) { return 'Recommended plan: ' + title(kind, s); }
  // the two sides, by name; both can be changed here
  function sides(kind, s) {
    var L = lab[kind], a = [['same', 'Current plan: ' + title(kind, s)], ['base', 'Current plan: Today']].concat(L.list.filter(function (x) { return x !== s; }).map(function (x) { return [x.id, 'Recommended plan: ' + title(kind, x)]; }));
    return '<div class="sides"><h2>Compare</h2><label>' + badge('a') + sel('data-left="1" aria-label="Side A"', a, L.left) + '</label><span class="mut">with</span><label>' + badge('b') + sel('data-right="1" aria-label="Side B"', L.list.map(function (x) { return [x.id, nameB(kind, x)]; }), s.id) + '</label></div>';
  }
  function compare(kind, s, says, rows) {
    return '<p class="says">' + says + '</p><div class="scroll"><table class="grid cmpt"><thead><tr><th></th><th>' + badge('a') + esc(nameA(kind, s)) + '</th><th>' + badge('b') + esc(nameB(kind, s)) + '</th><th>B against A</th></tr></thead><tbody>' + rows.map(function (r) { return '<tr><th>' + r[0] + '</th><td>' + r[1] + '</td><td><b>' + r[2] + '</b></td>' + diffCell(r[3], r[4]) + '</tr>'; }).join('') + '</tbody></table></div>';
  }
  function panes(kind, s) {
    return '<div class="panes">' + ['a', 'b'].map(function (c) { var k = c === 'a' ? 'l' : 'r'; return '<div class="pane"><div class="phead">' + badge(c) + '<b>' + esc(c === 'a' ? nameA(kind, s) : nameB(kind, s)) + '</b></div><div class="map simmap" id="lm-' + k + '"></div>' + (kind === 'demand' ? '<div class="daystat mut" id="ls-' + k + '"></div>' : '') + '</div>'; }).join('') + '</div>';
  }
  function more(t, note, body) { return '<details class="card fold"><summary><b>' + t + '</b><span class="mut">' + note + '</span></summary>' + body + '</details>'; }
  function drawTransport(box) {
    var s = shown('transport'), L = lab.transport, res = {}; L.list.forEach(function (x) { res[x.id] = trResult(x); });
    $('#labruns').innerHTML = runsHtml('transport', res, DAY.current(orders(), {}));
    if (!s) { box.innerHTML = '<section class="card"><p class="mut">No scenarios yet. Build one above and run it.</p></section>'; return; }
    var r = res[s.id], other = L.list.filter(function (x) { return x.id === L.left; })[0], left = other ? trResult(other).best : (L.left === 'base' ? r.base : r.same);
    var what = trText(s), any = changed('transport', s).length;
    var says = L.left === 'same' ? 'Both plans deliver the <b>same ' + num(r.best.cases) + ' cases</b> tomorrow' + (any ? ', with ' + esc(what) : '') + '. <b>Only the trucks differ.</b> In the current plan every place gets its own standard trucks.' :
      (L.left === 'base' ? 'A is tomorrow as booked, with today\'s prices and the current plan. B has ' + (any ? esc(what) : 'the same orders') + ' and the recommended plan.' : 'A has ' + esc(trText(other) || 'no changes') + '. B has ' + esc(what || 'no changes') + '. Both use their recommended plan.') + (Math.abs(left.cases - r.best.cases) > 1 ? ' They carry different numbers of cases, so compare cost to serve, not total cost.' : '');
    box.innerHTML = '<section class="card">' + verdict(title('transport', s), trTitle(r), r.keep ? null : [usd(r.saves), 'saved against this scenario\'s current plan'], trWhy(r), [trCheck(r), trMissing(r)].filter(Boolean).join(' '), trOptions(r)) +
      sides('transport', s) + compare('transport', s, says, trRows(left, r.best)) + panes('transport', s) +
      '<div class="legend"><span><i style="background:' + C.accent + '"></i>Direct trucks</span><span><i style="background:' + C.ok + '"></i>Two-stop run</span><span><i style="background:' + C.ink + ';border-radius:0"></i>Plant</span></div></section>' +
      more('What moves the cost most', 'if each cost rose by 10%', trMoves(r)) +
      more('How this is worked out', 'cost to serve, on time in full and what is left out', '<p class="mut">On time in full is the share of cases expected to arrive tomorrow as planned. A truck is on time ' + Math.round(100 * DAY.A.onTime) + '% of the time; a second stop takes ' + Math.round(100 * DAY.A.secondLate) + ' points off, a truck hired on the day ' + Math.round(100 * DAY.A.hiredLate) + ' and a longer road 2 for every 10%. A load that waits counts as missed.</p><p class="mut">Cost to serve is tomorrow\'s truck cost as a share of the sales value it carries. Each truck is priced in full, as a carrier bills it; other screens spread freight per case, so their figures differ. Vessels are left out: their schedules cannot change in a day.</p>');
    view = { kind: 'transport', s: s, r: r, left: left };
    trMap($('#lm-l'), left); trMap($('#lm-r'), r.best);
  }

  function drawDemand(box) {
    var L = lab.demand, s = shown('demand'), me = ++job, alive = function () { return me === job && document.body.contains(box); }, ran = {};
    var base = null, sum = function () { var e = $('#labruns'); if (e) e.innerHTML = runsHtml('demand', ran, base); };
    L.list.forEach(function (x) { var m = memo[key(x)]; if (m) { ran[x.id] = m; base = m.base; base.whole = base.lost; base.wotif = scope(base.runs, groupNodes('ALL')).otif; } }); sum();
    if (!s) { box.innerHTML = '<section class="card"><p class="mut">No scenarios yet. Build one above and run it.</p></section>'; return; }
    if (!memo[key(s)] || !box.firstChild) box.innerHTML = '<section class="card"><p class="mut">Testing every option you allowed in ' + CT.FUTURES + ' possible futures…</p></section>';
    var run = function (x, done) { var k = key(x), m = memo[k]; if (m) { done(m); return; } deRun(x, function (r) { memo[k] = r; done(r); }, alive); };
    var rest = L.list.filter(function (x) { return x !== s; }), other = L.list.filter(function (x) { return x.id === L.left; })[0];
    var fill = function () { if (!alive()) return; var x = rest.shift(); if (!x) return; run(x, function (r) { ran[x.id] = r; sum(); fill(); }); };
    var show = function (r, left) {
      var places = r.ids.length ? many(r.ids.length, 'place') : 'the network', rec = r.rec;
      var says = L.left === 'same' ? 'Both plans face the <b>same change</b> (' + esc(deText(r.s) || 'none') + ') in the same ' + CT.FUTURES + ' possible futures. <b>Only our orders' + (shutOf(r.s) ? ' and routes' : '') + ' differ.</b>' :
        (L.left === 'base' ? 'A is the network with no change at all. B has ' + esc(deText(r.s) || 'no change') + ' and the recommended plan.' : 'A has ' + esc(deText(other) || 'no changes') + '. B has ' + esc(deText(r.s) || 'no changes') + '. Both use their recommended plan.');
      box.innerHTML = '<section class="card">' + verdict(title('demand', r.s), deTitle(r), r.keep ? null : [money(r.best.v.net), 'more profit than this scenario\'s current plan'], deWhy(r), (r.best ? 'Before you do it: check plant stock' + (r.ids.some(function (id) { return !NODE[id].road; }) ? ' and vessel space' : ' and trucks') + ', which this test assumes are available.' : ''), deOptions(r)) +
        sides('demand', r.s) + compare('demand', r.s, says, deRows(left, rec)) +
        '<div class="dayrow"><span>Maps on</span><input type="range" id="labday" aria-label="Day shown on both maps" min="' + T + '" max="' + H + '" value="' + L.day + '"><b id="labdayt"></b></div>' + panes('demand', r.s) + CT.legend() + '<p class="mut foot2">* In the places affected (' + places + '). Other figures cover the whole network.</p></section>' +
        more('When the answer changes', 'profit it adds, by how long the change lasts', '<div id="labwhen"><p class="mut">Testing…</p></div>') +
        more('How this is worked out', 'futures, on time in full and profit', '<p class="mut">On time in full is the share of daily orders, one for each product in each place, supplied complete the same day.</p><p class="mut">Averages of ' + CT.FUTURES + ' possible futures over the next ' + Math.round((H - T) / 7) + ' weeks, because vessel orders placed now can arrive after the change has ended. Profit is a ' + num(get('demand', r.s, 'margin')) + '% margin on sales, less all running costs. The maps show one example.</p>');
      view = { kind: 'demand', s: r.s, r: r, left: left };
      var mv = { l: new CT.MapView($('#lm-l'), {}), r: new CT.MapView($('#lm-r'), {}) }; CT.maps.push(mv.l, mv.r); maps.push(mv.l, mv.r);
      var draw = function () {
        ['l', 'r'].forEach(function (k) {
          var d = CT.mapData(CT.runScenario(k === 'l' ? left.sc : r.rec.sc), L.day, 1, { routes: false }); mv[k].draw(d);
          $('#ls-' + k).textContent = d.vehicles.length + ' vehicles moving · ' + d.nodes.filter(function (n) { return n.color === C.bad; }).length + ' locations low on stock';
        });
        $('#labdayt').textContent = CT.fmtDay(L.day) + (L.day > T ? ' · ' + (L.day - T) + ' days ahead' : '');
      };
      draw(); $('#labday').oninput = function (e) { L.day = +e.target.value; draw(); }; $('#labday').onchange = save;
    };
    setTimeout(function () {
      if (!alive()) return;
      run(s, function (r) {
        ran[s.id] = r; base = r.base; base.whole = base.lost; base.wotif = scope(base.runs, groupNodes('ALL')).otif; sum(); r.s = s;
        var wt = r.ids.length ? twin(s) : {}; r.same.sc = wt; r.base.sc = {}; if (r.best) r.best.sc = twin(s, r.best.mix.join('+'));
        var go = function (left) { show(r, left); deWhen(r, alive); fill(); };
        if (!other) { go(L.left === 'base' ? r.base : r.same); return; }
        run(other, function (o) {      // another scenario's recommendation, measured in the places this one affects
          ran[other.id] = o; sum(); var ids = r.ids.length ? r.ids : groupNodes('ALL'), p = pack(o.rec.runs, ids); p.sc = o.best ? twin(other, o.best.mix.join('+')) : (o.ids.length ? twin(other) : {}); go(p);
        });
      });
    }, 20);
  }

  function render(box, kind) {
    var from = lab[kind].note; delete lab[kind].note;
    box.innerHTML = (from ? '<section class="card slim fromsoe"><p>' + esc(from) + '</p></section>' : '') + '<section class="card" id="labform"></section><section class="card" id="labruns"></section><div id="labout" class="labout"></div>';
    var L = lab[kind], out = $('#labout'); L.pick = '';
    var form = function (focus) { save(); $('#labform').innerHTML = builder(kind); var f = focus && box.querySelector(focus); if (f) { f.focus(); if (f.select) f.select(); } };
    var results = function () { job++; save(); maps.forEach(function (m) { var i = CT.maps.indexOf(m); if (i >= 0) CT.maps.splice(i, 1); }); maps = []; (kind === 'transport' ? drawTransport : drawDemand)(out); };
    var find = function (id) { return L.list.filter(function (x) { return x.id === id; })[0]; };
    var blank = function () { L.form = mk(kind, {}, '', 'new'); L.pick = ''; };
    var open = function (id, keepA) { L.show = id; if (!keepA || L.left === id) L.left = 'same'; results(); };
    // puts the typed value into the scenario; false when it cannot be used, with the reason beside it
    var put = function () {
      var o = L.pick && optOf(kind, L.pick), x = L.pick && !o && par(kind, L.pick), e = box.querySelector('[data-val]'), h = $('#labhint'); if (!x && !o) return true;
      var no = function (t) { h.textContent = t; h.className = 'neg'; e.focus(); return false; };
      if (o && o[0] !== 'big') { L.form[o[0]] = true; L.pick = ''; return true; }
      if (o) { if (!/^[1-4]$/.test(e.value.trim())) return no('Type a number from 1 to 4.'); L.form.big = +e.value; L.pick = ''; return true; }
      if (x.opts) { L.form.v[x.k] = e.value; L.pick = ''; return true; }
      var raw = e.value.replace(/[\s,%$+]/g, ''), v = +raw; if (raw === '') return no('Type a value first.'); if (isNaN(v)) return no('Type a number.');
      if (v < x.lo || v > x.hi) return no('Use a value from ' + num(x.lo) + ' to ' + num(x.hi) + '.'); if (x.base !== undefined && /^(days|trucks|cases)$/.test(x.u) && v !== Math.round(v)) return no('Use a whole number.');
      if (/^c:/.test(x.k)) Object.keys(L.form.v).forEach(function (k) { if (/^c:/.test(k)) delete L.form.v[k]; });
      L.form.v[x.k] = Math.round(v * 100) / 100; if (!live(kind, L.form, x.k) && !/^(q|d):/.test(x.k)) { delete L.form.v[x.k]; return no('That is the same as today, so nothing would change.'); }
      L.pick = ''; return true;
    };
    form(); results();
    box.oninput = null;
    box.onchange = function (e) {
      var t = e.target, v = t.value;
      if (t.getAttribute('data-pick')) { var fm = v.slice(0, 2) === 'f:' && placed(kind, v); L.pick = fm ? placeKeys(kind, fm)[0] : v; form(fm ? '[data-where]' : '[data-val]'); return; }
      if (t.getAttribute('data-where')) { if (!v) return; var had = box.querySelector('[data-val]').value; L.pick = v; form(); var e1 = box.querySelector('[data-val]'); if (L.form.v[v] === undefined) e1.value = had; e1.focus(); return; }
      if (t.getAttribute('data-tpl')) { if (v === '') return; var x = TEMPLATES[kind][+v], old = L.form; L.form = Object.assign(CT.clone(old), { v: CT.clone(x[1]), name: x[0] }); L.pick = ''; form('[data-go]'); return; }
      if (t.getAttribute('data-left')) { L.left = v; results(); var a = box.querySelector('[data-left]'); if (a) a.focus(); return; }
      if (t.getAttribute('data-right')) { open(v, L.left !== 'same'); var b = box.querySelector('[data-right]'); if (b) b.focus(); }
    };
    box.onkeydown = function (e) { if (e.key === 'Enter' && e.target.getAttribute('data-val')) { e.preventDefault(); if (put()) form('[data-pick]'); } };
    box.onclick = function (e) {
      var t = e.target, a, row = t.closest('[data-open]'); if (t.disabled) return;
      if (t.getAttribute('data-xls')) { download(); return; }
      if (t.getAttribute('data-put')) { if (put()) form('[data-pick]'); return; }
      if ((a = t.getAttribute('data-chip'))) { L.pick = a; form('[data-val]'); return; }
      if ((a = t.getAttribute('data-off'))) { if (optOf(kind, a)) L.form[a.slice(2)] = a === 'o:big' ? 0 : false; else delete L.form.v[a]; if (L.pick === a) L.pick = ''; form('[data-pick]'); return; }
      if (t.getAttribute('data-cancel')) { blank(); form('[data-pick]'); return; }
      if (t.getAttribute('data-go')) { go(); return; }
      if ((a = t.getAttribute('data-edit'))) { L.form = CT.clone(find(a)); L.pick = ''; form('[data-pick]'); window.scrollTo(0, 0); return; }
      if ((a = t.getAttribute('data-rm'))) { CT.log('Removed the scenario "' + title(kind, find(a)) + '"', null, { quiet: true, kind: 'Simulation' }); L.list = L.list.filter(function (x) { return x.id !== a; }); if (L.form.id === a) { blank(); } if (L.left === a) L.left = 'same'; if (L.show === a) L.show = L.list.length ? L.list[L.list.length - 1].id : null; form(); results(); return; }
      if (row) open(row.getAttribute('data-open'));
    };
    var go = function () {
      if (!put()) return; var f = L.form, h = $('#labhint'), old = find(f.id);
      if (!changed(kind, f).length && (kind === 'demand' || !(f.two || f.big || f.hold))) { h.textContent = 'Add at least one change first.'; h.className = 'neg'; return; }
      if (!old && L.list.length >= MAXS && !L.list.some(function (x) { return inputs(x) === inputs(f); })) { h.textContent = 'You have ' + MAXS + ' scenarios. Remove one first.'; h.className = 'neg'; return; }
      var idle = function (on) { [$('#labruns'), out].forEach(function (e) { e.classList.toggle('busy', on); e.inert = on; }); };
      save(); idle(true); progress($('#labform'), old ? title(kind, f) : f.name || auto(kind, f), (kind === 'transport' ? trSteps : deSteps)(f), RUNMS, function () { idle(false); finish(f, old); }, function () { idle(false); form('[data-go]'); });
    };
    var finish = function (f, old) {
      if (old) { f.name = TEMPLATES[kind].some(function (t) { return t[0] === f.name; }) && inputs(f) !== inputs(old) && f.name === old.name ? '' : f.name; L.list[L.list.indexOf(old)] = f; L.show = f.id; L.left = 'same'; CT.log('Changed a ' + kind + ' scenario: ' + auto(kind, f)); }
      else keep(kind, f);
      blank(); var fs = box.querySelector('.fromsoe'); if (fs) fs.remove(); form(); results(); $('#labruns').scrollIntoView({ block: 'start', behavior: 'smooth' });
    };
  }
  // keep a scenario once: running the same one again only opens it
  function keep(kind, f) {
    var L = lab[kind], same = L.list.filter(function (x) { return inputs(x) === inputs(f); })[0], n;
    if (!same) { if (L.list.length >= MAXS) return null; n = CT.clone(f); n.id = uid(); var t = TEMPLATES[kind].filter(function (x) { return x[0] === n.name; })[0]; if (t && JSON.stringify(t[1]) !== JSON.stringify(n.v)) n.name = ''; L.list.push(n); CT.log('Ran a ' + kind + ' scenario: ' + auto(kind, n)); }
    L.show = (same || n).id; L.left = 'same'; return same || n;
  }
  // from the copilot: makes room by dropping the oldest
  function add(kind, v) { var L = lab[kind], n = mk(kind, v); if (L.list.length >= MAXS && !L.list.some(function (x) { return inputs(x) === inputs(n); })) L.list.shift(); n = keep(kind, n); save(); return n; }
  // opens the builder with a scenario filled in but not run, with a line on where it came from
  function prefill(kind, v, note) { var L = lab[kind]; L.form = mk(kind, v, '', 'new'); L.note = note; L.pick = ''; save(); }
  // the copilot's answer for the coming weeks, worked out at once
  function deSay(s) {
    var r; deRun(s, function (x) { r = x; }, null, true); memo[key(s)] = r;
    return 'I ran that across ' + CT.FUTURES + ' possible futures: ' + deName(s) + '.\n• Current plan: ' + money(r.same.at.lost) + ' of lost sales\n' + r.opts.slice().sort(function (a, b) { return b.v.net - a.v.net; }).slice(0, 3).map(function (o) { return '• ' + mixName(s, o.mix) + ': ' + money(o.at.lost) + ' of lost sales, ' + sgn(o.v.net) + ' of profit, better in ' + o.v.wins + ' of ' + o.v.n + '\n'; }).join('') + 'We recommend: ' + low(deTitle(r)) + '.';
  }
  function trSay(s) { var r = trResult(s); return trName(s) + ', for tomorrow\'s trucks.\n• Current plan: ' + r.same.n + ' trucks, ' + usd(r.same.cost) + ', cost to serve ' + r.same.pct.toFixed(1) + '%\n• Recommended: ' + r.best.n + ' trucks, ' + usd(r.best.cost) + ', cost to serve ' + r.best.pct.toFixed(1) + '%\n' + trTitle(r) + '.'; }

  CT.lab = { prefill: prefill, deSay: deSay, render: render, sheets: sheets, lab: lab, progress: progress, RUNMS: RUNMS, trSteps: trSteps, deSteps: deSteps, add: add, mk: mk, par: par, params: params, say: trSay, trResult: trResult, lanes: lanes, deRun: deRun, deName: deName, trName: trName, deTitle: deTitle, deWhy: deWhy, trWhy: trWhy, trTitle: trTitle, orders: orders, twin: twin, mixes: mixes, TEMPLATES: TEMPLATES };
})();
