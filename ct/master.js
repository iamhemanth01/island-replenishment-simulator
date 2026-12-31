/* Master data: the facts behind every decision, in ten tables. Network figures (places, costs, stock rules, targets) are read
   from the same source as the rest of the page, so a table never disagrees with a screen. Names, contacts, brokers and terms are
   made up, but each place and carrier always gets the same ones. Uploading only checks a file; it does not change the page. */
(function () {
  'use strict';
  var CT = window.CT, S = CT.state, NET = CT.NET, NODE = CT.NODE, E = NET.econ, P = NET.products, T = CT.TODAY, A = window.CTDay.A, $ = CT.$, esc = CT.esc, num = CT.num, h01 = CT.hash01;
  var MARKETS = NET.nodes.filter(function (n) { return n.type === 'market'; }), AREAS = ['Mexico', 'Colombia', 'Islands'], MODES = ['Truck', 'Vessel', 'Feeder', 'Air'];
  function usd(v) { return '$' + num(v); } function usd2(v) { return '$' + v.toFixed(2); } function one(v) { return v.toFixed(1); }
  function pick(list, key) { return list[Math.floor(h01(key) * list.length) % list.length]; }

  // ---------------------------------------------------------------- places
  var MX = NODE['R-01'].source;
  function area(n) { return n.type === 'market' && !n.road ? 'Islands' : n.type === 'hub' ? 'Islands' : (n.road ? n.source : n.id) === MX ? 'Mexico' : 'Colombia'; }
  var UTC = { 'Mexico': '−6', 'Colombia': '−5' }, WEST = { 'M-03': 1, 'M-05': 1, 'M-06': 1, 'M-12': 1, 'M-19': 1, 'H-KIN': 1 };
  function zone(n) { return 'GMT' + (UTC[area(n)] || (WEST[n.id] ? '−5' : '−4')); }
  var LANG = { 'M-01': 'Spanish', 'M-02': 'Spanish, English', 'M-05': 'French', 'M-08': 'French', 'M-09': 'French', 'M-10': 'Dutch, English', 'M-11': 'Dutch, English', 'M-17': 'Dutch, English', 'M-22': 'Dutch, English' };
  function language(n) { return area(n) !== 'Islands' ? 'Spanish' : (LANG[n.id] || 'English'); }
  function kind(n) { return n.type === 'factory' ? 'Plant' : n.type === 'hub' ? 'Hub' : n.road ? 'City' : 'Island'; }
  function hours(n) { return n.type === 'market' ? pick(['06:00 to 14:00', '07:00 to 15:00', '08:00 to 16:00'], 'hrs' + n.id) : n.type === 'hub' ? '06:00 to 22:00' : 'All day'; }
  function totalSales() { return MARKETS.reduce(function (a, n) { return a + n.salesM; }, 0); }

  // ---------------------------------------------------------------- people: one name for each job, never the same name twice
  var FIRST = ['Carlos', 'Maria', 'Andre', 'Sofia', 'Marcus', 'Lucia', 'Denise', 'Rafael', 'Natalie', 'Hector', 'Simone', 'Oscar'], LAST = ['Reyes', 'Campbell', 'Laurent', 'Mendez', 'Grant', 'Salazar', 'Joseph', 'Torres', 'Baptiste', 'Romero', 'Clarke'];
  function person(i) { return FIRST[i % FIRST.length] + ' ' + LAST[(i * 7 + Math.floor(i / FIRST.length)) % LAST.length]; }
  var DESK = [['Control tower lead', 'Any decision on the page', 'Mexico City'], ['Transport planner', 'Trips, trucks and carriers', 'Veracruz plant'], ['Inventory planner', 'Orders and stock', 'Kingston hub']];
  function owner(role) { for (var i = 0; i < DESK.length; i++) if (DESK[i][0] === role) return person(i); }
  function chief(n) { return person(DESK.length + NET.nodes.indexOf(n)); }
  function mail(name, org) { return name.toLowerCase().replace(/[^a-z]+/g, '.') + '@' + org + '.example'; }
  function phone(key) { return '+1 ' + pick([242, 246, 264, 268, 284, 345, 473, 649, 721, 758, 767, 784, 787, 809, 868, 869, 876], 'ac' + key) + ' 555 01' + String(10 + Math.floor(h01(key) * 89)); }

  // ---------------------------------------------------------------- routes and carriers
  function carrier(l) { return CT.carrierOf({ laneId: l.id, from: l.from, to: l.to, mode: l.mode, kind: l.kind }); }
  function laneTo(id) { return NET.lanes.filter(function (l) { return l.to === id; })[0]; }
  // carriers that move goods today come first; the others are approved and can step in. All names are made up
  var SPARE = {
    Truck: [['Mexico', ['Rutas del Altiplano', 'Fletes Tres Volcanes', 'Lince Carga Terrestre', 'Camino Jaguar', 'Trailers Maguey', 'Nopal Express', 'Cordillera Azul Fletes', 'Quetzal Road Lines', 'Transportes Agave Real', 'Tierra Caliente Cargo', 'Baja Mar Trucking', 'Obsidiana Freight', 'Pico Alto Carga']], ['Colombia', ['Condor Andino Carga', 'Cafetal Road Freight', 'Magdalena Fletes', 'Paramo Transportes', 'Orquidea Trucking', 'Llano Verde Carga', 'Tayrona Road Lines']]],
    Feeder: [['Islands', ['Coral Tide Feeders', 'Pelican Bay Shipping', 'Trade Isle Feeders', 'Conch Harbour Lines', 'Windrose Feeders', 'Spice Channel Shipping', 'Turtle Reef Feeders', 'Lagoon Star Lines', 'Mango Cay Shipping', 'Little Antilles Feeders']]],
    Vessel: [['Islands', ['Southern Current Lines', 'Grand Mariposa Ocean', 'Tidewater Crown Lines', 'Silver Frigate Shipping', 'Golden Isthmus Ocean', 'Deep Cobalt Lines', 'Three Capes Ocean', 'North Lagoon Lines', 'Amber Coast Ocean']]],
    Air: [['Islands', ['Hummingbird Air Cargo', 'Skyreef Freight', 'Trade Breeze Air', 'Heliconia Air Cargo', 'Blue Heron Airfreight', 'Sunbird Express Air']]]
  }, book = null;
  function carriers() {
    if (book) return book;
    var o = {}, list = [], no = DESK.length + NET.nodes.length;
    NET.lanes.forEach(function (l) { var c = carrier(l); if (!o[c]) { o[c] = { n: c, mode: CT.modeName(l), lanes: [], areas: {}, st: 'Active' }; list.push(o[c]); } o[c].lanes.push(l); o[c].areas[area(NODE[l.to])] = 1; });
    list.push({ n: CT.carrierOf({ mode: 'air' }), mode: 'Air', lanes: [], areas: { 'Islands': 1 }, st: 'Active' });
    list.forEach(function (c) { var w = CT.trip.contact(c.n); c.who = w.name; c.phone = w.phone; });
    Object.keys(SPARE).forEach(function (m) { SPARE[m].forEach(function (g) { g[1].forEach(function (n, i) { var a = {}; a[g[0]] = 1; list.push({ n: n, mode: m, lanes: [], areas: a, st: i % 6 === 5 ? 'On trial' : 'Backup', who: person(no++), phone: phone('cr' + n) }); }); }); });
    list.forEach(function (c) { c.sea = c.mode === 'Vessel' || c.mode === 'Feeder'; c.from = T - 30 - Math.floor(h01('beg' + c.n) * 600); c.end = T + (c.st === 'On trial' ? 30 : 60) + Math.floor(h01('end' + c.n) * (c.st === 'On trial' ? 120 : 640)); });
    return (book = list);
  }
  function longDate(day) { return CT.dateOf(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); }
  function yearly(l) { var n = NODE[l.to], list = n.type === 'hub' ? MARKETS.filter(function (m) { return m.source === n.id; }) : [n]; return list.reduce(function (a, m) { return a + m.salesM * 1e6 / E.price; }, 0); }
  var BROKERS = ['Antilles Clearing', 'Harbour Gate Brokers', 'Blue Anchor Customs', 'Island Trade Services'];

  // ---------------------------------------------------------------- products: 100, in the three groups that the rest of the page uses.
  // Sales add up to each group's share; prices, weights and volumes average to the figures used in every calculation
  var RANGE = [
    ['Beverages', 1.0, 9.5, .016, 24, ['Cola 2 L', 'Orange Juice 1 L', 'Mango Nectar 1 L', 'Still Water 1.5 L', 'Sparkling Water 500 ml', 'Iced Tea Lemon 500 ml', 'Ginger Drink 330 ml', 'Coconut Water 500 ml', 'Energy Drink 250 ml', 'Malt Drink 330 ml']],
    ['Snacks', 1.1, 3.2, .034, 30, ['Potato Chips 150 g', 'Corn Chips 200 g', 'Plantain Chips 120 g', 'Salted Peanuts 200 g', 'Popcorn 100 g', 'Cheese Puffs 90 g', 'Mixed Nuts 180 g', 'Cassava Chips 120 g', 'Pretzels 175 g', 'Trail Mix 250 g']],
    ['Biscuits', 1.0, 5.4, .026, 24, ['Butter Cookies 300 g', 'Cream Crackers 250 g', 'Chocolate Sandwich 200 g', 'Oat Biscuits 220 g', 'Vanilla Wafers 180 g', 'Ginger Snaps 200 g', 'Salted Crackers 300 g', 'Coconut Cookies 200 g', 'Digestives 400 g', 'Lemon Wafers 180 g']],
    ['Breakfast', 1.4, 4.8, .036, 12, ['Corn Flakes 500 g', 'Rolled Oats 1 kg', 'Granola Honey 400 g', 'Chocolate Cereal 375 g', 'Muesli Fruit 500 g', 'Pancake Mix 1 kg', 'Rice Cereal 400 g', 'Bran Flakes 500 g', 'Maple Syrup 350 ml', 'Strawberry Jam 340 g']],
    ['Dairy drinks', 1.2, 10.2, .017, 12, ['Whole Milk UHT 1 L', 'Skimmed Milk UHT 1 L', 'Chocolate Milk 200 ml', 'Vanilla Shake 330 ml', 'Almond Drink 1 L', 'Soy Drink 1 L', 'Milk Powder 900 g', 'Condensed Milk 397 g', 'Evaporated Milk 410 g', 'Coffee Creamer 400 g']],
    ['Sauces', 1.0, 7.6, .015, 12, ['Tomato Ketchup 570 g', 'Hot Pepper Sauce 150 ml', 'Mayonnaise 400 g', 'Mustard 250 g', 'Soy Sauce 500 ml', 'Barbecue Sauce 510 g', 'Pasta Sauce 680 g', 'Jerk Marinade 300 g', 'Vinegar 500 ml', 'Garlic Sauce 250 ml']],
    ['Canned food', .9, 11.0, .014, 24, ['Tuna in Oil 160 g', 'Red Beans 400 g', 'Black Beans 400 g', 'Sweetcorn 340 g', 'Peeled Tomatoes 400 g', 'Sardines 125 g', 'Chickpeas 400 g', 'Pineapple Slices 565 g', 'Green Peas 400 g', 'Mixed Vegetables 400 g']],
    ['Rice and pasta', .8, 10.8, .017, 12, ['White Rice 1 kg', 'Parboiled Rice 2 kg', 'Spaghetti 500 g', 'Penne 500 g', 'Macaroni 500 g', 'Instant Noodles 85 g', 'Brown Rice 1 kg', 'Couscous 500 g', 'Lasagne Sheets 500 g', 'Lentils 1 kg']],
    ['Home care', 1.3, 8.4, .021, 12, ['Laundry Powder 2 kg', 'Dish Liquid 750 ml', 'Bleach 1 L', 'Fabric Softener 1 L', 'Floor Cleaner 1 L', 'Paper Towels 2 rolls', 'Toilet Paper 4 rolls', 'Glass Cleaner 500 ml', 'Bin Bags 30 pack', 'Sponges 5 pack']],
    ['Personal care', 1.8, 4.6, .018, 24, ['Bar Soap 3 pack', 'Shampoo 400 ml', 'Toothpaste 100 ml', 'Body Lotion 400 ml', 'Deodorant 150 ml', 'Conditioner 400 ml', 'Hand Soap 250 ml', 'Sunscreen 200 ml', 'Mouthwash 500 ml', 'Shaving Foam 200 ml']]
  ], COUNT = { fast: 20, medium: 30, slow: 50 }, goods = null;
  // what one unit weighs, read from its size; the few sold by the piece are listed
  var PIECE = { 'Paper Towels 2 rolls': .42, 'Toilet Paper 4 rolls': .4, 'Bin Bags 30 pack': .35, 'Sponges 5 pack': .06, 'Bar Soap 3 pack': .3 }, PACKS = [2, 3, 4, 5, 6, 8, 10, 12, 15, 16, 18, 20, 24, 30, 36, 40, 48];
  function unitKg(n) { var m = n.match(/([\d.]+) (kg|g|L|ml)$/); return PIECE[n] || (m[2] === 'g' || m[2] === 'ml' ? m[1] / 1000 : +m[1]); }
  function pack(x, k) { var u = unitKg(x.n) * 1.06, want = x.kg * k, best = PACKS[0]; PACKS.forEach(function (n) { if (Math.abs(n * u - want) < Math.abs(best * u - want)) best = n; }); return best; }
  function products() {
    if (goods) return goods;
    var list = [], at = { fast: 0, medium: 0, slow: 0 }, tot = { fast: 0, medium: 0, slow: 0 }, all = totalSales();
    // the first two of each range are fast sellers, the next three medium, the rest slow
    RANGE.forEach(function (g, gi) { g[5].forEach(function (n, i) {
      var k = i < 2 ? 'fast' : i < 5 ? 'medium' : 'slow', h = h01('sku' + n), w = 1 + 1.6 * h; tot[k] += w; at[k]++;
      list.push({ code: g[0].replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() + '-' + (101 + gi * 10 + i), n: n, cat: g[0], k: k, w: w, price: g[1] * (.85 + .3 * h01('pr' + n)), kg: g[2] * (.88 + .24 * h01('kg' + n)), m3: g[3] * (.9 + .2 * h01('m3' + n)), units: g[4], life: pick([300, 365, 365, 450, 540], 'lf' + n) });
    }); });
    P.forEach(function (p) { list.forEach(function (x) { if (x.k === p.id) { x.share = p.share * x.w / tot[p.id]; x.group = p.name; } }); });
    var cases = list.reduce(function (a, x) { return a + x.share / x.price; }, 0), kg = 0, m3 = 0, fit = null;
    // choose whole pack sizes so that the average case weighs what the calculations use
    for (var k = .6; k <= 1.6; k += .02) { var avg = list.reduce(function (a, x) { return a + x.share / x.price / cases * pack(x, k) * unitKg(x.n) * 1.06; }, 0), off = Math.abs(avg - E.kgPerCase); if (!fit || off < fit[0]) fit = [off, k]; }
    list.forEach(function (x) { x.units = pack(x, fit[1]); x.kg = x.units * unitKg(x.n) * 1.06; });
    list.forEach(function (x) { var c = x.share / x.price / cases; kg += c * x.kg; m3 += c * x.m3; });
    list.forEach(function (x) { x.price *= E.price * cases; x.kg *= E.kgPerCase / kg; x.m3 *= E.m3PerCase / m3; x.sales = x.share * all; x.pallet = Math.max(40, Math.round(E.palletCases * E.m3PerCase / x.m3 / 5) * 5); });
    list.sort(function (a, b) { return b.share - a.share; }); list.sort(function (a, b) { return P.map(function (p) { return p.id; }).indexOf(a.k) - P.map(function (p) { return p.id; }).indexOf(b.k); });
    return (goods = list);
  }

  // ---------------------------------------------------------------- the tables
  // a column is a name; '>' in front means a number, shown on the right. A row is { c: cells, a: areas it belongs to (none means every area) }
  // by: a column with its own filter, { i: column, all: text for no filter, list: values }
  var LIST = [];
  function table(id, n, about, cols, rows, by) { LIST.push({ id: id, n: n, about: about, cols: cols, rows: rows, by: by }); }

  table('locations', 'Locations', 'Every plant, hub, city and island in the network',
    ['Code', 'Location', 'Type', 'Area', 'Port or city', 'Supplied from', 'Supplied by', '>Sales a year', '>Share of sales', '>Latitude', '>Longitude', 'Receiving hours', 'Time zone', 'Status'], function () {
      var all = totalSales();
      return NET.nodes.map(function (n) {
        var l = laneTo(n.id), sells = n.type === 'market';
        return { a: [area(n)], c: [n.id, n.name, kind(n), area(n), n.port || n.name.replace(/ (plant|hub)$/, ''), n.source ? NODE[n.source].name : 'Makes the goods', l ? CT.modeName(l) : '–', sells ? '$' + n.salesM + 'M' : '–', sells ? one(100 * n.salesM / all) + '%' : '–', n.lat.toFixed(2), n.lon.toFixed(2), hours(n), zone(n), 'Active'] };
      });
    });

  table('customers', 'Customers', 'Who receives the goods at each location, and what they expect',
    ['Code', 'Customer', 'Location', 'Area', 'Type', '>Share of location', '>Sales a year', '>On time target', 'Delivery window', '>Booking notice, hours', 'Proof needed', '>Payment, days', 'Contact', 'Status'], function () {
      var out = [];
      MARKETS.forEach(function (n) { CT.trip.customers(n.id).forEach(function (c, i) {
        var k = 'cu' + n.id + i; out.push({ a: [area(n)], c: ['C-' + n.id.replace('-', '') + '-' + (i + 1), c.name, n.name, area(n), c.key ? 'Key account' : 'Standard', Math.round(c.share * 100) + '%', '$' + one(n.salesM * c.share) + 'M', c.key ? '95%' : '90%', pick(['06:00 to 10:00', '08:00 to 12:00', '10:00 to 14:00', '12:00 to 16:00'], 'w' + k), c.key ? 48 : 24, c.key ? 'Signature and photo' : 'Signature', c.key ? 45 : 30, pick(FIRST, 'f' + k) + ' ' + pick(LAST, 'l' + k), 'Active'] });
      }); });
      return out;
    });

  table('products', 'Products', 'What moves through the network, and how fast it sells',
    ['Code', 'Product', 'Category', 'Class', '>Share of sales', '>Sales a year', '>Price a case', '>Profit a case', '>Units a case', '>Cases a pallet', '>Weight a case, kg', '>Volume a case, m³', '>Shelf life, days', 'Status'], function () {
      return products().map(function (x) { return { c: [x.code, x.n, x.cat, x.group, (100 * x.share).toFixed(2) + '%', '$' + x.sales.toFixed(1) + 'M', usd2(x.price), usd2(x.price * E.margin), x.units, x.pallet, one(x.kg), x.m3.toFixed(3), x.life, 'Active'] }; });
    }, { i: 3, all: 'All classes', list: P.map(function (p) { return p.name; }) });

  table('carriers', 'Carriers', 'Who moves the goods today, and who can step in',
    ['Carrier', 'Transport', 'Areas', '>Places served', 'Contact', 'Phone', 'Desk hours', 'Location updates', '>On time target', '>Claim within, days', '>Free days at port', '>Payment, days', 'Contract ends', 'Status'], function () {
      return carriers().map(function (c) { return { a: Object.keys(c.areas), c: [c.n, c.mode, AREAS.filter(function (a) { return c.areas[a]; }).join(', '), c.lanes.length || '–', c.who, c.phone, '08:00 to 18:00', c.mode === 'Truck' ? 'Vehicle GPS' : c.mode === 'Air' ? 'Airline tracking' : 'Carrier message', '90%', c.sea ? 7 : 3, c.sea ? 5 : '–', c.sea ? 45 : 30, longDate(c.end), c.st] }; });
    }, { i: 1, all: 'All transport', list: MODES });

  table('contracts', 'Contracts', 'What was agreed with each carrier and customs broker',
    ['Contract', 'Partner', 'Type', 'Service', 'Starts', 'Ends', '>Notice, days', '>Agreed cases a year', '>Average rate a case', '>On time promised', '>Late penalty a day', 'Fuel clause', 'Owner', 'Status'], function () {
      var R = owner('Transport planner'), out = [], year = new Date().getFullYear(), state = function (end, st) { return end - T <= 90 ? 'Ends soon' : st === 'Active' ? 'Active' : 'On standby'; };
      carriers().forEach(function (c, i) {
        var v = c.lanes.reduce(function (a, l) { return a + yearly(l); }, 0), cost = c.lanes.reduce(function (a, l) { return a + yearly(l) * l.costPerCase; }, 0), use = c.st === 'Active';
        out.push({ a: Object.keys(c.areas), c: ['CT-' + (1001 + i), c.n, use ? (c.lanes.length ? 'Yearly volume' : 'Per booking') : c.st === 'On trial' ? 'Trial' : 'Framework', c.mode, longDate(c.from), longDate(c.end), use ? 60 : 30, v ? num(Math.round(v * .8 / 1000) * 1000) : 'None', v ? usd2(cost / v) : c.mode === 'Air' ? usd2(E.airPerCase) : 'At booking', '90%', c.mode === 'Truck' ? '2%' : c.mode === 'Air' ? '5%' : '1%', c.mode === 'Truck' ? 'Monthly' : c.mode === 'Air' ? 'Weekly' : 'Quarterly', R, state(c.end, c.st)] });
      });
      BROKERS.forEach(function (b, i) { var end = T + 200 + i * 65; out.push({ a: ['Islands'], c: ['CT-' + (2001 + i), b, 'Service', 'Customs', longDate(T - 165 - i * 30), longDate(end), 60, 'None', 'Per clearance', '85%', '–', 'None', R, state(end, 'Active')] }); });
      return out;
    }, { i: 3, all: 'All services', list: MODES.concat(['Customs']) });

  table('equipment', 'Vehicles and equipment', 'What each truck, container and pallet can carry',
    ['Code', 'Equipment', 'Transport', 'Used for', '>Cases', '>Pallets', '>Weight when full, t', '>Volume when full, m³', '>Fill target', '>CO₂, g a tonne-km', 'Priced by', 'Temperature', 'Status'], function () {
      var CO = { Truck: 'road', Feeder: 'feeder', Vessel: 'ocean', Air: 'air' }, L = E.palletCases;
      // space in m³ and the weight limit in tonnes decide how many full pallets fit
      var fit = function (m3, t) { return Math.floor(Math.min(m3 / E.m3PerCase, t * 1000 / E.kgPerCase) / L + 1e-6) * L; };
      return [
        ['TRK-53', '53 ft truck', 'Truck', 'Plant to city', A.truck, 'Truck', 0, 1], ['TRK-XL', 'Bigger truck', 'Truck', 'Shared runs and busy days', A.big, 'Truck, +' + Math.round(100 * (A.bigCost - 1)) + '%', 0, 2],
        ['TRK-48', '48 ft truck', 'Truck', 'Older plant docks', fit(63, 20), 'Truck'], ['TRK-DBL', 'Double trailer', 'Truck', 'Motorway runs to large cities', fit(120, 36), 'Truck'], ['TRK-26', '26 ft box truck', 'Truck', 'Small cities', fit(36, 9), 'Truck'], ['TRK-REF', '53 ft refrigerated truck', 'Truck', 'Hot months and dairy', fit(65, 20), 'Truck', 1], ['TRK-CHS', 'Container truck', 'Truck', 'Plant to port', E.containerCases, 'Container', 0, 1], ['VAN-CTY', 'City van', 'Truck', 'Last deliveries in a city', fit(10, 1.4), 'Trip'],
        ['CON-40', '40 ft container', 'Vessel', 'Plant to hub or large island', E.containerCases, 'Container', 0, 1], ['CON-40H', '40 ft high container', 'Vessel', 'Light, bulky goods', fit(66, 20), 'Container'], ['CON-45H', '45 ft high container', 'Vessel', 'Light, bulky goods', fit(74, 22), 'Container'], ['CON-20', '20 ft container', 'Vessel', 'Small islands with direct calls', fit(28, 17), 'Container'], ['CON-40R', '40 ft refrigerated container', 'Vessel', 'Dairy and chocolate', fit(54, 18), 'Container', 1],
        ['PAL-SEA', 'Pallet on a feeder', 'Feeder', 'Hub to island', L, 'Case', 0, 1], ['PAL-HLF', 'Half pallet on a feeder', 'Feeder', 'Very small orders', L / 2, 'Case'], ['CON-20F', '20 ft container on a feeder', 'Feeder', 'Larger island orders', fit(28, 17), 'Container'], ['TRL-ROL', 'Roll-on trailer', 'Feeder', 'Islands with a ramp', fit(60, 19), 'Trailer'],
        ['PAL-AIR', 'Air pallet', 'Air', 'Urgent shortages', L, 'Case', 0, 2], ['ULD-LD3', 'Small air container', 'Air', 'Passenger flights', fit(4.3, 1.5), 'Kilogram'], ['ULD-PMC', 'Large air pallet', 'Air', 'Cargo flights', fit(15, 4.6), 'Kilogram']
      ].map(function (q) { return { c: [q[0], q[1], q[2], q[3], num(q[4]), q[4] % L ? one(q[4] / L) : num(q[4] / L), one(q[4] * E.kgPerCase / 1000), one(q[4] * E.m3PerCase), '85%', Math.round(E.co2[CO[q[2]]] * 1000), q[5], q[6] ? 'Chilled' : 'Not controlled', q[7] === 1 ? 'In use' : q[7] === 2 ? 'When needed' : 'Available'] }; });
    }, { i: 2, all: 'All transport', list: MODES });

  table('stock', 'Stock rules', 'How much each location should hold, and when it orders again',
    ['Location', 'Area', 'Product group', '>Planned demand a day', '>Orders every, days', '>Lead time, days', '>Safety stock, days', '>Highest stock, days', '>Safety stock, cases', '>Highest stock, cases', '>Stock now, days', 'Next order', 'Owner', 'Status'], function () {
      var d = S.hist.days[T - 1].stock, out = [], who = owner('Inventory planner');
      MARKETS.forEach(function (n) { P.forEach(function (p) {
        var q = CT.planFor(n.id, p.id), s = d[n.id][p.id], st = { below: 'Below plan', on: 'On plan', above: 'Above plan' }[CT.stock.level(q, s.daysCover)];
        out.push({ a: [area(n)], c: [n.name, area(n), p.name, num(q.mu), q.every, q.lead, one(q.safety), one(q.high), num(q.safety * q.mu), num(q.high * q.mu), one(s.daysCover), CT.fmtDay(T + q.nextOrder), who, st] });
      }); });
      return out;
    });

  table('ports', 'Ports and customs', 'What it takes to clear goods at each hub and island',
    ['Port', 'Location', 'Used by', 'Customs broker', 'Broker phone', '>Usual clearance, days', '>Cleared in a day', '>Longest, days', '>Documents needed', 'Import permit', '>Send papers before, days', '>Free days', '>Storage a container a day', 'Status'], function () {
      var c = NET.customsTable, B = BROKERS;
      return NET.lanes.filter(function (l) { return l.mode === 'sea'; }).map(function (l) { var n = NODE[l.to], b = pick(B, 'br' + n.id); return { a: [area(n)], c: [n.port || n.name.replace(' hub', ''), n.name, CT.modeName(l), b, '+1 555 01' + (20 + 17 * B.indexOf(b)), c[0][0], Math.round(c[0][1] * 100) + '%', c[c.length - 1][0], 4, n.type === 'hub' ? 'Not for transit' : 'Yes', 2, 5, '$120', 'Open'] }; });
    });

  table('contacts', 'Contacts', 'Who to call, for what, and in which language',
    ['Name', 'Role', 'Organisation', 'Location', 'Area', 'Phone', 'Email', 'Hours', 'Time zone', 'Languages', 'Call about', 'Backup', 'Status'], function () {
      var lead = person(0), out = DESK.map(function (d, i) { return { c: [person(i), d[0], 'Control tower', d[2], 'All', phone('dk' + i), mail(person(i), 'network'), '07:00 to 19:00', 'GMT−6', 'Spanish, English', d[1], i ? lead : person(1), 'Active'] }; });
      NET.nodes.forEach(function (n) { var w = chief(n), role = n.type === 'factory' ? 'Dispatch manager' : n.type === 'hub' ? 'Hub manager' : 'Receiving lead'; out.push({ a: [area(n)], c: [w, role, 'Own network', n.name, area(n), phone('lp' + n.id), mail(w, 'network'), hours(n), zone(n), language(n), n.type === 'factory' ? 'Loading and departures' : n.type === 'hub' ? 'Hub stock and feeders' : 'Unloading and proof of delivery', n.type === 'market' && !n.road ? owner('Inventory planner') : owner('Transport planner'), 'Active'] }); });
      carriers().forEach(function (c) { var w = { name: c.who, phone: c.phone }, ar = Object.keys(c.areas); out.push({ a: ar, c: [w.name, 'Carrier desk', c.n, '–', AREAS.filter(function (a) { return c.areas[a]; }).join(', '), w.phone, mail(w.name, c.n.toLowerCase().replace(/[^a-z]+/g, '')), '08:00 to 18:00', ar.length === 1 && ar[0] !== 'Islands' ? 'GMT' + UTC[ar[0]] : 'GMT−5', 'Spanish, English', 'Bookings, delays and claims', 'Carrier duty desk', 'Active'] }); });
      return out;
    });

  table('rules', 'Targets and costs', 'The targets and costs that every recommendation is tested against',
    ['Setting', 'Group', '>Value', 'Unit', 'Direction', 'Used in', 'What it changes', 'Where to change it', 'Owner', 'Status'], function () {
      var L = owner('Control tower lead'), R = owner('Transport planner'), I = owner('Inventory planner'), sim = 'Simulation, as a what-if', out = [];
      CT.live.targets().forEach(function (k) { var u = k.unit.trim(), usdU = u === '$'; out.push({ c: [k.lab, 'Target', usdU ? usd(k.target) : num(k.target * 10) === num(Math.round(k.target) * 10) ? num(k.target) : one(k.target), usdU ? 'dollars' : u === '%' ? '%' : u === 'd' ? 'days' : 'count', k.better === 'high' ? 'At least' : 'At most', 'Control tower', k.on ? 'Colour of the figure, and alerts' : 'Not tracked now', 'Control tower, Customise KPIs', L, k.on ? 'In use' : 'Not in use'] }); });
      var r = function (n, g, v, u, used, what, where, who) { out.push({ c: [n, g, v, u, 'Fixed', used, what, where, who, 'In use'] }); };
      r('Margin on sales', 'Finance', Math.round(E.margin * 100), '%', 'All recommendations', 'What a saved sale is worth', sim, L);
      r('Cost of holding stock', 'Finance', Math.round(E.carry * 100), '% a year', 'Inventory, Simulation', 'Cost of extra stock', sim, I);
      r('Fee per shipment by sea', 'Freight', usd(E.shipmentFee), 'a shipment', 'Trips, Simulation', 'Cost of each departure', sim, R);
      r('Fee per truck booking', 'Freight', usd(E.shipmentFee / 2), 'a shipment', 'Trips, Simulation', 'Cost of each departure', sim, R);
      r('Air freight', 'Freight', usd2(E.airPerCase), 'a case', 'Control tower, Simulation', 'When flying pays back', sim, R);
      r('Speeding up a trip', 'Freight', usd2(E.expeditePerCase), 'a case', 'Control tower, Trips', 'When speeding up pays back', 'Agreed with carriers', R);
      r('Ordering early', 'Freight', Math.round(E.earlyPremium * 100), '% more freight', 'Inventory, Simulation', 'Cost of ordering ahead', sim, I);
      r('Second stop on a truck', 'Trucks', usd(A.stopFee), 'a truck', 'Simulation, Transport', 'When sharing a truck pays', sim, R);
      r('Truck hired on the day', 'Trucks', usd(A.hireFee), 'more a truck', 'Simulation, Transport', 'Cost of missing trucks', sim, R);
      r('Stock left before a load may wait', 'Trucks', A.minCover, 'days', 'Trips, Simulation', 'Which part loads can wait', sim, R);
      r('Futures tested', 'AI', CT.FUTURES, 'futures', 'All recommendations', 'How each option is tested', 'Set for everyone', L);
      r('Must pay back in', 'AI', CT.FUTURES / 2, 'futures or more', 'All recommendations', 'What the AI may recommend', 'Set for everyone', L);
      return out;
    });

  // ---------------------------------------------------------------- reading, searching and files
  function get(id) { return LIST.filter(function (t) { return t.id === id; })[0]; }
  function name(c) { return c.replace('>', ''); }
  function rows(t, a, q, b) {
    q = (q || '').trim().toLowerCase();
    return t.rows().filter(function (r) { return (!a || !r.a || r.a.indexOf(a) >= 0) && (!b || !t.by || r.c[t.by.i] === b) && (!q || r.c.join(' ').toLowerCase().indexOf(q) >= 0); });
  }
  // compares the first line of a CSV with the columns of the table
  function check(t, text) {
    var L = String(text).replace(/^\ufeff/, '').split(/\r?\n/).filter(function (l) { return l.trim(); }), h = L[0] || '', sep = h.split(';').length > h.split(',').length ? ';' : ',', cells = [], cur = '', inq = false;
    for (var i = 0; i < h.length; i++) { var ch = h.charAt(i); if (ch === '"') inq = !inq; else if (ch === sep && !inq) { cells.push(cur); cur = ''; } else cur += ch; }
    cells.push(cur); var low = cells.map(function (c) { return c.trim().toLowerCase(); }), miss = t.cols.map(name).filter(function (c) { return low.indexOf(c.toLowerCase()) < 0; });
    return { rows: Math.max(0, L.length - 1), all: t.cols.length, found: t.cols.length - miss.length, miss: miss };
  }

  // ---------------------------------------------------------------- the page
  var tab = 'locations', find = '', where = '', kindOf = '', up = null;           // up: the open upload box, { f: file name, t: text, ok }
  var PILL = { 'Active': 'healthy', 'Open': 'healthy', 'On plan': 'healthy', 'In use': 'healthy', 'Below plan': 'low', 'Above plan': 'excess', 'When needed': 'excess', 'Not in use': '', 'Available': '', 'Backup': '', 'On standby': '', 'On trial': 'sev-medium', 'Ends soon': 'sev-medium' };
  function rowsHtml(t, list) {
    return list.length ? list.map(function (r) { return '<tr>' + r.c.map(function (c, i) { var v = esc(c); return '<td' + (t.cols[i].charAt(0) === '>' ? ' class="r"' : '') + '>' + (i === r.c.length - 1 && PILL[c] !== undefined ? '<span class="pill ' + PILL[c] + '">' + v + '</span>' : v) + '</td>'; }).join('') + '</tr>'; }).join('') : '<tr><td colspan="' + t.cols.length + '" class="mut">No rows match.</td></tr>';
  }
  function count(n) { return num(n) + (n === 1 ? ' row' : ' rows'); }
  function render(main) {
    var t = get(tab), list = rows(t, where, find, kindOf), edit = CT.can('edit.data'), split = t.rows().some(function (r) { return r.a; });
    main.innerHTML = '<section class="card brief"><span class="aitag">Master data</span><p>These are the facts behind every decision. <span class="mut">Every table can be searched, downloaded and uploaded.</span></p></section>' +
      '<section class="card"><div class="seg mdtabs" role="tablist" aria-label="Tables">' + LIST.map(function (x) { return '<button type="button" role="tab" aria-selected="' + (x.id === tab) + '" data-md="' + x.id + '"' + (x.id === tab ? ' class="on"' : '') + '>' + esc(x.n) + '</button>'; }).join('') + '</div>' +
      '<div class="chead mdhead"><div><h2>' + esc(t.n) + '</h2><p class="mut">' + esc(t.about) + ' · <span id="mdn" role="status">' + count(list.length) + '</span></p></div><div class="tools">' +
      (split ? '<select id="mdarea" aria-label="Area"><option value="">All areas</option>' + AREAS.map(function (a) { return '<option' + (a === where ? ' selected' : '') + '>' + a + '</option>'; }).join('') + '</select>' : '') +
      (t.by ? '<select id="mdkind" aria-label="' + esc(name(t.cols[t.by.i])) + '"><option value="">' + t.by.all + '</option>' + t.by.list.map(function (a) { return '<option' + (a === kindOf ? ' selected' : '') + '>' + esc(a) + '</option>'; }).join('') + '</select>' : '') +
      '<input type="text" id="mdfind" placeholder="Search this table" aria-label="Search this table" value="' + esc(find) + '"><button type="button" class="ghost" data-mdo="down">Download Excel</button><button type="button" class="primary" data-mdo="up"' + (edit ? '' : ' disabled title="Your role cannot upload"') + '>Upload</button></div></div>' +
      (up && edit ? '<div class="upbox"><label class="drop" id="mddrop"><input type="file" id="mdfile" accept=".csv,.xlsx"><b>' + (up.f ? esc(up.f) : 'Drop a file here, or choose one') + '</b><span class="mut">CSV or Excel, with the ' + t.cols.length + ' columns of ' + esc(t.n) + '</span></label><div><p class="' + (up.ok === false ? 'neg' : up.ok ? 'pos' : 'mut') + '" role="status">' + esc(up.t || 'The file is checked first. The table stays as it is until the owner approves it.') + '</p><div class="tools"><button type="button" class="ghost small" data-mdo="tpl">Get an empty template</button><button type="button" class="ghost small" data-mdo="close">Close</button></div></div></div>' : '') +
      '<div class="scroll mdwide" tabindex="0" role="region" aria-label="' + esc(t.n) + '"><table class="grid mdt"><thead><tr>' + t.cols.map(function (c) { return '<th' + (c.charAt(0) === '>' ? ' class="r"' : '') + '>' + esc(name(c)) + '</th>'; }).join('') + '</tr></thead><tbody id="mdrows">' + rowsHtml(t, list) + '</tbody></table></div></section>';
    function refill() { var l = rows(t, where, find, kindOf); $('#mdrows').innerHTML = rowsHtml(t, l); $('#mdn').textContent = count(l.length); }
    main.oninput = function (e) { if (e.target.id === 'mdfind') { find = e.target.value; refill(); } };
    main.onchange = function (e) { if (e.target.id === 'mdarea') { where = e.target.value; refill(); } else if (e.target.id === 'mdkind') { kindOf = e.target.value; refill(); } else if (e.target.id === 'mdfile') take(main, e.target.files[0]); };
    main.onclick = function (e) {
      var a = e.target.getAttribute('data-md'), o = e.target.getAttribute('data-mdo');
      if (a) { tab = a; find = ''; kindOf = ''; up = null; render(main); $('[data-md="' + a + '"]').focus(); return; }
      if (o === 'down') file(t, rows(t, where, find, kindOf)); if (o === 'tpl') file(t, null);
      if (o === 'up') { up = up ? null : {}; render(main); } if (o === 'close') { up = null; render(main); }
    };
    var d = $('#mddrop'); if (d) { d.ondragover = function (e) { e.preventDefault(); }; d.ondrop = function (e) { e.preventDefault(); take(main, e.dataTransfer.files[0]); }; }
  }
  // the file is read in the browser only: its columns are compared with the table
  function take(main, f) {
    if (!f) return; var t = get(tab), say = function (ok, text) { if (get(tab) !== t) return; up = { f: f.name, ok: ok, t: text }; if (ok) CT.log('Uploaded ' + f.name + ' for review, ' + t.n, null, { kind: 'Master data', place: 'Whole network' }); if (S.tab === 'data') render(main); };
    if (/\.xlsx$/i.test(f.name)) return say(true, 'File received, ' + Math.max(1, Math.round(f.size / 1024)) + ' KB. It is waiting for the owner to review it.');
    if (!/\.csv$/i.test(f.name)) return say(false, 'Please choose a CSV or Excel file.');
    var rd = new FileReader(); rd.onerror = function () { say(false, 'The file could not be read.'); };
    rd.onload = function () { var c = check(t, rd.result), ok = !c.miss.length && c.rows > 0; say(ok, ok ? 'All ' + c.all + ' columns found, ' + count(c.rows) + '. It is waiting for the owner to review it.' : !c.miss.length ? 'The columns are right, but the file has no rows.' : c.found + ' of ' + c.all + ' columns found. Missing: ' + c.miss.slice(0, 5).join(', ') + (c.miss.length > 5 ? ' and ' + (c.miss.length - 5) + ' more' : '') + '.'); };
    rd.readAsText(f);
  }
  // an Excel file of what is on screen, or an empty template when list is null
  function sheet(t, list) {
    var col = function (i) { return String.fromCharCode(65 + i); }, val = function (c, r) { return r && typeof c !== 'number' && /^[−-]?[\d,]+(\.\d+)?$/.test(c) ? { v: +String(c).replace(/,/g, '').replace('−', '-'), s: 'num' } : r ? { v: c, s: 'num' } : c; };
    var body = (list || []).map(function (r) { return r.c.map(function (c, i) { return val(c, t.cols[i].charAt(0) === '>'); }); }), head = t.cols.map(function (c) { return { v: name(c), s: c.charAt(0) === '>' ? 'headr' : 'head' }; });
    var cols = t.cols.map(function (c, i) { return Math.min(34, Math.max(11, name(c).length * 0.75, (list || []).reduce(function (m, r) { return Math.max(m, String(r.c[i]).length + 2); }, 0))); });
    return [{ name: t.n.slice(0, 31), cols: cols, rows: [head].concat(body), freeze: 1, land: true, grid: true, filter: body.length ? 'A1:' + col(t.cols.length - 1) + (body.length + 1) : '' }];
  }
  function file(t, list) {
    var url = URL.createObjectURL(new Blob([window.CTXlsx.build(sheet(t, list))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })), a = document.createElement('a');
    a.href = url; a.download = (t.n + (list ? '' : ' template')).toLowerCase().replace(/[^a-z]+/g, '-') + '.xlsx'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
    CT.log('Downloaded ' + a.download, null, { kind: 'Download', place: 'Whole network' });
  }

  CT.master = { list: LIST, get: get, rows: rows, name: name, check: check, sheet: sheet };
  CT.views.data = render;
})();
