/*
 * The skins (config.properties: skin=lens | blend | bloom): Liquid Glass mixed with Material 3 Expressive, drawn over
 * the same home screen. home.css stays the original; skin.css restyles it under body.skin. This file:
 *  - puts the skin's classes on <body> (in a desktop browser, #skin=… in the address picks one, for previews);
 *  - draws the focused pick's photo behind the glass, sharper than the original's tiny canvas;
 *  - takes a tonal palette from that photo, as Material's dynamic color does, for the day and the night look;
 *  - makes the lens maps that bend the glass's edges (SVG displacement filters, used by backdrop-filter);
 *  - makes Material 3 Expressive shapes (cookie, clover, sunny) as SVG masks.
 * Nothing here moves the focus or changes a size that home.js measures.
 */
(function () {
  'use strict';
  var body = document.body;
  var NAMES = ['lens', 'blend', 'bloom'];
  var skin = (window.CONFIG && window.CONFIG.skin) || 'off';
  if (window.TV && window.TV.name === 'browser') {
    var asked = /[#&]skin=([a-z]+)/.exec(location.hash);
    if (asked) skin = asked[1];
  }
  if (NAMES.indexOf(skin) < 0) return;
  body.classList.add('skin', 'skin-' + skin);

  // MARK: - Color: sRGB <-> OKLab, and tones of one hue

  function toLinear(c) { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function toByte(c) {
    var v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
    return Math.round(Math.max(0, Math.min(1, v)) * 255);
  }

  function oklab(r, g, b) {
    r = toLinear(r); g = toLinear(g); b = toLinear(b);
    var l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    var m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    var s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
  }

  function linearFromOklch(L, C, h) {
    var a = C * Math.cos(h), b = C * Math.sin(h);
    var l = L + 0.3963377774 * a + 0.2158037573 * b;
    var m = L - 0.1055613458 * a - 0.0638541728 * b;
    var s = L - 0.0894841775 * a - 1.2914855480 * b;
    l = l * l * l; m = m * m * m; s = s * s * s;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
            -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
            -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
  }

  /** A tone of the hue h (radians) at lightness L, as "r, g, b": its chroma shrinks until it fits sRGB. */
  function tone(L, C, h) {
    var lin = linearFromOklch(L, C, h);
    for (var i = 0; i < 30 && (Math.min(lin[0], lin[1], lin[2]) < -0.001 || Math.max(lin[0], lin[1], lin[2]) > 1.001); i++) {
      C *= 0.88;
      lin = linearFromOklch(L, C, h);
    }
    return toByte(lin[0]) + ', ' + toByte(lin[1]) + ', ' + toByte(lin[2]);
  }

  // Without a photo (no picks yet, the clock on screen): a deep sea blue.
  var DEFAULT_SEED = {h: 4.05, c: 0.11};

  /**
   * The seed of a photo: the hue that most of its colorful pixels share (each weighted by its chroma), as Material's
   * dynamic color picks one. A photo with hardly any color gives a near-gray seed of its average hue.
   */
  function seedOf(img) {
    var w = 48, h = 27, canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    var g = canvas.getContext('2d');
    g.drawImage(img, 0, 0, w, h);
    var px = g.getImageData(0, 0, w, h).data;   // throws when the photo came without CORS: the caller keeps the last seed
    var BINS = 36, weight = [], sumA = [], sumB = [], sumC = [], total = 0;
    for (var k = 0; k < BINS; k++) { weight[k] = 0; sumA[k] = 0; sumB[k] = 0; sumC[k] = 0; }
    for (var i = 0; i < px.length; i += 4) {
      var lab = oklab(px[i], px[i + 1], px[i + 2]);
      var chroma = Math.sqrt(lab[1] * lab[1] + lab[2] * lab[2]);
      if (chroma < 0.02) continue;
      var hue = Math.atan2(lab[2], lab[1]);
      var bin = Math.floor(((hue + Math.PI) / (2 * Math.PI)) * BINS) % BINS;
      var wgt = Math.pow(chroma, 1.5) * (lab[0] > 0.18 && lab[0] < 0.92 ? 1 : 0.35);
      weight[bin] += wgt; sumA[bin] += lab[1] * wgt; sumB[bin] += lab[2] * wgt; sumC[bin] += chroma * wgt;
      total += wgt;
    }
    if (total < 0.4) return {h: DEFAULT_SEED.h, c: 0.03};
    // The heaviest bin with its two neighbours, so a hue on a bin's edge isn't split.
    var best = 0, bestW = -1;
    for (var b = 0; b < BINS; b++) {
      var around = weight[b] + 0.5 * (weight[(b + 1) % BINS] + weight[(b + BINS - 1) % BINS]);
      if (around > bestW) { bestW = around; best = b; }
    }
    var A = 0, B = 0, Cs = 0, W = 0;
    for (var d = -1; d <= 1; d++) {
      var j = (best + d + BINS) % BINS;
      A += sumA[j]; B += sumB[j]; Cs += sumC[j]; W += weight[j];
    }
    return {h: Math.atan2(B, A), c: Cs / W};
  }

  /** Material-style roles for one seed, day (d-) and night (n-), as "r, g, b" custom properties on <body>. */
  function applyPalette(seed) {
    var h = seed.h, cp = Math.max(0.07, Math.min(0.17, seed.c * 1.15)), t = h + Math.PI / 3;
    var roles = {
      'd-primary': tone(0.50, cp, h), 'd-on-primary': tone(0.99, 0.01, h),
      'd-primary-c': tone(0.90, cp * 0.55, h), 'd-on-primary-c': tone(0.30, cp * 0.8, h),
      'd-secondary-c': tone(0.92, cp * 0.22, h), 'd-on-secondary-c': tone(0.32, cp * 0.3, h),
      'd-tertiary': tone(0.52, cp * 0.85, t), 'd-tertiary-c': tone(0.90, cp * 0.5, t), 'd-on-tertiary-c': tone(0.32, cp * 0.6, t),
      'd-surface': tone(0.975, 0.008, h), 'd-surface-c': tone(0.945, 0.014, h), 'd-surface-hi': tone(0.91, 0.018, h),
      'd-on-surface': tone(0.21, 0.012, h), 'd-on-surface-v': tone(0.46, 0.018, h), 'd-outline': tone(0.64, 0.016, h),
      'n-primary': tone(0.84, cp * 0.75, h), 'n-on-primary': tone(0.27, cp * 0.7, h),
      'n-primary-c': tone(0.38, cp * 0.75, h), 'n-on-primary-c': tone(0.93, cp * 0.4, h),
      'n-secondary-c': tone(0.32, cp * 0.25, h), 'n-on-secondary-c': tone(0.9, cp * 0.2, h),
      'n-tertiary': tone(0.84, cp * 0.6, t), 'n-tertiary-c': tone(0.38, cp * 0.6, t), 'n-on-tertiary-c': tone(0.92, cp * 0.4, t),
      'n-surface': tone(0.165, 0.012, h), 'n-surface-c': tone(0.215, 0.014, h), 'n-surface-hi': tone(0.27, 0.016, h),
      'n-on-surface': tone(0.95, 0.008, h), 'n-on-surface-v': tone(0.79, 0.014, h), 'n-outline': tone(0.56, 0.014, h)
    };
    for (var name in roles) if (roles.hasOwnProperty(name)) body.style.setProperty('--' + name, roles[name]);
  }

  // MARK: - The photo behind the glass

  var sky = document.getElementById('sky'), veil = sky.querySelector('.veil');
  var photos = [document.createElement('div'), document.createElement('div')], front = 0, wanted = '';
  for (var p = 0; p < 2; p++) { photos[p].className = 'skin-photo'; sky.insertBefore(photos[p], veil); }

  /** A sharper copy of the same photo for the background: TMDB serves its sizes at /t/p/w…/. */
  function sharper(url) {
    return url.replace(/(image\.tmdb\.org\/t\/p\/)w\d+\//, '$1' + (skin === 'lens' ? 'w1280/' : 'w780/'));
  }

  function show(url, colors) {
    var next = 1 - front;
    photos[next].style.backgroundImage = 'url("' + url + '")';
    photos[next].classList.add('on');
    photos[front].classList.remove('on');
    front = next;
    if (colors) {
      try { applyPalette(seedOf(colors)); } catch (e) { /* a photo without CORS: the last colors stay */ }
    }
  }

  window.addEventListener('fmtv-backdrop', function (e) {
    var url = e.detail ? sharper(String(e.detail)) : '';
    wanted = url;
    if (!url) {
      photos[0].classList.remove('on');
      photos[1].classList.remove('on');
      applyPalette(DEFAULT_SEED);
      return;
    }
    var img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = function () { if (wanted === url) show(url, img); };
    img.onerror = function () {
      // Refused with CORS: shown all the same, without taking its colors.
      var plain = new Image();
      plain.onload = function () { if (wanted === url) show(url, null); };
      plain.src = url;
    };
    img.src = url;
  });

  // MARK: - Material 3 Expressive shapes, as masks

  /** A closed shape around the center: radius r(θ) = base + amp·cos(lobes·θ), on a 100 × 100 box. */
  function polar(lobes, base, amp, turn) {
    var pts = [];
    for (var i = 0; i < 240; i++) {
      var a = i / 240 * 2 * Math.PI, r = 50 * (base + amp * Math.cos(lobes * (a + (turn || 0))));
      pts.push((50 + r * Math.cos(a)).toFixed(2) + ',' + (50 + r * Math.sin(a)).toFixed(2));
    }
    return 'M' + pts.join('L') + 'Z';
  }

  function maskOf(path) {
    var svg = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><path d='" + path + "'/></svg>";
    return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
  }

  body.style.setProperty('--shape-cookie', maskOf(polar(12, 0.92, 0.08)));
  body.style.setProperty('--shape-cookie9', maskOf(polar(9, 0.9, 0.1)));
  body.style.setProperty('--shape-clover', maskOf(polar(4, 0.8, 0.2, Math.PI / 4)));
  body.style.setProperty('--shape-sunny', maskOf(polar(8, 0.93, 0.07)));
  body.style.setProperty('--shape-flower', maskOf(polar(6, 0.86, 0.14)));

  // Bloom's big shapes behind everything, in the palette's container colors.
  var shapes = document.createElement('div');
  shapes.className = 'skin-shapes';
  shapes.innerHTML = '<i class="s1"></i><i class="s2"></i><i class="s3"></i>';
  sky.appendChild(shapes);

  // MARK: - Liquid Glass: the lens at the glass's edge

  var SVGNS = 'http://www.w3.org/2000/svg';
  var defs = document.createElementNS(SVGNS, 'svg');
  defs.setAttribute('class', 'skin-defs');
  defs.setAttribute('width', '0');
  defs.setAttribute('height', '0');
  defs.setAttribute('aria-hidden', 'true');
  body.appendChild(defs);

  /**
   * A displacement map for a rounded box of w × h (radius r): near the edge, within `band`, each point takes the
   * backdrop from further inside, more so the closer it is to the edge, as a thick glass edge bends the light. Red is
   * the x shift, green the y shift (128: none).
   */
  function lensMap(w, h, r, band) {
    var k = Math.min(1, 480 / w), cw = Math.max(8, Math.round(w * k)), ch = Math.max(8, Math.round(h * k));
    var canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    var g = canvas.getContext('2d'), out = g.createImageData(cw, ch), d = out.data;
    var hw = w / 2, hh = h / 2, rr = Math.min(r, hw, hh);
    for (var y = 0; y < ch; y++) {
      for (var x = 0; x < cw; x++) {
        var px = (x + 0.5) / k - hw, py = (y + 0.5) / k - hh;
        var qx = Math.abs(px) - (hw - rr), qy = Math.abs(py) - (hh - rr), nx, ny;
        var inside = Math.min(Math.max(qx, qy), 0), outside = Math.sqrt(Math.max(qx, 0) * Math.max(qx, 0) + Math.max(qy, 0) * Math.max(qy, 0));
        var depth = -(outside + inside - rr);   // distance to the edge, inside
        if (qx > 0 && qy > 0) { var len = Math.sqrt(qx * qx + qy * qy) || 1; nx = qx / len; ny = qy / len; }
        else if (qx > qy) { nx = 1; ny = 0; } else { nx = 0; ny = 1; }
        if (px < 0) nx = -nx;
        if (py < 0) ny = -ny;
        var mag = depth > 0 && depth < band ? Math.pow(1 - depth / band, 2) : 0;
        var o = (y * cw + x) * 4;
        d[o] = Math.round(128 - nx * mag * 127);
        d[o + 1] = Math.round(128 - ny * mag * 127);
        d[o + 2] = 128;
        d[o + 3] = 255;
      }
    }
    g.putImageData(out, 0, 0);
    return canvas.toDataURL('image/png');
  }

  function lensFilter(id) {
    var f = document.createElementNS(SVGNS, 'filter');
    f.setAttribute('id', id);
    f.setAttribute('filterUnits', 'userSpaceOnUse');
    f.setAttribute('primitiveUnits', 'userSpaceOnUse');
    f.setAttribute('color-interpolation-filters', 'sRGB');
    f.setAttribute('x', '0');
    f.setAttribute('y', '0');
    var map = document.createElementNS(SVGNS, 'feImage');
    map.setAttribute('x', '0');
    map.setAttribute('y', '0');
    map.setAttribute('preserveAspectRatio', 'none');
    map.setAttribute('result', 'map');
    var shift = document.createElementNS(SVGNS, 'feDisplacementMap');
    shift.setAttribute('in', 'SourceGraphic');
    shift.setAttribute('in2', 'map');
    shift.setAttribute('xChannelSelector', 'R');
    shift.setAttribute('yChannelSelector', 'G');
    f.appendChild(map);
    f.appendChild(shift);
    defs.appendChild(f);
    var size = '';
    return function (w, h, r, band, strength) {
      var key = [w, h, r, band, strength].join('x');
      if (!w || !h || key === size) return;
      size = key;
      f.setAttribute('width', String(w));
      f.setAttribute('height', String(h));
      map.setAttribute('width', String(w));
      map.setAttribute('height', String(h));
      map.setAttribute('href', lensMap(w, h, r, band));
      map.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', map.getAttribute('href'));
      shift.setAttribute('scale', String(strength));
    };
  }

  if (skin !== 'bloom') {
    var shelfLens = lensFilter('fmtv-lens-shelf'), roundLens = lensFilter('fmtv-lens-round');
    roundLens(68, 68, 34, 16, 18);
    var platter = document.getElementById('platter');
    var fitShelf = function () {
      var w = platter.offsetWidth, h = platter.offsetHeight;
      var radius = skin === 'lens' ? h / 2 : 64;
      shelfLens(w, h, radius, Math.round(h * 0.32), skin === 'lens' ? 46 : 30);
    };
    // The shelf's size follows the number of apps (home.js renderShelf): a new map for each new size.
    new MutationObserver(fitShelf).observe(platter, {attributes: true, attributeFilter: ['style']});
    fitShelf();
  }

  applyPalette(DEFAULT_SEED);
})();
