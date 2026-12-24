/* Proof of delivery evidence: two pictures and the retailers' signatures. The pictures are drawn, not photographs:
   each delivered trip always gets the same ones, and reported damage or missing cases are visible in the second. */
(function () {
  'use strict';
  var CT = window.CT, h01 = CT.hash01, esc = CT.esc, n = 0;
  function mix(hex, k) { var c = [1, 3, 5].map(function (i) { return Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k))); }); return 'rgb(' + c.join(',') + ')'; }
  function poly(p, fill, extra) { return '<polygon points="' + p.map(function (q) { return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(' ') + '" fill="' + fill + '" ' + (extra || '') + '/>'; }
  var CARTON = ['#c79a66', '#bd9160', '#cda470'], BAND = ['#2f6db5', '#2f8f5b', '#b5563a'];
  // one carton seen from a corner: x and y are the front bottom corner
  function carton(x, y, w, d, h, tone, band, hurt) {
    var ax = w * 0.87, ay = w * 0.32, bx = d * 0.87, by = d * 0.32, L = [x - ax, y - ay], R = [x + bx, y - by], up = function (p, k) { return [p[0], p[1] - h * (k === undefined ? 1 : k)]; }, F = [x, y], B = [x - ax + bx, y - ay - by], s = '';
    var tF = up(F), tL = up(L), tR = up(R);
    if (hurt) { tF = [x + 3, y - h * 0.62]; tR = [R[0] - 2, R[1] - h * 0.86]; }
    s += poly([F, L, tL, tF], mix(tone, 0.80), 'stroke="' + mix(tone, 0.55) + '" stroke-width=".6"') + poly([F, R, tR, tF], mix(tone, 0.97), 'stroke="' + mix(tone, 0.6) + '" stroke-width=".6"') + poly([tF, tL, up(B), tR], mix(tone, 1.14), 'stroke="' + mix(tone, 0.7) + '" stroke-width=".6"');
    var lerp = function (p, q, k) { return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]; };
    s += poly([lerp(tF, tR, 0.44), lerp(tF, tR, 0.56), lerp(tL, up(B), 0.56), lerp(tL, up(B), 0.44)], 'rgba(255,246,224,.55)');       // tape
    if (!hurt) s += poly([lerp(lerp(F, R, 0.14), lerp(tF, tR, 0.14), 0.30), lerp(lerp(F, R, 0.62), lerp(tF, tR, 0.62), 0.30), lerp(lerp(F, R, 0.62), lerp(tF, tR, 0.62), 0.66), lerp(lerp(F, R, 0.14), lerp(tF, tR, 0.14), 0.66)], '#f4f1ea') + poly([lerp(lerp(F, R, 0.14), lerp(tF, tR, 0.14), 0.55), lerp(lerp(F, R, 0.62), lerp(tF, tR, 0.62), 0.55), lerp(lerp(F, R, 0.62), lerp(tF, tR, 0.62), 0.66), lerp(lerp(F, R, 0.14), lerp(tF, tR, 0.14), 0.66)], band);
    else {      // crushed corner with a tear
      var c = lerp(F, R, 0.3), t = lerp(tF, tR, 0.35);
      s += '<path d="M' + tF[0] + ' ' + tF[1] + ' l' + (d * 0.18) + ' ' + (h * 0.10) + ' l' + (d * 0.10) + ' ' + (-h * 0.16) + ' l' + (d * 0.14) + ' ' + (h * 0.24) + ' L' + c[0] + ' ' + (c[1] - h * 0.22) + ' L' + (tF[0] - 2) + ' ' + (tF[1] + h * 0.30) + ' Z" fill="#2b1d10" opacity=".85"/><path d="M' + (tF[0] - w * 0.4) + ' ' + (tF[1] - h * 0.1) + ' Q' + tF[0] + ' ' + (tF[1] + h * 0.14) + ' ' + t[0] + ' ' + (t[1] - h * 0.04) + '" stroke="' + mix(tone, 0.5) + '" fill="none" stroke-width="1.6"/>';
    }
    return s;
  }
  // a pallet of cartons; gone: how many are missing from the top layer, hurt: how many are crushed
  function pallet(cx, base, k, nx, ny, nz, seed, band, gone, hurt) {
    var w = 30 * k, d = 26 * k, h = 21 * k, s = '', ux = [-w * 0.87, -w * 0.32], uy = [d * 0.87, -d * 0.32], top = nx * ny, hit = 0;
    var P = function (i, j, z) { return [cx + ux[0] * i + uy[0] * j, base + ux[1] * i + uy[1] * j - z]; };
    s += '<ellipse cx="' + (cx + (uy[0] * ny + ux[0] * nx) / 2) + '" cy="' + (base + 3 * k) + '" rx="' + (w * nx * 0.5 + d * ny * 0.5) + '" ry="' + 9 * k + '" fill="#000" opacity=".28"/>';
    [[0, 0]].forEach(function () { var a = P(0, 0, 0), b = P(nx, 0, 0), c = P(0, ny, 0), t = 7 * k; s += poly([a, b, [b[0], b[1] - t], [a[0], a[1] - t]], '#7d5f3c') + poly([a, c, [c[0], c[1] - t], [a[0], a[1] - t]], '#96744b'); [0.12, 0.5, 0.88].forEach(function (q) { s += '<rect x="' + (a[0] + (c[0] - a[0]) * q - 3 * k) + '" y="' + (a[1] + (c[1] - a[1]) * q - 4.6 * k) + '" width="' + 6 * k + '" height="' + 3.6 * k + '" fill="#3a2a18"/>'; }); });
    for (var z = 0; z < nz; z++) for (var i = nx - 1; i >= 0; i--) for (var j = ny - 1; j >= 0; j--) {
      var idx = i + j * nx; if (z === nz - 1 && gone && idx < gone) continue;
      var at = P(i, j, 7 * k + z * h), bad = hurt && z === nz - 1 && idx < hurt && hit++ < hurt;
      s += carton(at[0], at[1], w * 0.97, d * 0.97, h * 0.97, CARTON[Math.floor(h01(seed + z + i + j) * 3)], band, bad);
    }
    return s;
  }
  function frame(id, inner, stamp, note) {
    return '<svg viewBox="0 0 320 214" preserveAspectRatio="xMidYMid slice" role="img" aria-label="' + esc(note) + '"><defs>' +
      '<linearGradient id="w' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9cdd0"/><stop offset="1" stop-color="#aab0b4"/></linearGradient><linearGradient id="f' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#83888c"/><stop offset="1" stop-color="#5f6468"/></linearGradient>' +
      '<radialGradient id="v' + id + '" cx=".5" cy=".42" r=".78"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></radialGradient><radialGradient id="l' + id + '" cx=".32" cy="0" r=".8"><stop offset="0" stop-color="#fff6dd" stop-opacity=".55"/><stop offset="1" stop-color="#fff6dd" stop-opacity="0"/></radialGradient>' +
      '<filter id="g' + id + '" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="' + (n % 50) + '"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 .55 -.12"/></filter></defs>' +
      inner + '<rect width="320" height="214" fill="url(#l' + id + ')"/><rect width="320" height="214" fill="url(#v' + id + ')"/><rect width="320" height="214" filter="url(#g' + id + ')" opacity=".22"/>' +
      '<rect y="194" width="320" height="20" fill="#000" opacity=".5"/><text x="8" y="207.5" fill="#ffd76a" style="font:600 9.5px ui-monospace,Menlo,monospace">' + esc(stamp) + '</text></svg>';
  }
  function photos(v, p, place) {
    var t = v.trip, a = 'p' + (++n), b = 'q' + n, seed = t.id, band = BAND[Math.floor(h01('bd' + t.id) * 3)], road = t.mode === 'road', shift = (h01('sh' + t.id) - 0.5) * 24, stamp = p.when + '  ' + place, s = '', i;
    // 1. the load on arrival, seen through the open doors
    s += '<rect width="320" height="214" fill="url(#w' + a + ')"/><rect y="150" width="320" height="64" fill="url(#f' + a + ')"/>';
    s += '<g transform="translate(' + shift.toFixed(1) + ' 0)"><rect x="62" y="22" width="196" height="140" fill="' + (road ? '#e9ebec' : '#a5482f') + '"/><rect x="76" y="34" width="168" height="124" fill="#20262b"/><polygon points="76,34 104,52 104,140 76,158" fill="#3a4147"/><polygon points="244,34 216,52 216,140 244,158" fill="#323a40"/><polygon points="76,158 104,140 216,140 244,158" fill="#5d5346"/><rect x="104" y="52" width="112" height="88" fill="#171c20"/>';
    if (road) s += '<rect x="22" y="22" width="40" height="140" fill="#dfe2e4"/><rect x="258" y="22" width="40" height="140" fill="#d6d9db"/><rect x="54" y="60" width="4" height="70" fill="#8b9196"/><rect x="262" y="60" width="4" height="70" fill="#8b9196"/><rect x="62" y="162" width="196" height="9" fill="#2a2f33"/><rect x="70" y="164" width="14" height="5" fill="#c9302c"/><rect x="236" y="164" width="14" height="5" fill="#c9302c"/>';
    else { s += '<rect x="20" y="22" width="42" height="140" fill="#93402a"/><rect x="258" y="22" width="42" height="140" fill="#8a3a26"/>'; for (i = 0; i < 5; i++) s += '<rect x="' + (24 + i * 8) + '" y="26" width="3" height="132" fill="#6f2d1c"/><rect x="' + (262 + i * 8) + '" y="26" width="3" height="132" fill="#6f2d1c"/>'; s += '<rect x="62" y="162" width="196" height="8" fill="#5a2417"/>'; }
    s += pallet(140, 146, 0.72, 2, 2, 4, seed + 'a', band, 0, 0) + pallet(196, 150, 0.72, 2, 2, 4, seed + 'b', band, 0, 0) + '</g>';
    var first = frame(a, s, stamp, 'Load on arrival');
    // 2. the goods unloaded; damage and gaps show here
    s = '<rect width="320" height="214" fill="url(#w' + b + ')"/>'; for (i = 0; i < 4; i++) s += '<rect x="' + (i * 84 - 12 + shift) + '" y="0" width="3" height="136" fill="#949a9e"/>';
    s += '<rect x="0" y="40" width="320" height="4" fill="#8e9498"/><rect y="132" width="320" height="82" fill="url(#f' + b + ')"/><path d="M0 176 L320 150" stroke="#e2b93b" stroke-width="4" opacity=".7"/>';
    s += pallet(66 + shift, 152, 0.8, 2, 2, 3, seed + 'c', band, 0, 0) + pallet(168 + shift, 190, 1.32, 2, 2, 4, seed + 'd', band, p.bad && p.kind === 'missing' ? 2 : 0, p.bad && p.kind === 'damaged' ? 2 : 0);
    if (p.bad) s += '<circle cx="' + (172 + shift) + '" cy="' + (p.kind === 'missing' ? 62 : 80) + '" r="30" fill="none" stroke="#ff3b30" stroke-width="3"/>';
    return [{ svg: first, cap: 'Load on arrival' }, { svg: frame(b, s, stamp, 'Goods unloaded'), cap: p.bad ? CT.num(p.bad) + ' cases ' + p.kind : 'Goods unloaded' }];
  }
  function signature(name, seed) {
    var tilt = (-5 + h01('t' + seed) * 6).toFixed(1), end = 150 + h01('e' + seed) * 40;
    return '<svg class="sig" viewBox="0 0 230 62" role="img" aria-label="Signature of ' + esc(name) + '"><text x="14" y="42" transform="rotate(' + tilt + ' 60 40)" class="sigt">' + esc(name.replace(/^(\w)\.\s*/, '$1. ')) + '</text><path d="M18 50 C 60 ' + (44 + h01('a' + seed) * 6).toFixed(0) + ', 110 56, ' + end.toFixed(0) + ' ' + (40 + h01('b' + seed) * 8).toFixed(0) + '" fill="none" stroke="#1c2f6b" stroke-width="1.3" stroke-linecap="round"/></svg>';
  }
  function html(v, p, signers, place) {
    var ph = photos(v, p, place);
    return '<div class="ssec"><h3>Pictures</h3><div class="photos">' + ph.map(function (x, i) { return '<button class="photo" data-photo="' + i + '" title="Enlarge">' + x.svg + '<span>' + esc(x.cap) + '</span></button>'; }).join('') + '</div></div>' +
      '<div class="ssec"><h3>Signed by the retailer' + (signers.length > 1 ? 's' : '') + '</h3><div class="sigs">' + signers.map(function (x) { return '<div class="sigc">' + signature(x.by, v.id + x.name) + '<b>' + esc(x.name) + '</b><span>' + esc(x.by) + ' · ' + CT.num(x.cases) + ' cases · ' + esc(p.when) + '</span></div>'; }).join('') + '</div></div>';
  }
  function enlarge(btn) {
    var box = document.createElement('div'); box.className = 'lightbox'; box.innerHTML = '<div>' + btn.innerHTML + '<em>Illustration. A live system shows the driver\'s own photo.</em></div>';
    box.onclick = function () { box.remove(); }; document.body.appendChild(box);
  }
  document.addEventListener('keydown', function (e) { var b = document.querySelector('.lightbox'); if (b && e.key === 'Escape') b.remove(); });
  CT.proof = { html: html, enlarge: enlarge };
})();
