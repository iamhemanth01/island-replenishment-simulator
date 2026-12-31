/* Control tower prototype: simulation workspace, dashboard builder, settings, copilot and the page shell. */
(function () {
  'use strict';
  var CT = window.CT, S = CT.state, NET = CT.NET, NODE = CT.NODE, T = CT.TODAY, H = CT.H, $ = CT.$, esc = CT.esc, money = CT.money, num = CT.num, C = CT.C;
  var P = NET.products, price = NET.econ.price, margin = NET.econ.margin;
  var MARKETS = NET.nodes.filter(function (n) { return n.type === 'market'; }), HUBS = NET.nodes.filter(function (n) { return n.type === 'hub'; });
  CT.maps = [];

  // ================================================================ simulation: what if something big happens, and what do we do?
  var sim = CT.load('sim4', null) || { tab: 'transport' };
  function saveSim() { CT.save('sim4', sim); }
  function simTabs() {
    var t = { transport: 'Tomorrow\'s trucks, by cost to serve', demand: 'The next weeks: demand, delays and closures, by profit and lost sales' };
    return '<section class="card slim"><div class="chead"><div class="seg">' + [['transport', 'Transport'], ['demand', 'Demand and supply']].map(function (x) { return '<button data-tabs="' + x[0] + '"' + (x[0] === sim.tab ? ' class="on"' : '') + '>' + x[1] + '</button>'; }).join('') + '</div><span class="mut">' + t[sim.tab] + '</span></div></section>';
  }
  function renderSim(main) {
    var top = document.createElement('div'), box = document.createElement('div'); top.innerHTML = simTabs(); box.className = 'labbox';
    main.innerHTML = ''; main.appendChild(top.firstChild); main.appendChild(box);
    main.onclick = function (e) { var a = e.target.getAttribute('data-tabs'); if (a) openSim(a); };
    CT.lab.render(box, sim.tab);
  }
  function openSim(tab) { sim.tab = tab; saveSim(); CT.setTab('simulation'); }
  CT.openSim = openSim;

  // ================================================================ settings: roles and access
  var setView = 'roles', roleForm = null;      // roleForm: the role being created or changed
  function sites() { return ['Head office'].concat(NET.nodes.map(function (n) { return n.name; })); }
  function opts(list, cur) { return list.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === cur ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join(''); }
  function roleFormHtml() {
    var f = roleForm, g = '';
    return '<section class="card rform"><div class="chead"><h2>' + (f.id ? 'Change role: ' + esc(CT.roleName(f.id)) : 'Create a role') + '</h2></div><div class="rf1"><label>Name<input type="text" data-rf="name" maxlength="40" value="' + esc(f.name) + '" placeholder="Island supply manager"></label><label>Based in<select data-rf="site">' + opts(sites().map(function (s) { return [s, s]; }), f.site) + '</select></label>' +
      (f.id ? '' : '<label>Start from<select data-rf="from">' + opts([['', 'Nothing ticked']].concat(CT.ROLES.filter(function (r) { return r.id !== 'admin'; }).map(function (r) { return [r.id, r.name]; })), f.from) + '</select></label>') + '<label class="wide">What it is for<input type="text" data-rf="about" maxlength="100" value="' + esc(f.about) + '" placeholder="Looks after stock and orders for the islands"></label></div>' +
      '<div class="rf2">' + ['See', 'Do', 'Admin'].map(function (x) { return '<fieldset><legend>' + x + '</legend>' + CT.PERMS.filter(function (p) { return p.group === x; }).map(function (p) { return '<label><input type="checkbox" data-rp="' + p.id + '"' + (f.perms[p.id] ? ' checked' : '') + '> ' + esc(p.name) + '</label>'; }).join('') + '</fieldset>'; }).join('') + '</div>' +
      '<div class="tools"><button class="primary small" data-ra="save">' + (f.id ? 'Save changes' : 'Create role') + '</button><button class="ghost small" data-ra="cancel">Cancel</button><span class="neg" id="rmsg" role="alert"></span></div></section>';
  }
  function rolesHtml(adm) {
    var lastGroup = '';
    return (roleForm && adm ? roleFormHtml() : '') + '<section class="card"><div class="chead"><h2>Roles and access</h2><div class="tools"><span class="mut">Signed in as <b>' + esc(CT.roleName(S.role)) + '</b></span>' + (adm ? '<button class="primary small" data-ra="new"' + (roleForm ? ' disabled' : '') + '>+ Create a role</button>' : '<button class="ghost small" data-ra="admin">Sign in as Administrator to create a role</button>') + '</div></div>' +
      '<p class="mut">Each role sees only its own screens and can take only its own actions. ' + (adm ? 'Change any tick below; it applies at once.' : 'Only an administrator can create roles or change this table.') + '</p>' +
      '<div class="scroll"><table class="grid matrix"><thead><tr><th>Permission</th>' + CT.ROLES.map(function (r) { return '<th class="c">' + esc(r.name) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      CT.PERMS.map(function (p) {
        var head = p.group !== lastGroup ? '<tr class="grp"><td colspan="' + (CT.ROLES.length + 1) + '">' + p.group + '</td></tr>' : ''; lastGroup = p.group;
        return head + '<tr><td>' + esc(p.name) + '</td>' + CT.ROLES.map(function (r) { return '<td class="c"><input type="checkbox" data-perm="' + r.id + '|' + p.id + '"' + (r.id === 'admin' || (S.perms[r.id] || {})[p.id] ? ' checked' : '') + (adm && r.id !== 'admin' ? '' : ' disabled') + ' aria-label="' + esc(r.name + ': ' + p.name) + '"></td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table></div></section>' +
      '<section class="card"><div class="chead"><h2>All roles</h2><span class="mut">' + CT.ROLES.length + ' roles, ' + CT.ROLES.filter(function (r) { return r.custom; }).length + ' created here</span></div><table class="grid"><thead><tr><th>Role</th><th>What it is for</th><th>Based in</th><th></th></tr></thead><tbody>' + CT.ROLES.map(function (r) { return '<tr><td><b>' + esc(r.name) + '</b>' + (r.custom ? ' <span class="pill">Custom</span>' : '') + '</td><td>' + esc(r.about) + '</td><td>' + esc(r.site) + '</td><td class="r acts">' + (r.custom && adm ? '<button data-ra="edit:' + r.id + '" aria-label="Edit ' + esc(r.name) + '">Edit</button><button data-ra="del:' + r.id + '" aria-label="Delete ' + esc(r.name) + '">Delete</button>' : '') + '</td></tr>'; }).join('') + '</tbody></table>' +
      '<p class="mut">In this prototype the roles are enforced in the page only. A production build enforces them on the server, with single sign-on.</p></section>';
  }
  function roleAct(a, main) {
    var id = a.split(':')[1], f = roleForm, again = function () { renderSettings(main); }, r;
    if (a === 'admin') { signIn('admin'); return; }
    if (!CT.can('manage.roles')) return;
    if (a === 'new') { roleForm = { name: '', about: '', site: 'Head office', from: '', perms: {} }; again(); $('[data-rf=name]').focus(); }
    else if (a === 'cancel') { roleForm = null; again(); }
    else if (a.indexOf('edit:') === 0) { r = CT.roleOf(id); roleForm = { id: id, name: r.name, about: r.about, site: r.site, from: '', perms: CT.clone(S.perms[id] || {}) }; again(); window.scrollTo(0, 0); $('[data-rf=name]').focus(); }
    else if (a.indexOf('del:') === 0) {
      r = CT.roleOf(id); if (!window.confirm('Delete the role "' + r.name + '"? This cannot be undone.')) return;
      CT.ROLES.splice(CT.ROLES.indexOf(r), 1); delete S.perms[id]; CT.flow.dropRole(id); CT.saveRoles(); CT.log('Deleted the role "' + r.name + '"'); if (roleForm && roleForm.id === id) roleForm = null;
      if (S.role === id) { signIn('lead'); return; } renderShell(); again();
    } else if (a === 'save') {
      var nm = f.name.trim(), bad = !nm ? 'Give the role a name.' : (CT.ROLES.some(function (x) { return x.id !== f.id && x.name.toLowerCase() === nm.toLowerCase(); }) ? 'There is already a role with that name.' : (!CT.PERMS.some(function (p) { return p.group === 'See' && p.id.slice(0, 5) === 'view.' && f.perms[p.id]; }) ? 'Tick at least one screen under See.' : ''));
      if (bad) { $('#rmsg').textContent = bad; return; }
      if (f.id) { r = CT.roleOf(f.id); } else { r = { id: 'c' + Date.now().toString(36), custom: true }; CT.ROLES.push(r); }
      r.name = nm; r.about = f.about.trim() || 'Custom role'; r.site = f.site; S.perms[r.id] = f.perms; CT.saveRoles(); roleForm = null;
      CT.log((f.id ? 'Changed' : 'Created') + ' the role "' + nm + '", based in ' + r.site + ', with ' + CT.PERMS.filter(function (p) { return r && S.perms[r.id][p.id]; }).length + ' of ' + CT.PERMS.length + ' permissions', null, { kind: 'Access' }); renderShell(); again();
    }
  }
  function signIn(id) { S.role = id; CT.save('role', id); CT.log('Signed in as ' + CT.roleName(id), null, { quiet: true, kind: 'Access', place: CT.roleOf(id).site }); setTab(S.tab); }
  function openSettings(v) { setView = v; CT.setTab('settings'); window.scrollTo(0, 0); }
  CT.openSettings = openSettings;
  // ---------- connected systems (MCP)
  var X = window.MCP, mform = {};
  X.start([
    { id: 'track', n: 'Vehicle tracking', eg: 'Truck GPS, vessel AIS', gives: 'Where every truck and vessel is now', tools: ['read position', 'read arrival time'], on: true },
    { id: 'tms', n: 'Transport system (TMS)', eg: 'SAP TM, Oracle OTM', gives: 'Trips, bookings, carriers and freight cost', tools: ['read trips', 'read bookings', 'change booking'], on: true, access: 'ask' },
    { id: 'wms', n: 'Warehouse system (WMS)', eg: 'Manhattan, SAP EWM', gives: 'Stock in every warehouse and store room', tools: ['read stock', 'read receipts'], on: true },
    { id: 'erp', n: 'ERP', eg: 'SAP S/4HANA, Oracle', gives: 'Orders, prices and cost', tools: ['read orders', 'read cost', 'post transfer'], on: true, access: 'ask' },
    { id: 'port', n: 'Port and customs', eg: 'Port community systems', gives: 'Berth times, holds and clearances', tools: ['read berth plan', 'read customs status'], on: false },
    { id: 'weather', n: 'Weather service', eg: 'Any storm and forecast provider', gives: 'Storm warnings on routes and at ports', tools: ['read forecast', 'read warnings'], on: false },
    { id: 'carrier', n: 'Carrier messages', eg: 'EDI, carrier portals', gives: 'Delay notices and proof of delivery', tools: ['read messages', 'send question'], on: false, access: 'ask' },
    { id: 'chat', n: 'Team chat', eg: 'Microsoft Teams, Slack', gives: 'Alerts, sent to your channels', tools: ['post message', 'read replies'], on: false, access: 'ask' }]);
  function mcpAct(e, main, adm) {
    var b = e.target, id = b.getAttribute('data-mc') || b.getAttribute('data-md') || b.getAttribute('data-mt') || b.getAttribute('data-mr'), x = id && X.get(id); if (!x || !adm || b.disabled) return !!id; mform.msg = ''; var say = function (t) { CT.log(t, null, { kind: 'Access', place: 'Whole network' }); };
    if (b.getAttribute('data-mr')) { X.remove(id); say('Removed ' + x.n + ' from the connected systems'); } else if (b.getAttribute('data-md')) { X.set(id, false); say('Disconnected ' + x.n); }
    else { var first = !!b.getAttribute('data-mc'); x.busy = true; setTimeout(function () { X.set(id, true); say((first ? 'Connected ' : 'Read again from ') + x.n); if (S.tab === 'settings' && setView === 'mcp') renderSettings(main); }, 1900); }
    renderSettings(main); return true;
  }
  // answers that come straight from one connected system: a trip, or the stock in one place
  function fromSystem(q) {
    var off = function (id, what) { var n = X.get(id).n; return { t: n + ' is not connected, so I cannot read ' + what + '. The Administrator can connect it in Settings, under Connected systems.', src: 'Connected systems' }; };
    var m = q.match(/\b([a-z]\d{2}-\d{3}[a-z]?)\b/i);
    if (m) { if (!X.on('track')) return off('track', 'where it is'); var v = CT.tripsAt(S.hist, T, CT.clock()).filter(function (z) { return z.id.toLowerCase() === m[1].toLowerCase(); })[0]; if (!v) return { t: 'I cannot find ' + m[1].toUpperCase() + ' among today\'s trips.', src: 'Vehicle tracking' };
      var t = v.trip, done = v.status === 'arrived', day = function (d) { var f = CT.fmtDay(d); return /\d/.test(f) ? 'on ' + f : f.toLowerCase(); }; return { t: CT.modeName(t) + ' ' + v.id + ', ' + NODE[t.from].name + ' to ' + NODE[t.to].name + '.\n• ' + (done ? 'It has arrived.' : v.status === 'planned' ? 'It has not left yet. It is expected ' + day(t.etaDay) + '.' : v.status === 'held' ? 'It is held. It is expected ' + day(t.etaDay) + '.' : 'It is on the way and expected ' + day(t.etaDay) + '.') + (v.late >= 1 ? ' That is ' + v.late + (v.late === 1 ? ' day' : ' days') + ' late.' : done ? '' : ' It is on time.') + '\n• Cargo: ' + CT.num(t.load) + ' cases, ' + money(t.load * NET.econ.price) + '. Carrier: ' + CT.carrierOf(t) + '.', src: X.on('tms') ? 'Vehicle tracking, transport system' : 'Vehicle tracking' }; }
    var s = q.toLowerCase(), n = /stock|cover|inventor|how (much|many)/.test(s) && nameIn(s, MARKETS); if (!n || /what if|chart|graph|lost/.test(s)) return null; if (!X.on('wms')) return off('wms', 'stock');
    var st = S.hist.days[T - 1].stock[n.id]; return { t: 'Stock in ' + n.name + ' now:\n' + NET.products.map(function (p) { var z = st[p.id]; return '• ' + p.name + ': ' + (z.onHand < 1 ? 'none' : CT.num(Math.round(z.onHand)) + ' cases, ' + z.daysCover.toFixed(1) + ' days') + (z.inTransit > 0 ? ', and ' + CT.num(Math.round(z.inTransit)) + ' on the way' : ''); }).join('\n'), src: 'Warehouse system' };
  }
  function renderSettings(main) {
    var adm = CT.can('manage.roles'), html;
    var tabs = '<section class="card slim"><div class="seg" id="stabs">' + [['roles', 'Roles and access'], ['flows', 'Workflows and human in the loop'], ['log', 'Activity and audit log'], ['mcp', 'Connected systems (MCP)'], ['ai', 'AI Key setup']].map(function (x) { return '<button data-sv="' + x[0] + '"' + (x[0] === setView ? ' class="on"' : '') + '>' + x[1] + '</button>'; }).join('') + '</div></section>';
    if (setView === 'flows') html = CT.flow.settingsHtml();
    else if (setView === 'log') html = CT.flow.logHtml();
    else if (setView === 'mcp') html = '<section class="card">' + X.html(adm, mform) + '</section>';
    else if (setView === 'roles') html = rolesHtml(adm);
    else html = '<section class="card"><div class="chead"><h2>How the AI works here</h2></div><p class="mut">The AI scans every trip and stock position, tests each possible action in the digital twin, and recommends only what the twin shows will pay back. In this prototype the explanations are written from the twin\'s numbers by built-in wording. With an API key below, a language model writes them from the same numbers. A person always decides (human in the loop, HITL).</p>' + (adm ? '<label class="frow wide"><span>API key for live answers (optional)</span><input id="key" type="password" value="' + esc(S.apiKey) + '" placeholder="Leave empty to use the built-in explanations" autocomplete="off"></label><div class="keyrow"><button class="ghost small" id="keytest" data-kt="1">Test connection</button><span id="keymsg" role="status"></span></div><p class="mut">The test sends one short question and usually costs less than a cent. The key stays in this browser tab\'s memory only. It is never saved and is not in the page\'s code.</p>' : '<p class="mut">Only an administrator can set the copilot\'s API key.</p>') + '</section>' +
      '<section class="card"><div class="chead"><h2>Start fresh</h2></div><p class="mut">Clears today\'s actions, saved scenarios, dashboards, KPI choices, workflow rules, custom roles and role changes.</p><button class="ghost" data-reset="1">Reset</button></section>';
    main.innerHTML = tabs + html; showKey();
    main.onsubmit = function (e) { if (e.target.id !== 'mform') return; e.preventDefault(); var n = $('#mname').value, u = $('#murl').value, er = adm ? X.add(n, u) : 'Your role cannot add a system.'; mform = er ? { name: n, url: u, msg: er, bad: true } : { msg: n.trim() + ' was added. It needs a sign-in before it can be used.' }; if (!er) CT.log('Added the MCP server ' + n.trim(), null, { kind: 'Access', place: 'Whole network' }); renderSettings(main); if (er) $('#mname').focus(); };
    main.onchange = function (e) {
      var mx = e.target.getAttribute('data-mx'); if (mx) { if (adm) { X.get(mx).access = e.target.value; CT.log('Changed access for ' + X.get(mx).n + ' to ' + (e.target.value === 'ask' ? 'read, and write after approval' : 'read only'), null, { kind: 'Access', place: 'Whole network' }); } return; }
      if (CT.flow.logEvent(e)) return; if (CT.flow.settingsEvent(e)) { renderSettings(main); return; }
      var p = e.target.getAttribute('data-perm'), rf = e.target.getAttribute('data-rf'), rp = e.target.getAttribute('data-rp');
      if (rf === 'from') { roleForm.from = e.target.value; roleForm.perms = CT.clone(S.perms[e.target.value] || {}); renderSettings(main); $('[data-rf=from]').focus(); return; }
      if (rf) roleForm[rf] = e.target.value; if (rp) roleForm.perms[rp] = e.target.checked;
      if (e.target.id === 'key') CT.log(S.apiKey ? 'Set the copilot\'s API key' : 'Removed the copilot\'s API key', null, { kind: 'Access' });
      if (p && adm) { var k = p.split('|'); S.perms[k[0]] = S.perms[k[0]] || {}; S.perms[k[0]][k[1]] = e.target.checked; CT.save('perms', S.perms); CT.log('Changed access for ' + CT.roleName(k[0]) + ': "' + CT.PERMS.filter(function (x) { return x.id === k[1]; })[0].name + '" ' + (e.target.checked ? 'on' : 'off'), null, { kind: 'Access' }); }
    };
    main.oninput = function (e) { if (e.target.id === 'key') { S.apiKey = cleanKey(e.target.value); keyState = null; showKey(); } var rf = e.target.getAttribute('data-rf'); if (rf && rf !== 'from') roleForm[rf] = e.target.value; if (e.target.getAttribute('data-lf') === 'q') CT.flow.logEvent(e); };
    main.onclick = function (e) {
      var sv = e.target.getAttribute('data-sv'), ra = e.target.getAttribute('data-ra');
      if (e.target.getAttribute('data-kt')) { if (adm && S.apiKey) testKey(); return; }
      if (mcpAct(e, main, adm)) return;
      if (sv) { mform = {}; setView = sv; roleForm = null; renderSettings(main); return; }
      if (ra) { roleAct(ra, main); return; }
      if (CT.flow.logEvent(e)) return;
      if (CT.flow.settingsEvent(e)) { renderSettings(main); return; }
      if (!e.target.getAttribute('data-reset')) return;
      try { ['sim', 'sim2', 'sim3', 'lab1', 'lab2', 'lab3', 'lab4', 'sim4', 'dash3', 'dash4', 'dash5', 'ana1', 'ana2', 'perms', 'role', 'roles', 'rules', 'kpis', 'learn'].forEach(function (k) { localStorage.removeItem('ct2.' + k); }); } catch (err) { /* nothing stored */ }
      location.reload();
    };
  }

  // ================================================================ copilot
  function summary() {
    var d = S.hist.days[T - 1], to = CT.windowTotals(S.hist, 1, T);
    return {
      note: 'Synthetic data from a simulation. All figures are assumed.',
      today: CT.live.todayKpis().map(function (k) { return { measure: k.lab, now: k.val + ' ' + k.sub, end_of_day_at_this_rate: k.eod, target: k.tgt }; }),
      to_date: { fill_pct: +to.fillPct.toFixed(1), lost_sales_usd: Math.round(to['lostSales$']), cost_to_serve_pct: +to.costToServePct.toFixed(1), late_trips: to.lateTrips },
      trips_needing_a_decision: CT.live.tripIssues().slice(0, 8).map(function (i) { return i.title + ' (' + i.meta + ')'; }),
      stock_needing_a_decision: CT.live.stockIssues().slice(0, 8).map(function (i) { return i.title + ' (' + i.meta + ')'; }),
      sales_at_risk_next_4_weeks_usd: d.kpi['atRisk$'], actions_taken_today: S.log.filter(function (l) { return l.kind === 'Decision'; }).slice(0, 10).map(function (l) { return l.text; })
    };
  }
  function nameIn(q, list) { var hit = null; list.forEach(function (n) { var w = n.name.toLowerCase().replace(/ hub| plant/, ''); if (q.indexOf(w) >= 0 && (!hit || w.length > hit.name.length)) hit = n; }); return hit; }
  // turns "what if Kingston closes for 2 weeks" into a scenario, and "add a chart of late deliveries" into a dashboard tile
  function command(q) {
    var s = q.toLowerCase(), m;
    if (/what if|simulate|scenario/.test(s)) {
      if (!CT.can('edit.scenarios')) return 'Your role cannot create scenarios.';
      var node = nameIn(s, HUBS.concat(MARKETS)), group = /mexic/.test(s) && !(node && node.type === 'market') ? 'MX' : (/colombia/.test(s) ? 'CO' : (/island/.test(s) ? 'ISL' : (/everywhere|all (locations|markets)/.test(s) ? 'ALL' : null))), n;
      var pc = function (re) { var x = s.match(re); return x ? (/(fall|drop|less|lower|down|cheaper|decrease)/.test(s) ? -1 : 1) * +x[1] : null; };
      // several changes can be asked for at once: "fuel up 10% and driver wages up 5%"
      var clauses = s.split(/,|;| and | plus | with /), v = {}, TR = [[/fuel mileage|mileage|km per lit|fuel economy/, 'mpg'], [/fuel|diesel/, 'fuel'], [/wage|driver/, 'wage'], [/maint|tyre|tire|repair/, 'maint'], [/toll/, 'toll'], [/insur/, 'ins'], [/lease/, 'lease'], [/carrier|freight rate/, 'rate']], down = function (c) { return /(fall|drop|less|lower|down|cheaper|decrease|worse)/.test(c) ? -1 : 1; };
      var fit = function (kind, k, x) { var p = CT.lab.par(kind, k); return Math.max(p.lo, Math.min(p.hi, x)); };
      clauses.forEach(function (c) {
        var m2 = c.match(/(\d+(?:\.\d+)?)/), t = TR.filter(function (x) { return x[0].test(c); })[0];
        if (/trucks? (are |is |go )?(short|missing)|short of trucks|missing trucks?/.test(c)) v[/colombia/.test(c) ? 'missCO' : 'missMX'] = fit('transport', 'missMX', m2 ? +m2[1] : 2); else if (t) v[t[1]] = fit('transport', t[1], down(c) * (m2 ? +m2[1] : 10));
        else if (/order/.test(c) && Object.keys(v).length) v.vol = fit('transport', 'vol', down(c) * (m2 ? +m2[1] : 10));
      });
      if (Object.keys(v).length) { var f = CT.lab.add('transport', v); openSim('transport'); return CT.lab.say(f) + '\nIt is in your scenarios in Simulation.'; }
      // the next weeks: demand, late deliveries and a closure, also several at once
      var dv = {}, days = function (c) { var a = c.match(/(\d+)\s*(week|day)/); return a ? +a[1] * (a[2] === 'week' ? 7 : 1) : null; }, long = s.match(/for (?:a |the next )?(\d+)?\s*(week|day)/), len0 = long ? (long[1] ? +long[1] : 1) * (long[2] === 'week' ? 7 : 1) : null;
      s.split(/,|;| and | plus | with /).forEach(function (c) {
        var at = nameIn(c, HUBS.concat(MARKETS)), q0 = c.match(/(\d+(?:\.\d+)?)\s*(%|percent)/), gr = /mexic/.test(c) && !(at && at.type === 'market') ? 'MX' : (/colombia/.test(c) ? 'CO' : (/island/.test(c) ? 'ISL' : 'ALL')), lateD = c.match(/(\d+)\s*days?\s*(late|delay)|(?:late|delay(?:ed)?) by (\d+)/);
        if (/clos|shut|strike|hurricane|storm/.test(c) && !(at && at.road)) { at = at || NODE['H-KIN']; dv['c:' + at.id] = fit('demand', 'c:' + at.id, days(c) || len0 || 14); }
        else if (/delay|late|slow/.test(c)) dv[/road|truck/.test(c) ? 'road' : 'sea'] = fit('demand', 'sea', lateD ? +(lateD[1] || lateD[3]) : 4);
        else if (/demand|spike|surge|jump|promo|sales/.test(c)) { var k0 = 'd:' + (at ? at.id : gr); dv[k0] = fit('demand', k0, down(c) * (q0 ? +q0[1] : 20)); }
      });
      if (!Object.keys(dv).length) return 'I can test fuel, mileage, driver wages, maintenance, tolls, insurance, carrier rates and missing trucks for tomorrow, and for the next weeks a change in demand, a hub or port closing, and vessels or trucks running late. For example: what if Kingston closes for 3 weeks and island demand rises 20%?';
      if (len0 && (dv.road || dv.sea || Object.keys(dv).some(function (k) { return k.slice(0, 2) === 'd:'; }))) dv.len = fit('demand', 'len', len0);
      if (/next week|in (a|1|one) week/.test(s)) dv.start = 7;
      var d0 = CT.lab.add('demand', dv), said = CT.lab.deSay(d0); openSim('demand'); return said + '\nIt is in your scenarios in Simulation.';
    }
    if (/\b(add|chart|tile|dashboard|plot|graph)\b/.test(s)) {
      if (!CT.can('edit.dashboards')) return 'Your role cannot change dashboards.';
      var got = CT.dash.ask(q); CT.setTab('analytics'); return got;
    }
    return null;
  }
  function engineAnswer(q) {
    var s = q.toLowerCase(), out = [], K = CT.live.kpi, to = CT.windowTotals(S.hist, 1, T), D = CT.live.decisions();
    var line = function (id) { var k = K(id); return k.lab + ': ' + k.val + ' ' + k.sub + (k.eod ? '. Expected by end of day: ' + k.eod : '') + ' (' + k.tgt.toLowerCase() + ').'; };
    var dec = function (it) { var o = CT.live.ranked(it)[0]; return '• ' + it.title + ': ' + o.label.toLowerCase() + ' ' + o.detail + ', adds ' + money(o.net) + ' of profit on average and pays back in ' + o.wins + ' of ' + o.n + ' futures (costs ' + money(o.cost) + ')'; };
    if (/decision|decide|act on|should i|recommend|priorit/.test(s)) {
      out.push(D.act.length ? D.act.length + ' decision' + (D.act.length > 1 ? 's are' : ' is') + ' worth taking now:' : 'No decision is worth taking right now.');
      D.act.slice(0, 4).forEach(function (it) { out.push(dec(it)); });
      if (D.watch.length) out.push('I am watching ' + D.watch.length + ' more where no action pays back often enough.');
    } else if (/trip|truck|exped|late|vessel|ship|deliver/.test(s)) {
      out.push(line('deliveries'));
      var tr = D.act.filter(function (it) { return it.kind === 'trip'; });
      out.push(tr.length ? 'Trips worth acting on:' : 'No late trip is worth expediting: none pays back in at least half of the futures.');
      tr.slice(0, 4).forEach(function (it) { out.push(dec(it)); });
    } else if (/stock|inventor|risk|cover|run out/.test(s)) {
      var si = CT.live.stockIssues();
      out.push(si.length ? money(S.hist.days[T - 1].kpi['atRisk$']) + ' of sales are at risk over the next four weeks:' : 'No location is projected to run out in the next four weeks.');
      si.slice(0, 5).forEach(function (i) { out.push('• ' + i.title + (i.value ? ' (' + money(i.value) + ' of sales)' : '')); });
    } else if (/cost|spend|expens/.test(s)) {
      out.push(line('cost')); out.push('To date, cost to serve is ' + to.costToServePct.toFixed(1) + '% of sales.');
    } else {
      out.push(line('fill')); out.push('To date the fill rate is ' + to.fillPct.toFixed(1) + '%, with ' + money(to['lostSales$']) + ' of sales lost.');
      var first = CT.live.stockIssues()[0]; if (first) out.push('Largest exposure now: ' + first.title + '.');
    }
    return out.join('\n');
  }
  function addMsg(cls, text, src) {
    var el = document.createElement('div'); el.className = 'msg ' + cls;
    el.innerHTML = (src ? '<span class="src">' + esc(src) + '</span>' : '') + esc(text);
    $('#msgs').appendChild(el); $('#msgs').scrollTop = 1e6; return el;
  }
  // what went wrong, in words a planner can act on
  function apiProblem(status, detail) {
    if (/credit|billing/i.test(detail)) return 'the account has no credit left';
    return { 401: 'the API key was not accepted', 403: 'this key is not allowed to do that', 404: 'this key cannot use the model ' + MODEL, 429: 'the rate or spending limit was reached', 529: 'the service is busy, try again in a minute' }[status] || 'the API returned status ' + status + (detail ? ' (' + detail.slice(0, 140) + ')' : '');
  }
  var MODEL = 'claude-opus-5-6', keyState = null;      // keyState: the last connection test, { ok, text }
  // spaces, quotes and invisible characters often come along when a key is copied
  function cleanKey(v) { return v.replace(/[^\x21-\x7e]/g, '').replace(/^["'`]+|["'`,;]+$/g, '').replace(/^(ANTHROPIC_API_KEY=|Bearer)["']?/i, ''); }
  // what can be seen from the key's shape alone; the key itself is never shown
  function keyShape(k) {
    if (/^sk-ant-admin/.test(k)) return 'This is an admin key. The copilot needs a normal API key.';
    if (/^sk-ant-/.test(k)) return k.length < 80 ? 'The key looks cut off. Copy all of it again.' : '';
    if (/^sk-/.test(k)) return 'This looks like a key from another provider. It has to be an Anthropic key, which starts with sk-ant-.';
    if (/^AIza/.test(k)) return 'This looks like a Google key. It has to be an Anthropic key, which starts with sk-ant-.';
    return 'This does not look like an Anthropic key, which starts with sk-ant-.';
  }
  // sends one very short question the same way the copilot does, so a pass means the copilot will work
  function testKey() {
    var key = S.apiKey, t0 = Date.now(), late = new Promise(function (_, no) { setTimeout(function () { no(new Error('no answer after 30 seconds')); }, 30000); });
    keyState = { busy: true, text: 'Testing…' }; showKey();
    Promise.race([callModel('Reply with the single word ready.', true, { test: true }), late]).then(function () { return { ok: true, text: 'Connected. ' + MODEL + ' answered in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' seconds.' }; }, function (e) {
      return { ok: false, text: 'Not connected: ' + (e instanceof TypeError ? 'the browser could not reach the service. Check the internet connection, or a company firewall' : e.message) + '. ' + (/not accepted/.test(e.message) ? (keyShape(key) || 'The format is right, so the key may be deleted, disabled or mistyped. Create a new one and copy it again.') + ' ' : '') + 'The built-in answers still work.' };
    }).then(function (x) { if (S.apiKey !== key) return; keyState = x; CT.log('Tested the copilot\'s connection: ' + (x.ok ? 'it works' : x.text.replace(/^Not connected: /, '').replace(/\. .*$/, '')), null, { quiet: true, kind: 'Access', place: 'Whole network' }); showKey(); });
  }
  function showKey() {
    var e = $('#keymsg'), b = $('#keytest'); if (!e || !b) return; var k = keyState;
    e.textContent = k ? k.text : (S.apiKey ? 'Not tested yet.' : 'No key set. The built-in answers are used.'); e.className = k && !k.busy ? (k.ok ? 'pos' : 'neg') : 'mut'; b.disabled = !S.apiKey || !!(k && k.busy);
  }
  function callModel(q, withFallbacks, data) {
    var headers = { 'content-type': 'application/json', 'x-api-key': S.apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' };
    var body = {
      model: MODEL, max_tokens: 4000, output_config: { effort: 'medium' },
      system: 'You are the copilot of Foresight, a supply chain control tower prototype. Answer the planner\'s question in at most six short lines of plain text, using only the numbers in the JSON provided. Never invent or estimate a number that is not there; if the data does not answer the question, say so. End with one suggested action. Do not use markdown.',
      messages: [{ role: 'user', content: 'Control tower data:\n' + JSON.stringify(data || summary()) + '\n\nQuestion: ' + q }]
    };
    if (withFallbacks) { headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; body.fallbacks = 'default'; }
    return fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: headers, body: JSON.stringify(body) }).then(function (res) {
      if (res.status === 400 && withFallbacks) return callModel(q, false, data);
      if (!res.ok) return res.json().catch(function () { return {}; }).then(function (b) { throw new Error(apiProblem(res.status, String((b.error && b.error.message) || ''))); });
      return res.json().then(function (m) {
        if (m.stop_reason === 'refusal') throw new Error('the model declined to answer');
        var text = (m.content || []).filter(function (b) { return b.type === 'text'; }).map(function (b) { return b.text; }).join('\n').trim();
        if (!text) throw new Error('the model returned no text');
        return text;
      });
    });
  }
  var asking = false;
  function ask(q) {
    q = q.trim(); if (!q || asking) return;
    addMsg('q', q); CT.log('Asked the copilot: "' + q + '"', null, { quiet: true, kind: 'Copilot' });
    var note = function (t) { t = t.replace(/\s*\n+\s*/g, ' '); CT.log('Answered: ' + (t.length > 160 ? t.slice(0, 157) + '...' : t), 'AI copilot', { quiet: true, kind: 'Copilot' }); };
    // a short pause, so it is clear that the copilot is working on it
    var hold = addMsg('a', 'Thinking…'); hold.classList.add('dots'); asking = true;
    setTimeout(function () { asking = false; hold.remove(); answer(q, note); }, 1900);
  }
  function answer(q, note) {
    var sys = fromSystem(q); if (sys) { note(sys.t); addMsg('a', sys.t, 'From: ' + sys.src); return; }
    var done = command(q);
    if (done) { note(done); addMsg('a', done, 'AI action · run in the digital twin'); return; }
    if (!S.apiKey) { note(engineAnswer(q)); addMsg('a', engineAnswer(q), 'AI answer · from the digital twin\'s numbers'); return; }
    var wait = addMsg('a', 'Thinking…', 'AI answer · written by the language model');
    callModel(q, true).then(function (text) { note(text); wait.innerHTML = '<span class="src">AI answer · written by the language model</span>' + esc(text); })
      .catch(function (err) { wait.innerHTML = '<span class="src">AI answer · from the digital twin\'s numbers · language model unavailable: ' + esc(err.message || 'network error') + '</span>' + esc(engineAnswer(q)); })
      .then(function () { $('#msgs').scrollTop = 1e6; });
  }
  function initCopilot() {
    var qs = ['What should I decide first?', 'How will today end on fill rate?', 'What if Kingston closes for 3 weeks and island demand rises 20%?', 'Add a chart of late deliveries'];
    $('#suggest').innerHTML = qs.map(function (x) { return '<button class="ghost small">' + x + '</button>'; }).join('');
    $('#suggest').onclick = function (e) { if (e.target.tagName === 'BUTTON') ask(e.target.textContent); };
    $('#askForm').onsubmit = function (e) { e.preventDefault(); if (asking) return; ask($('#q').value); $('#q').value = ''; };
    $('#askBtn').onclick = function () { CT.closeTrip(); $('#alerts').classList.remove('open'); $('#activity').classList.remove('open'); $('#drawer').classList.add('open'); $('#drawer').setAttribute('aria-hidden', 'false'); };
    $('#closeDrawer').onclick = function () { $('#drawer').classList.remove('open'); $('#drawer').setAttribute('aria-hidden', 'true'); };
    addMsg('a', 'Ask about today, ask "what if" to run a scenario in the digital twin, or ask me to add a chart to your dashboard.', 'AI copilot');
  }

  // ================================================================ shell
  var TABS = [['tower', 'Control tower', 'view.tower'], ['trips', 'Trips', 'view.trips'], ['inventory', 'Inventory (S&OE)', 'view.inventory'], ['simulation', 'Simulation', 'view.simulation'], ['analytics', 'Analytics', 'view.analytics'], ['data', 'Master data', 'view.data'], ['settings', 'Settings', null]];
  function allowed(tab) { for (var i = 0; i < TABS.length; i++) if (TABS[i][0] === tab) return !TABS[i][2] || CT.can(TABS[i][2]); return false; }
  function renderShell() {
    $('#tabs').innerHTML = TABS.filter(function (t) { return allowed(t[0]); }).map(function (t) { return '<button data-tab="' + t[0] + '"' + (t[0] === S.tab ? ' class="on"' : '') + '>' + t[1] + '</button>'; }).join('');
    $('#role').innerHTML = CT.ROLES.map(function (r) { return '<option value="' + r.id + '"' + (r.id === S.role ? ' selected' : '') + '>' + esc(r.name) + '</option>'; }).join('');
    $('#askBtn').style.display = CT.can('use.copilot') ? '' : 'none';
    $('#now').textContent = CT.nowText();
  }
  function setTab(tab) {
    if (!allowed(tab)) tab = TABS.filter(function (t) { return allowed(t[0]); })[0][0];
    S.tab = tab;
    CT.maps.forEach(function (m) { m.destroy(); }); CT.maps = [];
    var main = $('#main'); main.onclick = null; main.onchange = null; main.oninput = null;
    renderShell();
    ({ tower: CT.views.tower, trips: CT.views.trips, inventory: CT.views.inventory, simulation: renderSim, analytics: CT.dash.render, data: CT.views.data, settings: renderSettings })[tab](main);
    CT.flow.refresh();
  }
  function init() {
    $('#main').innerHTML = '<p class="mut">Testing every option across ' + CT.FUTURES + ' possible futures…</p>';
    setTimeout(start, 30);   // let the line above show before the work starts
  }
  function start() {
    CT.rerun();
    $('#tabs').onclick = function (e) { var t = e.target.getAttribute('data-tab'); if (t) { setTab(t); CT.log('Opened ' + e.target.textContent, null, { quiet: true, kind: 'Viewing', place: 'Whole network' }); } };
    $('#role').onchange = function (e) { signIn(e.target.value); };
    initCopilot(); CT.flow.initPanel(); CT.flow.seedLog(); CT.log('Signed in as ' + CT.roleName(S.role), null, { quiet: true, kind: 'Access', place: CT.roleOf(S.role).site });
    setTab('tower');
    setTimeout(function () { CT.stock.testLevels(function () { if (S.tab === 'inventory') setTab('inventory'); }); }, 400);   // in the background, one test at a time
    setInterval(function () { $('#now').textContent = CT.nowText(); }, 20000);
  }
  CT.setTab = setTab; CT.engineAnswer = engineAnswer; CT.sim = sim; CT.ask = ask;
  CT.askModel = function (q, data) { return callModel(q, true, data); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
