/* Sample mixed network (road, sea and air). Synthetic data: every figure is an assumption.
   Port names and coordinates are real; volumes, costs and times are not. */
(function (root) {
  'use strict';

  var econ = {
    price: 25, cogs: 15, margin: 0.35, carry: 0.12, containerCases: 2400, palletCases: 120,
    shipmentFee: 500,
    feederBase: 0.85, feederPerKm: 0.0005,      // $ per case, hub to market, includes hub handling
    feederDaysBase: 2, feederKmPerDay: 450,
    oceanDaysBase: 4, oceanKmPerDay: 400,
    hubInboundPerCase: 1.18,                   // $2,600 a container, 92% full
    airPerCase: 6.0, airDays: 3,
    divertSurcharge: 0.5,                      // share of feeder cost added when a market is fed from the other hub
    rerouteFeePerContainer: 300,
    expeditePerCase: 0.5,
    truckCases: 3000, roadBase: 0.25, roadPerKm: 0.0009, roadKmPerDay: 550,
    transferDaysBase: 1, earlyPremium: 0.25,   // extra freight for an order placed ahead of its usual departure
    kgPerCase: 7.2, m3PerCase: 0.024,          // a full truck is about 21.6 t and 72 m3, a 40 ft container 17.3 t and 58 m3
    co2: { road: 0.062, feeder: 0.030, ocean: 0.012, air: 0.600 },   // kg CO2 per tonne-km
    maxAgeDays: 252                            // older stock cannot be sold and is written off
  };

  var products = [
    { id: 'fast', name: 'Fast sellers', share: 0.60, cvMult: 1.0, shelfWeeks: 52, promoted: true },
    { id: 'medium', name: 'Medium sellers', share: 0.30, cvMult: 1.5, shelfWeeks: 52, promoted: true },
    { id: 'slow', name: 'Slow sellers', share: 0.10, cvMult: 2.5, shelfWeeks: 52, promoted: false }
  ];

  var factories = [
    { id: 'F-CTG', name: 'Cartagena plant', type: 'factory', lat: 10.40, lon: -75.51 },
    { id: 'F-VER', name: 'Veracruz plant', type: 'factory', lat: 19.20, lon: -96.13 }
  ];
  var hubs = [
    { id: 'H-KIN', name: 'Kingston hub', type: 'hub', lat: 17.97, lon: -76.79, source: 'F-VER' },
    { id: 'H-POS', name: 'Port of Spain hub', type: 'hub', lat: 10.65, lon: -61.52, source: 'F-CTG' }
  ];
  // name, port, lat, lon, annual sales $M, source factory for direct lanes
  var m = [
    ['Dominican Republic', 'Santo Domingo', 18.47, -69.88, 64, 'F-VER'],
    ['Puerto Rico', 'San Juan', 18.46, -66.10, 47, 'F-VER'],
    ['Jamaica', 'Montego Bay', 18.47, -77.92, 41, 'F-VER'],
    ['Trinidad', 'San Fernando', 10.28, -61.46, 31, 'F-CTG'],
    ['Haiti', 'Port-au-Prince', 18.55, -72.34, 27, 'F-VER'],
    ['Bahamas', 'Nassau', 25.06, -77.34, 20, 'F-VER'],
    ['Barbados', 'Bridgetown', 13.10, -59.62, 18, 'F-CTG'],
    ['Guadeloupe', 'Pointe-a-Pitre', 16.24, -61.53, 16, 'F-CTG'],
    ['Martinique', 'Fort-de-France', 14.60, -61.07, 14],
    ['Curacao', 'Willemstad', 12.11, -68.93, 13],
    ['Aruba', 'Oranjestad', 12.52, -70.03, 12],
    ['Cayman Islands', 'George Town', 19.29, -81.38, 11],
    ['St Lucia', 'Castries', 14.01, -60.99, 10],
    ['US Virgin Islands', 'Charlotte Amalie', 18.34, -64.93, 9],
    ['Antigua', "St John's", 17.12, -61.85, 9],
    ['Grenada', "St George's", 12.05, -61.75, 8],
    ['St Maarten', 'Philipsburg', 18.03, -63.05, 8],
    ['St Vincent', 'Kingstown', 13.16, -61.23, 7],
    ['Turks and Caicos', 'Providenciales', 21.77, -72.27, 7],
    ['St Kitts', 'Basseterre', 17.30, -62.72, 6],
    ['Dominica', 'Roseau', 15.30, -61.39, 6],
    ['Bonaire', 'Kralendijk', 12.15, -68.27, 5],
    ['British Virgin Islands', 'Road Town', 18.43, -64.62, 4],
    ['Anguilla', 'The Valley', 18.22, -63.05, 4],
    ['Montserrat', 'Little Bay', 16.80, -62.20, 3]
  ];
  // mainland customers served by truck: name, lat, lon, annual sales $M, plant
  var road = [
    ['Mexico City', 19.43, -99.13, 60, 'F-VER'], ['Guadalajara', 20.67, -103.35, 30, 'F-VER'],
    ['Monterrey', 25.67, -100.31, 30, 'F-VER'], ['Puebla', 19.04, -98.20, 18, 'F-VER'],
    ['Merida', 20.97, -89.62, 12, 'F-VER'], ['Villahermosa', 17.99, -92.93, 8, 'F-VER'],
    ['Bogota', 4.71, -74.07, 40, 'F-CTG'], ['Medellin', 6.25, -75.56, 22, 'F-CTG'],
    ['Cali', 3.45, -76.53, 16, 'F-CTG'], ['Barranquilla', 10.98, -74.80, 12, 'F-CTG']
  ];

  function km(a, b) {
    var R = 6371, r = Math.PI / 180;
    var dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function byId(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; }
  function roundUp(x, unit) { return Math.max(unit, Math.ceil(x / unit) * unit); }

  // sea paths that stay off the land
  var VER_OUT = [[22.0, -86.0], [19.6, -82.5]];            // Yucatan Channel, then south of Cuba
  var VER_NORTH = [[22.0, -86.0], [24.0, -81.0]];          // Florida Straits
  var CTG_EAST = [[12.9, -72.0], [13.3, -64.5]];              // north of the Venezuelan coast
  var CTG_TRINIDAD = [[12.9, -72.0], [12.4, -66.0], [11.1, -62.1]];
  function oceanPath(f, to) {
    var mid = f.id === 'F-CTG' ? (to.lat < 11.5 ? CTG_TRINIDAD : CTG_EAST) : (to.lat > 23 ? VER_NORTH : VER_OUT);
    return [[f.lat, f.lon]].concat(mid, [[to.lat, to.lon]]);
  }
  function pathKm(p) {
    var d = 0;
    for (var i = 1; i < p.length; i++) d += km({ lat: p[i - 1][0], lon: p[i - 1][1] }, { lat: p[i][0], lon: p[i][1] });
    return d;
  }

  var markets = m.map(function (r, i) {
    var node = { id: 'M-' + String(i + 1).padStart(2, '0'), name: r[0], port: r[1], type: 'market',
      lat: r[2], lon: r[3], salesM: r[4] };
    if (r[4] >= 15) { node.tier = 1; node.source = r[5]; }
    else { node.tier = r[4] >= 10 ? 2 : 3; node.source = r[3] < -64 ? 'H-KIN' : 'H-POS'; }
    return node;
  });

  var roadMarkets = road.map(function (r, i) {
    return { id: 'R-' + String(i + 1).padStart(2, '0'), name: r[0], port: r[0], type: 'market', lat: r[1], lon: r[2], salesM: r[3], tier: 0, source: r[4], road: true };
  });

  var lanes = [];
  var ROAD_DELAY = [[0, 0.86], [1, 0.11], [2, 0.03]];
  var OCEAN_DELAY = [[0, 0.72], [1, 0.16], [2, 0.08], [4, 0.04]];
  var FEEDER_DELAY = [[0, 0.82], [1, 0.12], [2, 0.06]];
  function weeklyCases(mk) { return mk.salesM * 1e6 / econ.price / 52; }

  hubs.forEach(function (h, i) {
    var f = byId(factories, h.source), p = oceanPath(f, h);
    var flow = markets.filter(function (x) { return x.source === h.id; })
      .reduce(function (s, x) { return s + weeklyCases(x); }, 0);
    lanes.push({ id: 'L-' + f.id.slice(2) + '-' + h.id.slice(2), from: f.id, to: h.id, mode: 'sea', kind: 'ocean',
      transitDays: Math.round(econ.oceanDaysBase + pathKm(p) / econ.oceanKmPerDay), delayTable: OCEAN_DELAY,
      costPerCase: econ.hubInboundPerCase, departEveryDays: 7, offset: i * 3,
      capacityCases: roundUp(flow * 1.8, econ.containerCases), lot: econ.palletCases, path: p });
  });
  markets.forEach(function (mk, i) {
    if (mk.tier === 1) {
      var f = byId(factories, mk.source), p = oceanPath(f, mk);
      lanes.push({ id: 'L-' + f.id.slice(2) + '-' + mk.id.slice(2), from: f.id, to: mk.id, mode: 'sea', kind: 'ocean',
        transitDays: Math.round(econ.oceanDaysBase + pathKm(p) / econ.oceanKmPerDay), delayTable: OCEAN_DELAY,
        costPerCase: +((4000 + 3000 * Math.exp(-mk.salesM / 12)) / econ.containerCases).toFixed(3),
        departEveryDays: 28, offset: (i * 5) % 28,
        capacityCases: roundUp(weeklyCases(mk) * 4 * 1.8, econ.containerCases), lot: econ.palletCases, path: p });
    } else {
      var h = byId(hubs, mk.source), d = km(h, mk), every = mk.tier === 2 ? 7 : 14;
      lanes.push({ id: 'L-' + h.id.slice(2) + '-' + mk.id.slice(2), from: h.id, to: mk.id, mode: 'sea', kind: 'feeder',
        transitDays: Math.round(econ.feederDaysBase + d / econ.feederKmPerDay), delayTable: FEEDER_DELAY,
        costPerCase: +(econ.feederBase + econ.feederPerKm * d).toFixed(3),
        departEveryDays: every, offset: (i * 3) % every,
        capacityCases: roundUp(weeklyCases(mk) * (every / 7) * 1.8, econ.palletCases), lot: 20,
        path: [[h.lat, h.lon], [mk.lat, mk.lon]] });
    }
  });

  roadMarkets.forEach(function (mk, i) {
    var f = byId(factories, mk.source), d = km(f, mk) * 1.25, every = mk.salesM >= 25 ? 1 : (mk.salesM >= 12 ? 2 : 3);
    lanes.push({ id: 'L-' + f.id.slice(2) + '-' + mk.id.slice(2) + 'R', from: f.id, to: mk.id, mode: 'road', kind: 'road',
      transitDays: Math.max(1, Math.round(d / econ.roadKmPerDay)), delayTable: ROAD_DELAY, prep: 1, customs: false,
      costPerCase: +(econ.roadBase + econ.roadPerKm * d).toFixed(3), departEveryDays: every, offset: i % every,
      capacityCases: roundUp(weeklyCases(mk) * (every / 7) * 2.2, econ.truckCases), lot: econ.palletCases,
      path: [[f.lat, f.lon], [mk.lat, mk.lon]] });
  });
  markets = markets.concat(roadMarkets);

  var network = {
    name: 'Sample network', products: products,
    nodes: factories.concat(hubs, markets), lanes: lanes, econ: econ,
    customsTable: [[1, 0.85], [2, 0.12], [3, 0.03]],
    // used only when options are tested across many futures: how far a vehicle's current arrival estimate can still move,
    // and how often expediting recovers a day less than hoped
    future: { slip: { road: [[0, 0.80], [1, 0.15], [-1, 0.05]], sea: [[0, 0.65], [1, 0.17], [2, 0.08], [-1, 0.10]], air: [[0, 0.90], [1, 0.10]] }, customsSlip: 0.15, expediteShort: 0.30 },
    km: km
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = network;
  else root.CT_NETWORK = network;
})(typeof window !== 'undefined' ? window : this);
