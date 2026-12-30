/* Workflows: rules that raise alerts and notifications, the alerts panel, the human in the loop, and the log. */
(function () {
  'use strict';
  var CT = window.CT, S = CT.state, NET = CT.NET, NODE = CT.NODE, T = CT.TODAY, $ = CT.$, esc = CT.esc, money = CT.money, price = NET.econ.price, P = NET.products;
  var TRIGGERS = {
    trip_late: { name: 'A trip due by today is running late', unit: 'days late or more', def: 2, step: 1 },
    trip_predicted: { name: 'A trip is predicted to arrive late (early warning)', unit: 'days late or more', def: 1, step: 1 },
    trip_held: { name: 'A trip is held', unit: null },
    low_cover: { name: 'A location is about to run out', unit: 'days of cover or fewer', def: 2, step: 1 },
    kpi_miss: { name: 'A tracked KPI is heading to miss its target today', unit: null },
    decision: { name: 'An AI recommendation is waiting', unit: 'dollars of profit or more', def: 5000, step: 1000 }
  };
  var SHORT = { lead: 'Lead', transport: 'Transport', inventory: 'Inventory', viewer: 'Viewer' }, CH = [['app', 'In-app'], ['email', 'Email'], ['sms', 'SMS']], SEV = ['High', 'Medium', 'Low'];
  var DEFAULT = [
    { id: 'r1', name: 'Late trip', trig: 'trip_late', level: 2, sev: 'High', to: ['transport'], ch: ['app', 'email'], on: true },
    { id: 'r2', name: 'Early warning: trip will be late', trig: 'trip_predicted', level: 1, sev: 'Medium', to: ['transport'], ch: ['app'], on: true },
    { id: 'r3', name: 'Stock about to run out', trig: 'low_cover', level: 1, sev: 'High', to: ['inventory'], ch: ['app', 'email'], on: true },
    { id: 'r4', name: 'KPI heading to miss target', trig: 'kpi_miss', level: 0, sev: 'Medium', to: ['lead'], ch: ['app'], on: true },
    { id: 'r5', name: 'AI recommendation waiting', trig: 'decision', level: 5000, sev: 'Medium', to: ['lead'], ch: ['app'], on: true },
    { id: 'r6', name: 'Trip held', trig: 'trip_held', level: 0, sev: 'High', to: ['transport', 'lead'], ch: ['app', 'sms'], on: true }
  ];
  var rules = (CT.load('rules', null) || CT.clone(DEFAULT)).filter(function (r) { return TRIGGERS[r.trig]; }), seen = {};
  function WHO() { return CT.ROLES.filter(function (r) { return r.id !== 'admin'; }).map(function (r) { return [r.id, SHORT[r.id] || r.name]; }); }
  function saveRules() { CT.save('rules', rules); }
  function when(key) { var f = CT.clock() * (0.25 + 0.75 * CT.hash01('a' + key)); return CT.fmtTime(Math.max(0.01, f)); }
  function names(list, table) { return table.filter(function (x) { return list.indexOf(x[0]) >= 0; }).map(function (x) { return x[1]; }).join(', ') || 'no one'; }

  function dayIn(d) { var x = CT.fmtDay(d); return /\d/.test(x) ? x : x.toLowerCase(); }   // 'today' inside a sentence, 'Fri 25 Dec' as it is
  // what one rule finds in today's data
  function find(r) {
    var out = [], th = +r.level || 0, add = function (ref, text, open) { out.push({ id: r.id + ':' + ref, rule: r.name, sev: r.sev, to: r.to, ch: r.ch, text: text, at: when(r.id + ref), open: open }); };
    var live = function () { return CT.tripsAt(S.hist, T, CT.clock()).filter(function (v) { return v.status !== 'arrived' && v.status !== 'planned'; }); };
    var label = function (v) { return CT.modeName(v.trip) + ' ' + v.id + ' to ' + NODE[v.trip.to].name; };
    if (r.trig === 'trip_late') live().forEach(function (v) { var t = v.trip; if (v.late >= th && t.milestones.arrived.planned <= T) add(v.id, label(v) + ' was due ' + dayIn(t.milestones.arrived.planned) + ' and is now expected ' + dayIn(t.etaDay) + ', ' + t.lateDays + (t.lateDays === 1 ? ' day' : ' days') + ' late. Cargo ' + money(t.load * price) + ', carrier ' + CT.carrierOf(t) + '.', { trip: v.id }); });
    else if (r.trig === 'trip_predicted') live().forEach(function (v) { var t = v.trip; if (v.late >= th && t.milestones.arrived.planned > T) add(v.id, 'Predicted: ' + label(v) + ' will arrive ' + t.lateDays + (t.lateDays > 1 ? ' days' : ' day') + ' late, on ' + CT.fmtDay(t.etaDay) + ' instead of ' + CT.fmtDay(t.milestones.arrived.planned) + '.', { trip: v.id }); });
    else if (r.trig === 'trip_held') live().forEach(function (v) { if (v.status === 'held') add(v.id, label(v) + ' is held. Cargo ' + money(v.trip.load * price) + '.', { trip: v.id }); });
    else if (r.trig === 'low_cover') {
      var st = S.hist.days[T - 1].stock;
      NET.nodes.forEach(function (n) { if (n.type !== 'market') return; var lo = null; P.forEach(function (p) { var x = st[n.id][p.id]; if (x.daysCover <= th && (!lo || x.daysCover < lo[1])) lo = [p, x.daysCover, x.inTransit]; });
        if (lo) add(n.id, n.name + ': ' + lo[0].name.toLowerCase() + (st[n.id][lo[0].id].onHand < 1 ? ' are out of stock. ' : ' have ' + (lo[1] < 1 ? 'less than 1 day' : lo[1].toFixed(0) + (lo[1].toFixed(0) === '1' ? ' day' : ' days')) + ' of cover. ') + (lo[2] > 0 ? Math.round(lo[2]).toLocaleString('en-US') + ' cases are on the way.' : 'Nothing is on the way.'), { node: n.id }); });
    } else if (r.trig === 'kpi_miss') CT.live.todayKpis().forEach(function (k) { if (k.st !== 'ok') add(k.id, k.lab + ' is heading to ' + (k.eod || k.val) + '. ' + k.tgt + '.', { tab: 'tower' }); });
    else if (r.trig === 'decision') CT.live.decisions().act.forEach(function (it) { var o = CT.live.ranked(it)[0]; if (o.net >= th) add(it.key, 'AI recommendation waiting: ' + o.label.toLowerCase() + ' for "' + it.title + '". Worth ' + money(o.net) + ' of profit on average, pays back in ' + o.wins + ' of ' + o.n + ' futures.', { decision: it.key }); });
    return out;
  }
  function all() { var out = []; rules.forEach(function (r) { if (r.on) out = out.concat(find(r)); }); return out.sort(function (a, b) { return SEV.indexOf(a.sev) - SEV.indexOf(b.sev); }); }
  function mine() { return all().filter(function (a) { return S.role === 'admin' || a.to.indexOf(S.role) >= 0; }); }
  function count(trig) { var n = 0; rules.forEach(function (r) { if (r.on && r.trig === trig) n += find(r).length; }); return n; }

  // ---------------------------------------------------------------- live updates: one every 45 seconds, an alert and a notification in turn
  var fed = [], popN = 0, popOn = true, popT = 0, popA = null, EVERY = 45000;
  // notifications come from today's own trips and figures
  function notes() {
    var L = [], put = function (id, t, s, open) { L.push({ id: 'n:' + id, rule: 'Notification', sev: 'Low', to: null, title: t, text: t + '. ' + s, sub: s, open: open }); }, V = CT.tripsAt(S.hist, T, CT.clock()), nm = function (v) { return CT.modeName(v.trip) + ' ' + v.id; };
    var ok = V.filter(function (v) { return v.status !== 'arrived' && v.status !== 'planned' && v.status !== 'held' && v.late < 1; }), done = V.filter(function (v) { return v.status === 'arrived' && v.trip.milestones.arrived.actual === T; }), k = CT.live.todayKpis();
    for (var i = 0; i < 4; i++) {
      var a = done[(i * 3) % (done.length || 1)], b = ok[(i * 5) % (ok.length || 1)], q = k[i % k.length];
      if (a) put('d' + a.id, nm(a) + ' has arrived in ' + NODE[a.trip.to].name, money(a.trip.load * price) + ' of goods from ' + NODE[a.trip.from].name + '.', { tab: 'trips' });
      if (b) put('o' + b.id, nm(b) + ' is on time', 'It is expected in ' + NODE[b.trip.to].name + ' ' + (/\d/.test(CT.fmtDay(b.trip.etaDay)) ? 'on ' : '') + dayIn(b.trip.etaDay) + '.', { trip: b.id });
      put('k' + q.id, q.lab + ': ' + q.val, q.tgt + '.', { tab: 'tower' });
    }
    return L.filter(function (x, i) { return L.findIndex(function (y) { return y.id === x.id; }) === i; });
  }
  function firePop() {
    if (!popOn || document.hidden || !$('#pop')) return; var n = popN++, al = mine(), a;
    if (n % 2 === 0 && al.length) { a = al[(n / 2) % al.length]; a = { id: a.id, sev: a.sev, title: a.rule, text: a.text, sub: a.text.replace(/^(AI recommendation waiting|Predicted): (.)/, function (m, k, c) { return c.toUpperCase(); }), open: a.open, alert: true }; } else { var N = notes(); a = N[Math.floor(n / 2) % N.length]; a.at = CT.fmtTime(CT.clock()); fed = [a].concat(fed.filter(function (x) { return x.id !== a.id; })).slice(0, 12); delete seen[a.id]; }
    popA = a; $('#pop').className = 'pop show ' + (a.alert ? a.sev.toLowerCase() : 'info'); $('#pop').innerHTML = '<p class="pk">' + (a.alert ? 'Alert · ' + a.sev : 'Notification') + '</p><p><b>' + esc(a.title) + '</b></p><p class="mut">' + esc(a.sub) + '</p><div class="tools"><button class="primary small" id="popView">View</button><button class="ghost small" id="popNo">Dismiss</button></div>'; clearTimeout(popT); popT = setTimeout(hidePop, 12000); refresh();
  }
  function hidePop(now) { clearTimeout(popT); var p = $('#pop'); if (now !== true && (p.contains(document.activeElement) || p.matches(':hover'))) { popT = setTimeout(hidePop, 4000); return; } p.className = 'pop'; }
  function openIt(a) {
    var o = a.open; seen[a.id] = true; CT.log('Opened the ' + (a.to === null ? 'notification' : 'alert') + ': ' + (a.text || a.sub), null, { quiet: true, kind: 'Viewing' });
    S.sel = { trip: o.trip || null, node: o.node || null, decision: o.decision || null };
    if (o.decision) { var it = CT.live.decisions().all.filter(function (x) { return x.key === o.decision; })[0]; if (it) { S.sel.trip = it.kind === 'trip' ? it.trip.id : null; S.sel.node = it.kind === 'stock' ? it.node : null; } }
    $('#alerts').classList.remove('open'); CT.setTab(o.tab && CT.can('view.' + o.tab) !== false ? o.tab : 'tower');
  }
  function list0() { return fed.concat(mine()); }

  // ---------------------------------------------------------------- alerts panel
  function refresh() {
    if (!$('#alertBtn')) return;
    var list = list0(), unread = list.filter(function (a) { return !seen[a.id]; }).length;
    $('#alertBtn').innerHTML = 'Alerts' + (unread ? ' <span class="badge">' + unread + '</span>' : '');
    if ($('#alerts').classList.contains('open')) draw(list);
  }
  function draw(list) {
    list = list || list0();
    $('#alertList').innerHTML = list.length ? list.map(function (a, i) {
      return '<div class="alert ' + a.sev.toLowerCase() + (seen[a.id] ? ' read' : '') + '"><div class="ah"><span class="pill sev-' + a.sev.toLowerCase() + '">' + a.sev + '</span><span class="mut">' + a.at + ' · ' + esc(a.rule) + '</span></div><p>' + esc(a.text) + '</p>' +
        '<div class="af"><span class="mut">' + (a.to ? 'Sent to ' + esc(names(a.to, WHO())) + ' · ' + esc(names(a.ch, CH)) : 'For information') + '</span><button class="ghost small" data-open="' + i + '">Open</button></div></div>';
    }).join('') : '<p class="mut">No alerts for your role right now. Alert rules are set in Settings, under Workflows.</p>';
    $('#alertList').onclick = function (e) {
      var i = e.target.getAttribute('data-open'); if (i === null) return;
      openIt(list[+i]);
    };
  }
  // ---------------------------------------------------------------- activity: one log for every screen, and a short confirmation after each action
  var toastTimer = null, burst = 0;
  // ---- one log, in two places: the latest here, all of it with filters and a download in Settings
  function entries() { var all = CT.can('view.audit'), me = CT.roleName(S.role); return S.log.filter(function (l) { return all || l.who === me; }); }
  function byPill(l) { return '<span class="pill by-' + l.by.toLowerCase() + '">' + (l.by === 'Person' ? 'Person' : l.by) + '</span>'; }
  function drawLog() {
    var l = entries().filter(function (x) { return x.kind !== 'Viewing'; }), show = l.slice(0, 30);
    $('#logList').innerHTML = '<button class="ghost small" id="fullLog">Open the full audit log</button>' + (show.length ? show.map(function (x) { return '<div class="alert"><div class="ah"><b>' + esc(x.who) + '</b>' + byPill(x) + '</div><p>' + esc(x.text) + '</p><div class="mut">' + x.date + ', ' + x.at + ' · ' + esc(x.place) + '</div></div>'; }).join('') : '<p class="mut">Nothing yet today.</p>');
    $('#fullLog').onclick = function () { $('#activity').classList.remove('open'); CT.openSettings('log'); };
  }
  var LF = { by: '', kind: '', place: '', q: '' };
  function logRows() {
    var q = LF.q.toLowerCase(); return entries().filter(function (l) { return (!LF.by || l.by === LF.by) && (!LF.kind || l.kind === LF.kind) && (!LF.place || l.place.indexOf(LF.place) >= 0) && (!q || (l.text + ' ' + l.who + ' ' + l.place).toLowerCase().indexOf(q) >= 0); });
  }
  function zone() { var m = new Date().toLocaleTimeString('en-GB', { timeZoneName: 'short' }).match(/[A-Z].*$/); return m ? m[0] : 'local time'; }
  function logTable() {
    var l = logRows(), show = l.slice(0, 200);
    return '<p class="mut" role="status">' + l.length + ' of ' + entries().length + ' entries' + (l.length > 200 ? ', the latest 200 shown; the download has all' : '') + '. Times are in ' + zone() + '.</p>' + (show.length ? '<div class="scroll logbox"><table class="grid logt"><thead><tr><th>Date and time</th><th>Who</th><th>Signed in from</th><th>Type</th><th>Location</th><th>What happened</th></tr></thead><tbody>' + show.map(function (x) { return '<tr><td>' + x.date + '<div class="mut">' + x.at + '</div></td><td>' + byPill(x) + '<div>' + esc(x.who) + '</div></td><td>' + esc(x.from) + '</td><td>' + x.kind + '</td><td>' + esc(x.place) + '</td><td>' + esc(x.text) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="mut">No entry matches.</p>');
  }
  function logHtml() {
    var uniq = function (k) { var o = {}; entries().forEach(function (l) { o[l[k]] = 1; }); return Object.keys(o).sort(); }, sel = function (k, lab, opts) { return '<select data-lf="' + k + '" aria-label="' + lab + '"><option value="">' + lab + '</option>' + opts.map(function (o) { return '<option' + (o === LF[k] ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select>'; };
    return '<section class="card"><div class="chead"><h2>Activity and audit log</h2><button class="ghost small" data-lx="1">Download Excel</button></div><p class="mut">One record of what people, the AI and the workflow rules did today, with the time and the location.' + (CT.can('view.audit') ? '' : ' Your role sees its own actions only.') + '</p>' +
      '<div class="tools logf">' + sel('by', 'Everyone', ['Person', 'AI', 'Rule']) + sel('kind', 'All types', uniq('kind')) + sel('place', 'All locations', ['Whole network'].concat(NET.nodes.map(function (n) { return n.name; }).sort())) + '<input type="text" data-lf="q" placeholder="Search" aria-label="Search the log" value="' + esc(LF.q) + '"></div><div id="logt">' + logTable() + '</div>' +
      '<p class="mut">"Signed in from" is the base set for each role. A production build would take it from the sign-in or the device, and keep the log on the server so nobody can edit it. In this prototype it starts again when the page reloads.</p></section>';
  }
  function logEvent(e) {
    var k = e.target.getAttribute && e.target.getAttribute('data-lf');
    if (k && e.type !== 'click') { LF[k] = e.target.value; $('#logt').innerHTML = logTable(); return true; }
    if (e.type === 'click' && e.target.getAttribute('data-lx')) {
      var h = function (t) { return { v: t, s: 'head' }; }, rows = [[{ v: 'Activity and audit log', s: 'title' }], [{ v: 'Times are in ' + zone() + '. Made with Foresight, a prototype with synthetic data.', s: 'sub' }], [], ['Date', 'Time', 'Who', 'By', 'Signed in from', 'Type', 'Location', 'What happened'].map(h)].concat(logRows().map(function (x) { return [x.when, x.at, x.who, x.by, x.from, x.kind, x.place, x.text]; })), d = new Date(), p = function (n) { return String(n).padStart(2, '0'); };
      var url = URL.createObjectURL(new Blob([window.CTXlsx.build([{ name: 'Audit log', cols: [18, 10, 24, 10, 18, 13, 26, 90], rows: rows, freeze: 4, land: true, grid: true, filter: rows.length > 5 ? 'A4:H' + rows.length : '' }])], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })), a = document.createElement('a');
      a.href = url; a.download = 'audit-log-' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '.xlsx'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 10000); CT.log('Downloaded ' + a.download); return true;
    }
    return false;
  }
  // what the AI and the rules did before anyone looked: the alerts they raised and the actions they recommended
  function seedLog() {
    var put = function (at, key, text, who, by, kind, place) { var t = at.split(':'), d = new Date(); d.setHours(+t[0], +t[1], Math.floor(60 * CT.hash01('s' + key)), 0); if (d > new Date()) d = new Date(); CT.log(text, who, { when: d, by: by, kind: kind, place: place, quiet: true }); };
    all().forEach(function (a) { put(a.at, a.id, a.text, 'Rule: ' + a.rule, 'Rule', 'Alert', a.open.node ? NODE[a.open.node].name : (a.open.trip ? undefined : (a.open.decision ? undefined : 'Whole network'))); });
    CT.live.decisions().act.forEach(function (it) { var o = CT.live.ranked(it)[0]; put(when('rec' + it.key), 'rec' + it.key, 'Recommended: ' + o.label.toLowerCase() + ' ' + o.detail + ' for "' + it.title + '". Tested in ' + o.n + ' futures, pays back in ' + o.wins + '. Waiting for a person to decide.', 'AI', 'AI', 'Recommendation'); });
  }
  function openLog() { CT.closeTrip(); $('#drawer').classList.remove('open'); $('#alerts').classList.remove('open'); $('#toast').classList.remove('show'); drawLog(); $('#activity').classList.add('open'); }
  CT.onLog = function (l) {
    if (!$('#toast')) return;
    if ($('#activity').classList.contains('open')) drawLog();
    burst++; clearTimeout(toastTimer);
    $('#toastText').textContent = burst > 1 ? burst + ' actions recorded' : l.text;
    $('#toast').classList.add('show');
    setTimeout(function () { burst = 0; }, 400);
    toastTimer = setTimeout(function () { $('#toast').classList.remove('show'); }, 6000);
  };
  function initPanel() {
    $('#logBtn').onclick = function () { if ($('#activity').classList.contains('open')) $('#activity').classList.remove('open'); else openLog(); };
    $('#toastView').onclick = openLog;
    $('#closeSheet').onclick = CT.closeTrip;
    $('#closeLog').onclick = function () { $('#activity').classList.remove('open'); };
    $('#alertBtn').onclick = function () { CT.closeTrip(); $('#activity').classList.remove('open'); $('#drawer').classList.remove('open'); $('#alerts').classList.toggle('open'); draw(); };
    $('#closeAlerts').onclick = function () { $('#alerts').classList.remove('open'); };
    $('#pop').onclick = function (e) { if (e.target.id === 'popView') { hidePop(true); openIt(popA); refresh(); } else if (e.target.id === 'popNo') hidePop(true); }; $('#popOn').onchange = function () { popOn = this.checked; if (!popOn) hidePop(true); }; setInterval(firePop, EVERY); CT.pop = { fire: firePop, every: EVERY };
    $('#readAlerts').onclick = function () { list0().forEach(function (a) { seen[a.id] = true; }); refresh(); CT.log('Marked all alerts as read', null, { quiet: true, kind: 'Viewing' }); };
  }

  // ---------------------------------------------------------------- workflow manager (Settings)
  function ticks(r, key, table, dis) { return table.map(function (x) { return '<label class="tick"><input type="checkbox" data-rule="' + r.id + '|' + key + '|' + x[0] + '"' + (r[key].indexOf(x[0]) >= 0 ? ' checked' : '') + dis + '>' + x[1] + '</label>'; }).join(''); }
  // the AI never acts by itself: every decision waits for a person
  function hitlHtml() {
    var n = function (re) { return S.log.filter(function (l) { return l.kind === 'Decision' && re.test(l.text); }).length; }, step = function (w, t, hum) { return '<li' + (hum ? ' class="hum"' : '') + '><b>' + t + '</b><span>' + w + '</span></li>'; };
    return '<section class="card"><div class="chead"><h2>Human in the loop (HITL)</h2><span class="mut">the AI recommends, a person decides</span></div>' +
      '<ol class="loop">' + step('AI', 'Watch') + step('AI', 'Test options') + step('AI', 'Recommend') + step('Person', 'Decide', true) + step('System', 'Carry out') + step('System', 'Log') + '</ol>' +
      '<div class="hstat"><span><b>' + CT.live.decisions().act.length + '</b> waiting for a person</span><span><b>' + n(/^(Approved|Expedited|Held for|Re-routed)/) + '</b> approved today</span><span><b>' + n(/^Dismissed/) + '</b> dismissed today</span></div>' +
      '<p class="mut">Nothing is carried out until a person approves it. They can approve the recommendation, choose another option or dismiss it. Every decision is logged with the time, the location and who made it.</p></section>';
  }
  function settingsHtml() {
    var ok = CT.can('manage.workflows'), dis = ok ? '' : ' disabled', sent = all();
    return hitlHtml() + '<section class="card"><div class="chead"><h2>Workflow manager</h2><span class="mut">who is alerted, about what, and who decides</span></div>' +
      '<p class="mut">Each rule watches today\'s operations. When its condition is met, it raises an alert for the roles you tick and sends it by the channels you tick. Switch a rule on or change its level and the alerts change at once. ' + (ok ? '' : 'Your role cannot change these rules.') + '</p>' +
      '<div class="rules">' + rules.map(function (r) {
        var t = TRIGGERS[r.trig], n = r.on ? find(r).length : 0;
        return '<div class="rule' + (r.on ? '' : ' off') + '"><div class="r1"><label class="switch"><input type="checkbox" data-rule="' + r.id + '|on"' + (r.on ? ' checked' : '') + dis + ' aria-label="Switch rule on or off"><span></span></label>' +
          '<div class="rn"><b>' + esc(r.name) + '</b><div class="mut">When: ' + esc(t.name.charAt(0).toLowerCase() + t.name.slice(1)) + (t.unit ? ', <input type="number" class="num sm" data-rule="' + r.id + '|level" value="' + r.level + '" step="' + t.step + '" min="0"' + dis + ' aria-label="Level"> ' + t.unit : '') + '</div></div>' +
          '<span class="pill ' + (!r.on ? '' : (n ? 'sev-' + r.sev.toLowerCase() : 'healthy')) + '">' + (!r.on ? 'Off' : n + (n === 1 ? ' alert now' : ' alerts now')) + '</span>' +
          '<button class="ghost small" data-rule="' + r.id + '|del"' + dis + ' title="Remove this rule">&times;</button></div>' +
          '<div class="r2"><span>Severity <select data-rule="' + r.id + '|sev"' + dis + '>' + SEV.map(function (s) { return '<option' + (s === r.sev ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select></span><span>' + 'Alert ' + ticks(r, 'to', WHO(), dis) + '</span><span>By ' + ticks(r, 'ch', CH, dis) + '</span></div><div class="hitl"><span class="pill hitlp">HITL</span> ' + ((r.trig === 'decision' ? 'Nothing happens until ' : 'The rule only informs. ') + (r.trig === 'decision' ? 'a person approves: ' + esc(names(r.to, WHO())) + '.' : 'What to do is decided by ' + esc(names(r.to, WHO())) + '.')) + '</div></div>';
      }).join('') + '</div>' +
      '<div class="dbar add"><span><b>Add a rule</b></span><input type="text" id="rname" placeholder="Name of the rule"' + dis + '><select id="rtrig"' + dis + '>' + Object.keys(TRIGGERS).map(function (k) { return '<option value="' + k + '">' + esc(TRIGGERS[k].name) + '</option>'; }).join('') + '</select><button class="primary small" data-rule="new"' + dis + '>Add rule</button><button class="ghost small" data-rule="reset"' + dis + '>Back to the default rules</button></div></section>' +
      '<section class="card"><div class="chead"><h2>Notifications sent today</h2><span class="mut">' + sent.length + ' from the rules that are on</span></div>' +
      (sent.length ? '<div class="scroll tall"><table class="grid small"><thead><tr><th>Time</th><th>Severity</th><th>Rule</th><th>Message</th><th>Sent to</th><th>By</th></tr></thead><tbody>' + sent.map(function (a) { return '<tr><td>' + a.at + '</td><td><span class="pill sev-' + a.sev.toLowerCase() + '">' + a.sev + '</span></td><td>' + esc(a.rule) + '</td><td>' + esc(a.text) + '</td><td>' + esc(names(a.to, WHO())) + '</td><td>' + esc(names(a.ch, CH)) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="mut">No rule is raising an alert right now.</p>') +
      '<p class="mut">In-app alerts appear under Alerts at the top right, for the roles ticked. In this prototype email and SMS are listed here, not sent.</p></section>';
  }
  // returns true when the settings screen should be drawn again
  function settingsEvent(e) {
    var a = e.target.getAttribute && e.target.getAttribute('data-rule'); if (!a || !CT.can('manage.workflows')) return false;
    var k = a.split('|'), r = rules.filter(function (x) { return x.id === k[0]; })[0], el = e.target;
    if (e.type === 'click') {
      if (a === 'new') { var tg = $('#rtrig').value; rules.push({ id: 'r' + Date.now().toString(36), name: $('#rname').value.trim() || TRIGGERS[tg].name, trig: tg, level: TRIGGERS[tg].def || 0, sev: 'Medium', to: ['lead'], ch: ['app'], on: true }); CT.log('Added the workflow rule "' + rules[rules.length - 1].name + '"'); }
      else if (a === 'reset') { rules = CT.clone(DEFAULT); CT.log('Restored the default workflow rules'); }
      else if (k[1] === 'del' && r) { rules = rules.filter(function (x) { return x !== r; }); CT.log('Removed the workflow rule "' + r.name + '"'); }
      else return false;
    } else {
      if (!r) return false;
      if (k[1] === 'on') { r.on = el.checked; CT.log('Switched the workflow rule "' + r.name + '" ' + (r.on ? 'on' : 'off')); }
      else if (k[1] === 'level') { var v = parseFloat(el.value); if (isFinite(v) && v >= 0) { r.level = v; CT.log('Changed the level of the workflow rule "' + r.name + '" to ' + v, null, { quiet: true }); } }
      else if (k[1] === 'sev') { r.sev = el.value; CT.log('Changed the severity of the workflow rule "' + r.name + '" to ' + r.sev.toLowerCase(), null, { quiet: true }); }
      else if (k[1] === 'to' || k[1] === 'ch') { var i = r[k[1]].indexOf(k[2]); if (el.checked && i < 0) r[k[1]].push(k[2]); if (!el.checked && i >= 0) r[k[1]].splice(i, 1); CT.log('Workflow rule "' + r.name + '" now goes to ' + names(r.to, WHO()) + ', by ' + names(r.ch, CH), null, { quiet: true }); }
    }
    saveRules(); refresh();
    return true;
  }
  CT.flow = { seedLog: seedLog, logHtml: logHtml, logEvent: logEvent, dropRole: function (id) { rules.forEach(function (r) { r.to = r.to.filter(function (x) { return x !== id; }); }); saveRules(); }, all: all, mine: mine, count: count, refresh: refresh, initPanel: initPanel, settingsHtml: settingsHtml, settingsEvent: settingsEvent };
})();
