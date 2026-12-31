/* Trip details: everything about one trip in a side panel, with a small map. Opened from any screen with CT.openTrip(id).
   Orders, customers and booking references are made up, but each trip always gets the same ones. */
(function () {
  'use strict';
  var CT = window.CT, S = CT.state, NET = CT.NET, NODE = CT.NODE, E = NET.econ, P = NET.products, T = CT.TODAY, $ = CT.$, esc = CT.esc, money = CT.money, num = CT.num, C = CT.C, h01 = CT.hash01;
  var LANE = {}; NET.lanes.forEach(function (l) { LANE[l.id] = l; });
  var FIRST = ['Palmera', 'Coralina', 'Mangrove', 'Monte Azul', 'Puerto Claro', 'Flamboyan', 'Casa Verde', 'Arrecife', 'Ceiba', 'Sierra Alta', 'Bahia Luna', 'Almendra'], LAST = ['Markets', 'Grocers', 'Foods', 'Stores', 'Wholesale'];
  function dayWord(d) { var x = CT.fmtDay(d); return /\d/.test(x) ? x : x.toLowerCase(); }
  function tonnes(cases) { var t = cases * E.kgPerCase / 1000; return (t >= 100 ? num(t) : t.toFixed(1)) + ' t'; }
  function volume(cases) { return num(cases * E.m3PerCase) + ' m³'; }
  // three customers per location, the first one a key account
  function customersOf(node) {
    if (NODE[node].type !== 'market') return [];
    var a = Math.floor(h01('c' + node) * FIRST.length), b = Math.floor(h01('d' + node) * LAST.length);
    return [0, 1, 2].map(function (i) { return { name: FIRST[(a + i * 5) % FIRST.length] + ' ' + LAST[(b + i * 2) % LAST.length], key: i === 0, share: [0.5, 0.3, 0.2][i] }; });
  }
  function ordersOf(t) {
    var c = customersOf(t.to), n = t.load < 800 ? 1 : (h01('n' + t.id) < 0.45 ? 2 : 3), skip = h01('k' + t.id) < 0.35 ? 1 : 0, list = c.slice(skip, skip + n), tot = list.reduce(function (s, x) { return s + x.share; }, 0), left = Math.round(t.load);
    return list.map(function (x, i) { var q = i === list.length - 1 ? left : Math.round(t.load * x.share / tot / 10) * 10; left -= q; return { ref: 'SO-' + (40000 + Math.floor(h01(t.id + x.name) * 59999)), name: x.name, key: x.key, cases: q }; });
  }
  function equipment(t) {
    if (t.kind === 'ocean') { var n = Math.ceil(t.load / E.containerCases - 1e-9); return n + ' × 40 ft container' + (n > 1 ? 's' : ''); }
    if (t.mode === 'road') return '1 × 53 ft truck';
    if (t.mode === 'air') return 'Air pallets';
    return num(Math.ceil(t.load / E.palletCases - 1e-9)) + ' pallets on a feeder';
  }
  function km(t) { var d = 0; for (var i = 1; i < t.path.length; i++) d += NET.km({ lat: t.path[i - 1][0], lon: t.path[i - 1][1] }, { lat: t.path[i][0], lon: t.path[i][1] }); return d * (t.mode === 'road' ? 1.25 : 1); }
  function freight(t) { var l = LANE[t.laneId]; return l ? t.load * l.costPerCase + E.shipmentFee / (t.mode === 'road' ? 2 : 1) : null; }
  function booking(t) { return 'BK' + String(Math.floor(h01('b' + t.id) * 9e6) + 1e6); }
  // the last known fact for a milestone: nothing after today is shown as if it had happened
  function fact(m) { return m.actual !== null && m.actual <= T ? m.actual : null; }

  // ---- what a planner asks first: how long do I have, why did it happen, can I trust this date
  function hm(h) { var m = Math.round(h * 60); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }
  function left(v) { return v.status !== 'planned' && v.status !== 'loading'; }
  // tonight's loading time for a truck booked today; the cut-off to change it is an hour earlier
  function loadBy(t) { var h = 20 + Math.floor(h01('load' + t.laneId) * 8) * 0.25; return CT.clock() * 24 < h ? { h: h, text: 'Decide by ' + hm(h) + ' today' } : { h: h, text: 'Loading now, decide at once', now: true }; }
  // carrier desks answer until 18:00
  function askBy() { return CT.clock() * 24 < 18 ? { text: 'Ask by 18:00 today' } : { text: 'Ask by 09:00 tomorrow' }; }
  function tellBy(v) { var p = v.trip.milestones.arrived.planned; return p <= T ? { text: 'Tell them now', now: true } : (p === T + 1 ? { text: 'Tell them today' } : { text: 'Tell them by ' + dayWord(p - 1) }); }
  // the cause follows the model: held at customs, left late, or slowed on the way
  function cause(v) {
    if (v.late < 1) return null;
    var m = v.trip.milestones, r = h01('why' + v.id);
    if (!left(v) || v.status === 'held') return 'held by us';
    var gap = v.trip.mode === 'sea' ? docsOf(v).filter(function (d) { return !d.ok; })[0] : null;
    if (gap && v.status === 'at_customs') return gap.name.toLowerCase() + ' missing';
    if (m.departed.actual > m.departed.planned) return 'late loading';
    if (m.customs.actual <= m.customs.planned) return v.trip.mode === 'road' ? 'waiting to unload' : 'customs backlog';
    return v.trip.mode === 'road' ? (r < 0.4 ? 'road closure' : (r < 0.7 ? 'breakdown' : 'traffic at the plant gate')) : (r < 0.6 ? 'port congestion' : 'missed berth slot');
  }
  function lastUpdate(v) {
    var r = h01('upd' + v.id), road = v.trip.mode === 'road', weak = CT.carrierOf(v.trip) === 'Tradewind Feeders', hrs, src;
    if (!left(v)) { hrs = 1 + r * 5; src = 'booking system'; }
    else if (v.status === 'at_customs') { hrs = 2 + r * 6; src = 'customs broker'; }
    else if (road) { hrs = 0.1 + r * 0.8; src = 'vehicle GPS'; }
    else { hrs = (weak ? 14 : 2) + r * (weak ? 22 : 8); src = 'carrier message'; }
    return { hrs: hrs, src: src, old: left(v) && hrs > 12, text: hrs < 1 ? Math.round(hrs * 60) + ' min ago' : Math.round(hrs) + ' h ago' };
  }
  function confirmed(v) { return left(v) || S.asked[v.id] || h01('conf' + v.id) > 0.12; }
  var PEOPLE = ['Ana Rivas', 'Luis Ortega', 'Marta Solano', 'Diego Fuentes', 'Camila Duarte', 'Jorge Pena', 'Elena Vargas', 'Pablo Quiroz', 'Rosa Medina'];
  var RECEIVERS = ['K. Thompson', 'S. Baptiste', 'M. Herrera', 'J. Charles', 'L. Morales', 'D. Joseph', 'P. Castillo', 'N. Williams', 'R. Navarro', 'T. Pierre'];
  function contact(carrier) { var h = h01('ct' + carrier); return { name: PEOPLE[Math.max(0, CT.carrierNames.indexOf(carrier)) % PEOPLE.length], phone: '+1 555 01' + String(10 + Math.floor(h * 89)) }; }
  function slot(t) { var h = 6 + Math.floor(h01('slot' + t.id) * 9); return hm(h) + ' to ' + hm(h + 2); }
  function docsOf(v) {
    var t = v.trip, names = ['Commercial invoice', 'Packing list', 'Certificate of origin', 'Import permit'], c = fact(t.milestones.customs), stuck = v.status === 'at_customs' && c !== null && T - c >= 1;
    var miss = stuck ? 3 : (left(v) || h01('doc' + v.id) > 0.25 ? -1 : 2 + Math.floor(h01('dd' + v.id) * 2));
    return names.map(function (n, i) { return { name: n, ok: i !== miss }; });
  }
  function freeTime(v) {     // five free days at the port, then storage is charged per container a day
    var t = v.trip, c = fact(t.milestones.customs), n = t.kind === 'ocean' ? Math.ceil(t.load / E.containerCases - 1e-9) : Math.ceil(t.load / E.containerCases);
    return c === null ? '5 days once it reaches port, then about ' + money(n * 120) + ' a day' : Math.max(0, 5 - (T - c)) + ' of 5 days left, then about ' + money(n * 120) + ' a day';
  }

  // ---- proof of delivery. Most arrive within hours; a few never come, and a few report damaged or missing cases
  function view(id) {      // a trip as shown on screen, also when it was delivered on an earlier day
    var v = CT.tripsAt(S.hist, T, CT.clock()).filter(function (x) { return x.id === id; })[0]; if (v) return v;
    var t = CT.tripsById(S.hist)[id], a = t && fact(t.milestones.arrived); if (!t || a === null) return null;
    var end = t.path[t.path.length - 1];
    return { trip: t, id: id, lat: end[0], lon: end[1], status: 'arrived', late: Math.max(0, t.lateDays), eta: a, etd: t.milestones.departed.planned, color: t.lateDays >= 2 ? C.bad : (t.lateDays >= 1 ? C.warn : C.ok), arrivesAt: null };
  }
  function pod(v) {
    var t = v.trip, day = fact(t.milestones.arrived), at = v.arrivesAt !== null && v.arrivesAt !== undefined ? v.arrivesAt * 24 : 8 + h01('hr' + t.id) * 9, since = (T - day) * 24 + CT.clock() * 24 - at;
    var lost = h01('pl' + t.id) < 0.07, wait = 0.4 + h01('pw' + t.id) * 4, bad = h01('pb' + t.id) < 0.06 ? Math.max(5, Math.round(t.load * (0.002 + h01('pc' + t.id) * 0.006) / 5) * 5) : 0, by = RECEIVERS[Math.floor(h01('ps' + t.id) * RECEIVERS.length)];
    var o = { day: day, at: hm(at), since: since, by: by, bad: 0, got: Math.round(t.load), state: 'in' };
    if (S.podAsked[t.id]) o.state = 'asked'; else if (since < wait) o.state = 'due'; else if (lost) o.state = 'missing';
    if (o.state === 'in' && bad) { o.state = S.claimed[t.id] ? 'claimed' : 'issue'; o.bad = bad; o.got -= bad; o.kind = h01('pk' + t.id) < 0.6 ? 'damaged' : 'missing'; }
    return o;
  }
  // every retailer on the trip signs for its own cases; a hub signs for its own stock
  function signers(v) {
    var o = ordersOf(v.trip), p = pod(v), a = RECEIVERS.indexOf(p.by), left = p.bad;
    if (!o.length) o = [{ name: NODE[v.trip.to].name, cases: Math.round(v.trip.load) }];
    return o.map(function (x, i) { var c = x.cases - (i === 0 ? left : 0); return { name: x.name, cases: c, by: RECEIVERS[(a + i * 3) % RECEIVERS.length] }; });
  }
  function proofHtml(v) {
    var p = pod(v); if (['in', 'issue', 'claimed'].indexOf(p.state) < 0) return '<div class="ssec"><h3>Pictures and signatures</h3><p class="mut">' + (p.state === 'due' ? 'Not in yet. The driver usually sends them within a few hours.' : 'None received. The delivery cannot be invoiced until they arrive.') + '</p></div>';
    p.when = CT.fmtDate(p.day) + ' ' + p.at;
    return CT.proof.html(v, p, signers(v), NODE[v.trip.to].name);
  }
  var POD = { in: ['Received', 'healthy'], due: ['Due shortly', ''], missing: ['Missing', 'low'], asked: ['Asked for', 'excess'], issue: ['Received, with a problem', 'sev-medium'], claimed: ['Claim opened', 'excess'] };
  function podPill(p) { return '<span class="pill ' + POD[p.state][1] + '">' + POD[p.state][0] + '</span>'; }
  // everything delivered in the last seven days, newest first
  function delivered() {
    return S.hist.trips.filter(function (t) { var a = fact(t.milestones.arrived); return a !== null && a >= T - 6 && !t.transfer; }).map(function (t) { return view(t.id); }).filter(function (v) { return v && v.status === 'arrived'; })
      .map(function (v) { return { v: v, pod: pod(v) }; }).sort(function (a, b) { return a.pod.since - b.pod.since; });
  }
  function askPod(v) { S.podAsked[v.id] = true; CT.log('Asked ' + CT.carrierOf(v.trip) + ' for the proof of delivery of ' + v.id + ' (booking ' + booking(v.trip) + '), delivered to ' + NODE[v.trip.to].name + ' ' + dayWord(fact(v.trip.milestones.arrived))); }
  function claim(v) { var p = pod(v); S.claimed[v.id] = true; CT.log('Opened a claim with ' + CT.carrierOf(v.trip) + ' for ' + v.id + ': ' + num(p.bad) + ' cases ' + p.kind + ', ' + money(p.bad * E.price)); }

  var mini = null;
  function drawMini(el, t, v, donor) {
    if (mini) { mini.stop(); mini.remove(); mini = null; }
    var dest = NODE[t.to], pts = t.path.slice();
    if (donor) pts = pts.concat([[donor.lat, donor.lon]]);
    if (!window.L) { el.innerHTML = '<p class="mut">The small map needs an internet connection.</p>'; return; }
    var L = window.L, m = mini = L.map(el, { zoomSnap: 0.25, scrollWheelZoom: false, zoomControl: false, attributionControl: true });
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', { maxZoom: 9, attribution: 'Tiles &copy; Esri' }).addTo(m);
    L.polyline(t.path, { color: C.accent, weight: 3 }).addTo(m);
    var tag = function (lat, lon, text, color, side) { L.circleMarker([lat, lon], { radius: 5, color: '#fff', weight: 2, fillColor: color, fillOpacity: 1 }).addTo(m).bindTooltip(text, { permanent: true, direction: side, className: 'mlab', offset: [side === 'left' ? -6 : 6, 0] }); };
    tag(t.path[0][0], t.path[0][1], NODE[t.from].name, C.ink, t.path[0][1] < dest.lon ? 'left' : 'right');
    tag(dest.lat, dest.lon, dest.name, C.bad, t.path[0][1] < dest.lon ? 'right' : 'left');
    if (donor) { L.polyline([[donor.lat, donor.lon], [dest.lat, dest.lon]], { color: C.ok, weight: 3, dashArray: '5 6' }).addTo(m); tag(donor.lat, donor.lon, donor.name + ' (spare stock)', C.ok, donor.lon < dest.lon ? 'left' : 'right'); }
    if (v.status !== 'arrived') L.marker([v.lat, v.lon], { interactive: false, icon: L.divIcon({ className: 'vehwrap', iconSize: [26, 26], html: '<span class="veh" style="--c:' + v.color + '">' + CT.glyph(t.mode) + '</span>' }) }).addTo(m);
    var fit = function () { if (mini !== m) return; m.invalidateSize({ animate: false }); m.fitBounds(L.latLngBounds(pts), { padding: [104, 30], maxZoom: 7, animate: false }); };
    fit(); setTimeout(fit, 260);
  }

  function podRows(v, row) {
    var p = pod(v), out = row('Delivered', CT.fmtDay(p.day) + ' at ' + p.at) + row('Proof of delivery', podPill(p) + (p.state === 'missing' ? ' <button class="ghost small" data-sh="pod"' + CT.guard('act.trips') + '>Ask the carrier for it</button>' : ''));
    if (['in', 'issue', 'claimed'].indexOf(p.state) >= 0) out += row('Signed by', esc(p.by)) + row('Cases received', num(p.got) + ' of ' + num(v.trip.load) + (p.bad ? '. <span class="neg">' + num(p.bad) + ' ' + p.kind + ', ' + money(p.bad * E.price) + '</span>' + (p.state === 'issue' ? ' <button class="ghost small" data-sh="claim"' + CT.guard('act.trips') + '>Open a claim</button>' : '') : ''));
    return out;
  }
  function sheetHtml(t, v, r) {
    var ms = t.milestones, dep = fact(ms.departed), arr = v.status === 'arrived' ? fact(ms.arrived) : null, open = v.status !== 'arrived', l = LANE[t.laneId], f = freight(t), hub = NODE[t.to].type === 'hub', st = S.hist.days[T - 1].stock[t.to];
    var fct = function (lab, val, sub) { return '<div class="fact"><div class="lab">' + lab + '</div><div class="val">' + val + '</div>' + (sub ? '<div class="sub">' + sub + '</div>' : '') + '</div>'; };
    var sec = function (h, b) { return '<div class="ssec"><h3>' + h + '</h3>' + b + '</div>'; };
    var step = function (name, m) { var a = fact(m); return '<tr><td>' + name + '</td><td>' + CT.fmtDay(m.planned) + '</td><td class="' + (a !== null && a > m.planned ? 'neg' : '') + '">' + (a === null ? '<span class="mut">pending</span>' : CT.fmtDay(a)) + '</td></tr>'; };
    var held = v.status === 'at_customs' && fact(ms.customs) !== null ? T - fact(ms.customs) : null, orders = ordersOf(t), tkm = t.load * E.kgPerCase / 1000 * km(t);
    var out = '<div class="map minimap" id="minimap"></div><div class="facts">' +
      fct('Shipment value', money(t.load * E.price), num(t.load) + ' cases') +
      fct(dep !== null ? 'Departed' : 'ETD', CT.fmtDay(dep !== null ? dep : v.etd), dep !== null ? (dep > ms.departed.planned ? dep - ms.departed.planned + ' d after plan' : 'as planned') : (v.etd > ms.departed.planned ? 'held, was ' + dayWord(ms.departed.planned) : 'planned departure')) +
      fct(open ? 'ETA' : 'Delivered', CT.fmtDay(open ? v.eta : arr), v.late >= 1 ? '<span class="neg">' + v.late + (v.late > 1 ? ' days' : ' day') + ' late</span>, planned ' + dayWord(ms.arrived.planned) + (cause(v) ? '. Reason: ' + cause(v) : '') : 'on plan') +
      fct('Weight', tonnes(t.load), E.kgPerCase + ' kg a case') + fct('Volume', volume(t.load), num(Math.ceil(t.load / E.palletCases - 1e-9)) + ' pallets') + fct('Space used', Math.round(t.loadPct) + '%', equipment(t)) + '</div>';
    var up = lastUpdate(v), who = contact(CT.carrierOf(t)), late = v.late >= 1, row0 = function (a, b) { return '<tr><td>' + a + '</td><td>' + b + '</td></tr>'; };
    out += sec(open ? 'Can I trust this date?' : 'Delivery', '<table class="grid small kv"><tbody>' + (open ? row0('Last update', '<span class="' + (up.old ? 'neg' : '') + '">' + up.text + '</span> from ' + up.src + (up.old ? '. Old: ask for a new one' : '')) : podRows(v, row0)) +
      (open && !left(v) ? row0('Booking', confirmed(v) ? 'Accepted by the carrier' : '<span class="neg">Not accepted yet</span>') : '') +
      (open ? row0(hub ? 'Berth window' : 'Delivery appointment', CT.fmtDay(ms.arrived.planned) + ', ' + slot(t) + (late ? '. <span class="neg">' + (ms.arrived.planned < T || (ms.arrived.planned === T && CT.clock() * 24 > parseInt(slot(t).slice(-5), 10)) ? 'Missed' : 'Will be missed') + ': book a new one for ' + dayWord(v.eta) + '</span>' : '')) : '') +
      row0('Carrier contact', esc(who.name) + ', ' + who.phone) + '</tbody></table>') + (open ? '' : proofHtml(v));
    if (r) out += sec('What the digital twin expects', '<p>Late in <b>' + r.late + ' of ' + CT.FUTURES + '</b> possible futures. ' + (hub ? NODE[t.to].name + ' has ' + Math.min.apply(null, P.map(function (p) { return st[p.id].daysCover; })) + ' days of its tightest product group, and ' + (r.short ? 'runs out before this lands in <b>' + r.short + ' of ' + CT.FUTURES + '</b>.' : 'does not run out before this lands in any of them.')
      : NODE[t.to].name + (r.short ? ' runs short before it lands in <b>' + r.short + ' of ' + CT.FUTURES + '</b>.' : ' has enough stock until it lands in all of them.')) + '</p>');
    out += sec('Progress', '<table class="grid small"><thead><tr><th>Step</th><th>Planned</th><th>Actual</th></tr></thead><tbody>' + step('Loading', ms.loading) + step('Departure', ms.departed) + step(t.mode === 'road' ? 'Reached the city' : 'Reached port', ms.customs) + step('Delivery', ms.arrived) + '</tbody></table>' + (held !== null ? '<p class="mut">At customs for ' + (held < 1 ? 'less than a day' : held + (held > 1 ? ' days' : ' day')) + (v.late >= 1 ? '. It should have cleared by today.' : '. One day is usual.') + '</p>' : ''));
    if (open && t.mode === 'sea') {
      var docs = docsOf(v), bad = docs.filter(function (d) { return !d.ok; });
      out += sec('Port and customs', '<table class="grid small kv"><tbody>' + row0('Free time at port', freeTime(v)) + row0('Documents', bad.length ? '<span class="neg">' + bad[0].name + ' missing</span>, the other ' + (docs.length - 1) + ' received' : 'All ' + docs.length + ' received') + '</tbody></table>');
    }
    if (orders.length) out += sec('Orders on board', '<table class="grid small"><thead><tr><th>Customer</th><th>Order</th><th class="r">Cases</th><th class="r">Value</th></tr></thead><tbody>' + orders.map(function (o) { return '<tr><td><b>' + esc(o.name) + '</b>' + (o.key ? ' <span class="pill excess">Key account</span>' : '') + '</td><td>' + o.ref + '</td><td class="r">' + num(o.cases) + '</td><td class="r">' + money(o.cases * E.price) + '</td></tr>'; }).join('') + '</tbody></table>');
    else out += sec('Orders on board', '<p>Stock for the hub. It feeds ' + NET.nodes.filter(function (n) { return n.source === t.to; }).length + ' markets.</p>');
    out += sec('Contents', '<table class="grid small"><thead><tr><th>Product group</th><th class="r">Cases</th><th class="r">Weight</th><th class="r">Volume</th><th class="r">Value</th></tr></thead><tbody>' + P.filter(function (p) { return t.contents[p.id] > 0; }).map(function (p) { var q = t.contents[p.id]; return '<tr><td>' + p.name + '</td><td class="r">' + num(q) + '</td><td class="r">' + tonnes(q) + '</td><td class="r">' + volume(q) + '</td><td class="r">' + money(q * E.price) + '</td></tr>'; }).join('') + '</tbody></table>');
    var row = function (a, b) { return '<tr><td>' + a + '</td><td class="r">' + b + '</td></tr>'; };
    out += sec('Transport', '<table class="grid small"><tbody>' + row('Carrier', '<b>' + esc(CT.carrierOf(t)) + '</b>') + row('Booking reference', booking(t)) + row('Type', CT.modeName(t) + ', ' + equipment(t)) + row('Distance', num(km(t)) + ' km') + (f !== null ? row('Freight cost', money(f) + ' · $' + (f / t.load).toFixed(2) + ' a case · ' + (100 * f / (t.load * E.price)).toFixed(1) + '% of value') : '') +
      row('Carbon', (tkm * E.co2[t.mode === 'sea' ? t.kind : t.mode] / 1000).toFixed(1) + ' t CO₂') + (l ? row('Next departure on this route', dayWord(t.milestones.departed.planned + l.departEveryDays)) : '') + '</tbody></table>');
    if (open) out += '<div class="iact"><button class="primary small" data-sh="ask"' + (S.asked[t.id] ? ' disabled' : CT.guard('act.trips')) + '>' + (S.asked[t.id] ? 'Carrier asked' : 'Ask the carrier') + '</button><button class="ghost small" data-sh="expedite"' + (t.expedited ? ' disabled' : CT.guard('act.trips')) + '>' + (t.expedited ? 'Expedited' : 'Expedite') + '</button><button class="ghost small" data-sh="hold"' + CT.guard('act.trips') + '>Hold 3 days</button></div>';
    return out + '<p class="mut">Customers, contacts, appointments, documents, updates, weights and references are sample data.</p>';
  }
  function askText(v) { var t = v.trip; return 'Please confirm the current arrival time for ' + CT.modeName(t).toLowerCase() + ' ' + t.id + ' (booking ' + booking(t) + '), ' + NODE[t.from].name + ' to ' + NODE[t.to].name + ', due ' + dayWord(v.eta) + ', and tell us of any delay you already expect.'; }
  function ask(v) { S.asked[v.id] = true; CT.log('Asked ' + CT.carrierOf(v.trip) + ' about ' + v.id + ': "' + askText(v) + '"'); }
  function openTrip(id) {
    var v = view(id); if (!v) return;
    var t = v.trip, r = CT.tripRisk().filter(function (x) { return x.v.id === id; })[0], box = $('#sheet'), donor = null;
    var it = r && r.short ? CT.live.stockIssues().filter(function (i) { return i.node === t.to; })[0] : null, best = it ? CT.live.ranked(it)[0] : null;
    if (best && best.ok && best.act.stock && best.act.stock.from) donor = NODE[best.act.stock.from];
    ['#drawer', '#alerts', '#activity'].forEach(function (x) { $(x).classList.remove('open'); });
    $('#sheetHead').innerHTML = '<span class="mode" style="color:' + v.color + '">' + CT.glyph(t.mode) + '</span><div><h2>' + CT.modeName(t) + ' ' + t.id + '</h2><div class="mut">' + esc(NODE[t.from].name) + ' to ' + esc(NODE[t.to].name) + '</div></div><span class="pill" style="background:' + v.color + '1a;color:' + v.color + '">' + CT.STATUS[v.status] + '</span>';
    $('#sheetBody').innerHTML = sheetHtml(t, v, r); $('#sheetBody').scrollTop = 0; box.classList.add('open');
    drawMini($('#minimap'), t, v, donor);
    $('#sheetBody').onclick = function (e) {
      var ph = e.target.closest('[data-photo]'); if (ph) { CT.proof.enlarge(ph); return; }
      var a = e.target.getAttribute('data-sh'); if (!a || e.target.disabled) return;
      if (a === 'ask') ask(v); else if (a === 'pod') askPod(v); else if (a === 'claim') claim(v); else CT.live.tripAct(id, a);
      CT.setTab(S.tab); openTrip(id);
    };
  }
  function closeTrip() { $('#sheet').classList.remove('open'); if (mini) { mini.stop(); mini.remove(); mini = null; } }
  S.asked = {}; S.podAsked = {}; S.claimed = {};
  Object.assign(CT, { openTrip: openTrip, closeTrip: closeTrip, trip: { customers: customersOf, contact: contact, delivered: delivered, podPill: podPill, askPod: askPod, claim: claim, loadBy: loadBy, askBy: askBy, tellBy: tellBy, cause: cause, lastUpdate: lastUpdate, confirmed: confirmed, docs: docsOf, orders: ordersOf, tonnes: tonnes, volume: volume, freight: freight, ask: ask, askText: askText, fact: fact } });
})();
