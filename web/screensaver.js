"use strict";

/* =========================================================================
   ASCII Animals Screensaver
   Adapted from "ASCII Animals New Tab" by Pawan-webdeveloper (MIT):
   https://github.com/Pawan-webdeveloper/Ascii-Animals-extension

   Animals are procedural shapes sampled onto a coarse cell grid. Solid parts
   become tinted square cells, wispy parts (tentacles, antennae, trails)
   become monospace glyphs.

   The page runs in one of two modes, chosen by the launcher (or by
   ?mode=saver in a browser):
   - "saver":    fullscreen animals and a big clock, no UI at all.
   - "settings": the same scene, plus the animal picker and settings panel.
   ========================================================================= */

// ---------- small math helpers ----------

const TAU = Math.PI * 2;
const sq = (x) => x * x;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const ell = (u, v, cu, cv, ru, rv) => sq((u - cu) / ru) + sq((v - cv) / rv);
const angleDiff = (a, b) => {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};

function hash2(i, j, s) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function vnoise(x, y, s) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const sx = xf * xf * (3 - 2 * xf);
  const sy = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, s);
  const b = hash2(xi + 1, yi, s);
  const c = hash2(xi, yi + 1, s);
  const d = hash2(xi + 1, yi + 1, s);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sy);
}

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  const ex = px - (ax + dx * t);
  const ey = py - (ay + dy * t);
  return Math.sqrt(ex * ex + ey * ey);
}
const hypot2 = (x, y) => Math.sqrt(x * x + y * y);

// ---------- sampler output (reused to avoid allocations) ----------

const out = { r: 0, g: 0, b: 0, a: 1, ch: null, shine: 0 };

function hit(c, a = 1, shine = 0, k = 1) {
  out.r = c[0] * k;
  out.g = c[1] * k;
  out.b = c[2] * k;
  out.a = a;
  out.ch = null;
  out.shine = shine;
  return true;
}

function glyph(chars, c, a = 1, k = 1) {
  out.r = c[0] * k;
  out.g = c[1] * k;
  out.b = c[2] * k;
  out.a = a;
  out.ch = chars;
  out.shine = 0;
  return true;
}

// mixed colours straight into `out`, without building an intermediate array
function hitMix(c1, c2, t, a = 1, shine = 0, k = 1) {
  out.r = lerp(c1[0], c2[0], t) * k;
  out.g = lerp(c1[1], c2[1], t) * k;
  out.b = lerp(c1[2], c2[2], t) * k;
  out.a = a;
  out.ch = null;
  out.shine = shine;
  return true;
}

function glyphMix(chars, c1, c2, t, a = 1, k = 1) {
  out.r = lerp(c1[0], c2[0], t) * k;
  out.g = lerp(c1[1], c2[1], t) * k;
  out.b = lerp(c1[2], c2[2], t) * k;
  out.a = a;
  out.ch = chars;
  out.shine = 0;
  return true;
}

const mix = (c1, c2, t) => [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
const mixInto = (o, c1, c2, t) => {
  o[0] = lerp(c1[0], c2[0], t);
  o[1] = lerp(c1[1], c2[1], t);
  o[2] = lerp(c1[2], c2[2], t);
  return o;
};
const WHITE = [240, 244, 255];
const KOI_EYE = [26, 26, 34];
const FROG_PUPIL = [20, 26, 22];
const FLY_BODY = [70, 72, 84];
const FLY_WING = [210, 220, 236];
const CRANE_BEAK = [224, 210, 150];
const CRANE_LEG = [150, 150, 160];
const SHOAL_DARK = [16, 18, 28];
const DROPLET = [120, 200, 230];
const SPARK_CHARS_A = ["·", "*", "."];
const SPARK_CHARS_B = ["·", "°", "*"];
const SPARK_CHARS_C = ["·", "°", "'"];
const SPARK_CHARS_D = ["'", "°", ".", "o"];
const SPARK_CHARS_E = ["'", ".", "°"];
const FLAME_CHARS = ["^", "*", "'"];
const EMBER_CHARS = ["*", "·", "'"];

/* =========================================================================
   Animals
   Each sampler works in sprite units: +u points the way the animal faces,
   v is lateral. `prep` runs once per frame per animal.
   ========================================================================= */

const ANIMALS = [
  {
    id: "butterflies",
    label: "Butterfly",
    swatch: [96, 160, 255],
    scale: 1.36,
    radius: 13,
    noBokeh: true,
    count: 8,
    speed: 2.4,
    turn: 1.5,
    phaseRate: 4.6,
    mode: "flow",
    direction: 30,
    spread: 0.35,
    trail: { chars: ".·'", color: [150, 190, 255], life: 1.4, at: [[-4, 0]] },
    variants: [
      { kind: 0, wing: [40, 118, 255], glow: [150, 226, 255], deep: [30, 62, 214], rim: [16, 16, 44], spot: [236, 246, 255], body: [44, 44, 76], fur: [70, 76, 120], eye: [20, 20, 40], tip: [120, 130, 190] },
      { kind: 1, wing: [246, 104, 26], glow: [255, 176, 62], deep: [206, 66, 22], rim: [26, 12, 20], spot: [255, 250, 240], body: [34, 20, 30], fur: [60, 40, 52], eye: [16, 8, 12], tip: [80, 50, 60] },
      { kind: 2, tail: true, wing: [255, 206, 62], glow: [255, 240, 156], deep: [236, 158, 40], rim: [24, 18, 26], spot: [255, 250, 220], dust: [70, 130, 255], eyespot: [255, 96, 52], body: [40, 30, 26], fur: [214, 170, 80], eye: [18, 12, 12], tip: [70, 50, 40] },
      { kind: 4, wing: [168, 92, 255], glow: [226, 178, 255], deep: [84, 40, 168], rim: [44, 24, 44], spot: [255, 244, 250], eyespot: [255, 150, 62], body: [66, 44, 64], fur: [104, 74, 100], eye: [24, 14, 26], tip: [255, 170, 90] },
      { kind: 3, tail: true, wing: [24, 214, 196], glow: [110, 246, 218], deep: [30, 118, 92], rim: [10, 30, 34], spot: [236, 255, 246], eyespot: [255, 120, 80], body: [20, 40, 40], fur: [40, 90, 78], eye: [8, 16, 16], tip: [60, 120, 110] },
    ],
    prep(e, sway, t) {
      e.sheen = clamp(1.5 * vnoise(t * 0.5, 3, e.seed) - 0.25, 0, 1);
      if (e.perch) {
        // resting on a flower: the wings open and close, slowly
        const c = 0.5 + 0.5 * Math.cos(t * 1.3 + e.seed);
        e.f = 0.34 + 0.66 * c;
        return;
      }
      // flutter, then glide with the wings held open for a moment
      const glide = clamp(vnoise(t * 0.35, e.seed * 0.01, e.seed) * 2.2 - 1.05, 0, 1);
      const c = 0.5 + 0.5 * Math.cos(e.phase);
      e.f = lerp(0.36 + 0.64 * Math.pow(c, 0.7), 0.96, glide);
      e.speedMod = 0.75 + 0.35 * c;
    },
    wobble(e, t) {
      return 0.5 * Math.sin(t * 0.9 + e.seed * 5) + 0.2 * Math.sin(t * 2.1 + e.seed);
    },
    sample(e) {
      return butterflyShape(e, e.pal, SCRATCH_F[0], SCRATCH_F[1]);
    },
    // tap: a flower grows up to there; once it is open, the nearest butterflies come to rest on it
    onTap(x, y, t) {
      const free = liveAnimals().filter((e) => !e.flower);
      free.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
      // a petal colour that stands apart from the first visitor's wings
      const wing = free.length ? free[0].pal.wing : WHITE;
      const dist = (c) => Math.hypot(c[0] - wing[0], c[1] - wing[1], c[2] - wing[2]);
      const c = FLOWER_COLOURS.slice().sort((a, b) => dist(b) - dist(a))[(Math.random() * 2) | 0];
      const fl = { x, y, born: t, life: rand(19, 23), c, dim: mix(c, BG, 0.45), lit: mix(c, WHITE, 0.4), seed: (Math.random() * 1e6) | 0, spin: rand(0, TAU), bend: rand(-2.5, 2.5), leaves: [{ at: rand(0.2, 0.35), side: -1 }, { at: rand(0.45, 0.6), side: 1 }, { at: rand(0.7, 0.8), side: -1 }] };
      flowers.push(fl);
      if (flowers.length > 3) flowers[0].life = Math.min(flowers[0].life, t - flowers[0].born + 1.6);
    },
    // nobody stirs while it grows: the nearest butterflies set off once it has bloomed
    tick(t) {
      for (const fl of flowers) {
        const age = t - fl.born;
        if (fl.called || age < flowerGrowTime(fl) + 0.9) continue;
        fl.called = true;
        if (age > fl.life - 5) continue; // already wilting
        const free = liveAnimals().filter((e) => !e.flower);
        free.sort((a, b) => Math.hypot(a.x - fl.x, a.y - fl.y) - Math.hypot(b.x - fl.x, b.y - fl.y));
        const want = Math.min(free.length, 1 + ((Math.random() * 2.2) | 0));
        for (let n = 0; n < want; n++) {
          const e = free[n];
          e.flower = fl;
          e.perch = null;
          e.spot = n === 0 ? [0, 0] : [rand(-1, 1) * 1.6, rand(-1, 1) * 1.6];
        }
      }
    },
    steer(e, t, dt) {
      const fl = e.flower;
      if (!fl) return false;
      const gone = t - fl.born > fl.life - 1.6;
      if (e.perch && (gone || t > e.perch.until)) {
        // off again, with a little hop up and away
        e.flower = null;
        e.perch = null;
        e.heading = rand(0, TAU);
        e.scared = 0.5;
        e.scareX = Math.cos(e.heading);
        e.scareY = Math.sin(e.heading);
        return false;
      }
      const k = scaleFor(e) * R.cell;
      const tx = fl.x + e.spot[0] * k;
      const ty = fl.y + e.spot[1] * k;
      if (e.perch) {
        // now and then a speck of pollen floats up
        if (Math.random() < dt * 1.2) spark(tx + rand(-2, 2) * k, ty + rand(-2, 2) * k, { vy: -rand(6, 12) * R.dpr, wob: 6 * R.dpr, life: rand(1.6, 2.6), ch: pick(SPARK_CHARS_A), c: FLOWER_HEART, a: 0.8 });
        e.x = lerp(e.x, tx, Math.min(1, dt * 4));
        e.y = lerp(e.y, ty, Math.min(1, dt * 4));
        e.heading += angleDiff(e.perch.heading, e.heading) * Math.min(1, dt * 3);
        return HELD;
      }
      if (gone) {
        e.flower = null;
        return false;
      }
      const dx = tx - e.x;
      const dy = ty - e.y;
      const d = hypot2(dx, dy) || 1;
      if (d < 0.6 * k) {
        e.perch = { until: t + rand(5, 9), heading: e.heading + rand(-0.5, 0.5) };
        return HELD;
      }
      // flutter over on a gentle curve, then settle, slowing down
      const ang = Math.atan2(dy, dx);
      e.heading += clamp(angleDiff(ang, e.heading), -3 * dt, 3 * dt);
      const v = clamp(d * 0.9, 1.2 * k, 9 * k) * dt;
      const along = d < 6 * k ? ang : e.heading;
      e.x += Math.cos(along) * Math.min(v, d);
      e.y += Math.sin(along) * Math.min(v, d);
      return HELD;
    },
    under(t) {
      for (let q = flowers.length - 1; q >= 0; q--) {
        const fl = flowers[q];
        const age = t - fl.born;
        if (age > fl.life) {
          flowers.splice(q, 1);
          continue;
        }
        drawFlower(fl, age);
      }
    },
    reset() {
      flowers.length = 0;
    },
  },
  {
    id: "koi",
    label: "Koi",
    swatch: [244, 196, 44],
    scale: 1.3,
    radius: 18,
    noBokeh: true,
    count: 8,
    speed: 2.5,
    turn: 0.75,
    phaseRate: 3.2,
    mode: "wander",
    feeds: true,
    retarget: [3, 7],
    direction: 0,
    spread: 0.9,
    trail: { chars: "~-~", color: [150, 175, 210], life: 2, at: [[-12, 0]] },
    variants: [
      // kohaku, sanke, tancho, yamabuki, orenji, asagi
      { base: [246, 242, 236], shade: [150, 168, 190], patch: [228, 48, 30], thr: 0.45 },
      { base: [246, 244, 240], shade: [150, 168, 190], patch: [222, 52, 34], thr: 0.5, dark: [22, 24, 34] },
      { base: [250, 248, 246], shade: [158, 176, 198], patch: [232, 34, 32], thr: 2, crown: true },
      { base: [255, 200, 58], shade: [178, 104, 24], patch: [255, 222, 112], thr: 0.6, metal: true },
      { base: [255, 122, 34], shade: [156, 48, 20], patch: [255, 160, 70], thr: 0.6, metal: true },
      { base: [112, 146, 188], shade: [226, 96, 46], patch: [84, 116, 164], thr: 0.55, net: true },
    ],
    prep(e, sway, t) {
      const st = scenes.find((s) => s.id === "koi" && s.dap);
      const l = st ? 0.22 + 0.78 * dappleAt(st, e.x / R.cell, e.y / R.cell) : 0.7;
      e.sun = e.sun === undefined ? l : e.sun + (l - e.sun) * 0.06;
      e.time = t;
      if (!e.fin) e.fin = mix(e.pal.base, WHITE, 0.4);
      e.amp = 1.1 * (0.4 + sway);
      e.finPhase = Math.sin(t * 2.4 + e.seed);
      e.gulp = e.gulpAt !== undefined && t - e.gulpAt < 0.5 ? Math.sin(((t - e.gulpAt) / 0.5) * Math.PI) : 0;
    },
    sample(e) {
      return koiShape(e, e.pal, SCRATCH_F[0], SCRATCH_F[1]) ? shine(e, SCRATCH_F[0], SCRATCH_F[1], 0.7) : false;
    },
    tick(t) {
      // a koi that just ate swallows with a little bubble
      for (const e of liveAnimals()) {
        if (e.ateAt !== undefined && e.ateAt > (e.gulpAt ?? -1)) {
          e.gulpAt = e.ateAt;
          const p = spritePoint(e, 6.5, 0);
          spark(p.x, p.y, { vy: -rand(6, 10) * R.dpr, wob: 4 * R.dpr, life: 1.4, ch: "o°·", c: [190, 214, 240], a: 0.75 });
        }
      }
    },
  },
  {
    id: "jellyfish",
    label: "Jellyfish",
    swatch: [232, 56, 182],
    scale: 1.4,
    radius: 24,
    extent: 13,
    noBokeh: true,
    zRange: [0.35, 1],
    count: 7,
    speed: 2.6,
    turn: 0.5,
    phaseRate: 2.1,
    mode: "flow",
    direction: 0,
    spread: 0.12,
    trail: { chars: "°.o", color: [220, 120, 210], life: 1.6, at: [[-15, -2], [-15, 2]] },
    variants: [
      // sea nettles in amber, rose and violet; moon jellies
      { bell: [255, 150, 60], stripe: [206, 58, 34], core: [255, 236, 160], edge: [255, 206, 130], arm: [214, 60, 50], lace: [255, 226, 206] },
      { bell: [255, 120, 176], stripe: [190, 34, 120], core: [255, 220, 226], edge: [255, 190, 220], arm: [226, 60, 140], lace: [255, 214, 236] },
      { kind: 1, bell: [92, 150, 255], core: [206, 226, 255], edge: [176, 214, 255], arm: [110, 160, 255], lace: [214, 232, 255] },
      { bell: [186, 140, 255], stripe: [98, 44, 206], core: [244, 226, 255], edge: [220, 196, 255], arm: [130, 70, 236], lace: [236, 220, 255] },
    ],
    prep(e, sway, t) {
      const c = Math.pow(Math.max(0, Math.sin(e.phase)), 2);
      e.c = c;
      e.Rw = 5.4 * (1 - 0.2 * c);
      e.H = (e.pal.kind ? 4 : 5.6) * (1 + 0.18 * c);
      e.speedMod = 0.3 + 1.3 * c;
      // lit up by a passing wave of light: a quick flash, then a long soft afterglow
      const g = e.litAt === undefined ? 99 : t - e.litAt;
      e.glow = g < 0.25 ? g / 0.25 : Math.exp(-(g - 0.25) / 1.6);
      if (e.glow < 0.01) e.glow = 0;
      if (e.glow > 0) e.speedMod += 0.6 * e.glow;
    },
    wobble(e, t) {
      return 0.18 * Math.sin(t * 0.35 + e.seed * 3);
    },
    sample(e) {
      return jellyShape(e, e.pal, SCRATCH_F[0], SCRATCH_F[1]);
    },
    // tap: a ring of light spreads through the water; each jellyfish it
    // touches lights up and gives a strong pulse, then glows on softly
    onTap(x, y, t) {
      jellyWaves.push({ x, y, born: t, lit: new Set() });
      if (jellyWaves.length > 3) jellyWaves.shift();
      for (let q = 0; q < 10; q++) {
        const a = rand(0, TAU);
        const sp = rand(10, 34) * R.dpr;
        spark(x, y, { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(1.2, 2.2), ch: pick(SPARK_CHARS_B), c: JELLY_LIGHT, a: 0.85, drag: 0.4 });
      }
    },
    tick(t) {
      const speed = 190 * R.dpr;
      for (let q = jellyWaves.length - 1; q >= 0; q--) {
        const w = jellyWaves[q];
        const r = (t - w.born) * speed;
        if (r > hypot2(R.W, R.H) + 200) {
          jellyWaves.splice(q, 1);
          continue;
        }
        for (const e of liveAnimals()) {
          if (w.lit.has(e) || hypot2(e.x - w.x, e.y - w.y) > r) continue;
          w.lit.add(e);
          e.litAt = t;
          // a fresh, strong contraction
          e.phase = Math.floor(e.phase / TAU) * TAU + TAU + 0.15;
          const k = scaleFor(e) * R.cell;
          for (let n = 0; n < 5; n++) spark(e.x + rand(-5, 5) * k, e.y + rand(-5, 5) * k, { vy: -rand(4, 10) * R.dpr, wob: 5 * R.dpr, life: rand(1.4, 2.4), ch: pick(SPARK_CHARS_B), c: mix(e.pal.core, WHITE, 0.4), a: 0.8 });
        }
      }
    },
    over(t) {
      // the wave itself: a band of light with a sparkling crest, fading as it travels
      for (const w of jellyWaves) {
        const age = t - w.born;
        const r = age * 190 * R.dpr;
        const a = Math.exp(-age / 2);
        if (a < 0.02) continue;
        fxRing(w.x, w.y, r, 3.2, JELLY_DEEP, 0.55 * a);
        fxRing(w.x, w.y, r, 0.8, JELLY_LIGHT, 0.75 * a);
        fxRing(w.x, w.y, r * 0.72, 1.6, JELLY_DEEP, 0.3 * a);
        const n = Math.max(12, Math.ceil((TAU * r) / (R.px * 3)));
        for (let q = 0; q < n; q++) {
          const ang = (q / n) * TAU + w.born;
          const tw = 0.5 + 0.5 * Math.sin(q * 1.7 + age * 5);
          if (tw > 0.35) glyphCell(((w.x + Math.cos(ang) * r) / R.cell) | 0, ((w.y + Math.sin(ang) * r) / R.cell) | 0, tw > 0.8 ? "*" : "·", JELLY_LIGHT, a * tw, true);
        }
      }
    },
    reset() {
      jellyWaves.length = 0;
    },
  },
  {
    id: "dragonflies",
    label: "Dragonfly",
    swatch: [60, 214, 150],
    scale: 1.36,
    radius: 13,
    noBokeh: true,
    zRange: [0.45, 1],
    count: 7,
    speed: 3.4,
    turn: 2.2,
    phaseRate: 22,
    mode: "wander",
    retarget: [2.2, 5],
    direction: 60,
    spread: 0.55,
    trail: { chars: ".·", color: [140, 230, 190], life: 1.1, at: [[-9, 0]] },
    variants: [
      // emperor, scarlet darter, golden-ringed, chaser, demoiselle violet
      { stout: 1, back: true, eye: [96, 214, 226], eye2: [40, 120, 90], face: [150, 220, 110], thorax: [92, 190, 84], stripe: [40, 92, 60], body: [48, 156, 255], tail: [40, 96, 226], line: [14, 26, 52], vein: [40, 60, 80], glass: [206, 240, 246], mark: [90, 60, 40] },
      { stout: 1.12, eye: [214, 60, 60], eye2: [110, 20, 40], face: [255, 90, 70], thorax: [206, 48, 44], stripe: [255, 140, 90], body: [255, 66, 48], tail: [214, 30, 44], line: [120, 14, 30], vein: [110, 40, 40], glass: [255, 232, 220], mark: [240, 120, 60], amber: [255, 170, 60] },
      { stout: 1, rings: true, eye: [96, 236, 150], eye2: [20, 120, 90], face: [255, 226, 90], thorax: [70, 60, 64], stripe: [255, 214, 54], body: [70, 60, 64], tail: [70, 60, 64], line: [78, 66, 74], vein: [60, 56, 50], glass: [240, 244, 226], mark: [30, 26, 30] },
      { stout: 1.45, eye: [120, 84, 70], eye2: [60, 40, 44], face: [150, 110, 80], thorax: [120, 92, 74], stripe: [190, 214, 236], body: [150, 190, 236], tail: [70, 100, 150], line: [96, 134, 184], vein: [60, 66, 80], glass: [226, 236, 246], mark: [30, 30, 40], amber: [120, 66, 40] },
      { stout: 0.95, back: true, eye: [196, 150, 255], eye2: [84, 50, 170], face: [150, 110, 240], thorax: [120, 76, 226], stripe: [206, 170, 255], body: [170, 110, 255], tail: [96, 60, 214], line: [44, 26, 104], vein: [70, 56, 120], glass: [234, 222, 255], mark: [60, 40, 110] },
    ],
    prep(e, sway, t) {
      e.beat = Math.sin(e.phase);
      if (e.visit) return;
      // long hovers, then a smooth dash somewhere else
      const dart = 0.5 + 0.5 * Math.sin(t * 0.7 + e.seed * 9);
      e.speedMod = 0.06 + 1.5 * Math.pow(dart, 3);
      if (e.dashUntil > t) e.speedMod = Math.max(e.speedMod, 1.7);
    },
    sample(e) {
      return dragonflyShape(e, e.pal, SCRATCH_F[0], SCRATCH_F[1]);
    },
    // tap: the nearest ones come over to look, hovering in a ring around the spot
    onTap(x, y, t) {
      const spot = { x, y, born: t, until: t + rand(5.5, 7) };
      dragonSpots.push(spot);
      if (dragonSpots.length > 2) dragonSpots.shift();
      const free = liveAnimals().filter((e) => !e.visit);
      free.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
      const n = Math.min(free.length, 3 + ((Math.random() * 2) | 0));
      const a0 = rand(0, TAU);
      for (let q = 0; q < n; q++) {
        const e = free[q];
        e.visit = { spot, ang: a0 + (q / n) * TAU + rand(-0.3, 0.3), r: rand(11, 14), bob: rand(0, TAU), until: spot.until + rand(-0.8, 0.8) };
      }
      addRipple(x, y, { dur: 1.1, maxR: 3, chars: "°", color: [170, 230, 220] });
    },
    steer(e, t, dt) {
      const vi = e.visit;
      if (!vi) return false;
      if (t > vi.until) {
        // done looking: dash away
        e.visit = null;
        e.heading = vi.ang + rand(-0.5, 0.5);
        e.target = e.heading;
        e.retargetAt = t + rand(1.5, 3);
        e.dashUntil = t + rand(1, 1.6);
        return false;
      }
      const k = scaleFor(e) * R.cell;
      const sp = vi.spot;
      const ang = vi.ang + Math.sin(t * 0.4 + vi.bob) * 0.25;
      const r = vi.r * k + Math.sin(t * 1.3 + vi.bob) * 0.6 * k;
      const tx = sp.x + Math.cos(ang) * r;
      const ty = sp.y + Math.sin(ang) * r + Math.sin(t * 2.1 + vi.bob) * 0.5 * k;
      const dx = tx - e.x;
      const dy = ty - e.y;
      const d = hypot2(dx, dy) || 1;
      // a quick dash in, then hover in place, facing the spot
      const v = clamp(d * 2.2, 0.5 * k, 26 * k) * dt;
      e.x += (dx / d) * Math.min(v, d);
      e.y += (dy / d) * Math.min(v, d);
      const face = d > 3 * k ? Math.atan2(dy, dx) : Math.atan2(sp.y - e.y, sp.x - e.x);
      e.heading += angleDiff(face, e.heading) * Math.min(1, dt * 5);
      return HELD;
    },
    over(t) {
      // a blade of grass bends under a dewdrop, glinting while they look at it
      for (let q = dragonSpots.length - 1; q >= 0; q--) {
        const s = dragonSpots[q];
        const age = t - s.born;
        const left = s.until - t;
        if (left < -1) {
          dragonSpots.splice(q, 1);
          continue;
        }
        const a = Math.min(1, age * 3) * clamp(left + 1, 0, 1);
        const grow = 1 - Math.pow(1 - clamp(age / 0.8, 0, 1), 3);
        const S = settings.size;
        const sway = Math.sin(age * 1.6) * 0.35 * Math.exp(-age * 0.15);
        // the blade, arching over to the drop
        let px = s.x - 5.5 * R.px * S;
        let py = s.y + 11 * R.px * S;
        for (let k = 1; k <= 12; k++) {
          const p = (k / 12) * grow;
          const x = s.x + (-5.5 * Math.pow(1 - p, 1.7) + sway * p) * R.px * S;
          const y = s.y + (11 * Math.pow(1 - p, 1.15) - 1.5 + 1.1 * p * p) * R.px * S;
          fxSeg(px, py, x, y, 0.5 * S * (1.15 - p), REED_LIT, a * (0.35 + 0.65 * p), false);
          px = x;
          py = y;
        }
        if (grow < 0.7) continue;
        const pop = clamp((age - 0.45) * 3, 0, 1);
        const glint = 0.5 + 0.5 * Math.sin(age * 3.2);
        fxGlow(px, py + 1.2 * R.px * S, 5, DROPLET, a * (0.14 + 0.16 * glint));
        fxSprite(px, py + 1.2 * R.px * S, 2.4, (u, v) => {
          // a teardrop, dark at the top, catching the light below
          const w = v < 0 ? 1.45 * (1 + v / 2.1) : 1.45;
          const d = v < 0 ? Math.abs(u) / Math.max(0.05, w) : hypot2(u, v) / 1.45;
          if (d > 1) return false;
          if (ell(u, v, -0.5, -0.15, 0.36, 0.42) < 1) return hit(WHITE);
          return hitMix(DROPLET_DEEP, DROPLET, clamp(0.3 + v * 0.45 + glint * 0.3, 0, 1), 0.95);
        }, a, true, S * pop);
        if (glint > 0.9) for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2.4], [0, -2.4]]) glyphCell(((px + dx * R.px) / R.cell) | 0, ((py + (1.2 + dy) * R.px) / R.cell) | 0, "·", WHITE, a, true);
      }
    },
    reset() {
      dragonSpots.length = 0;
    },
  },
  {
    id: "frogs",
    label: "Frog",
    swatch: [110, 196, 86],
    scale: 1.62,
    radius: 15,
    zRange: [0.6, 1],
    noBokeh: true,
    count: 6,
    speed: 2.2,
    turn: 1.3,
    phaseRate: 1.7,
    mode: "wander",
    retarget: [3, 7],
    direction: 0,
    spread: 1,
    trail: { chars: "o°.", color: [120, 190, 150], life: 1.8, at: [[-7, 0]] },
    variants: [
      // red-eyed tree frog, blue dart frog, bumblebee dart frog, strawberry, leopard frog
      { skin: [92, 214, 62], flank: [56, 120, 236], limb: [80, 190, 66], dark: [20, 80, 40], belly: [214, 250, 150], lid: [96, 200, 70], eye: [240, 34, 40], toe: [255, 138, 40] },
      { kind: 1, skin: [40, 132, 255], flank: [26, 84, 210], limb: [22, 60, 190], dark: [8, 14, 44], belly: [120, 200, 255], lid: [36, 110, 236], eye: [30, 40, 70], toe: [24, 70, 200] },
      { kind: 2, skin: [255, 210, 36], flank: [240, 176, 24], limb: [240, 186, 32], dark: [20, 18, 24], belly: [255, 240, 130], lid: [230, 176, 30], eye: [40, 34, 30], toe: [60, 54, 50] },
      { skin: [244, 64, 44], flank: [200, 36, 60], limb: [52, 92, 210], dark: [70, 10, 30], belly: [255, 150, 110], lid: [220, 50, 44], eye: [30, 24, 40], toe: [40, 70, 180] },
      { kind: 3, skin: [150, 178, 78], flank: [110, 140, 70], limb: [130, 160, 72], dark: [54, 62, 34], belly: [226, 232, 160], lid: [160, 186, 90], eye: [244, 200, 90], toe: [170, 180, 110] },
    ],
    prep(e, sway, t) {
      // a slow breaststroke: legs drawn in, a kick, then a long glide
      const c = (e.phase / TAU) % 1;
      const kick = c < 0.18 ? c / 0.18 : c < 0.3 ? 1 : Math.max(0, 1 - (c - 0.3) / 0.5);
      e.ext = kick;
      e.blink = Math.sin(t * 0.9 + e.seed) > 0.985 ? 1 : 0;
      e.breath = Math.sin(t * 2.6 + e.seed);
      e.speedMod = c < 0.3 ? 0.4 + 1.8 * kick : 0.25 + 1.6 * Math.max(0, 1 - (c - 0.3) / 0.6);
      const g = e.gulpAt === undefined ? 9 : t - e.gulpAt;
      e.gulp = g < 0.6 ? Math.sin((g / 0.6) * Math.PI) : 0;
      if (e.hunt && e.hunt.stage === "tongue") e.ext = 0;
    },
    sample(e) {
      return frogShape(e, e.pal, SCRATCH_F[0], SCRATCH_F[1]);
    },
    // tap: a fly appears; the nearest frog swims up and snaps it with its tongue
    onTap(x, y, t) {
      const fly = { x, y, bx: x, by: y, born: t, ph: rand(0, TAU), hunter: null, caught: false, gone: false };
      frogFlies.push(fly);
      if (frogFlies.length > 4) frogFlies.shift().gone = true;
      const e = nearestAnimal(x, y, (o) => !o.hunt);
      if (e) {
        e.hunt = { fly, stage: "approach", t0: t };
        fly.hunter = e;
      }
      addRipple(x, y, { dur: 0.8, maxR: 2.5, chars: "·", color: [200, 220, 200] });
    },
    tick(t, dt) {
      for (let q = frogFlies.length - 1; q >= 0; q--) {
        const f = frogFlies[q];
        const age = t - f.born;
        if (f.gone || age > 14) {
          if (f.hunter && f.hunter.hunt && f.hunter.hunt.fly === f) f.hunter.hunt = null;
          frogFlies.splice(q, 1);
          continue;
        }
        if (f.caught) continue;
        // buzzing about in little loops; it wanders off if nobody catches it
        const drift = age > 10 ? (age - 10) * 30 * R.dpr : 0;
        f.x = f.bx + Math.cos(age * 5.3 + f.ph) * 1.4 * R.px + Math.sin(age * 8.1) * 0.5 * R.px + drift;
        f.y = f.by + Math.sin(age * 4.1 + f.ph) * 1.0 * R.px - drift * 0.6;
      }
    },
    steer(e, t, dt) {
      const h = e.hunt;
      if (!h) return false;
      const f = h.fly;
      if (f.gone) {
        e.hunt = null;
        return false;
      }
      const mouth = spritePoint(e, 4.8, 0, FROG_PT);
      const dx = f.x - mouth.x;
      const dy = f.y - mouth.y;
      const d = hypot2(dx, dy) || 1;
      const k = scaleFor(e) * R.cell;
      const aim = Math.atan2(f.y - e.y, f.x - e.x);
      if (h.stage === "approach") {
        if (d < 10 * k && Math.abs(angleDiff(aim, e.heading)) < 0.45) {
          h.stage = "tongue";
          h.t0 = t;
          return HELD;
        }
        STEER.dx = Math.cos(aim);
        STEER.dy = Math.sin(aim);
        STEER.boost = d < 18 * k ? 0.7 : 1.5;
        STEER.turn = 3;
        STEER.crowd = 0.3;
        return true;
      }
      // tongue out, then back with the fly, then a happy gulp
      e.heading += angleDiff(aim, e.heading) * Math.min(1, dt * 8);
      const p = t - h.t0;
      h.mx = mouth.x;
      h.my = mouth.y;
      if (p < FROG_OUT) {
        // the tip chases the fly as it buzzes
        const q = p / FROG_OUT;
        h.tx = mouth.x + dx * q;
        h.ty = mouth.y + dy * q;
      } else {
        if (!f.caught) {
          f.caught = true;
          h.ox = dx;
          h.oy = dy;
        }
        const q = Math.max(0, 1 - (p - FROG_OUT) / FROG_BACK);
        const back = q * q * (3 - 2 * q);
        h.tx = mouth.x + h.ox * back;
        h.ty = mouth.y + h.oy * back;
        f.x = h.tx;
        f.y = h.ty;
        if (p > FROG_OUT + FROG_BACK) {
          f.gone = true;
          e.gulpAt = t;
          e.hunt = null;
          const top = spritePoint(e, 2, 0, FROG_PT);
          heartPop(top.x, top.y - 4 * k);
        }
      }
      return HELD;
    },
    over(t) {
      const S = settings.size;
      for (const f of frogFlies) {
        if (f.gone) continue;
        const flap = Math.sin(t * 60);
        fxGlow(f.x, f.y, 3.2, FLY_WING, 0.12);
        fxSprite(f.x, f.y, 2.6, (u, v) => {
          if (ell(u, v, 0.55, -0.1, 0.42, 0.4) < 1) return hit(FLY_EYE);
          if (ell(u, v, -0.15, 0.1, 0.85, 0.62) < 1) return hit(FLY_BODY);
          const w = v + 0.75 + 0.35 * flap;
          if (ell(Math.abs(u + 0.1) - 1.15, w, 0, 0, 0.95, 0.55) < 1) return hit(FLY_WING, 0.6);
          return false;
        }, 1, true, S);
      }
      // tongues: pink, with a round sticky tip
      for (const e of liveAnimals()) {
        const h = e.hunt;
        if (!h || h.stage !== "tongue" || h.tx === undefined) continue;
        fxSeg(h.mx, h.my, h.tx, h.ty, 0.62 * S, FROG_TONGUE, 1, true, 0.42 * S);
        fxSeg(h.tx, h.ty, h.tx, h.ty, 0.95 * S, FROG_TONGUE, 1);
        fxSeg(h.tx - 0.2 * R.px, h.ty - 0.25 * R.px, h.tx - 0.2 * R.px, h.ty - 0.25 * R.px, 0.35 * S, FROG_TONGUE_HI, 1);
      }
    },
    reset() {
      frogFlies.length = 0;
    },
  },
  {
    id: "cranes",
    label: "Crane",
    swatch: [214, 220, 238],
    scale: 1.34,
    radius: 18,
    noBokeh: true,
    zRange: [0.35, 1],
    count: 6,
    speed: 4.2,
    turn: 0.45,
    phaseRate: 1.9,
    mode: "flow",
    direction: 315,
    spread: 0.14,
    trail: { chars: "'`.", color: [190, 200, 225], life: 1.3, at: [[-9, 0]] },
    variants: [
      { white: [246, 246, 252], black: [30, 28, 42], grey: [176, 178, 206], crown: [240, 40, 46], warm: [255, 206, 190] },
      { white: [240, 242, 252], black: [34, 32, 48], grey: [168, 172, 202], crown: [232, 48, 50], warm: [255, 198, 186] },
    ],
    prep(e, sway, t) {
      // slow, deep wingbeats with long glides in between
      const g = vnoise(t * 0.22, 3.7, e.glideSeed ?? e.seed);
      const glide = clamp(g * 2.4 - 1.1, 0, 1);
      const c = Math.cos(e.phase);
      e.f = lerp(0.58 + 0.42 * c, 0.9, glide);
      e.span = 3 + 8 * e.f;
      e.open = 0.5 + 0.5 * e.f;
      e.shade = 0.8 + 0.22 * e.f;
      e.lag = Math.sin(e.phase) * (1 - glide);
      e.speedMod = 0.85 + 0.25 * c * (1 - glide);
    },
    wobble(e, t) {
      return 0.08 * Math.sin(t * 0.4 + e.seed * 2);
    },
    sample(e) {
      const u = SCRATCH_F[0];
      const v = SCRATCH_F[1];
      const av = v < 0 ? -v : v;
      const P = e.pal;
      // a pale beak, a dark face under a red crown, a long graceful neck
      if (u > 9.6 && u < 12.2 && av < Math.max(0.42 * (1 - (u - 9.6) / 3.4), e.thin * 0.6)) return hit(CRANE_BEAK);
      if (ell(u, v, 9, 0, 1.15, 0.82) < 1) {
        if (ell(u, av, 9.35, 0.58, 0.28, 0.24) < 1) return hit(CRANE_BEAK);
        return ell(u, v, 8.9, 0, 0.72, 0.5) < 1 ? hit(P.crown, 1, 0, 1.1) : hit(P.black, 1, 0, 1.2);
      }
      if (u > 1.5 && u <= 8.6) {
        const w = 0.5 + 1.25 * Math.pow(clamp((5 - u) / 3.5, 0, 1), 2);
        if (av < Math.max(w, e.thin * 0.8)) return u > 4.6 - 1.4 * (av < 0.3 ? 0 : 1) && u < 8.2 ? hit(P.black, 1, 0, 1.2) : hit(P.white, 1, 0, av > w * 0.7 ? 0.86 : 1);
      }
      // a soft body, then the dark drooping plumes of the bustle
      const bd = ell(u, v, -0.6, 0, 4.2, 1.75);
      if (bd < 1) return hitMix(P.white, P.warm, v > 0.5 ? 0.55 : 0, 1, 0, bd > 0.7 ? 0.84 : bd < 0.3 ? 1.05 : 0.97);
      if (u < -3 && u > -7 && av < 1.5 * Math.sqrt(Math.max(0, 1 - sq((u + 4.2) / 2.8)))) return hit(P.black, 1, 0, Math.sin(v * 5) > 0.3 ? 1.45 : 1.05);
      if (u <= -6 && u > -12.4) {
        const w = Math.max(0.2, e.thin * 0.45);
        if (Math.abs(av - 0.45) < w) return hit(CRANE_LEG, 0.85, 0, 0.9);
        if (u < -11 && Math.abs(av - 0.45 - (-11 - u) * 0.3) < w) return hit(CRANE_LEG, 0.8, 0, 0.8);
      }
      // broad wings: white arms, black secondaries and long parted fingers
      if (av > 1 && av < 15.8 * e.open && u < 6 && u > -9) {
        const a = (av - 1.2) / e.open + 1.2;
        const k = featherWing(u + 1.3 * e.lag * sq(clamp((a - 3) / 11, 0, 1)), a, CRANE_WING);
        if (k) {
          const F = FEATHER;
          const lit = e.shade * (F.edge < 0.16 ? 0.72 : 1);
          if (k === 2) return F.p > 0.86 ? hit(P.grey, 1, 0, lit) : hitMix(P.white, P.warm, v > 0 ? 0.5 : 0, 1, 0, lit);
          if (F.p > 0.5 + 0.045 * Math.max(0, a - 2)) return hit(P.black, 1, 0, lit * (F.edge < 0.22 ? 0.9 : 1.6));
          if (F.edge < 0.14 && F.p > 0.3) return hit(P.grey, 1, 0, lit * 1.05);
          if (F.p > 0.74) return hit(P.grey, 1, 0, lit);
          return hitMix(P.white, P.warm, v > 0 ? 0.42 : 0, 1, 0, e.shade * (F.p < 0.14 ? 1.06 : Math.abs(F.p - 0.4) < 0.05 ? 0.85 : 0.97));
        }
      }
      return false;
    },
    // tap: the nearest crane takes the lead and the others fall in behind it in a V,
    // their wingbeats rippling down the line
    onTap(x, y, t) {
      const lead = nearestAnimal(x, y);
      if (!lead) return;
      const old = craneFlocks.find((f) => f.lead === lead || f.members.includes(lead));
      if (old) old.until = t;
      for (const f of craneFlocks) if (f.until > t) f.members = f.members.filter((m) => m !== lead);
      const others = liveAnimals().filter((e) => e !== lead && !craneFlocks.some((f) => f.until > t && (f.lead === e || f.members.includes(e))));
      others.sort((a, b) => Math.hypot(a.x - lead.x, a.y - lead.y) - Math.hypot(b.x - lead.x, b.y - lead.y));
      const flock = { lead, members: others.slice(0, 6), born: t, until: t + 16, dir: lead.heading, px: lead.x, py: lead.y, vx: 0, vy: 0 };
      flock.members.forEach((m, n) => {
        m.slot = n + 1;
        m.flock = flock;
        m.glideSeed = lead.seed;
      });
      lead.flock = flock;
      lead.slot = 0;
      lead.glideSeed = lead.seed;
      craneFlocks.push(flock);
      addRipple(x, y, { dur: 1.2, maxR: 4, chars: "·", color: [220, 226, 240] });
    },
    tick(t, dt) {
      for (let q = craneFlocks.length - 1; q >= 0; q--) {
        const f = craneFlocks[q];
        const L = f.lead;
        const dead = t > f.until || L.leaving || !entities.includes(L);
        if (dead) {
          for (const m of [L, ...f.members]) if (m.flock === f) m.flock = m.glideSeed = null;
          craneFlocks.splice(q, 1);
          continue;
        }
        // when the leader wraps round the screen edge, the V goes with it
        const jx = L.x - f.px;
        const jy = L.y - f.py;
        if (((jx) < 0 ? -(jx) : (jx) + 0) > R.W / 2 || ((jy) < 0 ? -(jy) : (jy) + 0) > R.H / 2) {
          for (const m of f.members) {
            m.x += jx;
            m.y += jy;
          }
        } else if (dt > 0) {
          f.vx = lerp(f.vx, jx / dt, Math.min(1, dt * 4));
          f.vy = lerp(f.vy, jy / dt, Math.min(1, dt * 4));
        }
        f.px = L.x;
        f.py = L.y;
      }
    },
    steer(e, t, dt) {
      const f = e.flock;
      if (!f) return false;
      if (e.slot === 0) {
        // the leader flies straight on, easing back to the flock's way over time
        f.dir += angleDiff(Math.atan2(STEER.dy, STEER.dx), f.dir) * Math.min(1, dt * 0.08);
        STEER.dx = Math.cos(f.dir);
        STEER.dy = Math.sin(f.dir);
        STEER.turn = 1.5;
        STEER.crowd = 0;
        return true;
      }
      const L = f.lead;
      const k = scaleFor(L) * R.cell;
      const rank = Math.ceil(e.slot / 2);
      const side = e.slot % 2 ? 1 : -1;
      const c = Math.cos(L.heading);
      const s = Math.sin(L.heading);
      const back = rank * 16 * k;
      const lat = side * rank * 13 * k;
      const sx = L.x - c * back - s * lat;
      const sy = L.y - s * back + c * lat;
      // fly at the leader's depth, so the V is all one size
      e.z += (L.z - e.z) * Math.min(1, dt * 0.6);
      // keep pace with the leader, and ease into the slot
      const ease = Math.min(1, dt * 0.8);
      let mx = f.vx * dt + (sx - e.x) * ease;
      let my = f.vy * dt + (sy - e.y) * ease;
      const cap = 18 * k * dt;
      const m = hypot2(mx, my);
      if (m > cap) {
        mx *= cap / m;
        my *= cap / m;
      }
      e.x += mx;
      e.y += my;
      // face the way it moves while catching up, and the leader's way once in place
      const gap = hypot2(sx - e.x, sy - e.y) / k;
      const face = gap < 5 || m < 0.01 ? L.heading : Math.atan2(my, mx);
      e.heading += angleDiff(face, e.heading) * Math.min(1, dt * 2);
      // wingbeats ripple down the V
      e.phase += angleDiff(L.phase - rank * 0.75, e.phase) * Math.min(1, dt * 1.5);
      return HELD;
    },
    reset() {
      craneFlocks.length = 0;
    },
  },
  {
    id: "dragons",
    label: "Dragon",
    swatch: [222, 92, 70],
    scale: 1.4,
    radius: 21,
    extent: 17, // visible size, without the fire: used to wrap around the screen edges
    keepInView: true, // so few of them that the sky could otherwise sit empty
    noBokeh: true, // no blurred dragons behind the forest
    zRange: [0.8, 1], // always close: more cells for the details, and brighter
    count: 3,
    speed: 3.4,
    turn: 0.4,
    phaseRate: 1.35,
    mode: "flow",
    direction: 80,
    spread: 0.35,
    trail: { chars: "'`.", color: [255, 200, 160], life: 1.4, at: [[-16, 0]] },
    variants: [
      // crimson
      { body: [196, 62, 50], dark: [104, 26, 24], belly: [238, 176, 120], web: [150, 52, 46], tip: [236, 120, 84], horn: [240, 226, 196], eye: [255, 220, 100] },
      // jade
      { body: [58, 158, 118], dark: [24, 80, 60], belly: [206, 226, 170], web: [52, 126, 100], tip: [120, 214, 170], horn: [236, 232, 204], eye: [255, 226, 100] },
      // pearl
      { body: [222, 222, 234], dark: [130, 132, 152], belly: [250, 246, 238], web: [184, 186, 206], tip: [236, 238, 250], horn: [255, 246, 226], eye: [110, 190, 255] },
      // midnight
      { body: [70, 92, 160], dark: [30, 38, 76], belly: [170, 182, 220], web: [58, 76, 136], tip: [120, 150, 220], horn: [226, 230, 246], eye: [130, 230, 255] },
      // gold
      { body: [214, 160, 64], dark: [112, 72, 24], belly: [250, 226, 160], web: [176, 124, 52], tip: [244, 200, 110], horn: [255, 246, 220], eye: [255, 120, 60] },
    ],
    prep(e, sway, t) {
      // slow, deep wingbeats with long calm glides, like the cranes
      const g = vnoise(t * 0.16, 2.3, e.seed);
      const glide = clamp(g * 2.5 - 1.1, 0, 1);
      const c = Math.cos(e.phase);
      e.f = lerp(0.55 + 0.45 * c, 0.92, glide);
      e.speedMod = 0.85 + 0.25 * c * (1 - glide);
      e.sw = Math.sin(t * 0.7 + e.seed); // the neck and tail sway gently
      e.tw = t * 0.9 + e.seed;
      // seen very slightly from the side: the wing on the viewer's side looks bigger
      e.near += ((Math.cos(e.heading) >= 0 ? 1 : -1) - (e.near || 0)) * 0.05;
      e.near = e.near || 0;
      const b = e.breath;
      e.jaw = 0;
      if (b) {
        if (t < b.fireAt) e.jaw = 0.3 * clamp((t - b.t0) / 0.8, 0, 1);
        else if (t < b.end) e.jaw = 1;
        else e.jaw = Math.max(0, 1 - (t - b.end) * 3);
      }
    },
    wobble(e, t) {
      return 0.25 * Math.sin(t * 0.2 + e.seed * 2);
    },
    sample(e) {
      return sampleDragon(e) ? moonlit(e, SCRATCH_F[0], SCRATCH_F[1]) : false;
    },
        // tap a tree of the forest and the fire catches it, then spreads through the forest
    // Only one dragon breathes at a time, and only once it faces the spot.
    onTap(x, y, t) {
      const hitTree = forestTreeAt(x, y);
      const spot = { x, y, tree: hitTree ? hitTree.tr : null };
      addRipple(x, y, { dur: 0.9, maxR: 3, chars: "·", color: [255, 200, 150] });
      const busy = liveAnimals().find((o) => o.breath);
      if (busy) {
        // still aiming: change target. Already breathing: that spot comes next
        if (t < busy.breath.fireAt) Object.assign(busy.breath, spot);
        else dragonNext = spot;
        return;
      }
      dragonNext = null;
      dragonAim(spot, t);
    },
    steer(e, t, dt) {
      // dragons give each other room: when two get close they drift gently apart
      const k0 = scaleFor(e) * R.cell;
      for (const o of liveAnimals()) {
        if (o === e) continue;
        const dx = e.x - o.x;
        const dy = e.y - o.y;
        const q = hypot2(dx, dy) / (30 * k0);
        if (q < 1 && q > 0) {
          const d = hypot2(dx, dy) || 1;
          const push = (1 - q) * 20 * k0 * dt;
          e.x += (dx / d) * push * 0.5;
          e.y += (dy / d) * push + (dy >= 0 ? 1 : -1) * push * 0.5;
        }
      }
      // keep well out of another dragon's fire
      for (const o of liveAnimals()) {
        if (o === e || !o.breath || t < o.breath.fireAt || t > o.breath.end) continue;
        const f = dragonFlame(o, t);
        const px = e.x - f.mx;
        const py = e.y - f.my;
        const along = px * f.c + py * f.s;
        const lat = -px * f.s + py * f.c;
        if (along > -6 * k0 && along < f.reach + 20 * k0 && ((lat) < 0 ? -(lat) : (lat) + 0) < 12 * k0) {
          const side = lat >= 0 ? 1 : -1;
          STEER.dx = -f.s * side;
          STEER.dy = f.c * side;
          STEER.boost = 2.2;
          STEER.turn = 3;
          STEER.crowd = 0;
          return true;
        }
      }
      const b = e.breath;
      if (!b) return false;
      if (t > b.end + 0.6) {
        e.breath = null;
        return false;
      }
      const m = dragonMouth(e);
      const dist = hypot2(b.x - m.x, b.y - m.y);
      const off = angleDiff(Math.atan2(b.y - m.y, b.x - m.x), e.heading);
      STEER.crowd = 0;
      if (t < b.fireAt) {
        // too close to turn: glide on a little first, then swing round toward the spot
        // (measured from the middle of the body, since the head is far out in front)
        const mid = hypot2(b.x - e.x, b.y - e.y);
        if (mid < 19 * k0 && Math.abs(off) > 0.4) b.away = true;
        else if (mid > 27 * k0) b.away = false;
        STEER.dx = b.away ? Math.cos(e.heading) : b.x - m.x;
        STEER.dy = b.away ? Math.sin(e.heading) : b.y - m.y;
        STEER.turn = 3;
        STEER.boost = b.away ? 4.5 : dist > 20 * k0 && Math.abs(off) < 0.9 ? 3.4 : 0.5;
        if (!b.away) e.heading += clamp(off, -1.5 * dt, 1.5 * dt) * clamp((t - b.t0) * 2, 0, 1);
        const ready = Math.abs(off) < 0.22 && dist < 22 * k0 && dist > 5 * k0;
        if (t > b.t0 + 15) {
          e.breath = null; // it never got there: better no fire than fire the wrong way
          return false;
        }
        if (ready && t > b.t0 + 0.6) {
          b.fireAt = t;
          b.end = t + 1.9;
          b.rel = clamp(off, -0.22, 0.22); // from here on the jet stays in line with the head
          b.range = clamp(dist + 4 * k0, 12 * k0, 24 * k0);
        }
        return true;
      }
      STEER.dx = Math.cos(e.heading);
      STEER.dy = Math.sin(e.heading);
      STEER.turn = 1;
      STEER.boost = 0.25;
      if (t >= b.fireAt && t < b.end) {
        const f = dragonFlame(e, t);
        // the tree catches once the flames reach it
        if (b.tree && b.tree.at < 0 && t > b.fireAt + 0.35) b.tree.at = t;
        const ex = f.mx + f.c * f.len;
        const ey = f.my + f.s * f.len;
        if (Math.random() < dt * 12) spark(ex, ey, { vx: f.c * 26 * R.dpr + rand(-12, 12) * R.dpr, vy: f.s * 26 * R.dpr - rand(6, 18) * R.dpr, grav: -12 * R.dpr, drag: 0.4, life: rand(1.2, 2.2), ch: "*·.", c: [255, 200, 120], a: 0.85, wob: 8 * R.dpr });
      }
      return true;
    },
    over(t) {
      // the fire: a bright core of solid cells inside a flickering flurry of characters
      for (const e of liveAnimals()) {
        const b = e.breath;
        if (!b || t < b.fireAt || t > b.end) continue;
        const f = dragonFlame(e, t);
        if (f.len < R.px) continue;
        drawFlame(f, scaleFor(e), t, e.seed);
      }
    },
    tick(t) {
      if (dragonNext && !liveAnimals().some((o) => o.breath)) {
        const s = dragonNext;
        dragonNext = null;
        dragonAim(s, t);
      }
    },
    reset() {
      dragonNext = null;
    },
  },
  {
    id: "bats",
    label: "Bat",
    swatch: [226, 32, 40],
    upright: true, // seen from the front, they never turn upside down
    scale: 1.24,
    radius: 19,
    extent: 17,
    noBokeh: true,
    zRange: [0.4, 1],
    count: 7,
    speed: 2.6,
    turn: 1.4,
    phaseRate: 10.5,
    mode: "wander",
    retarget: [2, 4.5],
    direction: 0,
    spread: 1,
    trail: { chars: "'`.", color: [190, 30, 40], life: 1.1, at: [[-9, 0]] },
    variants: [
      { web: [232, 18, 28], deep: [112, 4, 16], eye: [255, 214, 120] },
      { web: [196, 10, 34], deep: [84, 2, 20], eye: [255, 120, 90] },
      { web: [246, 44, 24], deep: [128, 12, 10], eye: [255, 236, 170] },
      { web: [206, 16, 66], deep: [86, 2, 34], eye: [255, 90, 110] },
    ],
    prep(e, sway, t) {
      // A true wingbeat. Down: the wing is spread wide and pushes, its tip bent up by
      // the air. Up: elbow and wrist fold, the hand hangs and is drawn in close to the
      // body, then flicks open again at the top. Now and then a short glide.
      const g = clamp((vnoise(t * 0.55, 1.7, e.seed) - 0.62) * 6, 0, 1);
      e.phaseMod = 1 - 0.72 * g;
      const ph = e.phase % TAU;
      const down = Math.cos(ph); // 1 at the top of the stroke, -1 at the bottom
      const up = Math.pow(Math.max(0, -Math.sin(ph)), 1.15) * (1 - g);
      e.flap = lerp(down, 0.35, g);
      // each push lifts the body, which sinks again while the wings come up
      e.bob = 1.3 * Math.sin(ph - 0.9) * (1 - g);
      e.speedMod = 0.85 + 0.4 * Math.max(0, Math.sin(ph));
      // lean into turns as they flit about
      e.tilt = lerp(e.tilt || 0, clamp(Math.cos(e.heading) * 0.26, -0.26, 0.26), 0.1);
      e.blink = (t + e.seed * 0.29) % 4.3 < 0.12;
      // the skeleton of one wing, as (u up, v out) pairs: shoulder, wrist, tip, two
      // finger ends, and where the skin joins the body. The outer hand lags the arm
      const W = e.bones || (e.bones = new Float64Array(12));
      const arm = 0.08 + 0.62 * e.flap + 0.12 * up;
      const hand = 0.1 + 0.66 * lerp(Math.cos(ph - 0.75), 0.3, g) - 1.05 * up;
      const open = 1 - 0.36 * up;
      const c = Math.cos(arm);
      const s = Math.sin(arm);
      W[0] = 1.5;
      W[1] = 1.2;
      W[2] = W[0] + 2.9 * c + 5 * s;
      W[3] = W[1] + (5 * c - 2.9 * s * 0.4) * (1 - 0.3 * up);
      const c2 = Math.cos(hand);
      const s2 = Math.sin(hand);
      const joint = (n, u, v) => {
        W[n] = W[2] + u * c2 + v * s2;
        W[n + 1] = W[3] + (v * c2 - u * s2 * 0.35) * open;
      };
      joint(4, 1.5 - 1.5 * up, 11.4 - 1.2 * up);
      joint(6, -5.4 - 1.2 * up, 8.2 - 2.6 * up);
      joint(8, -8, 2.4 - 0.6 * up);
      e.vMax = Math.max(W[3], W[5], W[7] + 0.4) + 0.8;
      e.uMin = Math.min(W[4], W[6], W[8]) - 1.6;
      W[10] = -7;
      W[11] = 0.35;
      // reddened by a lantern close by
      let lit = 0;
      for (const L of batLamps) if (L.on > 0) lit = Math.max(lit, L.on * clamp(1 - hypot2(e.x - L.x, e.y - L.y) / (26 * R.px * settings.size), 0, 1));
      e.lit = lit;
    },
    sample(e) {
      if (!batShape(e)) return false;
      if (e.lit > 0) {
        out.r = lerp(out.r, out.r * 1.2 + 46, e.lit);
        out.g = lerp(out.g, out.g * 1.1 + 12, e.lit);
        out.b = lerp(out.b, out.b + 8, e.lit);
      }
      return true;
    },
    shape(e) {
      const W = e.bones;
      const u = SCRATCH_F[0] - e.bob;
      const v = SCRATCH_F[1];
      if (!W || u > 13 || u < -14.5) return false;
      const P = e.pal;
      const av = v < 0 ? -v : v;
      // tall ears, sharp as horns
      if (u > 3.4 && u < 7.4 && av > 0.2 && av < 2.4) {
        const x = (u - 3.4) / 4;
        const c = 1.05 + 0.62 * x;
        const h = 0.95 * Math.pow(1 - x, 0.8);
        const d = Math.abs(av - c);
        if (d < h) return d < h * 0.42 && x < 0.62 ? hit(P.deep, 1, 0, 1.15) : hit(BAT_FUR, 1, 0, av > c ? 2.1 : 1);
      }
      // the head, with two burning slits and fangs
      const hd = ell(u, v, 3, 0, 1.75, 1.7);
      if (hd < 1) {
        if (!e.blink && Math.abs(u - 3.3 - (av - 0.8) * 0.42) < 0.33 && av > 0.32 && av < 1.28) return hit(P.eye);
        if (u < 2.25 && u > 1.5 && Math.abs(av - 0.42) < 0.19) return hit(BAT_FANG);
        return hit(BAT_FUR, 1, 0, hd > 0.72 ? 2.2 : 1.1);
      }
      // a lean body drawn out into a long whip of a tail
      if (u < 2.4 && u > -14) {
        const p = (2.4 - u) / 9.6;
        const w = p < 1 ? 1.75 * Math.pow(1 - p, 0.75) * (0.8 + 0.35 * Math.sin(Math.PI * Math.min(1, p * 1.5))) + 0.24 : 0.42 - 0.02 * (-u - 7);
        const sw = u < -6 ? 0.5 * Math.sin(e.phase * 0.5 + u * 0.4) * ((-6 - u) / 8) : 0;
        const d = Math.abs(v - sw);
        if (d < Math.max(w, e.thin * 0.5)) {
          // ribs and fur, just catching the red light
          if (u > -4 && d > w * 0.62) return hit(BAT_FUR, 1, 0, 2.3);
          return hit(BAT_FUR, 1, 0, u < -7 ? 2.6 : Math.sin(u * 3.2 + d * 1.6) > 0.55 ? 1.7 : 1);
        }
        if (u < -12.6 && d < 0.75 * (1 - Math.abs(u + 13.3) / 0.75)) return hit(P.web, 1, 0, 0.8); // a barb at the end
      }
      if (av < 0.3 || av > e.vMax || u < e.uMin) return false;
      // nothing above the front edge of the wing but the hook
      const lead = av < W[3] ? Math.max(W[0], W[2]) + 2.4 : Math.max(W[2], W[4]) + 0.8;
      if (u > lead) return false;
      // bones: arm, leading finger, two long fingers, and the hook at the wrist
      const th = Math.max(0.34, e.thin * 0.55);
      if (segDist(u, av, W[0], W[1], W[2], W[3]) < th * 1.5) return hit(BAT_FUR, 1, 0, u > W[0] + (av - W[1]) * 0.2 ? 3.4 : 1.9);
      if (segDist(u, av, W[2], W[3], W[4], W[5]) < th * 1.15) return hit(BAT_FUR, 1, 0, 3.4);
      if (segDist(u, av, W[2], W[3], W[2] + 1.9, W[3] - 0.5) < th) return hit(BAT_FANG, 1, 0, 0.55);
      if (segDist(u, av, W[2], W[3], W[6] - 0.9, W[7] + 0.35) < th * 0.9) return hit(BAT_FUR, 1, 0, 2);
      if (segDist(u, av, W[2], W[3], W[8] - 1, W[9]) < th * 0.9) return hit(BAT_FUR, 1, 0, 2);
      // the skin stretched between them, torn into deep scallops along the edge
      for (let n = 4; n < 12; n += 2) {
        const last = n === 10;
        const ax = W[n] - W[2];
        const ay = W[n + 1] - W[3];
        const bx = (last ? W[0] : W[n + 2]) - W[2];
        const by = (last ? W[1] : W[n + 3]) - W[3];
        const det = ax * by - ay * bx;
        if (det > -0.01 && det < 0.01) continue;
        const px = u - W[2];
        const py = av - W[3];
        const a = (px * by - py * bx) / det;
        const b = (ax * py - ay * px) / det;
        if (a < 0 || b < 0) continue;
        const s = a + b;
        const q = b / (s || 1);
        const edge = last ? 1 : 1 - (n === 8 ? 0.9 : 1.55) * q * (1 - q);
        if (s > edge) continue;
        if (!last && s > edge - 0.075) return hit(BAT_FUR, 1, 0, 1.2);
        // veins like ink run into the red
        const vein = vnoise(q * 7 + n * 3, s * 3.2, e.seed & 255);
        const k = 0.86 + 0.2 * e.flap;
        if (vein > 0.82 && s > 0.3) return hit(P.deep, 1, 0, 0.8 * k);
        if (s > edge - 0.17 && !last) return hitMix(P.web, P.eye, 0.28, 1, 0, k * 1.1);
        return hitMix(P.web, P.deep, clamp(0.72 - s * 0.95 + (vein - 0.5) * 0.4 + 0.5 * Math.pow(Math.abs(q - 0.5) * 2, 5), 0, 1), 1, 0.02, k * 1.12);
      }
      return false;
    },
    // tap: an iron lantern is let down on its chain, a blood-red flame inside; the
    // bats nearby come and wheel round it
    onTap(x, y, t) {
      const lamp = { x, y, born: t, until: t + 9 };
      batLamps.push(lamp);
      if (batLamps.length > 2) batLamps.shift().until = t;
      const free = liveAnimals().filter((e) => !e.lamp);
      free.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
      const n = Math.min(free.length, 4 + ((Math.random() * 2) | 0));
      // one merry-go-round: all the same way, spread evenly, on rings of different sizes
      const dir = Math.random() < 0.5 ? -1 : 1;
      const a0 = rand(0, TAU);
      for (let q = 0; q < n; q++) {
        const e = free[q];
        const ring = q % 2;
        e.lamp = { lamp, ang: a0 + (q / n) * TAU, rx: ring ? rand(40, 45) : rand(26, 30), ry: ring ? rand(24, 27) : rand(14, 16), w: dir * 0.62, until: lamp.until - rand(0, 1.2) };
      }
    },
    steer(e, t, dt) {
      const o = e.lamp;
      if (!o) return false;
      if (t > o.until) {
        e.lamp = null;
        e.target = e.heading = o.ang;
        e.retargetAt = t + rand(1, 2.5);
        return false;
      }
      const k = scaleFor(e) * R.cell;
      o.ang += o.w * dt;
      const tx = o.lamp.x + Math.cos(o.ang) * o.rx * k;
      const ty = o.lamp.y + Math.sin(o.ang) * o.ry * k;
      const dx = tx - e.x;
      const dy = ty - e.y;
      const d = hypot2(dx, dy) || 1;
      const v = clamp(d * 1.8, 2 * k, 24 * k) * dt;
      e.x += (dx / d) * Math.min(v, d);
      e.y += (dy / d) * Math.min(v, d);
      e.heading = Math.atan2(dy, dx);
      return HELD;
    },
    under(t) {
      // a pool of shadow around each one, so the wings cut clean against the red
      for (const e of liveAnimals()) fxGlow(e.x, e.y, (13 * scaleFor(e)) / R.u, GORE_INK, 0.55 * e.fade);
      // the lantern's warm glow on the dark, under the bats
      for (let q = batLamps.length - 1; q >= 0; q--) {
        const L = batLamps[q];
        const age = t - L.born;
        const left = L.until - t;
        if (left < -1.5) {
          batLamps.splice(q, 1);
          continue;
        }
        const on = Math.min(1, age * 2) * clamp((left + 1.5) / 1.5, 0, 1);
        const flick = 0.9 + 0.1 * Math.sin(t * 7) * Math.sin(t * 3.1);
        L.on = on * flick;
        fxGlow(L.x, L.y, 30 * settings.size, LAMP_BODY, L.on * 0.42);
      }
    },
    over(t) {
      // wrought iron: a spiked roof, bars, a barbed foot, and the flame behind them
      const S = settings.size;
      for (const L of batLamps) {
        if (!(L.on > 0)) continue;
        const age = t - L.born;
        const swing = 0.13 * Math.sin(age * 1.4) * (0.4 + Math.exp(-age * 0.5));
        const c = Math.cos(swing);
        const s = Math.sin(swing);
        const p = R.px * S;
        // the chain, link by link, up into the dark
        const top = L.y - 6.4 * p;
        const drop = Math.min(1, age * 2.2);
        for (let y = top, n = 0; y > -p; y -= 1.5 * p, n++) {
          const x = L.x + s * 6.4 * p * Math.max(0, 1 - n / 14);
          fxSeg(x, y, x, y - (n & 1 ? 0.5 : 1) * p, n & 1 ? 0.52 : 0.3, LAMP_CHAIN, L.on * drop * Math.max(0.22, 0.9 - n * 0.03));
        }
        fxSprite(L.x, L.y, 9.5, (x, y) => {
          const u = x * c + y * s;
          const v = -x * s + y * c;
          const au = Math.abs(u);
          if (v < -3 && v > -6.8 && au < 3.9 * Math.pow((v + 6.8) / 3.8, 1.5) + 0.32) return hit(LAMP_IRON, 1, 0, u < 0 ? 1.7 : 1);
          if (v > -4.6 && v < -2.6 && Math.abs(au - 3.7 - (v + 2.6) * -0.35) < 0.34) return hit(LAMP_IRON, 1, 0, 1.8); // corner spikes
          if (Math.abs(v + 2.7) < 0.42 && au < 3.7) return hit(LAMP_IRON, 1, 0, 2);
          if (Math.abs(v - 3.7) < 0.45 && au < 3.1) return hit(LAMP_IRON, 1, 0, 1.8);
          if (v > 4 && v < 7 && au < 2.5 * Math.pow((7 - v) / 3, 1.7) + 0.2) return hit(LAMP_IRON, 1, 0, u < 0 ? 1.6 : 1);
          if (v > -2.4 && v < 3.4) {
            const w = 3.2 - (v + 2.4) * 0.1;
            if (Math.abs(au - w) < 0.36 || au < 0.26) return hit(LAMP_IRON, 1, 0, 1.5);
            if (au < w) {
              const fl = (3.2 - v) / 5.4;
              const fw = 2 * Math.pow(Math.max(0, 1 - fl), 0.7) * Math.pow(Math.min(1, fl * 4 + 0.2), 0.6);
              const o = 0.55 * Math.sin(age * 7 + v * 1.4) * fl;
              if (Math.abs(u - o) < fw) return Math.abs(u - o) < fw * 0.45 && fl < 0.6 ? hit(LAMP_CORE) : hitMix(LAMP_FLAME, LAMP_BODY, fl);
              return hit(LAMP_BODY, 0.3);
            }
          }
          return false;
        }, L.on, true, S);
        if (Math.random() < 0.12) spark(L.x + rand(-5, 5) * R.px, L.y - rand(0, 5) * R.px, { vx: rand(-10, 10) * R.dpr, vy: -rand(8, 26) * R.dpr, wob: 14 * R.dpr, drag: 0.9, life: rand(1, 2.2), ch: pick(SPARK_CHARS_C), c: LAMP_FLAME, a: 0.85 });
      }
    },
    reset() {
      batLamps.length = 0;
    },
  },
  {
    id: "shoal",
    label: "Fish",
    swatch: [90, 170, 230],
    side: true, // seen from the side
    tilt: 0.8,
    scale: 2.0,
    radius: 6,
    extent: 6,
    noBokeh: true,
    count: 30,
    speed: 3.6,
    turn: 1.8,
    phaseRate: 7,
    mode: "school",
    direction: 90,
    spread: 0.45,
    trail: { chars: "°.", color: [140, 190, 230], life: 1, at: [[-3, 0]] },
    variants: [
      // blue tang, lyretail anthias, butterflyfish, fusilier
      { h: 1.85, fh: 0.62, back: [28, 84, 226], side: [44, 112, 244], ink: [10, 14, 44], tail: [255, 214, 52], fin: [30, 70, 200], pec: [255, 206, 60], iris: [30, 60, 150], mark: 1 },
      { h: 1.28, fh: 0.8, lyre: 1.7, back: [255, 118, 62], side: [255, 156, 104], ink: [120, 30, 60], tail: [255, 134, 96], fin: [250, 96, 130], pec: [255, 190, 150], iris: [250, 110, 170], stripe: [214, 70, 190], mark: 4 },
      { h: 2.05, fh: 0.7, back: [255, 204, 44], side: [255, 230, 120], ink: [22, 18, 26], tail: [255, 220, 110], fin: [255, 176, 40], pec: [255, 244, 190], iris: [80, 60, 30], mark: 2 },
      { h: 1.02, fh: 0.46, lyre: 0.7, back: [46, 112, 176], side: [176, 214, 232], ink: [16, 34, 60], tail: [255, 216, 70], fin: [130, 180, 214], pec: [210, 232, 240], iris: [230, 236, 240], stripe: [255, 218, 74], mark: 3 },
    ],
    setup(e) {
      if (e.bokeh) return;
      // fish are dealt out to four schools; each school shares a colour and a depth
      const mates = entities.filter((o) => o.A === e.A && !o.leaving && !o.bokeh);
      e.school = mates.length % e.A.variants.length;
      e.pal = e.A.variants[e.school];
      e.z = [0.92, 0.72, 0.84, 0.5][e.school] + rand(-0.03, 0.03);
      e.speedMul = rand(0.94, 1.06);
      const lead = mates.find((o) => o.school === e.school);
      if (lead) {
        const k = scaleFor(e) * R.cell;
        e.x = lead.x + rand(-16, 16) * k;
        e.y = lead.y + rand(-12, 12) * k;
        e.heading = lead.heading;
      }
    },
    prep(e, sway, t) {
      sunOn(e, t);
      // a school flashes in waves as its fish bank together
      const f = Math.sin(t * 0.9 + e.x * 0.006 + e.y * 0.004 + (e.school || 0) * 2);
      e.mirror = Math.pow(Math.max(0, f), 7) * (0.35 + 0.65 * e.sun);
      e.flick = Math.sin(e.phase);
    },
    sample(e) {
      const u = SCRATCH_F[0];
      const v = SCRATCH_F[1];
      return reefFish(e, e.pal, u, v) ? shine(e, u, v, clamp(0.4 - v * 0.3, 0, 1)) : false;
    },
    // tap: a fishing hook drops in. A fish comes to sniff the bait, bites,
    // and gets yanked straight up and off the screen, flailing
    onTap(x, y, t) {
      if (fishHooks.some((h) => h.stage !== "gone" && ((h.x - x) < 0 ? -(h.x - x) : (h.x - x) + 0) < 20 * R.dpr)) return;
      fishHooks.push({ x, y, born: t, stage: "drop", hy: -2 * R.px, fish: null, at: t, vy: 0 });
      if (fishHooks.length > 3) fishHooks.shift();
    },
    tick(t, dt) {
      for (let q = fishHooks.length - 1; q >= 0; q--) {
        const h = fishHooks[q];
        const age = t - h.at;
        if (h.stage === "drop") {
          // falls in fast, settles with a little bounce
          const p = Math.min(1, (t - h.born) / 0.7);
          const ease = 1 - Math.pow(1 - p, 3) + Math.sin(p * Math.PI) * 0.06;
          h.hy = lerp(-2 * R.px, h.y, ease);
          if (p >= 1) {
            h.stage = "wait";
            h.at = t;
            // the nearest fish gets curious
            const e = nearestAnimal(h.x, h.y, (o) => !o.hooked && !o.sniff);
            if (e) {
              e.sniff = h;
              h.fish = e;
            }
          }
        } else if (h.stage === "wait") {
          h.hy = h.y + Math.sin(age * 2.2) * 0.4 * R.px;
          if (age > 9 || (h.fish && !entities.includes(h.fish))) {
            // nobody bit: reel it back up slowly
            if (h.fish) h.fish.sniff = null;
            h.fish = null;
            h.stage = "reel";
            h.at = t;
          }
        } else if (h.stage === "bite") {
          // a few frantic tugs before the yank
          h.hy = h.y + Math.sin(age * 40) * 0.5 * R.px;
          const e = h.fish;
          if (age > 0.4) {
            h.stage = "yank";
            h.at = t;
            h.vy = 0;
            // the rest of the school bolts
            for (const o of liveAnimals()) {
              if (o === e) continue;
              const dx = o.x - h.x;
              const dy = o.y - h.y;
              const d = hypot2(dx, dy) || 1;
              if (d < tapReach() * 1.4) o.flash = { until: t + rand(0.6, 0.9), dir: Math.atan2(dy, dx), power: 1 - d / (tapReach() * 1.4) };
            }
            for (let n = 0; n < 8; n++) spark(h.x, h.hy, { vx: rand(-60, 60) * R.dpr, vy: -rand(20, 80) * R.dpr, grav: 120 * R.dpr, drag: 0.7, life: rand(0.6, 1.1), ch: pick(SPARK_CHARS_D), c: [190, 220, 255], a: 0.9 });
          }
        } else if (h.stage === "yank") {
          // abruptly, ridiculously fast, straight up
          h.vy += 5200 * R.dpr * dt;
          h.hy -= (380 * R.dpr + h.vy) * dt;
          if (h.hy < -40 * R.px) {
            h.stage = "gone";
            h.at = t;
            const e = h.fish;
            if (e) entities = entities.filter((o) => o !== e);
            // a new fish swims in a little later
            h.respawnAt = t + 3;
          }
        } else if (h.stage === "reel") {
          h.hy -= 160 * R.dpr * dt;
          if (h.hy < -3 * R.px) {
            h.stage = "gone";
            h.at = t;
          }
        } else if (h.stage === "gone") {
          if (h.respawnAt && t > h.respawnAt) {
            h.respawnAt = 0;
            syncPopulation();
          }
          if (t - h.at > 4) fishHooks.splice(q, 1);
        }
      }
    },
    steer(e, t, dt) {
      const h = e.sniff;
      if (h) {
        if (h.stage === "wait") {
          // swim up to the bait, hesitate, nibble... and bite
          const m = spritePoint(e, 2.9, 0.2, FISH_PT);
          const dx = h.x - m.x;
          const dy = h.hy + 0.9 * R.px - m.y;
          const d = hypot2(dx, dy) || 1;
          const k = scaleFor(e) * R.cell;
          if (d < 0.8 * k) {
            if (!e.nibbleAt) e.nibbleAt = t;
            if (t - e.nibbleAt > 0.8) {
              h.stage = "bite";
              h.at = t;
              e.hooked = h;
              e.sniff = null;
              return HELD;
            }
          }
          const v = clamp(d * 1.6, 0.6 * k, 9 * k) * dt;
          e.x += (dx / d) * Math.min(v, d);
          e.y += (dy / d) * Math.min(v, d);
          e.heading = dx >= 0 ? 0 : Math.PI;
          e.face += clamp((dx >= 0 ? 1 : -1) - e.face, -dt * 3, dt * 3);
          return HELD;
        }
        e.sniff = null;
      }
      const hk = e.hooked;
      if (hk) {
        // hanging from the hook by the mouth, head up, flailing wildly
        const k = scaleFor(e) * R.cell;
        const wild = hk.stage === "yank" ? 1 : 0.5;
        e.ang = -Math.PI / 2 + Math.sin(t * 26) * 0.55 * wild + (hk.stage === "yank" ? Math.sin(t * 9) * 0.4 : 0);
        e.phase += dt * 40;
        e.x = hk.x + Math.sin(t * 31) * 0.6 * k * wild;
        e.y = hk.hy + 3.2 * k;
        if (hk.stage === "yank" && Math.random() < dt * 30) spark(e.x + rand(-2, 2) * k, e.y + rand(0, 4) * k, { vx: rand(-40, 40) * R.dpr, vy: rand(-20, 40) * R.dpr, grav: 160 * R.dpr, life: rand(0.4, 0.8), ch: pick(SPARK_CHARS_E), c: [190, 220, 255], a: 0.85 });
        return HELD;
      }
      const f = e.flash;
      if (!f) return false;
      if (t > f.until) {
        e.flash = null;
        return false;
      }
      const left = clamp((f.until - t) / 0.8, 0, 1);
      STEER.dx = Math.cos(f.dir);
      STEER.dy = Math.sin(f.dir);
      STEER.boost = 1 + 5 * left * (0.5 + 0.5 * f.power);
      STEER.turn = 9;
      STEER.crowd = 0;
      return true;
    },
    over(t) {
      const S = settings.size;
      for (const h of fishHooks) {
        if (h.stage === "gone") continue;
        const p = R.px * S;
        // the line, from the top of the screen down to the hook, quivering when taut
        const quiver = h.stage === "bite" || h.stage === "yank" ? Math.sin(t * 70) * 0.35 * p : Math.sin(t * 1.3) * 0.3 * p;
        const my = h.hy * 0.5;
        fxSeg(h.x, -p, h.x + quiver, my, 0.16, FISH_LINE, 0.6);
        fxSeg(h.x + quiver, my, h.x, h.hy - 1.6 * p, 0.16, FISH_LINE, 0.6);
        // a red-and-white float up the line
        const fy = h.hy - 13 * p;
        fxSprite(h.x + quiver * 0.4, fy, 2.4, (u, v) => (ell(u, v, 0, 0, 1.35, 1.9) < 1 ? (v < 0 ? hit(FISH_FLOAT, 1, 0, u < -0.4 ? 1.2 : 1) : hit(WHITE, 1, 0, u > 0.5 ? 0.8 : 0.95)) : false), 1, true, S);
        // a J-shaped hook with a wriggling worm on it
        fxSprite(h.x, h.hy, 5, (u, v) => {
          if (Math.abs(hypot2(u, v + 1.7) - 0.45) < 0.24) return hit(HOOK_STEEL);
          if (!h.fish || !h.fish.hooked) {
            const w = clamp((v + 0.1) / 3.6, 0, 1);
            const x = -1.6 - 0.75 * Math.sin(t * 8 + v * 1.9) * w;
            if (v > -0.1 && v < 3.7 && Math.abs(u - x) < 0.55) return hit(FISH_WORM, 1, 0, ((v * 2) | 0) & 1 ? 1 : 0.8);
          }
          if (Math.abs(u) < 0.3 && v > -1.3 && v < 1.6) return hit(HOOK_STEEL);
          if (v >= 1.6 && Math.abs(hypot2(u + 1.05, v - 1.6) - 1.05) < 0.3) return hit(HOOK_STEEL, 1, 0, 0.9);
          if (Math.abs(u + 2.1) < 0.3 && v > 0.5 && v < 1.7) return hit(HOOK_STEEL);
          return false;
        }, 1, true, S);
        const e = h.fish;
        if (e && e.hooked) {
          // startled marks beside the poor fish
          const k = scaleFor(e) * R.cell;
          const by = e.y - 1.5 * k + Math.sin(t * 22) * 0.4 * p;
          fxMark(e.x + 4.4 * k, by, "!", FISH_ALARM);
          if (h.stage === "yank") fxMark(e.x + 5.8 * k, by, "!", FISH_ALARM);
        } else if (e && e.sniff && e.nibbleAt) fxMark(e.x, e.y - 4 * scaleFor(e) * R.cell, "?", FISH_ASK);
      }
    },
    reset() {
      for (const h of fishHooks) if (h.fish) h.fish.sniff = h.fish.hooked = null;
      fishHooks.length = 0;
    },
  },
  {
    id: "manta",
    label: "Manta",
    swatch: [70, 150, 230],
    scale: 1.62,
    radius: 22,
    extent: 17,
    noBokeh: true,
    count: 4,
    speed: 2.6,
    turn: 0.52,
    phaseRate: 1.15,
    mode: "flow",
    direction: 55,
    spread: 0.15,
    zRange: [0.28, 1],
    keepInView: true,
    trail: { chars: "·°", color: [130, 200, 240], life: 1.8, at: [[-14, 0]] },
    variants: [
      { back: [16, 30, 58], mid: [52, 84, 128], belly: [232, 242, 250], edge: [110, 170, 220] },
      { back: [24, 44, 62], mid: [72, 108, 128], belly: [236, 244, 240], edge: [130, 190, 206] },
      { back: [20, 22, 44], mid: [58, 60, 104], belly: [222, 226, 246], edge: [126, 138, 214] },
    ],
    prep(e, sway, t) {
      sunOn(e, t);
      e.wing = Math.sin(e.phase);
      e.tailPh = e.phase * 1.1;
      const g = e.bloomAt === undefined ? 99 : t - e.bloomAt;
      e.glow = g < 0.28 ? g / 0.28 : Math.exp(-(g - 0.28) / 2.4);
      if (e.glow < 0.01) e.glow = 0;
      e.speedMod = 0.76 + 0.32 * Math.max(0, e.wing) + 0.26 * e.glow;
      e.mouthCurl = 0.18 * e.glow + 0.06 * Math.sin(t * 0.9 + e.seed);
    },
    wobble(e, t) {
      return 0.14 * Math.sin(t * 0.24 + e.seed * 2);
    },
    sample(e) {
      const u = SCRATCH_F[0];
      const v = SCRATCH_F[1];
      return mantaShape(e, e.pal, u, v) ? shine(e, u, v, 0.9) : false;
    },
    // tap: a glowing bioluminescent plankton swirl blooms; nearby mantas curve
    // gracefully around it, lighting up their wing edges with sparkling wakes
    onTap(x, y, t) {
      mantaSwirls.push({ x, y, born: t, until: t + 7.5, lit: new Set() });
      if (mantaSwirls.length > 3) mantaSwirls.shift();
      for (let q = 0; q < 14; q++) {
        const a = rand(0, TAU);
        const sp = rand(18, 48) * R.dpr;
        spark(x, y, { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.9, 1.8), ch: pick(SPARK_CHARS_B), c: MANTA_SPARK, a: 0.9, drag: 0.45 });
      }
    },
    tick(t, dt) {
      for (let q = mantaSwirls.length - 1; q >= 0; q--) {
        const sw = mantaSwirls[q];
        if (t > sw.until) {
          mantaSwirls.splice(q, 1);
          continue;
        }
        const age = t - sw.born;
        if (Math.random() < dt * 7 && age < 6) {
          const a = age * 2.2 + rand(0, TAU);
          const r = rand(2, 7.5) * R.px;
          spark(sw.x + Math.cos(a) * r, sw.y + Math.sin(a) * r, {
            vx: -Math.sin(a) * 18 * R.dpr,
            vy: Math.cos(a) * 18 * R.dpr,
            life: rand(0.7, 1.3),
            ch: pick(SPARK_CHARS_A),
            c: MANTA_SWIRL,
            a: 0.8,
            drag: 0.5,
          });
        }
      }
    },
    steer(e, t) {
      if (!mantaSwirls.length) return false;
      let best = null;
      let bd = tapReach() * 1.9;
      for (const sw of mantaSwirls) {
        if (t > sw.until - 0.8) continue;
        const d = hypot2(sw.x - e.x, sw.y - e.y);
        if (d < bd) {
          bd = d;
          best = sw;
        }
      }
      if (!best) return false;
      const dx = best.x - e.x;
      const dy = best.y - e.y;
      const d = bd || 1;
      const orbitR = Math.max(8 * R.px, 10.5 * scaleFor(e) * R.cell);
      // gently pull toward the swirl rim, then sweep tangentially in a graceful circle
      const rx = dx / d;
      const ry = dy / d;
      const tx = -ry;
      const ty = rx;
      const err = clamp((d - orbitR) / orbitR, -0.9, 1.2);
      STEER.dx = tx + rx * err * 1.45;
      STEER.dy = ty + ry * err * 1.45;
      STEER.boost = d > orbitR * 1.5 ? 1.5 : 1.18;
      STEER.turn = 2.6;
      STEER.crowd = 0.7;
      if (d < orbitR * 1.45 && (!e.bloomAt || t - e.bloomAt > 1.2)) {
        e.bloomAt = t;
        best.lit.add(e);
        const k = scaleFor(e) * R.cell;
        for (let n = 0; n < 6; n++) {
          spark(e.x + rand(-6, 6) * k, e.y + rand(-6, 6) * k, { vy: -rand(4, 14) * R.dpr, wob: 6 * R.dpr, life: rand(1.0, 1.9), ch: pick(SPARK_CHARS_B), c: MANTA_SWIRL_CORE, a: 0.85 });
        }
      }
      return true;
    },
    over(t) {
      // a galaxy of plankton: a glowing heart, spiral arms of light, rings pulsing out
      for (const sw of mantaSwirls) {
        const age = t - sw.born;
        const open = 1 - Math.pow(1 - Math.min(1, age / 0.9), 3);
        const a = clamp((sw.until - t) / 1.4, 0, 1) * Math.min(1, age * 4);
        if (a <= 0.02) continue;
        fxGlow(sw.x, sw.y, 15 * open, MANTA_DEEP, 0.4 * a);
        const pulse = (age * 0.6) % 1;
        fxRing(sw.x, sw.y, (3 + pulse * 13) * open * R.px, 1.1, MANTA_SWIRL, 0.5 * (1 - pulse) * a);
        fxSprite(sw.x, sw.y, 13, (u, v) => {
          const r = hypot2(u, v) / open;
          if (r > 12.5) return false;
          if (r < 1.1) return hit(WHITE);
          const arm = Math.cos(3 * (Math.atan2(v, u) - age * 1.5) + r * 0.95);
          const n = vnoise(u * 0.9 + 40, v * 0.9 + age * 0.4, 7);
          const b = Math.pow(Math.max(0, arm), 3) * (1 - r / 12.5) * (0.35 + 0.9 * n) + Math.max(0, 1 - r / 3.4);
          if (b < 0.05) return false;
          if (n > 0.72 && b < 0.5) return glyph("*·°", MANTA_SWIRL_CORE, Math.min(1, b * 2.6));
          return hitMix(MANTA_SWIRL, MANTA_SWIRL_CORE, clamp(b, 0, 1), Math.min(0.95, b * 1.25));
        }, a, false, 1);
      }
    },
    reset() {
      mantaSwirls.length = 0;
    },
  },
  {
    id: "axolotl",
    label: "Axolotl",
    swatch: [255, 138, 190],
    scale: 1.24,
    radius: 21,
    extent: 17,
    noBokeh: true,
    count: 5,
    speed: 1.9,
    turn: 1.2,
    phaseRate: 1.7,
    mode: "wander",
    retarget: [3.5, 7.5],
    direction: 0,
    spread: 1,
    trail: { chars: "°·", color: [200, 236, 220], life: 1.4, at: [[-17, 0]] },
    variants: [
      // the pale one everybody knows, the wild one, golden albino, copper
      { body: [255, 206, 210], blush: [250, 146, 160], gill: [222, 26, 62], fin: [255, 226, 230], dark: [190, 96, 112], ring: [255, 236, 190] },
      { body: [150, 140, 84], blush: [172, 148, 96], gill: [206, 52, 78], fin: [186, 186, 124], dark: [72, 68, 42], ring: [226, 190, 90], gold: [236, 206, 110], spots: true },
      { body: [255, 218, 128], blush: [255, 186, 110], gill: [246, 92, 60], fin: [255, 240, 186], dark: [204, 142, 60], ring: [255, 250, 216] },
      { body: [190, 122, 92], blush: [214, 132, 106], gill: [196, 40, 50], fin: [226, 172, 140], dark: [138, 80, 62], ring: [240, 206, 150], gold: [246, 212, 160], spots: true },
      { body: [255, 224, 232], blush: [255, 170, 190], gill: [240, 60, 104], fin: [255, 240, 246], dark: [206, 128, 146], ring: [250, 230, 210] },
    ],
    prep(e, sway, t) {
      sunOn(e, t);
      // the gills sweep forward in a quick flick, then drift back
      const g = (t * 0.23 + (e.seed % 97) * 0.13) % 1;
      e.gill = (g < 0.09 ? Math.sin((g / 0.09) * Math.PI) * -1.1 : 0) + 0.9 * (e.happy || 0) * -1;
      e.sw = Math.sin(e.phase);
      e.stepL = Math.sin(e.phase * 0.9);
      const h = e.happyAt === undefined ? 99 : t - e.happyAt;
      e.happy = h < 1.8 ? Math.sin((h / 1.8) * Math.PI) : 0;
      e.speedMod = 0.76 + 0.24 * Math.sin(e.phase * 0.5) + 0.24 * e.happy;
    },
    sample(e) {
      const u = SCRATCH_F[0];
      const v = SCRATCH_F[1];
      return axoShape(e, e.pal, u, v) ? shine(e, u, v, 0.95) : false;
    },
    // tap: a glowing velvety marimo moss ball drops in; the nearest axolotl
    // paddles up, boops it with its snout, flares its gills bright, and pops a heart
    onTap(x, y, t) {
      const ball = { x, y, bx: x, by: y, vx: 0, vy: 0, born: t, stage: "settle", at: t, chaser: null, boopAt: 0 };
      axoBalls.push(ball);
      if (axoBalls.length > 3) {
        const old = axoBalls.shift();
        if (old.chaser && old.chaser.ball === old) old.chaser.ball = null;
      }
      const e = nearestAnimal(x, y, (o) => !o.ball);
      if (e) {
        e.ball = ball;
        ball.chaser = e;
      }
      addRipple(x, y, { dur: 0.9, maxR: 3.2, chars: "·°", color: AXO_MOSS_LIGHT });
    },
    tick(t, dt) {
      for (let q = axoBalls.length - 1; q >= 0; q--) {
        const b = axoBalls[q];
        const age = t - b.born;
        if (age > 11 || (b.stage === "done" && t - b.at > 2.2)) {
          if (b.chaser && b.chaser.ball === b) b.chaser.ball = null;
          axoBalls.splice(q, 1);
          continue;
        }
        if (b.stage === "settle") {
          b.x = b.bx + Math.sin(age * 2.1) * 0.45 * R.px;
          b.y = b.by + Math.sin(age * 1.4) * 0.35 * R.px;
          if (Math.random() < dt * 2.0) {
            spark(b.x + rand(-1.2, 1.2) * R.px, b.y - 1.4 * R.px, { vy: -rand(10, 22) * R.dpr, wob: 5 * R.dpr, life: rand(0.9, 1.6), ch: "°o·", c: AXO_BUBBLE, a: 0.75 });
          }
        } else if (b.stage === "roll") {
          const drag = Math.pow(0.22, dt);
          b.vx *= drag;
          b.vy *= drag;
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          if (Math.random() < dt * 5) {
            spark(b.x + rand(-1, 1) * R.px, b.y + rand(-1, 1) * R.px, { vy: -rand(6, 16) * R.dpr, life: rand(0.7, 1.3), ch: pick(SPARK_CHARS_B), c: AXO_MOSS_LIGHT, a: 0.85 });
          }
          if (t - b.at > 1.8) {
            b.stage = "done";
            b.at = t;
          }
        }
      }
    },
    steer(e, t) {
      const b = e.ball;
      if (!b) return false;
      if (b.stage !== "settle") {
        e.ball = null;
        return false;
      }
      const snout = spritePoint(e, 10, 0, AXO_PT);
      const dx = b.x - snout.x;
      const dy = b.y - snout.y;
      const d = hypot2(dx, dy) || 1;
      const k = scaleFor(e) * R.cell;
      if (d < 3.2 * k) {
        const ang = Math.atan2(b.y - e.y, b.x - e.x);
        const spd = 88 * R.dpr;
        b.vx = Math.cos(ang) * spd;
        b.vy = Math.sin(ang) * spd;
        b.stage = "roll";
        b.at = t;
        e.happyAt = t;
        e.ball = null;
        heartPop(snout.x, snout.y - 3.5 * k, e.pal.gill);
        for (let n = 0; n < 8; n++) {
          const a = rand(0, TAU);
          const s = rand(18, 48) * R.dpr;
          spark(b.x, b.y, { vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.6, 1.1), ch: pick(SPARK_CHARS_B), c: AXO_MOSS_LIGHT, a: 0.9, drag: 0.45 });
        }
        return false;
      }
      const aim = Math.atan2(b.y - e.y, b.x - e.x);
      STEER.dx = Math.cos(aim);
      STEER.dy = Math.sin(aim);
      STEER.boost = d < 14 * k ? 0.95 : 1.55;
      STEER.turn = 3.2;
      STEER.crowd = 0.4;
      return true;
    },
    over(t) {
      // a velvety moss ball, rolling as it goes, trailing tiny pearls of air
      for (const b of axoBalls) {
        const age = t - b.born;
        const pop = age < 0.4 ? 1 - Math.pow(1 - age / 0.4, 3) * Math.cos(age * 12) : 1;
        const fade = b.stage === "done" ? clamp(1 - (t - b.at) / 2.2, 0, 1) : clamp((11 - age) / 1.5, 0, 1);
        const a = Math.min(1, age * 5) * fade;
        if (a <= 0.02) continue;
        b.roll = (b.roll || 0) + Math.hypot(b.vx, b.vy) * 0.0009 * (b.vx < 0 ? -1 : 1);
        fxGlow(b.x, b.y, 8, AXO_MOSS, 0.26 * a);
        const c = Math.cos(b.roll);
        const s = Math.sin(b.roll);
        fxSprite(b.x, b.y, 4.4, (u, v) => {
          const r = hypot2(u, v);
          const x = u * c + v * s;
          const y = -u * s + v * c;
          const fuzz = 3.1 + 0.55 * vnoise(Math.cos(Math.atan2(y, x)) * 6 + 9, Math.sin(Math.atan2(y, x)) * 6 + 9, 5);
          if (r > fuzz) return false;
          // two shiny eyes make it a friend
          if (Math.abs(Math.abs(x) - 1.05) < 0.42 && Math.abs(y - 0.1) < 0.55) return y < -0.1 && x * Math.sign(x) < 1.1 ? hit(WHITE) : hit(AXO_EYE);
          const n = vnoise(x * 1.6 + 20, y * 1.6 + 20, 11);
          const lit = clamp(0.55 - (u + v * 1.6) * 0.14 + (n - 0.5) * 0.55, 0, 1);
          return lit > 0.5 ? hitMix(AXO_MOSS, AXO_MOSS_LIGHT, lit * 2 - 1) : hitMix(AXO_MOSS_DARK, AXO_MOSS, lit * 2);
        }, a, true, pop * settings.size);
      }
    },
    reset() {
      for (const b of axoBalls) if (b.chaser) b.chaser.ball = null;
      axoBalls.length = 0;
    },
  },
  {
    id: "hummingbird",
    label: "Hummingbird",
    swatch: [56, 214, 152],
    side: true,
    tilt: 0.55,
    scale: 1.42,
    radius: 16,
    extent: 12,
    noBokeh: true,
    count: 6,
    speed: 2.9,
    turn: 1.8,
    phaseRate: 56,
    mode: "wander",
    retarget: [2.5, 6],
    direction: 0,
    spread: 0.65,
    trail: { chars: "·°*", color: [152, 240, 200], life: 1.1, at: [[-5, 0]] },
    variants: [
      { body: [38, 194, 130], crown: [68, 228, 160], throat: [255, 62, 130], belly: [194, 246, 220], wing: [134, 236, 222], tail: [28, 118, 142] },
      { body: [50, 144, 240], crown: [96, 190, 255], throat: [255, 198, 62], belly: [208, 236, 255], wing: [152, 214, 255], tail: [48, 92, 184] },
      { body: [172, 82, 242], crown: [216, 136, 255], throat: [255, 102, 190], belly: [238, 212, 255], wing: [224, 178, 255], tail: [110, 56, 178] },
      { body: [42, 198, 206], crown: [94, 236, 240], throat: [255, 118, 82], belly: [202, 250, 248], wing: [152, 242, 248], tail: [34, 126, 152] },
      { body: [92, 202, 80], crown: [144, 236, 118], throat: [255, 154, 48], belly: [220, 250, 196], wing: [178, 242, 160], tail: [48, 126, 86] },
    ],
    prep(e, sway, t) {
      // about nine beats a second, faster still at a flower: a true whirr
      e.wing = Math.sin(e.phase);
      e.beat = Math.cos(e.phase) >= 0 ? 1 : -1; // which way the blade is sweeping
      e.phaseMod = e.sipping ? 1.2 : e.dart ? 1.3 : 1;
      e.bob = Math.sin(t * 1.7 + e.seed);
      e.shimmer = t * 2 + e.seed;
      e.speedMod = 0.9;
      // upright and tail fanned while hovering, stretched out flat in a dart
      const want = e.dart ? 0 : 1;
      e.hover = e.hover === undefined ? want : e.hover + (want - e.hover) * 0.22;
      const pitch = lerp(0.02, -0.52, e.hover);
      e.pCos = Math.cos(pitch);
      e.pSin = Math.sin(pitch);
    },
    sample(e) {
      // apply the hover pitch inside the local frame (keeps the mirroring)
      const lu = SCRATCH_F[0];
      const lv = SCRATCH_F[1];
      if (lu * lu + lv * lv > 110) return false;
      const u = lu * e.pCos - lv * e.pSin;
      const v = lu * e.pSin + lv * e.pCos;
      const P = e.pal;
      // the near wing: a blade swept so fast that it leaves a fan of light
      const wx = u - 0.2;
      const wy = v + 0.75;
      const wr = hypot2(wx, wy);
      let fan = 0;
      let fr = 0;
      if (wr < 8.4 && wr > 0.3 && wy < 3.4) {
        const ang = Math.atan2(wy, wx);
        const mid = -2.02;
        let d = ang - mid;
        if (d < -Math.PI) d += TAU;
        if (d > -1.0 && d < 1.0) {
          const len = 8.2 * (1 - 0.18 * d * d);
          fr = wr / len;
          if (fr < 1) {
            const blade = (d - 0.86 * e.wing) * wr;
            const bw = 0.35 + 1.25 * Math.sin(Math.PI * Math.min(1, 0.1 + 0.82 * fr));
            if (blade > -bw * 1.3 && blade < bw * 0.6) {
              // the blade itself, with its long feathers
              const f = Math.abs((((d - 0.86 * e.wing) * 7 + 50) % 1) - 0.5);
              if (blade > bw * 0.2) return hitMix(P.wing, WHITE, 0.55, 0.97);
              return hitMix(P.body, P.wing, clamp(fr * 1.7, 0, 1), 0.94, 0, f < 0.12 ? 0.74 : 1);
            }
            // everything the blade has just swept glows, brightest right behind it
            const back = (0.86 * e.wing - d) * e.beat;
            fan = (0.2 + 0.5 * (back > 0 ? Math.exp(-back * 1.5) : 0)) * (0.35 + 0.65 * fr) * (Math.sin(d * 26) > 0 ? 1 : 0.65);
          }
        }
      }
      // a round head, a bright eye with a white fleck behind it, a needle of a bill
      const hd = ell(u, v, 2.75, -1.7, 1.8, 1.62);
      if (hd < 1) {
        if (ell(u, v, 3.25, -1.85, 0.6, 0.58) < 1) return ell(u, v, 3.42, -2.02, 0.24, 0.24) < 1 ? hit(WHITE) : hit(HUM_DARK);
        if (ell(u, v, 2.35, -1.95, 0.34, 0.24) < 1) return hit(WHITE, 0.95);
        if (v > -1.35 && u > 2.1) return hit(P.throat, 1, 0.05, 1.02 + 0.2 * Math.sin(u * 4 + v * 5 + e.shimmer));
        return hit(P.crown, 1, 0.04, hd > 0.75 ? 0.86 : 1.04);
      }
      if (u >= 4.2 && u <= 9.6) {
        const s = (u - 4.2) / 5.4;
        const c = -1.55 + 0.35 * s * s;
        if (Math.abs(v - c) < Math.max(lerp(0.42, 0.2, s), e.thin * 0.6)) return hit(HUM_BEAK, 1, 0, 1 - 0.2 * s);
      }
      // a throat of sequins spilling onto the chest
      const td = ell(u, v, 2.1, -0.35, 1.55, 1.15);
      if (td < 1) return e.sipping ? hitMix(P.throat, WHITE, 0.25, 1, 0.08, 1.12) : hit(P.throat, 1, 0.06, 0.96 + 0.24 * Math.sin(u * 5) * Math.sin(v * 5 + e.shimmer));
      // body: iridescent back, pale belly, tapering to the tail
      const c = 0.35 + 0.05 * u * u * (u < 0 ? 1 : 0.4);
      const w = u > 0.2 ? 1.85 * Math.sqrt(Math.max(0, 1 - sq((u - 0.2) / 2.6))) : u > -4.6 ? 0.55 + 1.3 * Math.pow(1 - (0.2 - u) / 4.8, 0.9) : 0;
      const y = v - c;
      if (w > 0 && y > -w && y < w) {
        if (y > 0.2 * w) return hitMix(P.belly, P.body, clamp(-u * 0.2, 0, 0.7), 1, 0.02, y > w * 0.72 ? 0.84 : 1);
        const sc = Math.sin(u * 3.4 + ((v * 1.7) | 0) * 1.5) > 0.45;
        const m = fan > 0 ? fan : 0;
        return hitMix(P.body, m ? P.wing : P.crown, m ? m : sc ? 0.7 : 0.1, 1, 0.03, y < -w * 0.7 ? 1.1 : 0.96);
      }
      // a tail of five feathers, fanning wide when it hovers
      if (u < -3.4 && u > -9.6) {
        const tx = -3.4 - u;
        const ty = v - 1.05;
        const sp = 0.1 + 0.13 * e.hover + 0.03 * e.bob;
        const q = clamp(Math.round((Math.atan2(ty, tx) - 0.12) / sp), -2, 2);
        const a = 0.12 + q * sp;
        const x = tx * Math.cos(a) + ty * Math.sin(a);
        const yy = Math.abs(-tx * Math.sin(a) + ty * Math.cos(a));
        const L = 5.6 - 0.28 * q * q;
        if (x < L && yy < Math.max(0.6, e.thin * 0.7) * (x > L - 0.8 ? Math.sqrt(Math.max(0, (L - x) / 0.8)) : 1)) {
          if (x > L - 1 && q) return hit(WHITE, 0.95, 0, 0.92);
          return hit(q & 1 ? P.body : P.tail, 1, 0, 0.95);
        }
      }
      if (fan > 0) return hitMix(P.wing, WHITE, 0.2, fan);
      return false;
    },
    // tap: a trumpet flower comes down on its vine. The moment it opens, the birds
    // around rush to it: two drink at once, the others hover behind for their turn
    onTap(x, y, t) {
      const col = pick(HUM_BLOOM_COLOURS);
      humFlowers.push({ x, y, born: t, until: t + 12, c: col.c, hi: col.hi, called: false, spots: [null, null], queue: [] });
      if (humFlowers.length > 3) humFlowers.shift();
      for (let q = 0; q < 10; q++) {
        const a = rand(0, TAU);
        const s = rand(14, 42) * R.dpr;
        spark(x, y, { vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.6, 1.2), ch: pick(SPARK_CHARS_B), c: HUM_NECTAR, a: 0.9, drag: 0.45 });
      }
    },
    tick(t, dt) {
      for (let q = humFlowers.length - 1; q >= 0; q--) {
        const fl = humFlowers[q];
        if (t > fl.until) {
          humFlowers.splice(q, 1);
          continue;
        }
        if (!fl.called && t > fl.born + 0.75) {
          fl.called = true;
          const near = liveAnimals()
            .filter((o) => !o.flower)
            .sort((o, p) => hypot2(o.x - fl.x, o.y - fl.y) - hypot2(p.x - fl.x, p.y - fl.y))
            .slice(0, 4);
          near.forEach((o, n) => {
            o.flower = fl;
            o.sipping = false;
            o.goAt = t + n * 0.09 + rand(0, 0.14); // not quite all at the same instant
            if (n < 2) {
              // the side it comes from, unless the other bird took it
              const s = o.x < fl.x ? 0 : 1;
              fl.spots[fl.spots[s] ? 1 - s : s] = o;
            } else fl.queue.push(o);
          });
        }
        // a free place at the flower goes to the next in line
        for (let s = 0; s < 2; s++) {
          if (!fl.spots[s] && fl.queue.length && t < fl.until - 2) {
            const o = fl.queue.shift();
            fl.spots[s] = o;
            o.goAt = t + 0.05;
          }
        }
        if (fl.called && !fl.spots[0] && !fl.spots[1] && !fl.queue.length) fl.until = Math.min(fl.until, t + 1.4);
        if (Math.random() < dt * 2.2) {
          spark(fl.x + rand(-1.5, 1.5) * R.px, fl.y + 1.5 * R.px, { vy: rand(8, 20) * R.dpr, wob: 6 * R.dpr, life: rand(0.9, 1.5), ch: "·°", c: HUM_NECTAR, a: 0.72 });
        }
      }
    },
    // They fly the way real ones do: dead still in the air, then a dart so quick
    // you barely see it, and dead still again somewhere else.
    steer(e, t, dt) {
      const k = scaleFor(e) * R.cell;
      if (e.hx === undefined) {
        e.hx = e.x;
        e.hy = e.y;
        e.nextDart = t + rand(0.1, 1.8);
      }
      let fl = e.flower;
      if (fl && (t > fl.until - 0.5 || !humFlowers.includes(fl))) {
        humLeave(e, t);
        fl = null;
      }
      if (e.dart) {
        const d = e.dart;
        const p = clamp((t - d.t0) / d.dur, 0, 1);
        const s = p * p * (3 - 2 * p);
        const arc = Math.sin(Math.PI * p) * d.arc;
        e.x = lerp(d.x0, e.hx, s) - d.uy * arc;
        e.y = lerp(d.y0, e.hy, s) + d.ux * arc;
        if (p >= 1) {
          e.stopAt = t;
          e.stopX = d.ux;
          e.stopY = d.uy;
          e.dart = null;
        }
      } else {
        // holding still, with tiny corrections and a little bounce after braking
        const since = t - (e.stopAt === undefined ? -9 : e.stopAt);
        const br = Math.exp(-since * 9) * Math.sin(since * 26) * 9 * R.dpr;
        const j = (e.sipping ? 0.5 : 1) * R.dpr;
        e.x = e.hx + (e.stopX || 0) * br + (Math.sin(t * 5.3 + e.seed) * 1.6 + Math.sin(t * 12.1 + e.seed * 2) * 0.8) * j;
        e.y = e.hy + (e.stopY || 0) * br + (Math.sin(t * 4.1 + e.seed * 3) * 2.4 + Math.sin(t * 10.7 + e.seed) * 0.8) * j;
      }

      let look = 0; // where it wants to face
      if (fl) {
        const s = fl.spots[0] === e ? 0 : fl.spots[1] === e ? 1 : -1;
        const w = fl.queue.indexOf(e);
        const side = s >= 0 ? (s ? 1 : -1) : w % 2 ? 1 : -1;
        const tx = fl.x + side * (s >= 0 ? 9.6 : 23) * k;
        const ty = fl.y + (s >= 0 ? 4.6 * R.px * settings.size - 1.4 * k : (w % 2 ? -8 : 9) * k);
        look = -side;
        if (t >= e.goAt && !e.dart && hypot2(e.hx - tx, e.hy - ty) > 0.6 * k) humDart(e, tx, ty, t, 1.35);
        else if (s >= 0 && !e.dart && t >= e.goAt && !e.sipping && hypot2(e.hx - tx, e.hy - ty) <= 0.6 * k) {
          e.sipping = true;
          e.sipAt = t;
          e.sipFor = rand(1.5, 2.3);
        }
        if (s < 0 && !e.dart && t > e.goAt + 0.7 && Math.random() < dt * 1.6) {
          // impatient: a quick feint toward the flower and back
          e.stopAt = t;
          e.stopX = -side * 1.8;
          e.stopY = 0;
        }
        if (e.sipping) {
          if (Math.random() < dt * 10) {
            const bk = spritePoint(e, 7.8, -1.1, HUM_PT);
            spark(bk.x, bk.y, { vx: rand(-14, 14) * R.dpr, vy: rand(12, 34) * R.dpr, grav: 45 * R.dpr, life: rand(0.5, 0.9), ch: pick(SPARK_CHARS_B), c: HUM_NECTAR, a: 0.95 });
          }
          if (t - e.sipAt > e.sipFor) {
            const top = spritePoint(e, 1.5, -3.5, HUM_PT);
            heartPop(top.x, top.y - 2 * k, fl.c);
            humLeave(e, t);
            e.nextDart = t; // off like a shot
          }
        }
      } else if (!e.dart && t >= e.nextDart && settings.speed > 0.03) {
        // now and then a tiny sidestep, mostly a real dart across the garden
        if (Math.random() < 0.35) humDart(e, clamp(e.hx + rand(-7, 7) * k, 6 * k, R.W - 6 * k), clamp(e.hy + rand(-5, 5) * k, 8 * k, R.H * 0.86), t, 0.7);
        else {
          const spot = humSpot(e, k);
          humDart(e, spot.x, spot.y, t, 1);
        }
        const calm = Math.max(0.3, settings.speed);
        e.nextDart = t + (Math.random() < 0.3 ? rand(0.35, 0.7) : rand(1, 3)) / calm;
      }
      // short hops can go sideways or backwards; long ones turn the bird round
      if (e.dart && e.dart.long) look = e.dart.ux >= 0 ? 1 : -1;
      if (look) e.look = look;
      const f = e.look || (e.face >= 0 ? 1 : -1);
      e.face = clamp(e.face + clamp(f - e.face, -dt * 11, dt * 11), -1, 1);
      e.heading = e.dart && e.dart.long ? Math.atan2(e.dart.uy, e.dart.ux) : f > 0 ? 0 : Math.PI;
      return HELD;
    },
    over(t) {
      for (const fl of humFlowers) {
        const age = t - fl.born;
        const left = clamp((fl.until - t) / 1.1, 0, 1);
        const open = Math.min(1, age / 0.35);
        const a = left * open;
        if (a <= 0.02) continue;
        const S = settings.size;
        const sway = Math.sin(age * 1.4) * 0.5 * R.px;
        const p = R.px * S;
        // a vine lowers itself from above, curling at the end
        const drop = 1 - Math.pow(1 - Math.min(1, age / 0.6), 3);
        let vx = fl.x - 3 * p;
        let vy = -p;
        for (let q = 1; q <= 24; q++) {
          const s = (q / 24) * drop;
          const x = fl.x + (Math.sin(s * 5 + fl.born) * 1.6 * (1 - s) - 3 * (1 - s)) * p + sway * s;
          const y = (fl.y - 3.6 * p) * s;
          fxSeg(vx, vy, x, y, 0.34 * S, HUM_STEM, a * (0.4 + 0.6 * s), false);
          if (q % 5 === 2) {
            const d = q % 2 ? 1 : -1;
            fxSeg(x, y, x + d * 1.9 * p, y + 0.9 * p, 0.7 * S, HUM_STEM, a * (0.4 + 0.6 * s), false, 0.2);
          }
          vx = x;
          vy = y;
        }
        const z = clamp((age - 0.35) * 2.2, 0, 1);
        if (z <= 0) continue;
        fxGlow(fl.x + sway, fl.y, 10, fl.c, 0.28 * a * z);
        // a trumpet flower: slender tube, flared bell with curled lips, golden stamens
        fxSprite(fl.x + sway, fl.y, 7, (u, v) => {
          const au = Math.abs(u);
          if (v > 2.6 && v < 5.2 && (au < 0.2 || Math.abs(au - (v - 2.6) * 0.42) < 0.2)) return hit(HUM_NECTAR);
          if (v > 5 && v < 5.8 && (au < 0.42 || Math.abs(au - 1.1) < 0.42)) return hit(HUM_NECTAR, 1, 0, 1.1);
          if (v < -4 || v > 3.6) return false;
          const w = v < -2.6 ? 0.9 : 1 + 3.4 * Math.pow((v + 2.6) / 6, 2.1);
          const lip = v > 2.2 ? 0.5 * Math.cos(u * 1.9) : 0;
          if (au > w || v > 3 + lip) return false;
          if (v < -2.8) return hit(HUM_STEM);
          const fold = 0.88 + 0.16 * Math.cos((u / w) * 9);
          return hitMix(fl.c, fl.hi, clamp((v + 1) / 4.4, 0, 1), 1, 0, fold * (au / w > 0.82 ? 0.85 : 1));
        }, a, true, S * z);
      }
    },
    reset() {
      for (const e of entities) {
        e.flower = null;
        e.sipping = false;
      }
      humFlowers.length = 0;
    },
  },
  {
    id: "squid",
    label: "Giant squid",
    swatch: [64, 190, 160],
    side: true,
    tilt: 0.1,
    noBokeh: true,
    scale: 0.86,
    radius: 30,
    extent: 28,
    count: 2,
    speed: 1.25,
    turn: 0.36,
    phaseRate: 0.98,
    mode: "flow",
    direction: 90,
    spread: 0.1,
    zRange: [0.55, 1],
    keepInView: true,
    trail: { chars: "·°", color: [90, 190, 170], life: 2.0, at: [[-22, 0]] },
    variants: [
      { mantle: [30, 96, 98], hi: [96, 206, 186], dark: [8, 34, 40], glow: [186, 255, 230], eye: [236, 255, 206] },
      { mantle: [150, 44, 34], hi: [240, 122, 76], dark: [60, 12, 14], glow: [255, 214, 150], eye: [255, 230, 160] },
      { mantle: [46, 70, 120], hi: [122, 170, 226], dark: [14, 22, 50], glow: [190, 230, 255], eye: [220, 240, 255] },
    ],
    prep(e, sway, t) {
      const c = (e.phase / TAU) % 1;
      const jet = c < 0.25 ? Math.sin((c / 0.25) * Math.PI * 0.5) : Math.max(0, Math.cos(((c - 0.25) / 0.75) * Math.PI * 0.5));
      e.jet = jet;
      e.speedMod = 0.52 + 1.25 * (c > 0.2 && c < 0.55 ? Math.sin(((c - 0.2) / 0.35) * Math.PI) : 0.12);
      const fl = e.flashAt === undefined ? 99 : t - e.flashAt;
      e.flash = fl < 0.22 ? fl / 0.22 : Math.exp(-(fl - 0.22) / 2.0);
      if (e.flash < 0.01) e.flash = 0;
      const al = e.alarmAt === undefined ? 99 : t - e.alarmAt;
      e.alarm = al < 0.85 ? 1 - al / 0.85 : 0;
    },
    sample(e) {
      return squidShape(e, e.pal, SCRATCH_F[0], SCRATCH_F[1]);
    },
    // tap: giant squid flashes bioluminescent photophores, blasts an indigo ASCII ink cloud & jets away
    onTap(x, y, t) {
      const e = nearestAnimal(x, y);
      if (!e) return;
      const dx = e.x - x;
      const dy = e.y - y;
      const away = Math.atan2(dy, dx);
      e.escape = { dir: away, until: t + 1.65 };
      e.flashAt = t;
      e.alarmAt = t;
      e.phase = Math.floor(e.phase / TAU) * TAU + TAU + 0.22;
      wakeLeviathan(x, y, t);
      squidInks.push({ x: e.x, y: e.y, born: t, until: t + 5.8, seed: (Math.random() * 1e6) | 0 });
      if (squidInks.length > 4) squidInks.shift();
      for (let q = 0; q < 18; q++) {
        const a = rand(0, TAU);
        const sp = rand(18, 56) * R.dpr;
        spark(e.x, e.y, { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(1.1, 2.4), ch: "@#%&~*", c: q % 3 === 0 ? SQUID_GLOW : SQUID_INK_HI, a: 0.92, drag: 0.42 });
      }
      addRipple(x, y, { dur: 0.95, maxR: 4.5, chars: "°·~", color: SQUID_GLOW });
    },
    steer(e, t) {
      const esc = e.escape;
      if (!esc) return false;
      if (t > esc.until) {
        e.escape = null;
        return false;
      }
      const left = clamp((esc.until - t) / 1.65, 0, 1);
      STEER.dx = Math.cos(esc.dir);
      STEER.dy = Math.sin(esc.dir);
      STEER.boost = 1 + 3.0 * left;
      STEER.turn = 5.5;
      STEER.crowd = 0.2;
      return true;
    },
    over(t) {
      // billows of ink: dark, curling clouds with a violet rim, thinning into characters
      for (const k of squidInks) {
        const age = t - k.born;
        const p = age / (k.until - k.born);
        if (p >= 1) continue;
        const r = 4 + 15 * (1 - Math.pow(1 - Math.min(1, age / 2.4), 2.6));
        const a = Math.min(1, age * 5) * clamp(1 - (p - 0.35) / 0.65, 0, 1);
        fxSprite(k.x, k.y, r * 1.3, (u, v) => {
          const n = vnoise(u * 0.26 + k.seed + age * 0.22, v * 0.26 - age * 0.3, 3) * 0.65 + vnoise(u * 0.7 - age * 0.3, v * 0.7 + k.seed, 4) * 0.35;
          const d = hypot2(u, v * 1.15) / r + (n - 0.5) * 0.95;
          if (d > 1) return false;
          if (d > 0.86) return glyph(SQUID_INK_CHARS, SQUID_INK_HI, 0.95 * (1.6 - d));
          if (d > 0.6) return hitMix(SQUID_INK, SQUID_INK_HI, (d - 0.6) * 3.4, 0.85);
          return hit(SQUID_INK, 0.94);
        }, a, true, 1);
      }
      for (const e of liveAnimals()) {
        if (!(e.alarm > 0.05)) continue;
        fxMark(e.x, e.y - 9 * scaleFor(e) * R.cell - (1 - e.alarm) * 2 * R.px, "!", SQUID_ALARM, Math.min(1, e.alarm * 2));
      }
    },
    reset() {
      squidInks.length = 0;
    },
  },
  {
    id: "whale",
    label: "Whale",
    swatch: [88, 148, 224],
    side: true,
    tilt: 0.2,
    scale: 2.05,
    radius: 27,
    extent: 25,
    noBokeh: true,
    count: 2,
    speed: 1.1,
    turn: 0.22,
    phaseRate: 0.68,
    mode: "flow",
    direction: 90,
    spread: 0.06,
    zRange: [0.62, 1],
    keepInView: true,
    trail: { chars: "~·°", color: [130, 214, 248], life: 2.4, at: [[-20, 0]] },
    variants: [
      { back: [44, 66, 96], mid: [74, 104, 138], belly: [214, 230, 240], dark: [16, 26, 44], rim: [150, 214, 236] },
      { back: [38, 74, 92], mid: [66, 116, 132], belly: [206, 234, 234], dark: [12, 30, 42], rim: [142, 232, 226] },
      { back: [58, 62, 98], mid: [92, 98, 142], belly: [220, 222, 242], dark: [22, 24, 46], rim: [178, 190, 246] },
    ],
    prep(e, sway, t) {
      sunOn(e, t);
      // slow, powerful strokes of the tail, with long glides in between
      e.stroke = 0.7 + 0.3 * Math.sin(t * 0.21 + e.seed);
      e.finWave = Math.sin(e.phase * 0.5 + 0.6);
      e.fluke = 0.62 + 0.3 * Math.sin(e.phase - 1.1); // how much of the flukes we see
      e.time = t;
      const sg = e.songAt === undefined ? 99 : t - e.songAt;
      e.song = sg < 0.3 ? sg / 0.3 : Math.exp(-(sg - 0.3) / 2.8);
      if (e.song < 0.01) e.song = 0;
      e.speedMod = 0.85 + 0.25 * Math.max(0, Math.sin(e.phase)) + 0.14 * e.song;
    },
    sample(e) {
      if (!this.shape(e)) return false;
      // the back takes the light, the belly keeps the blue of the deep
      const k = 0.78 + 0.46 * e.sun - 0.02 * Math.max(0, SCRATCH_F[1]);
      out.r *= k * 0.96;
      out.g *= k;
      out.b *= k * 1.03;
      return true;
    },
    shape(e) {
      const u = SCRATCH_F[0];
      const v = SCRATCH_F[1];
      if (u > 14.6 || u < -24.5 || v > 14 || v < -8.5) return false;
      const P = e.pal;
      const sg = e.song;
      // the stroke travels down the back and grows toward the tail
      const q = u < 3 ? (3 - u) / 21 : 0;
      const w = v - 2.7 * e.stroke * Math.sin(e.phase - q * 1.7) * q * q;
      const near = whaleFlipper(e, P, u, v, 0);
      if (near) return near;
      // broad flukes in perspective: the near lobe hangs lower and looks bigger
      if (u < -16.2) {
        const low = w > 0;
        const r = (low ? w : -w) / ((low ? 6.6 : 5.2) * e.fluke);
        if (r < 1) {
          const lead = -16.4 - 4.9 * Math.pow(r, 1.3);
          const trail = -20.3 - 2.2 * Math.sqrt(r) + 1.5 * Math.exp(-r * r * 60) + 0.16 * Math.sin(r * 30);
          if (u < lead && u > trail) {
            if (lead - u < 0.34) return hit(P.rim, 1, 0, low ? 0.72 : 0.9);
            const m = vnoise(u * 0.9 + 40, r * 6, e.seed & 255);
            if (low && m > 0.62) return hit(P.belly, 1, 0, 0.62);
            return hitMix(P.back, P.mid, low ? 0.25 : 0.65, 1, 0.02, 0.92 + 0.15 * sg);
          }
        }
      }
      // the body between its two outlines
      if (u < 14 && u > -17.9) {
        const x = (14 - u) * 4;
        const i = x | 0;
        const f = x - i;
        const top = WHALE_TOP[i] + (WHALE_TOP[i + 1] - WHALE_TOP[i]) * f;
        const bot = WHALE_BOT[i] + (WHALE_BOT[i + 1] - WHALE_BOT[i]) * f;
        if (w > top && w < bot) {
          const h = (w - top) / (bot - top); // 0 back .. 1 belly
          // the jaw: nearly straight, then dropping behind the eye
          const jaw = u > 5.2 ? 0.75 + 0.05 * (14 - u) + (u < 7.4 ? sq(7.4 - u) * 0.34 : 0) : 99;
          if (ell(u, w, 5.0, 1.0, 0.44, 0.34) < 1) return ell(u, w, 5.14, 0.9, 0.15, 0.13) < 1 ? hit(WHITE) : hit(WHALE_EYE);
          if (ell(u, w, 5.0, 1.0, 0.85, 0.66) < 1) return hit(P.back, 1, 0, 0.72);
          if (Math.abs(w - jaw) < 0.17) return hit(P.dark, 1, 0, 1);
          const n = vnoise(u * 0.55 + 30, w * 0.7 + 30, e.seed & 511);
          const fine = vnoise(u * 2.1 + 9, w * 2.1 + 9, 77);
          // white throat with long pleats, running from the chin to the navel
          const edge = u > 5.2 ? jaw : 2.1 + 0.12 * (5.2 - u) + (n - 0.5) * 1.7;
          if (w > edge && u > -9.5) {
            const pl = ((w - edge * 0.35) / Math.max(0.6, bot - edge * 0.35)) * 8;
            const groove = u > -3.5 + n * 2 && pl - Math.floor(pl) < 0.26;
            const lit = (1.02 - 0.42 * smooth(0.55, 1, h)) * (groove ? 0.6 : 1);
            return sg > 0 ? hitMix(P.belly, WHALE_SONG_CORE, sg * 0.4, 1, 0.01, lit) : hit(P.belly, 1, 0.01, lit);
          }
          // knobs on the snout and lower lip, each with its little highlight
          if (u > 7 && u < 13.4) {
            const kx = u * 0.8 + (w > top + 0.95 ? 0.5 : 0);
            const kf = kx - Math.floor(kx) - 0.5;
            const ky = w > top + 0.95 ? w - top - 1.35 : w - top - 0.5;
            if (kf * kf + ky * ky * 1.5 < 0.055) return hit(P.rim, 1, 0, 0.86);
          }
          // light from the surface rests on the back and wanders over it
          if (w - top < 0.3) return hit(P.rim, 1, 0, u > -15 ? 0.95 : 0.7);
          const net = h < 0.4 ? caustics(u * 0.42, w * 0.55, e.time * 1.4, 23) * (1 - h * 2.5) : 0;
          if (net > 0.12) return hitMix(P.mid, P.rim, net * 0.75, 1, 0.01, 1);
          if (fine > 0.87 && u < 6) return hit(P.mid, 1, 0, 1.2); // old scars
          return hitMix(P.mid, P.back, clamp(h * 2 + (n - 0.5) * 0.7, 0, 1), 1, 0.02, (h > 0.75 ? 0.74 : 1) + 0.2 * sg);
        }
      }
      // the far flipper, half lost in the blue
      return whaleFlipper(e, P, u, v, 1);
    },
    // tap: the nearest whale sings and lets out a burst of bubbles; the other one answers
    onTap(x, y, t) {
      const e = nearestAnimal(x, y);
      const sx = e ? e.x + Math.cos(spriteAngle(e)) * 7 * scaleFor(e) * R.cell : x;
      const sy = e ? e.y - 4 * scaleFor(e) * R.cell : y;
      whaleSongs.push({ x: sx, y: sy, born: t, until: t + 5.8, echoed: new Set() });
      if (whaleSongs.length > 3) whaleSongs.shift();
      if (e) {
        e.songAt = t;
        // a burst of air from the blowhole, racing up toward the light
        const p = spritePoint(e, 6.4, -2.6);
        for (let q = 0; q < 34; q++) {
          spark(p.x + rand(-1.6, 1.6) * R.px, p.y - rand(0, 2) * R.px, {
            vx: rand(-9, 9) * R.dpr,
            vy: -rand(24, 92) * R.dpr,
            wob: 16 * R.dpr,
            drag: 0.8,
            life: rand(1.8, 4),
            ch: "°oO°",
            c: WHALE_SONG_CORE,
            a: rand(0.5, 0.95),
          });
        }
      }
    },
    tick(t) {
      for (let q = whaleSongs.length - 1; q >= 0; q--) {
        const ws = whaleSongs[q];
        if (t > ws.until) {
          whaleSongs.splice(q, 1);
          continue;
        }
        const r = (t - ws.born) * 145 * R.dpr;
        for (const o of liveAnimals()) {
          if (ws.echoed.has(o) || hypot2(o.x - ws.x, o.y - ws.y) > r) continue;
          ws.echoed.add(o);
          o.songAt = t;
        }
      }
    },
    over(t) {
      // the song: slow rings of light, each with its own ripple of notes
      for (const ws of whaleSongs) {
        const age = t - ws.born;
        const left = clamp((ws.until - t) / 1.8, 0, 1);
        for (let ring = 0; ring < 4; ring++) {
          const ra = age - ring * 0.5;
          if (ra <= 0) continue;
          const r = (2 + ra * 13) * R.px;
          const a = left * Math.exp(-ra / 2.4) * (1 - ring * 0.16);
          if (a < 0.03) continue;
          fxRing(ws.x, ws.y, r, 2.6, WHALE_SONG_DEEP, 0.42 * a);
          fxRing(ws.x, ws.y, r, 0.65, ring ? WHALE_SONG : WHALE_SONG_CORE, 0.7 * a);
          const n = Math.max(8, Math.ceil((TAU * r) / (R.px * 5)));
          for (let q = 0; q < n; q++) {
            const ang = (q / n) * TAU + ring;
            const w = r + Math.sin(ang * 6 + ra * 4) * 0.9 * R.px;
            glyphCell(((ws.x + Math.cos(ang) * w) / R.cell) | 0, ((ws.y + Math.sin(ang) * w) / R.cell) | 0, "♪~°·"[(q + ring) % 4], WHALE_SONG_CORE, a, true);
          }
        }
      }
    },
    reset() {
      whaleSongs.length = 0;
    },
    steer(e, t, dt) {
      // each keeps to its own depth, so they never swim through one another
      const k = scaleFor(e) * R.cell;
      const all = liveAnimals();
      const n = all.length;
      const lane = R.H * (n < 2 ? 0.5 : lerp(0.27, 0.74, all.indexOf(e) / (n - 1)));
      const off = lane + Math.sin(t * 0.07 + e.seed) * R.H * 0.04 - e.y;
      if (e.lane !== n) {
        // just arrived: straight to its depth
        if (e.lane === undefined) e.y += off;
        e.lane = n;
      } else e.y += clamp(off * 0.12, -4 * k, 4 * k) * dt;
      return false;
    },
  },
  {
    id: "phoenix",
    label: "Phoenix",
    swatch: [255, 142, 48],
    empty: true, // a single great bird, drawn feather by feather in over()
    upright: true,
    noBokeh: true,
    scale: 1,
    radius: 6,
    count: 0,
    speed: 0,
    turn: 0,
    phaseRate: 1,
    mode: "flow",
    direction: 0,
    spread: 0.1,
    trail: { chars: "·", color: [255, 178, 72], life: 1, at: [[0, 0]] },
    variants: [{ body: [255, 142, 48] }],
    prep() {},
    sample() {
      return false;
    },
    // tap: a spark becomes a little bird of fire, which climbs to the phoenix and is
    // taken in; the great wings open wide, the sun flares and burning feathers fall
    onTap(x, y, t) {
      phxSouls.push({ x, y, x0: x, y0: y, born: t, dur: 1.7, side: x < R.W / 2 ? -1 : 1, h: 0 });
      if (phxSouls.length > 6) phxSouls.shift();
      for (let q = 0; q < 12; q++) {
        const a = rand(0, TAU);
        const s = rand(14, 50) * R.dpr;
        spark(x, y, { vx: Math.cos(a) * s, vy: Math.sin(a) * s - 20 * R.dpr, life: rand(0.5, 1.2), ch: "*'·", c: q % 2 ? PHX_GOLD : PHX_FLAME, a: 0.95, drag: 0.5 });
      }
    },
    tick(t, dt) {
      const p = phx;
      if (p.born === null) p.born = t;
      const h = phxHome();
      // it hangs before the sun on slow wings, rising a little with every stroke
      p.power = Math.max(0, p.power - dt / 3.2);
      p.phase += dt * (1.15 + 1.5 * p.power) * lerp(0.5, 1.25, clamp(settings.speed / 1.6, 0, 1));
      p.x = h.x + (Math.sin(t * 0.13) * 1.1 + Math.sin(t * 0.31) * 0.4) * h.k;
      p.y = h.y + (Math.sin(t * 0.19) * 1.4 + 1.5 * Math.sin(p.phase - 1.9) - 2.2 * p.power) * h.k;
      p.lean = 0.05 * Math.cos(t * 0.13);
      for (let q = phxSouls.length - 1; q >= 0; q--) {
        const s = phxSouls[q];
        const f = (t - s.born) / s.dur;
        if (f >= 1) {
          phxSouls.splice(q, 1);
          p.power = 1;
          p.flareAt = t;
          // burning feathers scattered from both wings
          for (let n = 0; n < 46; n++) {
            const u = rand(-1, 1);
            spark(p.x + u * 44 * h.k, p.y - Math.abs(u) * rand(2, 20) * h.k, { vx: rand(-26, 26) * R.dpr, vy: rand(-30, 26) * R.dpr, grav: 13 * R.dpr, wob: 26 * R.dpr, drag: 0.6, life: rand(1.6, 3.8), ch: pick(PHX_ASH), c: pick([PHX_GOLD, PHX_FLAME, PHX_WHITE]), a: 0.95 });
          }
          continue;
        }
        const e = f * f * (3 - 2 * f);
        const ox = s.x;
        const oy = s.y;
        const arc = Math.sin(e * Math.PI) * 18 * h.k * s.side;
        s.x = lerp(s.x0, p.x, e) + arc + Math.sin(f * 14) * 1.2 * h.k * (1 - f);
        s.y = lerp(s.y0, p.y, e) + Math.sin(e * Math.PI) * 5 * h.k;
        s.h = Math.atan2(s.y - oy, s.x - ox);
        if (Math.random() < dt * 34) spark(s.x, s.y, { vx: rand(-8, 8) * R.dpr, vy: rand(4, 20) * R.dpr, life: rand(0.5, 1.2), ch: "·'*", c: Math.random() < 0.5 ? PHX_GOLD : PHX_FLAME, a: 0.9, drag: 0.5 });
      }
      // embers shed all the time from the trailing edge
      if (Math.random() < dt * 5) {
        const u = rand(-1, 1);
        spark(p.x + u * 36 * h.k, p.y + rand(-6, 10) * h.k, { vx: rand(-6, 6) * R.dpr, vy: rand(4, 18) * R.dpr, wob: 14 * R.dpr, life: rand(1.4, 3), ch: pick(PHX_ASH), c: Math.random() < 0.5 ? PHX_GOLD : PHX_FLAME, a: 0.8, drag: 0.8 });
      }
    },
    over(t) {
      const h = phxHome();
      for (const s of phxSouls) phxSoul(s, t, h.k);
      drawPhoenix(t, h.k * settings.size);
    },
    reset() {
      phxSouls.length = 0;
      phx.born = null;
      phx.power = 0;
      phx.flareAt = -99;
    },
  },
  {
    id: "seahorse",
    label: "Seahorse",
    swatch: [250, 194, 72],
    upright: true,
    scale: 1.3,
    radius: 17,
    extent: 13,
    noBokeh: true,
    count: 6,
    speed: 1.3,
    turn: 0.9,
    phaseRate: 2.3,
    mode: "wander",
    retarget: [3.5, 7.5],
    direction: 0,
    spread: 1,
    trail: { chars: "°·o", color: [244, 212, 130], life: 1.5, at: [[-7, 0]] },
    variants: [
      { body: [226, 160, 50], belly: [255, 226, 150], band: [150, 88, 24], fin: [255, 226, 160], gold: [255, 214, 108], dark: [90, 50, 16] },
      { body: [196, 84, 44], belly: [246, 184, 130], band: [112, 36, 24], fin: [255, 190, 140], gold: [255, 160, 84], dark: [70, 22, 16] },
      { body: [186, 128, 78], belly: [250, 222, 172], band: [112, 66, 42], fin: [220, 200, 170], gold: [230, 196, 130], dark: [48, 32, 24] },
      { body: [206, 82, 104], belly: [255, 190, 190], band: [120, 34, 58], fin: [255, 180, 196], gold: [255, 164, 150], dark: [78, 20, 38] },
      { body: [255, 200, 40], belly: [255, 244, 170], band: [206, 116, 22], fin: [255, 240, 170], gold: [255, 236, 130], dark: [110, 62, 14] },
    ],
    setup(e) {
      e.faceDir = Math.random() < 0.5 ? 1 : -1;
    },
    prep(e, sway, t) {
      sunOn(e, t);
      const want = Math.cos(e.heading) >= 0 ? 1 : -1;
      e.faceDir = want;
      e.tilt = Math.sin(e.phase * 0.42 + e.seed) * 0.14 + (e.latched ? 0.18 * want : 0);
      e.finBuzz = Math.sin(e.phase * 4.2);
      e.curlTight = e.latched ? 1 : 0;
      // the spiral of the tail, worked out once per frame
      const T = e.tail || (e.tail = new Float64Array(38));
      T[0] = -5.2;
      T[1] = -0.55;
      const turns = 1.06 + 0.42 * e.curlTight + 0.06 * Math.sin(e.phase * 0.6);
      for (let k = 0; k < 18; k++) {
        const s = k / 17;
        const ang = -0.42 - s * TAU * turns;
        const rad = lerp(4.3, 0.62, Math.pow(s, 0.72));
        T[k * 2 + 2] = -9.6 + Math.cos(ang) * rad;
        T[k * 2 + 3] = 1.2 + Math.sin(ang) * rad;
      }
      const h = e.happyAt === undefined ? 99 : t - e.happyAt;
      e.happy = h < 1.5 ? Math.sin((h / 1.5) * Math.PI) : 0;
      e.speedMod = 0.72 + 0.32 * Math.sin(e.phase * 0.5);
    },
    sample(e) {
      const u = SCRATCH_F[0];
      const v = SCRATCH_F[1] * (e.faceDir || 1);
      return seahorseShape(e, e.pal, u, v) ? shine(e, u, v, clamp(0.55 + u * 0.05, 0.1, 0.9)) : false;
    },
    // tap: a glowing branching coral sprouts; the nearest seahorse drifts over & curls its tail on it
    onTap(x, y, t) {
      const c = { x, y, born: t, until: t + 13, col: pick(SH_CORAL_COLS), hitcher: null, latchedAt: 0 };
      shCorals.push(c);
      if (shCorals.length > 3) {
        const old = shCorals.shift();
        if (old.hitcher && old.hitcher.coral === old) {
          old.hitcher.coral = null;
          old.hitcher.latched = false;
        }
      }
      const e = nearestAnimal(x, y, (o) => !o.coral);
      if (e) {
        e.coral = c;
        c.hitcher = e;
      }
      addRipple(x, y, { dur: 0.9, maxR: 3.2, chars: "°·", color: c.col });
    },
    tick(t) {
      for (let q = shCorals.length - 1; q >= 0; q--) {
        const c = shCorals[q];
        if (t > c.until) {
          if (c.hitcher && c.hitcher.coral === c) {
            c.hitcher.coral = null;
            c.hitcher.latched = false;
          }
          shCorals.splice(q, 1);
        }
      }
    },
    steer(e, t, dt) {
      const c = e.coral;
      if (!c) {
        e.latched = false;
        return false;
      }
      if (t > c.until - 0.8) {
        e.coral = null;
        e.latched = false;
        return false;
      }
      const k = scaleFor(e) * R.cell;
      const tx = c.x - 1.2 * k * (e.faceDir || 1);
      const ty = c.y - 2.4 * R.px * settings.size - 9.6 * k;
      const dx = tx - e.x;
      const dy = ty - e.y;
      const d = hypot2(dx, dy);
      if (e.latched) {
        e.x = lerp(e.x, tx, Math.min(1, dt * 5));
        e.y = lerp(e.y, ty + Math.sin(t * 2.2 + e.seed) * 0.4 * R.px, Math.min(1, dt * 5));
        e.heading = 0;
        return HELD;
      }
      if (d < 3.0 * k) {
        e.latched = true;
        c.latchedAt = t;
        c.until = Math.max(c.until, t + 6.5);
        e.happyAt = t;
        heartPop(e.x, e.y - 12.5 * k, c.col);
        return HELD;
      }
      STEER.dx = dx / (d || 1);
      STEER.dy = dy / (d || 1);
      STEER.boost = clamp(3 + d / (2.4 * k), 4, 16);
      STEER.turn = 4.5;
      STEER.crowd = 0.4;
      return true;
    },
    over(t) {
      // a coral fan branches out of nothing, its polyps opening one after the other
      for (const c of shCorals) {
        const age = t - c.born;
        const a = clamp((c.until - t) / 1.4, 0, 1) * Math.min(1, age * 4);
        if (a <= 0.02) continue;
        const S = settings.size;
        fxGlow(c.x, c.y - 5 * R.px * S, 11, c.col, 0.2 * a);
        if (!c.twigs) {
          // grown once: [x0, y0, x1, y1, thickness, when]
          c.twigs = [];
          const grow = (x, y, ang, len, w, d) => {
            const x1 = x + Math.sin(ang) * len;
            const y1 = y - Math.cos(ang) * len;
            c.twigs.push([x, y, x1, y1, w, (4 - d) * 0.22]);
            if (d <= 0) return;
            grow(x1, y1, ang - rand(0.3, 0.6), len * rand(0.68, 0.85), w * 0.78, d - 1);
            grow(x1, y1, ang + rand(0.3, 0.6), len * rand(0.68, 0.85), w * 0.78, d - 1);
          };
          grow(0, 0, rand(-0.1, 0.1), 4.4, 0.95, 4);
        }
        const p = R.px * S;
        for (const [x0, y0, x1, y1, w, when] of c.twigs) {
          const g = clamp((age - when) * 4, 0, 1);
          if (g <= 0) continue;
          const sw = Math.sin(age * 1.1 + y0 * 0.2) * 0.05;
          const X0 = c.x + (x0 - y0 * sw) * p;
          const X1 = c.x + (lerp(x0, x1, g) - lerp(y0, y1, g) * sw) * p;
          fxSeg(X0, c.y + y0 * p, X1, c.y + lerp(y0, y1, g) * p, w * S, c.col, a * (0.62 + 0.38 * clamp(-y1 / 9, 0, 1)), false, w * 0.8 * S);
          if (g >= 1 && when > 0.8) {
            const tw = 0.6 + 0.4 * Math.sin(age * 2.4 + x1 * 3);
            fxSeg(X1, c.y + y1 * p, X1, c.y + y1 * p, 0.5 * S, WHITE, a * tw * 0.8, false);
          }
        }
      }
    },
    reset() {
      for (const c of shCorals) {
        if (c.hitcher) {
          c.hitcher.coral = null;
          c.hitcher.latched = false;
        }
      }
      shCorals.length = 0;
    },
  },
  {
    id: "fireflies",
    label: "Fireflies",
    swatch: [212, 255, 92],
    scale: 1.0,
    radius: 8,
    extent: 8,
    noBokeh: true,
    zRange: [0.3, 1],
    count: 18,
    speed: 2.0,
    turn: 1.4,
    phaseRate: 2.4,
    mode: "wander",
    retarget: [1.6, 4.2],
    direction: 0,
    spread: 1,
    trail: { chars: "·°'", color: [210, 255, 110], life: 1.2, at: [[-2, 0]] },
    variants: [
      { glow: [214, 255, 84], core: [255, 255, 214], wing: [212, 236, 206] },
      { glow: [255, 208, 80], core: [255, 250, 214], wing: [240, 224, 188] },
      { glow: [176, 255, 110], core: [246, 255, 220], wing: [204, 236, 204] },
    ],
    prep(e, sway, t) {
      // slow smooth bioluminescent breathing (warmly visible even between flashes)
      const raw = Math.sin(e.phase);
      const pulse = Math.pow(Math.max(0, 0.42 + 0.58 * raw), 1.45);
      const sync = e.syncAt === undefined ? 99 : t - e.syncAt;
      const burst = sync < 0.25 ? sync / 0.25 : Math.exp(-(sync - 0.25) / 1.7);
      e.glow = clamp(Math.max(pulse, burst), 0.4, 1);
      e.flap = Math.sin(t * 22 + e.seed);
      e.speedMod = 0.65 + 0.45 * Math.sin(t * 0.9 + e.seed * 3);
    },
    sample(e) {
      return fireflyShape(e, e.pal, SCRATCH_F[0], SCRATCH_F[1]);
    },
    // tap: sends a golden chime wave that swirls nearby fireflies together in a synchronized flash
    onTap(x, y, t) {
      ffPulses.push({ x, y, born: t, until: t + 5.8, synced: new Set() });
      if (ffPulses.length > 3) ffPulses.shift();
      for (let q = 0; q < 14; q++) {
        const a = rand(0, TAU);
        const sp = rand(12, 36) * R.dpr;
        spark(x, y, { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.9, 1.8), ch: "*°·'", c: FF_GOLD, a: 0.9, drag: 0.5 });
      }
    },
    tick(t) {
      const live = liveAnimals();
      // subtle natural Kuramoto coupling so neighbors drift into glowing waves
      if (live.length > 1) {
        for (let i = 0; i < live.length; i++) {
          const a = live[i];
          let sum = 0;
          let cnt = 0;
          for (let j = 0; j < live.length; j++) {
            if (i === j) continue;
            const b = live[j];
            if (hypot2(a.x - b.x, a.y - b.y) < 28 * R.px) {
              sum += Math.sin(b.phase - a.phase);
              cnt++;
            }
          }
          if (cnt) a.phase += (sum / cnt) * 0.014;
        }
      }
      for (let q = ffPulses.length - 1; q >= 0; q--) {
        const fp = ffPulses[q];
        if (t > fp.until) {
          ffPulses.splice(q, 1);
          continue;
        }
        const r = (t - fp.born) * 210 * R.dpr;
        for (const e of live) {
          if (fp.synced.has(e) || hypot2(e.x - fp.x, e.y - fp.y) > r) continue;
          fp.synced.add(e);
          e.syncAt = t;
          e.phase = Math.floor(e.phase / TAU) * TAU + Math.PI * 0.5;
        }
      }
    },
    steer(e, t) {
      if (!ffPulses.length) return false;
      const fp = ffPulses[ffPulses.length - 1];
      if (t > fp.until - 0.9) return false;
      const dx = fp.x - e.x;
      const dy = fp.y - e.y;
      const d = hypot2(dx, dy) || 1;
      if (d > tapReach() * 1.4) return false;
      const rx = dx / d;
      const ry = dy / d;
      const orbitR = 7.5 * R.px;
      const err = clamp((d - orbitR) / orbitR, -0.8, 1.2);
      STEER.dx = -ry + rx * err * 1.3;
      STEER.dy = rx + ry * err * 1.3;
      STEER.boost = d > orbitR * 1.6 ? 1.45 : 1.05;
      STEER.turn = 2.8;
      STEER.crowd = 0.6;
      return true;
    },
    over(t) {
      for (const fp of ffPulses) {
        const age = t - fp.born;
        const left = clamp((fp.until - t) / 1.4, 0, 1);
        const a = left * Math.exp(-age / 1.6);
        fxGlow(fp.x, fp.y, 7 + Math.sin(age * 3), FF_GOLD, left * 0.4 * Math.exp(-age / 3));
        if (a < 0.03) continue;
        fxRing(fp.x, fp.y, age * 210 * R.dpr, 2.6, FF_AMBER, 0.45 * a);
        fxRing(fp.x, fp.y, age * 210 * R.dpr, 0.7, FF_GOLD, 0.8 * a);
      }
    },
    reset() {
      ffPulses.length = 0;
    },
    under() {
      // each lantern lights the air around it
      for (const e of liveAnimals()) {
        const k = scaleFor(e);
        const x = e.x - Math.cos(e.heading) * 2.4 * k * R.cell;
        const y = e.y - Math.sin(e.heading) * 2.4 * k * R.cell;
        fxGlow(x, y, ((6 + 9 * e.glow) * k) / R.u, e.pal.glow, 0.24 * e.glow * e.fade);
        fxGlow(x, y, ((3 + 2.5 * e.glow) * k) / R.u, e.pal.glow, 0.5 * e.glow * e.fade);
      }
    },
  },
  {
    id: "turtle",
    label: "Sea turtle",
    swatch: [62, 194, 140],
    scale: 1.7,
    radius: 19,
    extent: 15,
    noBokeh: true,
    count: 4,
    speed: 1.65,
    turn: 0.58,
    phaseRate: 1.18,
    mode: "wander",
    retarget: [4.5, 9.5],
    direction: 0,
    spread: 1,
    trail: { chars: "°·o", color: [110, 224, 206], life: 1.8, at: [[-10, 0]] },
    variants: [
      // green turtle, hawksbill, loggerhead
      { shell: [96, 104, 40], scute: [226, 190, 80], rim: [34, 40, 22], skin: [82, 100, 62], spot: [232, 226, 176], ray: [116, 74, 34] },
      { shell: [128, 66, 26], scute: [244, 176, 74], rim: [48, 24, 18], skin: [72, 54, 44], spot: [246, 222, 166], ray: [92, 36, 16] },
      { shell: [170, 74, 36], scute: [244, 142, 74], rim: [62, 30, 26], skin: [150, 104, 60], spot: [250, 220, 158], ray: [104, 46, 30] },
      { shell: [132, 84, 30], scute: [250, 206, 104], rim: [50, 28, 14], skin: [104, 92, 56], spot: [252, 236, 180], ray: [150, 66, 24] },
    ],
    prep(e, sway, t) {
      e.stroke = Math.sin(e.phase);
      e.sweep = Math.cos(e.phase);
      e.speedMod = 0.6 + 0.95 * Math.max(0, -e.stroke);
      const hp = e.happyAt === undefined ? 99 : t - e.happyAt;
      e.happy = hp < 1.2 ? Math.sin((hp / 1.2) * Math.PI) : 0;
      if (e.happy > 0) e.speedMod += 0.45 * e.happy;
    },
    sample(e) {
      return turtleShape(e, e.pal, SCRATCH_F[0], SCRATCH_F[1]) ? shine(e, SCRATCH_F[0], SCRATCH_F[1], 1) : false;
    },
    // tap: a giant iridescent sea bubble bobs up; nearest turtle swims over & boops it -> POP + heart
    onTap(x, y, t) {
      const b = { x, y, bx: x, by: y, born: t, popped: false, popAt: 0, chaser: null };
      turtBubbles.push(b);
      if (turtBubbles.length > 3) {
        const old = turtBubbles.shift();
        if (old.chaser && old.chaser.bubble === old) old.chaser.bubble = null;
      }
      const e = nearestAnimal(x, y, (o) => !o.bubble);
      if (e) {
        e.bubble = b;
        b.chaser = e;
      }
      addRipple(x, y, { dur: 0.85, maxR: 3.0, chars: "°·", color: TURT_BUB_A });
    },
    tick(t) {
      for (let q = turtBubbles.length - 1; q >= 0; q--) {
        const b = turtBubbles[q];
        const age = t - b.born;
        if (b.popped || age > 12) {
          if (b.chaser && b.chaser.bubble === b) b.chaser.bubble = null;
          turtBubbles.splice(q, 1);
          continue;
        }
        b.x = b.bx + Math.sin(age * 1.9) * 0.9 * R.px;
        b.y = b.by - Math.min(age * 4.5 * R.dpr, 18 * R.dpr) + Math.cos(age * 1.3) * 0.4 * R.px;
      }
    },
    steer(e, t) {
      const b = e.bubble;
      if (!b) return false;
      if (b.popped) {
        e.bubble = null;
        return false;
      }
      const snout = spritePoint(e, 7.6, 0, TURT_PT);
      const dx = b.x - snout.x;
      const dy = b.y - snout.y;
      const d = hypot2(dx, dy) || 1;
      const k = scaleFor(e) * R.cell;
      if (d < 3.4 * k) {
        b.popped = true;
        e.happyAt = t;
        e.bubble = null;
        // POP! shimmering ring of droplets + heart
        for (let n = 0; n < 18; n++) {
          const a = (n / 18) * TAU;
          const sp = rand(38, 72) * R.dpr;
          spark(b.x, b.y, { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 0.45, life: rand(0.6, 1.2), ch: "°o·'", c: n % 2 ? TURT_BUB_A : TURT_BUB_B, a: 0.95 });
        }
        addRipple(b.x, b.y, { dur: 1.0, maxR: 5.5, chars: "°·o", color: TURT_BUB_A });
        heartPop(b.x, b.y - 3 * k, TURT_HEART);
        return false;
      }
      const aim = Math.atan2(b.y - e.y, b.x - e.x);
      STEER.dx = Math.cos(aim);
      STEER.dy = Math.sin(aim);
      STEER.boost = d < 16 * k ? 1.05 : 1.65;
      STEER.turn = 2.6;
      STEER.crowd = 0.4;
      return true;
    },
    over(t) {
      for (const b of turtBubbles) {
        if (b.popped) continue;
        const age = t - b.born;
        const pop = age < 0.3 ? 0.35 + 0.65 * Math.sin((age / 0.3) * Math.PI * 0.5) : 1;
        const fade = clamp((12 - age) / 1.5, 0, 1);
        const a = Math.min(1, age * 4) * fade;
        // a trembling pearl of a bubble with a rainbow skin
        const wob = 0.06 * Math.sin(age * 5);
        fxGlow(b.x, b.y, 7.5, TURT_BUB_A, 0.16 * a);
        fxSprite(b.x, b.y, 4.8, (u, v) => {
          const x = u * (1 + wob);
          const y = v * (1 - wob);
          const r = hypot2(x, y) / 4.1;
          if (r > 1) return false;
          if (ell(x, y, -1.5, -1.8, 0.95, 0.55) < 1 || ell(x, y, 1.9, 1.9, 0.4, 0.4) < 1) return hit(WHITE, 0.95);
          const hue = 0.5 + 0.5 * Math.sin(Math.atan2(y, x) * 2 + age * 2.2 + r * 3);
          return hitMix(TURT_BUB_A, TURT_BUB_B, hue, r > 0.86 ? 0.92 : 0.07 + 0.4 * r * r * r);
        }, a, true, pop * settings.size);
      }
    },
    reset() {
      for (const b of turtBubbles) if (b.chaser) b.chaser.bubble = null;
      turtBubbles.length = 0;
    },
  },
];


/* ---------- frogs: flies and tongues ---------- */

const frogFlies = []; // { x, y, bx, by, born, ph, hunter, caught, gone }
const FROG_TONGUE = [255, 122, 152];
const FROG_OUT = 0.16; // seconds for the tongue to shoot out
const FROG_BACK = 0.3; // and to come back with the fly
const FROG_PT = { x: 0, y: 0 };
const FROG_TONGUE_HI = [255, 196, 210];
const FLY_EYE = [240, 80, 70];
// half the width of a frog seen from above: blunt snout, waist, bony hips
const FROG_LINE = whaleLine([[14, 0], [5.2, 0], [5, 0.75], [4.3, 1.6], [3.2, 2.25], [2, 2.5], [0.8, 2.5], [-0.8, 2.85], [-2.4, 2.7], [-3.8, 1.9], [-4.8, 1], [-5.3, 0], [-19, 0]]);

function frogShape(e, P, u, v) {
  const av = v < 0 ? -v : v;
  if (u > 7.4 || u < -15 || av > 9) return false;
  // eyes that bulge out of the outline, a slit of a pupil, a bright glint
  const ed = ell(u, av, 2.9, 2.1, 1.22, 1.12);
  if (ed < 1) {
    if (e.blink > 0.5) return hit(P.skin, 1, 0, 0.8);
    if (ed > 0.72) return hit(P.lid, 1, 0, 1.05);
    if (ell(u, av, 3.3, 2.0, 0.3, 0.3) < 1) return hit(WHITE);
    return ell(u, av, 2.9, 2.35, 0.86, 0.36) < 1 ? hit(FROG_PUPIL) : hit(P.eye, 1, 0, 1.1 - 0.25 * ed);
  }
  const sw = 1 + 0.13 * e.gulp + 0.025 * e.breath;
  if (u < 5.2 && u > -5.3) {
    const x = (14 - u) * 4;
    const i = x | 0;
    const hw = (FROG_LINE[i] + (FROG_LINE[i + 1] - FROG_LINE[i]) * (x - i)) * (u < 2 ? sw : 1);
    if (av < hw) {
      const d = av / hw;
      if (ell(u, av, 4.6, 0.5, 0.18, 0.18) < 1) return hit(P.dark);
      // wet skin: a long shine on one side of the spine, folds along the flanks
      const wet = Math.exp(-sq((v + 0.95) / 0.42)) * (u > -3 && u < 2.4 ? 1 : 0) * smooth(0.42, 0.62, vnoise(u * 1.1 + 30, 3, e.seed & 255));
      let k = 1.1 - 0.42 * d * d * d;
      if (Math.abs(d - 0.62) < 0.07 && u < 1.8) k *= 1.14;
      if (d > 0.84 && u < 2.2) return hit(P.flank, 1, 0, k * 1.1);
      if (P.kind === 1) {
        if (worley(u * 0.55 + 40, v * 0.62 + 40, e.seed & 255).a < 0.3 + 0.08 * (WORLEY.id - 0.5)) return hit(P.dark, 1, 0, 1.1);
      } else if (P.kind === 2) {
        const b = Math.abs(((u + 7.2) % 3.6) - 1.8 + 0.4 * Math.sin(v * 1.6));
        if (b < 0.72) return hit(P.dark, 1, 0, 1.2);
      } else if (P.kind === 3) {
        if (Math.abs(v) < 0.24) return hit(P.belly);
        if (worley(u * 0.6 + 40, v * 0.7 + 40, e.seed & 255).a < 0.24) return hit(P.dark);
      } else if (hash2(Math.round(u * 1.6), Math.round(v * 1.6), e.seed & 63) > 0.93) return hit(P.belly, 1, 0, 1.05);
      if (wet > 0.3) return hitMix(P.skin, WHITE, wet * 0.6, 1, 0, 1.05);
      return hit(P.skin, 1, 0, k);
    }
  }
  // slender arms, each finger ending in a sticky disc
  const x = e.ext;
  if (u > -3.4 && u < 5.8 && av > 1.6) {
    const ex = 0.7 - 1.5 * x;
    const ey = 4.3;
    const hx = 2.9 - 3 * x;
    const hy = 5.7 - 0.6 * x;
    if (segDist(u, av, 1.4, 2.2, ex, ey) < 0.62) return hit(P.skin, 1, 0, 0.88);
    if (segDist(u, av, ex, ey, hx, hy) < 0.45) return hit(P.limb, 1, 0, 0.95);
    for (let q = 0; q < 4; q++) {
      const an = -0.75 + q * 0.52;
      const tx = hx + Math.cos(an) * 1.5;
      const ty = hy + Math.sin(an) * 1.5;
      if (ell(u, av, tx, ty, 0.42, 0.42) < 1) return hit(P.toe, 1, 0, 1.1);
      if (segDist(u, av, hx, hy, tx, ty) < Math.max(0.18, e.thin * 0.36)) return hit(P.toe, 1, 0, 0.92);
    }
  }
  // back legs: folded like a Z, then one long line from hip to toe
  const kx = lerp(0.3, -7.4, x);
  const ky = lerp(5.5, 3.5, x);
  const ax = lerp(-4.7, -11, x);
  const ay = lerp(3.9, 2.4, x);
  const t1 = segDist(u, av, -3.9, 1.5, kx, ky);
  const taper = 1.12 - 0.36 * clamp((av - 1.5) / 4, 0, 1);
  if (t1 < taper) return hit(P.kind && Math.sin((u * 0.6 + av) * 2.6) > 0.6 ? P.dark : P.limb, 1, 0, 1.08 - 0.34 * (t1 / taper));
  const t2 = segDist(u, av, kx, ky, ax, ay);
  if (t2 < 0.74) return hit(P.kind && Math.sin((u - av) * 2.4) > 0.6 ? P.dark : P.limb, 1, 0, 1.02 - 0.3 * t2);
  const bx = lerp(-3.2, -13.6, x);
  const by = lerp(6.4, 3.4, x);
  if (segDist(u, av, ax, ay, bx, by) < 0.42) return hit(P.limb, 1, 0, 0.85);
  for (let q = 0; q < 5; q++) {
    const an = lerp(0.35 + q * 0.42, 2.3 + q * 0.36, x);
    const L = q === 3 ? 2.2 : 1.6;
    const tx = bx + Math.cos(an) * L;
    const ty = by + Math.sin(an) * L;
    if (ell(u, av, tx, ty, 0.38, 0.38) < 1) return hit(P.toe, 1, 0, 1.1);
    if (segDist(u, av, bx, by, tx, ty) < Math.max(0.17, e.thin * 0.34)) return hit(P.toe, 1, 0, 0.9);
  }
  // webbing between the toes, only spread while it kicks
  if (x > 0.25 && hypot2(u - bx, av - by) < 1.5) return hit(P.toe, 0.45 * x);
  return false;
}
/* ---------- END frogs */


/* ---------- dragonflies: something to look at ---------- */

const dragonSpots = []; // { x, y, born, until }
const REED_LIT = [96, 190, 112];
const DROPLET_DEEP = [40, 92, 150];
// width of a dragonfly's wings along their length: the hind pair is broad at the base
const DRAG_FORE = [0.5, 1.15, 1.5, 1.75, 1.95, 2.05, 2.05, 1.9, 1.5, 0.6, 0];
const DRAG_HIND = [0.7, 2.3, 2.9, 2.95, 2.8, 2.65, 2.45, 2.15, 1.65, 0.7, 0];

function dragonflyShape(e, P, u, v) {
  if (u > 6 || u < -13.4 || v > 11.6 || v < -11.6) return false;
  const av = v < 0 ? -v : v;
  if (av < 2.4) {
    // eyes like two drops of oil, meeting on top of the head
    const ed = ell(u, av, 4, 0.98, 1.12, 1.16);
    if (ed < 1) {
      if (ell(u, av, 4.35, 0.75, 0.3, 0.3) < 1) return hit(WHITE);
      return hitMix(P.eye, P.eye2, clamp(ed * 0.6 + (4.6 - u) * 0.3, 0, 1), 1, 0, 1.08);
    }
    if (ell(u, v, 5, 0, 0.62, 0.9) < 1) return hit(P.face);
    // the thorax: a hunched box of muscle, striped
    const td = ell(u, v, 1.3, 0, 2, 1.55);
    if (td < 1) {
      const str = Math.abs(av - 0.72 - (1.3 - u) * 0.1);
      return str < 0.17 ? hit(P.stripe) : hit(P.thorax, 1, 0, (av < 0.3 ? 1.22 : 1.04) - 0.34 * td);
    }
    // the abdomen: ten rings, pinched near the front, a dark line down the back
    if (u < -0.5 && u > -12.4) {
      const a = -0.5 - u;
      const w = Math.max((a < 1.6 ? 0.92 - a * 0.16 : a < 4 ? 0.62 : a < 9.5 ? 0.62 + (a - 4) * 0.045 : 0.87 - (a - 9.5) * 0.13) * P.stout, e.thin * 0.8);
      if (av < w) {
        const s = a / 1.24;
        const fr = s - Math.floor(s);
        const d = av / w;
        if (P.rings) return fr < 0.34 ? hit(P.stripe, 1, 0, 1.05) : hit(P.line, 1, 0, 1 + (1 - d) * 0.5);
        if (fr < 0.15) return hit(P.line);
        if (d < 0.32 && P.back) return hit(P.line, 1, 0, 1.15);
        return hitMix(P.body, P.tail, clamp(a / 11.9, 0, 1), 1, 0, 1.16 - 0.34 * d * d);
      }
    }
    if (u <= -12.2 && Math.abs(av - 0.34) < Math.max(0.2, e.thin * 0.42)) return hit(P.line);
  }
  if (av < 0.7) return false;
  // four panes of glass on a net of black veins
  for (let k = 0; k < 2; k++) {
    const L = k ? 10 : 10.6;
    const h = (av - 0.7) / L;
    if (h >= 1) continue;
    const beat = k ? -e.beat : e.beat;
    const x = h * L;
    const T = k ? DRAG_HIND : DRAG_FORE;
    const q = h * 10;
    const wd = T[q | 0] + (T[(q | 0) + 1] - T[q | 0]) * (q - (q | 0));
    const lead = (k ? 0.35 : 2.15) + (k ? -0.1 : 0.13) * x + 0.12 * beat * x * (0.5 + h) - 1.1 * h * h * h; // front edge
    const y = lead - u; // 0 at the front edge, grows backward
    if (y < 0 || y > wd) continue;
    const fine = Math.max(0.22, e.thin * 0.46);
    if (h > 0.8 && h < 0.9 && y < 0.5) return hit(P.mark);
    if (y < fine) return hitMix(P.vein, P.glass, 0.25, 0.95);
    if (P.amber && h < 0.2) return hit(P.amber, 0.72);
    // oil on water: the colour slides as the wing moves
    const g = 0.5 + 0.5 * Math.sin(x * 0.62 + y * 1.4 + e.heading * 2 + e.phase * 0.02 + k * 2);
    const flash = Math.pow(Math.max(0, Math.sin(x * 0.42 + e.heading * 3 + e.seed)), 5);
    const net = Math.abs(((x * 0.86 + (y > wd * 0.45 ? 0.5 : 0)) % 1) - 0.5) < 0.13 || Math.abs(y - wd * 0.45) < 0.12;
    const al = 0.3 + 0.06 * beat;
    if (wd - y < 0.24) return hit(P.glass, al + 0.3);
    if (net) return hitMix(P.vein, P.glass, 0.45, al + 0.22);
    return hitMix(P.glass, g > 0.5 ? DRAG_ROSE : DRAG_MINT, Math.abs(g - 0.5) * 1.1, al + 0.5 * flash, 0, 1);
  }
  return false;
}
const DRAG_ROSE = [255, 190, 214];
const DRAG_MINT = [160, 255, 226];

/* ---------- END dragonflies */


/* ---------- cranes: flying in a V ---------- */

const craneFlocks = []; // { lead, members, born, until, dir, px, py, vx, vy }
const CRANE_WING = { sa: 1, su: 2.6, tu: -3.1, ts: -0.6, bow: 0.5, sw: 1.25, sc: 0.8, wu: 2.6, wa: 7.6, n: 6, t0: 0.06, t1: 1.5, L0: 7.6, L1: 5.4, w: 0.72 };
/* ---------- END cranes */


/* ---------- bats: a lantern in the dark ---------- */

const batLamps = []; // { x, y, born, until, on }
const LAMP_CORE = [255, 236, 190];
const LAMP_BODY = [214, 16, 28];
const LAMP_FLAME = [255, 92, 48];
const LAMP_IRON = [34, 26, 32];
const LAMP_CHAIN = [92, 74, 82];
const BAT_FUR = [22, 13, 18];
const BAT_FANG = [236, 224, 214];

// the bat's own drawing; the animal's sampler adds the lantern's warm light on top
function batShape(e) {
  return ANIMAL_BY_ID.bats.shape(e);
}
/* ---------- END bats */

/* ---------- jellyfish: waves of light ---------- */

const jellyWaves = []; // { x, y, born, lit }
const JELLY_LIGHT = [200, 226, 255];
const JELLY_DEEP = [70, 120, 255];

const JEL_THREADS = [-0.97, 0.97, -0.72, 0.72, -0.45, 0.45, -0.18, 0.2];

function jellyShape(e, P, u, v) {
  const av = v < 0 ? -v : v;
  if (av > 10 || u > 6.8 || u < -24) return false;
  const gl = e.glow;
  const x = v / e.Rw;
  const ax = x < 0 ? -x : x;
  const lit = (1 + 0.3 * e.c) * (1 + 0.25 * gl);
  // the bell is a bowl of glass: the far rim shows through the near one
  if (ax < 1.03 && u > -2.6) {
    const H = e.H;
    const q = Math.sqrt(Math.max(0, 1 - x * x));
    const dome = H * Math.pow(q, 0.8);
    const lap = 0.42 * Math.abs(Math.cos(x * 8.2));
    const rimN = -1.15 * q * (1 - 0.5 * e.c) - lap; // near edge of the opening
    const rimF = 0.75 * q * (1 - 0.6 * e.c); // far edge, seen through it
    if (u < dome && u > rimN) {
      const d = sq(Math.max(0, u) / H) + x * x;
      if (dome - u < 0.42 + 0.3 * q) return hitMix(P.edge, WHITE, 0.25 + 0.35 * gl + 0.2 * (x < 0 ? 1 : 0), 0.96, 0, lit);
      if (u < rimN + 0.5) return hitMix(P.edge, WHITE, 0.15 + 0.4 * gl, 0.95, 0, lit);
      if (ell(u, v, H * 0.68, -e.Rw * 0.36, 0.5, 1.15) < 1) return hit(WHITE, 0.95);
      // meridians converge at the top
      const m = x / Math.max(0.2, Math.sqrt(Math.max(0.04, 1 - sq(clamp(u, 0, H) / (H * 1.05)))));
      const inside = u < rimF;
      if (P.kind === 1) {
        // a moon jelly: a four-leaf clover glowing in clear water
        const cu = u - 1.75;
        const pet = Math.abs(hypot2(cu * 1.35, av - 1.35) - 0.95);
        if (pet < 0.36) return hitMix(P.core, WHITE, 0.2 + 0.5 * gl, 1, 0, lit);
        if (hypot2(cu * 1.35, av - 1.35) < 0.7) return hit(P.arm, 0.75, 0, lit);
        const r = Math.abs(((m * 5 + 40) % 1) - 0.5) < 0.09;
        return hitMix(P.bell, P.core, r ? 0.4 : 0.12 + 0.3 * gl, r ? 0.75 : inside ? 0.62 : 0.5, 0, lit * (0.72 + 0.3 * d));
      }
      // a sea nettle: broad rays of deep colour on amber glass
      const ray = Math.abs(((m * 3.6 + 40.5) % 1) - 0.5) * 2;
      const w = 0.3 + 0.3 * (1 - clamp(u / H, 0, 1));
      const c = ray < w && !inside ? P.stripe : P.bell;
      const heart = Math.exp(-sq((u - 0.8) / 1.5) - sq(v / 2.1));
      return hitMix(c, P.core, clamp(heart * (c === P.bell ? 0.7 : 0.25) + 0.35 * gl + 0.1 * (1 - d), 0, 1), inside ? 0.8 : 0.96, 0, lit * (0.66 + 0.4 * d));
    }
    if (gl > 0.05 && u > dome && u < dome + 1.6) return glyph("·:°", P.edge, gl * (1 - (u - dome) / 1.6) * 0.8);
  }
  const depth = -u;
  if (depth < 0.4) return false;
  const ga = 1 + 0.45 * gl;
  // lace: long ruffled arms, folding over themselves as they trail
  const LA = P.kind === 1 ? 8.5 : 17;
  if (depth < LA) {
    const f = depth / LA;
    for (let q = 0; q < 3; q++) {
      const s = q - 1;
      const c = s * (1.15 - 0.45 * f) + 1.5 * Math.sin(e.phase * 0.55 - depth * 0.3 + s * 1.3) * f + 0.35 * Math.sin(depth * 1.1 + q * 2 + e.phase * 0.3);
      const w = (0.95 + 0.5 * Math.sin(depth * 2.7 + q * 1.9 - e.phase * 0.5)) * (1 - 0.72 * f) * (P.kind === 1 ? 0.7 : 1);
      const y = v - c;
      const ay = y < 0 ? -y : y;
      if (ay < w) {
        const a = Math.min(1, (1 - 0.85 * f) * ga);
        if (ay > w - 0.34) return hitMix(P.lace, WHITE, 0.35 + 0.4 * gl, 0.95 * a);
        return hitMix(P.lace, P.arm, clamp(0.25 + 0.5 * Math.sin(depth * 2.1 + y * 2), 0, 1), 0.72 * a, 0, 0.92);
      }
    }
  }
  // threads finer than hair, drawn after the bell in long lazy waves
  const n = P.kind === 1 ? 8 : 6;
  for (let q = 0; q < n; q++) {
    const s = JEL_THREADS[q];
    const L = P.kind === 1 ? 4.6 : 23 - (q % 3) * 3;
    if (depth > L) continue;
    const c = s * e.Rw * (1 - 0.14 * e.c) * (1 - 0.012 * depth) + (0.9 + (q % 3) * 0.3) * Math.sin(e.phase * 0.5 - depth * 0.24 + s * 3) * (depth / 9);
    const y = Math.abs(v - c);
    if (y > 0.6) continue;
    const run = (((depth * 0.11 - e.phase * 0.1 + q * 0.37) % 1) + 1) % 1;
    const bead = gl > 0.1 && run < 0.16;
    if (y < (bead ? 0.5 : Math.max(0.22, e.thin * 0.5))) return bead ? hit(P.core, Math.min(1, (1.05 - depth / L) * ga)) : hit(P.arm, Math.min(1, 0.85 * (1 - depth / L) * ga));
  }
  return false;
}

/* ---------- END jellyfish */


/* ---------- koi ---------- */

// half the width of a koi seen from above, nose to tail stalk
const KOI_LINE = whaleLine([[14, 0], [8.1, 0], [7.8, 0.95], [7, 1.65], [5.6, 2.25], [3.6, 2.75], [1, 2.95], [-1.6, 2.7], [-4.4, 2], [-7, 1.2], [-8.8, 0.82], [-10, 0.75], [-19, 0]]);

function koiShape(e, P, u, v) {
  if (u < -19.5 || u > 9.5 || v > 10 || v < -10) return false;
  // the whole fish bends: barely at the head, a wide sweep at the tail
  const tw = clamp((6 - u) / 19, 0, 1.35);
  const c = e.amp * Math.sin(e.phase - u * 0.27) * tw * tw * 1.9;
  const w = v - c;
  const av = w < 0 ? -w : w;
  if (u > 7 && u < 9.2 && av > 0.5 && av < 2.4 && Math.abs(av - 0.8 - (9.2 - u) * 0.0 - (u - 7) * 0.55) < Math.max(0.14, e.thin * 0.36)) return hit(e.fin, 0.75);
  const x = (14 - u) * 4;
  const i = x | 0;
  const hw = u > 8.1 || u < -10 ? 0 : (KOI_LINE[i] + (KOI_LINE[i + 1] - KOI_LINE[i]) * (x - i)) * (u > 3 ? 1 + 0.06 * e.gulp : 1);
  if (av < hw) {
    // the back fin folds from side to side along the spine
    if (u < 1.6 && u > -5.6) {
      const s = (1.6 - u) / 7.2;
      const d = w - 0.55 * Math.sin(e.phase * 0.8 - u * 0.35) * s;
      if (Math.abs(d) < 0.34 + 0.4 * Math.sin(Math.PI * Math.pow(s, 0.6))) return hitMix(e.fin, P.base, 0.25, 1, 0, Math.sin(u * 5.5 + d) > 0.1 ? 1.06 : 0.82);
    }
    if (ell(u, av, 5.6, 1.72, 0.52, 0.42) < 1) return ell(u, av, 5.8, 1.78, 0.2, 0.18) < 1 ? hit(WHITE) : hit(KOI_EYE);
    if (ell(u, av, 7.2, 0.62, 0.22, 0.2) < 1) return hit(KOI_EYE, 0.7);
    const d = av / hw;
    let col = P.base;
    const n = vnoise(u * 0.23 + 60 + (e.seed % 91), w * 0.2 + 60, e.seed & 255);
    const n2 = vnoise(u * 0.7 + 60, w * 0.7 + 60, (e.seed & 255) + 1);
    let mark = false;
    if (P.crown) mark = ell(u, w, 4.3, 0, 1.55, 1.5) < 1;
    else mark = n + 0.07 * (n2 - 0.5) > P.thr && !(d > 0.86 && P.thr < 0.6);
    if (mark) col = P.patch;
    if (P.dark && vnoise(u * 0.4 + 30 + (e.seed % 37), w * 0.5 + 30, (e.seed & 255) + 3) > 0.71 && u < 6.4) col = P.dark;
    // round back: lit along the top, cool shade down the sides
    const top = Math.exp(-sq((w + 0.7) / 1.25));
    let k = 0.96 + 0.16 * top;
    // rows of scales behind the gill covers, each with its own small shadow
    if (u < 3.2 && d < 0.9) {
      const row = Math.floor(w / 0.86 + 40);
      const sx = ((u / 1.12 + (row & 1) * 0.5 + 40) % 1) - 0.5;
      const sy = ((w / 0.86 + 40) % 1) - 0.5;
      if (P.net) k *= sx * sx + sy * sy > 0.17 && sx < 0.12 ? 0.76 : 1.08;
      else if (sx * sx + sy * sy * 0.8 > 0.22 && sx < 0.05) k *= 0.9;
    }
    if (u > 2.7 && u < 4.4 && Math.abs(u - 4 + sq(av * 0.44)) < 0.16 && av > 0.9) k *= 0.78;
    if (d > 0.72 && col !== P.dark) return hitMix(col, P.shade, (d - 0.72) * 2.3, 1, 0, k);
    if (P.metal && top > 0.72 && n2 > 0.45) return hitMix(col, WHITE, 0.42, 1, 0, k);
    return hit(col, 1, 0, k);
  }
  // fins like wet silk: rays, a bright edge, more and more sheer
  if (av < 9 && u > -8 && u < 6) {
    for (let q = 0; q < 2; q++) {
      const z = q ? 0.58 : 1;
      const an = (q ? 0.7 : 0.92) + 0.26 * e.finPhase * (q ? -1 : 1) + (w < 0 ? 0.08 : -0.08);
      const bx = (av - (q ? 1.7 : 2.3)) / z;
      const by = ((q ? -3.7 : 3) - u) / z;
      const fx = bx * Math.sin(an) + by * Math.cos(an);
      const fy = -bx * Math.cos(an) + by * Math.sin(an);
      if (fx < -0.5 || fx > 6.8) continue;
      const r = fx / 6.8;
      const wd = 0.4 + 2 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + r * 0.8)), 0.9) * (r > 0.8 ? Math.sqrt(Math.max(0, 1 - sq((r - 0.8) / 0.2))) : 1);
      if (fy > -wd * 0.72 && fy < wd) {
        if (P.dark && r < 0.4 && !q) return hit(P.dark, 0.9);
        const ray = Math.sin((fy / (fx + 1.3)) * 30) > 0.05;
        const edge = fy > wd - 0.34 || r > 0.93;
        return hitMix(P.base, e.fin, clamp(r * 2, 0, 1), edge ? 0.78 : (ray ? 0.66 : 0.36) * (1 - 0.3 * r));
      }
    }
  }
  if (u <= -9) {
    const tt = -9 - u;
    const y = w - 0.8 * Math.sin(e.phase - 9 * 0.27 + tt * 0.34 + 2.4) * (tt / 9);
    const ay = y < 0 ? -y : y;
    const fw = 0.6 + 3.9 * Math.pow(tt / 10, 0.8);
    const lobe = tt > 7 ? Math.sqrt(Math.max(0, 1 - sq((tt - 7) / 3.2))) : 1;
    if (ay < fw * lobe && !(tt > 3.6 && ay < (tt - 3.6) * 0.5)) {
      const ray = Math.sin((ay / (tt + 1.4)) * 38) > 0;
      return hitMix(P.base, e.fin, clamp(tt / 4, 0, 1), (ay > fw * lobe - 0.4 ? 0.85 : ray ? 0.74 : 0.42) * (1 - 0.045 * tt));
    }
  }
  return false;
}

/* ---------- END koi */

/* ---------- butterflies: tap-grown flowers ---------- */

const flowers = [];
const FLOWER_COLOURS = [
  [255, 168, 200],
  [255, 236, 242],
  [196, 172, 255],
  [255, 196, 120],
  [150, 200, 255],
];
const FLOWER_HEART = [255, 214, 92];
const FLOWER_HEART_DEEP = [226, 140, 46];
const FLOWER_LEAF = [86, 156, 92];
const FLOWER_STEM = [110, 176, 104];

// time for the stem to grow from the bottom of the screen up to the bloom
function flowerGrowTime(fl) {
  return 0.8 + Math.min(2.2, (R.H - fl.y) / (380 * R.dpr));
}

// a flower that grows from the bottom of the screen: the stem rises, leaves unfold
// along it, then the bloom opens where you clicked. At the end it wilts away.
function drawFlower(fl, age) {
  const S = settings.size;
  const grow = flowerGrowTime(fl);
  const close = clamp((fl.life - age) / 1.8, 0, 1);
  const a = Math.min(1, age * 4) * Math.min(1, close * 1.5);
  const base = R.H + R.px;
  const H = base - fl.y;
  // the stem, growing upward with a gentle curve and sway
  const g = clamp(age / grow, 0, 1);
  const reach = 1 - Math.pow(1 - g, 2.2);
  const at = (s) => fl.x + (Math.sin(s * Math.PI) * fl.bend * 1.6 + Math.sin(age * 0.9 + s * 2) * 0.5 * s) * R.px;
  const n = Math.max(6, Math.round(H / (3 * R.px)));
  for (let q = 0; q < n; q++) {
    const s0 = q / n;
    if (s0 >= reach) break;
    const s1 = Math.min(reach, (q + 1) / n);
    fxSeg(at(s0), base - H * s0, at(s1), base - H * s1, 0.55 * S, s0 > 0.7 ? FLOWER_STEM : FLOWER_LEAF, a, false, 0.42 * S);
  }
  // leaves unfold in turn as the stem passes them
  for (const L of fl.leaves) {
    const open = clamp((reach - L.at) * 5, 0, 1);
    if (open <= 0) continue;
    const e = 1 - Math.pow(1 - open, 3);
    const tilt = -0.55 + 0.12 * Math.sin(age * 1.1 + L.at * 9);
    fxSprite(at(L.at), base - H * L.at, 6, (u, v) => {
      const x = (u * L.side * Math.cos(tilt) + v * Math.sin(tilt)) / e;
      const y = -u * L.side * Math.sin(tilt) + v * Math.cos(tilt);
      if (x < 0 || x > 5.2) return false;
      const w = 1.35 * Math.sin((Math.PI * Math.pow(x / 5.2, 0.8))) * e;
      if (Math.abs(y) > w) return false;
      return Math.abs(y) < 0.2 ? hit(FLOWER_STEM) : hit(FLOWER_LEAF, 1, 0, y < 0 ? 1.08 : 0.72);
    }, a, false, S);
  }
  if (g < 1) return;
  // the bloom: two whorls of petals around a golden heart, opening with a little bounce
  const t2 = age - grow;
  const open = t2 < 1.1 ? 1 - Math.pow(1 - t2 / 1.1, 3) * Math.cos((t2 / 1.1) * 4) : 1;
  const z = clamp(open, 0, 1.12) * (0.35 + 0.65 * close);
  if (z <= 0.05) return;
  const spin = fl.spin + age * 0.05;
  fxGlow(at(1), fl.y, 9 * S * z, fl.c, 0.2 * a);
  fxSprite(at(1), fl.y, 5.4, (u, v) => {
    const r = hypot2(u, v);
    if (r < 1.15) return hash2(Math.round(u * 2.4), Math.round(v * 2.4), 3) > 0.6 ? hit(FLOWER_HEART_DEEP) : hit(FLOWER_HEART, 1, 0, 1.1 - 0.15 * r);
    const ang = Math.atan2(v, u) - spin;
    for (let k = 0; k < 2; k++) {
      const x = ang + (k * Math.PI) / 6;
      const pa = angleDiff(x, (Math.round((x / TAU) * 6) / 6) * TAU);
      const L = k ? 4.9 : 4.0;
      const w = r * Math.sin(Math.abs(pa));
      const s = (r * Math.cos(pa)) / L;
      if (s < 1 && w < 1.35 * Math.pow(Math.sin(Math.PI * Math.pow(s, 1.5) * 0.93 + 0.1), 0.6)) {
        // deep at the throat, pale at the tip, a faint crease down the middle
        const f = w < 0.16 ? 0.86 : 1;
        if (s < 0.5) return hitMix(fl.dim, fl.c, s * 2, 1, 0, (k ? 0.72 : 1) * f);
        return hitMix(fl.c, fl.lit, s * 2 - 1, 1, 0, (k ? 0.72 : 1) * f);
      }
    }
    return false;
  }, a, false, S * z * 1.2);
}
// wings traced from pinned specimens, seen from above
const WING_FORE = polar([[28, 0], [34, 6], [43, 9.4], [51, 11.2], [57, 11], [65, 9.6], [76, 8.6], [87, 8.2], [96, 7.4], [103, 4.4], [106, 0]]);
const WING_HIND = polar([[84, 0], [92, 5.6], [102, 7.3], [116, 7.9], [130, 7.8], [143, 7.4], [154, 6.4], [164, 5], [174, 3], [180, 0]]);
const WING_TAIL = polar([[84, 0], [92, 5.4], [102, 7], [116, 7.6], [130, 7.7], [140, 7.8], [146, 8.6], [150, 11.2], [154, 11.4], [157, 7.2], [164, 5.2], [174, 3], [180, 0]]);
const VEIN_FORE = [44, 54, 63, 73, 84, 95];
const VEIN_HIND = [100, 112, 124, 136, 148, 161];

function butterflyShape(e, P, u, v) {
  const av = v < 0 ? -v : v;
  // a slim furry body and two clubbed antennae
  if (av < 1.2) {
    if (ell(u, v, 3.7, 0, 0.72, 0.72) < 1) return av > 0.36 ? hit(P.eye) : hit(P.body, 1, 0, 1.2);
    if (ell(u, v, 1.7, 0, 1.7, 0.95) < 1) return hit(P.fur, 1, 0, 1.12 - 0.35 * av);
    if (u < 0.5 && u > -5.4 && av < 0.62 * Math.sqrt(Math.max(0, 1 - sq((u + 2.2) / 3.3)))) return hit(P.body, 1, 0, Math.sin(u * 4.4) > 0 ? 1.25 : 0.8);
  }
  if (u > 4 && u < 9.4 && av < 4.2) {
    const s = (u - 4) / 4.6;
    if (s < 1 && Math.abs(av - (0.25 + 2.9 * s * (0.55 + 0.45 * s))) < Math.max(0.17, e.thin * 0.42)) return hit(P.body, 0.95, 0, 1.5);
    if (ell(u, av, 8.7, 3.2, 0.5, 0.42) < 1) return hit(P.tip);
  }
  const f = e.f;
  if (av < 0.25 || av > 11.2 * f + 0.4) return false;
  const w = (av - 0.25) / f; // folded wings look narrower
  // the forewing lies over the hindwing
  let du = u - 1.5;
  let r = hypot2(du, w);
  let deg = Math.atan2(w, du) * 57.2958;
  let m = polarAt(WING_FORE, deg);
  if (r < m) return wingPattern(e, P, r / Math.max(m, 7.2), deg, r, false, v);
  du = u - 0.6;
  r = hypot2(du, w);
  deg = Math.atan2(w, du) * 57.2958;
  m = polarAt(P.tail ? WING_TAIL : WING_HIND, deg) * (1 + (P.tail ? 0 : 0.02 * Math.sin(deg * 0.52)));
  if (r < m) return wingPattern(e, P, r / Math.max(m, 6), deg, r, true, v);
  return false;
}

function wingPattern(e, P, p, deg, r, hind, v) {
  // the wings are thin: light comes through them, and scales flash as they tilt
  const sheen = e.sheen * (0.6 + 0.4 * Math.sin(deg * 0.05 + (v < 0 ? 1.6 : 0) + e.f * 3));
  const k = 0.82 + 0.22 * e.f + 0.2 * sheen;
  const V = hind ? VEIN_HIND : VEIN_FORE;
  let vd = 99;
  let cell = 0; // which space between two veins, and how far across it
  for (let q = 0; q < 6; q++) {
    const d = Math.abs(deg - V[q]);
    if (d < vd) vd = d;
    if (deg > V[q]) cell = q + 1;
  }
  const a0 = cell ? V[cell - 1] : hind ? 88 : 34;
  const a1 = cell < 6 ? V[cell] : hind ? 172 : 104;
  const mid = Math.abs((deg - a0) / (a1 - a0) - 0.5) * 2; // 0 between the veins .. 1 on one
  const vein = p > 0.44 && vd * r * 0.0175 < Math.max(0.17, e.thin * 0.36);
  const front = !hind && deg < 42;
  const apex = !hind && deg < 63;
  const kind = P.kind;
  if (kind === 0) {
    // a morpho: metal blue, black-edged, white beads at the tip
    const b = hind ? 0.86 : apex ? 0.7 + (deg - 42) * 0.006 : 0.84;
    if (p > b || front) return p > b + 0.07 && p < 0.96 && mid < 0.4 ? hit(P.spot, 1, 0, 0.95) : hit(P.rim, 1, 0, 1 + 0.4 * (1 - p));
    if (vein) return hit(P.deep, 1, 0, k * 0.8);
    return p < 0.5 ? hitMix(P.glow, P.wing, p * 1.7 + 0.1 - 0.5 * sheen, 1, 0.02, k) : hitMix(P.wing, P.deep, (p - 0.5) * 2.2 - 0.6 * sheen, 1, 0.02, k);
  }
  if (kind === 1) {
    // a monarch: stained glass, black leading, two rows of white dots
    if (p > 0.84 || (apex && p > 0.68) || front) {
      if (p > 0.88 && p < 0.95 && Math.abs(mid - 0.4) < 0.3) return hit(P.spot);
      if (apex && p > 0.7 && p < 0.79 && mid < 0.5) return hit(P.glow, 1, 0, 1.05);
      return hit(P.rim);
    }
    if ((vein && (cell & 1)) || (hind ? false : Math.abs(p - 0.5) < 0.03)) return hit(P.rim, 1, 0, 1.2);
    return hitMix(P.glow, P.wing, clamp(p * 1.2, 0, 1), 1, 0, k * (1.06 - 0.16 * mid));
  }
  if (kind === 2) {
    // a tiger swallowtail: ink stripes from the leading edge, blue dust behind
    if (hind) {
      if (p > 0.92 || deg > 168) return hit(P.rim);
      if (p > 0.7) return deg > 144 && p > 0.74 && p < 0.88 ? hit(P.eyespot) : p > 0.82 && mid < 0.5 ? hit(P.glow) : p < 0.82 && mid < 0.75 ? hit(P.dust) : hit(P.rim);
      if (vein && p > 0.5) return hit(P.rim, 1, 0, 1.4);
    } else {
      if (p > 0.82 || front) return p > 0.86 && p < 0.95 && mid < 0.5 ? hit(P.glow) : hit(P.rim);
      const x = r * Math.cos((deg - 64) * 0.0175) * 0.093;
      const bar = deg < 68 ? 1 : clamp((94 - deg) / 26, 0, 1);
      for (let q = 0; q < 3; q++) if (Math.abs(x - 0.27 - q * 0.2) < 0.04 * bar) return hit(P.rim);
      if (vein && p > 0.6) return hit(P.deep, 1, 0, 0.8);
    }
    return hitMix(P.glow, P.wing, p, 1, 0, k);
  }
  if (kind === 3) {
    // an emerald swallowtail: green dust on black, one band of turquoise light
    const c = hind ? 0.56 : 0.62 - (deg - 60) * 0.0016;
    const h = 0.1 + (hind ? 0.02 : 0) + 0.02 * mid;
    const d = Math.abs(p - c);
    if (d < h && !front) return vein ? hit(P.wing, 1, 0, 0.8) : hitMix(P.glow, P.wing, d / h - 0.4 * sheen, 1, 0.02, k * 1.05);
    if (hind && p > 0.8 && p < 0.9 && mid < 0.55) return hit(deg > 146 ? P.eyespot : P.wing, 1, 0, 0.95);
    return hash2(Math.round(r * 2.2), Math.round(deg * 0.35), 9) < 0.24 - 0.2 * p + 0.25 * sheen ? hit(P.deep, 1, 0, k * 1.1) : hit(P.rim);
  }
  // a purple emperor: violet silk over brown, a broken white band
  if (p > 0.88 || front) return hit(P.rim, 1, 0, 1.2);
  const band = Math.abs(p - (hind ? 0.5 : 0.6)) < 0.055;
  if (band && mid < 0.75) return hit(P.spot, 1, 0, 0.98);
  if (apex && p > 0.74 && p < 0.82 && mid < 0.5) return hit(P.spot);
  const es = hind ? ell(deg, r, 142, 5.4, 9, 0.9) : 9;
  if (es < 1) return es < 0.3 ? hit(P.spot) : es < 0.62 ? hit(P.rim) : hit(P.eyespot);
  if (vein) return hit(P.deep, 1, 0, k * 0.7);
  return hitMix(P.wing, P.deep, clamp(p * 1.3 - 0.35 - 0.7 * sheen, 0, 1), 1, 0.02, k);
}

/* ---------- END butterflies */


/* ---------- fish: gone fishing ---------- */

const fishHooks = []; // { x, y, born, stage, hy, fish, at, vy, respawnAt }
const FISH_PT = { x: 0, y: 0 };
const FISH_LINE = [200, 210, 226];
const HOOK_STEEL = [196, 204, 218];
const FISH_WORM = [255, 128, 150];
const FISH_ALARM = [255, 224, 96];
const FISH_FLOAT = [255, 78, 70];
const FISH_ASK = [210, 226, 255];
/* ---------- END shoal */

/* ---------- manta: bioluminescent plankton swirl ---------- */

const mantaSwirls = []; // { x, y, born, until, lit }
const MANTA_DARK = [18, 22, 34];
const MANTA_SWIRL = [86, 234, 255];
const MANTA_SWIRL_CORE = [210, 250, 255];
const MANTA_SPARK = [140, 240, 255];
const MANTA_DEEP = [28, 96, 220];
/* ---------- END manta */

/* ---------- axolotl: glowing marimo moss ball ---------- */

const axoBalls = []; // { x, y, bx, by, vx, vy, born, stage, at, chaser, boopAt }
const AXO_EYE = [20, 18, 28];
const AXO_MOSS = [76, 214, 108];
const AXO_MOSS_LIGHT = [150, 250, 146];
const AXO_MOSS_DARK = [34, 132, 68];
const AXO_PT = { x: 0, y: 0 };
const AXO_BUBBLE = [180, 236, 255];
/* ---------- END axolotl */

/* ---------- hummingbird: hanging nectar blossom ---------- */

const humFlowers = []; // { x, y, born, until, c, hi, called, spots, queue }
const HUM_DARK = [18, 18, 26];
const HUM_BEAK = [206, 212, 228];
const HUM_STEM = [72, 164, 104];
const HUM_NECTAR = [255, 224, 104];
const HUM_BLOOM_COLOURS = [
  { c: [255, 96, 176], hi: [255, 194, 228] },
  { c: [255, 150, 74], hi: [255, 222, 160] },
  { c: [184, 118, 255], hi: [232, 200, 255] },
  { c: [86, 218, 244], hi: [198, 248, 255] },
];
const HUM_PT = { x: 0, y: 0 };
// a dart to (x, y): a few tenths of a second, whatever the distance
function humDart(e, x, y, t, quick) {
  const dx = x - e.x;
  const dy = y - e.y;
  const d = hypot2(dx, dy) || 1;
  const k = scaleFor(e) * R.cell;
  const v = 1500 * R.dpr * quick * clamp(settings.speed, 0.35, 2.2);
  e.dart = { x0: e.x, y0: e.y, ux: dx / d, uy: dy / d, t0: t, dur: clamp(d / v, 0.14, 0.7), arc: rand(-0.09, 0.09) * d, long: d > 11 * k };
  e.hx = x;
  e.hy = y;
}

// somewhere free to hover, away from the others; the Direction setting leans the choice
function humSpot(e, k) {
  const tune = settings.tune.hummingbird;
  const dir = ((tune.direction - 90) * Math.PI) / 180;
  let best = null;
  let bs = -Infinity;
  for (let q = 0; q < 6; q++) {
    const x = rand(0.05, 0.95) * R.W;
    const y = rand(0.09, 0.84) * R.H;
    const d = hypot2(x - e.x, y - e.y) || 1;
    let room = 40;
    for (const o of liveAnimals()) if (o !== e) room = Math.min(room, hypot2(x - (o.hx ?? o.x), y - (o.hy ?? o.y)) / k);
    const lean = ((x - e.x) * Math.cos(dir) + (y - e.y) * Math.sin(dir)) / d;
    const s = room + lean * 26 * Math.max(0, 0.65 - tune.spread) - Math.abs(d / k - 45) * 0.12;
    if (s > bs) {
      bs = s;
      best = { x, y };
    }
  }
  return best;
}

function humLeave(e, t) {
  const fl = e.flower;
  if (fl) {
    for (let s = 0; s < 2; s++) if (fl.spots[s] === e) fl.spots[s] = null;
    const w = fl.queue.indexOf(e);
    if (w >= 0) fl.queue.splice(w, 1);
  }
  e.flower = null;
  e.sipping = false;
  e.nextDart = t + rand(0, 0.5);
}
/* ---------- END hummingbird */

/* ---------- squid: giant abyssal squid & ink cloud ---------- */

const squidInks = []; // { x, y, born, until, seed }
const SQUID_DARK = [10, 6, 14];
const SQUID_GLOW = [184, 76, 104];
const SQUID_INK = [6, 14, 18];
const SQUID_INK_HI = [34, 84, 84];
const SQUID_INK_CHARS = "@#%&~*·";
const SQUID_ALARM = [242, 196, 98];
function squidShape(e, P, u, v) {
  const av = v < 0 ? -v : v;
  if (u > 13.6 || u < -23.6 || av > 8) return false;
  const fl = e.flash;
  // lights on the skin run from the tail to the eyes
  const lamp = (s, row) => Math.pow(0.5 + 0.5 * Math.sin(s * 9 - e.phase * 1.6 + row), 4);
  if (u > -2 && u < 13.4) {
    const s = (13.4 - u) / 15.4; // 0 tail point .. 1 collar
    const r = (2.95 * Math.pow(Math.sin(Math.PI * 0.5 * Math.min(1, s * 1.35)), 0.8) + 0.25 * smooth(0.86, 1, s)) * (1 - 0.13 * e.jet * (1 - s * 0.4));
    if (av < r) {
      const d = v / r;
      const wet = Math.exp(-sq((d + 0.42) / 0.16));
      const spot = worley(u * 0.95 + 40, v * 1.1 + 40, e.seed & 255);
      let k = 1.12 - 0.5 * d * d + 0.12 * -d;
      if (Math.abs(av - r * 0.72) < 0.24 && WORLEY.id > 0.35 && s > 0.12) return hitMix(P.hi, P.glow, clamp(0.25 + 0.75 * lamp(s, 0) + fl, 0, 1), 1, 0, 1.05);
      if (spot.a < 0.3) return hit(P.dark, 1, 0, 1.5 + 1.4 * fl);
      if (wet > 0.35) return hitMix(P.hi, WHITE, wet * 0.5, 1, 0, 1);
      return hitMix(P.mantle, P.hi, clamp(0.45 - d * 0.45 + 0.4 * fl, 0, 1), 1, 0, k);
    }
    // fins like a pair of wings, sheer at the hem, rippling front to back
    if (u > 3.6) {
      const f = (13 - u) / 9.4;
      const w = r + 4.6 * Math.pow(Math.sin(Math.PI * Math.pow(clamp(f, 0, 1), 0.82)), 0.85) * (0.9 + 0.12 * Math.sin(e.phase * 1.4 - f * 5));
      if (f > 0 && f < 1 && av < w) {
        const q = (av - r) / (w - r);
        const fold = 0.5 + 0.5 * Math.sin(e.phase * 1.4 - f * 9 + q * 1.5);
        if (q > 0.86) return hitMix(P.hi, P.glow, 0.35 + 0.5 * fl, 0.9);
        return hitMix(P.mantle, P.hi, fold * 0.7, 0.92 - 0.42 * q, 0, 0.8 + 0.35 * fold);
      }
    }
  }
  // the head: narrow, with an eye as wide as a plate on each side
  if (u <= -1.6 && u > -5.2) {
    const ed = ell(u, av, -3.2, 1.65, 1.0, 0.86);
    if (ed < 1) return ell(u, av, -2.95, 1.85, 0.26, 0.24) < 1 ? hit(WHITE) : ed < 0.42 ? hit(SQUID_DARK) : hit(P.eye, 1, 0, 1.08);
    if (av < 1.75 - 0.09 * sq(u + 3)) return hitMix(P.mantle, P.hi, v < 0 ? 0.55 : 0.1, 1, 0, 1.05 - 0.12 * av + 0.3 * fl);
  }
  if (u < -4.2) {
    const d = -4.2 - u;
    // eight arms, thick at the root, woven together and drawn to a point
    const p = d / 11.5;
    if (p < 1) for (let q = 0; q < 6; q++) {
      const f = (q - 2.5) / 2.5;
      const c = f * (1.15 + p * (2.1 - 1.3 * e.jet)) + Math.sin(e.phase * 1.05 - p * 3.4 + q * 1.25) * 1.15 * p;
      const w = 0.74 * Math.pow(1 - p, 0.7) + 0.1;
      const y = v - c;
      if (Math.abs(y) < Math.max(w, e.thin * 0.42)) {
        if (y > w * 0.35 && p > 0.15 && (d * 1.5) % 1 < 0.45) return hitMix(P.hi, P.glow, 0.3 + 0.6 * fl, 1);
        return hitMix(P.mantle, P.hi, y < 0 ? 0.6 : 0.12, 1, 0, (q & 1 ? 0.82 : 1.05) * (1 - 0.25 * p) + 0.3 * fl);
      }
    }
    // the two long whips, ending in clubs set with hooks
    const m = d / 19;
    if (m < 1) for (let s = -1; s <= 1; s += 2) {
      const y = Math.abs(v - s * (0.8 + m * 2.3) - Math.sin(e.phase * 0.85 - m * 4.6 + s * 0.8) * 1.9 * m);
      const club = m > 0.84 ? 0.85 * Math.sin(Math.PI * clamp((m - 0.84) / 0.16, 0, 1)) : 0;
      if (y < Math.max(0.24 + club, e.thin * 0.42)) return club > 0.3 ? hitMix(P.hi, P.glow, y < club * 0.5 ? 0.85 : 0.35, 1, 0, 1 + 0.2 * fl) : hit(P.hi, 0.95, 0, 0.92 + 0.3 * fl);
    }
  }
  return false;
}

/* ---------- END squid */

/* ---------- whale: harmonic whale song ---------- */

const whaleSongs = []; // { x, y, born, until, echoed }
const WHALE_EYE = [18, 22, 34];
const WHALE_SONG = [110, 224, 255];
const WHALE_SONG_CORE = [224, 250, 255];
const WHALE_SONG_DEEP = [40, 110, 230];
// a humpback's outline from the snout (u = 14) to the tail, every quarter unit
function whaleLine(pts) {
  const n = 132;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const u = 14 - i / 4;
    let q = 0;
    while (q < pts.length - 2 && u < pts[q + 1][0]) q++;
    const [u1, v1] = pts[q];
    const [u2, v2] = pts[q + 1];
    const [u0, v0] = pts[Math.max(0, q - 1)];
    const [u3, v3] = pts[Math.min(pts.length - 1, q + 2)];
    const t = clamp((u - u1) / (u2 - u1), 0, 1);
    const m1 = ((v2 - v0) / (u2 - u0 || 1)) * (u2 - u1);
    const m2 = ((v3 - v1) / (u3 - u1 || 1)) * (u2 - u1);
    out[i] = (2 * t * t * t - 3 * t * t + 1) * v1 + (t * t * t - 2 * t * t + t) * m1 + (3 * t * t - 2 * t * t * t) * v2 + (t * t * t - t * t) * m2;
  }
  return out;
}
const WHALE_TOP = whaleLine([[14, 0.7], [13.4, 0], [11, -0.75], [8, -1.45], [6.6, -2.2], [4, -2.75], [0, -3.25], [-4, -2.95], [-5.6, -2.75], [-7.2, -4.1], [-7.9, -4], [-8.3, -2.35], [-10, -1.85], [-13, -1.05], [-16, -0.62], [-18, -0.7]]);
const WHALE_BOT = whaleLine([[14, 0.75], [13.4, 1.7], [11, 3.1], [8, 4.15], [4, 4.6], [0, 4.2], [-4, 3.1], [-8, 2.05], [-12, 1.2], [-16, 0.68], [-18, 0.75]]);

// the humpback's huge knobbly flippers, a third of its length
function whaleFlipper(e, P, u, v, far) {
  const x = u - (far ? 4.2 : 3.4);
  const y = v - (far ? 2.6 : 2.5);
  const L = far ? 8.6 : 11.4;
  if (y < -1.6 || y > L + 1 || x > 4 || x < -L - 1) return false;
  const a = (far ? 0.35 : 0.72) + 0.3 * (far ? -e.finWave : e.finWave);
  const c = Math.cos(a);
  const s = Math.sin(a);
  const p = (y * c - x * s) / L; // along the flipper
  if (p < 0 || p > 1) return false;
  const bend = 1.5 * Math.sin(Math.PI * p * 0.9);
  const d = x * c + y * s - bend; // across it, + is the front edge
  const w = lerp(1.35, 0.62, p) * Math.min(1, 0.55 + p * 4) * (p > 0.86 ? Math.sqrt(Math.max(0, 1 - sq((p - 0.86) / 0.14))) : 1);
  const front = w + 0.2 * Math.abs(Math.sin(p * 17));
  if (d > front || d < -w) return false;
  if (far) return hit(P.back, 1, 0, d > front - 0.3 ? 0.85 : 0.5);
  if (d > front - 0.36 && p > 0.12) return hit(WHITE, 1, 0, 0.9);
  const n = vnoise(p * 9 + 5, d * 1.3 + 5, e.seed & 255);
  if (n + p * 0.35 > 0.62) return hit(P.belly, 1, 0, 0.86);
  return hit(P.mid, 1, 0, d < -w + 0.4 ? 0.66 : 0.9);
}
/* ---------- END whale */

/* ---------- bodies drawn from life: axolotl, seahorse, reef fish, manta ---------- */

// half the width of an axolotl seen from above, snout to tail
const AXO_LINE = whaleLine([[14, 0], [10.7, 0], [10.3, 1.7], [9.2, 3.1], [7.6, 3.95], [5.8, 4.1], [4.2, 3.35], [2.8, 2.3], [1, 2.25], [-2, 2.7], [-5, 2.5], [-7.6, 1.65], [-10, 1.05], [-14, 0.6], [-19, 0.1]]);
const AXO_LEGS = [0.7, 2.1, -5.7, 1.9];

function axoShape(e, P, u, v) {
  if (u > 11 || u < -19 || v > 11 || v < -11) return false;
  // it swims like a newt: the wave starts behind the head and grows to the tail
  const q = u < 3 ? (3 - u) / 22 : 0;
  const c = 4.4 * Math.pow(q, 1.5) * Math.sin(e.phase - q * 5.6);
  const w = v - c;
  const av = w < 0 ? -w : w;
  const side = w < 0 ? -1 : 1;
  if (u < 10.8) {
    const x = (14 - u) * 4;
    const i = x | 0;
    const hw = AXO_LINE[i] + (AXO_LINE[i + 1] - AXO_LINE[i]) * (x - i);
    if (av < hw) {
      const d = av / hw;
      // small lidless eyes, set wide, ringed with a metallic line
      const ey = ell(u, av, 7.5, 3.05, 0.72, 0.62);
      if (ey < 1) return ell(u, av, 7.75, 3.0, 0.22, 0.2) < 1 ? hit(WHITE) : ey > 0.62 ? hit(P.ring) : hit(AXO_EYE);
      if (ell(u, av, 9.9, 0.75, 0.2, 0.17) < 1) return hit(P.dark); // nostrils
      const n = vnoise(u * 0.7 + 40, w * 0.7 + 40, e.seed & 255);
      let k = 1.06 - 0.4 * d * d * d;
      // the wide mouth just showing along the snout
      if (u > 7 && d > 0.86) k *= 0.8;
      // folds between the ribs, and the ridge that becomes the tail fin
      if (u < 1.6 && u > -7 && d > 0.3 && Math.sin(u * 4.1 + d * 1.2) > 0.72) k *= 0.84;
      if (P.spots) {
        if (n > 0.66) return hit(P.dark, 1, 0, k * 1.05);
        if (hash2(Math.round(u * 2.3), Math.round(w * 2.3), e.seed & 63) > 0.93) return hit(P.gold, 1, 0, k);
      }
      if (av < 0.3 && u < 3.5) return hit(P.fin, 1, 0, 1.1);
      // blood showing through thin skin: cheeks, crown, belly sides
      const blush = Math.exp(-sq((u - 5.4) / 1.5) - sq((av - 3) / 1.1)) * 0.75 + (n - 0.5) * 0.3 + (u < 1 ? 0.14 : 0);
      return hitMix(P.body, P.blush, clamp(blush, 0, 0.8), 1, 0, k);
    }
    // the fin: a sheer sail on both sides of the tail, finely rayed
    if (u < -5.5 && u > -18.8) {
      const s = (-5.5 - u) / 13.3;
      const f = hw + 2.35 * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.75)), 0.8) + 0.2 * Math.sin(u * 2.1 + e.phase);
      if (av < f) return av > f - 0.32 ? hit(P.fin, 0.85, 0, 1.1) : hit(P.fin, Math.sin(u * 3.4 - av * 1.6) > 0.4 ? 0.62 : 0.42);
    }
  }
  // three feathery gills behind each cheek, beating the water now and then
  if (u < 6.4 && u > -5.5 && av > 2.6) {
    for (let g = 0; g < 3; g++) {
      const L = g === 1 ? 7.4 : 6.5;
      const a = 0.18 + g * 0.42 + e.gill * (0.3 - g * 0.05) + 0.09 * Math.sin(e.time * 1.2 + g * 1.4 + side);
      const bx = av - 3.15 + g * 0.2;
      const by = 5 - g * 0.85 - u; // + is backward
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const x = bx * ca + by * sa;
      if (x < -0.4 || x > L) continue;
      const p = x / L;
      const y = -bx * sa + by * ca + 1.5 * p * p; // the stalk arches forward
      const ay = y < 0 ? -y : y;
      if (ay < 0.62 - 0.42 * p) return hitMix(P.blush, P.gill, clamp(p * 1.7, 0, 1), 1, 0, 1.12);
      const f = 1.75 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + p * 0.85)), 0.7);
      if (ay < f) {
        const comb = (x * 1.35 - ay * 0.85 + 20) % 1;
        if (comb < 0.56) return hit(P.gill, 0.96, 0, 1.1 - (0.42 * ay) / f);
      }
    }
  }
  // thin legs with long separate fingers, paddling in turn
  for (let l = 0; l < 4; l += 2) {
    const front = l === 0;
    const s = Math.sin(e.phase * 0.9 + (front ? 0 : Math.PI) + (side > 0 ? 0 : Math.PI));
    const ku = front ? AXO_LEGS[l] - 0.9 + 1.1 * s : AXO_LEGS[l] + 0.4 + 0.8 * s;
    const kv = 4.3;
    const hu = front ? AXO_LEGS[l] + 0.9 + 2 * s : AXO_LEGS[l] - 1.6 + 1.7 * s;
    const hv = front ? 6 : 5.8;
    if (u > hu + 2 && u > ku + 1) continue;
    if (segDist(u, av, AXO_LEGS[l], AXO_LEGS[l + 1], ku, kv) < 0.74) return hit(P.body, 1, 0, 0.86);
    if (segDist(u, av, ku, kv, hu, hv) < 0.55) return hit(P.body, 1, 0, 0.9);
    const n = front ? 4 : 5;
    for (let f = 0; f < n; f++) {
      const a = (front ? 0.7 : -0.5) - (f - (n - 1) / 2) * 0.52;
      if (segDist(u, av, hu, hv, hu + Math.sin(a) * 1.5, hv + Math.cos(a) * 1.5) < Math.max(0.2, e.thin * 0.42)) return hit(P.blush, 1, 0, 0.98);
    }
  }
  return false;
}

// front and back outlines of a seahorse's trunk, u up
const SH_FRONT = whaleLine([[14, 1.2], [7, 1.2], [6, 0.9], [5, 0.6], [3.8, 1.15], [2.2, 2.4], [0.4, 3.15], [-1.4, 2.8], [-3.4, 1.4], [-5.6, 0.6], [-8, 0.4], [-19, 0]]);
const SH_BACK = whaleLine([[14, -1.7], [7, -1.7], [6, -1.95], [4.6, -1.7], [3, -1.75], [1, -2.1], [-1, -2.1], [-3, -1.75], [-5.6, -1.75], [-8, -1.6], [-19, -1]]);

function seahorseShape(e, P, u, v) {
  if (u > 11.4 || u < -15.5 || v > 8 || v < -6) return false;
  // the head, bent down like a horse's: turned a little so the snout points low
  const hu = (u - 7.1) * 0.966 + (v - 0.2) * 0.259;
  const hv = (v - 0.2) * 0.966 - (u - 7.1) * 0.259;
  if (hu > -2.4 && hv > -2.6) {
    if (ell(hu, hv, 0.35, 0.75, 0.74, 0.74) < 1) {
      const d = ell(hu, hv, 0.35, 0.75, 0.74, 0.74);
      if (ell(hu, hv, 0.62, 0.98, 0.2, 0.2) < 1) return hit(WHITE);
      return d > 0.55 ? hit(P.gold, 1, 0, 1.05) : hit(SH_EYE);
    }
    const hd = ell(hu, hv, 0, 0.15, 1.62, 2.0);
    if (hd < 1) {
      // rays round the eye, a gill cover, a dark crown
      const a = Math.atan2(hu - 0.35, hv - 0.75);
      if (hypot2(hu - 0.35, hv - 0.75) < 1.5 && Math.sin(a * 7) > 0.55) return hit(P.band, 1, 0, 1.05);
      if (hv < -0.35 && Math.abs(hypot2(hu + 0.35, hv + 0.2) - 1.15) < 0.16) return hit(P.band);
      return hit(P.body, 1, 0, 1.06 - 0.32 * hd + 0.1 * hu);
    }
    // a long tube of a snout, ringed, with a tiny mouth
    if (hv > 1.7 && hv < 6.6) {
      const w = hv > 5.7 ? 0.82 : 0.6 - 0.04 * (hv - 1.7);
      const y = hu + 0.42;
      if (y < w && y > -w) return hv > 6.2 ? hit(P.dark) : hit(Math.sin(hv * 5.2) > 0.5 ? P.band : P.body, 1, 0, 0.98 + 0.25 * y);
    }
    // the coronet: a little crown of bony points, and a spine over the eye
    if (hu > 1.1 && hu < 4 && hv < 1.2) {
      for (let n = 0; n < 4; n++) {
        const b = -1.15 + n * 0.52;
        const L = n === 1 ? 3.7 : n === 2 ? 3.4 : 2.7;
        if (segDist(hu, hv, 1.1, b * 0.8, L, b * 1.35 - 0.35) < 0.36 - (hu - 1.1) * 0.05) return hit(hu > L - 0.8 ? P.gold : P.body, 1, 0, 1.05);
      }
    }
  }
  const x = (14 - u) * 4;
  if (u <= 6.2 && u > -5.7) {
    const i = x | 0;
    const f = x - i;
    const fr = SH_FRONT[i] + (SH_FRONT[i + 1] - SH_FRONT[i]) * f;
    const bk = SH_BACK[i] + (SH_BACK[i + 1] - SH_BACK[i]) * f;
    const p = (v - bk) / (fr - bk);
    // rings of bone, a spine where each meets the edge
    const r = u * 1.08 + 0.42 * (p - 0.4) * (p - 0.4) + 30;
    const g = r - Math.floor(r);
    const knob = Math.max(0, 1 - Math.abs(g - 0.18) * 4.4);
    if (v > bk - 0.62 * knob && v < fr + 0.42 * knob) {
      if (p < 0 || p > 1) return hit(P.gold, 1, 0, 1.02);
      const ridge = g < 0.32;
      const l1 = Math.abs(p - 0.24) < 0.055;
      const l2 = Math.abs(p - 0.66) < 0.05;
      if (ridge && (l1 || l2)) return hit(P.gold, 1, 0, 1.12); // a tubercle
      let k = 0.8 + 0.42 * Math.sin(Math.PI * clamp(p, 0, 1)) - (ridge ? -0.12 : g > 0.78 ? 0.2 : 0);
      if (l1 || l2) k += 0.12;
      if (p > 0.74) return hit(P.belly, 1, 0, k);
      const n = vnoise(u * 0.38 + 40, p * 2.4 + 40, e.seed & 255);
      if (n > 0.62) return hit(P.band, 1, 0, k * 1.05);
      if (!ridge && hash2(Math.round(u * 2.2), Math.round(v * 2.2), e.seed & 63) > 0.9) return hit(P.belly, 1, 0, 1);
      return hit(P.body, 1, 0, k);
    }
    // the back fin, so quick it is only a shimmer; it is what drives him along
    if (v < bk && u < 1.4 && u > -3.4) {
      const s = (1.4 - u) / 4.8;
      const L = 3.1 * Math.pow(Math.sin(Math.PI * s), 0.55) + 0.18 * Math.sin(u * 6 + e.phase * 9);
      const d = bk - v;
      if (d < L) return d > L - 0.3 ? hit(P.gold, 0.8) : hit(P.fin, Math.sin(u * 7 + d * 0.9 + e.phase * 9) > 0.1 ? 0.72 : 0.3);
    }
    // the small fin behind the cheek
    if (u > 3.6 && u < 6) {
      const d = ell(u, v, 4.7, bk - 0.5, 1.05, 1.15 + 0.14 * Math.sin(e.phase * 8));
      if (d < 1) return hit(P.fin, Math.sin(u * 9) > 0 ? 0.8 : 0.45);
    }
  }
  // a square, ringed tail that rolls up forward
  if (u < -4.4) {
    const T = e.tail;
    if (!T) return false;
    let best = 9;
    let bs = 0;
    for (let n = 0; n < 18; n++) {
      const o = n * 2;
      const d = segDist(u, v, T[o], T[o + 1], T[o + 2], T[o + 3]) - 1.16 + 0.047 * n;
      if (d < best) {
        best = d;
        bs = n / 17;
      }
    }
    const lim = Math.max(0, e.thin * 0.5 - 0.35);
    if (best < lim) {
      const ring = Math.sin(bs * 62) > 0.25;
      if (best > lim - 0.3 && ring) return hit(P.gold, 1, 0, 0.95);
      return hit(ring ? P.band : P.body, 1, 0, 1.05 - 0.2 * bs + 0.12 * best);
    }
  }
  return false;
}

// reef fish in profile, v down. P gives the build: h height, back and belly
// colours, `lyre` a long forked tail, `mark` the pattern
function reefFish(e, P, u, v) {
  if (u > 3.2 || u < -5.4 || v > 3.6 || v < -3.8) return false;
  // tail: rays spreading from a narrow stalk, beating
  if (u < -1.9) {
    const t = -1.9 - u;
    const y = v - e.flick * t * 0.3;
    const ay = y < 0 ? -y : y;
    const L = 2.1 + (P.lyre || 0) * Math.pow(Math.min(1, ay / 1.7), 2);
    const w = 0.34 + t * (0.72 - 0.08 * t);
    if (t < L && ay < w && !(t > 1.2 && ay < (t - 1.2) * (P.lyre ? 1.1 : 0.7))) return hit(P.tail, Math.sin((ay / (t + 0.6)) * 20) > 0.1 ? 1 : 0.72, 0, 1.05);
    if (t > 0.5) return false;
  }
  const s = (3 - u) / 5.1; // 0 snout .. 1 tail stalk
  if (s < 0 || s > 1.05) return false;
  const h = 0.32 + (P.h - 0.32) * Math.pow(Math.sin(Math.PI * Math.min(1, Math.pow(s, 0.68) * 0.96)), 0.85);
  const top = -h * 0.98;
  const bot = h * 0.92;
  if (v > top && v < bot && !(s < 0.05 && Math.abs(v) > 0.32)) {
    const d = v / h; // -1 back .. 1 belly
    const ed = ell(u, v, 1.95, -0.22 * P.h, 0.46, 0.44);
    if (ed < 1) return ell(u, v, 2.06, -0.22 * P.h - 0.12, 0.16, 0.14) < 1 ? hit(WHITE) : ed > 0.58 ? hit(P.iris) : hit(SHOAL_DARK);
    // a breast fin fluttering against the flank
    const px = 0.95 - u;
    if (px > 0 && px < 1.45 && Math.abs(v - 0.3 - px * (0.25 + 0.2 * e.flick)) < 0.16 + px * 0.24) return hit(P.pec, 0.94, 0, Math.sin(v * 13 + px * 4) > 0 ? 1.08 : 0.86);
    let k = 1.02 - 0.24 * d * d;
    if (Math.abs(u - 1.12 + 0.35 * d * d) < 0.1) k *= 0.72; // gill cover
    // the flank is a mirror: it flares as the fish banks
    const fl = Math.max(0, 1 - Math.abs(d + 0.1) * 1.7) * e.mirror;
    let c = d < -0.15 ? P.back : P.side;
    if (P.mark === 1) {
      // a surgeonfish's dark palette
      const a = ell(u, v, 0.1, -0.35, 2.35, P.h * 0.72);
      const b = ell(u, v, 0.35, 0.05, 1.15, P.h * 0.36);
      if (a < 1 && b > 1 && u > -2) c = P.ink;
    } else if (P.mark === 2) {
      if (Math.abs(u - 1.85 + 0.12 * v) < 0.42) c = P.ink;
      else if (u < -1.2 && u > -1.75) c = P.ink;
      else if (Math.sin(u * 5 + v * 2.2) > 0.72 && s > 0.3) k *= 0.88;
    } else if (P.mark === 3) {
      if (Math.abs(d + 0.2) < 0.13) c = P.stripe;
    } else if (P.mark === 4 && Math.abs(v + 0.12 - (2.2 - u) * -0.12) < 0.14 && u > 0.8) c = P.stripe;
    if (c !== P.ink && hash2(Math.round(u * 3), Math.round(v * 3 + (Math.round(u * 3) & 1) * 0.5), 41) > 0.8) k *= 1.1; // scales
    if (fl > 0.04 && c !== P.ink) return hitMix(c, WHITE, fl * 0.75, 1, 0, k);
    return hit(c, 1, 0, k);
  }
  // sheer fins along the back and under the tail, held up by spines
  if (s > 0.26 && s < 0.98) {
    const f = Math.sin(Math.PI * Math.pow((s - 0.26) / 0.72, 0.7));
    if (v <= top && v > top - P.fh * f) return hit(P.fin, Math.sin(u * 8 - v * 2) > 0 ? 0.95 : 0.6);
    if (s > 0.5 && v >= bot && v < bot + P.fh * 0.85 * Math.sin(Math.PI * ((s - 0.5) / 0.48))) return hit(P.fin, Math.sin(u * 8 + v * 2) > 0 ? 0.92 : 0.58);
  }
  if (s > 0.32 && s < 0.5 && v >= bot && v < bot + 0.9 * (1 - Math.abs(s - 0.41) / 0.09)) return hit(P.fin, 0.85);
  return false;
}

function mantaShape(e, P, u, v) {
  if (u > 8 || u < -19 || v > 14.4 || v < -14.4) return false;
  const av = v < 0 ? -v : v;
  const gl = e.glow;
  if (av < 3.2) {
    // the scoops on either side of the mouth: flat paddles, unrolling when it feeds
    if (u > 3.4) {
      const p = (u - 3.4) / 3.7;
      if (p < 1) {
        const c = 1.95 - 0.55 * p * p - e.mouthCurl * p * 2;
        const w = 0.72 * Math.pow(1 - p, 0.35) * (1 - 0.25 * p);
        const d = av - c;
        if (d > -w && d < w) return d < -w + 0.36 ? hit(P.belly, 1, 0, 0.9) : hit(P.back, 1, 0, 1.25 - 0.3 * p);
      }
      if (u < 4.6 && av < 1.5) return u > 4.25 - 0.1 * av * av ? hit(P.belly, 1, 0, 0.62) : hit(MANTA_DARK);
    }
    const ed = ell(u, av, 3.3, 2.75, 0.42, 0.34);
    if (ed < 1) return ed < 0.2 ? hit(WHITE) : hit(MANTA_DARK, 1, 0, 0.6);
  }
  const wv = e.wing;
  const span = 13.8 - 1.5 * (wv < 0 ? -wv : wv); // wings raised or lowered look shorter
  const s = av / span;
  if (s < 1) {
    // each wing is a wave: the shoulder leads and the tip follows
    const w = Math.sin(e.phase - s * 1.7);
    const s2 = s * s;
    const front = 4.05 - 0.9 * s - 5.6 * Math.pow(s, 2.3) - 0.9 * w * s2;
    const back = lerp(-4.9, -3.1, s) + 2 * Math.pow(Math.sin(Math.PI * s), 1.15) - 1.5 * Math.pow(s, 7) - 0.9 * w * s2;
    if (u < front && u > back) {
      const p = (front - u) / Math.max(0.2, front - back); // 0 front edge .. 1 back
      // lit like a sheet of cloth in the wind
      const slope = Math.cos(e.phase - s * 1.7);
      let k = 0.94 + 0.32 * slope * s + 0.12 * Math.sin(Math.PI * p);
      // a tip curling over shows its white underside
      if (s > 0.8 && w > 0.35 && p < 0.55) return hit(P.belly, 1, 0, 0.7 + 0.35 * w);
      if (front - u < 0.38) return gl > 0 ? hitMix(P.edge, WHITE, gl * 0.5, 1, 0, 1.1) : hit(P.edge, 1, 0, 0.9 * k);
      const n = vnoise(u * 0.55 + 40, v * 0.55 + 40, e.seed & 255);
      // the white shoulders: two hooks, crisp in front, fading behind
      const a = u - 2.35 + 0.2 * av + 0.5 * (n - 0.5);
      if (av > 0.75 && av < 6 && a < 0.5 && a > -2.6 && av < 6 + a * 1.1) {
        const f = clamp((a + 2.6) / 2.4, 0, 1);
        return hitMix(P.back, P.belly, f * f * 0.95, 1, 0, k);
      }
      if (u - back < 0.36 && s < 0.86) return hit(P.belly, 1, 0, 0.55 * k); // pale hem
      // a broad raised back between the wings
      const hump = Math.exp(-sq(av / 1.9));
      k += 0.22 * hump;
      if (gl > 0.05 && n > 0.62) return hitMix(P.back, P.edge, gl * 0.8, 1, 0, k + 0.2);
      if (n > 0.74) return hit(P.edge, 1, 0, 0.5 * k);
      return hitMix(P.back, P.mid, clamp(0.55 * hump + 0.5 * p * (1 - s) + 0.25 * slope * s, 0, 1), 1, 0, k);
    }
    if (gl > 0.08 && s > 0.55 && u < back && u > back - 2.8) return glyph("·°~*", P.edge, gl * (1 - (back - u) / 2.8) * 0.9);
  }
  // paired fins, a stub of a back fin, and the whip
  if (u < -4 && u > -6.4 && av < 2.4) {
    if (ell(u, av, -4.9, 1.3, 1.35, 0.85) < 1) return hit(P.back, 1, 0, 0.8);
    if (av < 0.36 && u > -6) return hit(P.mid, 1, 0, 1.15);
  }
  if (u < -4.6) {
    const d = -4.6 - u;
    const c = 1.15 * Math.sin(e.tailPh - d * 0.34) * (d / 12);
    const y = v - c;
    if ((y < 0 ? -y : y) < Math.max(0.42 - d * 0.022, e.thin * 0.5)) return hit(P.edge, Math.min(1, 1.15 - d * 0.05), 0, 0.72);
  }
  return false;
}


/* ---------- phoenix: one great bird, plume by plume ---------- */

const phxSouls = []; // little birds of fire on their way up
const phx = { x: 0, y: 0, phase: 0, power: 0, lean: 0, born: null, flareAt: -99 };
const PHX_WHITE = [255, 252, 224];
const PHX_GOLD = [255, 206, 84];
const PHX_FLAME = [255, 116, 34];
const PHX_RED = [206, 34, 26];
const PHX_DEEP = [112, 12, 26];
const PHX_ASH = ["*'·", "^'·", "°·"];
const PHX_AT = { x: 0, y: 0, k: 1 };
function phxHome() {
  PHX_AT.k = Math.min(R.H / 100, R.W / 150);
  PHX_AT.x = R.W * 0.5;
  PHX_AT.y = R.H * 0.27;
  return PHX_AT;
}

// one feather: a quill curving by `bend` over its length, barbs that catch the light
// on their front edge, a ragged tip. Pixels, angle anticlockwise from the right
const PL_C = [0, 0, 0];
function plume(x, y, ang, len, wid, bend, c0, c1, c2, a, seed) {
  const st = 0.72 * R.cell;
  const n = Math.max(3, Math.ceil(len / st));
  const s = len / n;
  let px = x;
  let py = y;
  for (let q = 0; q <= n; q++) {
    const p = q / n;
    const an = ang + bend * p * p;
    const dx = Math.cos(an);
    const dy = -Math.sin(an);
    // slim at the quill, widest two thirds along, notched toward the end
    let w = wid * (0.32 + 0.9 * Math.sin(Math.PI * Math.pow(p, 0.72) * 0.86));
    if (p > 0.55) w *= 0.8 + 0.34 * hash2(q >> 1, seed, 601);
    if (p < 0.45) mixInto(PL_C, c0, c1, p / 0.45);
    else mixInto(PL_C, c1, c2, (p - 0.45) / 0.55);
    const r = PL_C[0];
    const g = PL_C[1];
    const b = PL_C[2];
    const m = Math.max(1, Math.ceil(w / st));
    for (let o = -m; o <= m; o++) {
      const f = o / m;
      const k = o === 0 && p < 0.85 ? 1.22 : f < -0.6 ? 1.12 : 1 - 0.34 * Math.max(0, f) - ((q + (o < 0 ? -o : o)) % 4 === 0 ? 0.13 : 0);
      PL_C[0] = r * k;
      PL_C[1] = g * k;
      PL_C[2] = b * k;
      // barbs sweep back from the quill
      const back = Math.abs(f) * w * 0.55;
      fxCell(((px - dy * f * w - dx * back) / R.cell) | 0, ((py + dx * f * w - dy * back) / R.cell) | 0, PL_C, a, true);
    }
    px += dx * s;
    py += dy * s;
  }
  TIP.x = px;
  TIP.y = py;
}

const PHX_ARM = [];
function phxWing(s, t, X, Y, u, a, open) {
  const p = phx;
  const f = Math.sin(p.phase);
  const lag = (d) => Math.sin(p.phase - d);
  const pw = p.power;
  const fold = (1 - open) * 1.5;
  // shoulder, elbow, wrist, hand
  const a1 = 0.3 + 0.3 * f + 0.1 * pw - fold * 0.7 + p.lean * s;
  const a2 = 0.56 + 0.36 * lag(0.45) + 0.12 * pw - fold * 0.5 + p.lean * s;
  const a3 = 0.36 + 0.42 * lag(0.85) + 0.1 * pw - fold * 0.3 + p.lean * s;
  const P = PHX_ARM;
  P[0] = 2.3;
  P[1] = -3;
  P[2] = P[0] + 9.5 * Math.cos(a1);
  P[3] = P[1] - 9.5 * Math.sin(a1);
  P[4] = P[2] + 10.5 * Math.cos(a2);
  P[5] = P[3] - 10.5 * Math.sin(a2);
  P[6] = P[4] + 5 * Math.cos(a3);
  P[7] = P[5] - 5 * Math.sin(a3);
  const at = (q) => {
    const z = clamp(q, 0, 0.9999) * 3;
    const n = z | 0;
    const m = z - n;
    TIP.x = X + s * (P[n * 2] + (P[n * 2 + 2] - P[n * 2]) * m) * u;
    TIP.y = Y + (P[n * 2 + 1] + (P[n * 2 + 3] - P[n * 2 + 1]) * m) * u;
  };
  // tiers from the back forward: flight feathers, two rows of coverts, down
  for (let tier = 0; tier < 4; tier++) {
    const n = PHX_TIERS[tier][0];
    for (let q = 0; q < n; q++) {
      const z = q / (n - 1);
      at(tier === 0 ? Math.pow(z, 0.85) : z);
      const bx = TIP.x;
      const by = TIP.y;
      // hanging near the body, reaching up and out at the hand
      let an = lerp(-1.42, 0.62, Math.pow(z, 1.25)) + 0.3 * lag(0.5 + z * 1.1) * (0.35 + z) + 0.2 * pw * z - fold * (0.3 + 0.6 * z) + p.lean * s;
      an += 0.025 * Math.sin(t * 2.1 + q * 1.3);
      let L = lerp(PHX_TIERS[tier][1], PHX_TIERS[tier][2], Math.pow(z, 1.15)) * u * (0.93 + 0.13 * hash2(q, tier, 603)) * (1 + 0.1 * pw);
      if (tier === 0 && z > 0.86) L *= 1 - (z - 0.86) * 0.9;
      const w = PHX_TIERS[tier][3] * u * (tier === 0 ? 1 - 0.18 * z : 1);
      const bend = (tier === 0 ? 0.3 * z - 0.1 + 0.16 * lag(1.6 + z) * z : 0.12) + 0.1 * pw;
      const hot = pw * 0.42;
      const c0 = tier === 0 ? PHX_GOLD : tier === 1 ? PHX_FLAME : tier === 2 ? PHX_GOLD : PHX_FLAME;
      const c1 = tier === 0 ? PHX_FLAME : tier === 1 ? PHX_RED : tier === 2 ? PHX_FLAME : PHX_RED;
      const c2 = tier === 0 ? (q & 1 ? PHX_DEEP : PHX_RED) : tier === 1 ? PHX_FLAME : tier === 2 ? PHX_RED : PHX_GOLD;
      plume(bx, by, s > 0 ? an : Math.PI - an, L, w, s * bend, mixInto(PL_0, c0, PHX_WHITE, hot), mixInto(PL_1, c1, PHX_GOLD, hot), mixInto(PL_2, c2, PHX_FLAME, hot), a, q * 7 + tier);
    }
  }
  // the arm itself, a line of light along the front edge
  for (let q = 0; q < 6; q += 2) fxSeg(X + s * P[q] * u, Y + P[q + 1] * u, X + s * P[q + 2] * u, Y + P[q + 3] * u, ((0.8 - q * 0.1) * u) / R.px, PHX_GOLD, a, true, ((0.7 - q * 0.1) * u) / R.px);
}
const PL_0 = [0, 0, 0];
const PL_1 = [0, 0, 0];
const PL_2 = [0, 0, 0];
// feathers, length at the body, length at the hand, width
const PHX_TIERS = [
  [21, 10, 27, 1.25],
  [17, 8, 14.5, 1.15],
  [16, 5.4, 8.6, 1],
  [14, 3, 4.4, 0.85],
];

function drawPhoenix(t, k) {
  const p = phx;
  if (p.born === null) return;
  const age = t - p.born;
  const a = clamp(age / 0.9, 0, 1);
  // it arrives with its wings drawn in, and unfolds them
  const o = clamp((age - 0.3) / 2.4, 0, 1);
  const open = 1 - Math.pow(1 - o, 3);
  const u = k * 0.94;
  const X = p.x;
  const Y = p.y;
  const f = Math.sin(p.phase);
  const pw = p.power;
  fxGlow(X, Y, (38 * u) / R.px, PHX_FLAME, (0.16 + 0.3 * pw) * a);

  // the train: seven long burning plumes, then shorter ones over their roots
  for (let q = 0; q < PHX_TRAIN.length; q += 4) {
    const z = PHX_TRAIN[q];
    const sway = 0.1 * Math.sin(t * 0.8 + z * 2) + 0.05 * Math.sin(p.phase - 1.4) * z;
    const an = -Math.PI / 2 + z * 0.66 * (0.5 + 0.5 * open) + sway * 0.5;
    const L = PHX_TRAIN[q + 1] * u * (0.6 + 0.4 * open);
    const bend = -z * 0.42 + 0.34 * Math.sin(t * 0.95 - Math.abs(z) + (z > 0 ? 1.2 : 0));
    plume(X + z * 1.6 * u, Y + 6 * u, an, L, PHX_TRAIN[q + 2] * u, bend, PHX_GOLD, PHX_FLAME, PHX_TRAIN[q + 3] ? PHX_DEEP : PHX_RED, a, q + 90);
    if (PHX_TRAIN[q + 3]) {
      // flames licking off both sides, and an eye of gold near the end
      const ex = TIP.x;
      const ey = TIP.y;
      const bx = X + z * 1.6 * u;
      const by = Y + 6 * u;
      for (let m = 2; m < 8; m++) {
        const v = m / 9;
        const an2 = an + bend * v * v;
        const cx = lerp(bx, ex, v) + Math.sin(v * Math.PI) * (bend * L * 0.12);
        const cy = lerp(by, ey, v);
        for (let s = -1; s <= 1; s += 2) plume(cx, cy, an2 + s * (0.55 + 0.12 * Math.sin(t * 3 + m + z * 3)), (4.6 - 3 * Math.abs(v - 0.55)) * u, 0.52 * u, -s * 0.5, PHX_GOLD, PHX_FLAME, PHX_RED, a, m + q);
      }
      fxGlow(ex, ey, (3.4 * u) / R.px, PHX_GOLD, 0.5 * a);
      fxSeg(ex, ey - 0.6 * u, ex, ey, (1.35 * u) / R.px, PHX_GOLD, a, true, (0.9 * u) / R.px);
      fxSeg(ex, ey - 0.5 * u, ex, ey - 0.2 * u, (0.62 * u) / R.px, PHX_WHITE, a);
    }
  }
  phxWing(-1, t, X, Y, u, a, open);
  phxWing(1, t, X, Y, u, a, open);

  // the body: a breast of scales of light, narrowing to the train
  const turn = 0.25 * Math.sin(t * 0.23);
  fxSprite(X, Y, 14, (x, y) => {
    if (y > -8.4 && y < 9.2) {
      const w = y < -3.4 ? 1.35 + 1.75 * smooth(-7.6, -3.4, y) : y < 1 ? 3.1 + 0.3 * Math.sin((y + 3.4) * 0.7) : 3.25 * Math.pow(Math.max(0, 1 - (y - 1) / 9.4), 0.62);
      const c = y < -3.4 ? (-3.4 - y) * 0.16 : 0;
      const d = (x - c) / w;
      if (d > -1 && d < 1) {
        const row = Math.floor(y * 0.95 + 40);
        const sx = ((x * 0.85 + (row & 1) * 0.5 + 40) % 1) - 0.5;
        const sy = ((y * 0.95 + 40) % 1) - 0.5;
        const edge = sx * sx + sq(sy + 0.2) > 0.3 ? 0.72 : 1.06;
        const k0 = clamp(0.1 + Math.abs(d - 0.12) * 0.95 + y * 0.05 - 0.35 * pw, 0, 1);
        if (Math.abs(d) > 0.86) return hit(PHX_DEEP, 1, 0, 1.15);
        return k0 < 0.5 ? hitMix(PHX_GOLD, PHX_FLAME, k0 * 2, 1, 0, edge) : hitMix(PHX_FLAME, PHX_RED, k0 * 2 - 1, 1, 0, edge);
      }
    }
    return false;
  }, a, true, u / R.px);
  // a noble head in profile, a hooked beak, a crest of flames
  const hx = X + (0.9 + turn) * u;
  const hy = Y - 9.4 * u + 0.4 * Math.sin(p.phase - 0.6) * u;
  for (let q = 0; q < 6; q++) plume(hx - 0.5 * u, hy - 0.8 * u, 1.62 + q * 0.31 + 0.09 * Math.sin(t * 1.9 + q), (8.6 - Math.abs(q - 2) * 1.2) * u, 0.3 * u, 0.62 + 0.14 * Math.sin(t * 1.5 + q), PHX_FLAME, PHX_RED, PHX_DEEP, a, q + 200);
  fxSprite(hx, hy, 6, (x, y) => {
    if (ell(x, y, 0.75, -0.25, 0.44, 0.4) < 1) return hit(PHX_WHITE);
    if (x > 0.55 && x < 1.6 && Math.abs(y + 0.92 - (x - 0.7) * 0.2) < 0.2) return hit(PHX_DEEP); // the brow
    if (x > 1.4 && x < 4.4) {
      const top = -0.75 + 0.13 * sq(x - 1.4);
      const bot = x < 3 ? 0.62 : 0.62 + (x - 3) * 0.55;
      if (y > top && y < bot && x < 3.9 + y * 0.35) return hit(y > 0.12 && x < 3 ? PHX_RED : PHX_DEEP, 1, 0, y < top + 0.3 ? 1.7 : 1.1);
    }
    const d = ell(x, y, 0, 0, 2.05, 1.8);
    if (d < 1) return d > 0.74 ? hit(PHX_DEEP, 1, 0, 1.2) : hitMix(PHX_GOLD, PHX_FLAME, d * 1.1);
    return false;
  }, a, true, (1.2 * u) / R.px);
  if (f > 0.96 && Math.random() < 0.3) spark(X + rand(-30, 30) * u, Y - rand(4, 18) * u, { vy: 14 * R.dpr, wob: 12 * R.dpr, life: rand(1, 2), ch: "·'", c: PHX_GOLD, a: 0.8 });
}
// spread, length, width, long one?
const PHX_TRAIN = [-1.5, 17, 1.2, 0, 1.5, 17, 1.2, 0, -0.95, 27, 1.35, 1, 0.95, 27, 1.35, 1, -0.42, 34, 1.4, 1, 0.42, 34, 1.4, 1, 0, 43, 1.6, 1, -0.7, 14, 1.5, 0, 0.7, 14, 1.5, 0, -0.25, 13, 1.4, 0, 0.25, 13, 1.4, 0];

function phxSoul(s, t, k) {
  const f = Math.sin((t - s.born) * 15);
  const c = Math.cos(s.h);
  const n = Math.sin(s.h);
  const age = Math.min(1, (t - s.born) * 5);
  fxGlow(s.x, s.y, (7 * k) / R.px, PHX_FLAME, 0.6 * age);
  const px = R.px;
  fxSeg(s.x + c * 1.5 * k, s.y + n * 1.5 * k, s.x - c * 3.6 * k, s.y - n * 3.6 * k, (0.85 * k) / px, PHX_WHITE, age, true, 0.2);
  for (let w = -1; w <= 1; w += 2) {
    const a = s.h + w * (1.9 + 0.55 * f);
    const mx = s.x + Math.cos(a) * 2.6 * k;
    const my = s.y + Math.sin(a) * 2.6 * k;
    fxSeg(s.x, s.y, mx, my, (0.8 * k) / px, PHX_GOLD, age, true, (0.7 * k) / px);
    fxSeg(mx, my, mx + Math.cos(a + w * 0.7) * 2.6 * k, my + Math.sin(a + w * 0.7) * 2.6 * k, (0.7 * k) / px, PHX_FLAME, age, true, 0.15);
  }
}
/* ---------- END phoenix */

/* ---------- seahorse: coral hitch ---------- */

const shCorals = []; // { x, y, born, until, col, hitcher, latchedAt }
const SH_EYE = [20, 20, 30];
const SH_CORAL_COLS = [
  [255, 106, 146],
  [255, 174, 78],
  [92, 228, 214],
  [208, 126, 255],
];
/* ---------- END seahorse */

/* ---------- fireflies: synchronized lantern wave ---------- */

const ffPulses = []; // { x, y, born, until, synced }
const FF_BODY = [34, 30, 32];
const FF_GOLD = [232, 255, 112];
const FF_COLLAR = [240, 120, 84];
const FF_CASE = [74, 58, 66];
const FF_AMBER = [150, 190, 40];
function fireflyShape(e, P, u, v) {
  const av = v < 0 ? -v : v;
  if (u > 5.4 || u < -5 || av > 5.6) return false;
  const gl = e.glow;
  // the lantern: three rings of cold light, almost white at the heart
  const ld = ell(u, v, -2.2, 0, 2.2, 1.3);
  if (ld < 1 && u < -0.9) return hitMix(P.glow, P.core, clamp((1.25 - ld) * gl, 0, 1), 1, 0, (0.5 + 0.66 * gl) * (Math.abs(((u + 10) % 1.2) - 0.6) < 0.12 ? 0.86 : 1));
  // a flat amber shield over the head, one dark spot on it
  const sd = ell(u, v, 2.2, 0, 1.0, 1.25);
  if (sd < 1) return av < 0.42 && u < 2.9 ? hit(FF_BODY, 1, 0, 1.5) : hitMix(FF_COLLAR, FF_STRAW, sd * 0.7, 1, 0, 0.92);
  if (ell(u, av, 3.3, 0.55, 0.38, 0.36) < 1) return hit(FF_BODY, 1, 0, 1.6);
  if (u > 3.3 && Math.abs(av - 0.3 - (u - 3.3) * 0.62) < Math.max(0.16, e.thin * 0.38)) return hit(FF_CASE, 0.9, 0, 1.6);
  // slate wing cases edged in straw, parted for flight
  const cx = (u - 1) * -0.86 + (av - 0.5) * 0.5;
  const cy = (u - 1) * 0.5 + (av - 0.5) * 0.86;
  const cd = ell(cx, cy, 1.9, 0.35, 2.15, 0.82);
  if (cd < 1) return cd > 0.68 && cy > 0.35 ? hit(FF_STRAW, 1, 0, 0.92) : hit(FF_CASE, 1, 0, 1.2 - 0.3 * cd);
  if (ell(u, v, 0, 0, 1.5, 0.8) < 1) return hit(FF_BODY, 1, 0, 1.3);
  const wd = ell(u + 0.3 + (av - 3) * (0.34 + 0.24 * e.flap), av, 0, 3, 1.05, 2.5);
  if (wd < 1) return hitMix(P.wing, P.glow, 0.5 * gl, (wd > 0.7 ? 0.4 : 0.2) + 0.16 * gl);
  return false;
}
const FF_STRAW = [226, 190, 120];

/* ---------- END fireflies */

/* ---------- turtle: giant bubble boop ---------- */

const turtBubbles = []; // { x, y, bx, by, born, popped, popAt, chaser }
const TURT_EYE = [18, 24, 22];
const TURT_BUB_A = [134, 238, 255];
const TURT_BUB_B = [212, 174, 255];
const TURT_HEART = [255, 134, 178];
const TURT_PT = { x: 0, y: 0 };
// centres of the plates, as (u, |v|) pairs: a middle row, then one at each side
const TURT_PLATES = [3.9, 0, 1.9, 0, -0.35, 0, -2.6, 0, -4.7, 0, 3.1, 2.7, 0.8, 3.1, -1.6, 2.95, -3.75, 2.3];

// dark scales outlined in pale skin
function turtleSkin(P, u, v, edge, k) {
  if (edge) return hit(P.spot, 1, 0, 0.94 * k);
  const row = Math.floor(v / 1.05);
  const x = ((u / 1.15 + (row & 1) * 0.5 + 40) % 1) - 0.5;
  const y = v / 1.05 - row - 0.5;
  return x * x + y * y < 0.13 ? hit(P.rim, 1, 0, 1.25 * k) : hit(P.skin, 1, 0, k);
}
function turtleShape(e, P, u, v) {
  const av = v < 0 ? -v : v;
  if (u > 10 || u < -10 || av > 13.4) return false;
  const st = e.stroke;
  // the shell: domed, with thirteen plates and a scalloped border
  const uN = (u + 0.45) / 6;
  if (uN < 1 && uN > -1.03) {
    const wd = 4.9 * (0.86 + 0.2 * Math.sin(clamp((uN + 1) * 0.5, 0, 1) * Math.PI * 1.25));
    const sd = uN * uN + sq(v / wd);
    if (sd < 1) {
      if (sd > 0.76) {
        const a = Math.atan2(v / wd, uN) * 3.98;
        if (Math.abs(a - Math.round(a)) > 0.4) return hit(P.rim);
        return sd < 0.8 ? hit(P.rim) : hitMix(P.scute, P.shell, (sd - 0.8) * 4, 1, 0.02, 0.98);
      }
      let pu = 0;
      let pv = 0;
      let d1 = 99;
      let d2 = 99;
      for (let q = 0; q < TURT_PLATES.length; q += 2) {
        const d = hypot2(u - TURT_PLATES[q], (av - TURT_PLATES[q + 1]) * 0.86);
        if (d < d1) {
          d2 = d1;
          d1 = d;
          pu = TURT_PLATES[q];
          pv = TURT_PLATES[q + 1];
        } else if (d < d2) d2 = d;
      }
      // the seam down the axis is no seam: the middle row straddles it
      if (d2 - d1 < 0.34) return hit(P.rim, 1, 0, 1.05);
      const dome = 1.16 - sd * 0.5 - (v > 0 ? 0.03 : 0) * v;
      const st0 = Math.sin(Math.atan2(av - pv, u - pu + 1.3) * 11 + pu) + 0.5 * (vnoise(u * 1.3 + 30, v * 1.3 + 30, 791) - 0.5);
      if (st0 > 0.35 && d1 > 0.35) return hit(P.ray, 1, 0, dome * (1.25 - 0.2 * d1));
      return hitMix(P.scute, P.shell, clamp(d1 * 0.5 - 0.1, 0, 1), 1, 0.01, dome);
    }
  }
  // a rounded head with big gentle eyes and pale-edged scales
  const hd = ell(u, v, 7.2, 0, 2.35, 1.75);
  if (hd < 1) {
    if (ell(u, av, 7.75, 1.08, 0.66, 0.56) < 1) return ell(u, av, 7.98, 1.2, 0.18, 0.16) < 1 ? hit(WHITE) : hit(TURT_EYE);
    if (u < 8.4 && (ell(u, v, 7.4, 0, 0.7, 0.55) < 1 || ell(u, av, 6.3, 0.65, 0.62, 0.42) < 1)) return hit(P.scute, 1, 0, 0.92);
    return hitMix(P.spot, P.skin, clamp(1.7 - hd * 1.5, 0, 1), 1, 0, 1);
  }
  if (u > 4.4 && u < 6.2 && av < 1.35) return hit(P.skin, 1, 0, Math.sin(u * 6) > 0.35 ? 0.72 : 0.88);
  if (u < -5.8 && u > -8 && av < 0.62 * (1 - (-5.8 - u) / 2.4)) return hit(P.skin, 1, 0, 0.8);
  // long front flippers, flying through the water
  if (av > 2.4) {
    const s = (av - 2.4) / 10.2;
    if (s < 1.02 && u > -8 && u < 7.4) {
      const c = 3.1 + 2.7 * st * s + 1.3 * Math.sin(Math.PI * Math.min(1, s * 1.1)) - 6.2 * s * s + 0.75 * e.sweep * s;
      const ch = lerp(1.75, 0.55, s * s) * (s > 0.86 ? Math.sqrt(Math.max(0, 1 - sq((s - 0.86) / 0.17))) : 1);
      const y = u - c;
      if (y < ch && y > -ch * 1.15) return turtleSkin(P, u - 2.7 * st * s, av, y > ch - 0.42 || y < -ch * 1.15 + 0.32, 1 + 0.08 * st);
      if (st < -0.15 && s > 0.6 && y < -ch && y > -ch - 1.8) return glyph("°~·", P.spot, 0.56 * -st);
    }
  }
  // rear paddles, steering
  if (u < -3.4 && av > 1.2 && av < 6.6) {
    const sw = 0.3 * Math.sin(e.phase * 0.5 + (v > 0 ? 1.2 : 0));
    const x = -3.9 - u;
    const y = av - 2.5 - x * (0.52 + sw * 0.4);
    const w = 1.25 * Math.sqrt(Math.max(0, 1 - sq((x - 2.1) / 2.9)));
    if (y < w && y > -w) return turtleSkin(P, u, av, Math.abs(y) > w - 0.36, 0.9);
  }
  return false;
}
/* ---------- END turtle */


/* ---------- dragons ----------
   Seen from above (and very slightly from the side), gliding like the cranes
   on big membranous wings. +u toward the head (snout at u = 12.8), v lateral. */

const DRAGON_PT = { x: 0, y: 0 };
const FIRE_CORE = [255, 248, 214];
const FIRE_HOT = [255, 214, 96];
const FIRE_MID = [255, 150, 50];
const FIRE_COOL = [236, 76, 40];
const FIRE_CHARS = "*+x·°";
const DRAGON_FLAME = { mx: 0, my: 0, c: 1, s: 0, len: 0, reach: 0 };

// lateral sway of the neck and tail
function dragonSway(u, e) {
  if (u > 4) return 0.5 * e.sw * sq((u - 4) / 8);
  if (u < -4) return 1.4 * ((-4 - u) / 13) * Math.sin(e.tw + u * 0.35);
  return 0;
}

/* The wing, built like a bat's: an arm from the shoulder to the elbow and the
   wrist (with a small thumb claw), then four long fingers fanning back, the
   membrane stretched between them in scallops and attached along the flank.
   Points are (u, w): w runs out from the body side, at full spread. */
const WING_SPAN = 13;
const WING = (() => {
  const S = WING_SPAN;
  const sh = [1.6, 0];
  const el = [3.8, 0.3 * S];
  const wr = [2.7, 0.52 * S];
  const tips = [[-1.4, 1.0 * S], [-4.3, 0.86 * S], [-6.0, 0.64 * S], [-6.5, 0.38 * S]];
  const attach = [-5.4, 0.02 * S];
  const fan = tips.concat([attach]).map((p) => ({ p, ang: Math.atan2(p[1] - wr[1], p[0] - wr[0]), len: Math.hypot(p[0] - wr[0], p[1] - wr[1]) }));
  return { sh, el, wr, tips, attach, fan };
})();

// 0 nothing, 1 membrane (with how far out, in out.r), 2 bone, 3 claw
const WING_HIT = { kind: 0, depth: 0 };
const WING_UV = new Float64Array(2);
function dragonWingAt() {
  const W = WING;
  const H = WING_HIT;
  const u = WING_UV[0];
  const ws = WING_UV[1];
  H.kind = 0;
  if (ws < -0.3 || ws > WING_SPAN + 1.2 || u > 4.6 || u < -7.6) return H;
  // bones: the arm, and the fingers reaching slightly past the membrane to a claw
  {
    const ax = W.sh[0], ay = W.sh[1];
    const dx = W.el[0] - ax, dy = W.el[1] - ay;
    let t = ((u - ax) * dx + (ws - ay) * dy) / (dx * dx + dy * dy || 1);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = u - (ax + dx * t), ey = ws - (ay + dy * t);
    if (Math.sqrt(ex * ex + ey * ey) < 0.55) { H.kind = 2; return H; }
  }
  {
    const ax = W.el[0], ay = W.el[1];
    const dx = W.wr[0] - ax, dy = W.wr[1] - ay;
    let t = ((u - ax) * dx + (ws - ay) * dy) / (dx * dx + dy * dy || 1);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = u - (ax + dx * t), ey = ws - (ay + dy * t);
    if (Math.sqrt(ex * ex + ey * ey) < 0.48) { H.kind = 2; return H; }
  }
  {
    const ax = W.wr[0], ay = W.wr[1];
    const dx = 0.9, dy = 0.5;
    let t = ((u - ax) * dx + (ws - ay) * dy) / (dx * dx + dy * dy || 1);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = u - (ax + dx * t), ey = ws - (ay + dy * t);
    if (Math.sqrt(ex * ex + ey * ey) < 0.3) { H.kind = 3; return H; } // thumb claw
  }
  for (let ti = 0; ti < W.tips.length; ti++) {
    const t = W.tips[ti];
    const dx = t[0] - W.wr[0];
    const dy = t[1] - W.wr[1];
    const L = Math.sqrt(dx * dx + dy * dy);
    const ex = t[0] + (dx / L) * 0.7;
    const ey = t[1] + (dy / L) * 0.7;
    const ax = W.wr[0], ay = W.wr[1];
    const sdx = ex - ax, sdy = ey - ay;
    let p = ((u - ax) * sdx + (ws - ay) * sdy) / (sdx * sdx + sdy * sdy || 1);
    p = p < 0 ? 0 : p > 1 ? 1 : p;
    const qx = u - (ax + sdx * p), qy = ws - (ay + sdy * p);
    if (Math.sqrt(qx * qx + qy * qy) < 0.32) {
      const hx = u - t[0], hy = ws - t[1];
      const wx = u - W.wr[0], wy = ws - W.wr[1];
      H.kind = Math.sqrt(hx * hx + hy * hy) < 0.75 && Math.sqrt(wx * wx + wy * wy) > L ? 3 : 2;
      return H;
    }
  }
  // membrane: the triangles by the arm, and the fan between the fingers
  {
    const a = W.sh, b = W.el, c = W.wr;
    const d1 = (u - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (ws - b[1]);
    const d2 = (u - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (ws - c[1]);
    const d3 = (u - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (ws - a[1]);
    if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) {
      H.kind = 1;
      H.depth = 0.25;
      return H;
    }
  }
  {
    const a = W.sh, b = W.wr, c = W.attach;
    const d1 = (u - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (ws - b[1]);
    const d2 = (u - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (ws - c[1]);
    const d3 = (u - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (ws - a[1]);
    if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) {
      H.kind = 1;
      H.depth = 0.25;
      return H;
    }
  }
  const ang = Math.atan2(ws - W.wr[1], u - W.wr[0]);
  const wdx = u - W.wr[0], wdy = ws - W.wr[1];
  const d = Math.sqrt(wdx * wdx + wdy * wdy);
  for (let k = 0; k < W.fan.length - 1; k++) {
    const A = W.fan[k];
    const B = W.fan[k + 1];
    // angles sweep from the outer finger round to the flank
    let a0 = A.ang;
    let a1 = B.ang;
    let x = ang;
    if (a1 < a0) a1 += TAU;
    if (x < a0) x += TAU;
    if (x > a1) continue;
    const fr = (x - a0) / (a1 - a0 || 1);
    // each panel of membrane is pulled in between the fingertips
    const scallop = k === W.fan.length - 2 ? 0.12 : 0.24;
    const r = lerp(A.len, B.len, fr) * (1 - scallop * Math.sin(Math.PI * fr));
    if (d < r) {
      H.kind = 1;
      H.depth = d / r;
      return H;
    }
    return H;
  }
  return H;
}

function sampleDragon(e) {
  const u = SCRATCH_F[0];
  const v = SCRATCH_F[1];
  if (u < -19 || u > 14.5) return false;
  const P = e.pal;
  const sway = u > 4 ? 0.5 * e.sw * sq((u - 4) / 8) : u < -4 ? 1.4 * ((-4 - u) / 13) * Math.sin(e.tw + u * 0.35) : 0;
  const vv = v - sway;
  const av = vv < 0 ? -vv : vv + 0;
  const nearSide = ((v || 1) < 0) === ((e.near || 1) < 0) ? 1 : 0;
  const nr = e.near || 0;
  const tilt = nr < 0 ? -nr : nr + 0;
  const side = nearSide ? 1 + 0.08 * tilt : 1 - 0.1 * tilt;

  // head: a long skull, brow ridges over glowing eyes, nostrils, two pairs of horns
  if (u > 8) {
    {
      const ea = (u - 10.5) / 0.38, eb = (av - 0.72) / 0.3;
      if (ea * ea + eb * eb < 1) {
      out.r = P.eye[0] * (1.2);
      out.g = P.eye[1] * (1.2);
      out.b = P.eye[2] * (1.2);
      out.a = 1;
      out.ch = null;
      out.shine = 0.3;
      return true;
    };
    }
    {
      const ax = 9.9, ay = 0.95, dx = 11.1 - 9.9, dy = 0.75 - 0.95;
      let t = ((u - ax) * dx + (av - ay) * dy) / (dx * dx + dy * dy || 1);
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = u - (ax + dx * t), ey = av - (ay + dy * t);
      if (Math.sqrt(ex * ex + ey * ey) < 0.22) {
      out.r = P.dark[0] * (side);
      out.g = P.dark[1] * (side);
      out.b = P.dark[2] * (side);
      out.a = 1;
      out.ch = null;
      out.shine = 0;
      return true;
    };
    }
    if (u > 12.4 && u < 12.9 && (av - 0.35 < 0 ? -(av - 0.35) : (av - 0.35) + 0) < 0.16) {
      out.r = P.dark[0];
      out.g = P.dark[1];
      out.b = P.dark[2];
      out.a = 1;
      out.ch = null;
      out.shine = 0;
      return true;
    };
    const jaw = 0.3 * (e.jaw || 0);
    {
      const ea = (u - 10.0) / 1.9, eb = vv / (1.25 + jaw);
      if (ea * ea + eb * eb < 1 || (u > 10.5 && u < 13.3 && av < (0.95 + jaw) * (1 - (u - 10.5) / 3.6))) {
        if (u > 12 && av < 0.18 && e.jaw > 0.3) {
      out.r = FIRE_HOT[0];
      out.g = FIRE_HOT[1];
      out.b = FIRE_HOT[2];
      out.a = 1;
      out.ch = null;
      out.shine = 0;
      return true;
    };
        {
      out.r = P.body[0] * ((av < 0.3 ? 1.1 : 1) * side);
      out.g = P.body[1] * ((av < 0.3 ? 1.1 : 1) * side);
      out.b = P.body[2] * ((av < 0.3 ? 1.1 : 1) * side);
      out.a = 1;
      out.ch = null;
      out.shine = 0.06;
      return true;
    };
      }
    }
  }
  {
    const ax = 9.2, ay = 0.75, dx = 7.0 - 9.2, dy = 1.9 - 0.75;
    let t = ((u - ax) * dx + (av - ay) * dy) / (dx * dx + dy * dy || 1);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = u - (ax + dx * t), ey = av - (ay + dy * t);
    if (Math.sqrt(ex * ex + ey * ey) < 0.3) {
      out.r = P.horn[0];
      out.g = P.horn[1];
      out.b = P.horn[2];
      out.a = 1;
      out.ch = null;
      out.shine = 0;
      return true;
    };
  }
  {
    const ax = 7.0, ay = 1.9, dx = 6.0 - 7.0, dy = 2.0 - 1.9;
    let t = ((u - ax) * dx + (av - ay) * dy) / (dx * dx + dy * dy || 1);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = u - (ax + dx * t), ey = av - (ay + dy * t);
    if (Math.sqrt(ex * ex + ey * ey) < 0.22) {
      out.r = P.horn[0];
      out.g = P.horn[1];
      out.b = P.horn[2];
      out.a = 1;
      out.ch = null;
      out.shine = 0;
      return true;
    };
  }
  {
    const ax = 9.6, ay = 1.1, dx = 8.4 - 9.6, dy = 1.7 - 1.1;
    let t = ((u - ax) * dx + (av - ay) * dy) / (dx * dx + dy * dy || 1);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = u - (ax + dx * t), ey = av - (ay + dy * t);
    if (Math.sqrt(ex * ex + ey * ey) < 0.2) {
      out.r = P.horn[0] * (0.9);
      out.g = P.horn[1] * (0.9);
      out.b = P.horn[2] * (0.9);
      out.a = 1;
      out.ch = null;
      out.shine = 0;
      return true;
    };
  }

  // neck, body and tail: rows of scales, a crest of spines down the back
  let hw = 0;
  if (u > 4 && u <= 9) hw = 0.95 - 0.35 * ((u - 4) / 5);
  else if (u > -4.5 && u <= 4) {
    const q = (u + 0.2) / 4.3;
    const rad = 1 - q * q;
    hw = 1.95 * Math.sqrt(rad > 0 ? rad : 0) + 0.4;
  } else if (u <= -4.5 && u > -16.5) {
    const w = 1.3 * (1 - (-4.5 - u) / 12.5) + 0.15;
    hw = w > e.thin ? w : e.thin;
  }
  if (hw > 0 && av < hw) {
    // spines: little diamonds along the middle of the back
    const sp = ((u * 0.75) % 1 + 1) % 1;
    if (u < 8.5 && u > -14 && av < 0.42 * (1 - (sp - 0.5 < 0 ? -(sp - 0.5) : (sp - 0.5) + 0) * 2) + 0.05) {
      out.r = P.dark[0] * (1.05);
      out.g = P.dark[1] * (1.05);
      out.b = P.dark[2] * (1.05);
      out.a = 1;
      out.ch = null;
      out.shine = 0;
      return true;
    };
    const scale = ((Math.floor(u * 1.7) + Math.floor(av * 1.7)) & 1) ? 0.92 : 1;
    {
      out.r = P.body[0] * ((av > hw * 0.72 ? 0.86 : 1) * scale * side);
      out.g = P.body[1] * ((av > hw * 0.72 ? 0.86 : 1) * scale * side);
      out.b = P.body[2] * ((av > hw * 0.72 ? 0.86 : 1) * scale * side);
      out.a = 1;
      out.ch = null;
      out.shine = 0.05;
      return true;
    };
  }
  // spade at the end of the tail
  if (u < -15.8 && u > -18.6 && av < 1.2 * (1 - ((u + 16.9) < 0 ? -(u + 16.9) : (u + 16.9) + 0) / 1.7)) {
      out.r = P.dark[0];
      out.g = P.dark[1];
      out.b = P.dark[2];
      out.a = 1;
      out.ch = null;
      out.shine = 0;
      return true;
    };
  // hind legs tucked back, claws showing
  {
    const ea = (u + 2.8) / 1.0, eb = (av - 1.9) / 0.6;
    if (ea * ea + eb * eb < 1) {
      out.r = P.body[0] * (0.82 * side);
      out.g = P.body[1] * (0.82 * side);
      out.b = P.body[2] * (0.82 * side);
      out.a = 1;
      out.ch = null;
      out.shine = 0;
      return true;
    };
  }
  {
    const ax = -3.4, ay = 2.2, dx = -4.6 + 3.4, dy = 2.4 - 2.2;
    let t = ((u - ax) * dx + (av - ay) * dy) / (dx * dx + dy * dy || 1);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = u - (ax + dx * t), ey = av - (ay + dy * t);
    if (Math.sqrt(ex * ex + ey * ey) < 0.25) {
      out.r = P.horn[0] * (0.85);
      out.g = P.horn[1] * (0.85);
      out.b = P.horn[2] * (0.85);
      out.a = 1;
      out.ch = null;
      out.shine = 0;
      return true;
    };
  }

  // the wings: the one on the viewer's side a little longer and lighter
  const reach = nearSide ? 1 + 0.08 * tilt : 1 - 0.14 * tilt;
  const fr = e.f * reach;
  const ws = (av - 1.15) / (fr > 0.25 ? fr : 0.25);
  WING_UV[0] = u;
  WING_UV[1] = ws;
  const wh = dragonWingAt();
  if (!wh.kind) return false;
  const shade = (0.72 + 0.28 * e.f) * (nearSide ? 1 : 1 - 0.18 * tilt);
  if (wh.kind === 2) {
      out.r = P.dark[0] * (shade * 1.1);
      out.g = P.dark[1] * (shade * 1.1);
      out.b = P.dark[2] * (shade * 1.1);
      out.a = 1;
      out.ch = null;
      out.shine = 0;
      return true;
    };
  if (wh.kind === 3) {
      out.r = P.horn[0] * (shade);
      out.g = P.horn[1] * (shade);
      out.b = P.horn[2] * (shade);
      out.a = 1;
      out.ch = null;
      out.shine = 0;
      return true;
    };
  // the membrane: lit near the bones, deeper and more see-through toward its edge
  {
      out.r = lerp(P.web[0], P.tip[0], wh.depth * 0.6) * (shade * (1.12 - 0.32 * wh.depth));
      out.g = lerp(P.web[1], P.tip[1], wh.depth * 0.6) * (shade * (1.12 - 0.32 * wh.depth));
      out.b = lerp(P.web[2], P.tip[2], wh.depth * 0.6) * (shade * (1.12 - 0.32 * wh.depth));
      out.a = 1;
      out.ch = null;
      out.shine = 0;
      return true;
    };
}

// the tip of the snout, in screen pixels
function dragonMouth(e) {
  return spritePoint(e, 13.3, dragonSway(13.3, e), DRAGON_PT);
}

// where the fire starts and which way it goes; the stream stops short of any other dragon
function dragonFlame(e, t) {
  const b = e.breath;
  const f = DRAGON_FLAME;
  const m = dragonMouth(e);
  f.mx = m.x;
  f.my = m.y;
  // one direction for the whole breath: the head's, with the small angle it was aimed at
  const dir = e.heading + (b.rel || 0);
  f.c = Math.cos(dir);
  f.s = Math.sin(dir);
  const k = scaleFor(e) * R.cell;
  f.reach = b.range || 24 * k;
  let len = f.reach * Math.min(1, (t - b.fireAt) / 0.4) * Math.min(1, (b.end - t) / 0.5 + 0.2);
  for (const o of entities) {
    if (o === e || o.A !== e.A || o.leaving || o.bokeh) continue;
    const px = o.x - m.x;
    const py = o.y - m.y;
    const along = px * f.c + py * f.s;
    const lat = Math.abs(-px * f.s + py * f.c);
    const ko = scaleFor(o) * R.cell;
    if (along > 0 && lat < 8 * ko) len = Math.min(len, Math.max(0, along - 22 * ko));
  }
  f.len = Math.max(0, len);
  return f;
}
// a rolling jet of fire: a white-hot core, tongues curling off it, sparks at the end
function drawFlame(f, k, t, seed) {
  const L = f.len / R.cell;
  const W = 5 * k;
  const ci = f.mx / R.cell;
  const cj = f.my / R.cell;
  const ex = ci + f.c * L;
  const ey = cj + f.s * L;
  fxGlow(f.mx + f.c * f.len * 0.6, f.my + f.s * f.len * 0.6, (L * 0.75) / R.u, FIRE_COOL, 0.3);
  for (let j = Math.floor(Math.min(cj, ey) - W); j <= Math.max(cj, ey) + W; j++) {
    for (let i = Math.floor(Math.min(ci, ex) - W); i <= Math.max(ci, ex) + W; i++) {
      const dx = i + 0.5 - ci;
      const dy = j + 0.5 - cj;
      const al = dx * f.c + dy * f.s;
      if (al < 0 || al > L) continue;
      const h = al / L;
      const s = al / k;
      let lat = (-dx * f.s + dy * f.c) / k;
      lat += Math.sin(s * 0.55 - t * 13) * 0.9 * h; // the jet snakes a little
      const n = vnoise(s * 0.42 - t * 11, lat * 0.6 + 50, seed & 1023);
      const n2 = vnoise(s * 1.1 - t * 17, lat * 1.3 + 90, seed & 511);
      const w = (0.45 + 4.2 * Math.pow(h, 0.75)) * (h > 0.8 ? Math.sqrt(Math.max(0, 1 - sq((h - 0.8) / 0.2))) : 1);
      const d = Math.abs(lat) / (w * (0.55 + 0.75 * n) + 0.01);
      if (d > 1) continue;
      const heat = 1.15 - 0.72 * h - 0.62 * d * d + 0.3 * (n2 - 0.5);
      if (heat < 0.14) {
        glyphCell(i, j, FIRE_CHARS[(hash2(i, j, (t * 12) | 0) * FIRE_CHARS.length) | 0], FIRE_COOL, 0.85);
        continue;
      }
      const c = heat > 0.8 ? FIRE_CORE : heat > 0.55 ? FIRE_HOT : heat > 0.32 ? FIRE_MID : FIRE_COOL;
      fxCell(i, j, c, Math.min(0.97, 0.5 + heat), true);
    }
  }
}
let dragonNext = null; // a tap made while a dragon was already breathing

// picks the dragon best placed for the spot: close, but not on top of it, and facing it
function dragonAim(s, t) {
  let best = null;
  let bs = Infinity;
  for (const e of liveAnimals()) {
    const k = scaleFor(e) * R.cell;
    const d = hypot2(s.x - e.x, s.y - e.y) / k;
    const off = Math.abs(angleDiff(Math.atan2(s.y - e.y, s.x - e.x), e.heading));
    const score = Math.abs(d - 28) + off * 14;
    if (score < bs) {
      bs = score;
      best = e;
    }
  }
  if (best) best.breath = { x: s.x, y: s.y, tree: s.tree, t0: t, fireAt: Infinity, end: Infinity, rel: 0, range: 0 };
  else if (s.tree && s.tree.at < 0) s.tree.at = t;
}
// one wing faces the moon, the other falls into its own shade; the skin between the
// fingers is thin enough to glow, and every scale has a wet edge
function moonlit(e, u, v) {
  const av = v < 0 ? -v : v;
  const h = e.heading;
  const face = (Math.sin(h) * 0.66 - Math.cos(h) * -0.75) * (v < 0 ? 1 : -1); // how much this side leans to the light
  const far = clamp((av - 1.5) / 11, 0, 1);
  if (av > 1.7) {
    const n = vnoise(u * 0.8 + 40, av * 0.8 + 40, e.seed & 255);
    const fold = 0.5 + 0.5 * Math.sin(av * 1.15 - u * 0.5 + 0.8);
    const k = 0.84 + 0.34 * face * (0.4 + 0.6 * far) + 0.2 * (fold - 0.5) + 0.22 * (n - 0.5) + 0.24 * far * far;
    out.r = out.r * k + 12 * far;
    out.g = out.g * k + 10 * far;
    out.b = out.b * k + 18 * far;
  } else {
    const k = 1.06 + 0.3 * face * (av / 1.7) + 0.22 * Math.exp(-sq((v + 0.5 * face) / 0.6));
    out.r *= k;
    out.g *= k;
    out.b *= k * 1.03;
  }
  return true;
}
/* ---------- END dragons */

const ANIMAL_BY_ID = Object.fromEntries(ANIMALS.map((a) => [a.id, a]));

/* =========================================================================
   Host bridge
   The Linux launcher (src/ascii-animals-screensaver) injects
   window.SAVER_HOST = { mode, settings, ... } before this script runs, and
   receives JSON messages on window.webkit.messageHandlers.saver.
   Opened straight in a browser there is no host: settings live in
   localStorage and the mode comes from ?mode=saver|settings.
   ========================================================================= */

const HOST = window.SAVER_HOST || null;
const MODE = HOST ? HOST.mode : new URLSearchParams(location.search).get("mode") === "saver" ? "saver" : "settings";
const IS_SAVER = MODE === "saver";
document.documentElement.dataset.mode = MODE;

function postToHost(msg) {
  if (!HOST) return;
  try {
    window.webkit.messageHandlers.saver.postMessage(JSON.stringify(msg));
  } catch {
    /* no handler registered: nothing to tell */
  }
}

/* =========================================================================
   Settings
   ========================================================================= */

const STORAGE_KEY = "asciiScreensaver.v1";
const LAST_SHOWN_KEY = "asciiScreensaver.lastShown";

function defaultTune() {
  return Object.fromEntries(ANIMALS.map((a) => [a.id, { direction: a.direction, spread: a.spread }]));
}

// 24-hour clock unless the system locale uses AM/PM
const LOCALE_24H = (() => {
  try {
    const hc = new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hourCycle;
    return hc !== "h11" && hc !== "h12";
  } catch {
    return true;
  }
})();

const TUNE_VERSION = 2;

const DEFAULTS = {
  // screensaver (the launcher reads `enabled` and `idleMinutes` too)
  enabled: true,
  idleMinutes: 3,
  rotate: 5,
  random: true,
  animal: "butterflies",
  // clock
  lang: "auto",
  clock24: LOCALE_24H,
  greeting: true,
  name: "",
  // movement and look
  density: 1,
  speed: 1,
  size: 1,
  depth: 0.6,
  sway: 0.5,
  cell: 6,
  trails: true,
  bokeh: true,
  scenery: true,
  daylight: true,
  // clicks in the settings window
  reach: 220,
  scare: 1,
  tune: defaultTune(),
  tuneVersion: TUNE_VERSION,
  look: 2,
};

// what "Reset" leaves alone: only the movement and look sliders go back
const KEEP_ON_RESET = ["enabled", "idleMinutes", "rotate", "random", "animal", "lang", "clock24", "greeting", "name"];

let settings = structuredClone(DEFAULTS);

function loadSettings() {
  let saved = null;
  if (HOST) {
    saved = HOST.settings;
  } else {
    try {
      saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    } catch {
      saved = null;
    }
  }
  if (saved && typeof saved === "object") {
    settings = { ...structuredClone(DEFAULTS), ...saved, tune: { ...defaultTune(), ...(saved.tune || {}) } };
    // the animals were redrawn in tune version 2, with new default directions
    if (saved.tuneVersion !== TUNE_VERSION) settings.tune = defaultTune();
    settings.tuneVersion = TUNE_VERSION;
    // finer cells arrived with look 2: older saved cell sizes move to the new default
    if (saved.look !== DEFAULTS.look) settings.cell = DEFAULTS.cell;
    settings.look = DEFAULTS.look;
  }
  if (!ANIMAL_BY_ID[settings.animal]) settings.animal = DEFAULTS.animal;
}

let saveTimer = 0;
function saveSettings(now = false) {
  if (IS_SAVER) return; // the screensaver only ever reads settings
  clearTimeout(saveTimer);
  const write = () => {
    if (HOST) {
      postToHost({ type: "save", settings });
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      /* storage is best effort */
    }
  };
  if (now) write();
  else saveTimer = setTimeout(write, 200);
}

/* =========================================================================
   Text (English and French)
   ========================================================================= */

// what a click does in the settings window
const HINTS = {
  butterflies: "Click to grow a flower for the butterflies",
  koi: "Click the water to feed the koi",
  jellyfish: "Click to send a ring of light through the water",
  dragonflies: "Click to leave a dewdrop for the dragonflies",
  frogs: "Click to toss a fly to the frogs",
  cranes: "Click to make the cranes fly in a V",
  dragons: "Click a tree to start a forest fire",
  bats: "Click to lower a lantern for the bats",
  shoal: "Click the water to drop a fishing hook",
  manta: "Click to open a swirl of glowing plankton",
  axolotl: "Click to drop a moss ball for the axolotls",
  hummingbird: "Click to bring down a flower for the hummingbirds",
  squid: "Click to startle the squid and the giant eye",
  whale: "Click to make the whales sing",
  phoenix: "Click to send a bird of fire to the phoenix",
  seahorse: "Click to grow a coral for the seahorses",
  fireflies: "Click to make the fireflies flash together",
  turtle: "Click to blow a bubble for the turtles",
};

const STRINGS = {
  en: {
    animals: Object.fromEntries(ANIMALS.map((a) => [a.id, { label: a.label, hint: HINTS[a.id] }])),
    greeting(h, name) {
      if (h < 5 || h >= 22) return name ? `Still up, ${name}?` : "Still up?";
      const part = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
      return name ? `${part}, ${name}` : part;
    },
    settings: "Settings",
    animal: "Animal",
    reset: "Reset",
    close: "Close settings",
    sec_saver: "Screensaver",
    enabled: "Enabled",
    idleMinutes: "Start after",
    rotate: "Change animal every",
    random: "Random animal",
    preview: "Preview",
    sec_clock: "Clock",
    lang: "Language",
    lang_auto: "Auto",
    clock24: "24-hour clock",
    greeting_on: "Greeting",
    name: "Your name",
    namePlaceholder: "Shown in the greeting",
    sec_movement: "Movement",
    density: "Density",
    speed: "Speed",
    direction: "Direction",
    spread: "Spread",
    sway: "Sway",
    sec_look: "Look",
    size: "Size",
    depth: "Depth",
    cell: "Cell size",
    trails: "ASCII trails",
    scenery: "Scenery",
    daylight: "Colours follow the time of day",
    never: "Never",
    minutes: (v) => `${v} min`,
    noteNever: "GNOME never turns the screen off, so the animals stay until you come back.",
    noteOk: (m) => `GNOME turns the screen off after ${m} min idle. You can change that in Settings › Power.`,
    noteTooLate: (m) =>
      `GNOME turns the screen off after ${m} min idle, before the screensaver gets to start. Pick a shorter delay here, or a longer one in Settings › Power.`,
  },
  fr: {
    animals: {
      butterflies: { label: "Papillon", hint: "Cliquez pour faire pousser une fleur aux papillons" },
      koi: { label: "Koï", hint: "Cliquez sur l'eau pour nourrir les koïs" },
      jellyfish: { label: "Méduse", hint: "Cliquez pour envoyer un anneau de lumière dans l'eau" },
      dragonflies: { label: "Libellule", hint: "Cliquez pour poser une goutte de rosée pour les libellules" },
      frogs: { label: "Grenouille", hint: "Cliquez pour lancer une mouche aux grenouilles" },
      cranes: { label: "Grue", hint: "Cliquez pour faire voler les grues en V" },
      dragons: { label: "Dragon", hint: "Cliquez sur un arbre pour déclencher un incendie" },
      bats: { label: "Chauve-souris", hint: "Cliquez pour descendre une lanterne aux chauves-souris" },
      shoal: { label: "Poisson", hint: "Cliquez sur l'eau pour lancer un hameçon" },
      manta: { label: "Raie manta", hint: "Cliquez pour ouvrir un tourbillon de plancton lumineux" },
      axolotl: { label: "Axolotl", hint: "Cliquez pour lancer une boule de mousse aux axolotls" },
      hummingbird: { label: "Colibri", hint: "Cliquez pour faire descendre une fleur aux colibris" },
      squid: { label: "Calamar géant", hint: "Cliquez pour effrayer le calamar et l'œil géant" },
      whale: { label: "Baleine", hint: "Cliquez pour faire chanter les baleines" },
      phoenix: { label: "Phénix", hint: "Cliquez pour envoyer un oiseau de feu au phénix" },
      seahorse: { label: "Hippocampe", hint: "Cliquez pour faire pousser un corail aux hippocampes" },
      fireflies: { label: "Luciole", hint: "Cliquez pour faire briller les lucioles ensemble" },
      turtle: { label: "Tortue de mer", hint: "Cliquez pour souffler une bulle aux tortues" },
    },
    greeting(h, name) {
      const n = name ? `, ${name}` : "";
      if (h < 5 || h >= 22) return `Encore debout${n} ?`;
      return (h < 18 ? "Bonjour" : "Bonsoir") + n;
    },
    settings: "Réglages",
    animal: "Animal",
    reset: "Réinitialiser",
    close: "Fermer les réglages",
    sec_saver: "Écran de veille",
    enabled: "Activé",
    idleMinutes: "Démarrer après",
    rotate: "Changer d'animal toutes les",
    random: "Animal au hasard",
    preview: "Aperçu",
    sec_clock: "Horloge",
    lang: "Langue",
    lang_auto: "Auto",
    clock24: "Format 24 heures",
    greeting_on: "Message d'accueil",
    name: "Votre prénom",
    namePlaceholder: "Affiché dans le message d'accueil",
    sec_movement: "Mouvement",
    density: "Densité",
    speed: "Vitesse",
    direction: "Direction",
    spread: "Dispersion",
    sway: "Ondulation",
    sec_look: "Apparence",
    size: "Taille",
    depth: "Profondeur",
    cell: "Taille des cellules",
    trails: "Traînées ASCII",
    scenery: "Décors",
    daylight: "Couleurs selon l'heure",
    never: "Jamais",
    minutes: (v) => `${v} min`,
    noteNever: "GNOME n'éteint jamais l'écran : les animaux restent jusqu'à votre retour.",
    noteOk: (m) => `GNOME éteint l'écran après ${m} min d'inactivité. Modifiable dans Paramètres › Énergie.`,
    noteTooLate: (m) =>
      `GNOME éteint l'écran après ${m} min d'inactivité, avant que l'écran de veille ait pu démarrer. Choisissez un délai plus court ici, ou plus long dans Paramètres › Énergie.`,
  },
};

function lang() {
  if (settings.lang === "fr" || settings.lang === "en") return settings.lang;
  return (navigator.language || "en").toLowerCase().startsWith("fr") ? "fr" : "en";
}

const t = (key) => STRINGS[lang()][key] ?? STRINGS.en[key];

// undefined = the system locale
const locale = () => (settings.lang === "fr" ? "fr-FR" : settings.lang === "en" ? "en-US" : undefined);

const world = document.getElementById("world");
const bokehCanvas = document.getElementById("bokeh");
const ctx = world.getContext("2d", { alpha: false });
const bctx = bokehCanvas.getContext("2d");

const BG = [0, 0, 0]; // pure black: OLED screens switch those pixels off
const BG_PACKED = (255 << 24) | (BG[2] << 16) | (BG[1] << 8) | BG[0];
const BG_CSS = `rgb(${BG.join(",")})`;
const GRID_LINE = "rgba(0, 0, 0, 0.62)";
const UNIT = 9; // CSS pixels per design unit: sizes are designed on a 9px grid, however fine the cells are

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const R = {
  dpr: 1,
  W: 0,
  H: 0,
  cell: 9,
  u: 1, // cells per design unit
  px: 9, // pixels per design unit
  gp: 9, // pitch of the character grid, in pixels
  gcols: 0,
  grows: 0,
  gmap: null, // which character cells are taken in this frame
  gstamp: 0,
  glow: document.createElement("canvas"),
  glowCtx: null,
  cols: 0,
  rows: 0,
  line: 1,
  lo: document.createElement("canvas"),
  loCtx: null,
  img: null,
  buf: null,
  blo: document.createElement("canvas"),
  bloCtx: null,
  klo: document.createElement("canvas"), // background (far, blurred) animals
  kloCtx: null,
  kimg: null,
  kbuf: null,
  kblur: document.createElement("canvas"),
  kblurCtx: null,
  bimg: null,
  bbuf: null,
  overlay: document.createElement("canvas"),
  occ: null,
  tLife: null,
  tChar: null,
  tCol: null,
  font: "",
};
R.loCtx = R.lo.getContext("2d");
R.bloCtx = R.blo.getContext("2d");
R.kloCtx = R.klo.getContext("2d");
R.kblurCtx = R.kblur.getContext("2d");
R.glowCtx = R.glow.getContext("2d");

function resize() {
  R.dpr = window.devicePixelRatio || 1;
  R.W = Math.round(window.innerWidth * R.dpr);
  R.H = Math.round(window.innerHeight * R.dpr);
  R.cell = Math.max(3, Math.round(settings.cell * R.dpr));
  R.px = UNIT * R.dpr;
  R.u = R.px / R.cell;
  // characters keep a readable size: they sit on their own, coarser grid
  R.gp = Math.max(R.cell, Math.round(UNIT * R.dpr));
  R.gcols = Math.ceil(R.W / R.gp) + 1;
  R.grows = Math.ceil(R.H / R.gp) + 1;
  R.gmap = new Uint32Array(R.gcols * R.grows);
  R.gstamp = 0;
  R.line = Math.max(1, Math.round(R.dpr));
  R.cols = Math.ceil(R.W / R.cell) + 1;
  R.rows = Math.ceil(R.H / R.cell) + 1;

  for (const c of [world, bokehCanvas]) {
    c.width = R.W;
    c.height = R.H;
  }

  R.lo.width = R.blo.width = R.klo.width = R.kblur.width = R.cols;
  R.lo.height = R.blo.height = R.klo.height = R.kblur.height = R.rows;
  R.glow.width = Math.ceil(R.cols / 3);
  R.glow.height = Math.ceil(R.rows / 3);
  R.kimg = R.kloCtx.createImageData(R.cols, R.rows);
  R.kbuf = new Uint32Array(R.kimg.data.buffer);
  R.img = R.loCtx.createImageData(R.cols, R.rows);
  R.buf = new Uint32Array(R.img.data.buffer);
  R.bimg = R.bloCtx.createImageData(R.cols, R.rows);
  R.bbuf = new Uint32Array(R.bimg.data.buffer);

  const n = R.cols * R.rows;
  R.occ = new Int16Array(n);
  R.tLife = new Float32Array(n);
  R.tChar = new Uint8Array(n);
  R.tCol = new Uint8Array(n * 3);

  R.font = `600 ${Math.round(R.gp * 1.06)}px "Geist Mono", ui-monospace, monospace`;
  drawOverlay();
}

function drawOverlay() {
  const o = R.overlay;
  o.width = R.W;
  o.height = R.H;
  const g = o.getContext("2d");
  g.clearRect(0, 0, R.W, R.H);
  g.fillStyle = GRID_LINE;
  for (let i = 0; i <= R.cols; i++) g.fillRect(i * R.cell, 0, R.line, R.H);
  for (let j = 0; j <= R.rows; j++) g.fillRect(0, j * R.cell, R.W, R.line);
  const rg = g.createRadialGradient(R.W / 2, R.H * 0.45, Math.min(R.W, R.H) * 0.2, R.W / 2, R.H * 0.5, Math.hypot(R.W, R.H) * 0.62);
  rg.addColorStop(0, "rgba(0,0,0,0)");
  rg.addColorStop(1, "rgba(0,0,0,0.3)");
  g.fillStyle = rg;
  g.fillRect(0, 0, R.W, R.H);
}

/* ---------- entities ---------- */

let entities = [];
let bokehs = [];
let seedCounter = 1;
let simTime = 0;
let current = DEFAULTS.animal; // the animal shown in this tab (can differ from the saved pick in random mode)
const pointer = { x: -1e9, y: -1e9, active: false };
const foods = []; // koi pellets: { x, y, vx, vy, age, life, tint }
const ripples = []; // tap feedback: { x, y, age, dur, maxR, chars, color }

function scaleFor(e) {
  const far = 1 - settings.depth * 0.62;
  const depth = far + (1.12 - far) * e.z;
  return R.u * settings.size * (e.A.scale || 1) * depth * (e.bokeh ? (e.back ? 0.62 : 1.7) : 1);
}

// the kind that is least present on screen, so that they are never all the same
function dealVariant(A) {
  const n = A.variants.map(() => Math.random() * 0.9);
  for (const o of entities) if (o.A === A && !o.leaving) n[A.variants.indexOf(o.pal)]++;
  return A.variants[n.indexOf(Math.min(...n))];
}

function makeEntity(A, opts = {}) {
  const tune = settings.tune[A.id];
  const dirRad = ((tune.direction - 90) * Math.PI) / 180;
  const e = {
    A,
    x: opts.x ?? rand(0, R.W),
    y: opts.y ?? rand(0, R.H),
    z: opts.z ?? (A.zRange ? rand(A.zRange[0], A.zRange[1]) : Math.pow(Math.random(), 0.85)),
    seed: (seedCounter++ * 2654435761) >>> 16,
    pal: dealVariant(A),
    phase: rand(0, TAU),
    rateMul: rand(0.85, 1.15),
    speedMul: rand(0.75, 1.25),
    baseOff: rand(-1, 1),
    heading: 0,
    target: 0,
    retargetAt: 0,
    fade: opts.fade ?? 0,
    leaving: false,
    bokeh: !!opts.bokeh,
    back: !!opts.back,
    speedMod: 1,
    phaseMod: 1,
    lastTrail: -1,
    trailFlip: 0,
    scared: 0,
    scareX: 0,
    scareY: 0,
  };
  e.heading = e.target = dirRad + (A.mode === "flow" ? e.baseOff * Math.PI * tune.spread * 0.35 : rand(-1, 1) * Math.PI * tune.spread);
  e.face = Math.cos(e.heading) >= 0 ? 1 : -1;
  if (A.setup) A.setup(e);
  return e;
}

function desiredCount(A) {
  const area = (window.innerWidth * window.innerHeight) / (1440 * 900);
  if (A.empty) return 0;
  return Math.max(1, Math.round(A.count * settings.density * clamp(area, 0.35, 2.2)));
}

function syncPopulation(initial = false) {
  const A = ANIMAL_BY_ID[current];
  if (!scenes.some((s) => !s.leaving && s.id === current)) addScene(current, initial ? 1 : 0);
  const live = entities.filter((e) => !e.leaving && e.A === A);
  const want = desiredCount(A);
  if (live.length < want) {
    for (let i = live.length; i < want; i++) entities.push(makeEntity(A, { fade: initial ? 1 : 0 }));
  } else if (live.length > want) {
    live.slice(want).forEach((e) => (e.leaving = true));
  }
  const bWant = settings.bokeh && !reducedMotion.matches && !A.noBokeh ? 2 : 0;
  bokehs = bokehs.filter((b) => b.A === A || b.fade > 0);
  bokehs.forEach((b) => {
    if (b.A !== A) b.leaving = true;
  });
  const liveB = bokehs.filter((b) => !b.leaving);
  for (let i = liveB.length; i < bWant; i++) bokehs.push(makeEntity(A, { bokeh: true, back: !!A.backBokeh, z: A.backBokeh ? 0.2 : 1, fade: initial ? 1 : 0 }));
  liveB.slice(bWant).forEach((b) => (b.leaving = true));
}

function showAnimal(id) {
  if (!ANIMAL_BY_ID[id] || id === current) return false;
  current = id;
  entities.forEach((e) => (e.leaving = true));
  bokehs.forEach((b) => (b.leaving = true));
  scenes.forEach((s) => (s.leaving = true));
  foods.length = 0;
  for (const A of ANIMALS) if (A.reset) A.reset();
  sparks.length = 0;
  hearts.length = 0;
  syncPopulation();
  showHint();
  return true;
}

/* ---------- sprite frame ----------
   Most animals are seen from above and simply turn to face where they go.
   Side-view animals (A.side) keep their feet down: they mirror to face left
   or right, with a quick squash while they turn round, and tilt a little
   up or down. Upright animals (A.upright) never turn at all. */

const STEER = { dx: 0, dy: 0, boost: 1, turn: 1, crowd: 1 };
const HELD = 2; // returned by A.steer when the animal positioned itself

function updateFace(e, dt) {
  const c = Math.cos(e.heading);
  const want = c > 0.12 ? 1 : c < -0.12 ? -1 : Math.sign(e.face) || 1;
  e.face += clamp(want - e.face, -dt * 3.2, dt * 3.2);
}

function spriteAngle(e) {
  if (e.ang !== undefined) return e.ang; // set by an interaction (a hooked fish...)
  const A = e.A;
  if (A.upright) return -Math.PI / 2 + (e.tilt || 0);
  if (A.side) {
    const dir = e.face >= 0 ? 0 : Math.PI;
    return clamp(angleDiff(e.heading, dir), -0.7, 0.7) * (A.tilt ?? 0.45);
  }
  return e.heading + (A.facing || 0);
}

// horizontal squash of side-view sprites: 1 facing right, -1 facing left
function faceOf(e) {
  if (!e.A.side || e.ang !== undefined) return 1;
  const f = e.face;
  return ((f) < 0 ? -(f) : (f) + 0) < 0.16 ? (f < 0 ? -0.16 : 0.16) : f;
}

// sprite units (u forward, v lateral) to screen pixels
function spritePoint(e, u, v, outPt = {}) {
  const k = scaleFor(e) * R.cell;
  const a = spriteAngle(e);
  const c = Math.cos(a);
  const s = Math.sin(a);
  const ur = u * faceOf(e) * k;
  const vr = v * k;
  outPt.x = e.x + ur * c - vr * s;
  outPt.y = e.y + ur * s + vr * c;
  return outPt;
}

/* ---------- a bird's wing, shared by the cranes and the phoenix ----------
   An arm from the shoulder to the wrist carries rounded secondaries; the
   primaries fan out from the wrist like fingers. `a` is the distance from the
   bird's axis, already unfolded by the wingbeat.
   Answers in FEATHER: kind 1 secondaries / 2 primaries, p 0..1 from the front
   edge (or the wrist) to the tip, edge 0..1 across one feather. */
const FEATHER = { kind: 0, p: 0, edge: 0, i: 0 };

function featherWing(u, a, G) {
  FEATHER.kind = 0;
  if (a < G.sa) return 0;
  const du = u - G.wu;
  const da = a - G.wa;
  const r2 = du * du + da * da;
  if (r2 < (G.L0 + 0.5) * (G.L0 + 0.5)) {
    const r = Math.sqrt(r2);
    const ang = Math.atan2(-du, da);
    const q = ((ang - G.t0) / (G.t1 - G.t0)) * (G.n - 1);
    if (q > -1 && q < G.n) {
      const i = clamp(Math.round(q), 0, G.n - 1);
      const f = i / (G.n - 1);
      const c = ang - lerp(G.t0, G.t1, f);
      const L = lerp(G.L0, G.L1, f * f);
      const x = r * Math.cos(c);
      if (x < L) {
        const y = r * Math.sin(c);
        const h = x / L;
        const w = G.w * Math.min(1, 0.45 + h * 1.1) * (h > 0.72 ? Math.sqrt(Math.max(0, 1 - sq((h - 0.72) / 0.28))) : 1);
        const ay = y < 0 ? -y : y;
        if (ay < w) {
          FEATHER.kind = 2;
          FEATHER.p = Math.max(0, h);
          FEATHER.edge = (y / w + 1) / 2;
          FEATHER.i = i;
          return 2;
        }
      }
    }
  }
  if (a < G.wa + 0.9) {
    const s = clamp((a - G.sa) / (G.wa - G.sa), 0, 1);
    const lead = lerp(G.su, G.wu + 0.7, s * s * (3 - 2 * s)) + G.bow * Math.sin(Math.PI * s);
    if (u < lead) {
      const q = a / G.sw;
      const fr = q - Math.floor(q);
      const trail = G.tu + G.ts * s + G.sc * sq(2 * fr - 1);
      if (u > trail) {
        FEATHER.kind = 1;
        FEATHER.p = (lead - u) / (lead - trail);
        FEATHER.edge = fr;
        FEATHER.i = Math.floor(q);
        return 1;
      }
    }
  }
  return 0;
}

/* ---------- effects drawn by an animal's interaction ----------
   `front` effects cover the animals, the others sit underneath them. */

function fxCell(i, j, c, a, front = false) {
  if (i < 0 || j < 0 || i >= R.cols || j >= R.rows || a <= 0.01) return;
  const idx = j * R.cols + i;
  const p = R.buf[idx] || BG_PACKED;
  a = Math.min(1, a);
  const r = clamp(lerp(p & 255, c[0] * light.r, a), 0, 255) | 0;
  const g = clamp(lerp((p >>> 8) & 255, c[1] * light.g, a), 0, 255) | 0;
  const b = clamp(lerp((p >>> 16) & 255, c[2] * light.b, a), 0, 255) | 0;
  R.buf[idx] = (255 << 24) | (b << 16) | (g << 8) | r;
  if (front && a > 0.5) R.occ[idx] = 32000;
}

// one design unit square, at (i, j) design units
function fxPaint(i, j, c, a, front = false) {
  if (a <= 0.01) return;
  const i0 = Math.round(Math.floor(i) * R.u);
  const i1 = Math.max(i0 + 1, Math.round((Math.floor(i) + 1) * R.u));
  const j0 = Math.round(Math.floor(j) * R.u);
  const j1 = Math.max(j0 + 1, Math.round((Math.floor(j) + 1) * R.u));
  for (let y = j0; y < j1; y++) for (let x = i0; x < i1; x++) fxCell(x, y, c, a, front);
}

// a small picture drawn cell by cell around pixel (x, y). `sample(u, v)` gets
// design units (v down) and answers like an animal's sampler does.
function fxSprite(x, y, rad, sample, a = 1, front = true, size = 1) {
  if (a <= 0.01) return;
  const k = size * R.u;
  const cx = x / R.cell;
  const cy = y / R.cell;
  const r = rad * k;
  const i0 = Math.max(0, Math.floor(cx - r));
  const i1 = Math.min(R.cols - 1, Math.ceil(cx + r));
  const j0 = Math.max(0, Math.floor(cy - r));
  const j1 = Math.min(R.rows - 1, Math.ceil(cy + r));
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      if (!sample((i + 0.5 - cx) / k, (j + 0.5 - cy) / k)) continue;
      FX_C[0] = out.r;
      FX_C[1] = out.g;
      FX_C[2] = out.b;
      if (out.ch) {
        const ch = out.ch.length > 1 ? out.ch[(hash2(i, j, (simTime * 5) | 0) * out.ch.length) | 0] : out.ch;
        glyphCell(i, j, ch, FX_C, out.a * a, front);
      } else fxCell(i, j, FX_C, out.a * a, front);
    }
  }
}
const FX_C = [0, 0, 0];

// a rounded stroke between two pixels, tapering from r0 to r1 design units
function fxSeg(x0, y0, x1, y1, r0, c, a, front = true, r1 = r0) {
  const u = R.cell;
  const ax = x0 / u;
  const ay = y0 / u;
  const dx = x1 / u - ax;
  const dy = y1 / u - ay;
  const L = dx * dx + dy * dy || 1;
  const w0 = Math.max(0.5, r0 * R.u);
  const w1 = Math.max(0.5, r1 * R.u);
  const m = Math.max(w0, w1);
  for (let j = Math.floor(Math.min(ay, ay + dy) - m); j <= Math.max(ay, ay + dy) + m; j++) {
    for (let i = Math.floor(Math.min(ax, ax + dx) - m); i <= Math.max(ax, ax + dx) + m; i++) {
      const px = i + 0.5 - ax;
      const py = j + 0.5 - ay;
      const t = clamp((px * dx + py * dy) / L, 0, 1);
      if (sq(px - dx * t) + sq(py - dy * t) <= sq(lerp(w0, w1, t))) fxCell(i, j, c, a, front);
    }
  }
}

// a soft ring of light, `th` design units thick
function fxRing(x, y, rPx, th, c, a, front = false) {
  if (a <= 0.012) return;
  const cx = x / R.cell;
  const cy = y / R.cell;
  const r = rPx / R.cell;
  const w = th * R.u;
  const o = r + w;
  const j1 = Math.min(R.rows - 1, Math.ceil(cy + o));
  for (let j = Math.max(0, Math.floor(cy - o)); j <= j1; j++) {
    const dy = j + 0.5 - cy;
    const ho = Math.sqrt(Math.max(0, o * o - dy * dy));
    const inner = r - w;
    const hi = inner > 0 && Math.abs(dy) < inner ? Math.sqrt(inner * inner - dy * dy) : 0;
    for (let s = 0; s < 2; s++) {
      const a0 = s ? cx + hi : cx - ho;
      const a1 = s ? cx + ho : cx - hi;
      for (let i = Math.max(0, Math.floor(a0)); i <= Math.min(R.cols - 1, a1); i++) {
        const d = Math.abs(hypot2(i + 0.5 - cx, dy) - r) / w;
        if (d < 1) fxCell(i, j, c, a * (1 - d) * (1 - d), front);
      }
    }
  }
}

// a round glow, brightest in the middle
function fxGlow(x, y, rad, c, a, front = false) {
  if (a <= 0.012) return;
  const cx = x / R.cell;
  const cy = y / R.cell;
  const r = rad * R.u;
  for (let j = Math.max(0, Math.floor(cy - r)); j <= Math.min(R.rows - 1, cy + r); j++) {
    for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(R.cols - 1, cx + r); i++) {
      const d = 1 - (sq(i + 0.5 - cx) + sq(j + 0.5 - cy)) / (r * r);
      if (d > 0) fxCell(i, j, c, a * d * d * d, front);
    }
  }
}

// a character at (i, j) cells
function glyphCell(i, j, ch, c, a, front = true) {
  if (i < 0 || j < 0 || i >= R.cols || j >= R.rows || a <= 0.012) return;
  GLYPH_SCRATCH[0] = c[0] * light.r;
  GLYPH_SCRATCH[1] = c[1] * light.g;
  GLYPH_SCRATCH[2] = c[2] * light.b;
  GLYPH_SCRATCH[3] = Math.min(1, a);
  pushGlyphScratch(i, j, front ? 32001 : -1, ch);
}

// "!" and "?" above somebody's head
function fxMark(x, y, kind, c, a = 1) {
  const s = settings.size;
  if (kind === "!") {
    fxSeg(x, y - 3.4 * R.px * s, x, y - 1.1 * R.px * s, 0.62 * s, c, a, true, 0.4 * s);
    fxSeg(x, y + 0.35 * R.px * s, x, y + 0.35 * R.px * s, 0.52 * s, c, a);
  } else {
    fxSprite(x, y - 1.6 * R.px * s, 3, (u, v) => (Math.abs(hypot2(u, v + 0.6) - 1.15) < 0.4 && !(u < 0 && v > -0.6) ? hit(c) : Math.abs(u) < 0.4 && v > 0.4 && v < 1.3 ? hit(c) : ell(u, v, 0, 2.1, 0.45, 0.45) < 1 ? hit(c) : false), a, true, s);
  }
}

function fxInk(i, j, ch, c, a, front = true) {
  glyphCell(Math.floor(i * R.u), Math.floor(j * R.u), ch, c, a, front);
}

// small drifting particles (pollen, bubbles, embers, sparkles...)
const sparks = []; // { x, y, vx, vy, age, life, ch, c, a, front, wob, grav }

function spark(x, y, o = {}) {
  sparks.push({ x, y, vx: o.vx ?? 0, vy: o.vy ?? 0, age: 0, life: o.life ?? 1.5, ch: o.ch ?? "·", c: o.c ?? WHITE, a: o.a ?? 0.8, front: o.front ?? true, wob: o.wob ?? 0, grav: o.grav ?? 0, drag: o.drag ?? 0.6, ph: rand(0, TAU) });
  if (sparks.length > 260) sparks.shift();
}

function stepSparks(dt) {
  for (let q = sparks.length - 1; q >= 0; q--) {
    const p = sparks[q];
    p.age += dt;
    if (p.age > p.life) {
      sparks.splice(q, 1);
      continue;
    }
    const drag = Math.pow(p.drag, dt);
    p.vx *= drag;
    p.vy = p.vy * drag + p.grav * dt;
    p.x += (p.vx + Math.sin(p.age * 3 + p.ph) * p.wob) * dt;
    p.y += p.vy * dt;
  }
}

function drawSparks() {
  for (const p of sparks) {
    const k = p.age / p.life;
    const a = p.a * Math.min(1, p.age * 6) * (1 - k * k);
    const ch = typeof p.ch === "string" && p.ch.length > 1 ? p.ch[Math.min(p.ch.length - 1, (k * p.ch.length) | 0)] : p.ch;
    glyphCell(Math.floor(p.x / R.cell), Math.floor(p.y / R.cell), ch, p.c, a, p.front);
  }
}

// a little pixel heart that floats up and fades
const hearts = []; // { x, y, age, life, c }

function heartPop(x, y, c = [255, 140, 176]) {
  hearts.push({ x, y, age: 0, life: 1.8, c, hi: mix(c, WHITE, 0.6) });
  if (hearts.length > 12) hearts.shift();
}

function drawHearts(dt) {
  for (let q = hearts.length - 1; q >= 0; q--) {
    const h = hearts[q];
    h.age += dt;
    if (h.age > h.life) {
      hearts.splice(q, 1);
      continue;
    }
    const p = h.age / h.life;
    // pops up with a little bounce, drifts upward, fades at the end
    const pop = p < 0.15 ? 0.6 + 0.4 * Math.sin((p / 0.15) * Math.PI * 0.5) : 1;
    const a = Math.min(1, (1 - p) * 2.5) * pop;
    fxSprite(
      h.x + Math.sin(h.age * 3) * 0.5 * R.px,
      h.y - h.age * 3.2 * R.px,
      3.4,
      (u, v) => {
        const x = Math.abs(u) / 2.5;
        const y = -v / 2.5;
        // the classic heart curve
        const d = x * x + sq(y - 0.75 * Math.sqrt(x));
        if (d > 0.82) return false;
        if (ell(u, v, -1.15, -1.0, 0.55, 0.5) < 1) return hit(WHITE);
        return hitMix(h.hi, h.c, clamp(0.5 + v * 0.35, 0, 1));
      },
      a,
      true,
      pop * settings.size,
    );
  }
}

// the live, settled animals of the current kind
function liveAnimals() {
  const A = ANIMAL_BY_ID[current];
  return entities.filter((e) => e.A === A && !e.leaving && !e.bokeh && e.fade > 0.6);
}

function nearestAnimal(x, y, filter) {
  let best = null;
  let bd = Infinity;
  for (const e of liveAnimals()) {
    if (filter && !filter(e)) continue;
    const d = hypot2(e.x - x, e.y - y);
    if (d < bd) {
      bd = d;
      best = e;
    }
  }
  return best;
}

/* ---------- taps: feeding and startling ---------- */

function tapReach() {
  return settings.reach * R.dpr;
}

function addRipple(x, y, opts = {}) {
  ripples.push({ x, y, age: 0, dur: opts.dur ?? 0.9, maxR: opts.maxR ?? 6, chars: opts.chars ?? "·", color: opts.color ?? [200, 210, 230] });
  if (ripples.length > 24) ripples.shift();
}

function tap(x, y) {
  const A = ANIMAL_BY_ID[current];
  const pale = mix(A.swatch, WHITE, 0.55);
  hideHint();

  // most animals have an interaction of their own
  if (A.onTap) {
    A.onTap(x, y, simTime);
    return;
  }

  if (A.feeds) {
    const n = 6 + ((Math.random() * 4) | 0);
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU);
      const r = Math.sqrt(Math.random()) * 2.6 * R.px;
      const s = rand(0.3, 1.2) * R.px;
      foods.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, vx: Math.cos(a) * s, vy: Math.sin(a) * s, age: 0, life: rand(14, 18), tint: rand(0.85, 1.12) });
    }
    while (foods.length > 80) foods.shift();
    addRipple(x, y, { dur: 1.3, maxR: 7, chars: "~", color: [150, 185, 220] });
    return;
  }

  const reach = tapReach();
  for (const e of entities) {
    if (e.leaving) continue;
    const dx = e.x - x;
    const dy = e.y - y;
    const d = hypot2(dx, dy) || 1;
    const lim = reach + A.radius * scaleFor(e) * R.cell;
    if (d > lim) continue;
    const s = 0.45 + 0.55 * (1 - d / lim);
    e.scared = Math.max(e.scared, s);
    e.scareX = dx / d;
    e.scareY = dy / d;
    if (A.onScare) A.onScare(e);
  }
  addRipple(x, y, { dur: 0.75, maxR: Math.max(4, (reach / R.cell) * 0.45), chars: A.rippleChars || "·", color: pale });
}

/* ---------- simulation ---------- */

const stepAll = [];

function step(dt) {
  const motion = reducedMotion.matches ? 0.3 : 1;
  const sp = settings.speed * motion;
  simTime += dt * motion;
  const t = simTime;
  const all = stepAll;
  all.length = 0;
  for (let i = 0; i < entities.length; i++) all.push(entities[i]);
  for (let i = 0; i < bokehs.length; i++) all.push(bokehs[i]);
  const reachPx = tapReach();
  for (let i = 0; i < all.length; i++) {
    const e = all[i];
    e._k = scaleFor(e);
  }

  // pellets drift apart a little, then sit and slowly dissolve
  for (let i = 0; i < foods.length; i++) {
    const f = foods[i];
    f.age += dt;
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    f.vx *= Math.pow(0.12, dt);
    f.vy *= Math.pow(0.12, dt);
  }
  for (let i = foods.length - 1; i >= 0; i--) if (foods[i].age > foods[i].life || foods[i].eaten) foods.splice(i, 1);

  for (let i = 0; i < ripples.length; i++) ripples[i].age += dt;
  while (ripples.length && ripples[0].age > ripples[0].dur) ripples.shift();

  const cur = ANIMAL_BY_ID[current];
  if (cur.tick) cur.tick(t, dt * motion);
  stepSparks(dt * motion);

  for (let ei = 0; ei < all.length; ei++) {
    const e = all[ei];
    const A = e.A;
    const tune = settings.tune[A.id];
    const dirRad = ((tune.direction - 90) * Math.PI) / 180;

    e.fade = e.leaving ? Math.max(0, e.fade - dt / 0.6) : Math.min(1, e.fade + dt / 0.9);
    if (e.scared > 0) e.scared = Math.max(0, e.scared - dt / 1.4);
    const scare = e.scared * settings.scare;

    e.speedMod = 1;
    e.phaseMod = 1;
    A.prep(e, settings.sway, t);
    if (scare > 0) {
      e.speedMod = Math.max(e.speedMod, 0.9);
      e.phaseMod = Math.max(e.phaseMod, 1) * (1 + scare * 1.6);
    }
    e.phase += dt * A.phaseRate * e.rateMul * e.phaseMod * (0.55 + 0.45 * sp);

    // where does it want to go?
    if (A.mode === "flow") {
      e.target = dirRad + e.baseOff * Math.PI * tune.spread * 0.35 + (A.wobble ? A.wobble(e, t) * (0.4 + settings.sway * 1.2) : 0);
    } else if (A.mode === "school") {
      // the whole school drifts toward a slowly wandering shared heading
      const sc = e.school || 0;
      e.target = dirRad + Math.PI * tune.spread * (Math.sin(t * 0.11 + sc * 2.1) + 0.5 * Math.sin(t * 0.27 + sc * 5.3));
    } else if (t >= e.retargetAt) {
      e.target = dirRad + rand(-1, 1) * Math.PI * tune.spread;
      e.retargetAt = t + rand(A.retarget[0], A.retarget[1]);
    }

    let dx = Math.cos(e.target);
    let dy = Math.sin(e.target);
    const k = e._k;
    const reach = A.radius * k * R.cell;
    let boost = 1;
    let turnMul = 1;
    let crowd = 1.6;

    // an interaction in progress can take over where the animal goes
    if (A.steer && !e.bokeh && !e.leaving) {
      STEER.dx = dx;
      STEER.dy = dy;
      STEER.boost = 1;
      STEER.turn = 1;
      STEER.crowd = crowd;
      const how = A.steer(e, t, dt * motion);
      if (how === HELD) {
        // the animal moves itself (perched, hovering, tongue out...)
        if (A.side) updateFace(e, dt);
        continue;
      }
      if (how) {
        dx = STEER.dx;
        dy = STEER.dy;
        boost = STEER.boost;
        turnMul = STEER.turn;
        crowd = STEER.crowd;
      }
    }

    // koi: find the nearest pellet in range and go for it
    if (A.feeds && foods.length && !e.bokeh && !e.leaving) {
      const hx = e.x + Math.cos(e.heading) * 6.5 * k * R.cell;
      const hy = e.y + Math.sin(e.heading) * 6.5 * k * R.cell;
      // close koi rush in; koi further out notice more slowly and drift over
      const sense = reachPx * 2.6;
      let best = null;
      let bestD = sense;
      for (let fi = 0; fi < foods.length; fi++) {
        const f = foods[fi];
        if (f.eaten) continue;
        const d = hypot2(f.x - hx, f.y - hy);
        if (d < bestD) {
          bestD = d;
          best = f;
        }
      }
      if (best) {
        const close = clamp(1 - bestD / reachPx, 0, 1);
        const far = bestD > reachPx;
        const fx = (best.x - hx) / (bestD || 1);
        const fy = (best.y - hy) / (bestD || 1);
        const pull = far ? 2.2 : 3 + 5 * close;
        dx += fx * pull;
        dy += fy * pull;
        boost = far ? 2.2 : 2.4 + 1.4 * close;
        turnMul = far ? 2 : 2.4 + 2.6 * close;
        crowd = far ? 0.8 : 0.35;
        if (bestD < 3.5 * k * R.cell) boost *= 0.45;
        if (bestD < (1.3 * k + 0.8) * R.cell && best.age > 0.4 && t >= (e.nextBite || 0)) {
          best.eaten = true;
          e.ateAt = t;
          e.nextBite = t + rand(0.6, 1.1);
          addRipple(best.x, best.y, { dur: 0.7, maxR: 2.5, chars: "°", color: [170, 200, 230] });
          e.retargetAt = t + rand(0.4, 1.4);
        }
      }
    }

    // schooling: swim the way the neighbours swim, and stay close to them
    if (A.mode === "school" && !e.bokeh) {
      const lim = 22 * k * R.cell;
      const near = 6.5 * k * R.cell; // personal space: room to see each fish
      let ax = 0;
      let ay = 0;
      let cx = 0;
      let cy = 0;
      let px = 0;
      let py = 0;
      let n = 0;
      const wary = 26 * k * R.cell; // schools keep well clear of each other
      let fx = 0;
      let fy = 0;
      for (let oi = 0; oi < entities.length; oi++) {
        const o = entities[oi];
        if (o === e || o.leaving || o.A !== A || o.bokeh) continue;
        const ox = o.x - e.x;
        const oy = o.y - e.y;
        const d2 = ox * ox + oy * oy;
        if (o.school !== e.school) {
          if (d2 < wary * wary) {
            const d = Math.sqrt(d2) || 1;
            const push = (wary - d) / wary;
            fx -= (ox / d) * push;
            fy -= (oy / d) * push;
          }
          continue;
        }
        if (d2 > lim * lim) continue;
        ax += Math.cos(o.heading);
        ay += Math.sin(o.heading);
        cx += ox;
        cy += oy;
        n++;
        if (d2 < near * near) {
          const d = Math.sqrt(d2) || 1;
          const push = (near - d) / near;
          px -= (ox / d) * push;
          py -= (oy / d) * push;
        }
      }
      if (n) {
        dx = dx * 0.7 + (ax / n) * 1.5 + (cx / n / lim) * 0.8 + px * 1.6;
        dy = dy * 0.7 + (ay / n) * 1.5 + (cy / n / lim) * 0.8 + py * 1.6;
      }
      // fleeing another school wins over everything else
      if (fx || fy) {
        dx += fx * 6;
        dy += fy * 6;
        boost = Math.max(boost, 1 + Math.min(0.8, hypot2(fx, fy)));
      }
    }

    if (!e.bokeh) {
      for (let oi = 0; oi < entities.length; oi++) {
        const o = entities[oi];
        if (o === e || o.leaving || ((o.z - e.z) < 0 ? -(o.z - e.z) : (o.z - e.z) + 0) > 0.35) continue;
        const ox = e.x - o.x;
        const oy = e.y - o.y;
        const lim = (reach + o.A.radius * o._k * R.cell) * 0.75;
        const d2 = ox * ox + oy * oy;
        if (d2 > 0 && d2 < lim * lim) {
          const d = Math.sqrt(d2);
          const w = (1 - d / lim) * crowd;
          dx += (ox / d) * w;
          dy += (oy / d) * w;
        }
      }
    }

    if (scare > 0 && !e.bokeh) {
      dx += e.scareX * 7 * scare;
      dy += e.scareY * 7 * scare;
      boost *= 1 + 2.2 * scare;
      turnMul *= 1 + 4 * scare;
    }

    if (A.hoverShy && pointer.active && !e.bokeh) {
      const px = e.x - pointer.x;
      const py = e.y - pointer.y;
      const d = hypot2(px, py);
      const lim = reach + 70 * R.dpr;
      if (d > 0 && d < lim) {
        const w = (1 - d / lim) * 2.5;
        dx += (px / d) * w;
        dy += (py / d) * w;
        boost *= 1 + (1 - d / lim) * 0.9;
        turnMul *= 1.8;
      }
    }

    // side-view animals mostly swim and fly level, rarely straight up or down
    if (A.side) dy *= 0.45;
    const desired = Math.atan2(dy, dx);
    const turn = A.turn * turnMul * dt;
    e.heading += clamp(angleDiff(desired, e.heading), -turn, turn);
    if (A.side) updateFace(e, dt);

    const parallax = e.bokeh ? 0.55 : 0.55 + 0.45 * e.z;
    const v = A.speed * e.speedMul * e.speedMod * sp * parallax * boost * R.cell * k * 0.6;
    e.x += Math.cos(e.heading) * v * dt;
    e.y += Math.sin(e.heading) * v * dt;

    // wrap around, re-entering at a fresh spot along the far edge, just out of sight
    const m = (A.extent || A.radius) * k * R.cell + 2 * R.cell;
    // (a school wraps straight across, so it keeps its formation)
    const keep = A.mode === "school";
    if (e.x < -m) {
      e.x = R.W + m;
      if (!keep) e.y = rand(0, R.H);
    } else if (e.x > R.W + m) {
      e.x = -m;
      if (!keep) e.y = rand(0, R.H);
    }
    if (e.y < -m) {
      e.y = R.H + m;
      if (!keep) e.x = rand(0, R.W);
    } else if (e.y > R.H + m) {
      e.y = -m;
      if (!keep) e.x = rand(0, R.W);
    }
  }

  keepOneInView(dt);

  for (let i = 0; i < scenes.length; i++) {
    const s = scenes[i];
    const on = !s.leaving && settings.scenery;
    s.fade = on ? Math.min(1, s.fade + dt / 1.2) : Math.max(0, s.fade - dt / 0.6);
  }
  for (let i = scenes.length - 1; i >= 0; i--) if (scenes[i].leaving && scenes[i].fade <= 0) scenes.splice(i, 1);
  for (let i = entities.length - 1; i >= 0; i--) if (entities[i].leaving && entities[i].fade <= 0) entities.splice(i, 1);
  for (let i = bokehs.length - 1; i >= 0; i--) if (bokehs[i].leaving && bokehs[i].fade <= 0) bokehs.splice(i, 1);
}

// With only a few big animals, they can all drift off screen together. When
// that happens, bring one back in right away, from just beyond the edge it is
// flying away from, so it glides straight in.
function keepOneInView(dt) {
  const A = ANIMAL_BY_ID[current];
  if (!A.keepInView) return;
  // the ones gliding along the top or bottom edge are eased back into the picture
  for (const e of entities) {
    if (e.leaving || e.A !== A) continue;
    const y = clamp(e.y, R.H * 0.14, R.H * 0.86);
    if (y !== e.y && e.x > 0 && e.x < R.W) e.y += (y - e.y) * Math.min(1, dt * 0.35);
  }
  let best = null;
  for (let i = 0; i < entities.length; i++) {
    const e = entities[i];
    if (e.leaving || e.A !== A) continue;
    const ext = (A.extent || A.radius) * 0.63 * scaleFor(e) * R.cell;
    if (e.x > -ext && e.x < R.W + ext && e.y > -ext && e.y < R.H + ext) return;
    best = best || e;
  }
  if (!best) return;
  // right on the threshold used above, so it counts as in view from now on
  const ext = (A.extent || A.radius) * 0.62 * scaleFor(best) * R.cell;
  // enter through the edge it is flying most squarely toward
  const c = Math.cos(best.heading);
  const sn = Math.sin(best.heading);
  if (((c) < 0 ? -(c) : (c) + 0) >= ((sn) < 0 ? -(sn) : (sn) + 0)) {
    best.x = c > 0 ? -ext : R.W + ext;
    best.y = rand(R.H * 0.15, R.H * 0.85);
  } else {
    best.x = rand(R.W * 0.15, R.W * 0.85);
    best.y = sn > 0 ? -ext : R.H + ext;
  }
}

/* ---------- drawing ---------- */

// Flat typed store for pending glyphs: [i, j, order, r, g, b, a] in `nums`
// plus the character in `chars`. Typed storage avoids boxing every colour
// channel and keeps the frame free of garbage.
function makeFlatStore(initial) {
  return { n: 0, cap: initial, nums: new Float64Array(initial * 7), chars: new Array(initial) };
}

function growFlatStore(store) {
  const cap = store.cap * 2;
  const nums = new Float64Array(cap * 7);
  nums.set(store.nums);
  store.nums = nums;
  store.chars.length = cap;
  store.cap = cap;
}

const glyphStore = makeFlatStore(1024);

// scratch doubles: [0]=u, [1]=v, [2]=bright for the cell loop; [3..6] glyph rgba
const SCRATCH_F = new Float64Array(4);
const GLYPH_SCRATCH = new Float64Array(4);

function pushGlyphScratch(i, j, order, ch) {
  if (glyphStore.n >= glyphStore.cap) growFlatStore(glyphStore);
  const k = glyphStore.n++;
  const o = k * 7;
  const n = glyphStore.nums;
  const g = GLYPH_SCRATCH;
  n[o] = i;
  n[o + 1] = j;
  n[o + 2] = order;
  n[o + 3] = g[0];
  n[o + 4] = g[1];
  n[o + 5] = g[2];
  n[o + 6] = g[3];
  glyphStore.chars[k] = ch;
}

function rasterize(e, order, buf, transparentBg) {
  const A = e.A;
  const k = scaleFor(e);
  const cx = e.x / R.cell;
  const cy = e.y / R.cell;
  const rad = A.radius * k;
  const i0 = Math.max(0, Math.floor(cx - rad));
  const i1 = Math.min(R.cols - 1, Math.ceil(cx + rad));
  const j0 = Math.max(0, Math.floor(cy - rad));
  const j1 = Math.min(R.rows - 1, Math.ceil(cy + rad));
  if (i0 > i1 || j0 > j1) return;

  // samplers use this to keep thin parts (necks, legs) at least about one cell wide
  e.thin = 0.55 / k;
  const ang = spriteAngle(e);
  const cs = Math.cos(ang) / k;
  const sn = Math.sin(ang) / k;
  const f = faceOf(e);
  const lr = (A.extent || A.radius) * k;
  SCRATCH_F[2] = brightOf(e);
  const sF = SCRATCH_F;

  for (let j = j0; j <= j1; j++) {
    const dy = j + 0.5 - cy;
    sF[3] = 1 - (0.22 * dy) / lr;
    for (let i = i0; i <= i1; i++) {
      const dx = i + 0.5 - cx;
      sF[0] = (dx * cs + dy * sn) / f;
      sF[1] = -dx * sn + dy * cs;
      if (A.sample(e)) putCell(e, i, j, order, buf, transparentBg);
    }
  }
}

function brightOf(e) {
  return e.bokeh ? (e.back ? 0.62 : 1) : lerp(0.52, 1, e.z);
}

// writes the sample in `out` into cell (i, j)
function putCell(e, i, j, order, buf, transparentBg) {
  const bright = SCRATCH_F[2];
  const fade = e.fade;
  const a = out.a * fade;
  if (a <= 0.01) return;
  const lr = light.r;
  const lg = light.g;
  const lb = light.b;

  // while fading in or out, the cells that have not settled flicker as characters
  if (fade < 1 && !e.bokeh && hash2(i, j, e.seed ^ 0x5bd1) > fade) {
    const stick = (simTime * 14) | 0;
    if (transparentBg || hash2(i, j, e.seed + stick * 7) > 0.7) return;
    const ga = Math.min(1, out.a * fade * 2.5) * (0.45 + 0.55 * bright);
    GLYPH_SCRATCH[0] = out.r * bright * lr;
    GLYPH_SCRATCH[1] = out.g * bright * lg;
    GLYPH_SCRATCH[2] = out.b * bright * lb;
    GLYPH_SCRATCH[3] = ga;
    pushGlyphScratch(i, j, order, SCRAMBLE[(hash2(i, j, e.seed + stick) * SCRAMBLE.length) | 0]);
    return;
  }

  if (out.ch) {
    if (transparentBg) return;
    const set = out.ch;
    const ch = set.length > 1 ? set[(hash2(i, j, e.seed + ((simTime * 5) | 0)) * set.length) | 0] : set;
    GLYPH_SCRATCH[0] = out.r * bright * lr;
    GLYPH_SCRATCH[1] = out.g * bright * lg;
    GLYPH_SCRATCH[2] = out.b * bright * lb;
    GLYPH_SCRATCH[3] = a * (0.45 + 0.55 * bright);
    pushGlyphScratch(i, j, order, ch);
    return;
  }

  // a whisper of texture, and soft light from above
  const jit = (0.94 + 0.12 * hash2(i, j, e.seed)) * SCRATCH_F[3];
  let r = out.r * jit * lr;
  let g = out.g * jit * lg;
  let b = out.b * jit * lb;
  if (out.shine && hash2(i, j, e.seed ^ 77) < out.shine * 0.05) {
    r = lerp(r, 245, 0.65);
    g = lerp(g, 248, 0.65);
    b = lerp(b, 255, 0.65);
  }

  const idx = j * R.cols + i;
  if (transparentBg) {
    const al = clamp(a * 255, 0, 255) | 0;
    buf[idx] = (al << 24) | (clamp(b * bright, 0, 255) << 16) | (clamp(g * bright, 0, 255) << 8) | clamp(r * bright, 0, 255);
    return;
  }

  const p = buf[idx] || BG_PACKED;
  const t = a * bright;
  r = clamp(lerp(p & 255, r, t), 0, 255) | 0;
  g = clamp(lerp((p >>> 8) & 255, g, t), 0, 255) | 0;
  b = clamp(lerp((p >>> 16) & 255, b, t), 0, 255) | 0;
  buf[idx] = (255 << 24) | (b << 16) | (g << 8) | r;
  if (a > 0.5) R.occ[idx] = order;
}

const TRAIL_PT = { x: 0, y: 0 };

function emitTrails(e, dt) {
  if (!settings.trails || e.bokeh || e.fade < 0.5 || e.A.noTrail) return;
  const A = e.A;
  const tr = A.trail;
  e.trailFlip = (e.trailFlip + 1) % tr.at.length;
  const [tu, tv] = tr.at[e.trailFlip];
  const pt = spritePoint(e, tu, tv, TRAIL_PT);
  const i = Math.floor(pt.x / R.cell);
  const j = Math.floor(pt.y / R.cell);
  if (i < 0 || j < 0 || i >= R.cols || j >= R.rows) return;
  const idx = j * R.cols + i;
  if (idx === e.lastTrail) return;
  e.lastTrail = idx;
  if (Math.random() > 0.75) return;
  const bright = lerp(0.35, 0.9, e.z);
  R.tLife[idx] = bright;
  R.tChar[idx] = (Math.random() * tr.chars.length) | 0;
  R.tCol[idx * 3] = tr.color[0];
  R.tCol[idx * 3 + 1] = tr.color[1];
  R.tCol[idx * 3 + 2] = tr.color[2];
}

// Canvas colours are built from integer channels and cached; alpha goes through
// globalAlpha so the common path allocates no strings. alpha3 mirrors
// Number(x.toFixed(3)) exactly, falling back to toFixed only on rounding boundaries.
const rgbCache = new Map();
function rgbCss(r, g, b) {
  const key = (r << 16) | (g << 8) | b;
  let s = rgbCache.get(key);
  if (s === undefined) {
    if (rgbCache.size >= 16384) rgbCache.clear();
    s = `rgb(${r},${g},${b})`;
    rgbCache.set(key, s);
  }
  return s;
}
const ALPHA_IO = new Float64Array(2);
function alpha3s() {
  let x = ALPHA_IO[0];
  x = x < 0 ? 0 : x > 1 ? 1 : x;
  const y = x * 1000;
  ALPHA_IO[1] = Math.abs(y - Math.floor(y) - 0.5) < 1e-7 ? Number(x.toFixed(3)) : Math.round(y) / 1000;
}

let trailChars = ".";
const sortedEntities = [];

// claim the character cell under pixel (px, py); false if it is already taken
const GCELL = { x: 0, y: 0 };
function claimGlyph(px, py) {
  const gi = (px / R.gp) | 0;
  const gj = (py / R.gp) | 0;
  if (gi < 0 || gj < 0 || gi >= R.gcols || gj >= R.grows) return false;
  const idx = gj * R.gcols + gi;
  if (R.gmap[idx] === R.gstamp) return false;
  R.gmap[idx] = R.gstamp;
  GCELL.x = (gi + 0.5) * R.gp;
  GCELL.y = (gj + 0.5) * R.gp;
  return true;
}

// light spilling from the brightest cells into the black around them
function drawGlow() {
  const g = R.glowCtx;
  const w = R.glow.width;
  const h = R.glow.height;
  g.globalCompositeOperation = "source-over";
  g.clearRect(0, 0, w, h);
  g.filter = "blur(2.2px)";
  g.imageSmoothingEnabled = true;
  g.drawImage(R.lo, 0, 0, w, h);
  g.filter = "none";
  ctx.imageSmoothingEnabled = true;
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = 0.34;
  ctx.drawImage(R.glow, 0, 0, w * 3 * R.cell, h * 3 * R.cell);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}

function render(dt) {
  const buf = R.buf;
  buf.fill(0); // transparent: the blurred far layer shows through empty cells
  R.occ.fill(-1);
  glyphStore.n = 0;
  sceneInkStore.n = 0;
  const sdt = dt * (reducedMotion.matches ? 0.3 : 1);
  drawScenes(false, sdt);
  const cur = ANIMAL_BY_ID[current];
  if (cur.under) cur.under(simTime, sdt);

  sortedEntities.length = 0;
  for (let i = 0; i < entities.length; i++) sortedEntities.push(entities[i]);
  for (let i = 1; i < sortedEntities.length; i++) {
    const e = sortedEntities[i];
    let j = i - 1;
    while (j >= 0 && sortedEntities[j].z > e.z) {
      sortedEntities[j + 1] = sortedEntities[j];
      j--;
    }
    sortedEntities[j + 1] = e;
  }
  for (let n = 0; n < sortedEntities.length; n++) {
    rasterize(sortedEntities[n], n, buf, false);
    emitTrails(sortedEntities[n], dt);
  }
  drawFood();
  if (cur.over) cur.over(simTime, sdt);
  drawHearts(sdt);
  drawSparks();
  drawScenes(true, sdt);

  R.loCtx.putImageData(R.img, 0, 0);
  ctx.fillStyle = BG_CSS;
  ctx.fillRect(0, 0, R.W, R.H);
  drawFarLayer();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(R.lo, 0, 0, R.cols * R.cell, R.rows * R.cell);
  ctx.drawImage(R.overlay, 0, 0);
  drawGlow();

  ctx.font = R.font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const half = R.cell / 2 + R.line / 2;
  drawSceneInk(half);

  // trails fade out underneath the animals
  const A = ANIMAL_BY_ID[current];
  trailChars = A.trail.chars;
  R.gstamp++;
  const life = R.tLife;
  const decay = dt / A.trail.life;
  const occ = R.occ;
  for (let idx = 0; idx < life.length; idx++) {
    const l = life[idx];
    if (l <= 0) continue;
    const nl = l - decay;
    life[idx] = nl;
    if (nl <= 0.02 || occ[idx] >= 0) continue;
    const i = idx % R.cols;
    const j = (idx / R.cols) | 0;
    if (!claimGlyph((i + 0.5) * R.cell, (j + 0.5) * R.cell)) continue;
    const tc = idx * 3;
    ALPHA_IO[0] = nl * 0.55;
    alpha3s();
    ctx.globalAlpha = ALPHA_IO[1];
    ctx.fillStyle = rgbCss(R.tCol[tc] | 0, R.tCol[tc + 1] | 0, R.tCol[tc + 2] | 0);
    ctx.fillText(trailChars[R.tChar[idx] % trailChars.length], GCELL.x, GCELL.y);
  }
  ctx.globalAlpha = 1;

  const gNums = glyphStore.nums;
  const gChars = glyphStore.chars;
  const gN = glyphStore.n;
  R.gstamp++;
  // front to back: the nearest character wins its cell
  for (let g = gN - 1; g >= 0; g--) {
    const o = g * 7;
    const i = gNums[o];
    const j = gNums[o + 1];
    const order = gNums[o + 2];
    if (occ[j * R.cols + i] > order) continue;
    if (!claimGlyph((i + 0.5) * R.cell, (j + 0.5) * R.cell)) continue;
    ALPHA_IO[0] = gNums[o + 6];
    alpha3s();
    ctx.globalAlpha = ALPHA_IO[1];
    ctx.fillStyle = rgbCss(clamp(gNums[o + 3] | 0, 0, 255), clamp(gNums[o + 4] | 0, 0, 255), clamp(gNums[o + 5] | 0, 0, 255));
    ctx.fillText(gChars[g], GCELL.x, GCELL.y);
  }
  ctx.globalAlpha = 1;

  drawRipples(half);

  // out-of-focus foreground animals
  bctx.clearRect(0, 0, R.W, R.H);
  if (bokehs.length) {
    R.bbuf.fill(0);
    for (let i = 0; i < bokehs.length; i++) if (!bokehs[i].back) rasterize(bokehs[i], 0, R.bbuf, true);
    R.bloCtx.putImageData(R.bimg, 0, 0);
    bctx.imageSmoothingEnabled = false;
    bctx.drawImage(R.blo, 0, 0, R.cols * R.cell, R.rows * R.cell);
  }
}

// far animals: drawn small and dim at cell resolution, blurred there (cheap),
// then smoothed further by the upscale, behind everything else
function drawFarLayer() {
  let any = false;
  for (let i = 0; i < bokehs.length; i++) {
    const b = bokehs[i];
    if (!b.back) continue;
    if (!any) R.kbuf.fill(0);
    any = true;
    rasterize(b, 0, R.kbuf, true);
  }
  if (!any) return;
  R.kloCtx.putImageData(R.kimg, 0, 0);
  const g = R.kblurCtx;
  g.clearRect(0, 0, R.cols, R.rows);
  g.filter = "blur(1.3px)";
  g.drawImage(R.klo, 0, 0);
  g.filter = "none";
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(R.kblur, 0, 0, R.cols * R.cell, R.rows * R.cell);
}

// pellets float on the surface, so they sit above the koi
const FOOD = [226, 140, 66];
const FOOD_HI = [255, 214, 150];
function drawFood() {
  for (let fi = 0; fi < foods.length; fi++) {
    const f = foods[fi];
    const i = Math.floor(f.x / R.cell);
    const j = Math.floor(f.y / R.cell);
    if (i < 0 || j < 0 || i >= R.cols || j >= R.rows) continue;
    const pop = clamp(f.age / 0.18, 0, 1);
    const a = pop * clamp((f.life - f.age) / 2.5, 0, 1);
    if (a <= 0.02) continue;
    // a warm crumb in a tiny halo, rocking on the water
    fxGlow(f.x, f.y, 1.9, FOOD, a * 0.35);
    fxSeg(f.x, f.y, f.x, f.y, 0.62, FOOD, a);
    fxCell(i, j, FOOD_HI, a, true);
  }
}

function drawRipples(half) {
  for (let ri = 0; ri < ripples.length; ri++) {
    const rp = ripples[ri];
    const p = clamp(rp.age / rp.dur, 0, 1);
    const radius = 0.6 + rp.maxR * (1 - Math.pow(1 - p, 2.2));
    const alpha = Math.pow(1 - p, 1.3) * 0.8;
    if (alpha <= 0.02) continue;
    const n = Math.max(8, Math.ceil(TAU * radius * 1.15));
    R.gstamp++;
    ALPHA_IO[0] = alpha;
    alpha3s();
    ctx.globalAlpha = ALPHA_IO[1];
    ctx.fillStyle = rgbCss(rp.color[0] | 0, rp.color[1] | 0, rp.color[2] | 0);
    for (let q = 0; q < n; q++) {
      const a = (q / n) * TAU;
      if (!claimGlyph(rp.x + Math.cos(a) * radius * R.gp, rp.y + Math.sin(a) * radius * R.gp)) continue;
      ctx.fillText(rp.chars[q % rp.chars.length], GCELL.x, GCELL.y);
    }
  }
  ctx.globalAlpha = 1;
}

/* =========================================================================
   Light: animals and scenery take on the colour of the hour.
   Only the things drawn change colour: the background always stays black.
   ========================================================================= */

const NIGHT_TINT = [0.92, 0.95, 1.06];
const LIGHT_KEYS = [
  // [hour, colour multipliers, how much it is night]
  [0, NIGHT_TINT, 1],
  [4.5, NIGHT_TINT, 1],
  [6.5, [1.08, 0.9, 0.92], 0.3],
  [8.5, [1, 1, 1], 0],
  [16.5, [1, 1, 1], 0],
  [18.5, [1.1, 0.9, 0.76], 0.25],
  [20.5, [0.88, 0.86, 1.02], 0.75],
  [22, NIGHT_TINT, 1],
  [24, NIGHT_TINT, 1],
];
const light = { r: 1, g: 1, b: 1, night: 0 };
let hourOverride = null; // set from the console (e.g. 21.5) to preview another time of day

function updateLight(now = new Date()) {
  if (!settings.daylight) {
    light.r = light.g = light.b = 1;
    light.night = 0;
    return;
  }
  const h = hourOverride ?? now.getHours() + now.getMinutes() / 60;
  let k = 1;
  while (k < LIGHT_KEYS.length - 1 && LIGHT_KEYS[k][0] <= h) k++;
  const [h0, c0, n0] = LIGHT_KEYS[k - 1];
  const [h1, c1, n1] = LIGHT_KEYS[k];
  const x = clamp((h - h0) / (h1 - h0 || 1), 0, 1);
  const s = x * x * (3 - 2 * x);
  light.r = lerp(c0[0], c1[0], s);
  light.g = lerp(c0[1], c1[1], s);
  light.b = lerp(c0[2], c1[2], s);
  light.night = lerp(n0, n1, s);
}

/* =========================================================================
   Scenery: a quiet, sparse setting behind (and sometimes over) each animal.
   Kept dim and mostly empty so the black background stays dominant.
   ========================================================================= */

// cells that have not settled yet during a cross-fade flicker through these
const SCRAMBLE = "#%&*+=:-.";

let scenes = []; // { S, id, st, fade, leaving, seed }
const SC = { fade: 1, seed: 0, top: false, tick: 0 };
const sceneInkStore = makeFlatStore(2048); // [i, j, r, g, b, a, top] + chars

function addScene(id, fade = 0) {
  const S = SCENES[id];
  if (!S) return;
  scenes.push({ S, id, st: null, fade, leaving: false, seed: (seedCounter++ * 2654435761) >>> 16 });
}

function unsettled(i, j) {
  return SC.fade < 1 && hash2(i, j, SC.seed) > SC.fade;
}

// a character in the scenery
function ink(i, j, ch, c, a) {
  i = Math.floor(i);
  j = Math.floor(j);
  if (i < 0 || j < 0 || i >= R.cols || j >= R.rows) return;
  a *= Math.min(1, SC.fade * 1.6);
  if (a <= 0.012) return;
  if (unsettled(i, j)) ch = SCRAMBLE[(hash2(i, j, SC.seed + SC.tick) * SCRAMBLE.length) | 0];
  if (sceneInkStore.n >= sceneInkStore.cap) growFlatStore(sceneInkStore);
  const q = sceneInkStore.n++;
  const o = q * 7;
  const n = sceneInkStore.nums;
  n[o] = i;
  n[o + 1] = j;
  n[o + 2] = c[0] * light.r;
  n[o + 3] = c[1] * light.g;
  n[o + 4] = c[2] * light.b;
  n[o + 5] = a;
  n[o + 6] = SC.top ? 1 : 0;
  sceneInkStore.chars[q] = ch;
}

// a filled cell in the scenery
function paint(i, j, c, a) {
  i = Math.floor(i);
  j = Math.floor(j);
  if (i < 0 || j < 0 || i >= R.cols || j >= R.rows) return;
  if (unsettled(i, j)) return ink(i, j, "#", c, a);
  a *= SC.fade;
  if (a <= 0.01) return;
  const idx = j * R.cols + i;
  const p = R.buf[idx] || BG_PACKED;
  const r = clamp(lerp(p & 255, c[0] * light.r, a), 0, 255) | 0;
  const g = clamp(lerp((p >>> 8) & 255, c[1] * light.g, a), 0, 255) | 0;
  const b = clamp(lerp((p >>> 16) & 255, c[2] * light.b, a), 0, 255) | 0;
  R.buf[idx] = (255 << 24) | (b << 16) | (g << 8) | r;
  if (SC.top && a > 0.5) R.occ[idx] = 32000; // hides trails and glyphs underneath
}

/* ---------- drawing kit ----------
   Everything that never moves is painted once into a backdrop (`bake`) and then
   just copied every frame, so it can be as rich as we like; only what sways,
   twinkles or drifts is drawn live. All shapes go through PEN, which is either
   `lay` (into the backdrop) or `paint` (live). Positions are in cells and sizes
   get multiplied by R.u, so the scenery keeps its size when the cells change. */
let PEN = paint;
let LAYER = null; // premultiplied r, g, b of the backdrop being painted
let LW = 0;
let LH = 0;

function lay(i, j, c, a) {
  i = Math.floor(i);
  j = Math.floor(j);
  if (i < 0 || j < 0 || i >= LW || j >= LH || a <= 0) return;
  if (a > 1) a = 1;
  if (MASK !== null && a > 0.5) MASK[j * LW + i] = SOLID;
  const o = (j * LW + i) * 3;
  LAYER[o] += (c[0] - LAYER[o]) * a;
  LAYER[o + 1] += (c[1] - LAYER[o + 1]) * a;
  LAYER[o + 2] += (c[2] - LAYER[o + 2]) * a;
}

// light: adds up instead of covering
function lum(i, j, c, a) {
  if (LAYER === null) return paint(i, j, c, a);
  i = Math.floor(i);
  j = Math.floor(j);
  if (i < 0 || j < 0 || i >= LW || j >= LH || a <= 0) return;
  const o = (j * LW + i) * 3;
  LAYER[o] += c[0] * a;
  LAYER[o + 1] += c[1] * a;
  LAYER[o + 2] += c[2] * a;
}

function bake(st, draw) {
  LW = st.cols;
  LH = st.rows;
  LAYER = st.base = new Float32Array(LW * LH * 3);
  PEN = lay;
  try {
    draw(LW, LH, R.u);
  } finally {
    PEN = paint;
    LAYER = null;
  }
  st.px = new Uint32Array(LW * LH);
  st.lit = -1;
}

function drawBase(st) {
  const px = st.px;
  if (!px) return;
  const key = light.r * 1e6 + light.g * 1e3 + light.b;
  if (st.lit !== key) {
    st.lit = key;
    const b = st.base;
    for (let k = 0, o = 0; k < px.length; k++, o += 3) {
      // a little dither keeps the dark gradients smooth
      const d = hash2(k, 7, 3);
      const r = Math.min(255, b[o] * light.r + d) | 0;
      const g = Math.min(255, b[o + 1] * light.g + d) | 0;
      const l = Math.min(255, b[o + 2] * light.b + d) | 0;
      px[k] = r + g + l < 5 ? 0 : ((255 << 24) | (l << 16) | (g << 8) | r) >>> 0;
    }
  }
  const buf = R.buf;
  const n = Math.min(px.length, buf.length);
  if (SC.fade >= 1) {
    for (let k = 0; k < n; k++) if (px[k]) buf[k] = px[k];
    return;
  }
  // dissolves in, cell by cell
  const f = SC.fade;
  for (let k = 0; k < n; k++) if (px[k] && hash2(k, SC.seed, 5) < f) buf[k] = px[k];
}

const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const SEG_C = [0, 0, 0];

// a tapering stroke
function seg(x0, y0, x1, y1, w0, w1, c0, c1, a) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const L = dx * dx + dy * dy || 1;
  const m = Math.max(w0, w1, 0.5);
  const jb = Math.max(y0, y1) + m;
  const ib = Math.max(x0, x1) + m;
  for (let j = Math.floor(Math.min(y0, y1) - m); j <= jb; j++) {
    for (let i = Math.floor(Math.min(x0, x1) - m); i <= ib; i++) {
      const px = i + 0.5 - x0;
      const py = j + 0.5 - y0;
      const t = clamp((px * dx + py * dy) / L, 0, 1);
      const w = Math.max(0.5, w0 + (w1 - w0) * t);
      if (sq(px - dx * t) + sq(py - dy * t) <= w * w) PEN(i, j, mixInto(SEG_C, c0, c1, t), a);
    }
  }
}

// a blade or stem: rises from (x, y) and leans over by `lean` at the tip
const TIP = { x: 0, y: 0 };
function blade(x, y, h, lean, w, c0, c1, a, n = 5) {
  let px = x;
  let py = y;
  for (let k = 1; k <= n; k++) {
    const p = k / n;
    const nx = x + lean * Math.pow(p, 1.8);
    const ny = y - h * p + Math.abs(lean) * 0.25 * p * p;
    seg(px, py, nx, ny, w * (1 - (k - 1) / n), w * (1 - p), mixInto(BL_A, c0, c1, (k - 1) / n), mixInto(BL_B, c0, c1, p), a);
    px = nx;
    py = ny;
  }
  TIP.x = px;
  TIP.y = py;
}
const BL_A = [0, 0, 0];
const BL_B = [0, 0, 0];

function disc(x, y, rx, ry, c, a, hi) {
  for (let j = Math.floor(y - ry); j <= y + ry; j++) {
    for (let i = Math.floor(x - rx); i <= x + rx; i++) {
      const dx = (i + 0.5 - x) / rx;
      const dy = (j + 0.5 - y) / ry;
      const d = dx * dx + dy * dy;
      if (d < 1) PEN(i, j, hi ? mixInto(SEG_C, c, hi, clamp(0.35 - (dx + dy * 1.4) * 0.5, 0, 1)) : c, a);
    }
  }
}

function halo(x, y, r, c, a, sy = 1) {
  const ry = r * sy;
  for (let j = Math.floor(y - ry); j <= y + ry; j++) {
    for (let i = Math.floor(x - r); i <= x + r; i++) {
      const d = 1 - sq((i + 0.5 - x) / r) - sq((j + 0.5 - y) / ry);
      if (d > 0) lum(i, j, c, a * d * d * d);
    }
  }
}

// a leaf with a lit edge and a midrib
function leaf(x, y, ang, len, wid, c, hi, a) {
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const m = len + 1;
  for (let j = Math.floor(y - m); j <= y + m; j++) {
    for (let i = Math.floor(x - m); i <= x + m; i++) {
      const dx = i + 0.5 - x;
      const dy = j + 0.5 - y;
      const u = (dx * ca + dy * sa) / len;
      if (u < 0 || u > 1) continue;
      const v = (-dx * sa + dy * ca) / wid;
      const w = Math.sin(Math.PI * Math.pow(u, 0.75));
      const av = v < 0 ? -v : v;
      if (av > w) continue;
      const rib = av < 0.6 / wid || Math.abs(((u * 7 - av * 1.6) % 1) - 0.5) < 0.09;
      PEN(i, j, mixInto(SEG_C, c, hi, v < 0 && av > w - 1.1 / wid ? 0.95 : rib ? 0.5 : 0.12 + 0.2 * (v < 0 ? 1 : 0)), a);
    }
  }
}

// a flower seen from above: petals around a heart
function bloom(x, y, r, n, ang, c, hi, heart, a, squash = 1) {
  for (let j = Math.floor(y - r); j <= y + r; j++) {
    for (let i = Math.floor(x - r); i <= x + r; i++) {
      const dx = i + 0.5 - x;
      const dy = (j + 0.5 - y) / squash;
      const d = hypot2(dx, dy) / r;
      if (d > 1) continue;
      if (d < 0.26) {
        PEN(i, j, heart, a);
        continue;
      }
      const p = Math.abs(Math.cos((Math.atan2(dy, dx) - ang) * n * 0.5));
      if (d < 0.5 + 0.5 * p) PEN(i, j, mixInto(SEG_C, c, hi, clamp(d * 1.2 - 0.3, 0, 1) * (0.4 + 0.6 * p)), a);
    }
  }
}

/* ---------- land ---------- */
function crest(cols, base, amp, f, seed) {
  const r = new Float32Array(cols);
  for (let i = 0; i < cols; i++) {
    const x = (i / R.u) * f;
    r[i] = base - amp * (0.62 * vnoise(x, 3, seed) + 0.26 * vnoise(x * 2.6, 5, seed + 1) + 0.12 * vnoise(x * 7, 9, seed + 2));
  }
  return r;
}

// fills down to the bottom: `top` at the edge fading into `bot`, a lit rim, some grain
function land(r, top, bot, depth, rim, rimA, grain = 0.25, seed = 1) {
  for (let i = 0; i < r.length; i++) {
    const y0 = Math.floor(r[i]);
    const slope = r[Math.min(r.length - 1, i + 2)] - r[Math.max(0, i - 2)];
    for (let j = Math.max(0, y0); j < LH; j++) {
      const p = clamp((j - y0) / depth, 0, 1);
      const n = grain ? 1 - grain + 2 * grain * vnoise((i / R.u) * 0.35, (j / R.u) * 0.5 + i * 0.05, seed) : 1;
      mixInto(SEG_C, top, bot, p);
      SEG_C[0] *= n;
      SEG_C[1] *= n;
      SEG_C[2] *= n;
      lay(i, j, SEG_C, 1);
    }
    if (rim) {
      const k = rimA * (0.6 + clamp(slope * 0.12, -0.3, 0.4));
      lay(i, y0, rim, k);
      lay(i, y0 + 1, rim, k * 0.4);
    }
  }
}

// heaped clouds: a silhouette of round puffs, lit along the top
function clouds(base, amp, top, bot, depth, rim, rimA, seed) {
  const h = new Float32Array(LW).fill(base);
  const n = Math.ceil(LW / (4 * R.u)) + 6;
  for (let q = 0; q < n; q++) {
    const x = (hash2(q, 1, seed) * 1.1 - 0.05) * LW;
    const r = (3 + 8 * hash2(q, 2, seed)) * R.u;
    const y = base - amp * vnoise((x / R.u) * 0.045, 2, seed) + r * 0.3;
    for (let i = Math.max(0, Math.floor(x - r)); i < Math.min(LW, x + r); i++) h[i] = Math.min(h[i], y - Math.sqrt(Math.max(0, r * r - sq(i + 0.5 - x))) * 0.85);
  }
  land(h, top, bot, depth, rim, rimA, 0.14, seed);
}

// a fir tree standing against the sky
function fir(x, y, h, c, rim, rimA) {
  const w = h * 0.24;
  for (let j = Math.floor(y - h); j <= y; j++) {
    const p = (j - (y - h)) / h;
    const tier = (p * 6) % 1;
    const hw = w * p * (0.55 + 0.6 * tier);
    for (let i = Math.floor(x - hw); i <= x + hw; i++) lay(i, j, i < x - hw + 1.2 ? mixInto(SEG_C, c, rim, rimA) : c, 1);
  }
}

// stones, rounded, lit from above, mossy or bare
function boulder(x, y, rx, ry, c, hi, moss, seed) {
  for (let j = Math.floor(y - ry * 1.1); j <= Math.min(LH - 1, y + ry); j++) {
    for (let i = Math.floor(x - rx * 1.1); i <= x + rx * 1.1; i++) {
      const dx = (i + 0.5 - x) / rx;
      const dy = (j + 0.5 - y) / ry;
      const e = 0.88 + 0.24 * vnoise(dx * 1.6 + 7, dy * 1.6 + 7, seed);
      const d = hypot2(dx, dy) / e;
      if (d > 1) continue;
      const lit = clamp(-dy * 0.7 - dx * 0.25 + 0.15 + 0.35 * (vnoise((i / R.u) * 0.6, (j / R.u) * 0.6, seed + 1) - 0.5), 0, 1);
      if (moss && dy < -0.12 - 0.5 * vnoise(i * 0.3, 1, seed + 3) + 0.15) lay(i, j, mixInto(SEG_C, moss[0], moss[1], lit), 1);
      else lay(i, j, mixInto(SEG_C, c, hi, lit * lit), 1);
    }
  }
}

// a moon with seas and craters
function moon(x, y, r, c, sea, haloC, haloA) {
  halo(x, y, r * 3.4, haloC, haloA * 0.5);
  halo(x, y, r * 1.8, haloC, haloA);
  for (let j = Math.floor(y - r); j <= y + r; j++) {
    for (let i = Math.floor(x - r); i <= x + r; i++) {
      const dx = (i + 0.5 - x) / r;
      const dy = (j + 0.5 - y) / r;
      const d = dx * dx + dy * dy;
      if (d > 1) continue;
      const n = 0.7 * vnoise(dx * 2.1 + 9, dy * 2.1 + 4, 61) + 0.3 * vnoise(dx * 6 + 9, dy * 6 + 4, 62);
      let k = smooth(0.48, 0.66, n) * 0.75;
      for (let q = 0; q < 7; q++) {
        const cr = hypot2(dx - MOON_PITS[q * 3], dy - MOON_PITS[q * 3 + 1]) / MOON_PITS[q * 3 + 2];
        if (cr < 1) k = cr > 0.7 ? -0.12 : Math.max(k, 0.55);
      }
      mixInto(SEG_C, c, sea, clamp(k, 0, 1));
      const l = (1 - 0.35 * d * d) * (k < 0 ? 1.1 : 1);
      SEG_C[0] *= l;
      SEG_C[1] *= l;
      SEG_C[2] *= l;
      lay(i, j, SEG_C, 1);
    }
  }
}
const MOON_PITS = [-0.35, 0.45, 0.17, 0.42, -0.3, 0.13, 0.1, 0.68, 0.1, -0.55, -0.2, 0.1, 0.55, 0.32, 0.12, -0.05, -0.62, 0.09, 0.16, 0.12, 0.07];

/* ---------- things that move ---------- */
const STAR_COLOURS = [[226, 234, 255], [180, 204, 255], [255, 226, 196], [206, 190, 255]];
function starfield(st, depth, density = 1) {
  st.stars = [];
  const n = Math.round(((st.cols * st.rows * depth) / sq(R.u) / 90) * density);
  for (let q = 0; q < n; q++) st.stars.push({ i: rand(0, st.cols) | 0, j: (Math.pow(Math.random(), 1.25) * st.rows * depth) | 0, ph: rand(0, TAU), sp: rand(0.4, 1.8), m: Math.pow(Math.random(), 3), c: pick(STAR_COLOURS) });
}
function twinkle(st, t) {
  const k = 0.55 + 0.45 * light.night;
  for (const s of st.stars) {
    const tw = 0.5 + 0.5 * Math.sin(t * s.sp + s.ph);
    const a = k * (0.14 + 0.72 * s.m) * (0.45 + 0.55 * tw);
    paint(s.i, s.j, s.c, a);
    if (s.m > 0.62 && tw > 0.4) {
      const b = a * 0.42 * tw;
      paint(s.i - 1, s.j, s.c, b);
      paint(s.i + 1, s.j, s.c, b);
      paint(s.i, s.j - 1, s.c, b);
      paint(s.i, s.j + 1, s.c, b);
    }
  }
}

// drifting specks: pollen, plankton, embers, petals of light. Speeds in units/s
function motes(st, n, o) {
  const m = { o, list: [] };
  const N = Math.round((n * st.cols * st.rows) / sq(R.u) / 16000);
  for (let q = 0; q < N; q++) m.list.push({ x: rand(0, st.cols), y: rand(o.y0 ?? 0, o.y1 ?? 1) * st.rows, z: rand(0.35, 1), ph: rand(0, TAU), c: pick(o.colours) });
  return m;
}
function drawMotes(st, m, t, dt) {
  const o = m.o;
  const y0 = (o.y0 ?? 0) * st.rows;
  const y1 = (o.y1 ?? 1) * st.rows;
  for (const p of m.list) {
    p.x += (o.vx * p.z + Math.sin(t * 0.5 + p.ph) * (o.sway ?? 0.6)) * R.u * dt;
    p.y += o.vy * p.z * R.u * dt;
    if (p.x < -1) p.x += st.cols + 2;
    else if (p.x > st.cols + 1) p.x -= st.cols + 2;
    if (p.y < y0) p.y += y1 - y0;
    else if (p.y > y1) p.y -= y1 - y0;
    const edge = Math.min(1, Math.min(p.y - y0, y1 - p.y) / (4 * R.u) + (o.hard ? 1 : 0));
    const tw = 0.5 + 0.5 * Math.sin(t * (o.blink ?? 1.1) + p.ph * 3);
    const a = o.a * p.z * edge * (0.25 + 0.75 * tw * tw);
    if (o.ch && p.z > 0.72) ink(p.x, p.y, o.ch[(p.ph * 10) % o.ch.length | 0], p.c, a);
    else paint(p.x, p.y, p.c, a);
    if (p.z > 0.86 && o.glow !== false) {
      const b = a * 0.22;
      paint(p.x - 1, p.y, p.c, b);
      paint(p.x + 1, p.y, p.c, b);
      paint(p.x, p.y - 1, p.c, b);
      paint(p.x, p.y + 1, p.c, b);
    }
  }
}

// shafts of light leaning through the water, slowly shifting
function shafts(st, t, c, slope, depth, strength, seed) {
  const H = Math.floor(st.rows * depth);
  const off = Math.ceil(H * slope);
  const n = st.cols + off + 2;
  if (!st.shaft || st.shaft.length !== n) st.shaft = new Float32Array(n);
  const tab = st.shaft;
  for (let k = 0; k < n; k++) {
    const x = k / R.u;
    tab[k] = Math.max(0, vnoise(x * 0.05 + t * 0.03, 1.5, seed) * 0.75 + vnoise(x * 0.19 - t * 0.06, 4.5, seed + 1) * 0.5 - 0.6) * strength * 2.4;
  }
  for (let j = 0; j < H; j++) {
    const fall = Math.pow(1 - j / H, 1.4);
    const o = Math.floor(off - j * slope);
    for (let i = 0; i < st.cols; i++) {
      const a = tab[i + o] * fall;
      if (a > 0.014) paint(i, j, c, a);
    }
  }
}

// the net of light that waves throw: bright threads between dark cells
function caustics(x, y, t, s) {
  const a = vnoise(x + t * 0.22, y + t * 0.1, s) - vnoise(x * 1.1 - t * 0.17, y * 1.1 + 3 - t * 0.13, s + 1);
  const k = 1 - Math.abs(a) * 5.5;
  return k > 0 ? k * k : 0;
}

// the surface seen from below, rippling along the top of the screen
function surface(st, t, c, hi, h, a) {
  const H = Math.round(h * R.u);
  for (let j = 0; j < H; j++) {
    const f = 1 - j / H;
    for (let i = 0; i < st.cols; i++) {
      const k = caustics((i / R.u) * 0.13, (j / R.u) * 0.42, t, 91);
      const v = k * f * a;
      if (v > 0.02) paint(i, j, k > 0.7 ? hi : c, v);
    }
  }
}

function bubbles(st, n) {
  const b = [];
  for (let q = 0; q < n; q++) b.push({ x: rand(0, st.cols), y: rand(0, st.rows), r: rand(0.5, 1.5), v: rand(2.5, 5), ph: rand(0, TAU) });
  return b;
}
const BUB = [150, 220, 255];
function drawBubbles(st, list, t, dt) {
  for (const b of list) {
    b.y -= b.v * R.u * dt;
    if (b.y < -3) {
      b.y = st.rows + rand(0, 20);
      b.x = rand(0, st.cols);
    }
    const x = b.x + Math.sin(t * 1.6 + b.ph) * R.u;
    const r = b.r * R.u;
    if (r < 1) paint(x, b.y, BUB, 0.5);
    else {
      const n = Math.ceil(TAU * r);
      for (let q = 0; q < n; q++) paint(x + Math.cos((q / n) * TAU) * r, b.y + Math.sin((q / n) * TAU) * r, BUB, 0.34);
      paint(x - r * 0.4, b.y - r * 0.4, WHITE, 0.75);
    }
  }
}

// rings opening on still water. rate in rings/s, size in units
function rings(st, t, dt, rate, size, c, a) {
  if (!st.rings) st.rings = [];
  if (Math.random() < dt * rate) st.rings.push({ x: rand(0, st.cols), y: rand(0, st.rows), born: t, R: rand(0.5, 1) * size * R.u });
  for (let q = st.rings.length - 1; q >= 0; q--) {
    const g = st.rings[q];
    const p = (t - g.born) / 2.8;
    if (p > 1 || p < 0) {
      st.rings.splice(q, 1);
      continue;
    }
    for (let k = 0; k < 2; k++) {
      const r = g.R * (1 - Math.pow(1 - p, 2)) * (k ? 0.55 : 1) + 0.5;
      const n = Math.ceil(TAU * r);
      for (let m = 0; m < n; m++) paint(g.x + Math.cos((m / n) * TAU) * r, g.y + Math.sin((m / n) * TAU) * r, c, a * (1 - p) * (k ? 0.5 : 1));
    }
    if (p < 0.12) paint(g.x, g.y, WHITE, 0.8);
  }
}

/* ---------- plants ---------- */
const PETAL_SETS = [
  [[255, 92, 150], [255, 190, 216], [255, 222, 110]],
  [[120, 130, 255], [206, 214, 255], [255, 236, 160]],
  [[255, 168, 66], [255, 226, 140], [150, 70, 30]],
  [[210, 110, 255], [240, 200, 255], [255, 226, 120]],
  [[240, 240, 255], [255, 255, 255], [255, 206, 70]],
  [[80, 210, 255], [200, 246, 255], [255, 244, 190]],
];


// a lotus from above: three whorls of pointed petals
function lotus(x, y, r, ang, set) {
  halo(x, y, r * 2.4, set[0], 0.24);
  for (let k = 0; k < 3; k++) {
    const rr = r * (1 - k * 0.27);
    for (let q = 0; q < 8; q++) {
      const a = ang + ((q + k * 0.5) / 8) * TAU;
      const tone = 0.45 + k * 0.27;
      const c = mix(set[0], set[1], tone);
      seg(x + Math.cos(a) * rr * 0.2, y + Math.sin(a) * rr * 0.2, x + Math.cos(a) * rr * 0.62, y + Math.sin(a) * rr * 0.62, rr * 0.12, rr * 0.21, mix(set[0], BG, 0.3 - k * 0.1), c, 1);
      seg(x + Math.cos(a) * rr * 0.62, y + Math.sin(a) * rr * 0.62, x + Math.cos(a) * rr * 0.98, y + Math.sin(a) * rr * 0.98, rr * 0.21, 0.4, c, set[1], 1);
    }
  }
  disc(x, y, r * 0.2, r * 0.2, set[2], 1, WHITE);
}


// coral, painted once
const REEF = [
  [[150, 30, 84], [255, 110, 160]],
  [[170, 70, 20], [255, 178, 84]],
  [[88, 44, 170], [190, 140, 255]],
  [[12, 110, 120], [90, 236, 214]],
  [[150, 34, 40], [255, 120, 96]],
];
function coral(x, y, h, kind, C) {
  const u = R.u;
  if (kind === 0) {
    // branching
    const grow = (px, py, a, l, w, d) => {
      const nx = px + Math.sin(a) * l;
      const ny = py - Math.cos(a) * l;
      seg(px, py, nx, ny, w, w * 0.8, mix(C[0], C[1], 1 - d / 4), mix(C[0], C[1], 1 - (d - 1) / 4), 1);
      if (d <= 1) return disc(nx, ny, w * 1.15, w * 1.15, mix(C[1], WHITE, 0.4), 1);
      grow(nx, ny, a - rand(0.25, 0.6), l * rand(0.65, 0.9), w * 0.8, d - 1);
      grow(nx, ny, a + rand(0.25, 0.6), l * rand(0.65, 0.9), w * 0.8, d - 1);
      if (Math.random() < 0.35) grow(nx, ny, a, l * 0.7, w * 0.75, d - 1);
    };
    grow(x, y, rand(-0.12, 0.12), h * 0.32, 0.75 * u, 4);
  } else if (kind === 1) {
    // a sea fan: a lacework of veins
    for (let j = Math.floor(y - h); j <= y; j++) {
      for (let i = Math.floor(x - h * 0.8); i <= x + h * 0.8; i++) {
        const dx = (i + 0.5 - x) / (h * 0.75);
        const dy = (y - j) / h;
        const d = hypot2(dx, (dy - 0.52) * 1.9);
        if (d > 0.95 + 0.1 * Math.sin(Math.atan2(dy - 0.4, dx) * 9)) {
          if (Math.abs(dx) < 0.05 && dy < 0.3) lay(i, j, C[0], 1);
          continue;
        }
        const a = Math.atan2(dx, dy + 0.12);
        const net = Math.abs(((a * 7 + 40) % 1) - 0.5) < 0.17 || Math.abs(((hypot2(dx, dy) * 8) % 1) - 0.5) < 0.12;
        if (net) lay(i, j, mixInto(SEG_C, C[0], C[1], clamp(dy * 1.2, 0, 1)), 1);
        else lay(i, j, C[0], 0.32);
      }
    }
  } else if (kind === 2) {
    // a brain coral, grooved
    const r = h * 0.62;
    for (let j = Math.floor(y - r); j <= y + 1; j++) {
      for (let i = Math.floor(x - r * 1.25); i <= x + r * 1.25; i++) {
        const dx = (i + 0.5 - x) / (r * 1.25);
        const dy = (j + 0.5 - y) / r;
        const d = dx * dx + dy * dy;
        if (d > 1) continue;
        const g = Math.sin((vnoise((i / u) * 0.35, (j / u) * 0.35, 17) * 6 + dx * 2) * 3.2);
        lay(i, j, mixInto(SEG_C, C[0], C[1], clamp(0.3 - dy * 0.5 + (g > 0 ? 0.3 : -0.25), 0, 1)), 1);
      }
    }
  } else {
    // tubes, dark at the mouth
    const n = 3 + ((Math.random() * 3) | 0);
    for (let q = 0; q < n; q++) {
      const tx = x + (q - (n - 1) / 2) * 2.1 * u;
      const th = h * rand(0.45, 0.95);
      const lx = tx + (q - (n - 1) / 2) * 0.7 * u;
      seg(tx, y, lx, y - th, 0.9 * u, 1.15 * u, C[0], C[1], 1);
      disc(lx, y - th, 1.25 * u, 0.75 * u, mix(C[1], WHITE, 0.35), 1);
      disc(lx, y - th, 0.7 * u, 0.4 * u, mix(C[0], BG, 0.6), 1);
    }
  }
}

// long ribbons of weed, swaying
function weeds(st, n, h0, h1, c0, c1, where) {
  const w = [];
  for (let q = 0; q < n; q++) {
    const x = where ? where(q / n) * st.cols : rand(0, st.cols);
    w.push({ x, h: rand(h0, h1) * R.u, ph: rand(0, TAU), w: rand(0.55, 1.05) * R.u, k: rand(0.55, 1), y: st.rows + 1 });
  }
  return { w: w.sort((a, b) => a.k - b.k), c0, c1 };
}

/* ---------- sunlight under water ----------
   One source above the surface. For every cell we keep, once, the direction it is
   seen from and how much light is left by the time it gets there; each frame only
   the thin fan of bright and dark rays is recomputed. Rocks and plants are marked
   in `mask`, so the beams pass in front of the far ones and behind the near ones.
   Animals ask `sunAt` how bright it is where they swim. */
let LIT = null; // the lit scene on screen
let MASK = null;
let SOLID = 0; // how near what is being baked stands: 0 water .. 200 right in front
const RAYS = 1024;

function sunInit(st, x, y, reach, wide, seed, full = false) {
  const W = st.cols;
  const H = st.rows;
  const n = W * H;
  st.sunA = new Uint16Array(n);
  st.sunF = new Float32Array(n);
  st.sunT = new Float32Array(RAYS);
  st.mask = new Uint8Array(n);
  st.sun = { x, y, seed, full };
  for (let j = 0, q = 0; j < H; j++) {
    for (let i = 0; i < W; i++, q++) {
      const dx = i + 0.5 - x;
      const dy = full ? j + 0.5 - y : Math.max(0.01, j + 0.5 - y);
      const a = Math.atan2(dx, dy);
      st.sunA[q] = clamp((a / (full ? TAU : Math.PI) + 0.5) * (RAYS - 1), 0, RAYS - 1);
      st.sunF[q] = Math.exp(-Math.pow(hypot2(dx, dy) / reach, 1.5)) * Math.exp(-sq(a / wide));
    }
  }
  sunTick(st, 0);
}

function sunTick(st, t) {
  LIT = st;
  const s = st.sun.seed;
  for (let q = 0; q < RAYS; q++) {
    const a = (q / RAYS - 0.5) * (st.sun.full ? TAU : Math.PI);
    st.sunT[q] = smooth(0.38, 0.76, 0.58 * vnoise(a * 8 + 40 + t * 0.045, t * 0.05, s) + 0.42 * vnoise(a * 23 + 60 - t * 0.07, t * 0.08 + 9, s + 1));
  }
}

const sunCell = (st, i, j) => {
  i |= 0;
  j |= 0;
  if (i < 0 || j < 0 || i >= st.cols || j >= st.rows) return 0;
  const q = j * st.cols + i;
  return (0.25 + 0.75 * st.sunT[st.sunA[q]]) * st.sunF[q];
};

// light on an animal at (x, y) pixels, eased so it glides in and out of the beams
function sunOn(e, t) {
  const v = LIT ? clamp(sunCell(LIT, e.x / R.cell, clamp(e.y / R.cell, 0, LIT.rows - 1)) * 1.7, 0, 1) : 0.5;
  e.sun = e.sun === undefined ? v : e.sun + (v - e.sun) * 0.08;
  e.time = t;
}

// finishes a sample: dims it in the shade, warms it in a beam, and lets the net of
// light from the waves wander over whatever faces up (`top` 0..1)
function shine(e, u, v, top) {
  const s = e.sun === undefined ? 0.5 : e.sun;
  const net = top > 0.05 ? caustics(u * 0.36 + (e.seed % 40), v * 0.36, e.time * 1.5, 23) * top : 0;
  const k = 0.66 + 0.56 * s + 0.7 * net * (0.25 + s);
  const g = 12 * net * s;
  out.r = out.r * k + g;
  out.g = out.g * k + g * 1.05;
  out.b = out.b * k + g * 0.9;
  // never burnt out: past a point the light only warms the colour
  const m = Math.max(out.r, out.g, out.b);
  if (m > 236) {
    const q = (236 + (m - 236) * 0.16) / m;
    out.r *= q;
    out.g *= q;
    out.b *= q;
  }
  return true;
}

function sunRays(st, t, c, hi, k, front) {
  const n = st.cols * st.rows;
  const W = st.cols;
  for (let q = 0; q < n; q++) {
    const f = st.sunF[q];
    if (f < 0.02) continue;
    const m = st.mask[q];
    if (front && m > 150) continue;
    const a = st.sunT[st.sunA[q]] * f * k * (front ? 1 : 1 - m / 230);
    if (a > 0.016) paint(q % W, (q / W) | 0, a > 0.42 ? hi : c, a);
  }
}

// the waves' net of light sliding over rock and sand
function netOn(st, t, c, k, y0 = 0) {
  const W = st.cols;
  const u = R.u;
  for (let q = Math.floor(y0) * W; q < st.mask.length; q++) {
    const m = st.mask[q];
    if (m < 20 || m > 150) continue;
    const l = (0.3 + 0.7 * st.sunT[st.sunA[q]]) * st.sunF[q];
    if (l < 0.05) continue;
    const a = caustics(((q % W) / u) * 0.15, (((q / W) | 0) / u) * 0.27, t, 97) * l * k;
    if (a > 0.03) paint(q % W, (q / W) | 0, c, a);
  }
}

// the sun itself, broken up by the waves
function sunDisc(st, t, r, c, hi) {
  const { x, y } = st.sun;
  halo(x, Math.max(0, y), r * 2.6, c, 0.5);
  for (let j = 0; j < Math.min(st.rows, y + r * 1.4); j++) {
    for (let i = Math.max(0, Math.floor(x - r * 3)); i < Math.min(st.cols, x + r * 3); i++) {
      const d = hypot2((i - x) / (r * 1.9), (j - Math.max(0, y)) / r);
      const n = caustics((i / R.u) * 0.16, (j / R.u) * 0.5, t * 1.6, 91);
      const a = clamp(1.25 - d + n * 0.55, 0, 1) * smooth(1.6, 0.5, d);
      if (a > 0.04) paint(i, j, a > 0.6 ? hi : c, a);
    }
  }
}

// specks that only show where a beam crosses them
function dust(st, n) {
  const l = [];
  for (let q = 0; q < Math.round((n * st.cols * st.rows) / sq(R.u) / 16000); q++) l.push({ x: rand(0, st.cols), y: rand(0, st.rows), z: rand(0.4, 1), ph: rand(0, TAU) });
  return l;
}
function drawDust(st, l, t, dt, c) {
  for (const p of l) {
    p.x += (0.5 * p.z + 0.7 * Math.sin(t * 0.3 + p.ph)) * R.u * dt;
    p.y += (0.35 * p.z + 0.4 * Math.sin(t * 0.23 + p.ph * 2)) * R.u * dt;
    if (p.x > st.cols) p.x = 0;
    if (p.x < 0) p.x = st.cols - 1;
    if (p.y > st.rows) p.y = 0;
    const a = clamp(sunCell(st, p.x, p.y) * 2, 0, 1) * p.z * (0.6 + 0.4 * Math.sin(t * 1.4 + p.ph));
    if (a > 0.05) {
      paint(p.x, p.y, c, a);
      if (p.z > 0.85 && a > 0.4) {
        paint(p.x + 1, p.y, c, a * 0.35);
        paint(p.x - 1, p.y, c, a * 0.35);
        paint(p.x, p.y + 1, c, a * 0.35);
        paint(p.x, p.y - 1, c, a * 0.35);
      }
    }
  }
}

// rock: relief from noise, brighter on the side of the sun and where its light reaches
function crust(st, i, j, C, seed, lit, gain = 1) {
  i |= 0;
  j |= 0;
  if (i < 0 || j < 0 || i >= st.cols || j >= st.rows) return;
  const x = i / R.u;
  const y = j / R.u;
  const s = i < st.sun.x ? 0.7 : -0.7;
  const a = 0.6 * vnoise(x * 0.13 + 60, y * 0.17 + 60, seed) + 0.4 * vnoise(x * 0.42 + 60, y * 0.55 + 60, seed + 1);
  const b = 0.6 * vnoise((x + s) * 0.13 + 60, (y - 1.2) * 0.17 + 60, seed) + 0.4 * vnoise((x + s) * 0.42 + 60, (y - 1.2) * 0.55 + 60, seed + 1);
  const l = clamp(lit + (a - b) * 2.1 * gain + 0.75 * st.sunF[j * st.cols + i], 0, 1);
  if (l < 0.5) mixInto(SEG_C, C[0], C[1], l * 2);
  else mixInto(SEG_C, C[1], C[2], l * 2 - 1);
  lay(i, j, SEG_C, 1);
}

// darkens or lights everything solid according to the sun
function sunGrade(st, lo, k) {
  for (let q = 0; q < st.mask.length; q++) {
    if (st.mask[q] < 20) continue;
    const f = Math.min(1.35, lo + k * st.sunF[q]);
    LAYER[q * 3] *= f;
    LAYER[q * 3 + 1] *= f;
    LAYER[q * 3 + 2] *= f;
  }
}

// ribbons of weed with the light behind them: they glow where a beam falls
const LW_A = [0, 0, 0];
function litWeeds(st, W, t, a, hi, gain = 1) {
  const side = st.sun.x;
  for (const b of W.w) {
    const n = Math.max(4, Math.round(b.h / (4 * R.u)));
    let px = b.x;
    let py = b.y;
    for (let k = 1; k <= n; k++) {
      const p = k / n;
      const nx = b.x + (Math.sin(t * 0.7 + b.ph + p * 3.1) * 2.6 * p + Math.sin(t * 0.31 + b.x * 0.02) * 3.2 * p * p) * R.u;
      const ny = b.y - b.h * p;
      const l = clamp(sunCell(st, nx, ny) * 1.9 * gain, 0, 1);
      mixInto(LW_A, W.c0, W.c1, p * b.k);
      mixInto(LW_A, LW_A, hi, l * 0.78 * (0.35 + 0.65 * p));
      const w = b.w * (p > 0.85 ? 0.5 : 1);
      seg(px, py, nx, ny, w, w, LW_A, LW_A, a);
      if (l > 0.12) {
        const o = nx < side ? w * 0.75 : -w * 0.75;
        seg(px + o, py, nx + o, ny, 0.45, 0.45, hi, hi, a * Math.min(1, l * 1.3));
      }
      px = nx;
      py = ny;
    }
  }
}

/* ---------- more scene tools ---------- */

// outline of a wing or petal around its hinge: a radius for every degree
function polar(pts) {
  const T = new Float32Array(182);
  for (let d = 0; d < 182; d++) {
    let k = 0;
    while (k < pts.length - 2 && d > pts[k + 1][0]) k++;
    const [a0, r0] = pts[k];
    const [a1, r1] = pts[k + 1];
    if (d < pts[0][0] || d > pts[pts.length - 1][0]) continue;
    const p = clamp((d - a0) / (a1 - a0 || 1), 0, 1);
    T[d] = lerp(r0, r1, p * 0.45 + (p * p * (3 - 2 * p)) * 0.55);
  }
  return T;
}
const polarAt = (T, deg) => {
  const i = deg | 0;
  return i < 0 || i > 180 ? 0 : T[i] + (T[i + 1] - T[i]) * (deg - i);
};

// cells of stones or scales: distance to the nearest centre, to the next, and whose it is
const WORLEY = { a: 0, b: 0, id: 0, x: 0, y: 0 };
function worley(x, y, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  WORLEY.a = WORLEY.b = 9;
  for (let n = -1; n < 2; n++) for (let m = -1; m < 2; m++) {
    const h = hash2(xi + m, yi + n, seed);
    const dx = xi + m + 0.15 + 0.7 * h - x;
    const dy = yi + n + 0.15 + 0.7 * hash2(xi + m, yi + n, seed + 1) - y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < WORLEY.a) {
      WORLEY.b = WORLEY.a;
      WORLEY.a = d;
      WORLEY.id = h;
      WORLEY.x = dx;
      WORLEY.y = dy;
    } else if (d < WORLEY.b) WORLEY.b = d;
  }
  return WORLEY;
}

// a second still picture that lies over the animals (leaves they pass under, a
// branch across the view); only what was drawn on it shows
function bakeTop(st, draw) {
  st.top = { cols: st.cols, rows: st.rows };
  bake(st.top, draw);
}
function drawTop(st) {
  const T = st.top;
  drawBase(T);
  if (SC.fade < 1) return;
  const px = T.px;
  const n = Math.min(px.length, R.occ.length);
  for (let k = 0; k < n; k++) if (px[k]) R.occ[k] = 32000;
}

// light falling through leaves: soft moving patches, kept on a coarse grid
const DAP = 4;
function dappleTick(st, t, size, lo, hi, seed) {
  const w = (st.dw = Math.ceil(st.cols / DAP) + 2);
  const h = Math.ceil(st.rows / DAP) + 2;
  if (!st.dap || st.dap.length !== w * h) st.dap = new Float32Array(w * h);
  const f = DAP / R.u / size;
  for (let j = 0, q = 0; j < h; j++) for (let i = 0; i < w; i++, q++) {
    const n = 0.64 * vnoise(i * f + 0.35 * Math.sin(t * 0.21) + 20, j * f + t * 0.03 + 20, seed) + 0.36 * vnoise(i * f * 2.7 + 20 + 0.3 * Math.sin(t * 0.37), j * f * 2.7 + 20 - t * 0.05, seed + 1);
    st.dap[q] = smooth(lo, hi, n);
  }
}
function dappleAt(st, i, j) {
  if (!st.dap || i < 0 || j < 0 || i >= st.cols || j >= st.rows) return 0;
  const x = i / DAP;
  const y = j / DAP;
  const a = x | 0;
  const b = y | 0;
  const fx = x - a;
  const fy = y - b;
  const q = b * st.dw + a;
  const D = st.dap;
  return (D[q] * (1 - fx) + D[q + 1] * fx) * (1 - fy) + (D[q + st.dw] * (1 - fx) + D[q + st.dw + 1] * fx) * fy;
}

// haze: the colour of a far hill, warmed by the sun and lost in the distance
const HAZE = [0, 0, 0];
function haze(st, i, j, c, sun, k, reach) {
  const d = hypot2(i - st.sun.x, (j - st.sun.y) * 1.2) / reach;
  return mixInto(HAZE, c, sun, k * Math.exp(-d * d));
}

// still water: whatever is above `hy` upside down, darker and drawn out
function mirror(hy, f, stretch, wob, r, g, b) {
  for (let j = hy; j < LH; j++) {
    const d = (j - hy) / (LH - hy);
    const sj = Math.max(0, Math.floor(hy - 1 - (j - hy) * stretch));
    const w = Math.sin(j * 0.9) * (0.3 + wob * d) * R.u;
    const k = f * (1 - 0.6 * d);
    for (let i = 0; i < LW; i++) {
      const o = (sj * LW + clamp(Math.floor(i + w), 0, LW - 1)) * 3;
      lay(i, j, [LAYER[o] * k + r, LAYER[o + 1] * k + g, LAYER[o + 2] * k + b], 1);
    }
  }
}

// light broken up on water: a road under the sun, faint lines elsewhere
function waterGlints(st, t, hy, x0, w0, w1, c, hi, dim, seed) {
  const W = st.cols;
  for (let j = hy + 1; j < st.rows; j++) {
    const d = (j - hy) / (st.rows - hy);
    const w = lerp(w0, w1, d);
    for (let i = 0; i < W; i++) {
      const x = (i - x0) / w;
      const path = Math.exp(-x * x);
      const n = vnoise((i / R.u) * (0.05 + 0.03 / (d + 0.15)) + 9, (j / R.u) * 0.8 - t * 0.45 + 40, seed);
      const a = smooth(0.72 - 0.34 * path, 0.95 - 0.2 * path, n) * (0.14 + 0.8 * path);
      if (a > 0.02) paint(i, j, path > 0.3 ? (n > 0.76 ? hi : c) : dim, a);
    }
  }
}

/* ---------- pieces used by a few scenes ---------- */
const POND_RING = [110, 180, 220];
const RAIN_RING = [130, 214, 220];
const REEF_BLUE = [40, 160, 230];
const REEF_HI = [190, 240, 255];
const OCEAN_BLUE = [36, 130, 230];
const OCEAN_HI = [160, 232, 255];
const CAVE_LIGHT = [90, 236, 206];
const ROOT_LO = [24, 70, 56];
const VINE_LO = [16, 74, 58];
const VINE_HI = [74, 184, 110];
const GORE_SKY = [186, 20, 30];
const GORE_VIOLET = [92, 34, 84];
const GORE_STAIN = [112, 6, 18];
const GORE_BOLT = [255, 150, 140];
const GORE_VEIL = [26, 4, 12];
const GORE_MIST = [120, 14, 26];
const GORE_HAZE = [96, 88, 122];
const GORE_INK = [8, 2, 6];
const GORE_FAR = [96, 24, 34];
const GORE_GLOW = [255, 26, 24];
const GORE_WIN = [255, 58, 40];
const GORE_WIN_HI = [255, 176, 120];
const GORE_STONE = [[5, 3, 6], [40, 36, 47], [98, 90, 106]];
const GORE_RIM = [206, 30, 36];

// a lancet: narrow, pointed, split by a mullion, something burning inside
function goreWindow(w, a) {
  for (let j = Math.floor(w.y - w.h); j < w.y; j++) {
    const p = (w.y - j - 0.5) / w.h;
    const hw = (w.w / 2) * (p > 0.5 ? Math.pow(Math.max(0, 1 - (p - 0.5) / 0.52), 0.6) : 1);
    for (let i = Math.round(w.x - hw); i < w.x + hw - 0.01; i++) {
      if (w.w > 3.2 && Math.abs(i + 0.5 - w.x) < 0.55) continue;
      paint(i, j, mixInto(SEG_C, GORE_WIN, GORE_WIN_HI, (1 - p) * a), a);
    }
  }
}

/* The fortress. (cx, by) is the bottom middle of the picture, `k` one hundredth of
   its height; x runs from about -80 to 80 and y upward. Everything is nearly black,
   brushed with cold grey where a plane turns, and edged in red toward the moon. */
function fortress(st, cx, by, k, W) {
  const X = (x) => cx + x * k;
  const Y = (y) => by - y * k;
  const moonX = 24;
  const rock = (i, j, lit, tone = 1, wild = false) => {
    // vertical strokes, like dry paint dragged down the stone
    const n = wild ? 0.62 * vnoise((i / k) * 0.42 + (j / k) * 0.2 + 70, (j / k) * 0.2 - (i / k) * 0.06 + 70, 413) + 0.38 * vnoise((i / k) * 1.1 - (j / k) * 0.5 + 170, (j / k) * 0.7 + 70, 414) : 0.6 * vnoise((i / k) * 0.85 + 70, (j / k) * 0.17 + 70, 411) + 0.4 * vnoise((i / k) * 1.9 + 70, (j / k) * 0.55 + 70, 412);
    const l = clamp(lit + (n - 0.5) * 1.05, 0, 1);
    if (l < 0.62) mixInto(SEG_C, GORE_STONE[0], GORE_STONE[1], l * 1.1);
    else mixInto(SEG_C, GORE_STONE[1], GORE_STONE[2], (l - 0.62) * 1.5);
    SEG_C[0] *= tone;
    SEG_C[1] *= tone;
    SEG_C[2] *= tone;
    lay(i, j, SEG_C, 1);
  };
  // lit haze hanging in front of whatever has been built so far
  const redAir = (x, y, r, a) => {
    for (let j = 0; j < LH; j++) for (let i = 0; i < W; i++) {
      const d = 1 - sq((i - X(x)) / (r * k)) - sq((j - Y(y)) / (r * 0.52 * k));
      if (d <= 0) continue;
      const n = 0.45 + 0.8 * vnoise((i / k) * 0.045 + 60, (j / k) * 0.12 + 60, 443);
      lay(i, j, GORE_AIR, Math.min(0.5, a * d * d * n));
    }
  };
  // a needle of a roof: concave, barbed with crockets, a long finial
  const needle = (x, w, y, h, tone = 1, barbs = true) => {
    const side = x > moonX ? -1 : 1;
    const n = h * k;
    for (let j = 0; j < n; j++) {
      const p = j / n;
      const hw = Math.max(0.5, w * k * Math.pow(1 - p, 1.75));
      for (let i = Math.floor(X(x) - hw); i <= X(x) + hw; i++) {
        const d = (i + 0.5 - X(x)) / hw;
        rock(i, Y(y) - j, 0.34 + 0.3 * d * side, tone);
        if (d * side > 0.74 && hw > 1.4) lay(i, Y(y) - j, GORE_RIM, 0.4 * tone);
      }
    }
    if (barbs) for (let q = 1; q < h / 3.2; q++) {
      const p = (q * 3.2) / h;
      const hw = w * Math.pow(1 - p, 1.75);
      for (let s = -1; s <= 1; s += 2) seg(X(x + s * hw * 0.7), Y(y + q * 3.2), X(x + s * (hw + 1.25)), Y(y + q * 3.2 + 1.3), 0.6, 0.4, GORE_STONE[0], s === side ? GORE_RIM : GORE_STONE[1], 0.95 * tone);
    }
    seg(X(x), Y(y + h) + 1, X(x), Y(y + h + 3), 0.5, 0.4, GORE_STONE[0], GORE_RIM, 0.9 * tone);
  };
  const lancet = (x, y, w, h) => {
    for (let j = Math.floor(Y(y) - h * k - 1.5); j <= Y(y) + 1; j++) for (let i = Math.floor(X(x) - (w * k) / 2 - 1.3); i <= X(x) + (w * k) / 2 + 0.5; i++) lay(i, j, GORE_STONE[0], 0.9);
    st.windows.push({ x: X(x), y: Y(y), w: Math.max(2, w * k), h: h * k, ph: rand(0, TAU) });
  };
  // a tower: ribbed shaft, jutting galleries with teeth, pinnacles round the roof
  const tower = (x, w, y0, y1, roof, tone = 1, o = {}) => {
    const side = x > moonX ? -1 : 1;
    const levels = o.levels || [];
    for (let j = Math.floor(Y(y1)); j < Y(y0); j++) {
      const y = (by - j) / k;
      let hw = (w / 2) * (1 + 0.16 * smooth(y1 - 6, y0, y));
      let ledge = 0;
      for (const l of [y1 - 1.6, ...levels]) {
        const d = l - y;
        if (d > -1.3 && d < 3.4) {
          // corbels stepping out under the gallery
          const e = d < 0 ? 1 : 1 - d / 3.4;
          hw = Math.max(hw, w / 2 + 1.7 * e);
          ledge = d < 0 ? 1 : 0.5;
        }
      }
      const r = hw * k;
      for (let i = Math.floor(X(x) - r); i < X(x) + r; i++) {
        const d = (i + 0.5 - X(x)) / r;
        const f = ((i - X(x)) / k + 40) / 1.55;
        const rib = f - Math.floor(f) < 0.3;
        if (ledge === 0.5 && rib) {
          lay(i, j, GORE_STONE[0], 1);
          continue;
        }
        rock(i, j, 0.36 + 0.26 * d * side + (ledge === 1 ? 0.16 : 0) - (rib ? 0.12 : 0), tone * (0.5 + 0.5 * smooth(y0 - 4, y0 + 26, y)));
        if (d * side > 1 - 1.2 / r) lay(i, j, GORE_RIM, 0.62 * tone * smooth(4, 60, y));
      }
    }
    // teeth, spikes and gargoyles along every gallery
    for (const l of [y1 - 1.6, ...levels]) {
      const hw = w / 2 + 1.7;
      for (let q = -hw; q <= hw; q += 1.5) seg(X(x + q), Y(l + 1.2), X(x + q), Y(l + 2.7), 0.6, 0.4, GORE_STONE[0], GORE_STONE[1], tone);
      for (let s = -1; s <= 1; s += 2) seg(X(x + s * hw * 0.9), Y(l), X(x + s * (hw + 2.6 + (o.arms || 0))), Y(l + 0.7), 0.75, 0.4, GORE_STONE[0], s === side ? GORE_RIM : GORE_STONE[1], tone);
    }
    if (roof) {
      const hw = w / 2;
      for (let s = -1; s <= 1; s += 2) needle(x + s * hw * 0.98, 1.05, y1, roof * 0.42, tone, false);
      if (w > 8) for (let s = -1; s <= 1; s += 2) needle(x + s * hw * 0.5, 1.2, y1, roof * 0.58, tone, false);
      needle(x, hw * 0.92, y1, roof, tone);
    }
    for (const [dx, y, ww, h] of o.win || []) lancet(x + dx, y, ww, h);
  };
  // a mass of rock under a jagged profile
  const crag = (pts, tone, seed) => {
    const a = Math.max(0, Math.floor(X(pts[0][0])));
    const b = Math.min(W, Math.ceil(X(pts[pts.length - 1][0])));
    for (let i = a; i < b; i++) {
      const x = (i + 0.5 - cx) / k;
      let q = 0;
      while (q < pts.length - 2 && x > pts[q + 1][0]) q++;
      const p = clamp((x - pts[q][0]) / (pts[q + 1][0] - pts[q][0]), 0, 1);
      const y = lerp(pts[q][1], pts[q + 1][1], p) + (vnoise(x * 0.75 + 90, 1, seed) - 0.5) * 6;
      const side = x > moonX ? -1 : 1;
      const y2 = vnoise((x + 1.6 * side) * 0.75 + 90, 1, seed);
      const y1 = vnoise(x * 0.75 + 90, 1, seed);
      for (let j = Math.floor(Y(y)); j < LH; j++) rock(i, j, 0.36 + (y1 - y2) * 0.8 - 0.3 * clamp((j - Y(y)) / (24 * k), 0, 1), tone, true);
      lay(i, Y(y), GORE_RIM, 0.7 * tone);
      lay(i, Y(y) + 1, GORE_RIM, 0.25 * tone);
    }
  };

  // far outworks, half lost in the red air
  tower(72, 6, 14, 46, 20, 0.72, { win: [[0, 38, 1.2, 3]] });
  tower(17, 4.6, 10, 40, 17, 0.72);
  redAir(34, 24, 62, 0.5);
  // the cliff and what clings to it
  crag([[8, -4], [15, 9], [22, 21], [28, 29], [40, 33], [60, 33], [68, 25], [80, 19], [110, 8]], 0.95, 421);
  tower(64, 8, 24, 58, 22, 0.94, { levels: [42], win: [[0, 48, 1.5, 4], [0, 33, 1.4, 3.4]] });
  tower(37, 7.4, 27, 70, 24, 0.96, { levels: [52], win: [[0, 60, 1.6, 4.4], [0, 42, 1.5, 4]] });
  tower(49, 15, 27, 69, 23, 1, { levels: [44, 57], arms: 1.6, win: [[-3.6, 60, 1.7, 4.8], [3.4, 60, 1.7, 4.8], [-4.4, 47.5, 1.7, 5], [0, 47.5, 1.7, 5.6], [4.4, 47.5, 1.7, 5], [0, 33, 2.6, 7.4]] });
  tower(56, 6.4, 40, 77, 20, 1, { levels: [62], win: [[0, 68, 1.5, 4]] });
  tower(29, 5.6, 22, 53, 22, 1, { win: [[0, 44, 1.4, 3.6]] });
  // flying buttresses leaning on the keep
  for (const [x0, y0, x1, y1] of [[29, 46, 41, 56], [65, 50, 57, 58], [32, 33, 41, 44]]) {
    for (let q = 0; q <= 30; q++) {
      const p = q / 30;
      const x = lerp(x0, x1, p);
      const y = lerp(y0, y1, p) + 2.6 * Math.sin(p * Math.PI);
      seg(X(x), Y(y), X(x), Y(y - 1.5), 0.8, 0.8, GORE_STONE[1], GORE_STONE[0], 1);
      if (q % 6 === 3) seg(X(x), Y(y), X(x), Y(y + 2.2), 0.7, 0.4, GORE_STONE[0], GORE_RIM, 0.9);
    }
  }

  redAir(46, 14, 58, 0.42);
  // the lone tower on the left, and the broken arch reaching for it
  crag([[-66, -6], [-58, 5], [-50, 14], [-38, 13], [-31, 4], [-27, -6]], 0.8, 431);
  tower(-45, 11, 9, 61, 27, 0.98, { levels: [38, 50], arms: 1.2, win: [[-2, 53, 1.5, 4.2], [2, 53, 1.5, 4.2], [0, 41, 1.8, 5], [0, 26, 1.7, 5]] });
  tower(-15, 8.6, 2, 43, 24, 0.98, { levels: [31], arms: 1.2, win: [[0, 34, 1.6, 4.4], [0, 21, 1.6, 4.6]] });
  const ax = -29.6;
  const ay = 27;
  for (let q = 0; q <= 150; q++) {
    const p = q / 150;
    if (p > 0.6 && p < 0.67) continue; // where it has fallen in
    const a = Math.PI * p;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const th = 3.4 + 0.9 * vnoise(q * 0.16, 3, 433);
    for (let r = 0; r < th * k; r += 0.7) {
      const i = X(ax + c * 10.6) + c * r;
      const j = Y(ay + s * 10.6) - s * r;
      rock(Math.floor(i), Math.floor(j), 0.36 + 0.3 * (r / (th * k)) - (q % 9 < 2 ? 0.25 : 0), 1);
    }
    lay(X(ax + c * 10.6), Y(ay + s * 10.6), GORE_RIM, 0.55);
    if (q % 8 === 4) seg(X(ax + c * (10.6 + th)), Y(ay + s * (10.6 + th)), X(ax + c * (12.6 + th)), Y(ay + s * (13.4 + th)), 0.7, 0.4, GORE_STONE[0], GORE_RIM, 0.9);
    // stonework hanging into the opening
    if (q % 25 === 12) seg(X(ax + c * 10.6), Y(ay + s * 10.6), X(ax + c * 8.7), Y(ay + s * 8.7), 0.9, 0.4, GORE_STONE[0], GORE_STONE[1], 1);
  }

  redAir(-24, 12, 66, 0.5);
  // the aqueduct in front: tall arches under a crooked, spiked parapet
  const deck = (x) => 21 - 0.12 * (x + 80) + 0.0005 * sq(x + 80);
  for (let i = 0; i < Math.min(W, X(26)); i++) {
    const x = (i + 0.5 - cx) / k;
    const d = deck(x) - 5.5 * smooth(8, 26, x);
    const f = (x + 200) / 11.5;
    const c = (f - Math.floor(f) - 0.5) * 11.5;
    const open = d - 4 - (Math.abs(c) < 3.6 ? 0 : 99) - 3.6 * (1 - Math.sqrt(Math.max(0, 1 - sq(c / 3.6))));
    for (let j = Math.floor(Y(d)); j < LH; j++) {
      const y = (by - j) / k;
      if (y < open) continue;
      rock(i, j, 0.17 + (Math.abs(Math.abs(c) - 4.6) < 0.4 ? 0.2 : 0) + (d - y < 1.4 ? 0.12 : 0), 0.34);
      if (Math.abs(y - open) < 0.6 || (y < open + 2 && Math.abs(Math.abs(c) - 3.7) < 0.25)) lay(i, j, GORE_RIM, 0.2);
    }
    lay(i, Y(d), GORE_RIM, 0.5);
    if (Math.abs(Math.abs(c) - 3.6) < 0.7 / k && open > 0) for (let j = Math.floor(Y(d - 7)); j < LH; j++) lay(i, j, GORE_RIM, 0.1);
  }
  for (let x = -96; x < 16; x += 2.3) {
    const h = 2 + 2.4 * hash2(Math.round(x * 10), 1, 441);
    const o = (hash2(Math.round(x * 10), 2, 441) - 0.5) * 1.3;
    seg(X(x), Y(deck(x)), X(x + o), Y(deck(x) + h), 0.65, 0.4, GORE_STONE[0], GORE_RIM, 0.95);
    seg(X(x), Y(deck(x) + 1.3), X(x + 2.3), Y(deck(x + 2.3) + 1.3), 0.5, 0.5, GORE_STONE[0], GORE_STONE[1], 0.9);
  }
  for (let x = -73.75; x < 6; x += 23) needle(x, 1.5, deck(x), 13, 0.9);
}
const KRILL = [236, 120, 110];
const KRILL_HI = [255, 186, 160];
const SUN_MIST = [255, 170, 120];
const LAGOON_B = [50, 190, 226];
const LAGOON_HI = [220, 255, 246];
const FERN_LO = [8, 44, 34];
const FERN_HI = [96, 206, 120];


function mushroom(x, y, r, C) {
  halo(x, y - r * 1.6, r * 3.6, C[1], 0.26);
  seg(x, y + r * 0.6, x + r * 0.12, y - r * 1.4, r * 0.3, r * 0.22, mix(C[0], BG, 0.3), mix(C[1], WHITE, 0.2), 1);
  for (let j = Math.floor(y - r * 2.5); j <= y - r * 1.3; j++) {
    const p = (y - r * 1.3 - j) / (r * 1.2);
    const w = r * 1.25 * Math.sqrt(Math.max(0, 1 - p * p));
    for (let i = Math.floor(x - w); i <= x + w; i++) lay(i, j, hash2(i, j, 5) > 0.88 && p > 0.2 ? WHITE : mixInto(SEG_C, C[0], C[1], clamp(0.35 + p * 0.6 - (i - x) / (r * 4), 0, 1)), 1);
  }
}

function fern(f, y, t) {
  const u = R.u * f.s;
  for (let q = -2; q <= 2; q++) {
    const lean = (q * 5.2 + Math.sin(t * 0.6 + f.ph + q) * 0.8) * u;
    const h = (13 - Math.abs(q) * 2.1) * u;
    let px = f.x;
    let py = y;
    for (let k = 1; k <= 7; k++) {
      const p = k / 7;
      const nx = f.x + lean * Math.pow(p, 1.5);
      const ny = y - h * Math.sin(p * 1.9) * 0.98;
      mixInto(BL_A, FERN_LO, FERN_HI, p * 0.85);
      seg(px, py, nx, ny, 0.35 * u, 0.3 * u, BL_A, BL_A, 1);
      const l = 2.9 * (1 - p * 0.8) * u;
      const s = q < 0 ? -1 : 1;
      seg(nx, ny, nx + s * l * 0.35 - l * 0.3, ny - l * 0.9, 0.42 * u, 0.3, BL_A, FERN_HI, 1);
      seg(nx, ny, nx + s * l * 0.7, ny + l * 0.65, 0.42 * u, 0.3, BL_A, BL_A, 1);
      px = nx;
      py = ny;
    }
  }
}

function shell(x, y, r, c) {
  for (let j = Math.floor(y - r); j <= y + r * 0.3; j++) for (let i = Math.floor(x - r); i <= x + r; i++) {
    const a = Math.atan2(i + 0.5 - x, y + r * 0.3 - j);
    const d = hypot2(i + 0.5 - x, y + r * 0.3 - j) / (r * 1.3);
    if (d < 0.94 + 0.08 * Math.cos(a * 9) && Math.abs(a) < 1.25) lay(i, j, mixInto(SEG_C, c, [90, 60, 80], Math.cos(a * 9) > 0 ? 0.05 : 0.45), 1);
  }
}

function starfish(x, y, r, ang, c) {
  for (let q = 0; q < 5; q++) {
    const a = ang + (q / 5) * TAU;
    seg(x, y, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.62, r * 0.34, r * 0.12, mix(c, WHITE, 0.28), c, 1);
  }
}

// strips of haze sliding past
function driftMist(st, dt, c) {
  for (const m of st.mist) {
    m.x += m.v * R.u * dt;
    if (m.x - m.w > st.cols) m.x = -m.w;
    for (let j = Math.floor(m.y - m.h); j <= m.y + m.h; j++) {
      const v = 1 - sq((j + 0.5 - m.y) / m.h);
      if (v <= 0) continue;
      for (let i = Math.max(0, Math.floor(m.x - m.w)); i <= Math.min(st.cols - 1, m.x + m.w); i++) {
        const d = 1 - sq((i + 0.5 - m.x) / m.w);
        const n = vnoise((i - m.x) * 0.12, j * 0.5, 19);
        paint(i, j, c, m.a * d * v * (0.35 + 0.9 * n));
      }
    }
  }
}


/* ---------- the leviathan ----------
   Only a part of it fits: one eye, the lids and folds around it, the line of its
   back going off into the murk, an arm or two. Units of `k` (a hundredth of the
   height), x from the middle of the screen, y from the top. */
const ABY_TEAL = [30, 128, 106];
const ABY_DEEP = [8, 40, 42];
const ABY_FLESH = [[10, 4, 5], [94, 28, 16], [206, 88, 38]];
const ABY_COLD = [58, 150, 128];
const ABY_GOLD = [255, 186, 96];
const ABY_LAMP = [255, 176, 84];
const ABY_IRIS = [[214, 168, 82], [168, 186, 128], [74, 150, 126], [10, 44, 46]];
const ABY_PUPIL = [3, 8, 16];
const ABY_INK = [2, 4, 6];
const ABY_WOOD = [[8, 6, 7], [120, 56, 26], [255, 168, 84]];
const ABY_RIDGE = [5, 22, 25];
const EYE = { x: -41, y: 45, rx: 26, ry: 34, c: Math.cos(0.24), s: Math.sin(0.24) };

function makeLeviathan(st) {
  const k = Math.min(st.rows / 100, st.cols / 150);
  const deck = (x) => 93 - (x + 6) * 0.3; // the sloping deck of the wreck
  return { k, cx: st.cols * 0.5, deck, man: { x: 27, y: deck(27) }, open: 1, wake: -99, tx: 0, ty: 0, lx: 0.4, ly: 0.3, size: 1, next: 9, shut: -99, lamp: 1, aim: Math.PI + 0.35 };
}

// how far right the creature reaches at height y
const ABY_EDGE = [[-8, -20], [4, -13], [16, -8], [30, -5.5], [46, -7], [60, -12], [70, -19], [82, -27], [101, -44]];
function abyssEdge(y) {
  let q = 0;
  while (q < ABY_EDGE.length - 2 && y > ABY_EDGE[q + 1][0]) q++;
  const p = clamp((y - ABY_EDGE[q][0]) / (ABY_EDGE[q + 1][0] - ABY_EDGE[q][0]), 0, 1);
  return lerp(ABY_EDGE[q][1], ABY_EDGE[q + 1][1], p * p * (3 - 2 * p) * 0.5 + p * 0.5);
}

const FLESH_C = [0, 0, 0];
// the skin at a point: wet folds running round the eye, warm where the lamp
// reaches it, cold green where the light from above does
function fleshAt(x, y, d) {
  const n = vnoise(x * 0.12 + 90, y * 0.12 + 90, 501);
  const m = vnoise(x * 0.5 + 90, y * 0.5 + 90, 502);
  const fold = Math.sin(d * 19 + n * 5.5);
  const crease = Math.pow(Math.max(0, -fold), 3);
  const warm = Math.exp(-sq((x + 14) / 34) - sq((y - 82) / 34));
  const cold = Math.exp(-sq((x + 6) / 15)) * smooth(66, 10, y);
  let lit = 0.12 + 0.95 * warm * (0.62 + 0.38 * fold) + 0.24 * (m - 0.5) - 0.5 * crease * (0.3 + warm);
  lit = clamp(lit, 0, 1);
  if (lit < 0.5) mixInto(FLESH_C, ABY_FLESH[0], ABY_FLESH[1], lit * 2);
  else mixInto(FLESH_C, ABY_FLESH[1], ABY_FLESH[2], lit * 2 - 1);
  if (cold > 0.05) mixInto(FLESH_C, FLESH_C, ABY_COLD, clamp(cold * (0.2 + 0.5 * m + 0.25 * fold), 0, 0.75));
  // wet pores catching the lamp
  if (warm > 0.25 && m > 0.7 && hash2(Math.round(x * 2.2), Math.round(y * 2.2), 503) > 0.62) mixInto(FLESH_C, FLESH_C, ABY_GOLD, 0.65 * warm);
  return FLESH_C;
}

function paintAbyss(st, b, W, H) {
  const k = b.k;
  const X = (x) => b.cx + x * k;
  // green light sinking from the upper right, thick with silt
  halo(X(46), -14 * k, 82 * k, ABY_TEAL, 0.95, 0.92);
  halo(X(14), 34 * k, 58 * k, ABY_DEEP, 0.9, 1);
  halo(X(28), b.man.y * k, 34 * k, [120, 44, 16], 0.42, 0.8);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const x = (i + 0.5 - b.cx) / k;
      const y = (j + 0.5) / k;
      const o = (j * W + i) * 3;
      const n = 0.6 * vnoise(x * 0.05 + 40, y * 0.07 + 40, 505) + 0.4 * vnoise(x * 0.14 + 40, y * 0.17 + 40, 506);
      const f = 0.45 + 1.05 * n;
      LAYER[o] *= f;
      LAYER[o + 1] *= f;
      LAYER[o + 2] *= f;
    }
  }
  // its back: a long ridge set with pale suckers, sinking away into the murk
  const back = (x) => 13 + 0.42 * (x + 8) + 0.0016 * sq(x + 8) + 3.2 * (vnoise(x * 0.12 + 30, 1, 507) - 0.5) * 2;
  for (let i = Math.floor(X(-14)); i < W; i++) {
    const x = (i + 0.5 - b.cx) / k;
    const y0 = back(x);
    for (let j = Math.max(0, Math.floor(y0 * k)); j < H; j++) {
      const p = (j / k - y0) / 46;
      const n = vnoise(x * 0.2 + 60, (j / k) * 0.12 + 60, 508);
      lay(i, j, mixInto(SEG_C, ABY_RIDGE, ABY_INK, clamp(p + (n - 0.5) * 0.4, 0, 1)), 0.93 - 0.42 * smooth(0.5, 1.3, p));
    }
  }
  for (let q = 0; q < 34; q++) {
    const x = -4 + q * 2.35 + rand(-0.5, 0.5);
    const f = Math.exp(-q / 17);
    const r = (2.1 * f + 0.55) * rand(0.8, 1.15) * k;
    const y = (back(x) + rand(-0.4, 0.8)) * k;
    disc(X(x), y, r, r * 0.8, mix(ABY_RIDGE, ABY_COLD, 0.25 + 0.4 * f), 0.95, mix(ABY_COLD, WHITE, 0.25 * f));
    disc(X(x), y + r * 0.1, r * 0.52, r * 0.4, ABY_RIDGE, 0.95);
  }
  // the hill of flesh
  for (let j = 0; j < H; j++) {
    const y = (j + 0.5) / k;
    const ed = abyssEdge(y);
    for (let i = 0; i < Math.min(W, X(ed + 2)); i++) {
      const x = (i + 0.5 - b.cx) / k;
      const w = ed + 1.6 * (vnoise(y * 0.5 + 20, 1, 509) - 0.5) * 2;
      if (x > w) continue;
      const u = ((x - EYE.x) * EYE.c - (y - EYE.y) * EYE.s) / EYE.rx;
      const v = ((x - EYE.x) * EYE.s + (y - EYE.y) * EYE.c) / EYE.ry;
      lay(i, j, fleshAt(x, y, hypot2(u, v)), 1);
      if (w - x < 1 && y < 74) lay(i, j, ABY_COLD, 0.55 * smooth(74, 20, y));
    }
  }
  // a brow of swollen lobes hanging over the eye
  for (let q = 0; q < 23; q++) {
    const a = lerp(-2.95, -0.05, q / 22);
    for (let row = 0; row < 2; row++) {
      const d = row ? 1.17 : 1.075;
      const eu = Math.cos(a) * d * EYE.rx;
      const ev = Math.sin(a) * d * EYE.ry;
      const x = EYE.x + eu * EYE.c + ev * EYE.s;
      const y = EYE.y - eu * EYE.s + ev * EYE.c;
      const lit = smooth(-2.2, -0.4, a);
      const r = (row ? 2.6 : 2.1) * k * (0.8 + 0.45 * hash2(q, row, 511));
      disc(X(x), y * k, r, r * 1.2, mix(ABY_FLESH[0], ABY_COLD, 0.1 + 0.34 * lit), 1, mix(ABY_FLESH[1], ABY_COLD, lit));
      if (lit > 0.45) disc(X(x) + r * 0.3, y * k - r * 0.45, r * 0.26, r * 0.22, mix(ABY_COLD, WHITE, 0.55), 0.9);
    }
  }
  // suckers on an arm folded against its head
  for (const [x, y, r] of [[-72, 34, 3.4], [-66, 26, 3], [-73, 45, 3.6], [-66, 39, 2.7], [-60.5, 17, 2.5], [-74, 56, 3.2], [-67, 50.5, 2.5]]) {
    disc(X(x), y * k, r * k, r * k, ABY_FLESH[1], 1, ABY_FLESH[2]);
    disc(X(x), y * k, r * 0.72 * k, r * 0.72 * k, ABY_FLESH[0], 1);
    disc(X(x) + 0.3 * k, y * k + 0.4 * k, r * 0.4 * k, r * 0.36 * k, ABY_FLESH[1], 0.8);
  }

  // the wreck: a tilted deck, broken masts and rails, a leaning wheelhouse
  for (let i = Math.floor(X(-20)); i < W; i++) {
    const x = (i + 0.5 - b.cx) / k;
    const y0 = b.deck(x) + (x < -8 ? sq(-8 - x) * 0.09 : 0) + 0.8 * (vnoise(x * 0.9 + 50, 1, 513) - 0.5);
    for (let j = Math.max(0, Math.floor(y0 * k)); j < H; j++) {
      const y = j / k;
      const g = Math.exp(-sq((x - b.man.x + 3) / 17) - sq((y - b.man.y) / 9));
      // planks running along the slope, with nails and gaps
      const q = (y - y0) / 1.5;
      const seam = q - Math.floor(q) < 0.24 || ((x + Math.floor(q) * 3.7) / 6.5 + 40) % 1 < 0.06;
      const n = vnoise(x * 0.7 + 30, y * 1.3 + 30, 514);
      const l = clamp(g * (0.55 + 0.6 * n) - (seam ? 0.3 : 0), 0, 1);
      if (l < 0.5) mixInto(SEG_C, ABY_WOOD[0], ABY_WOOD[1], l * 2);
      else mixInto(SEG_C, ABY_WOOD[1], ABY_WOOD[2], l * 2 - 1);
      lay(i, j, SEG_C, 1);
    }
    lay(i, y0 * k, mixInto(SEG_C, ABY_COLD, ABY_LAMP, Math.exp(-sq((x - b.man.x) / 16))), 0.42);
  }
  const post = (x, h, lean, w) => {
    const y = b.deck(x);
    const g = Math.exp(-sq((x - b.man.x) / 20));
    seg(X(x), y * k + 1, X(x + lean), (y - h) * k, w * k, w * 0.55 * k, ABY_INK, mix(ABY_INK, ABY_COLD, 0.2), 1);
    seg(X(x) - w * k, y * k, X(x + lean) - w * 0.5 * k, (y - h) * k, 0.4, 0.4, mix(ABY_INK, ABY_LAMP, g * 0.8), mix(ABY_INK, ABY_COLD, 0.4), 0.8);
  };
  for (let x = -8; x < 82; x += 5.2) if (hash2(Math.round(x * 7), 1, 515) > 0.3 && Math.abs(x - b.man.x) > 4) post(x, 3.4 + 2.5 * hash2(Math.round(x), 2, 515), (hash2(Math.round(x), 3, 515) - 0.5) * 3, 0.28);
  post(-3, 17, -5, 0.6);
  post(1.5, 11, 3, 0.45);
  post(44, 31, 7, 0.95);
  post(61, 22, 5, 0.7);
  seg(X(41.5), 55 * k, X(60), 47 * k, 0.6 * k, 0.4 * k, ABY_INK, ABY_INK, 1);
  // ropes sagging from the mast
  for (const [x0, y0, x1, y1] of [[50.5, 47, 66, 52], [50, 49, 33, 80], [51, 47, 78, 62]]) for (let q = 0; q < 60; q++) {
    const p = q / 60;
    lay(X(lerp(x0, x1, p)), (lerp(y0, y1, p) + 5 * Math.sin(p * Math.PI)) * k, ABY_INK, 0.95);
  }
  for (let j = Math.floor(51 * k); j < 75 * k; j++) for (let i = Math.floor(X(65)); i < X(80); i++) {
    const x = (i - b.cx) / k - (j / k - 70) * -0.18;
    const y = j / k;
    if (x < 67 || x > 79 || (y < 55 && x < 70)) continue;
    const win = Math.abs(((x - 67) % 4) - 2) < 1 && y > 59 && y < 63;
    lay(i, j, win ? [16, 52, 50] : ABY_INK, 1);
  }
}

// a tap makes it notice: it turns to the spot, and the lamp dies for a moment
function wakeLeviathan(x, y, t) {
  const s = scenes.find((q) => q.id === "squid" && !q.leaving && q.st && q.st.beast);
  if (!s) return;
  s.st.beast.wake = t;
  s.st.beast.tx = x / R.cell;
  s.st.beast.ty = y / R.cell;
}

const ABY_C = [0, 0, 0];
function drawAbyss(st, t, dt) {
  const b = st.beast;
  const k = b.k;
  const X = (x) => b.cx + x * k;
  const awake = t >= b.wake ? clamp(1 - (t - b.wake - 5) / 3, 0, 1) : 0;
  // slow beams from the surface
  for (let j = 0; j < 62 * k; j++) {
    const p = j / (62 * k);
    for (let i = Math.floor(X(2)); i < st.cols; i++) {
      const x = (i - b.cx) / k + j / k * 0.42;
      const v = vnoise(x * 0.085 + t * 0.035, 1.5, 521) * 0.7 + vnoise(x * 0.25 - t * 0.05, 4.5, 522) * 0.4 - 0.5;
      if (v > 0) paint(i, j, ABY_COLD, v * 0.62 * (1 - p) * (1 - p) * smooth(2, 26, x));
    }
  }
  for (let j = 0; j < 9 * k; j++) for (let i = Math.floor(X(18)); i < st.cols; i++) {
    const c = caustics(((i / R.u) * 0.12), (j / R.u) * 0.4, t, 91) * (1 - j / (9 * k)) * smooth(18, 40, (i - b.cx) / k);
    if (c > 0.05) paint(i, j, ABY_IRIS[1], c * 0.6);
  }
  abyssEye(st, b, t, dt, awake);

  // an arm lying along the bottom, coiling a little higher whenever it is awake
  b.rise = (b.rise || 0) + (awake - (b.rise || 0)) * Math.min(1, dt * 0.9);
  abyssArm(b, -66, 104, 0.95 + 0.25 * b.rise, -2.25, 58 + 12 * b.rise, 6.6, t, 0, 0.55, 1);

  // the diver: a few cells of courage
  const m = b.man;
  const flick = awake > 0 && t - b.wake < 2.6 ? (hash2((t * 14) | 0, 1, 523) > 0.62 ? 0.9 : 0.06) : 0.92 + 0.08 * Math.sin(t * 9) * Math.sin(t * 2.3);
  b.lamp += (flick - b.lamp) * Math.min(1, dt * 22);
  const mx = X(m.x);
  const my = m.y * k;
  const z = 1.35 * k; // the size of a man, down here
  const hx = mx - 2.5 * z;
  const hy = my - 5.4 * z;
  const goal = awake > 0 ? Math.atan2(b.ty - hy, b.tx - hx) : Math.atan2(EYE.y * k + 14 * k * Math.sin(t * 0.21) - hy, X(EYE.x) - hx);
  b.aim += angleDiff(goal, b.aim) * Math.min(1, dt * 1.6);
  const ca = Math.cos(b.aim);
  const sa = Math.sin(b.aim);
  const L = 58 * k;
  for (let j = Math.max(0, Math.floor(hy - L)); j < Math.min(st.rows, hy + L * 0.5); j++) {
    for (let i = Math.max(0, Math.floor(hx - L)); i < Math.min(st.cols, hx + L); i++) {
      const dx = i + 0.5 - hx;
      const dy = j + 0.5 - hy;
      const al = dx * ca + dy * sa;
      if (al < 0.5 || al > L) continue;
      const lat = Math.abs(-dx * sa + dy * ca) / (0.8 * k + al * 0.24);
      if (lat > 1) continue;
      const p = al / L;
      paint(i, j, ABY_LAMP, b.lamp * (1 - lat * lat) * Math.pow(1 - p, 2.2) * (0.28 + 0.24 * vnoise(i * 0.12 + t * 0.4, j * 0.12, 524)));
    }
  }
  halo(hx, hy, 9 * k, ABY_LAMP, 0.6 * b.lamp);
  const br = Math.sin(t * 1.4) * 0.12 * k;
  halo(mx, my - 4 * k, 13 * k, ABY_LAMP, 0.36 * b.lamp);
  const S = (x0, y0, x1, y1, w0, w1) => seg(mx + x0 * z, my + y0 * z, mx + x1 * z, my + y1 * z, w0 * z, w1 * z, ABY_INK, ABY_INK, 1);
  S(-0.5, 0, -0.35, -2.9, 0.42, 0.5);
  S(0.9, 0.1, 0.3, -2.9, 0.42, 0.5);
  S(0, -2.8, 0, -5 + br / k, 0.95, 0.9);
  S(1, -3.4, 1, -5.1 + br / k, 0.75, 0.7); // tanks
  disc(mx - 0.1 * z, my - 6.5 * z + br, 0.95 * z, 0.95 * z, ABY_INK, 1);
  S(-0.3, -4.9, -2.3, -5.3, 0.4, 0.32);
  S(0.5, -4.6, 1.5, -2.9, 0.38, 0.32);
  // edges picked out by his own lamp
  seg(mx - 1.05 * z, my - 0.4 * z, mx - 1.05 * z, my - 6.6 * z, 0.4, 0.4, ABY_LAMP, ABY_LAMP, 0.75 * b.lamp);
  disc(hx, hy, 0.75 * k, 0.75 * k, WHITE, Math.min(1, b.lamp * 1.1));
  // his breath, going up in bursts; faster when he is afraid
  const beat = (t * (awake > 0 ? 0.9 : 0.36)) % 1;
  if (beat < 0.3 && Math.random() < dt * 16) st.air.push({ x: mx, y: my - 7 * k, r: rand(0.25, 0.75) * k, ph: rand(0, TAU) });
  for (let q = st.air.length - 1; q >= 0; q--) {
    const a = st.air[q];
    a.y -= (6 + a.r) * k * dt;
    if (a.y < -4) st.air.splice(q, 1);
    else {
      const x = a.x + Math.sin(t * 2 + a.ph) * 0.8 * k;
      if (a.r > 0.75) disc(x, a.y, a.r, a.r, ABY_COLD, 0.5, WHITE);
      else paint(x, a.y, ABY_IRIS[1], 0.6);
    }
  }
}

function abyssEye(st, b, t, dt, awake) {
  const k = b.k;
  // it watches the diver; the pointer; whatever has just been touched
  let gx = b.cx + b.man.x * k;
  let gy = (b.man.y - 5) * k;
  if (awake > 0) {
    gx = b.tx;
    gy = b.ty;
  } else if (pointer.active) {
    gx = pointer.x / R.cell;
    gy = pointer.y / R.cell;
  }
  const ex = b.cx + EYE.x * k;
  const ey = EYE.y * k;
  const dx = gx - ex;
  const dy = gy - ey;
  const d0 = hypot2(dx, dy) || 1;
  const far = Math.min(1, d0 / (60 * k));
  // heavy, deliberate movements, except when something wakes it
  const v = Math.min(1, dt * (awake > 0 ? 6 : 0.9));
  b.lx += ((dx / d0) * far - b.lx) * v;
  b.ly += ((dy / d0) * far - b.ly) * v;
  // the pupil: wide in the dark, breathing, a pinprick when it stares
  b.size += ((awake > 0 ? 0.56 : 1.02 + 0.1 * Math.sin(t * 0.4)) - b.size) * Math.min(1, dt * (awake > 0 ? 7 : 0.7));
  if (t > b.next) {
    b.shut = t;
    b.next = t + rand(9, 18);
  }
  const bl = (t - b.shut) / 2.2; // a slow, wet blink
  const closed = bl > 0 && bl < 1 && awake < 0.4 ? Math.pow(Math.sin(bl * Math.PI), 1.4) : 0;
  const lidUp = lerp(-0.86 - 0.12 * awake, 0.22, closed);
  const lidLow = lerp(1.05, 0.2, closed);
  const pu = b.lx * 0.36;
  const pv = b.ly * 0.3;
  const R0 = EYE.ry * 1.06 * k;
  const shake = awake > 0.9 ? (hash2((t * 24) | 0, 2, 525) - 0.5) * 0.012 : 0;
  for (let j = Math.max(0, Math.floor(ey - R0)); j < Math.min(st.rows, ey + R0); j++) {
    for (let i = Math.max(0, Math.floor(ex - R0)); i < Math.min(st.cols, ex + R0); i++) {
      const x = (i + 0.5 - ex) / k;
      const y = (j + 0.5 - ey) / k;
      const u = (x * EYE.c - y * EYE.s) / EYE.rx;
      const w = (x * EYE.s + y * EYE.c) / EYE.ry;
      const q = u * u + w * w;
      if (q > 1) continue;
      const bow = 0.3 * u * u;
      if (w < lidUp + bow || w > lidLow - bow) {
        // the lids, wrinkled, with a wet red edge
        const e = Math.min(Math.abs(w - lidUp - bow), Math.abs(w - lidLow + bow));
        const f = fleshAt(x + EYE.x, y + EYE.y + closed * 6, 1.05 + e * 0.8);
        if (e < 0.035) mixInto(f, f, ABY_FLESH[2], 0.55);
        paint(i, j, f, 1);
        continue;
      }
      const a = u - pu - shake;
      const c = w - pv;
      const r = Math.sqrt(sq(a * 1.12) + c * c);
      const rp = 0.3 * b.size;
      const n0 = Math.atan2(c, a);
      const fib = vnoise(n0 * 17 + 60, r * 3.4, 526);
      const fine = vnoise(n0 * 46 + 160, r * 7, 527);
      const pr = r / (rp * (1 + 0.05 * (fib - 0.5)));
      if (pr < 1) {
        // not quite black: something moves far down inside
        const g = vnoise(a * 9 + t * 0.12, c * 9 - t * 0.09, 528);
        paint(i, j, mixInto(ABY_C, ABY_PUPIL, ABY_DEEP, clamp((g - 0.5) * 0.9 + 0.2 * pr * pr, 0, 0.5)), 1);
        continue;
      }
      const p = (r - rp) / (1.02 - rp);
      const z = clamp(p + (fib - 0.5) * 0.34, 0, 1);
      if (z < 0.24) mixInto(ABY_C, ABY_IRIS[0], ABY_IRIS[1], z / 0.24);
      else if (z < 0.6) mixInto(ABY_C, ABY_IRIS[1], ABY_IRIS[2], (z - 0.24) / 0.36);
      else mixInto(ABY_C, ABY_IRIS[2], ABY_IRIS[3], (z - 0.6) / 0.4);
      // a globe lit from the upper right, shadowed by its brow; warmed from below
      const nz = Math.sqrt(1 - q);
      let l = 0.34 + 0.6 * clamp(0.62 * u - 0.5 * w + 0.5 * nz, 0, 1) + 0.24 * Math.max(0, w) ;
      l *= smooth(lidUp + bow - 0.02, lidUp + bow + 0.34, w) * 0.8 + 0.2;
      l *= smooth(1, 0.8, q) * 0.55 + 0.45;
      l *= (0.62 + 0.55 * fib) * (fine > 0.6 ? 1.18 : 0.92) * (pr < 1.12 ? 0.7 : 1) * (1 + 0.3 * awake);
      ABY_C[0] *= l * (1 + 0.45 * Math.max(0, w) * b.lamp);
      ABY_C[1] *= l;
      ABY_C[2] *= l * (1 - 0.25 * Math.max(0, w));
      // wet glints where the surface light lands
      const gl = Math.exp(-sq((u - 0.46) / 0.17) - sq((w + 0.46) / 0.13));
      if (gl > 0.12 && hash2(i, j, 529) < gl * 0.85) mixInto(ABY_C, ABY_C, WHITE, 0.45 + 0.35 * gl);
      paint(i, j, ABY_C, 1);
    }
  }
  if (closed < 0.4) {
    // the window of light on the cornea, and the diver's lamp, tiny, in the pupil
    const wx = ex + (0.2 * EYE.rx * EYE.c - 0.3 * EYE.ry * -EYE.s * -1) * k;
    disc(wx, ey - 0.3 * EYE.ry * k, 1.7 * k, 1.1 * k, ABY_IRIS[1], 0.85, WHITE);
    const lx = ex + (pu * EYE.rx * EYE.c + pv * EYE.ry * EYE.s + 2.4) * k;
    const ly = ey + (-pu * EYE.rx * EYE.s + pv * EYE.ry * EYE.c + 3) * k;
    disc(lx, ly, 0.62 * k, 0.62 * k, ABY_LAMP, 0.9 * b.lamp);
  }
}

// an arm drawn from its root outward; suckers line the inner side
const ARM_A = [0, 0, 0];
const ARM_B = [0, 0, 0];
function abyssArm(b, x0, y0, ang, curl, L, w0, t, id, tone, side) {
  const k = b.k;
  const n = Math.ceil(L * 1.1);
  const s = (L * k) / n;
  let x = b.cx + x0 * k;
  let y = y0 * k;
  for (let q = 0; q < n; q++) {
    const p = q / n;
    const a = ang + curl * p + 2.4 * Math.sign(curl) * Math.pow(p, 5) + 0.14 * Math.sin(t * 0.4 + id - p * 5) * (0.3 + p);
    const dx = Math.cos(a);
    const dy = -Math.sin(a);
    const w = (w0 * Math.pow(1 - p, 0.75) + 0.35) * k * 0.6;
    const warm = clamp(1 - hypot2((x - b.cx) / k - b.man.x, y / k - b.man.y) / 44, 0, 1);
    mixInto(ARM_A, ABY_FLESH[0], mixInto(ARM_B, ABY_FLESH[1], ABY_FLESH[2], 0.45 + 0.55 * warm), 0.55 + tone * (0.3 + 0.4 * warm));
    seg(x, y, x + dx * s, y + dy * s, w, w, ARM_A, ARM_A, 1);
    mixInto(ARM_A, ABY_FLESH[0], ABY_FLESH[1], tone * (0.6 + 0.7 * warm) * (0.75 + 0.25 * Math.sin(q * 1.3)));
    seg(x, y + 0.9, x + dx * s, y + dy * s + 0.9, w - 0.8, w - 0.8, ARM_A, ARM_A, 1);
    const r = Math.min(1.35 * k, w * 0.46);
    if (q > 2 && q % 3 === 0 && r > 0.6) {
      const ox = x + dy * w * 0.55 * side;
      const oy = y - dx * w * 0.55 * side;
      mixInto(ARM_A, ABY_FLESH[1], ABY_GOLD, 0.2 + 0.6 * warm);
      ARM_A[0] *= tone + 0.4;
      ARM_A[1] *= tone + 0.4;
      ARM_A[2] *= tone + 0.4;
      disc(ox, oy, r, r, ARM_A, 1);
      if (r > 1) disc(ox, oy, r * 0.5, r * 0.5, ABY_FLESH[0], 1);
    }
    x += dx * s;
    y += dy * s;
  }
}

// every minute or so an arm slides out of the dark behind the diver, hangs over
// him, and withdraws. It comes at once when the eye is awake
function creepingArm(b, t) {
  const c = (t % 58) / 58;
  const calm = smooth(0.3, 0.55, c) * (1 - smooth(0.78, 0.94, c));
  const out = Math.max(calm, 0.85 * (b.rise || 0));
  if (out < 0.02) return;
  abyssArm(b, 88, 74, 2.3 + 0.1 * out, 0.95, 84 * out, 8, t, 3, 0.5, -1);
}

/* ---------- the forest from above ---------- */
const FOREST_FIRE = [
  [255, 240, 180],
  [255, 200, 80],
  [255, 120, 40],
  [190, 44, 24],
];
const EMBER = [255, 160, 70];
const SMOKE = [90, 84, 90];
const FIRE_GLOW = [255, 96, 30];
const CHAR = [20, 13, 13];
const RIVER_HI = [150, 214, 255];
const FIR_TONES = [
  [[4, 24, 24], [16, 68, 54], [70, 158, 112]],
  [[5, 22, 32], [16, 58, 72], [76, 146, 158]],
];
const OAK_TONES = [
  [[8, 28, 18], [28, 76, 40], [112, 178, 86]],
  [[14, 24, 30], [34, 66, 74], [120, 160, 150]],
];
const FIRE_BURN = 9; // seconds a tree burns at full strength
const FIRE_STATE = { f: 0, char: 0 };
function forestFire(tr, t) {
  FIRE_STATE.f = 0;
  FIRE_STATE.char = 0;
  if (tr.at < 0 || t < tr.at) return FIRE_STATE;
  const age = t - tr.at;
  FIRE_STATE.f = clamp(age / 1.2, 0, 1) * clamp(1 - (age - FIRE_BURN) / 3, 0, 1);
  // charred as it burns, then slowly green again
  FIRE_STATE.char = clamp((age - 1.5) / 4, 0, 1) * clamp(1 - (age - FIRE_BURN - 14) / 8, 0, 1);
  if (age > FIRE_BURN + 22) {
    tr.at = -1;
    tr.spread = false;
  }
  return FIRE_STATE;
}

// where the river runs: its middle at column i, and its half width
function riverAt(st, i) {
  const x = i / R.u;
  return st.ry + (Math.sin(x * 0.028 + st.rp) * 15 + Math.sin(x * 0.071 + st.rp * 2) * 5) * R.u;
}

// tree crowns packed over the whole screen, with a river between them. Every
// tree is painted once; `own` remembers which crown shows in each cell.
function makeForest(st) {
  const W = st.cols;
  const H = st.rows;
  const u = R.u;
  st.trees = [];
  st.ry = H * rand(0.6, 0.72);
  st.rp = rand(0, TAU);
  const rw = 5.2 * u;
  const k = (st.k = H / 100);
  const kx = Math.min(k, W / 150);
  const ring = (st.ring = { x: W * 0.5 - 44 * kx, y: 26 * k, r: 13.5 * k, stones: [] });
  st.moonAt = W * 0.5 + 34 * kx;
  const area = (W * H) / (u * u);
  for (let q = 0; q < area / 6 && st.trees.length < area / 22; q++) {
    const r = rand(2.2, 5.6) * u;
    const x = rand(-2, W + 2);
    const y = rand(-2, H + 2);
    if (Math.abs(y - riverAt(st, x)) < rw + r * 0.55) continue;
    if (Math.hypot(x - ring.x, y - ring.y) < ring.r + r * 0.8) continue;
    if (st.trees.some((o) => Math.hypot(o.x - x, o.y - y) < (o.r + r) * 0.72)) continue;
    st.trees.push({ x, y, r, pine: vnoise((x / u) * 0.03, (y / u) * 0.03, 9) + rand(-0.2, 0.2) > 0.42, tone: rand(0.34, 0.6) * (0.55 + 1.25 * smooth(0.32, 0.72, vnoise((x / u) * 0.028 + 7, (y / u) * 0.028 + 7, 981))), seed: (Math.random() * 1e6) | 0, at: -1, spread: false, cells: null });
  }
  // the bigger crowns sit on top
  st.trees.sort((a, b) => a.r - b.r);
  st.own = new Int16Array(W * H).fill(-1);
  bake(st, () => {
    // the forest floor, and the river with its pale banks
    for (let i = 0; i < W; i++) {
      const m = riverAt(st, i + 0.5);
      for (let j = 0; j < H; j++) {
        const n = vnoise((i / u) * 0.3, (j / u) * 0.3, 5);
        const d = Math.abs(j + 0.5 - m) / (rw * (0.9 + 0.3 * vnoise((i / u) * 0.12, j < m ? 1 : 8, 6)));
        if (d < 1) lay(i, j, mixInto(SEG_C, [16, 54, 84], [4, 18, 34], d), 1);
        else if (d < 1.16) lay(i, j, [26, 42, 48], 0.8);
        else lay(i, j, mixInto(SEG_C, [1, 5, 7], [5, 18, 17], n), 1);
      }
    }
    // a clearing: turf worn bare in the middle, a ring of standing stones
    for (let j = Math.floor(ring.y - ring.r * 1.2); j < ring.y + ring.r * 1.2; j++) for (let i = Math.floor(ring.x - ring.r * 1.2); i < ring.x + ring.r * 1.2; i++) {
      const d = hypot2(i + 0.5 - ring.x, j + 0.5 - ring.y) / ring.r;
      if (d > 1.15) continue;
      const n = vnoise(i / u * 0.5, j / u * 0.5, 983);
      lay(i, j, mixInto(SEG_C, [16, 44, 40], [44, 72, 70], clamp(n * 0.9 + (Math.abs(d - 0.42) < 0.05 ? 0.4 : 0), 0, 1)), 1 - smooth(0.9, 1.15, d));
    }
    for (let q = 0; q < 11; q++) {
      const a = (q / 11) * TAU + 0.2;
      const x = ring.x + Math.cos(a) * ring.r * 0.74;
      const y = ring.y + Math.sin(a) * ring.r * 0.74;
      const s = (q % 4 === 1 ? 1.25 : 1.75) * k;
      seg(x, y, x + 3.6 * k, y + 4.6 * k, s * 0.9, s * 0.5, [2, 8, 12], [4, 12, 14], 0.8);
      for (let j = Math.floor(y - s); j <= y + s; j++) for (let i = Math.floor(x - s); i <= x + s; i++) {
        const dx = (i + 0.5 - x) * Math.cos(a) + (j + 0.5 - y) * Math.sin(a);
        const dy = -(i + 0.5 - x) * Math.sin(a) + (j + 0.5 - y) * Math.cos(a);
        if (Math.abs(dx) > s * 0.55 || Math.abs(dy) > s * 0.95) continue;
        lay(i, j, mixInto(SEG_C, [44, 60, 76], [186, 206, 214], clamp(0.5 - (i + j - x - y) / (s * 2.4), 0, 1)), 1);
      }
      ring.stones.push({ x, y, a });
    }
    disc(ring.x, ring.y, 2.3 * k, 2.3 * k, [40, 54, 70], 1, [170, 196, 206]);
    disc(ring.x, ring.y, 1.4 * k, 1.4 * k, [8, 24, 40], 1);
    st.trees.forEach((tr, q) => paintCrown(st, tr, q));
  });
  // keep only the cells of each crown that no other tree covers
  for (const tr of st.trees) tr.cells = [];
  for (let k = 0; k < st.own.length; k++) if (st.own[k] >= 0) st.trees[st.own[k]].cells.push(k);
}

function paintCrown(st, tr, q) {
  const { x, y, r } = tr;
  const u = R.u;
  // its shadow, down and to the right
  disc(x + r * 0.3, y + r * 0.34, r * 1.05, r * 1.05, BG, 0.62);
  const T = (tr.pine ? FIR_TONES : OAK_TONES)[tr.seed & 1];
  const pts = 7 + (tr.seed % 3);
  const m = r + 1;
  for (let j = Math.floor(y - m); j <= y + m; j++) {
    for (let i = Math.floor(x - m); i <= x + m; i++) {
      const dx = i + 0.5 - x;
      const dy = j + 0.5 - y;
      const d = hypot2(dx, dy);
      const ang = Math.atan2(dy, dx);
      let k;
      let lit = -(dx + dy) / (1.6 * r);
      if (tr.pine) {
        // a fir from above: branches like a star, stacked in tiers up to the tip
        const b = Math.abs(Math.cos(ang * pts * 0.5 + tr.seed));
        k = d / (r * (0.7 + 0.3 * b));
        if (k > 1) continue;
        const tier = (k * 3.2 + 0.25 * b) % 1;
        lit = lit * 0.55 + 0.32 * b + (tier < 0.35 ? -0.3 : 0.12) + (d < 0.16 * r ? 0.5 : 0);
      } else {
        // a broadleaf: billowing clumps of leaves
        k = d / (r * (0.84 + 0.2 * vnoise(Math.cos(ang) * 2.2 + 5, Math.sin(ang) * 2.2 + 5, tr.seed)));
        if (k > 1) continue;
        const a = vnoise((i / u) * 0.62, (j / u) * 0.62, tr.seed);
        const b = vnoise((i / u) * 0.62 + 0.55, (j / u) * 0.62 + 0.55, tr.seed);
        lit = lit * 0.6 + (a - b) * 1.9 + 0.12;
      }
      lit = clamp(lit + 0.22 - (k > 0.86 ? 0.22 : 0), 0, 1);
      if (lit < 0.5) mixInto(SEG_C, T[0], T[1], lit * 2);
      else mixInto(SEG_C, T[1], T[2], (lit - 0.5) * 1.5);
      SEG_C[0] *= tr.tone;
      SEG_C[1] *= tr.tone;
      SEG_C[2] *= tr.tone;
      lay(i, j, SEG_C, 1);
      if (i >= 0 && j >= 0 && i < st.cols && j < st.rows) st.own[j * st.cols + i] = q;
    }
  }
}

function drawRiver(st, t) {
  const H = 5 * R.u;
  for (let i = 0; i < st.cols; i++) {
    const m = riverAt(st, i + 0.5);
    for (let j = Math.floor(m - H); j < m + H; j++) {
      if (j < 0 || j >= st.rows || st.own[j * st.cols + i] >= 0) continue;
      const d = (j - m) / H;
      const n = vnoise((i / R.u) * 0.16 - t * 0.7, d * 4 + 9, 31);
      const glow = Math.exp(-sq((i - st.moonAt) / (26 * st.k)));
      const a = smooth(0.62 - 0.26 * glow, 0.86 - 0.12 * glow, n) * (1 - d * d) * (0.45 + 0.5 * glow);
      if (a > 0.02) paint(i, j, RIVER_HI, a);
    }
  }
}

const TREE_C = [0, 0, 0];
function drawCrown(st, tr, t, dt) {
  const { f, char } = forestFire(tr, t);
  if (f <= 0 && char <= 0) return;
  const cells = tr.cells;
  const b = st.base;
  const W = st.cols;
  const u = R.u;
  for (let q = 0; q < cells.length; q++) {
    const k = cells[q];
    const i = k % W;
    const j = (k / W) | 0;
    TREE_C[0] = b[k * 3];
    TREE_C[1] = b[k * 3 + 1];
    TREE_C[2] = b[k * 3 + 2];
    let c = mixInto(TREE_C, TREE_C, CHAR, Math.max(char * 0.92, f * 0.7));
    if (f > 0) {
      // tongues of flame rolling up through charring branches
      const x = i / u;
      const y = j / u;
      const d = hypot2(i + 0.5 - tr.x, j + 0.5 - tr.y) / tr.r;
      const n = 0.62 * vnoise(x * 0.75 - t * 1.6, y * 0.75 + t * 2.6, tr.seed) + 0.38 * vnoise(x * 1.7, y * 1.7 + t * 5, tr.seed + 1);
      const heat = n * f * (1.32 - 0.5 * d);
      if (heat > 0.8) c = FOREST_FIRE[0];
      else if (heat > 0.66) c = FOREST_FIRE[1];
      else if (heat > 0.52) c = mixInto(TREE_C, FOREST_FIRE[2], FOREST_FIRE[1], (heat - 0.52) * 7);
      else if (heat > 0.4) c = mixInto(TREE_C, FOREST_FIRE[3], FOREST_FIRE[2], (heat - 0.4) * 8);
      else if (heat > 0.3) c = mixInto(TREE_C, TREE_C, FOREST_FIRE[3], (heat - 0.3) * 8);
    }
    paint(i, j, c, 1);
  }
  if (f <= 0) return;
  // the glow on everything around it
  halo(tr.x, tr.y, tr.r + 3 * u, FIRE_GLOW, 0.2 * f * (0.8 + 0.2 * Math.sin(t * 7 + tr.seed)));
  for (let q = 0; q < 4 * f; q++) {
    const ang = hash2(q, (t * 6) | 0, tr.seed) * TAU;
    const d = hash2(q + 9, (t * 6) | 0, tr.seed) * tr.r * 0.8;
    ink(tr.x + Math.cos(ang) * d, tr.y + Math.sin(ang) * d, FLAME_CHARS[(hash2(q, (t * 9) | 0, 3) * FLAME_CHARS.length) | 0], FOREST_FIRE[q % 3 === 0 ? 0 : 1], 0.95);
  }
  // embers and smoke drifting off
  if (Math.random() < dt * 2.2 * f) spark((tr.x + rand(-0.6, 0.6) * tr.r) * R.cell, (tr.y + rand(-0.6, 0.6) * tr.r) * R.cell, { vx: rand(-14, 14) * R.dpr, vy: -rand(8, 26) * R.dpr, wob: 10 * R.dpr, drag: 0.7, life: rand(1.5, 3), ch: pick(EMBER_CHARS), c: EMBER, a: 0.9, front: false });
  if (Math.random() < dt * 0.8 * f) spark(tr.x * R.cell, tr.y * R.cell, { vx: rand(4, 14) * R.dpr, vy: -rand(4, 12) * R.dpr, wob: 6 * R.dpr, drag: 0.85, life: rand(2.5, 4), ch: "oO°", c: SMOKE, a: 0.4, front: false });
  // the fire spreads to the neighbouring crowns
  if (!tr.spread && t - tr.at > 1.4) {
    tr.spread = true;
    for (const o of st.trees) {
      if (o === tr || o.at >= 0) continue;
      if (Math.hypot(o.x - tr.x, o.y - tr.y) < tr.r + o.r + 3 * u) o.at = t + rand(0.4, 2.2);
    }
  }
}

// the dragon scene's tree under a point, the crown on top first
function forestTreeAt(x, y) {
  const s = scenes.find((q) => q.id === "dragons" && !q.leaving && q.st && q.st.trees);
  if (!s) return null;
  const ci = x / R.cell;
  const cj = y / R.cell;
  for (let q = s.st.trees.length - 1; q >= 0; q--) {
    const tr = s.st.trees[q];
    if (Math.hypot(ci - tr.x, cj - tr.y) < tr.r * 0.95) return { tr, st: s.st };
  }
  return null;
}

const DAWN = [
  [255, 250, 206],
  [255, 208, 76],
  [240, 122, 30],
  [126, 40, 22],
];
// body, shadow, rim of each curtain of cloud, from the far one to the near one
const CUMULUS = [
  [[214, 104, 38], [122, 42, 26], [255, 232, 140]],
  [[160, 58, 32], [74, 24, 26], [255, 204, 100]],
  [[104, 34, 32], [44, 15, 26], [255, 162, 70]],
  [[62, 18, 26], [22, 8, 17], [240, 104, 46]],
  [[26, 8, 15], [5, 2, 5], [190, 52, 36]],
];

// a bank of heaped cloud, puff over puff, each lit on the side that faces the sun.
// The banks climb toward both sides, leaving a canyon down the middle
function cumulus(st, l, cx, cy, k, W, H) {
  const C = CUMULUS[l];
  const list = [];
  const top = (x) => {
    const ax = Math.abs(x);
    return [63, 70, 78, 87, 96][l] - [0.4, 0.66, 0.92, 1.1, 1.15][l] * Math.max(0, ax - [8, 15, 25, 37, 50][l]) + [10, 14, 17, 18, 16][l] * (vnoise(x * 0.055 + l * 9 + 30, l, 621) - 0.5);
  };
  const half = W / 2 / k + 8;
  for (let x = -half; x < half; x += 2.3) {
    const y0 = top(x);
    const n = 3 + ((Math.max(0, 104 - y0) / 7.4) | 0);
    for (let q = 0; q < n; q++) list.push([x + rand(-2.5, 2.5), y0 + q * 7 + rand(-2, 2), rand(3.6, 7) * (1 + l * 0.24), hash2(Math.round(x * 3), q, 622)]);
  }
  // the puffs nearest the sun go on last: only the outer edge of the bank burns
  const away = (p) => hypot2(p[0], p[1] - cy / k) + p[3] * 13;
  list.sort((p, q) => away(q) - away(p));
  for (const [x, y, r, h] of list) {
    const px = cx + x * k;
    const py = y * k;
    const R0 = r * k;
    const dx = cx - px;
    const dy = cy - py;
    const d = hypot2(dx, dy) || 1;
    const sx = dx / d;
    const sy = dy / d;
    const near = Math.exp(-sq(d / (62 * k)));
    for (let j = Math.max(0, Math.floor(py - R0 * 1.15)); j < Math.min(H, py + R0 * 1.15); j++) {
      for (let i = Math.max(0, Math.floor(px - R0 * 1.15)); i < Math.min(W, px + R0 * 1.15); i++) {
        const u = (i + 0.5 - px) / R0;
        const v = (j + 0.5 - py) / R0;
        const e = 0.8 + 0.36 * vnoise((i / k) * 0.42 + 60, (j / k) * 0.42 + 60, 623 + l);
        const q = hypot2(u, v) / e;
        if (q > 1) continue;
        const f = u * sx + v * sy; // toward the sun
        const n = vnoise((i / k) * 0.9 + 60, (j / k) * 0.55 + 60, 624);
        const deep = clamp(((j / k) - top((i - cx) / k)) / 26, 0, 1); // darker inside the bank
        const lit = clamp(0.36 + 0.8 * f * (0.55 + 0.45 * q) + (n - 0.5) * 0.55 + 0.3 * near - 0.42 * deep, 0, 1);
        mixInto(SEG_C, C[1], C[0], lit);
        if (h > 0.8) mixInto(SEG_C, SEG_C, SLATE_CLOUD, 0.34 * lit);
        // the burning edge
        if (q > 0.84 && f > 0.36) mixInto(SEG_C, SEG_C, C[2], clamp((f - 0.36) * 2, 0, 1) * (0.4 + 0.6 * near) * (1 - 0.6 * deep));
        lay(i, j, SEG_C, 1);
      }
    }
  }
}
const SLATE_CLOUD = [74, 64, 82];

const REEF_ROCK = [[4, 16, 30], [30, 66, 92], [120, 170, 170]];
const DEEP_ROCK = [[2, 8, 22], [14, 50, 92], [86, 170, 216]];
const FAR_ROCK = [[3, 16, 44], [8, 42, 92], [24, 92, 150]];
const CAVE_FAR = [[3, 14, 18], [14, 58, 58], [66, 146, 126]];
const TEMPLE = [[5, 16, 18], [54, 82, 72], [206, 208, 160]];
const MOSS_STONE = [[4, 26, 18], [34, 104, 48], [176, 226, 104]];
const CAVE_SUN = [226, 255, 210];
const LILY_DARK = [4, 26, 22];
const SAND = [[22, 34, 34], [122, 108, 70], [255, 226, 150]];
const GOLD_RAY = [236, 190, 84];
const GOLD_SUN = [255, 238, 170];
const WHITE_SAND = [[20, 66, 78], [124, 170, 158], [250, 250, 214]];
const ARCH = [[3, 18, 26], [30, 78, 84], [150, 190, 160]];
const SKY_WHITE = [226, 252, 255];
const HULL = [4, 22, 48];
const SHELF_SHADE = [4, 10, 20];

// a table coral: thin tiers on a short stalk, ribbed, dark underneath
function tableCoral(x, y, r, C) {
  seg(x, y, x + r * 0.1, y - r * 0.8, r * 0.16, r * 0.1, C[0], C[0], 1);
  for (let l = 0; l < 3; l++) {
    const w = r * (0.95 - l * 0.22);
    const cy = y - r * (0.42 + l * 0.3);
    const cx = x + r * (l === 1 ? 0.24 : l === 2 ? -0.08 : 0);
    for (let i = Math.floor(cx - w); i <= cx + w; i++) {
      const p = (i + 0.5 - cx) / w;
      if (p > 1 || p < -1) continue;
      const lift = r * 0.16 * p * p; // the rim turns up
      const t = Math.max(1, r * 0.13 * Math.sqrt(1 - p * p));
      const rib = i % 3 === 0 ? 0.62 : 1;
      for (let j = Math.floor(cy - t - lift); j <= cy + t - lift; j++) {
        const q = clamp((cy + t - lift - j) / (2 * t + 0.5), 0, 1);
        mixInto(SEG_C, C[0], C[1], q * q * rib);
        lay(i, j, SEG_C, 1);
      }
      if (hash2(i, l, 791) > 0.62) lay(i, Math.floor(cy - t - lift) - 1, C[1], 1);
      lay(i, Math.floor(cy + t - lift) + 1, SHELF_SHADE, 0.8);
    }
  }
}

const MEADOW_GOLD = [255, 206, 118];
const MEADOW_HI = [255, 244, 206];
const MEADOW_STEM0 = [10, 12, 22];
const MEADOW_STEM1 = [58, 92, 54];
const MEADOW_INK = [7, 4, 14];
const POPPY_HEART = [40, 8, 34];
// petal, petal with the light behind it, heart
const MEADOW_SETS = [
  [[206, 40, 58], [255, 128, 74], [60, 10, 30]],
  [[196, 78, 168], [255, 184, 214], [255, 206, 92]],
  [[104, 74, 206], [214, 178, 255], [255, 214, 120]],
  [[226, 206, 226], [255, 246, 222], [255, 190, 64]],
];

// a wild flower seen from the side, against the light. `l` is how much sun it gets
function wildFlower(kind, x, y, r, set, ph, l, a) {
  const [c, hi, heart] = set;
  const g = 0.35 + 0.65 * l;
  if (kind === 0) {
    // a poppy: a crumpled cup of silk that glows like a lamp
    for (let j = Math.floor(y - r * 1.05); j <= y + r * 0.8; j++) for (let i = Math.floor(x - r * 1.15); i <= x + r * 1.15; i++) {
      const dx = (i + 0.5 - x) / r;
      const dy = (j + 0.5 - y) / r;
      const adx = dx < 0 ? -dx : dx;
      const w = dy > 0.5 ? 0.62 * Math.sqrt(Math.max(0, 1 - sq((dy - 0.35) / 0.45))) : 1.08 * Math.pow(Math.max(0, 1 - sq((dy + 0.25) / 1.15)), 0.4);
      if (adx > w || dy < -0.72 + 0.16 * Math.cos(dx * 6.5 + ph) + 0.12 * dx * dx) continue;
      let t = clamp(0.42 - dy * 0.55 + 0.25 * (dx * Math.sign(LIT ? LIT.sun.x - x : 1)), 0, 1) * g;
      const fold = Math.abs(dx - 0.34 * Math.sin(ph) - dy * 0.22);
      if (fold < 0.09) t *= 0.45;
      if (Math.sin(dx * 15 + ph) > 0.55) t *= 0.82;
      if (dy > 0.28 && adx < 0.42) mixInto(SEG_C, c, POPPY_HEART, 0.75);
      else mixInto(SEG_C, c, hi, t);
      PEN(i, j, SEG_C, a);
    }
    return;
  }
  if (kind === 1) {
    // a cosmos, turned a little away
    bloom(x, y, r * 1.05, 8, ph, mixInto(BL_A, MEADOW_INK, c, 0.45 + 0.55 * g), mixInto(BL_B, c, hi, g), heart, a, 0.62);
    return;
  }
  if (kind === 2) {
    // a lupin: florets in whorls, pale at the tip
    for (let q = 0; q < 10; q++) {
      const p = q / 9;
      const w = r * 0.55 * (1 - p * 0.82);
      const yy = y + r * (0.9 - p * 3.4);
      for (let s = -1; s <= 1; s++) disc(x + s * w * 0.95, yy + (s ? r * 0.1 : 0), w * 0.5 + 0.3, r * 0.13 + 0.3, mixInto(BL_A, mixInto(BL_B, MEADOW_INK, c, 0.45 + 0.55 * g), hi, clamp(p * 0.8 + (s ? -0.1 : 0.3), 0, 1) * g), a);
    }
    return;
  }
  // an allium: a round firework of stars
  for (let q = 0; q < 46; q++) {
    const an = q * 2.39996 + ph;
    const d = r * 1.02 * Math.sqrt((q + 0.5) / 46);
    PEN(x + Math.cos(an) * d, y + Math.sin(an) * d * 0.95, mixInto(BL_A, c, hi, clamp(0.35 + 0.5 * hash2(q, 3, 9) - Math.sin(an) * 0.4, 0, 1) * g), a);
  }
}

// a plume of grass, its beard catching the sun
function beardedGrass(x, y, h, lean, l, a, c, hi) {
  blade(x, y, h, lean, 0.5 * R.u, c, c, a, 6);
  const tx = TIP.x;
  const ty = TIP.y;
  const d = lean < 0 ? -1 : 1;
  for (let q = 0; q < 9; q++) {
    const p = q / 9;
    const bx = tx + d * p * p * 4 * R.u;
    const by = ty - p * 5.5 * R.u + p * p * 3 * R.u;
    const n = (1.9 * Math.sin(Math.PI * (0.2 + 0.75 * p)) + 0.4) * R.u;
    seg(bx - n * 0.35, by + n * 0.5, bx + d * n * 0.6, by - n * 0.7, 0.45, 0.4, mixInto(BL_A, c, hi, l), hi, a * (0.45 + 0.55 * l));
  }
}

const POND_LIGHT = [196, 240, 206];
const POND_NET = [150, 226, 214];
const POND_SHADOW = [1, 6, 12];
const MAPLES = [
  [[120, 12, 24], [255, 82, 44]],
  [[140, 34, 14], [255, 146, 50]],
  [[96, 8, 34], [232, 44, 58]],
];

// a Japanese maple leaf: seven pointed fingers
const MAPLE_TIPS = [0, 0.62, -0.62, 1.24, -1.24, 1.98, -1.98];
const MAPLE_LEN = [1, 0.92, 0.92, 0.74, 0.74, 0.42, 0.42];
function mapleLeaf(x, y, r, ang, C, l, a) {
  for (let j = Math.floor(y - r); j <= y + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) {
    const dx = i + 0.5 - x;
    const dy = j + 0.5 - y;
    const d = hypot2(dx, dy) / r;
    if (d > 1) continue;
    const an = angleDiff(Math.atan2(dy, dx), ang);
    let on = d < 0.24;
    let rib = false;
    for (let q = 0; q < 7 && !on; q++) {
      const o = Math.abs(angleDiff(an, MAPLE_TIPS[q]));
      const s = d / MAPLE_LEN[q];
      if (s < 1 && o * d < 0.17 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.2 + s * 0.8)), 0.8)) {
        on = true;
        rib = o * d * r < 0.5 && s < 0.8;
      }
    }
    if (on) PEN(i, j, mixInto(SEG_C, C[0], C[1], clamp(l * (rib ? 1.25 : 0.8) + 0.3 * (hash2(i, j, 5) - 0.5) - (dx + dy) / r * 0.12, 0, 1)), a);
  }
}

// a lily pad lit from above: raised rim, radiating veins, a wet shine
function pondPad(x, y, r, notch, seed, C, l) {
  for (let j = Math.floor(y - r - 1); j <= y + r + 1; j++) for (let i = Math.floor(x - r - 1); i <= x + r + 1; i++) {
    const dx = i + 0.5 - x;
    const dy = j + 0.5 - y;
    const an = Math.atan2(dy, dx);
    const d = hypot2(dx, dy) / (r * (1 + 0.03 * Math.sin(an * 4 + seed) + 0.018 * Math.sin(an * 9 + seed)));
    const no = Math.abs(angleDiff(an, notch));
    if (d > 1 || (d > 0.08 && no < 0.3 * (1 - d * 0.35))) continue;
    const q = (((an - notch) / TAU) * 17 + 40) % 1;
    const vein = Math.abs(q - 0.5) < 0.5 / (d * r + 0.6) * 0.62 && d > 0.12;
    const n = vnoise((i / R.u) * 0.33 + 20, (j / R.u) * 0.33 + 20, seed & 255);
    let t = 0.34 - (dx + dy * 1.2) / (r * 3.4) + 0.42 * (n - 0.5) + 0.12 * Math.sin((q - 0.25) * TAU);
    if (vein) t += 0.2;
    if (d > 1 - 1.3 / r) t += dx + dy < 0 ? 0.45 : -0.2;
    mixInto(SEG_C, C[0], C[1], clamp(t * l, 0, 1));
    if (n > 0.76 && d < 0.8) mixInto(SEG_C, SEG_C, C[2], (n - 0.76) * 2.6 * l);
    lay(i, j, SEG_C, 1);
  }
}
const PAD_TONES = [
  [[6, 34, 30], [86, 168, 82], [220, 244, 190]],
  [[8, 40, 40], [58, 146, 104], [200, 246, 214]],
  [[40, 26, 26], [150, 112, 62], [240, 214, 160]],
];

// a water lily: pointed petals in four rows, light gathering in the cup
function waterLily(x, y, r, ang, C) {
  for (let k = 0; k < 4; k++) {
    const rr = r * (1 - k * 0.2);
    const n = 9 - k;
    for (let q = 0; q < n; q++) {
      const a = ang + ((q + (k & 1) * 0.5) / n) * TAU;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const s = clamp(0.6 - (ca + sa) * 0.3, 0.25, 1); // the side toward the light
      const m = mix(C[0], C[1], clamp(0.12 + k * 0.24 + s * 0.25, 0, 1));
      seg(x + ca * rr * 0.15, y + sa * rr * 0.15, x + ca * rr * 0.6, y + sa * rr * 0.6, rr * 0.1, rr * 0.2, mix(C[0], POND_SHADOW, 0.35), m, 1);
      seg(x + ca * rr * 0.6, y + sa * rr * 0.6, x + ca * rr, y + sa * rr, rr * 0.2, 0.3, m, mix(m, C[1], s), 1);
    }
  }
  disc(x, y, r * 0.2, r * 0.2, C[2], 1, WHITE);
}

const ABYSS_VIOLET = [104, 90, 236];
const ABYSS_HI = [196, 214, 255];
const ABYSS_ROCK = [[4, 5, 18], [30, 26, 84], [120, 110, 226]];
const ABYSS_INK = [2, 2, 10];

// a sea pen: a glowing quill planted in the sand, swaying
function seaPen(p, t) {
  const k = p.s;
  const n = 15;
  let px = p.x;
  let py = p.y;
  const pulse = 0.5 + 0.5 * Math.sin(t * 0.8 + p.ph);
  for (let q = 1; q <= n; q++) {
    const s = q / n;
    const x = p.x + Math.sin(t * 0.5 + p.ph + s * 1.6) * 2.6 * k * s * s;
    const y = p.y - s * p.h * k;
    // a wave of light climbs it
    const g = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.cos(s * 5 - t * 1.5 + p.ph), 3);
    seg(px, py, x, y, 0.4 * k, 0.4 * k, mixInto(BL_A, ABYSS_INK, p.c, 0.45), mixInto(BL_B, ABYSS_INK, p.c, 0.6), 1);
    if (q > 2) {
      const L = 2.5 * k * Math.pow(Math.sin(Math.PI * Math.min(1, (s - 0.12) * 1.06)), 0.7);
      for (let d = -1; d <= 1; d += 2) {
        seg(x, y, x + d * L, y - L * 0.95, 0.5 * k, 0.4, mixInto(BL_A, ABYSS_INK, p.c, 0.2 + 0.45 * g), mixInto(BL_B, mixInto(LW_A, ABYSS_INK, p.c, 0.45 + 0.55 * g), WHITE, 0.6 * g * g), 1);
      }
    }
    px = x;
    py = y;
  }
  halo(p.x, p.y - 8 * k, 12 * k, p.c, 0.12 + 0.08 * pulse);
}

// a tube anemone: a fountain of threads, each with a bright tip
function tubeAnemone(p, t) {
  const k = p.s;
  seg(p.x, p.y + 2 * k, p.x, p.y - 3 * k, 0.9 * k, 0.7 * k, ABYSS_INK, mixInto(BL_A, ABYSS_INK, p.c, 0.35), 1);
  for (let q = 0; q < 13; q++) {
    const f = (q - 6) / 6;
    const w = Math.sin(t * 0.7 + p.ph + q * 0.9) * 1.1;
    const mx = p.x + (f * 3.4 + w * 0.4) * k;
    const my = p.y - (7.5 - 2.2 * f * f) * k;
    const ex = p.x + (f * 7 + w) * k;
    const ey = p.y - (6.4 - 5.4 * Math.abs(f) + 1.4 * Math.cos(q * 2.4)) * k;
    seg(p.x, p.y - 3 * k, mx, my, 0.4, 0.4, mixInto(BL_A, ABYSS_INK, p.c, 0.35), mixInto(BL_B, ABYSS_INK, p.c, 0.75), 1);
    seg(mx, my, ex, ey, 0.4, 0.35, mixInto(BL_A, ABYSS_INK, p.c, 0.75), p.c, 0.9);
    paint(ex, ey, WHITE, 0.45 + 0.45 * Math.sin(t * 1.3 + q * 1.7 + p.ph));
  }
  halo(p.x, p.y - 5 * k, 11 * k, p.c, 0.16 + 0.06 * Math.sin(t * 0.8 + p.ph));
}

const MARSH_GOLD = [255, 178, 92];
const MARSH_HI = [255, 236, 190];
const MARSH_MIST = [104, 196, 184];
const MARSH_WARM = [255, 190, 130];
const REED_DARK = [6, 26, 26];
const REED_GREEN = [70, 140, 92];
const TAIL_LO = [40, 20, 14];
const TAIL_HI = [206, 118, 56];

// a cattail or a plain reed; `l` how much of the sunrise comes through it
function reed(r, x, H, lean, l, a) {
  blade(x, H + 1, r.h, lean, r.w, REED_DARK, mixInto(LW_A, REED_GREEN, MARSH_GOLD, l), a, 6);
  if (!r.tail) return;
  const tx = TIP.x;
  const ty = TIP.y;
  const q = lean * 0.06;
  const u = R.u;
  seg(tx, ty, tx + q, ty - 6.5 * u, 1.05 * u, 1.05 * u, TAIL_LO, TAIL_LO, a);
  disc(tx + q, ty - 6.6 * u, 0.9 * u, 1.3 * u, TAIL_LO, a);
  const s = LIT && LIT.sun.x > tx ? 0.5 : -0.5;
  seg(tx + s * u, ty - 0.3 * u, tx + q + s * u, ty - 6.2 * u, 0.5 * u, 0.5 * u, mixInto(LW_A, TAIL_LO, TAIL_HI, 0.4 + 0.6 * l), mixInto(LW_A, TAIL_LO, TAIL_HI, 0.4 + 0.6 * l), a);
  seg(tx + q, ty - 6.5 * u, tx + q * 1.5, ty - 9.5 * u, 0.4, 0.4, REED_GREEN, MARSH_GOLD, a);
}

const LILY_PINK = [232, 120, 160];
const JUNGLE_MOON = [150, 226, 206];
const JUNGLE_HI = [226, 255, 236];
const JUNGLE_INK = [2, 8, 10];

// a giant Amazonian water lily: a tray as wide as a table, its rim turned up,
// ribs branching to the edge
function victoria(x, y, r, notch, seed, l) {
  for (let j = Math.floor(y - r - 2); j <= y + r + 2; j++) for (let i = Math.floor(x - r - 2); i <= x + r + 2; i++) {
    const dx = i + 0.5 - x;
    const dy = j + 0.5 - y;
    const an = Math.atan2(dy, dx);
    const d = hypot2(dx, dy) / (r * (1 + 0.012 * Math.sin(an * 7 + seed)));
    if (d > 1.03) continue;
    const no = Math.abs(angleDiff(an, notch));
    if (d > 0.3 && no < 0.035 / d) continue;
    const s = -(dx * 0.6 + dy * 0.8) / r; // toward the moon
    const rim = 2.1 * R.u / r;
    if (d > 1 - rim) {
      // the rim: rosy outside, catching light on the far side, throwing shade inside
      const q = (d - (1 - rim)) / rim;
      const lit = clamp(0.35 + (q > 0.45 ? 0.6 : -0.6) * -s + 0.1, 0, 1);
      lay(i, j, mixInto(SEG_C, q > 0.45 ? [70, 18, 44] : [10, 40, 32], q > 0.45 ? [236, 122, 134] : [130, 214, 120], lit * l), 1);
      continue;
    }
    const n = vnoise((i / R.u) * 0.22 + 20, (j / R.u) * 0.22 + 20, seed & 255);
    let t = 0.3 + 0.2 * s + 0.35 * (n - 0.5);
    // ribs fork twice on their way out
    const N = d < 0.34 ? 9 : d < 0.66 ? 18 : 36;
    const q = ((an - notch) / TAU) * N + 60;
    const off = Math.abs((q % 1) - 0.5) * (TAU / N) * d * r;
    if (off < 0.62 && d > 0.06) t += 0.26;
    const ring = Math.abs(((d * r) / (3.4 * R.u)) % 1 - 0.5);
    if (ring < 0.09 && (N < 36 || (q | 0) & 1)) t += 0.13;
    if (d > 1 - rim * 1.8 && s < 0) t += -s * 0.1;
    else if (d > 1 - rim * 1.9) t -= 0.14;
    mixInto(SEG_C, [5, 32, 26], [112, 206, 96], clamp(t * l, 0, 1));
    lay(i, j, SEG_C, 1);
    if (n > 0.8) lum(i, j, JUNGLE_HI, (n - 0.8) * 1.3 * l);
  }
}

// one big jungle leaf with cuts and ribs, seen against the light
function monstera(x, y, len, ang, C, l) {
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  for (let j = Math.floor(y - len); j <= y + len; j++) for (let i = Math.floor(x - len); i <= x + len; i++) {
    const dx = i + 0.5 - x;
    const dy = j + 0.5 - y;
    const p = (dx * ca + dy * sa) / len;
    if (p < 0 || p > 1) continue;
    const q = (-dx * sa + dy * ca) / len;
    const aq = Math.abs(q);
    const w = 0.42 * Math.pow(Math.sin(Math.PI * Math.pow(p, 0.62)), 0.8);
    if (aq > w) continue;
    const s = (p * 7.5 - aq * 5.2 + 40) % 1;
    if (aq > w * 0.42 && s < 0.2) continue; // the slits
    const rib = aq * len < 0.8 || Math.abs(s - 0.62) < 0.09;
    const edge = aq > w - 1.2 / len || (aq > w * 0.42 && s < 0.3);
    lay(i, j, mixInto(SEG_C, C[0], C[1], clamp((rib ? 0.42 : 0.12) + (edge ? 0.5 : 0) + (q < 0 ? 0.16 : 0), 0, 1) * l), 1);
  }
}

const SNOW = [236, 240, 252];
const SNOW_SHADE = [92, 108, 172];
const PINE_LO = [6, 22, 34];
const PINE_HI = [48, 112, 104];
const SUN_RED = [255, 96, 60];
const SUN_HI = [255, 206, 160];
const DUSK_BLUE = [96, 110, 190];

// the long flat clouds of old Japanese screens, with rounded ends
function screenCloud(x, y, w, h, c, edge, a) {
  for (let q = 0; q < 4; q++) {
    const ww = w * [1, 0.6, 0.7, 0.36][q];
    const cx = x + w * [0, -0.46, 0.4, 0.7][q];
    const cy = y + h * [0, 1.15, -1.15, 2.1][q];
    for (let j = Math.floor(cy - h); j <= cy + h; j++) for (let i = Math.floor(cx - ww - h); i <= cx + ww + h; i++) {
      const dx = Math.max(0, Math.abs(i + 0.5 - cx) - ww);
      const dy = j + 0.5 - cy;
      const d = hypot2(dx, dy) / h;
      if (d > 1) continue;
      const top = dy < 0 && d > 1 - 1.1 / h;
      lay(i, j, top ? edge : mixInto(SEG_C, c, edge, 0.35 * clamp(-dy / h, 0, 1)), a * (top ? 1 : 0.86 - 0.5 * clamp(dy / h, 0, 1)));
    }
  }
}

// a pad of pine needles under fresh snow
function snowPine(x, y, r, l) {
  for (let q = 0; q < 26; q++) {
    const a = Math.PI + (q / 25) * Math.PI + 0.3 * (hash2(q, x | 0, 3) - 0.5);
    const len = r * (0.7 + 0.4 * hash2(q, y | 0, 4));
    seg(x + Math.cos(a) * r * 0.15, y, x + Math.cos(a) * len * 1.15, y + Math.sin(a) * len * 0.62, 0.55, 0.35, PINE_LO, mixInto(BL_A, PINE_LO, PINE_HI, l * (0.4 + 0.6 * hash2(q, 7, 5))), 1);
  }
  for (let i = Math.floor(x - r); i <= x + r; i++) {
    const p = (i + 0.5 - x) / r;
    const top = y - r * 0.62 * Math.sqrt(Math.max(0, 1 - p * p));
    const th = r * (0.2 + 0.16 * vnoise(i * 0.35 + 50, y * 0.1, 7)) * Math.sqrt(Math.max(0, 1 - p * p * p * p));
    for (let j = Math.floor(top - th * 0.6); j <= top + th; j++) lay(i, j, mixInto(SEG_C, SNOW, SNOW_SHADE, clamp((j - top) / th * 0.8 + 0.28 - p * 0.3, 0, 1)), 1);
  }
}

const RUNE = [60, 170, 255];
const RUNE_HI = [206, 246, 255];
const WOOD_SHADE = [0, 3, 8];
const MOON_FOG = [104, 150, 196];

const GORE_RAY = [176, 18, 26];
const GORE_RAY_HI = [255, 84, 56];
const GORE_AIR = [104, 12, 26];

const FALLS_SUN = [226, 255, 176];
const FALLS_HI = [255, 255, 226];
const FALLS_WATER = [150, 226, 230];
const FALLS_FOAM = [240, 255, 255];
const FALLS_ROCK = [[4, 18, 20], [26, 70, 58], [150, 190, 110]];
const FALLS_FAR = [[10, 44, 48], [34, 104, 92], [140, 206, 150]];
const RAINBOW = [[255, 90, 90], [255, 170, 70], [255, 240, 110], [100, 240, 140], [90, 180, 255], [170, 120, 255]];

// a palm or fern frond arching out of the shade
function frond(x, y, len, ang, bend, C, l) {
  let px = x;
  let py = y;
  const n = Math.ceil(len / 1.6);
  for (let q = 1; q <= n; q++) {
    const p = q / n;
    const a = ang + bend * p * p;
    const nx = px + Math.cos(a) * (len / n);
    const ny = py + Math.sin(a) * (len / n);
    seg(px, py, nx, ny, 0.6, 0.5, C[0], mixInto(BL_A, C[0], C[1], 0.4 * l), 1);
    const w = len * 0.3 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.1 + p * 0.88)), 0.8);
    for (const s of [-1, 1]) {
      const b = a + s * (1.15 - 0.35 * p);
      const up = Math.sin(b) < 0 ? 1 : 0.45;
      seg(nx, ny, nx + Math.cos(b) * w, ny + Math.sin(b) * w + w * 0.18, 0.62, 0.35, mixInto(BL_A, C[0], C[1], 0.25 * up * l), mixInto(BL_B, C[0], C[1], up * l * (0.55 + 0.45 * ((q * 7) % 3) / 2)), 1);
    }
    px = nx;
    py = ny;
  }
}

// a lobster-claw: red bracts in a zigzag, edged with gold
function heliconia(x, y, s, d, l) {
  seg(x - d * 1.5 * s, y + 17 * s, x, y + 5 * s, 0.5 * s, 0.45 * s, [8, 40, 28], [44, 120, 60], 1);
  for (let q = 0; q < 6; q++) {
    const by = y + (5 - q * 2.5) * s;
    const bx = x + d * q * 0.28 * s;
    const k = q & 1 ? 1 : -1;
    const L = (5.6 - q * 0.62) * s;
    for (let m = 0; m <= 8; m++) {
      const p = m / 8;
      const cx = bx + k * L * p;
      const cy = by - L * 0.42 * p * p - 0.4 * s;
      const w = 1.15 * s * Math.pow(1 - p, 0.6);
      seg(cx, cy - w, cx, cy + w * 0.7, 0.55, 0.55, mixInto(BL_A, [255, 88, 40], [255, 214, 90], clamp(p * 1.2 - 0.1, 0, 1) * l), mixInto(BL_B, [120, 10, 34], [230, 36, 50], 0.35 + 0.65 * l), 1);
    }
  }
}

// a hibiscus: five wide ruffled petals and a long golden pistil
function hibiscus(x, y, r, an, set, l) {
  for (let j = Math.floor(y - r); j <= y + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) {
    const dx = i + 0.5 - x;
    const dy = (j + 0.5 - y) / 0.9;
    const d = hypot2(dx, dy) / r;
    if (d > 1) continue;
    const a = Math.atan2(dy, dx) - an;
    const p = angleDiff(a, (Math.round((a / TAU) * 5) / 5) * TAU);
    const edge = 0.76 + 0.2 * Math.cos(p * 2.4) + 0.045 * Math.sin(a * 17);
    if (d > edge) continue;
    let t = clamp(0.15 + d * 0.75 - dy / r * 0.25, 0, 1) * l;
    if (Math.abs(p) > 0.56 - 0.06 * d) t *= 0.35;
    if (Math.abs(Math.sin(p * 9)) < 0.18) t *= 0.75;
    if (d < 0.24) lay(i, j, mixInto(SEG_C, set[2], set[0], d * 3), 1);
    else lay(i, j, mixInto(SEG_C, set[0], set[1], t), 1);
  }
  const px = x + Math.cos(an + 0.5) * r * 0.75;
  const py = y + Math.sin(an + 0.5) * r * 0.75;
  seg(x, y, px, py, 0.45, 0.4, [255, 200, 90], [255, 236, 150], 1);
  for (let q = 0; q < 6; q++) lay(px + rand(-1.4, 1.4), py + rand(-1.4, 1.4), [255, 240, 140], 1);
}

const q8 = (x, y) => (hash2(Math.floor(x * 9), Math.floor(y * 9), 5) * 255) | 0;

// the crown of a tree on a slope: rounded masses of leaves, bright on top
function foliage(x, y, r, C, l, seed) {
  for (let j = Math.floor(y - r); j <= y + r * 0.9; j++) for (let i = Math.floor(x - r * 1.35); i <= x + r * 1.35; i++) {
    const dx = (i + 0.5 - x) / (r * 1.3);
    const dy = (j + 0.5 - y) / r;
    const w = worley(dx * 2.6 + 40, dy * 2.4 + 40, seed);
    const d = hypot2(dx, dy) + (w.a - 0.35) * 0.42;
    if (d > 0.95) continue;
    const t = clamp(0.46 - dy * 0.42 - dx * 0.16 + (w.y * 0.9 + w.x * 0.35) * 0.75 + 0.3 * (hash2(i, j, seed) - 0.5) - (d > 0.8 ? 0.15 : 0), 0, 1) * l * 1.35;
    lay(i, j, t < 0.5 ? mixInto(SEG_C, C[0], C[1], t * 2) : mixInto(SEG_C, C[1], C[2], Math.min(1, t * 2 - 1)), 1);
  }
}

const POLAR_RAY = [96, 206, 232];
const POLAR_HI = [226, 255, 252];
const POLAR_ROCK = [[3, 12, 26], [18, 54, 84], [110, 176, 196]];
const PENGUIN_BACK = [10, 18, 34];
const PENGUIN_BELLY = [236, 244, 246];
const PENGUIN_GOLD = [255, 196, 84];

// an emperor penguin flying under water, a string of silver bubbles behind it
function penguin(x, y, a, s, t, ph) {
  const c = Math.cos(a);
  const n = Math.sin(a);
  const f = c < 0 ? -1 : 1; // belly down
  const at = (u, v) => [x + (u * c - v * f * n) * s, y + (u * n + v * f * c) * s];
  for (let q = 0; q < 13; q++) {
    const u = -3 + q * 0.5;
    const w = 1.15 * Math.pow(Math.max(0, 1 - sq((u + 0.1) / 3.1)), 0.6);
    const [x0, y0] = at(u, -w * 0.6);
    const [x1, y1] = at(u, w * 0.62);
    paint(x0, y0, PENGUIN_BACK, 1);
    seg(x0, y0, x1, y1, 0.42 * s, 0.42 * s, u > 2 ? PENGUIN_BACK : mixInto(BL_A, PENGUIN_BACK, PENGUIN_BELLY, 0.1), u > 1.9 ? PENGUIN_BACK : PENGUIN_BELLY, 1);
  }
  const g = at(1.8, 0.35);
  paint(g[0], g[1], PENGUIN_GOLD, 1);
  const b0 = at(2.9, 0);
  const b1 = at(3.9, 0.2);
  seg(b0[0], b0[1], b1[0], b1[1], 0.4, 0.35, PENGUIN_GOLD, PENGUIN_BACK, 1);
  const fl = 1.5 * Math.sin(t * 7 + ph);
  const w0 = at(0.9, -0.2);
  const w1 = at(-1.2, -0.4 + fl);
  seg(w0[0], w0[1], w1[0], w1[1], 0.5 * s, 0.35, PENGUIN_BACK, [40, 60, 88], 1);
  for (let q = 1; q < 13; q++) {
    const p = at(-3.2 - q * 1.15, 0.5 * Math.sin(q * 1.7 + ph) * (0.3 + q * 0.07));
    paint(p[0], p[1] - q * q * 0.03 * s, POLAR_HI, 0.62 * (1 - q / 13));
  }
}

const FAR_WHALE = [10, 62, 104];
const WOOD_MOON = [120, 186, 226];
const WOOD_HI = [214, 240, 255];
const WOOD_BARK = [[3, 8, 14], [20, 44, 56], [126, 170, 176]];
const WOOD_FAR = [[6, 24, 36], [20, 62, 78], [92, 156, 172]];
const WOOD_GLOW = [206, 255, 110];
const WOOD_AMBER = [255, 206, 96];

const SCENES = {
  // the last hour of a summer day: wild flowers against the light, a lone tree on
  // the hill with the sun behind it, pollen in the air
  butterflies: {
    init(st) {
      const W = st.cols;
      const H = st.rows;
      const u = R.u;
      const k = (st.k = H / 100);
      const kx = Math.min(k, W / 150);
      const X = (x) => W * 0.5 + x * kx;
      sunInit(st, X(33), 60 * k, 74 * k, 9, 811, true);
      starfield(st, 0.35, 0.8);
      bake(st, () => {
        MASK = st.mask;
        const sx = st.sun.x;
        const sy = st.sun.y;
        halo(sx, sy, 128 * k, [96, 26, 104], 0.75, 0.82);
        halo(sx, sy, 84 * k, [214, 78, 62], 0.72, 0.72);
        halo(sx, sy, 46 * k, [255, 176, 88], 0.85, 0.8);
        // long clouds lit from underneath
        for (let j = 0; j < H * 0.66; j++) for (let i = 0; i < W; i++) {
          const y = j / k;
          const n = 0.6 * vnoise(((i - sx) / k) * 0.022 + 40, y * 0.13 + 40, 813) + 0.4 * vnoise(((i - sx) / k) * 0.07 + 40, y * 0.36 + 40, 814);
          const v = smooth(0.52, 0.8, n) * smooth(8, 26, y);
          if (v < 0.02) continue;
          const d = hypot2((i - sx) / k, (y - 60) * 1.3);
          const e = smooth(0.52, 0.6, n) - smooth(0.6, 0.74, n);
          lum(i, j, d < 50 ? [255, 150, 92] : [150, 52, 110], v * 0.5 * Math.exp(-sq(d / 82)));
          lum(i, j, [255, 206, 150], Math.max(0, e) * 0.5 * Math.exp(-sq(d / 58)));
        }
        // hills one behind the other, dissolving in golden haze
        for (let l = 0; l < 3; l++) {
          SOLID = 30 + l * 45;
          const r = crest(W, (71 + l * 7) * k, (12 - l * 2) * k, 0.016 + l * 0.009, 815 + l);
          // woods along the ridges
          if (l) for (let i = 0; i < W; i++) {
            const x = (i - sx) / k;
            const wood = smooth(0.42, 0.62, vnoise(x * 0.045 + 40, l, 821)) * smooth(9, 22, Math.abs(x - 4));
            r[i] -= wood * (1.2 + 3.2 * Math.pow(vnoise(x * 0.42 + 80, l, 822), 0.8) + 0.9 * vnoise(x * 1.5 + 80, l, 823)) * k;
          }
          for (let i = 0; i < W; i++) for (let j = Math.max(0, Math.floor(r[i])); j < H; j++) {
            const dd = (j - r[i]) / k;
            haze(st, i, j, [[74, 28, 86], [48, 20, 66], [26, 14, 46]][l], [[255, 150, 84], [226, 104, 70], [150, 66, 64]][l], 0.95 - l * 0.12, (62 - l * 6) * k);
            const f = Math.exp(-dd * (0.07 + l * 0.02)) + (l < 2 ? 0.22 : 0.1);
            lay(i, j, [HAZE[0] * f, HAZE[1] * f, HAZE[2] * f], 1);
            if (dd < 0.8) lum(i, j, MEADOW_GOLD, 0.5 * Math.exp(-sq((i - sx) / (52 * k))));
          }
        }
        // the lone oak, holes in its crown burning with light
        SOLID = 170;
        const tx = X(37);
        const ty = 79 * k;
        const wood = [20, 8, 26];
        const limb = (x, y, an, len, w, d) => {
          const x1 = x + Math.sin(an) * len;
          const y1 = y - Math.cos(an) * len;
          seg(x, y, x1, y1, w, w * 0.72, wood, wood, 1);
          if (d < 1) return tips.push([x1, y1]);
          limb(x1, y1, an - rand(0.25, 0.7), len * rand(0.66, 0.86), w * 0.68, d - 1);
          limb(x1, y1, an + rand(0.25, 0.7), len * rand(0.66, 0.86), w * 0.68, d - 1);
          if (d > 1 && Math.random() < 0.6) limb(x1, y1, an + rand(-0.3, 0.3), len * 0.7, w * 0.6, d - 1);
        };
        const tips = [];
        for (const s of [-1, 1]) seg(tx + s * 3.4 * k, ty + 1.5 * k, tx, ty - 5 * k, 0.5 * k, 1.1 * k, wood, wood, 1);
        limb(tx, ty, -0.05, 10 * k, 1.5 * k, 4);
        for (const [x, y] of tips) for (let q = 0; q < 6; q++) {
          const px = x + rand(-3.4, 3.4) * k;
          const py = y + rand(-2.6, 2) * k;
          const r = rand(0.6, 1.7) * k;
          for (let j = Math.floor(py - r); j <= py + r; j++) for (let i = Math.floor(px - r * 1.2); i <= px + r * 1.2; i++) {
            const d = hypot2((i + 0.5 - px) / (r * 1.2), (j + 0.5 - py) / r);
            if (d > 1 || hash2(i, j, 817) < d * 0.5) continue;
            const s = hypot2(i - sx, j - sy) / k;
            const lit = clamp(hash2(i, j, 818) * 1.5 - 0.55, 0, 1) * Math.exp(-sq(s / 21));
            lay(i, j, mixInto(SEG_C, [30, 12, 30], [255, 168, 78], lit), 1);
          }
        }
        // the meadow itself: thousands of heads, smaller and denser with distance
        for (let q = 0; q < 900; q++) {
          const p = Math.pow(q / 900, 0.8);
          const y = (83 + 19 * p) * k;
          const x = rand(0, W);
          const n = vnoise((x / k) * 0.045 + 9, p * 3 + 9, 819);
          const set = MEADOW_SETS[clamp(Math.floor(n * 5.2 - 0.6), 0, 3)];
          const l = Math.exp(-sq((x - sx) / (46 * k)));
          const c = mix(mix(set[0], [16, 6, 30], 0.5 + 0.28 * p), set[1], l * (0.75 - 0.45 * p));
          const r = (0.35 + 0.75 * p) * k;
          seg(x, y, x, y + (1 + 3 * p) * k, 0.4, 0.4, [24, 20, 38], [8, 8, 18], 0.8);
          disc(x, y, Math.max(0.6, r), Math.max(0.6, r * 0.8), c, 1);
        }
        SOLID = 0;
        MASK = null;
      });
      const F = (n, y0, y1, r0, r1, where) => {
        const l = [];
        for (let q = 0; q < n; q++) {
          const kind = pick([0, 0, 1, 1, 2, 3]);
          l.push({ x: where(q / n) * W, h: rand(y0, y1) * k, r: rand(r0, r1) * k * (kind === 2 ? 0.8 : 1), kind, set: MEADOW_SETS[kind === 0 ? 0 : kind === 1 ? pick([1, 3, 1]) : kind === 2 ? 2 : pick([1, 2])], ph: rand(0, TAU), lean: rand(-4, 4) * k });
        }
        return l.sort((a, b) => b.h - a.h);
      };
      const n = Math.round((W / k) / 7);
      st.mid = F(n, 9, 30, 1.9, 3.3, (q) => clamp(q + rand(-0.03, 0.03), 0, 1));
      st.near = F(5, 30, 46, 3.8, 5, (q) => (q < 0.5 ? rand(-0.02, 0.1) : rand(0.88, 1.01)));
      st.grass = [];
      for (let q = 0; q < (W / u) * 0.9; q++) st.grass.push({ x: rand(0, W), h: rand(4, 15) * k, ph: rand(0, TAU), w: rand(0.35, 0.6) * u });
      st.plumes = [];
      for (let q = 0; q < 15; q++) st.plumes.push({ x: rand(0, W), h: rand(16, 34) * k, ph: rand(0, TAU), s: Math.random() < 0.5 ? -1 : 1 });
      st.dust = dust(st, 260);
    },
    under(st, t, dt) {
      sunTick(st, t);
      drawBase(st);
      twinkle(st, t);
      const k = st.k;
      const H = st.rows;
      sunRays(st, t, MEADOW_GOLD, MEADOW_HI, 0.5);
      const pulse = 1 + 0.05 * Math.sin(t * 0.8);
      halo(st.sun.x, st.sun.y, 11 * k * pulse, MEADOW_HI, 0.75);
      for (const g of st.plumes) {
        const l = Math.exp(-sq((g.x - st.sun.x) / (54 * k)));
        beardedGrass(g.x, H + 1, g.h, g.s * g.h * 0.16 + Math.sin(t * 0.7 + g.ph + g.x * 0.02) * g.h * 0.09, l, 1, MEADOW_STEM0, MEADOW_GOLD);
      }
      for (const f of st.mid) {
        const l = Math.exp(-sq((f.x - st.sun.x) / (62 * k)));
        const lean = f.lean + Math.sin(t * 0.75 + f.ph + f.x * 0.02) * f.h * 0.09;
        blade(f.x, H + 1, f.h, lean, 0.42 * R.u, MEADOW_STEM0, mixInto(LW_A, MEADOW_STEM1, MEADOW_GOLD, l * 0.7), 1);
        wildFlower(f.kind, TIP.x, TIP.y, f.r, f.set, f.ph, 0.25 + 0.75 * l, 1);
      }
      for (const g of st.grass) {
        const l = Math.exp(-sq((g.x - st.sun.x) / (50 * k)));
        blade(g.x, H + 1, g.h, Math.sin(t * 0.9 + g.x * 0.03 + g.ph * 0.4) * g.h * 0.28, g.w, MEADOW_INK, mixInto(LW_A, MEADOW_STEM1, MEADOW_GOLD, l), 1, 3);
      }
      drawDust(st, st.dust, t, dt, MEADOW_HI);
    },
    over(st, t) {
      sunRays(st, t, MEADOW_GOLD, MEADOW_HI, 0.13, true);
      for (const f of st.near) {
        const lean = f.lean + Math.sin(t * 0.6 + f.ph) * f.h * 0.07;
        blade(f.x, st.rows + 1, f.h, lean, 0.8 * R.u, MEADOW_INK, MEADOW_STEM0, 1, 7);
        wildFlower(f.kind > 1 ? 1 : f.kind, TIP.x, TIP.y, f.r, f.set, f.ph, 0.16, 1);
      }
    },
  },

  // an old garden pond in autumn, looked at from the bank: sun sifting through a
  // maple onto the pebbles, koi sliding under the lily pads with their shadows
  koi: {
    init(st) {
      const W = st.cols;
      const H = st.rows;
      const u = R.u;
      const k = (st.k = H / 100);
      const kx = Math.min(k, W / 150);
      const X = (x) => W * 0.5 + x * kx;
      bake(st, () => {
        // the bed: rounded pebbles seen through dark clear water
        for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
          const x = (i - W * 0.5) / kx;
          const y = j / k;
          const big = vnoise(x * 0.05 + 30, y * 0.05 + 30, 831);
          const s = big > 0.6 ? 0.15 : 0.24;
          const w = worley(x * s + 60, y * s * 1.12 + 60, 833);
          const id = w.id;
          const edge = clamp((w.b - w.a) * 3.2, 0, 1);
          const lit = clamp(0.55 + (w.x + w.y) * 0.75, 0, 1) * edge;
          const c = id < 0.42 ? [58, 84, 96] : id < 0.68 ? [40, 92, 92] : id < 0.86 ? [104, 100, 88] : [126, 82, 62];
          const depth = 0.18 + 0.55 * Math.exp(-sq((x + 6) / 56) - sq((y - 46) / 40)) - 0.1 * (vnoise(x * 0.03 + 9, y * 0.03 + 9, 835) - 0.3);
          const f = Math.max(0, depth) * (0.18 + 0.82 * lit) * (0.8 + 0.4 * hash2(Math.floor(id * 999), 3, 7));
          lay(i, j, [c[0] * f * 0.72 + 1, c[1] * f + 3 * depth, c[2] * f * 1.06 + 7 * depth], 1);
        }
        st.bed = LAYER;
      });
      const pads = (st.pads = []);
      const put = (x, y, r) => pads.push({ x: X(x), y: y * k, r: r * k, notch: rand(0, TAU), seed: (Math.random() * 1e6) | 0, c: PAD_TONES[Math.random() < 0.14 ? 2 : (Math.random() * 2) | 0] });
      const half = W / kx / 2;
      // rafts of pads: a big one on the lower right, a smaller one up on the left
      for (const [cx, cy, n, sp, r0, r1] of [[half - 16, 80, 15, 27, 5, 11], [-half + 14, 14, 9, 22, 4, 9], [-half + 24, 96, 5, 17, 4, 8]]) {
        for (let q = 0, tries = 0; q < n && tries < 300; tries++) {
          const r = rand(r0, r1);
          const a = rand(0, TAU);
          const d = sp * Math.sqrt(Math.random());
          const x = cx + Math.cos(a) * d * 1.25;
          const y = cy + Math.sin(a) * d * 0.8;
          if (pads.some((p) => Math.hypot(p.x - X(x), p.y - y * k) < (p.r + r * k) * 0.93)) continue;
          put(x, y, r);
          q++;
        }
      }
      bakeTop(st, () => {
        const lily = [[[206, 74, 126], [255, 226, 236], [255, 208, 84]], [[190, 176, 206], [255, 252, 246], [255, 206, 84]]];
        for (const p of pads) {
          const l = 0.75 + 0.45 * Math.exp(-sq((p.x - X(-4)) / (70 * k)));
          pondPad(p.x, p.y, p.r, p.notch, p.seed, p.c, l);
        }
        const big = pads.slice().sort((a, b) => b.r - a.r).slice(0, 5);
        for (const [q, p] of big.entries()) waterLily(p.x - Math.cos(p.notch) * p.r * 0.35, p.y - Math.sin(p.notch) * p.r * 0.35, rand(4.2, 5.8) * k, rand(0, TAU), lily[q % 3 === 2 ? 1 : 0]);
        // the bank: mossy stones along the lower left
        for (let q = 0; q < 13; q++) {
          const a = q / 12;
          const r = rand(4, 9) * k;
          boulder(X(-half - 3 + a * 34 + rand(-2, 2)), (74 + 30 * Math.pow(a, 0.6) + rand(-1, 3)) * k, r * 1.35, r, [8, 14, 20], [92, 108, 112], q % 3 ? null : [[10, 36, 26], [84, 122, 62]], 840 + q);
        }
        // a maple leaning in from the upper right
        const bark = [22, 12, 18];
        const twigs = [];
        const grow = (x, y, an, len, w, d) => {
          const x1 = x + Math.cos(an) * len;
          const y1 = y + Math.sin(an) * len;
          seg(x, y, x1, y1, w, w * 0.7, bark, [58, 34, 32], 1);
          twigs.push([x1, y1]);
          if (d < 1) return;
          grow(x1, y1, an + rand(0.2, 0.7), len * rand(0.62, 0.84), w * 0.66, d - 1);
          grow(x1, y1, an - rand(0.2, 0.7), len * rand(0.62, 0.84), w * 0.66, d - 1);
        };
        grow(X(half + 9), -7 * k, 2.72, 17 * k, 1.5 * k, 4);
        for (const [x, y] of twigs) for (let q = 0; q < 4; q++) {
          const lx = x + rand(-5, 5) * k;
          const ly = y + rand(-4, 4.5) * k;
          mapleLeaf(lx, ly, rand(2.6, 4.2) * k, rand(0.4, 2.6), pick(MAPLES), clamp(1.5 * vnoise((lx / k) * 0.12 + 50, (ly / k) * 0.12 + 50, 837) - 0.12 + rand(-0.18, 0.18), 0, 1), 1);
        }
      });
      st.leaves = [];
      for (let q = 0; q < 13; q++) st.leaves.push({ x: rand(0, W), y: rand(0, H), a: rand(0, TAU), r: rand(2, 3.4) * k, v: rand(0.5, 1.1), c: pick(MAPLES), w: rand(-0.12, 0.12) });
    },
    under(st, t, dt) {
      drawBase(st);
      const W = st.cols;
      const H = st.rows;
      const k = st.k;
      dappleTick(st, t, 13 * k / R.u, 0.5, 0.68, 841);
      // sunlight on the bottom: patches between the leaves, veined by the ripples
      const B = st.base;
      const inv = 1 / R.u;
      for (let j = 0, q = 0; j < H; j++) for (let i = 0; i < W; i++, q++) {
        const d = dappleAt(st, i, j);
        if (d < 0.04) continue;
        const n = caustics(i * inv * 0.15, j * inv * 0.15, t * 0.9, 97);
        const b = B[q * 3 + 1];
        const a = d * (0.05 + b * 0.0052 + n * (0.16 + b * 0.0085));
        if (a > 0.015) paint(i, j, n > 0.25 ? POND_NET : POND_LIGHT, Math.min(0.75, a));
      }
      // shadows on the bottom: the fish, then what floats
      for (const e of entities) {
        if (e.A.id !== "koi") continue;
        const z = scaleFor(e) * R.cell;
        const ox = (2.6 * z) / R.cell;
        let px = 0;
        let py = 0;
        for (let q = 0; q < 7; q++) {
          const p = spritePoint(e, 7 - q * 3.4, 0);
          const x = p.x / R.cell + ox;
          const y = p.y / R.cell + ox * 1.5;
          const w = ((q < 5 ? [1.4, 2.7, 2.7, 1.9, 1.1][q] : 1.7) * z) / R.cell;
          if (q) seg(px, py, x, y, w, w, POND_SHADOW, POND_SHADOW, 0.34 * e.fade);
          px = x;
          py = y;
        }
      }
      for (const p of st.pads) disc(p.x + 2.4 * k, p.y + 3.6 * k, p.r, p.r, POND_SHADOW, 0.5);
      for (const p of st.leaves) {
        p.x += p.v * R.u * dt;
        p.y += p.v * 0.3 * R.u * dt;
        p.a += p.w * dt;
        if (p.x > W + 5 * k) p.x = -5 * k;
        if (p.y > H + 5 * k) p.y = -5 * k;
        disc(p.x + 1.8 * k, p.y + 2.8 * k, p.r * 0.7, p.r * 0.7, POND_SHADOW, 0.42);
      }
    },
    over(st, t, dt) {
      const k = st.k;
      for (const p of st.leaves) mapleLeaf(p.x + Math.sin(t * 0.5 + p.r) * 0.6 * k, p.y, p.r, p.a, p.c, 0.35 + 0.55 * dappleAt(st, p.x, p.y), 0.96);
      rings(st, t, dt || 1 / 60, 0.45, 9, POND_RING, 0.26);
      drawTop(st);
    },
  },

  // the great rising: on moonless nights the whole swarm drifts up out of a canyon
  // where everything that lives makes its own light
  jellyfish: {
    init(st) {
      const W = st.cols;
      const H = st.rows;
      const u = R.u;
      const k = (st.k = H / 100);
      const kx = Math.min(k, W / 150);
      const X = (x) => W * 0.5 + x * kx;
      sunInit(st, X(10), -20 * k, 112 * k, 0.62, 901);
      bake(st, () => {
        MASK = st.mask;
        halo(X(10), -16 * k, 104 * k, [44, 58, 214], 0.95, 0.95);
        halo(X(4), 60 * k, 74 * k, [58, 24, 132], 0.62, 0.95);
        halo(X(-30), 104 * k, 60 * k, [150, 24, 116], 0.5, 0.62);
        halo(X(44), 106 * k, 58 * k, [20, 66, 170], 0.6, 0.62);
        // the walls of the canyon, in three planes
        const half = W / kx / 2;
        for (let l = 0; l < 3; l++) {
          SOLID = [24, 70, 150][l];
          for (let j = 0; j < H; j++) {
            const y = j / k;
            for (const s of [-1, 1]) {
              const n = vnoise(y * 0.045 + 20, l * 7 + s, 903) * 18 + vnoise(y * 0.16 + 20, l * 7 + s, 904) * 8 + vnoise(y * 0.5 + 20, l * 7 + s, 905) * 2.4;
              const edge = half - [36, 22, 7][l] + n * 0.75 - 12 + 11 * smooth(95, 15, y) * (l < 2 ? 1 : 0.6) - 15 * smooth(62, 104, y);
              for (let q = Math.floor(edge * k); q < W / 2 + 1; q++) {
                const i = s < 0 ? W / 2 - q : W / 2 + q;
                const d = q / k - edge;
                if (l === 2) {
                  lay(i, j, mixInto(SEG_C, [16, 14, 46], ABYSS_INK, clamp(d / 5, 0, 1)), 1);
                  if (d < 0.8) lay(i, j, [92, 84, 206], 0.5 * smooth(90, 10, y));
                } else {
                  crust(st, i, j, l ? ABYSS_ROCK : [[8, 10, 40], [32, 34, 112], [92, 104, 226]], 907 + l, 0.3 - 0.26 * clamp(d / 12, 0, 1) - 0.06 * l, 0.8);
                  if (d < 0.9) lay(i, j, [130, 136, 246], 0.42 * st.sunF[clamp(j * W + Math.floor(i), 0, W * H - 1)] + 0.12);
                }
              }
            }
          }
        }
        SOLID = 100;
        st.floor = crest(W, H + 1 * k, 12 * k, 0.03, 909);
        for (let i = 0; i < W; i++) for (let j = Math.max(0, Math.floor(st.floor[i])); j < H; j++) crust(st, i, j, ABYSS_ROCK, 911, 0.36 - 0.02 * (j - st.floor[i]) / k, 0.7);
        sunGrade(st, 0.4, 1.4);
        SOLID = 0;
        MASK = null;
        // tiny lamps living on the ledges
        for (let q = 0; q < 620; q++) {
          const i = Math.floor(rand(0, W));
          const j = Math.floor(rand(0.1, 1) * H);
          const m = st.mask[j * W + i];
          if (m < 60 || vnoise((i / k) * 0.09 + 5, (j / k) * 0.09 + 5, 913) < 0.52) continue;
          const c = pick([[90, 240, 255], [255, 110, 206], [150, 120, 255], [120, 255, 200]]);
          lay(i, j, c, rand(0.35, 1));
          lum(i - 1, j, c, 0.12);
          lum(i + 1, j, c, 0.12);
          lum(i, j - 1, c, 0.12);
          lum(i, j + 1, c, 0.12);
        }
      });
      st.pens = [];
      const n = Math.round(W / k / 6.5);
      for (let q = 0; q < n; q++) {
        const g = (Math.floor(q / 3) + 0.5) / Math.ceil(n / 3); // they grow in little groups
        const x = clamp((g + rand(-0.035, 0.035)) * W, 0, W - 1);
        st.pens.push({ x, y: st.floor[x | 0] + 1.5 * k, s: rand(0.6, 1.1) * k, h: rand(11, 22), tube: q % 3 === 1, ph: rand(0, TAU), c: pick([[255, 84, 176], [96, 210, 255], [150, 104, 255], [255, 132, 96]]) });
      }
      // the rest of the swarm, near and far
      st.far = [];
      for (let q = 0; q < 46; q++) {
        const z = Math.pow(Math.random(), 1.6);
        st.far.push({ x: rand(-0.36, 0.42), y: rand(0, 1), z, r: (0.8 + 2.6 * z) * k, ph: rand(0, TAU), c: pick([[255, 150, 90], [255, 118, 190], [140, 190, 255], [180, 140, 255]]) });
      }
      st.far.sort((a, b) => a.z - b.z);
      st.dust = dust(st, 240);
      st.m = motes(st, 90, { vx: 0.4, vy: -0.9, a: 0.8, blink: 0.8, colours: [[90, 190, 255], [170, 130, 255], [255, 130, 210], [130, 255, 236]] });
    },
    under(st, t, dt) {
      sunTick(st, t);
      drawBase(st);
      const k = st.k;
      sunRays(st, t, ABYSS_VIOLET, ABYSS_HI, 0.55);
      for (const f of st.far) {
        f.y -= dt * (0.006 + 0.01 * f.z) * (0.7 + 0.6 * Math.max(0, Math.sin(t * 1.5 + f.ph)));
        if (f.y < -0.12) f.y += 1.2;
        const x = st.cols * (0.5 + f.x + 0.02 * Math.sin(t * 0.2 + f.ph));
        const y = st.rows * f.y;
        const c = Math.pow(Math.max(0, Math.sin(t * 1.5 + f.ph)), 2);
        const r = f.r * (1 - 0.16 * c);
        const a = 0.24 + 0.5 * f.z;
        for (let j = Math.floor(-r * 0.95); j <= 0; j++) {
          const w = r * Math.sqrt(Math.max(0, 1 - sq(j / (r * 0.98))));
          for (let i = Math.floor(-w); i <= w; i++) paint(x + i, y + j, f.c, a * (Math.abs(i) > w - 1.2 || j < -r * 0.7 ? 1.15 : 0.6));
        }
        if (r > 1.6) for (let q = -1; q <= 1; q++) seg(x + q * r * 0.55, y, x + q * r * 0.4 + Math.sin(t + f.ph + q) * r * 0.4, y + r * (2.2 + 0.4 * c), 0.4, 0.35, f.c, f.c, a * 0.5);
        if (f.z > 0.3) halo(x, y - r * 0.4, r * 2.4, f.c, 0.16 * f.z);
      }
      for (const p of st.pens) p.tube ? tubeAnemone(p, t) : seaPen(p, t);
      drawDust(st, st.dust, t, dt, ABYSS_HI);
      drawMotes(st, st.m, t, dt);
    },
    over(st, t) {
      sunRays(st, t, ABYSS_VIOLET, ABYSS_HI, 0.12, true);
    },
  },

  // daybreak on a marsh: the sun just over the trees, mist lying on still water,
  // reeds against the light and a spider's web strung with dew
  dragonflies: {
    init(st) {
      const W = st.cols;
      const H = st.rows;
      const u = R.u;
      const k = (st.k = H / 100);
      const kx = Math.min(k, W / 150);
      const X = (x) => W * 0.5 + x * kx;
      const hy = (st.hy = Math.round(H * 0.77));
      sunInit(st, X(-27), hy - 10 * k, 78 * k, 9, 851, true);
      starfield(st, 0.3, 0.9);
      bake(st, () => {
        const sx = st.sun.x;
        const sy = st.sun.y;
        halo(sx + 20 * k, hy, 140 * k, [6, 70, 96], 0.95, 0.66);
        halo(sx + 6 * k, hy, 96 * k, [40, 128, 120], 0.55, 0.5);
        halo(sx, sy, 70 * k, [214, 74, 84], 0.62, 0.62);
        halo(sx, sy, 44 * k, [255, 150, 70], 0.85, 0.7);
        halo(sx, sy, 17 * k, MARSH_HI, 0.7);
        for (let j = Math.floor(sy - 6.4 * k); j <= sy + 6.4 * k; j++) for (let i = Math.floor(sx - 6.4 * k); i <= sx + 6.4 * k; i++) {
          const d = hypot2(i + 0.5 - sx, j + 0.5 - sy) / (6.2 * k);
          if (d < 1) lay(i, j, mixInto(SEG_C, [255, 255, 240], [255, 226, 160], d * d), 1);
        }
        // woods on the far shore, each row paler with distance, mist between them
        for (let l = 0; l < 3; l++) {
          const r = crest(W, hy - (6 - l * 2.4) * k, (9 - l) * k, 0.02 + l * 0.008, 853 + l);
          for (let i = 0; i < W; i++) {
            const x = (i - W * 0.5) / kx;
            const f = 0.12 + 0.035 * l;
            let top = r[i];
            // round crowns and the odd spire
            const cell = Math.floor(x * f + 200);
            const p = (x * f + 200) % 1;
            const hh = hash2(cell, l, 857);
            const spire = hash2(cell, l, 858) > 0.66;
            top -= (spire ? Math.pow(1 - Math.abs(p - 0.5) * 2, 1.3) * (5 + 6 * hh) : Math.sqrt(Math.max(0, 1 - sq(p * 2 - 1))) * (1.6 + 4 * hh)) * k * (0.7 + 0.16 * l) + (1.6 * vnoise(x * 0.8 + 200, l, 859) + 0.7 * vnoise(x * 2.6 + 200, l, 860)) * k;
            for (let j = Math.max(0, Math.floor(top)); j < hy; j++) {
              haze(st, i, j, [[30, 104, 116], [14, 66, 82], [4, 32, 44]][l], [[255, 176, 104], [226, 112, 78], [104, 48, 52]][l], 0.95, (46 - l * 7) * k);
              const fog = clamp((j - (hy - (13 - l * 3) * k)) / (13 * k), 0, 1);
              mixInto(SEG_C, HAZE, mixInto(BL_A, MARSH_MIST, MARSH_WARM, Math.exp(-sq((i - sx) / (44 * k)))), fog * fog * (0.42 - l * 0.12));
              lay(i, j, SEG_C, 1);
            }
          }
        }
        // the water holds it all upside down, darker, drawn out
        for (let j = hy; j < H; j++) {
          const d = (j - hy) / (H - hy);
          const sj = Math.floor(hy - 1 - (j - hy) * 1.25);
          const wob = Math.sin(j * 0.9) * (0.4 + 2.2 * d) * u;
          for (let i = 0; i < W; i++) {
            const si = clamp(Math.floor(i + wob), 0, W - 1);
            const o = (Math.max(0, sj) * W + si) * 3;
            const f = 0.78 * (1 - 0.62 * d);
            lay(i, j, [LAYER[o] * f, LAYER[o + 1] * f + 3, LAYER[o + 2] * f + 5], 1);
          }
        }
        for (let i = 0; i < W; i++) lum(i, hy, MARSH_WARM, 0.3 * Math.exp(-sq((i - sx) / (70 * k))));
      });
      // reeds: thick on both sides, open in the middle
      const R2 = (n, h0, h1, edgy, w0) => {
        const l = [];
        for (let q = 0; q < n; q++) {
          const s = rand(-1, 1);
          const e = Math.pow(Math.abs(s), 0.42);
          l.push({ x: (0.5 + 0.52 * e * Math.sign(s)) * W, h: (h0 + (h1 - h0) * Math.pow(e, 3) * rand(0.55, 1.1)) * k, ph: rand(0, TAU), w: rand(0.7, 1.2) * w0 * u, tail: e > 0.7 && Math.random() < 0.34, lean: rand(-0.24, 0.24) });
        }
        return l.sort((a, b) => b.h - a.h);
      };
      const n = W / k / 150;
      st.reeds = R2(Math.round(66 * n), 5, 46, true, 0.5);
      st.near = R2(Math.round(11 * n), 30, 78, true, 0.95).filter((r) => Math.abs(r.x / W - 0.5) > 0.4);
      st.mist = [];
      for (let q = 0; q < 7; q++) st.mist.push({ x: rand(0, W), y: hy + rand(-5, 7) * k, w: rand(30, 62) * k, h: rand(1.6, 4) * k, v: rand(0.5, 1.6) * (q % 2 ? 1 : 0.6), a: rand(0.07, 0.15) });
      st.pads3 = [];
      for (let q = 0; q < 16; q++) st.pads3.push({ x: X(rand(6, W / kx / 2)), y: hy + rand(9, 24) * k, r: rand(2.4, 5) * k, f: Math.random() < 0.3 });
      // the web
      const cx = X(-W / kx / 2 + 19);
      const cy = 44 * k;
      st.web = [];
      const S = 13;
      const ang = (q) => (q / S) * TAU + 0.12 * Math.sin(q * 5);
      const far = (q) => (15.5 + 3 * Math.sin(q * 2.3)) * k;
      const add = (x0, y0, x1, y1, a, sag) => {
        const m = Math.max(1, Math.ceil(hypot2(x1 - x0, y1 - y0)));
        for (let q = 0; q <= m; q++) {
          const p = q / m;
          st.web.push({ x: lerp(x0, x1, p), y: lerp(y0, y1, p) + sag * 4 * p * (1 - p), a, d: a < 0.4 && hash2(q, x0 | 0, 863) > 0.8, ph: hash2(q, y0 | 0, 5) * 40 });
        }
      };
      for (let q = 0; q < S; q++) add(cx, cy, cx + Math.cos(ang(q)) * far(q), cy + Math.sin(ang(q)) * far(q), 0.26, 0);
      for (let m = 2; m < 9; m++) for (let q = 0; q < S; q++) {
        const r0 = (m / 9) * far(q) * 0.96;
        const r1 = (m / 9) * far((q + 1) % S) * 0.96;
        add(cx + Math.cos(ang(q)) * r0, cy + Math.sin(ang(q)) * r0, cx + Math.cos(ang(q + 1)) * r1, cy + Math.sin(ang(q + 1)) * r1, 0.15, 0.035 * r0);
      }
      st.dust = dust(st, 200);
    },
    under(st, t, dt) {
      sunTick(st, t);
      drawBase(st);
      twinkle(st, t);
      const k = st.k;
      const W = st.cols;
      const H = st.rows;
      const hy = st.hy;
      sunRays(st, t, MARSH_GOLD, MARSH_HI, 0.26);
      halo(st.sun.x, st.sun.y, 12 * k, MARSH_HI, 0.35 + 0.05 * Math.sin(t));
      // the sun's road on the water, and long lazy ripples
      for (let j = hy + 1; j < H; j++) {
        const d = (j - hy) / (H - hy);
        const w = (5 + 17 * d) * k;
        for (let i = 0; i < W; i++) {
          const x = (i - st.sun.x) / w;
          const path = Math.exp(-x * x);
          const n = vnoise((i / R.u) * (0.05 + 0.03 / (d + 0.15)) + 9, (j / R.u) * 0.8 - t * 0.45 + 40, 865);
          const a = smooth(0.72 - 0.34 * path, 0.95 - 0.2 * path, n) * (0.16 + 0.8 * path);
          if (a > 0.02) paint(i, j, path > 0.3 ? (n > 0.75 ? MARSH_HI : MARSH_GOLD) : MARSH_MIST, a);
        }
      }
      driftMist(st, dt, MARSH_MIST);
      for (const p of st.pads3) {
        const l = Math.exp(-sq((p.x - st.sun.x) / (70 * k)));
        const y = p.y + Math.sin(t * 0.5 + p.x) * 0.25 * k;
        disc(p.x, y, p.r, p.r * 0.26, mixInto(LW_A, REED_DARK, REED_GREEN, 0.45 + 0.4 * l), 1);
        seg(p.x - p.r * 0.8, y - p.r * 0.2, p.x + p.r * 0.6, y - p.r * 0.22, 0.4, 0.4, MARSH_GOLD, MARSH_GOLD, 0.35 + 0.5 * l);
        if (p.f) for (let q = -2; q <= 2; q++) seg(p.x + q * 0.4 * k, y - 0.8 * k, p.x + q * 1.1 * k, y - (3.4 - Math.abs(q) * 0.7) * k, 0.55 * k, 0.4, LILY_PINK, MARSH_HI, 1);
      }
      for (const r of st.reeds) {
        const l = Math.exp(-sq((r.x - st.sun.x) / (52 * k)));
        reed(r, r.x, H, (r.lean + Math.sin(t * 0.6 + r.ph * 0.5 + r.x * 0.01) * 0.07) * r.h, 0.16 + 0.8 * l, 1);
      }
      const sw = Math.sin(t * 0.7) * 0.5 * k;
      for (const p of st.web) {
        const tw = p.d ? 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(t * 1.3 + p.ph), 4) : p.a;
        paint(p.x + sw * 0.4, p.y + sw * 0.2, p.d ? MARSH_HI : MARSH_MIST, tw);
      }
      drawDust(st, st.dust, t, dt, MARSH_HI);
    },
    over(st, t) {
      sunRays(st, t, MARSH_GOLD, MARSH_HI, 0.1, true);
      for (const r of st.near) reed(r, r.x, st.rows, (r.lean * 0.7 + Math.sin(t * 0.5 + r.ph) * 0.05) * r.h, 0.03, 1);
    },
  },

  // a jungle pool in warm rain at night: moonlight dripping through the canopy onto
  // giant lily trays, every drop opening a ring of silver
  frogs: {
    init(st) {
      const W = st.cols;
      const H = st.rows;
      const u = R.u;
      const k = (st.k = H / 100);
      const kx = Math.min(k, W / 150);
      const X = (x) => W * 0.5 + x * kx;
      const half = W / kx / 2;
      const pads = (st.pads = []);
      const put = (x, y, r, big) => {
        if (pads.some((p) => Math.hypot(p.x - X(x), p.y - y * k) < (p.r + r * k) * 1.02)) return false;
        pads.push({ x: X(x), y: y * k, r: r * k, notch: rand(0, TAU), seed: (Math.random() * 1e6) | 0, big });
        return true;
      };
      put(-half + 20, 78, 25, true);
      put(half - 20, 24, 21, true);
      put(half - 42, 82, 15, true);
      put(-half + 40, 16, 13, true);
      for (let q = 0; q < 260 && pads.length < 26; q++) {
        const x = rand(-half, half);
        const y = rand(0, 100);
        if (Math.random() < 1.25 * Math.exp(-sq(x / 34) - sq((y - 50) / 30))) continue;
        put(x, y, rand(2.6, 7));
      }
      bake(st, () => {
        halo(X(-20), 26 * k, 90 * k, [8, 78, 74], 0.62);
        halo(X(34), 70 * k, 80 * k, [6, 48, 70], 0.55);
        // duckweed gathered along the current
        for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
          const x = i / k;
          const y = j / k;
          const n = 0.7 * vnoise(x * 0.035 + y * 0.02 + 9, y * 0.06 + 9, 871) + 0.3 * vnoise(x * 0.16, y * 0.16, 872);
          const h = hash2(i, j, 873);
          const c2 = vnoise(x * 0.55 + 9, y * 0.55 + 9, 876);
          if (n > 0.58 && c2 > 0.86 - (n - 0.58) * 1.5 && h > 0.12) lay(i, j, mix([14, 74, 44], [92, 176, 78], clamp((c2 - 0.55) * 2 + 0.3 * hash2(i, j, 874), 0, 1)), 0.95);
        }
        // shade under everything that floats
        for (const p of pads) disc(p.x + 1.4 * k, p.y + 2 * k, p.r * 1.04, p.r * 1.04, JUNGLE_INK, 0.75);
        for (const p of pads) {
          const l = clamp(0.62 + 0.75 * Math.exp(-sq((p.x - X(-10)) / (62 * k)) - sq((p.y - 34 * k) / (52 * k))), 0, 1.3);
          if (p.big) victoria(p.x, p.y, p.r, p.notch, p.seed, l);
          else pondPad(p.x, p.y, p.r, p.notch, p.seed, PAD_TONES[p.seed % 7 === 0 ? 2 : p.seed & 1], l * 0.95);
        }
        const set = [[[150, 60, 150], [255, 214, 246], [255, 210, 90]], [[150, 160, 190], [250, 255, 250], [255, 214, 96]]];
        waterLily(X(-half + 47), 62 * k, 6.4 * k, 0.4, set[1]);
        waterLily(X(half - 46), 38 * k, 5.6 * k, 1.1, set[0]);
        waterLily(X(half - 26), 62 * k, 5 * k, 0.2, set[0]);
        for (const p of pads) if (!p.big && p.r > 5 * k && p.seed % 3 === 0) waterLily(p.x, p.y, 3.6 * k, p.notch, set[p.seed & 1]);
      });
      bakeTop(st, () => {
        // leaves close to the eye, framing the pool
        const C = [[[2, 12, 14], [44, 128, 92]], [[2, 9, 14], [30, 96, 96]], [[3, 14, 10], [86, 150, 74]]];
        for (const [x, y, len, a, c, l] of [
          [-half - 9, 34, 34, -0.42, 1, 0.75], [-half - 6, -6, 40, 0.62, 0, 0.95], [-half + 12, -12, 30, 1.25, 2, 0.85],
          [half + 8, 104, 40, -2.45, 0, 0.8], [half + 10, 70, 32, -2.98, 1, 0.65], [half - 20, 112, 30, -1.85, 2, 0.7],
          [half + 6, -8, 26, 2.3, 1, 0.8],
        ]) monstera(X(x), y * k, len * k, a, C[c], l);
      });
      st.drops = [];
      st.glow = motes(st, 30, { vx: 0.5, vy: -0.4, a: 0.9, blink: 1.3, colours: [[206, 255, 120], [150, 255, 190]] });
    },
    under(st, t, dt) {
      drawBase(st);
      const k = st.k;
      dappleTick(st, t, 17 * k / R.u, 0.48, 0.72, 875);
      // the moon in pieces on the black water; softer on the leaves
      const B = st.base;
      const inv = 1 / R.u;
      for (let j = 0, q = 0; j < st.rows; j++) for (let i = 0; i < st.cols; i++, q++) {
        const d = dappleAt(st, i, j);
        if (d < 0.05) continue;
        const b = B[q * 3 + 1];
        if (b > 52) {
          paint(i, j, JUNGLE_MOON, d * 0.13);
          continue;
        }
        const n = caustics(i * inv * 0.085, j * inv * 0.2, t * 0.8, 877);
        const a = d * (0.06 + 0.26 * n * n);
        if (a > 0.02) paint(i, j, n > 0.6 ? JUNGLE_HI : JUNGLE_MOON, a);
      }
      rings(st, t, dt, 11, 8, RAIN_RING, 0.4);
      // the frogs' shadows
      for (const e of entities) {
        if (e.A.id !== "frogs") continue;
        const z = (scaleFor(e) * R.cell) / R.cell;
        const p = spritePoint(e, -1, 0);
        disc(p.x / R.cell + 1.3 * z, p.y / R.cell + 1.9 * z, 4.6 * z, 4.6 * z, JUNGLE_INK, 0.4 * e.fade);
      }
      drawMotes(st, st.glow, t, dt);
    },
    over(st, t, dt) {
      drawTop(st);
      // a few drops falling past the eye
      if (Math.random() < dt * 16) st.drops.push({ x: rand(0, st.cols), y: rand(-0.1, 0.9) * st.rows, l: 0 });
      for (let q = st.drops.length - 1; q >= 0; q--) {
        const d = st.drops[q];
        d.l += dt * 3.4;
        if (d.l > 1) {
          st.drops.splice(q, 1);
          continue;
        }
        const s = d.l * 14 * R.u;
        seg(d.x - s * 0.18, d.y + s, d.x - s * 0.18 - 0.6 * R.u, d.y + s + 3.6 * R.u * (1 - d.l), 0.4, 0.4, RAIN_RING, WHITE, 0.45 * (1 - d.l));
      }
    },
  },

  // winter morning, after an old woodblock print: a vermilion sun, a white mountain
  // in the mist, snow on the pines and not a sound
  cranes: {
    init(st) {
      const W = st.cols;
      const H = st.rows;
      const u = R.u;
      const k = (st.k = H / 100);
      const kx = Math.min(k, W / 150);
      const X = (x) => W * 0.5 + x * kx;
      const hy = (st.hy = Math.round(H * 0.83));
      starfield(st, 0.4, 0.45);
      const sx = (st.sx = X(24));
      const sy = 43 * k;
      const sr = (st.sr = 23 * k);
      bake(st, () => {
        halo(sx, sy + 6 * k, 118 * k, [104, 18, 52], 0.85, 0.75);
        halo(sx, sy, 60 * k, [232, 48, 52], 0.5);
        halo(W * 0.5, hy, W * 0.75, [46, 44, 120], 0.6, 0.3);
        for (let j = Math.floor(sy - sr); j <= sy + sr; j++) for (let i = Math.floor(sx - sr); i <= sx + sr; i++) {
          const d = hypot2(i + 0.5 - sx, j + 0.5 - sy) / sr;
          if (d > 1) continue;
          const p = (j - (sy - sr)) / (2 * sr);
          const n = vnoise(i * 0.05 + 9, j * 0.35 + 9, 881);
          lay(i, j, mixInto(SEG_C, [255, 128, 74], [226, 26, 50], clamp(p * 1.05 + 0.16 * (n - 0.5), 0, 1)), 1);
        }
        // the mountain: a long concave slope, snow running down its gullies
        const px = X(-33);
        const top = 31;
        for (let i = 0; i < W; i++) {
          const x = (i - px) / k;
          const ax = Math.abs(x);
          const y0 = top + (ax < 4.5 ? 0.9 * Math.sin(x * 1.7) : 0) + 60 * (1 - Math.exp(-Math.max(0, ax - 3.6) / 36)) + 0.8 * vnoise(x * 0.5 + 90, 1, 883);
          for (let j = Math.max(0, Math.floor(y0 * k)); j < hy; j++) {
            const y = j / k - top;
            // ridges fan out from the summit
            const fan = x / (y + 5);
            const g = vnoise(fan * 6.5 + 60, y * 0.05 + 9, 885) * 0.65 + vnoise(fan * 17 + 60, y * 0.12 + 9, 886) * 0.35;
            const lit = clamp(0.5 + fan * 0.42 + (g - vnoise((fan - 0.12) * 6.5 + 60, y * 0.05 + 9, 885)) * 2.4, 0, 1);
            const snow = smooth(-2.5, 2.5, 15 + 26 * (g - 0.32) - y);
            const rock = mix([18, 18, 58], [112, 62, 116], lit);
            const sn = mix([92, 100, 176], [255, 226, 222], lit);
            mixInto(SEG_C, rock, sn, snow);
            // the foot melts into rosy mist
            mixInto(SEG_C, SEG_C, [126, 60, 104], smooth(14, 52, y) * 0.75);
            lay(i, j, SEG_C, 1);
          }
        }
        screenCloud(X(-40), 58 * k, 30 * k, 2.7 * k, [214, 120, 140], [255, 214, 190], 0.85);
        screenCloud(X(30), 54 * k, 25 * k, 2.5 * k, [232, 116, 120], [255, 226, 190], 0.88);
        screenCloud(X(66), 34 * k, 20 * k, 2.1 * k, [150, 56, 92], [240, 150, 140], 0.7);
        screenCloud(X(-4), 27 * k, 15 * k, 1.7 * k, [118, 44, 88], [226, 128, 134], 0.6);
        // wooded hills, each darker and sharper than the last
        for (let l = 0; l < 3; l++) {
          const r = crest(W, hy + (1 - l) * k, (15 - l * 4) * k, 0.02 + 0.011 * l, 887 + l);
          const C = [[[112, 62, 122], [170, 84, 120]], [[58, 44, 108], [124, 70, 120]], [[22, 26, 72], [62, 50, 104]]][l];
          for (let i = 0; i < W; i++) {
            const x = i / k;
            const f = 0.3 - l * 0.07;
            const p = (x * f) % 1;
            const hh = hash2(Math.floor(x * f), l, 889);
            const tree = (1 - Math.abs(p - 0.5) * 2) * (1.4 + 5 * hh) * (0.7 + 0.35 * l);
            const y0 = r[i] - tree * k;
            for (let j = Math.max(0, Math.floor(y0)); j < hy; j++) {
              const d = (j - y0) / k;
              const mist = smooth(0, 1, 1 - (hy - j) / (11 * k));
              mixInto(SEG_C, C[0], C[1], mist);
              // snow lying on the branches
              const lean = (p - 0.5) * 2;
              const s = d < 1.1 ? 0.8 : tree > 1.2 && d < 6 ? 0.5 * smooth(0.55, 0.2, ((d * 0.62 + hh + Math.abs(lean) * 0.5) % 1)) * (lean > 0 ? 1 : 0.4) : 0;
              if (s > 0.02) mixInto(SEG_C, SEG_C, mixInto(BL_A, SNOW_SHADE, SNOW, lean > 0 ? 0.9 : 0.4), s * (0.95 - 0.12 * l) * (1 - mist * 0.6));
              lay(i, j, SEG_C, 1);
            }
          }
        }
        mirror(hy, 0.72, 1.15, 1.6, 3, 4, 14);
        for (let i = 0; i < W; i++) lum(i, hy, SUN_HI, 0.3 * Math.exp(-sq((i - sx) / (44 * k))));
        // the near bank under snow, a few dry stems
        const b = crest(W, H + 3 * k, 13 * k, 0.03, 891);
        for (let i = 0; i < W; i++) {
          const e = Math.abs(i - W * 0.5) / (W * 0.5);
          const y0 = b[i] + (1 - smooth(0.35, 0.95, e)) * 13 * k;
          for (let j = Math.max(0, Math.floor(y0)); j < H; j++) lay(i, j, mixInto(SEG_C, [206, 206, 240], [40, 44, 104], clamp((j - y0) / (8 * k) + 0.25 * vnoise(i * 0.12, j * 0.3, 893), 0, 1)), 1);
        }
        for (let q = 0; q < 34; q++) {
          const x = (q & 1 ? 1 : -1) * rand(0.72, 1) * W * 0.5 + W * 0.5;
          blade(x, H - rand(0, 5) * k, rand(5, 13) * k, rand(-5, 5) * k, 0.4, [46, 26, 44], [206, 142, 116], 1);
        }
      });
      bakeTop(st, () => {
        const half = W / kx / 2;
        const bark = [22, 12, 28];
        const barkHi = [96, 56, 78];
        const limb = (pts) => {
          for (let q = 1; q < pts.length; q++) {
            const [x0, y0, w0] = pts[q - 1];
            const [x1, y1, w1] = pts[q];
            seg(X(x0), y0 * k, X(x1), y1 * k, w0 * k, w1 * k, bark, bark, 1);
            seg(X(x0), (y0 + w0 * 0.45) * k, X(x1), (y1 + w1 * 0.45) * k, w0 * 0.4 * k, w1 * 0.4 * k, bark, barkHi, 1);
            seg(X(x0), (y0 - w0 * 0.85) * k, X(x1), (y1 - w1 * 0.85) * k, w0 * 0.38 * k, w1 * 0.42 * k, SNOW_SHADE, SNOW, 1);
          }
        };
        const L = -half;
        limb([[L - 4, 34, 3.2], [L + 9, 25, 2.5], [L + 20, 25, 1.8], [L + 31, 19, 1.2], [L + 43, 20, 0.7]]);
        limb([[L + 9, 25, 1.8], [L + 15, 14, 1.2], [L + 25, 9, 0.6]]);
        limb([[L + 20, 25, 1.2], [L + 29, 32, 0.7], [L + 37, 33, 0.5]]);
        for (const [x, y, r] of [[4, 21, 8], [17, 10, 8.5], [27, 6.5, 6.5], [24, 17.5, 7], [35, 16, 7.5], [45, 18.5, 6], [30, 29.5, 6], [38, 31, 5.2], [10, 33, 6]]) snowPine(X(L + x), y * k, r * k, 0.45 + x / 80);
      });
      st.snow = motes(st, 190, { vx: -1.6, vy: 3.4, sway: 1.1, a: 0.85, blink: 0.5, colours: [SNOW, [206, 214, 255], [255, 226, 226]] });
      st.mist = [];
      for (let q = 0; q < 6; q++) st.mist.push({ x: rand(0, W), y: hy - rand(0, 13) * k, w: rand(28, 60) * k, h: rand(1.4, 3) * k, v: rand(0.4, 1.2), a: rand(0.1, 0.2) });
    },
    under(st, t, dt) {
      drawBase(st);
      twinkle(st, t);
      driftMist(st, dt, SUN_HI);
      waterGlints(st, t, st.hy, st.sx, st.sr * 0.5, st.sr * 1.15, SUN_RED, SUN_HI, DUSK_BLUE, 895);
    },
    over(st, t, dt) {
      drawTop(st);
      drawMotes(st, st.snow, t, dt || 1 / 60);
    },
  },

  // the edge of a reef: a wall of coral on one side, open blue on the other, and the
  // midday sun raining through; far off, another school turning like a mirror
  shoal: {
    init(st) {
      const W = st.cols;
      const H = st.rows;
      const u = R.u;
      const k = H / 100;
      const kx = Math.min(k, W / 150);
      const X = (x) => W * 0.5 + x * kx;
      sunInit(st, X(20), -10 * k, 92 * k, 0.95, 701);
      // the wall: steep on the left, falling away to a bed of coral
      const top = (x) => 30 + 62 * smooth(-74, -14, x) + 7 * (vnoise(x * 0.11 + 40, 2, 703) - 0.5) * 2 - 12 * smooth(34, 84, x);
      bake(st, () => {
        MASK = st.mask;
        halo(X(20), -14 * k, 88 * k, [22, 128, 190], 0.95, 0.9);
        halo(X(16), 40 * k, 70 * k, [6, 46, 104], 0.75, 1);
        // distant reefs, one behind the other
        for (let l = 0; l < 2; l++) {
          SOLID = 14;
          const r = crest(W, H * (0.86 + 0.09 * l), (16 - 4 * l) * k, 0.03 + 0.01 * l, 705 + l);
          for (let i = Math.floor(X(-30)); i < W; i++) for (let j = Math.max(0, Math.floor(r[i])); j < H; j++) lay(i, j, mixInto(SEG_C, l ? [8, 52, 92] : [12, 78, 126], [3, 18, 40], clamp((j - r[i]) / (22 * k), 0, 1)), 0.92);
        }
        SOLID = 90;
        for (let i = 0; i < W; i++) {
          const x = (i - W * 0.5) / kx;
          const y0 = top(x) * k;
          for (let j = Math.max(0, Math.floor(y0)); j < H; j++) crust(st, i, j, REEF_ROCK, 707, 0.26 - 0.3 * clamp((j - y0) / (34 * k), 0, 1));
        }
        // coral crowding every ledge, the wall's face as well as its foot
        const spots = [];
        for (let x = -78; x < 80; x += 5.2) spots.push([x + rand(-1, 1), top(x) + rand(0.3, 2), rand(6, 13)]);
        for (let q = 0; q < 17; q++) {
          const x = rand(-80, -30);
          spots.push([x, rand(top(x) + 6, 98), rand(5, 10)]);
        }
        for (let q = 0; q < 12; q++) {
          const x = rand(-28, 80);
          spots.push([x, rand(Math.min(97, top(x) + 4), 101), rand(6, 12)]);
        }
        spots.sort((a, b) => a[1] - b[1]);
        for (const [x, y, h] of spots) {
          SOLID = 110;
          if (Math.random() < 0.16) tableCoral(X(x), y * k, h * 0.9 * k, pick(REEF));
          else coral(X(x), (y + 0.6) * k, h * k, (Math.random() * 4) | 0, pick(REEF));
        }
        sunGrade(st, 0.2, 1.7);
        SOLID = 0;
        MASK = null;
      });
      st.weed = weeds(st, 9, 18, 40, [4, 40, 40], [40, 150, 96], (q) => rand(0.86, 1));
      st.dust = dust(st, 170);
      st.b = bubbles(st, 9);
      st.far = [];
      for (let q = 0; q < 120; q++) st.far.push({ a: rand(0, TAU), d: Math.sqrt(Math.random()), z: rand(-1, 1), s: rand(0.7, 1.2) });
      st.k = k;
    },
    under(st, t, dt) {
      sunTick(st, t);
      drawBase(st);
      const k = st.k;
      // the far school: a slow whirl; each fish shows its silver side in turn
      const cx = st.cols * (0.72 + 0.05 * Math.sin(t * 0.05));
      const cy = 40 * k + Math.sin(t * 0.09) * 4 * k;
      for (const f of st.far) {
        const a = f.a + (t * 0.16) / (0.35 + f.d);
        const x = cx + Math.cos(a) * f.d * 23 * k;
        const y = cy + Math.sin(a) * f.d * 8 * k + f.z * 7 * k + Math.sin(a * 2 + t * 0.2) * 2 * k;
        const l = Math.pow(Math.max(0, Math.sin(a + 0.9 + t * 0.1)), 6);
        const w = 1.5 * f.s * R.u * Math.abs(Math.sin(a)) + 0.7;
        seg(x - w, y, x + w, y, 0.45, 0.62, REEF_BLUE, l > 0.3 ? REEF_HI : REEF_BLUE, 0.3 + 0.65 * l);
      }
      sunRays(st, t, REEF_BLUE, REEF_HI, 0.62);
      surface(st, t, REEF_BLUE, REEF_HI, 9, 0.7);
      sunDisc(st, t, 9 * k, REEF_BLUE, [255, 252, 224]);
      netOn(st, t, REEF_HI, 0.8);
      litWeeds(st, st.weed, t, 1, [190, 255, 150]);
      drawDust(st, st.dust, t, dt, REEF_HI);
      drawBubbles(st, st.b, t, dt);
    },
    over(st, t) {
      sunRays(st, t, REEF_BLUE, REEF_HI, 0.2, true);
    },
  },

  // the old forest by moonlight, seen from the sky: a river of tarnished silver, fog
  // caught in the treetops, and a ring of stones where a blue fire never goes out
  dragons: {
    init(st) {
      makeForest(st);
      st.embers = [];
    },
    under(st, t, dt) {
      drawBase(st);
      drawRiver(st, t);
      const k = st.k;
      const W = st.cols;
      // the cold fire on the altar, breathing over the stones around it
      const c = st.ring;
      const f = 0.8 + 0.12 * Math.sin(t * 2.3) + 0.08 * Math.sin(t * 5.9);
      halo(c.x, c.y, c.r * 1.7, RUNE, 0.34 * f);
      halo(c.x, c.y, c.r * 0.6, RUNE_HI, 0.5 * f);
      for (let q = 0; q < 26; q++) {
        const p = (t * 0.7 + hash2(q, 3, 5)) % 1;
        const a = hash2(q, 4, 5) * TAU + t * 0.6;
        const r = (1 - p) * 1.9 * k;
        paint(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r - p * 3.4 * k, p < 0.4 ? RUNE_HI : RUNE, 1 - p);
      }
      for (const s of c.stones) if (Math.sin(t * 0.7 - s.a * 2) > 0.2) paint(s.x, s.y, RUNE_HI, 0.75 * Math.sin(t * 0.7 - s.a * 2));
      for (const tr of st.trees) if (tr.at >= 0) drawCrown(st, tr, t, dt);
      // the dragons' shadows sliding over the canopy
      for (const e of entities) {
        if (e.A.id !== "dragons") continue;
        const z = scaleFor(e);
        const ox = 7 * z;
        const oy = 10 * z;
        const at = (u, v) => {
          const p = spritePoint(e, u, v, DRAGON_PT);
          p.x = p.x / R.cell + ox;
          p.y = p.y / R.cell + oy;
          return p;
        };
        const a = 0.42 * e.fade;
        let p = at(11, 0);
        let px = p.x;
        let py = p.y;
        for (let q = 1; q < 9; q++) {
          p = at(11 - q * 3.4, 0);
          const w = [0.9, 0.9, 1.7, 2.2, 1.9, 1.2, 0.9, 0.7, 0.5][q] * z;
          seg(px, py, p.x, p.y, w, w, WOOD_SHADE, WOOD_SHADE, a);
          px = p.x;
          py = p.y;
        }
        const sp = 11 * (0.4 + 0.6 * Math.abs(e.spread ?? 1));
        for (const s of [-1, 1]) for (let q = 1; q < 7; q++) {
          p = at(1.5 - q * 0.45, (s * sp * q) / 7);
          disc(p.x, p.y, (4.4 - q * 0.4) * z, (4.4 - q * 0.4) * z, WOOD_SHADE, a * 0.62);
        }
      }
      // fog drifting between the crowns; it thins out over the fire
      dappleTick(st, t * 1.6, 30 * k / R.u, 0.47, 0.82, 979);
      for (let j = 0; j < st.rows; j++) for (let i = 0; i < W; i++) {
        const d = dappleAt(st, i, j);
        if (d < 0.05) continue;
        const own = st.own[j * W + i];
        const h = own >= 0 ? st.trees[own].r / (5.6 * R.u) : 0; // tall trees stand clear of it
        const a = d * d * (0.36 - 0.24 * h);
        if (a > 0.02) paint(i, j, MOON_FOG, a);
      }
    },
  },

  // dark fantasy: a blood moon behind a fortress of needles on its cliff, a broken
  // arch to a lone tower, and an aqueduct walking off through the red mist
  bats: {
    init(st) {
      const W = st.cols;
      const H = st.rows;
      const u = R.u;
      starfield(st, 0.55, 0.45);
      const k = Math.min(H / 100, W / 150);
      const mx = W * 0.5 + 24 * k;
      const my = H - 67 * k;
      const mr = 28 * k;
      sunInit(st, mx, my, 86 * k, 9, 985, true);
      st.moon = { x: mx, y: my, r: mr };
      st.windows = [];
      bake(st, () => {
        MASK = st.mask;
        // torn clouds, violet far from the moon and red around it
        for (let j = 0; j < H; j++) {
          for (let i = 0; i < W; i++) {
            const x = (i - W * 0.5) / k;
            const y = (H - j) / k;
            const d = hypot2(i - mx, j - my) / k;
            const f = 0.55 * vnoise(x * 0.028 + 60, y * 0.075 + x * 0.012 + 40, 401) + 0.3 * vnoise(x * 0.07 + 60, y * 0.19 + x * 0.03 + 40, 402) + 0.15 * vnoise(x * 0.2 + 60, y * 0.5 + 40, 403);
            const a = smooth(0.44, 0.78, f) * (0.3 + 0.7 * Math.exp(-sq(d / 62))) * smooth(104, 60, y);
            if (a > 0.01) lum(i, j, mixInto(SEG_C, GORE_SKY, GORE_VIOLET, smooth(12, 58, d + (y - 40) * 0.3)), a * 0.5);
          }
        }
        halo(W * 0.5 - 28 * k, H - 24 * k, 62 * k, [150, 16, 26], 0.34, 0.5);
        moon(mx, my, mr, [255, 62, 40], [150, 10, 20], [214, 18, 26], 0.34);
        // old scars and stains over the disc, darker toward one side
        for (let j = Math.floor(my - mr); j <= my + mr; j++) for (let i = Math.floor(mx - mr); i <= mx + mr; i++) {
          const dx = (i + 0.5 - mx) / mr;
          const dy = (j + 0.5 - my) / mr;
          const q = dx * dx + dy * dy;
          if (q > 1) continue;
          const n = 0.6 * vnoise(dx * 3.4 + 20, dy * 3.4 + 20, 405) + 0.4 * vnoise(dx * 9 + 20, dy * 9 + 20, 406);
          lay(i, j, GORE_STAIN, clamp(0.1 + (n - 0.42) * 1.5 + 0.34 * Math.max(0, dx * 0.6 - dy * 0.5), 0, 0.72));
          if (q > 0.9 && dy * 0.7 - dx * 0.5 > 0.2) lay(i, j, [255, 128, 92], 0.5);
        }
        halo(W * 0.5 + 74 * k, H + 2 * k, 46 * k, [92, 84, 120], 0.42, 0.8);
        SOLID = 190;
        fortress(st, W * 0.5, H, k, W);
        SOLID = 0;
        MASK = null;
      });
      st.veil = { cols: W, mist: [] };
      for (let q = 0; q < 5; q++) st.veil.mist.push({ x: rand(0, W), y: my + rand(-0.75, 0.9) * mr, w: rand(20, 46) * u, h: rand(1.2, 3) * u, v: rand(0.7, 1.8), a: rand(0.5, 0.8) });
      st.mist = [];
      for (let q = 0; q < 8; q++) st.mist.push({ x: rand(0, W), y: H - rand(1, 20) * u, w: rand(30, 64) * u, h: rand(2, 4.4) * u, v: rand(0.4, 1.3), a: rand(0.16, 0.34) });
      st.haze = { cols: W, mist: [] };
      for (let q = 0; q < 5; q++) st.haze.mist.push({ x: rand(0.4, 1.1) * W, y: H - rand(0, 12) * u, w: rand(26, 52) * u, h: rand(2, 4) * u, v: rand(0.3, 0.8), a: rand(0.16, 0.3) });
      // a far flock crossing the moon
      st.flock = [];
      for (let q = 0; q < 13; q++) st.flock.push({ x: rand(-16, 16), y: rand(-8, 8), s: rand(0.8, 1.7), ph: rand(0, TAU) });
      st.m = motes(st, 60, { vx: 0.7, vy: -1.5, a: 0.8, blink: 1.6, ch: "·'*", colours: [[255, 60, 40], [200, 20, 30], [255, 130, 70]] });
      st.bolt = null;
      st.nextBolt = 14;
    },
    under(st, t, dt) {
      twinkle(st, t);
      drawBase(st);
      // rarely, far off, a slow red flash of lightning
      if (!st.bolt && t > st.nextBolt) {
        const pts = [];
        let x = rand(0.04, 0.3) * st.cols;
        for (let y = -1; y < st.rows * rand(0.42, 0.6); y += rand(2, 5) * R.u) {
          pts.push(x, y);
          x += rand(-3.4, 3.8) * R.u;
        }
        st.bolt = { born: t, pts };
        st.nextBolt = t + rand(18, 34);
      }
      if (st.bolt) {
        const a = Math.max(0, 1 - (t - st.bolt.born) / 0.9);
        const P = st.bolt.pts;
        if (a <= 0) st.bolt = null;
        else {
          halo(P[P.length >> 2 << 1], st.rows * 0.2, 46 * R.u, GORE_SKY, 0.3 * a * a);
          for (let q = 2; q < P.length; q += 2) seg(P[q - 2], P[q - 1], P[q], P[q + 1], 0.6, 0.5, GORE_BOLT, GORE_BOLT, a * a * 0.9);
        }
      }
      sunTick(st, t * 0.8);
      sunRays(st, t, GORE_RAY, GORE_RAY_HI, 0.42);
      driftMist(st.veil, dt, GORE_VEIL);
      // the flock: tiny black wings
      const m = st.moon;
      const cx = m.x + Math.sin(t * 0.045) * m.r * 1.7;
      const cy = m.y - m.r * 0.3 + Math.sin(t * 0.09) * m.r * 0.35;
      for (const f of st.flock) {
        const x = cx + (f.x + Math.sin(t * 0.3 + f.ph) * 3) * R.u;
        const y = cy + (f.y + Math.cos(t * 0.37 + f.ph) * 2) * R.u;
        const w = 1.5 * f.s * R.u;
        const l = (0.25 + 0.75 * Math.sin(t * 7 + f.ph)) * f.s * R.u;
        const c = hypot2(x - m.x, y - m.y) < m.r ? GORE_INK : GORE_FAR;
        seg(x, y, x - w, y - l, 0.5, 0.4, c, c, 1);
        seg(x, y, x + w, y - l, 0.5, 0.4, c, c, 1);
      }
      for (const w of st.windows) {
        const f = 0.72 + 0.28 * Math.sin(t * 1.3 + w.ph) * Math.sin(t * 3.7 + w.ph * 2);
        goreWindow(w, f);
        halo(w.x, w.y - w.h * 0.5, w.h * 1.1 + 2 * R.u, GORE_GLOW, 0.24 * f);
      }
      driftMist(st, dt, GORE_MIST);
      driftMist(st.haze, dt, GORE_HAZE);
      drawMotes(st, st.m, t, dt);
    },
  },

  // open ocean from far below: the whole sky squeezed into one bright window
  // overhead, the hull of a small boat crossing it, and nothing beneath but blue
  manta: {
    init(st) {
      const W = st.cols;
      const H = st.rows;
      const u = R.u;
      const k = H / 100;
      const kx = Math.min(k, W / 150);
      st.k = k;
      const X = (x) => W * 0.5 + x * kx;
      sunInit(st, X(-6), -26 * k, 118 * k, 0.8, 711);
      bake(st, () => {
        MASK = st.mask;
        halo(X(-6), -22 * k, 112 * k, [14, 104, 196], 1, 0.9);
        halo(X(-6), 30 * k, 84 * k, [6, 44, 128], 0.6, 1);
        // a seamount rising out of the dark, its crown just touched by the light
        for (let l = 0; l < 2; l++) {
          SOLID = l ? 110 : 40;
          const r = crest(W, H + (l ? 6 : -1) * k, (l ? 26 : 34) * k, l ? 0.021 : 0.014, 713 + l);
          for (let i = 0; i < W; i++) {
            const x = (i - W * 0.5) / kx;
            const y0 = r[i] + (l ? 14 * Math.exp(-sq((x + 8) / 30)) : 4) * k;
            for (let j = Math.max(0, Math.floor(y0)); j < H; j++) crust(st, i, j, l ? DEEP_ROCK : FAR_ROCK, 715 + l, 0.2 - 0.3 * clamp((j - y0) / (18 * k), 0, 1), l ? 1 : 0.5);
          }
          if (l) for (let q = 0; q < 26; q++) {
            const x = rand(-78, 78);
            const i = clamp(Math.floor(X(x)), 0, W - 1);
            const y0 = r[i] + 14 * Math.exp(-sq((x + 8) / 30)) * k;
            if (y0 < H) coral(i, y0 + u, rand(4, 9) * k, Math.random() < 0.6 ? 1 : 0, pick([[[8, 40, 76], [70, 190, 226]], [[34, 22, 84], [140, 120, 236]], [[10, 56, 66], [96, 226, 196]]]));
          }
        }
        SOLID = 0;
        MASK = null;
      });
      st.school = [];
      for (let q = 0; q < 70; q++) st.school.push({ x: rand(-22, 22), y: rand(-6, 6), ph: rand(0, TAU) });
      st.dust = dust(st, 240);
      st.b = bubbles(st, 5);
    },
    under(st, t, dt) {
      sunTick(st, t);
      drawBase(st);
      const k = st.k;
      const sx = st.sun.x;
      // the window: a bright disc of sky, its rim torn by the swell
      const rx = 58 * k;
      const ry = 23 * k;
      const cy = -5 * k;
      const bx = sx + (((t * 1.1 + 40) % 130) - 65) * k; // the boat
      for (let j = 0; j < cy + ry * 1.25; j++) {
        for (let i = Math.max(0, Math.floor(sx - rx * 1.2)); i < Math.min(st.cols, sx + rx * 1.2); i++) {
          const dx = (i - sx) / rx;
          const dy = (j - cy) / ry;
          const w = vnoise((i / R.u) * 0.1 + t * 0.25, (j / R.u) * 0.22 - t * 0.2, 717);
          const d = hypot2(dx, dy) + (w - 0.5) * 0.34;
          if (d > 1.12) continue;
          const c = caustics((i / R.u) * 0.12, (j / R.u) * 0.26, t * 1.4, 719);
          const a = smooth(1.12, 0.72, d) * (0.42 + 0.5 * c + 0.4 * smooth(0.8, 0, d));
          if (a > 0.03) paint(i, j, mixInto(SEG_C, OCEAN_BLUE, SKY_WHITE, clamp(1.15 - d + c * 0.4, 0, 1)), Math.min(0.96, a));
        }
      }
      for (let q = -7; q <= 7; q += 0.5) {
        const h = 1.7 * Math.sqrt(Math.max(0, 1 - sq(q / 7.2)));
        seg(bx + q * k, 5 * k - h * k, bx + q * k, 5 * k + h * k + Math.sin(t * 0.9) * 0.3 * k, 0.6 * k, 0.6 * k, HULL, HULL, 0.9);
      }
      sunRays(st, t, OCEAN_BLUE, OCEAN_HI, 0.72);
      const cx = ((t * 2.2 * R.u) % (st.cols * 1.5)) - st.cols * 0.25;
      const sy = st.rows * (0.64 + 0.05 * Math.sin(t * 0.13));
      for (const f of st.school) {
        const x = cx + (f.x + Math.sin(t * 0.4 + f.ph) * 2.5) * k;
        const y = sy + (f.y + Math.cos(t * 0.33 + f.ph * 2) * 1.6) * k;
        const l = Math.pow(Math.max(0, Math.sin(t * 1.1 + f.x * 0.22 + f.y * 0.3)), 5);
        seg(x, y, x + 1.7 * R.u, y, 0.4, 0.5 * R.u, OCEAN_BLUE, l > 0.3 ? OCEAN_HI : OCEAN_BLUE, 0.3 + 0.6 * l);
      }
      netOn(st, t, OCEAN_HI, 0.8, st.rows * 0.6);
      drawDust(st, st.dust, t, dt, OCEAN_HI);
      drawBubbles(st, st.b, t, dt);
    },
    over(st, t) {
      sunRays(st, t, OCEAN_BLUE, OCEAN_HI, 0.24, true);
    },
  },

  // a drowned temple under a hole in the roof of a cave: one great shaft of day
  // falls on its steps, a stone face watches from the moss
  axolotl: {
    init(st) {
      const W = st.cols;
      const H = st.rows;
      const u = R.u;
      const k = H / 100;
      const kx = Math.min(k, W / 150);
      st.k = k;
      const X = (x) => W * 0.5 + x * kx;
      sunInit(st, X(12), -9 * k, 98 * k, 0.5, 721);
      bake(st, () => {
        MASK = st.mask;
        halo(X(12), -8 * k, 66 * k, [46, 190, 158], 0.95, 1.2);
        halo(X(16), 62 * k, 66 * k, [10, 82, 80], 0.75, 0.9);
        // the far wall of the cave, soft with distance
        SOLID = 30;
        for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
          const x = (i - W * 0.5) / kx;
          const open = 30 + 16 * (vnoise((j / k) * 0.06 + 20, 1, 723) - 0.5) * 2 + (j / k) * 0.12;
          if (Math.abs(x - 12) > open) crust(st, i, j, CAVE_FAR, 725, 0.1 + 0.2 * smooth(open + 26, open, Math.abs(x - 12)), 0.7);
        }
        // the pyramid: five steps, a stair up the middle, a small house on top
        SOLID = 80;
        const px = 26;
        for (let l = 0; l < 6; l++) {
          const w = l === 5 ? 8.5 : 42 - l * 6.6;
          const y1 = 101 - l * 7.4;
          const h = l === 5 ? 9 : 7.4;
          for (let j = Math.floor((y1 - h) * k); j < Math.min(H, y1 * k); j++) {
            const y = (j / k - (y1 - h)) / h;
            for (let i = Math.max(0, Math.floor(X(px - w))); i < Math.min(W, X(px + w)); i++) {
              const x = (i - W * 0.5) / kx - px;
              const ax = Math.abs(x);
              const stair = ax < 5.4 && l < 5;
              const row = Math.floor(y * 3);
              const joint = y * 3 - row < 0.16 || ((x + (row & 1) * 1.7 + 200) / 3.4) % 1 < 0.1;
              let lit = 0.34 - 0.18 * y - (joint ? 0.2 : 0);
              if (stair) lit = (y * 4) % 1 < 0.42 ? 0.6 : 0.2;
              else if (ax < 6.6 && l < 5) lit += 0.14; // the balustrade
              else if (l < 5 && y > 0.3 && y < 0.72) {
                // a carved band of stepped spirals
                const g = ((ax + 100) / 4.2) % 1;
                const z = (y - 0.3) / 0.42;
                if ((g < 0.18 && z > 0.1) || (z > 0.82 && g < 0.72) || (g > 0.56 && g < 0.72 && z > 0.36) || (z > 0.36 && z < 0.54 && g > 0.34 && g < 0.72)) lit += 0.26;
              }
              if (l === 5 && ax < 2.2 && y > 0.36) {
                lay(i, j, [3, 14, 16], 1);
                continue;
              }
              crust(st, i, j, TEMPLE, 727, lit, 0.45);
              // moss on every tread, hanging over the edge
              if (y < 0.12 + 0.3 * vnoise(x * 0.7 + 60, l, 729) && !(stair && l < 4)) crust(st, i, j, MOSS_STONE, 731, 0.4, 0.8);
            }
          }
        }
        // the stone face, half sunk on the left, looking up
        SOLID = 100;
        const fx = -43;
        const fy = 78;
        for (let j = Math.floor((fy - 22) * k); j < H; j++) for (let i = Math.max(0, Math.floor(X(fx - 21))); i < X(fx + 21); i++) {
          const x = (i - W * 0.5) / kx - fx;
          const y = j / k - fy;
          const q = Math.pow(Math.abs(x) / 18.5, 3) + Math.pow(Math.abs(y - 3) / 23, 3);
          if (q > 1 + 0.1 * (vnoise(x * 0.4 + 30, y * 0.4 + 30, 733) - 0.5)) continue;
          const ax = Math.abs(x);
          let lit = 0.58 + 0.014 * x - 0.006 * y - 0.3 * Math.pow(q, 3);
          if (y < -10.5) lit += (((x + 60) / 3.6) % 1 < 0.14 ? -0.25 : 0.08) + (Math.abs(y + 11.2) < 0.7 ? 0.25 : 0); // the headdress
          const eye = hypot2(ax - 7.4, (y + 3) * 1.15);
          if (eye < 5.2) lit = eye > 4 ? lit + 0.32 : eye > 2.4 ? 0 : eye > 1.2 ? lit + 0.4 : 0;
          if (ax < 2.4 + Math.max(0, y) * 0.22 && y > -7 && y < 6.5) lit += ax > 2.2 ? -0.4 : 0.3 - 0.08 * ax; // nose
          if (y > 9 && y < 15.5 && ax < 11.5) {
            const tooth = ((x + 60) / 3.3) % 1;
            lit = y < 9.8 || y > 14.7 ? lit + 0.2 : tooth < 0.2 ? 0 : y > 11.9 && y < 12.8 ? 0 : lit + 0.3;
          }
          if (ax > 14.5 && y > -8) lit += Math.abs(hypot2(ax - 16.4, y - 3) - 2.6) < 0.7 ? 0.24 : -0.05; // ear plugs
          crust(st, i, j, TEMPLE, 735, lit, 0.5);
          if (vnoise(x * 0.16 + 70, y * 0.16 + 70, 737) + (y < -14 ? 0.14 : 0) + (ax > 14 ? 0.08 : 0) > 0.74) crust(st, i, j, MOSS_STONE, 739, 0.36, 0.9);
        }
        for (let q = 0; q < 22; q++) {
          const x = q % 2 ? rand(-78, -20) : rand(-20, 78);
          const r = rand(2.4, 6.5) * k;
          boulder(X(x), H - r * 0.2, r * 1.4, r, [8, 26, 28], [70, 128, 118], [[12, 66, 44], [124, 206, 110]], q);
        }
        sunGrade(st, 0.17, 1.35);
        // the mouth of the cave, black against the light
        SOLID = 200;
        for (let i = 0; i < W; i++) {
          const x = (i - W * 0.5) / kx;
          const d = Math.abs(x - 12);
          const g = smooth(17, 34, d);
          const s = Math.pow(vnoise((i / u) * 0.2, 3, 5), 3.2) * 34 + vnoise((i / u) * 0.05, 9, 6) * 13;
          const y = g * (4 + s * (0.35 + d * 0.011)) * k;
          for (let j = 0; j < y; j++) lay(i, j, mixInto(SEG_C, [2, 6, 8], [10, 34, 36], Math.pow(j / y, 3)), 1);
          if (y > 1) lay(i, y, [120, 230, 196], 0.65 * Math.exp(-d / 34));
        }
        for (const s of [-1, 1]) for (let j = 0; j < H; j++) {
          const w = (9 + 11 * vnoise((j / k) * 0.07 + 10, s, 741) + 7 * vnoise((j / k) * 0.25 + 10, s, 742) - (s > 0 ? 4 : 0)) * k;
          for (let q = 0; q < w; q++) lay(s < 0 ? q : W - 1 - q, j, mixInto(SEG_C, [2, 5, 7], [8, 26, 28], Math.pow(q / w, 5)), 1);
          lay(s < 0 ? w : W - 1 - w, j, [70, 170, 150], 0.3 * smooth(100, 20, j / k));
        }
        SOLID = 0;
        MASK = null;
      });
      st.weed = weeds(st, 26, 8, 24, [4, 40, 34], [70, 180, 96], (q) => rand(0.06, 0.94));
      st.roots = [];
      for (let q = 0; q < 17; q++) {
        const x = (q % 2 ? rand(-40, -7) : rand(31, 66)) + rand(-2, 2);
        st.roots.push({ x: X(x), l: rand(14, 44) * k, ph: rand(0, TAU) });
      }
      st.dust = dust(st, 260);
      st.b = bubbles(st, 7);
      // leaves lying on the surface, dark against the sky
      st.pads2 = [];
      for (let q = 0; q < 12; q++) st.pads2.push({ x: rand(-20, 44), r: rand(2, 4.6), ph: rand(0, TAU) });
    },
    under(st, t, dt) {
      sunTick(st, t);
      drawBase(st);
      const k = st.k;
      sunRays(st, t, CAVE_LIGHT, CAVE_SUN, 0.95);
      surface(st, t, CAVE_LIGHT, CAVE_SUN, 6, 0.6);
      sunDisc(st, t, 8 * k, CAVE_LIGHT, [250, 255, 226]);
      for (const p of st.pads2) {
        const x = st.cols * 0.5 + (p.x + Math.sin(t * 0.12 + p.ph) * 1.5) * k;
        disc(x, 1.2 * k + Math.sin(t * 0.7 + p.ph) * 0.3 * k, p.r * k, 1.1 * k, LILY_DARK, 0.92);
        seg(x, 1.5 * k, x + Math.sin(t * 0.4 + p.ph) * 2 * k, 15 * k, 0.45, 0.35, LILY_DARK, CAVE_LIGHT, 0.4);
      }
      netOn(st, t, CAVE_SUN, 0.95, st.rows * 0.4);
      for (const r of st.roots) {
        let px = r.x;
        let py = 0;
        for (let n = 1; n <= 8; n++) {
          const p = n / 8;
          const nx = r.x + Math.sin(t * 0.5 + r.ph + p * 2) * 2.4 * p * R.u;
          const ny = r.l * p;
          const l = clamp(sunCell(st, nx, ny) * 2, 0, 1);
          mixInto(LW_A, ROOT_LO, CAVE_SUN, l * 0.7);
          seg(px, py, nx, ny, 0.5, 0.5, LW_A, LW_A, 0.9);
          if (n > 2) disc(nx + (n & 1 ? 1 : -1) * 0.8 * R.u, ny, 0.7 * R.u, 0.5 * R.u, LW_A, 0.8);
          px = nx;
          py = ny;
        }
      }
      litWeeds(st, st.weed, t, 1, [214, 255, 150]);
      drawDust(st, st.dust, t, dt, CAVE_SUN);
      drawBubbles(st, st.b, t, dt);
    },
    over(st, t) {
      sunRays(st, t, CAVE_LIGHT, CAVE_SUN, 0.26, true);
    },
  },

  // a cloud forest gorge: water falling through three terraces, sun pouring in over
  // the rim, a rainbow standing in the spray and flowers crowding every ledge
  hummingbird: {
    init(st) {
      const W = st.cols;
      const H = st.rows;
      const u = R.u;
      const k = (st.k = H / 100);
      const kx = Math.min(k, W / 150);
      const X = (x) => W * 0.5 + x * kx;
      const half = W / kx / 2;
      sunInit(st, X(-46), -24 * k, 124 * k, 0.95, 921);
      // where the water runs: [centre, half width, top, bottom] of each fall
      st.falls = [[18, 5.5, 13, 41], [14, 9, 43, 66], [20, 15, 68, 86]].map(([x, w, a, b]) => ({ x: X(x), w: w * k, y0: a * k, y1: b * k }));
      st.pool = Math.round(86 * k);
      bake(st, () => {
        MASK = st.mask;
        halo(X(-30), -20 * k, 100 * k, [70, 160, 100], 0.6, 0.9);
        halo(X(16), 34 * k, 60 * k, [70, 190, 170], 0.7, 1);
        halo(X(10), 80 * k, 90 * k, [12, 84, 92], 0.6, 0.6);
        // cliffs: far ones veiled in mist, then the gorge itself
        for (let l = 0; l < 3; l++) {
          SOLID = [24, 60, 110][l];
          for (let j = 0; j < H; j++) {
            const y = j / k;
            for (let i = 0; i < W; i++) {
              const x = (i - W * 0.5) / kx - 17;
              const n = 7 * (vnoise(y * 0.07 + 20, l * 5 + (x < 0 ? 0 : 3), 923) - 0.5) + 4 * (vnoise(y * 0.28 + 20, l * 5 + (x < 0 ? 0 : 3), 924) - 0.5) + (Math.floor(y / 9 + l) % 2 ? 1.6 : 0);
              const gap = [7, 12, 26][l] + n + [4, 10, 13][l] * smooth(12, 88, y) + (l === 2 ? 26 * smooth(62, 6, y) : [20, 14][l] * smooth(18, 2, y));
              const top = [10, 8, 0][l] + 5 * vnoise(x * 0.12 + 40, l, 925);
              if (Math.abs(x) < gap || y < top) continue;
              const d = Math.abs(x) - gap;
              crust(st, i, j, l === 0 ? [[26, 84, 84], [64, 146, 124], [176, 226, 170]] : l === 1 ? FALLS_FAR : FALLS_ROCK, 927 + l, 0.34 - 0.2 * clamp(d / 22, 0, 1), 0.8);
            }
          }
          // trees and tree ferns clinging to the walls, one above the other
          const list = [];
          for (let q = 0; q < [150, 120, 95][l]; q++) list.push([rand(-half, half), rand(4, 92), rand(2.6, 5.4) * [0.8, 1.15, 1.7][l]]);
          list.sort((a, b) => a[1] - b[1]);
          for (const [x, y, r] of list) {
            const at = Math.floor(y * k) * W + Math.floor(X(x));
            if (st.mask[at] !== SOLID) continue;
            const f = clamp(0.22 + 0.95 * st.sunF[at] - (l === 2 ? 0.12 : 0), 0.1, 1);
            foliage(X(x), y * k, r * k, l === 0 ? [[24, 92, 88], [70, 160, 124], [190, 240, 170]] : l === 1 ? [[8, 48, 46], [36, 118, 78], [170, 226, 110]] : [[3, 20, 22], [18, 76, 50], [146, 206, 84]], f, q8(x, y));
          }
          // mist pooled behind each plane
          if (l < 2) for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
            const n = vnoise((i / k) * 0.03 + 7, (j / k) * 0.05 + 7, 931 + l);
            lum(i, j, [70, 170, 160], (0.17 - 0.06 * l) * n * smooth(6, 60, j / k) * Math.exp(-sq((i - X(14)) / (62 * k))));
          }
        }
        // rock shelves the falls break on
        SOLID = 120;
        for (const f of st.falls) for (let q = 0; q < 9; q++) {
          const x = f.x + (q / 8 - 0.5) * f.w * 3;
          boulder(x + rand(-1, 1) * k, f.y1 + rand(0, 2.2) * k, rand(2.6, 5) * k, rand(1.6, 3) * k, [6, 26, 28], [96, 140, 110], [[8, 58, 34], [140, 216, 90]], q + 933);
        }
        sunGrade(st, 0.3, 0.78);
        // the pool
        SOLID = 0;
        for (let j = st.pool; j < H; j++) for (let i = 0; i < W; i++) {
          const d = (j - st.pool) / (H - st.pool);
          const e = Math.exp(-sq((i - X(18)) / (46 * k)));
          lay(i, j, [mixInto(SEG_C, [10, 66, 72], [2, 18, 26], d)[0] + 40 * e * (1 - d), SEG_C[1] + 90 * e * (1 - d), SEG_C[2] + 84 * e * (1 - d)], 1);
        }
        MASK = null;
      });
      bakeTop(st, () => {
        // the bank under our feet: fronds and flowers, sunlit on the left
        const G = [[[3, 20, 22], [30, 104, 84]], [[4, 28, 20], [70, 170, 72]], [[4, 22, 14], [150, 220, 80]]];
        for (let l = 0; l < 3; l++) for (let q = 0; q < 11; q++) {
          const s = q & 1 ? 1 : -1;
          const e = Math.random();
          frond(X(s * (half + 5 - e * 30)), (103 + l * 2) * k, (34 - e * 12 - l * 4) * k, -Math.PI / 2 - s * rand(0.1, 0.85), -s * rand(0.5, 1.5), G[l], (s < 0 ? 1 : 0.62) * (0.7 + 0.15 * l));
        }
        for (const [x, y, s, d, l] of [[-half + 12, 66, 1, 1, 1], [-half + 24, 76, 0.85, -1, 1], [half - 10, 70, 1, -1, 0.75]]) heliconia(X(x), y * k, s * k, d, l);
        const P = [[[196, 18, 92], [255, 150, 190], [110, 6, 50]], [[236, 92, 24], [255, 214, 110], [150, 20, 40]], [[150, 60, 206], [240, 190, 255], [70, 16, 110]], [[226, 214, 226], [255, 255, 250], [206, 30, 90]]];
        for (const [x, y, r, c, l] of [[-half + 7, 84, 6, 0, 1], [-half + 20, 91, 5.4, 1, 1], [-half + 34, 95, 4.6, 3, 1], [-half + 4, 97, 5, 2, 0.9], [half - 7, 87, 6, 2, 0.85], [half - 20, 93, 5.2, 0, 0.85], [half - 34, 97, 4.4, 1, 0.85], [half - 3, 74, 4.4, 3, 0.8]]) hibiscus(X(x), y * k, r * k, rand(0, 1.2), P[c], l);
        // leaves hanging in from the canopy
        for (let q = 0; q < 13; q++) {
          const s = q & 1 ? 1 : -1;
          const e = Math.random();
          frond(X(s * (half + 4 - e * 34)), -5 * k, (26 - e * 10) * k, Math.PI / 2 + s * rand(-0.2, 0.7), s * rand(-0.9, 0.5), G[q % 2], 0.6);
        }
      });
      st.vines = [];
      const n = Math.round(W / k / 11);
      for (let q = 0; q < n; q++) {
        const x = (q + rand(0.1, 0.9)) / n;
        const edge = Math.abs(x - 0.5) * 2;
        st.vines.push({ x: x * W, l: (5 + 34 * edge * edge * rand(0.5, 1)) * k, ph: rand(0, TAU), set: pick([PETAL_SETS[0], PETAL_SETS[1], PETAL_SETS[3]]), k: rand(0.5, 1) });
      }
      st.spray = [];
      for (let q = 0; q < 90; q++) st.spray.push({ f: q % 3, x: rand(-1, 1), v: rand(0.4, 1), ph: rand(0, 1) });
      st.dust = dust(st, 220);
    },
    under(st, t, dt) {
      sunTick(st, t);
      drawBase(st);
      const k = st.k;
      // falling water: long ropes that slide, break and turn to foam
      for (const [n, f] of st.falls.entries()) {
        for (let j = Math.max(0, Math.floor(f.y0)); j < f.y1; j++) {
          const p = (j - f.y0) / (f.y1 - f.y0);
          const w = f.w * (0.72 + 0.34 * p);
          for (let i = Math.floor(f.x - w); i <= f.x + w; i++) {
            const x = (i - f.x) / w;
            const a = vnoise((x * f.w) / k * 1.15 + 30, (j / k) * 0.12 - t * (2.3 + 0.2 * n), 941 + n);
            const b = vnoise((x * f.w) / k * 2.6 + 30, (j / k) * 0.3 - t * 4.4, 945 + n);
            const e = 1 - x * x * x * x;
            const v = clamp((0.62 * a + 0.38 * b) * 1.5 - 0.22 + 0.3 * p * p, 0, 1) * e;
            const l = 0.62 + 0.6 * sunCell(st, i, j);
            if (v > 0.05) paint(i, j, mixInto(LW_A, FALLS_WATER, FALLS_FOAM, v * l), Math.min(0.96, v * 1.25 * l));
          }
        }
        halo(f.x, f.y1, f.w * 1.8, FALLS_WATER, 0.3 + 0.04 * Math.sin(t * 3 + n), 0.42);
      }
      for (const s of st.spray) {
        const f = st.falls[s.f];
        const p = (t * s.v * 0.55 + s.ph) % 1;
        paint(f.x + s.x * f.w * (1.1 + 0.8 * p), f.y1 - (Math.sin(Math.PI * p) * 7 * s.v - p * 2) * k, FALLS_FOAM, 0.7 * (1 - p));
      }
      waterGlints(st, t, st.pool, st.falls[2].x, 16 * k, 34 * k, FALLS_WATER, FALLS_FOAM, FALLS_WATER, 947);
      // the rainbow, standing in the spray
      const rx = st.falls[1].x + 6 * k;
      const ry = 92 * k;
      const ro = 41 * k;
      for (let j = Math.floor(ry - ro); j < 84 * k; j++) for (let i = Math.floor(rx - ro); i <= rx + ro; i++) {
        const d = (ro - hypot2(i + 0.5 - rx, j + 0.5 - ry)) / (1.25 * k);
        if (d < 0 || d >= 6) continue;
        const a = 0.34 * smooth(0, 0.6, Math.sin(((Math.atan2(ry - j, i - rx)) / Math.PI) * Math.PI)) * (0.55 + 0.45 * vnoise(i * 0.05, j * 0.05 - t * 0.2, 949));
        if (a > 0.03) paint(i, j, RAINBOW[d | 0], a);
      }
      sunRays(st, t, FALLS_SUN, FALLS_HI, 0.6);
      for (const v of st.vines) {
        const n = Math.max(3, Math.round(v.l / (3.4 * R.u)));
        let px = v.x;
        let py = -1;
        for (let q = 1; q <= n; q++) {
          const p = q / n;
          const nx = v.x + (Math.sin(t * 0.6 + v.ph + p * 2.2) * 2.6 * p + Math.sin(q * 1.1 + v.ph) * 0.7) * R.u;
          const ny = v.l * p;
          seg(px, py, nx, ny, 0.32 * R.u, 0.32 * R.u, VINE_LO, VINE_HI, 0.75 + 0.25 * p);
          const s = q & 1 ? 1 : -1;
          seg(nx, ny, nx + s * 2.2 * R.u, ny + 1.3 * R.u, 0.95 * R.u, 0.4, VINE_LO, VINE_HI, 0.7 + 0.3 * v.k);
          if (q > 2 && (q + ((v.ph * 9) | 0)) % 3 === 0) bloom(nx - s * 1.2 * R.u, ny, 1.9 * R.u, 5, v.ph, v.set[0], v.set[1], v.set[2], 1);
          px = nx;
          py = ny;
        }
        bloom(px, py + R.u, 2.5 * R.u, 5, v.ph + Math.sin(t * 0.6 + v.ph) * 0.2, v.set[0], v.set[1], v.set[2], 1);
      }
      drawDust(st, st.dust, t, dt, FALLS_HI);
    },
    over(st, t) {
      sunRays(st, t, FALLS_SUN, FALLS_HI, 0.12, true);
      drawTop(st);
    },
  },

  // cosmic horror: an eye as large as the wreck it has come to look at, a hill of
  // red flesh fading into green water, and one diver with a lamp
  squid: {
    init(st) {
      const W = st.cols;
      const H = st.rows;
      const b = (st.beast = makeLeviathan(st));
      bake(st, () => paintAbyss(st, b, W, H));
      st.m = motes(st, 110, { vx: 0.25, vy: 0.5, a: 0.55, blink: 0.5, glow: false, colours: [[130, 200, 180], [90, 150, 140], [190, 220, 200]] });
      st.air = [];
    },
    under(st, t, dt) {
      drawBase(st);
      drawAbyss(st, t, dt);
      drawMotes(st, st.m, t, dt);
    },
    over(st, t) {
      // the arm that comes round behind the diver passes in front of everything
      creepingArm(st.beast, t);
    },
  },

  // under the Antarctic ice: the sun comes down through one wide hole in the pack,
  // blue facets glow around it, penguins dive in from above
  whale: {
    init(st) {
      const W = st.cols;
      const H = st.rows;
      const u = R.u;
      const k = (st.k = H / 100);
      const kx = Math.min(k, W / 150);
      const X = (x) => W * 0.5 + x * kx;
      const half = W / kx / 2;
      const hole = 20; // where the ice is open
      sunInit(st, X(hole), -24 * k, 126 * k, 0.72, 987);
      bake(st, () => {
        MASK = st.mask;
        halo(X(hole), -18 * k, 112 * k, [26, 146, 190], 0.95, 0.9);
        halo(X(-10), 46 * k, 100 * k, [6, 52, 104], 0.6, 0.8);
        // bergs far off, dissolving in the blue
        for (let l = 0; l < 2; l++) {
          SOLID = 24 + l * 16;
          for (let i = 0; i < W; i++) {
            const x = (i - W * 0.5) / kx;
            const y = (12 + 40 * Math.pow(vnoise(x * (0.03 + l * 0.012) + 40, l, 989), 1.8) + 5 * vnoise(x * 0.17 + 40, l, 990)) * smooth(6, 30, Math.abs(x - hole)) * (l ? 0.85 : 1.15);
            for (let j = 0; j < y * k; j++) {
              const p = j / (y * k);
              const w = vnoise(x * 0.16 + 40, (j / k) * 0.07 + x * 0.05 + 40, 991 + l);
              lay(i, j, mixInto(SEG_C, l ? [58, 158, 196] : [40, 128, 172], l ? [10, 62, 104] : [12, 66, 112], clamp(p * 0.8 + (w > 0.5 ? 0.25 : 0), 0, 1)), 0.95);
            }
            lay(i, y * k, [120, 220, 236], 0.3);
          }
        }
        // the seabed: slopes of dark rock crowded with cold-water life
        SOLID = 100;
        st.floor = crest(W, H + 1 * k, 17 * k, 0.02, 993);
        for (let i = 0; i < W; i++) for (let j = Math.max(0, Math.floor(st.floor[i])); j < H; j++) crust(st, i, j, POLAR_ROCK, 995, 0.3 - 0.02 * (j - st.floor[i]) / k, 0.9);
        for (let q = 0; q < Math.round(W / k / 5); q++) {
          const i = clamp(Math.floor(rand(0, W)), 0, W - 1);
          const y = st.floor[i] + rand(0, 5) * k;
          const C = pick([[[96, 26, 44], [255, 138, 120]], [[110, 60, 14], [255, 206, 104]], [[70, 30, 100], [206, 150, 255]], [[90, 100, 110], [240, 250, 250]]]);
          if (q % 3) coral(i, y, rand(3.5, 9) * k, pick([0, 1, 2]), C);
          else for (let m = 0; m < 5; m++) disc(i + rand(-3, 3) * k, y - rand(0, 1.6) * k, rand(0.7, 1.5) * k, rand(0.6, 1.2) * k, C[0], 1, C[1]);
        }
        sunGrade(st, 0.42, 1.35);
        // the pack itself, close overhead: facets, seams, keels hanging down
        SOLID = 170;
        const keels = [[-half + 9, 17, 42], [-half + 40, 11, 19], [-9, 8, 11], [half - 12, 16, 37], [half - 33, 8, 14]];
        for (let i = 0; i < W; i++) {
          const x = (i - W * 0.5) / kx;
          let y = 6 + 5 * vnoise(x * 0.09 + 40, 1, 997);
          for (const [kx, kw, kh] of keels) {
            const d = Math.abs(x - kx) / kw;
            if (d < 1) y = Math.max(y, kh * Math.pow(1 - d, 0.9) * (0.8 + 0.35 * vnoise(x * 0.24 + 40, kx, 998)));
          }
          y *= smooth(10, 15.5, Math.abs(x - hole) + 1.6 * vnoise(x * 0.4 + 40, 5, 999));
          if (y < 0.4) continue;
          for (let j = 0; j < y * k; j++) {
            const yy = j / k;
            const w = worley(x * 0.135 + yy * 0.05 + 60, yy * 0.105 - x * 0.02 + 60, 1001);
            const e = w.b - w.a;
            const s = x < hole ? 1 : -1;
            // each facet is a flat plane: one shade, tilted toward the hole or away
            let l = 0.28 + 0.5 * w.id + 0.22 * w.x * s + 0.35 * Math.exp(-Math.abs(x - hole) / 40) - 0.012 * yy;
            if (e < 0.05) l += 0.3;
            const lower = 1 - clamp((y - yy) / 2.2, 0, 1);
            l = clamp(l + 0.24 * lower, 0, 1);
            if (l < 0.55) mixInto(SEG_C, [8, 50, 98], [62, 160, 206], l / 0.55);
            else mixInto(SEG_C, [62, 160, 206], [226, 255, 252], (l - 0.55) / 0.45);
            lay(i, j, SEG_C, 1);
          }
          lay(i, y * k, [206, 255, 252], 0.85);
        }
        SOLID = 0;
        MASK = null;
        halo(X(hole), 0, 30 * k, [150, 246, 244], 0.55, 0.9);
      });
      st.pod = { x: rand(0, 1) * W, y: 60 * k };
      st.krill = [];
      for (let g = 0; g < 3; g++) {
        const cl = { x: rand(0.1, 0.9) * W, y: rand(0.45, 0.82) * H, ph: rand(0, TAU), list: [] };
        for (let q = 0; q < 90; q++) cl.list.push({ a: rand(0, TAU), d: Math.pow(Math.random(), 0.7), ph: rand(0, TAU), c: Math.random() });
        st.krill.push(cl);
      }
      st.birds = [];
      for (let q = 0; q < 6; q++) st.birds.push({ ph: q * 0.9 + rand(0, 0.4), s: rand(0.75, 1.15), r: rand(0.8, 1.25), v: rand(0.85, 1.1), z: rand(0, TAU) });
      st.dust = dust(st, 260);
      st.b = bubbles(st, 9);
    },
    under(st, t, dt) {
      const u = R.u;
      const k = st.k;
      sunTick(st, t);
      drawBase(st);
      // three more whales, so far away they are only shapes
      st.pod.x += 0.55 * u * dt;
      if (st.pod.x > st.cols + 70 * k) st.pod.x = -70 * k;
      for (let q = 0; q < 3; q++) {
        const x = st.pod.x - q * 23 * k;
        const y = st.pod.y + (q === 1 ? -9 : q * 3) * k + Math.sin(t * 0.3 + q * 2) * 1.5 * k;
        const s = (1 - q * 0.16) * k;
        for (let m = -9; m <= 7; m++) {
          const w = (m > 0 ? 2.1 * Math.sqrt(Math.max(0, 1 - sq(m / 7.6))) : 2.1 * Math.pow(1 + m / 9.4, 1.1) + 0.2) * s;
          const yy = y + Math.sin(t * 0.7 + q + m * 0.24) * (m < 0 ? -m * 0.1 : 0) * s;
          seg(x + m * s, yy - w * 0.7, x + m * s, yy + w * 0.9, 0.6 * s, 0.6 * s, FAR_WHALE, FAR_WHALE, 0.4);
        }
        seg(x + 2 * s, y + 1.4 * s, x - 2 * s, y + 6 * s, 0.7 * s, 0.4 * s, FAR_WHALE, FAR_WHALE, 0.5);
      }
      sunRays(st, t, POLAR_RAY, POLAR_HI, 0.72);
      sunDisc(st, t, 7 * k, POLAR_RAY, POLAR_HI);
      netOn(st, t, POLAR_HI, 0.8, st.rows * 0.6);
      for (const cl of st.krill) {
        cl.x += 0.9 * u * dt;
        if (cl.x > st.cols + 24 * u) cl.x = -24 * u;
        for (const q of cl.list) {
          const x = cl.x + Math.cos(q.a + 0.15 * Math.sin(t * 0.4 + q.ph)) * q.d * 17 * u;
          const y = cl.y + Math.sin(q.a + t * 0.05 + cl.ph) * q.d * 6 * u + Math.sin(t * 2 + q.ph) * 0.5 * u;
          paint(x, y, q.c > 0.5 ? KRILL : KRILL_HI, 0.35 + 0.45 * Math.max(0, Math.sin(t * 1.4 + q.ph)));
          if (q.c > 0.6) paint(x - 1, y, KRILL, 0.35);
        }
      }
      // the penguins loop down out of the light and back up for air
      for (const b of st.birds) {
        const a = t * 0.34 * b.v + b.ph;
        const px = (q) => st.sun.x + (Math.sin(q) * 30 + Math.sin(q * 2.3 + b.z) * 7) * b.r * k;
        const py = (q) => (21 - Math.cos(q * 2) * 17 * b.r + Math.sin(q * 1.7 + b.z) * 3) * k;
        const x = px(a);
        const y = py(a);
        penguin(x, y, Math.atan2(py(a + 0.02) - y, px(a + 0.02) - x), 0.85 * b.s * k, t, b.z);
      }
      drawDust(st, st.dust, t, dt, POLAR_HI);
      drawBubbles(st, st.b, t, dt);
    },
    over(st, t) {
      sunRays(st, t, POLAR_RAY, POLAR_HI, 0.16, true);
    },
  },

  // a sun breaking through a canyon of burning clouds, and the line of light that
  // falls from it. The phoenix itself hangs in the middle, in front of the disc
  phoenix: {
    init(st) {
      const W = st.cols;
      const H = st.rows;
      const u = R.u;
      const k = Math.min(H / 100, W / 150);
      const cx = W * 0.5;
      const cy = H * 0.24;
      st.k = k;
      st.sx = cx;
      st.sy = cy;
      bake(st, () => {
        // the sky, brushed outward from the sun; it goes black toward the corners
        for (let j = 0; j < H; j++) {
          for (let i = 0; i < W; i++) {
            const dx = (i + 0.5 - cx) / k;
            const dy = (j + 0.5 - cy) / k;
            const d = hypot2(dx, dy * 1.12);
            const an = Math.atan2(dy, dx);
            const n = 0.6 * vnoise(Math.cos(an) * 5 + 40, Math.sin(an) * 5 + d * 0.035 + 40, 611) + 0.4 * vnoise(Math.cos(an) * 14 + 40, Math.sin(an) * 14 + d * 0.09 + 40, 612);
            const h = d * (0.72 + 0.62 * n);
            if (h < 13) mixInto(SEG_C, DAWN[0], DAWN[1], h / 13);
            else if (h < 23) mixInto(SEG_C, DAWN[1], DAWN[2], (h - 13) / 10);
            else if (h < 41) mixInto(SEG_C, DAWN[2], DAWN[3], (h - 23) / 18);
            else mixInto(SEG_C, DAWN[3], BG, Math.min(1, (h - 41) / 34));
            lay(i, j, SEG_C, 1);
          }
        }
        halo(cx, cy, 26 * k, DAWN[0], 0.5);
        // four curtains of cloud, each nearer, darker, and open in the middle
        for (let l = 0; l < 5; l++) cumulus(st, l, cx, cy, k, W, H);
      });
      st.mist = [];
      for (let q = 0; q < 6; q++) st.mist.push({ x: rand(0, W), y: H * rand(0.6, 0.98), w: rand(26, 60) * u, h: rand(1.6, 3.6) * u, v: rand(0.4, 1.3), a: rand(0.1, 0.22) });
      st.m = motes(st, 70, { vx: 0.5, vy: -1.6, a: 0.95, blink: 1.7, ch: "*'·", colours: [PHX_GOLD, PHX_FLAME, PHX_WHITE, PHX_RED] });
    },
    under(st, t, dt) {
      drawBase(st);
      const k = st.k;
      const x = st.sx;
      const y = st.sy;
      const fl = Math.max(0, 1 - (t - phx.flareAt) / 2.6);
      const b = 1 + 0.06 * Math.sin(t * 0.9) + 0.5 * fl * fl;
      // the disc and its corona
      halo(x, y, 34 * k * b, DAWN[1], 0.34 + 0.3 * fl);
      halo(x, y, 17 * k * b, DAWN[0], 0.8);
      disc(x, y, 9.5 * k, 9.5 * k, PHX_WHITE, 0.96);
      // long blades of light, slowly breathing, never quite still
      for (let q = 0; q < 16; q++) {
        const a = (q / 16) * TAU + 0.02 * Math.sin(t * 0.3 + q);
        const L = (q % 4 === 0 ? 62 : q % 2 ? 30 : 44) * k * (0.86 + 0.14 * Math.sin(t * 0.7 + q * 2.1)) * (1 + 0.55 * fl);
        const c = Math.cos(a);
        const s = Math.sin(a);
        const w = (q % 2 ? 0.8 : 1.5) * k;
        for (let m = 9 * k; m < L; m += 0.8) {
          const p = m / L;
          const r = w * (1 - p);
          for (let o = -r; o <= r; o += 0.8) paint(x + c * m - s * o, y + s * m + c * o, m < L * 0.45 ? PHX_WHITE : PHX_GOLD, (0.7 + 0.3 * fl) * Math.pow(1 - p, 1.2));
        }
      }
      // the line that falls from it to the bottom of the world, and faint circles
      for (let j = 0; j < st.rows; j++) {
        const d = Math.abs(j - y) / st.rows;
        const a = (0.7 + 0.3 * fl) * (1 - 0.62 * d) * (0.85 + 0.15 * Math.sin(j * 0.12 - t * 2.4));
        paint(x, j, PHX_WHITE, a);
        paint(x - 1, j, PHX_GOLD, a * 0.34);
        paint(x + 1, j, PHX_GOLD, a * 0.34);
      }
      for (let q = 0; q < 3; q++) {
        const R0 = [52, 66, 81][q] * k;
        const half = 0.52 - q * 0.09;
        const turn = Math.PI / 2 + 0.24 * Math.sin(t * 0.05 * (q + 1) + q);
        for (let a = -half; a < half; a += 0.8 / R0) paint(x + Math.cos(turn + a) * R0, y + Math.sin(turn + a) * R0, PHX_GOLD, 0.4 * (1 - Math.abs(a) / half) * (1 + fl));
      }
      if (fl > 0) {
        // a wave of light rolling out over the clouds
        const r = (1 - fl) * 120 * k;
        const n = Math.ceil(TAU * r);
        for (let q = 0; q < n; q++) for (let w = 0; w < 3; w++) paint(x + Math.cos((q / n) * TAU) * (r - w), y + Math.sin((q / n) * TAU) * (r - w), w ? PHX_FLAME : PHX_GOLD, fl * (w ? 0.3 : 0.6));
      }
      driftMist(st, dt, SUN_MIST);
      drawMotes(st, st.m, t, dt);
    },
  },

  // a seagrass meadow late in the day: low golden light coming through the blades,
  // every edge on fire, and black grass close to the eye
  seahorse: {
    init(st) {
      const W = st.cols;
      const H = st.rows;
      const u = R.u;
      const k = H / 100;
      const kx = Math.min(k, W / 150);
      st.k = k;
      const X = (x) => W * 0.5 + x * kx;
      sunInit(st, X(-30), -7 * k, 112 * k, 1.05, 751);
      st.floor = crest(W, H - 4 * k, 7 * k, 0.03, 171);
      bake(st, () => {
        MASK = st.mask;
        halo(X(-30), -8 * k, 60 * k, [226, 150, 54], 0.9, 1);
        halo(X(-14), 14 * k, 92 * k, [24, 120, 96], 0.72, 0.8);
        halo(X(30), 60 * k, 90 * k, [6, 52, 72], 0.6, 0.8);
        // hills of weed far off, dissolving in the haze
        for (let l = 0; l < 2; l++) {
          SOLID = 16 + l * 14;
          const r = crest(W, H * (0.8 + 0.09 * l), 13 * k, 0.028 + 0.012 * l, 753 + l);
          for (let i = 0; i < W; i++) {
            const y = r[i] - 5 * k * Math.pow(vnoise((i / u) * 0.7, l, 755), 2);
            const g = Math.exp(-sq((i - st.sun.x) / (70 * k)));
            for (let j = Math.max(0, Math.floor(y)); j < H; j++) lay(i, j, mixInto(SEG_C, mixInto(BL_A, l ? [8, 62, 60] : [20, 104, 88], [196, 150, 60], 0.5 * g), [3, 26, 32], clamp((j - y) / (20 * k), 0, 1)), 0.95);
          }
        }
        SOLID = 100;
        for (let i = 0; i < W; i++) for (let j = Math.max(0, Math.floor(st.floor[i])); j < H; j++) {
          const d = (j - st.floor[i]) / k;
          const rip = Math.sin(d * 2.2 + Math.sin((i / u) * 0.07) * 2.6 + vnoise((i / u) * 0.1, 2, 757) * 5);
          crust(st, i, j, SAND, 759, 0.42 + 0.2 * rip - 0.02 * d, 0.35);
        }
        for (let q = 0; q < 13; q++) {
          const x = rand(-76, 76);
          const i = clamp(Math.floor(X(x)), 0, W - 1);
          coral(i, st.floor[i] + 2 * k, rand(7, 17) * k, q % 3 === 0 ? 0 : 1, pick([REEF[0], REEF[1], REEF[2], REEF[4]]));
        }
        for (let q = 0; q < 10; q++) {
          const i = rand(0, W - 1);
          if (q % 2) shell(i, st.floor[i | 0] + rand(3, 6) * k, rand(1.3, 2.1) * u, pick([[255, 206, 180], [255, 176, 170], [244, 232, 210]]));
          else starfish(i, st.floor[i | 0] + rand(3, 6) * k, rand(2, 3) * u, rand(0, TAU), pick([[255, 118, 92], [255, 170, 74]]));
        }
        sunGrade(st, 0.32, 1.5);
        SOLID = 0;
        MASK = null;
      });
      const clump = [0.07, 0.24, 0.6, 0.8, 0.95].map((x) => x + rand(-0.03, 0.03));
      st.back = weeds(st, 44, 26, 62, [6, 54, 54], [30, 122, 92], () => rand(0, 1));
      st.weed = weeds(st, 46, 16, 50, [6, 62, 46], [84, 190, 84], () => clamp(pick(clump) + (rand(-1, 1) + rand(-1, 1)) * 0.06, 0, 1));
      st.near = weeds(st, 13, 24, 66, [1, 6, 8], [2, 14, 16], (q) => (q < 0.55 ? rand(-0.01, 0.12) : rand(0.88, 1.01)));
      for (const b of st.near.w) b.w *= 2.3;
      st.dust = dust(st, 260);
      st.b = bubbles(st, 8);
      // out-of-focus discs of light
      st.bokeh = [];
      for (let q = 0; q < 16; q++) st.bokeh.push({ x: rand(0, W), y: rand(0, H * 0.75), r: rand(1.4, 4) * k, ph: rand(0, TAU) });
    },
    under(st, t, dt) {
      sunTick(st, t);
      drawBase(st);
      const k = st.k;
      sunRays(st, t, GOLD_RAY, GOLD_SUN, 0.62);
      surface(st, t, GOLD_RAY, GOLD_SUN, 8, 0.62);
      sunDisc(st, t, 10 * k, GOLD_RAY, [255, 248, 214]);
      for (const b of st.bokeh) {
        const a = clamp(sunCell(st, b.x, b.y) * 1.3, 0, 1) * (0.5 + 0.5 * Math.sin(t * 0.5 + b.ph));
        const x = b.x + Math.sin(t * 0.15 + b.ph) * 3 * k;
        if (a > 0.06) for (let j = Math.floor(b.y - b.r); j <= b.y + b.r; j++) for (let i = Math.floor(x - b.r); i <= x + b.r; i++) {
          const d = hypot2(i + 0.5 - x, j + 0.5 - b.y) / b.r;
          if (d < 1) paint(i, j, GOLD_SUN, a * (d > 0.76 ? 0.34 : 0.15));
        }
      }
      litWeeds(st, st.back, t * 0.8, 0.85, GOLD_RAY, 0.8);
      netOn(st, t, GOLD_SUN, 0.85, st.rows * 0.7);
      litWeeds(st, st.weed, t, 1, [236, 255, 130]);
      drawDust(st, st.dust, t, dt, GOLD_SUN);
      drawBubbles(st, st.b, t, dt);
    },
    over(st, t) {
      sunRays(st, t, GOLD_RAY, GOLD_SUN, 0.2, true);
      litWeeds(st, st.near, t * 0.7, 1, GOLD_RAY, 0.55);
    },
  },

  // midsummer night in a forest older than anyone: moonlight slanting between the
  // trunks, a stream full of reflections, and lanterns waking up all the way back
  fireflies: {
    init(st) {
      const W = st.cols;
      const H = st.rows;
      const u = R.u;
      const k = (st.k = H / 100);
      const kx = Math.min(k, W / 150);
      const X = (x) => W * 0.5 + x * kx;
      const half = W / kx / 2;
      sunInit(st, X(34), -30 * k, 128 * k, 0.8, 951);
      // the stream wanders from the clearing to our feet
      const mid = (y) => 6 + 15 * Math.sin((y - 66) * 0.105 + 0.5) * smooth(66, 86, y) - 8 * smooth(82, 100, y);
      const wid = (y) => 1.5 + 27 * Math.pow(clamp((y - 68) / 32, 0, 1), 1.55);
      st.water = new Uint8Array(W * H);
      bake(st, () => {
        MASK = st.mask;
        halo(X(20), 40 * k, 70 * k, [30, 96, 130], 0.8, 0.9);
        halo(X(8), 66 * k, 46 * k, [60, 140, 128], 0.7, 0.7);
        halo(X(34), -20 * k, 80 * k, [50, 96, 160], 0.6, 0.8);
        // trunks in four depths, mist thickening between them
        const trunk = (x, w, l, seed) => {
          const base = [70, 74, 82, 108][l] + 2 * hash2(seed, 1, 3);
          const C = l < 2 ? WOOD_FAR : WOOD_BARK;
          for (let j = 0; j < Math.min(H, base * k); j++) {
            const y = j / k;
            const p = y / base;
            const flare = Math.pow(p, 11) * (1.3 + 0.5 * Math.sin(seed));
            const cx = x + Math.sin(p * 2.4 + seed) * w * 0.5;
            const hw = w * (0.78 + 0.2 * p + flare) * (0.95 + 0.12 * vnoise(y * 0.2 + 9, seed, 953));
            for (let i = Math.floor(X(cx - hw)); i <= X(cx + hw); i++) {
              const e = ((i - W * 0.5) / kx - cx) / hw;
              if (Math.abs(e) > 1) continue;
              // furrowed bark, lit on the moon's side
              const s = x < 34 ? e : -e;
              const fur = vnoise(e * hw * 0.95 + 40 + 0.6 * Math.sin(y * 0.3), y * 0.09 + 9, 955 + (seed & 7));
              const fine = vnoise(e * hw * 2.6 + 40, y * 0.3 + 9, 957);
              const round = Math.sqrt(1 - e * e);
              const lit = clamp(0.1 + 0.5 * smooth(-0.1, 1, s) + (fur - 0.5) * 0.9 * round + (fine - 0.5) * 0.3 + (s > 0.86 ? 0.35 : 0), 0, 1);
              mixInto(SEG_C, C[0], lit < 0.5 ? C[1] : C[2], lit < 0.5 ? lit * 2 : lit * 0.8);
              if (l < 3) mixInto(SEG_C, SEG_C, [38, 106, 122], [0.62, 0.42, 0.12][l] * smooth(0.2, 1, p));
              lay(i, j, SEG_C, 1);
              // moss climbing the shaded side
              if (l > 1 && p > 0.45 && vnoise(e * 2 + 9, y * 0.14 + 9, 959 + (seed & 3)) > 0.95 - 0.5 * p) lay(i, j, mixInto(SEG_C, [6, 34, 24], [96, 168, 84], clamp(lit + 0.2 * (fine - 0.3), 0, 1)), 0.85);
            }
          }
        };
        const row = (l, n, w0, w1, gap) => {
          SOLID = [30, 55, 100, 180][l];
          for (let q = 0; q < n; q++) {
            const x = ((q + 0.5) / n - 0.5) * 2 * half + rand(-3, 3);
            if (Math.abs(x - 8) < gap) continue;
            trunk(x, rand(w0, w1), l, q * 3 + l * 17);
          }
        };
        row(0, 30, 0.7, 1.4, 3);
        row(1, 17, 1.3, 2.4, 9);
        // the ground: banks of moss falling to the water
        SOLID = 90;
        for (let j = Math.floor(68 * k); j < H; j++) for (let i = 0; i < W; i++) {
          const x = (i - W * 0.5) / kx;
          const y = j / k;
          const n = 3.2 * (vnoise(x * 0.09 + 40, y * 0.2 + 40, 961) - 0.5) * 2;
          const d = Math.abs(x - mid(y)) - wid(y) - n * smooth(68, 80, y);
          const g = 69 + 5 * vnoise(x * 0.07 + 40, 3, 962) - 3 * smooth(16, 50, Math.abs(x - 8));
          if (y < g) continue;
          if (d < 0) {
            st.water[j * W + i] = 1;
            continue;
          }
          const m = vnoise(x * 0.35 + 40, y * 0.6 + 40, 963);
          const lit = clamp(0.62 - d * 0.009 + (m - 0.5) * 0.9 + (d < 1.2 ? 0.25 : 0) + 0.7 * st.sunF[j * W + i] - 0.012 * (y - 70), 0, 1);
          lay(i, j, mixInto(SEG_C, [6, 28, 30], [96, 166, 96], lit * lit), 1);
        }
        row(2, 9, 3.2, 5, 27);
        for (let q = 0; q < 26; q++) {
          const y = 72 + 27 * Math.sqrt(Math.random());
          const s = q & 1 ? 1 : -1;
          const r = (0.9 + 3 * (y - 70) / 30) * rand(0.6, 1.2) * k;
          boulder(X(mid(y) + s * (wid(y) + rand(-1, 2))), y * k, r * 1.35, r, [6, 16, 24], [110, 150, 164], Math.random() < 0.6 ? [[6, 36, 24], [104, 176, 84]] : null, q + 965);
        }
        sunGrade(st, 0.45, 1.1);
        // black water holding the picture
        for (let j = Math.floor(68 * k); j < H; j++) for (let i = 0; i < W; i++) if (st.water[j * W + i]) {
          const y = j / k;
          const sj = Math.max(0, Math.floor((69 - (y - 69) * 1.5) * k));
          const o = (sj * W + clamp(i + Math.floor(Math.sin(j * 1.1) * 1.2), 0, W - 1)) * 3;
          lay(i, j, [LAYER[o] * 0.55 + 2, LAYER[o + 1] * 0.6 + 6, LAYER[o + 2] * 0.62 + 10], 1);
        }
        for (let q = 0; q < 26; q++) {
          const y = rand(74, 99);
          const s = Math.random() < 0.5 ? -1 : 1;
          const x = mid(y) + s * (wid(y) + rand(3, 26));
          if (Math.abs(x) < half) mushroom(X(x), y * k, rand(1, 2.4) * k * (0.5 + (y - 70) / 40), q % 3 ? [[24, 120, 140], [150, 250, 240]] : [[170, 70, 40], [255, 196, 120]]);
        }
        MASK = null;
      });
      bakeTop(st, () => {
        // two giants close by, and the canopy shutting out the sky
        MASK = null;
        const giant = (s) => {
          for (let j = 0; j < H; j++) {
            const y = j / k;
            const w = 13 + 2 * Math.sin(y * 0.06 + s) + 16 * Math.pow(y / 100, 9) + 2.4 * vnoise(y * 0.15 + 9, s, 967);
            for (let q = 0; q < w * k; q++) {
              const e = q / (w * k); // 1 at the inner edge
              const fur = vnoise((q / k) * 0.55 + 9 + 0.8 * Math.sin(y * 0.12), y * 0.06 + 9, 969 + s);
              const lit = clamp((s < 0 ? 0.75 : 0.35) * smooth(0.45, 1, e) + (fur - 0.5) * 0.7 * e + (e > 0.965 ? 0.4 : 0), 0, 1);
              mixInto(SEG_C, [2, 5, 9], lit > 0.5 ? [86, 134, 146] : [26, 54, 66], lit > 0.5 ? lit : lit * 2);
              if (vnoise((q / k) * 0.2 + 9, y * 0.1 + 9, 971) > 0.92 - 0.42 * (y / 100)) mixInto(SEG_C, [4, 26, 20], [86, 156, 78], lit * 1.1);
              lay(s < 0 ? q : W - 1 - q, j, SEG_C, 1);
            }
          }
        };
        giant(-1);
        giant(1);
        for (let q = 0; q < 330; q++) {
          const x = rand(-1, 1);
          const e = Math.pow(Math.abs(x), 1.6);
          const cx = X(x * half);
          const cy = (rand(-5, 6) + 25 * e * Math.random()) * k;
          const an = rand(0, TAU);
          const len = rand(2.4, 5.4) * k;
          const lit = clamp(0.25 + 0.7 * Math.exp(-sq((cx - X(30)) / (40 * k))) - cy / (60 * k), 0, 1) * rand(0.5, 1);
          leaf(cx, cy, an, len, len * 0.3, [3, 16, 22], mix([18, 60, 58], [130, 196, 150], lit), 1);
        }
      });
      st.ferns = [];
      const n = Math.round(W / k / 9);
      for (let q = 0; q < n; q++) {
        const x = (q + rand(0, 1)) / n;
        if (Math.abs(x - 0.47) < 0.13) continue;
        st.ferns.push({ x: x * W, s: rand(0.75, 1.3) * (0.7 + 0.9 * Math.abs(x - 0.5)) * (k / u) * 1.5, ph: rand(0, TAU) });
      }
      st.mist = [];
      for (let q = 0; q < 7; q++) st.mist.push({ x: rand(0, W), y: H * rand(0.58, 0.82), w: rand(26, 56) * k, h: rand(1.8, 4) * k, v: rand(0.4, 1.1), a: rand(0.06, 0.13) });
      // hundreds of them, too far away to be more than sparks
      st.sparks = [];
      for (let q = 0; q < 280; q++) {
        const z = Math.random();
        st.sparks.push({ x: X((Math.random() < 0.7 ? rand(-34, 46) : rand(-half, half))), y: (38 + 36 * Math.pow(Math.random(), 0.7) + z * z * 18) * k, z, ph: rand(0, TAU), v: rand(0.5, 1.2), c: Math.random() < 0.78 ? WOOD_GLOW : WOOD_AMBER });
      }
      st.dust = dust(st, 150);
    },
    under(st, t, dt) {
      sunTick(st, t);
      drawBase(st);
      const k = st.k;
      sunRays(st, t, WOOD_MOON, WOOD_HI, 0.5);
      driftMist(st, dt, WOOD_MOON);
      // slow silver on the stream
      const W = st.cols;
      for (let j = Math.floor(68 * k); j < st.rows; j++) for (let i = 0; i < W; i++) if (st.water[j * W + i]) {
        const n = vnoise((i / k) * 0.12 + 9, (j / k) * 0.9 - t * 0.55 + 40, 973);
        const a = smooth(0.66, 0.9, n) * (0.2 + 0.7 * sunCell(st, i, j));
        if (a > 0.03) paint(i, j, WOOD_HI, a);
      }
      // the far lanterns blink in waves that cross the wood
      for (const s of st.sparks) {
        const w = Math.sin(t * 1.15 * s.v + s.ph) * 0.4 + Math.sin(t * 1.4 - s.x / (13 * k) + s.y / (21 * k));
        const a = Math.pow(clamp(w * 0.62 + 0.22, 0, 1), 1.4);
        if (a < 0.04) continue;
        const x = s.x + Math.sin(t * 0.33 + s.ph) * 2.2 * k;
        const y = s.y + Math.cos(t * 0.27 + s.ph * 2) * 1.5 * k;
        paint(x, y, s.c, Math.min(1, a * 1.2));
        if (s.z > 0.45) {
          halo(x, y, (1.5 + 2.4 * s.z) * k, s.c, 0.32 * a);
          paint(x + 1, y, s.c, a * 0.5);
        }
        // and once more, upside down, in the water
        const ry = (69 + (69 - y / k) * 0.62 + 4) * k;
        const q = Math.floor(ry) * W + Math.floor(x);
        if (st.water[q]) seg(x, ry - k, x, ry + 1.6 * k, 0.4, 0.4, s.c, s.c, a * 0.5);
      }
      // the near ones light the moss and the water beneath them
      for (const e of entities) {
        if (e.A.id !== "fireflies") continue;
        const x = e.x / R.cell;
        const y = Math.max(e.y / R.cell, 74 * k);
        halo(x, Math.min(st.rows, y + 9 * k), 15 * k, e.pal.glow, 0.11 * (e.glow || 0) * e.fade, 0.35);
      }
      for (const f of st.ferns) fern(f, st.rows + 1, t);
      drawDust(st, st.dust, t, dt, WOOD_HI);
    },
    over(st, t) {
      drawTop(st);
      sunRays(st, t, WOOD_MOON, WOOD_HI, 0.1, true);
    },
  },

  // a lagoon seen through a great arch of rock: sun on white sand, light rippling
  // over everything, gardens of coral in the shade
  turtle: {
    init(st) {
      const W = st.cols;
      const H = st.rows;
      const u = R.u;
      const k = H / 100;
      const kx = Math.min(k, W / 150);
      st.k = k;
      const X = (x) => W * 0.5 + x * kx;
      sunInit(st, X(-4), -12 * k, 112 * k, 0.9, 771);
      st.floor = crest(W, H - 9 * k, 10 * k, 0.02, 191);
      bake(st, () => {
        MASK = st.mask;
        halo(X(-4), -12 * k, 96 * k, [40, 190, 210], 0.95, 0.9);
        halo(X(-2), 52 * k, 80 * k, [12, 112, 142], 0.8, 0.9);
        SOLID = 18;
        for (let l = 0; l < 2; l++) {
          const r = crest(W, H * (0.8 + 0.07 * l), 17 * k, 0.034, 773 + l);
          for (let i = 0; i < W; i++) for (let j = Math.max(0, Math.floor(r[i])); j < H; j++) lay(i, j, mixInto(SEG_C, l ? [18, 104, 124] : [30, 142, 162], [6, 48, 66], clamp((j - r[i]) / (20 * k), 0, 1)), 0.9);
        }
        SOLID = 80;
        for (let i = 0; i < W; i++) for (let j = Math.max(0, Math.floor(st.floor[i])); j < H; j++) {
          const d = (j - st.floor[i]) / k;
          const rip = Math.sin(d * 1.9 + Math.sin((i / u) * 0.05) * 3 + vnoise((i / u) * 0.08, 2, 775) * 6);
          crust(st, i, j, WHITE_SAND, 777, 0.5 + 0.14 * rip - 0.014 * d, 0.3);
        }
        // the arch: two feet of rock joined high above, eaten away underneath
        SOLID = 120;
        for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
          const x = (i - W * 0.5) / kx;
          const y = j / k;
          const n = 9 * (vnoise(x * 0.075 + 30, y * 0.075 + 30, 779) - 0.5) * 2 + 3 * (vnoise(x * 0.25 + 30, y * 0.25 + 30, 780) - 0.5) * 2;
          const inner = hypot2((x + 6) / 52, (y - 78) / 66) * 58 + n;
          if (inner < 58) continue;
          if (hypot2((x + 4) / 36, (y + 4) / 26) * 30 + n * 1.3 < 30) continue; // the roof has fallen in here
          const depth = clamp((inner - 58) / 26, 0, 1);
          crust(st, i, j, ARCH, 781, 0.34 - 0.34 * depth, 0.7);
          if (inner < 59.4) lay(i, j, [176, 240, 220], 0.5 * st.sunF[j * W + i] + 0.1);
        }
        const spots = [];
        for (let q = 0; q < 20; q++) {
          const x = q % 3 === 0 ? rand(-30, 30) : (q % 2 ? -1 : 1) * rand(34, 76);
          const i = clamp(Math.floor(X(x)), 0, W - 1);
          spots.push([i, st.floor[i] + rand(1, 7) * k, rand(6, 15)]);
        }
        spots.sort((a, b) => a[1] - b[1]);
        for (const [x, y, h] of spots) {
          SOLID = 110;
          if (Math.random() < 0.18) tableCoral(x, y, h * 0.9 * k, pick(REEF));
          else coral(x, y, h * k, (Math.random() * 4) | 0, pick(REEF));
        }
        // soft coral hanging from the roof of the arch
        for (let q = 0; q < 26; q++) {
          const x = (q % 2 ? -1 : 1) * rand(20, 58);
          const y = 78 - 66 * Math.sqrt(Math.max(0, 1 - sq((x + 6) / 52)));
          const l = rand(4, 12);
          const c = pick(REEF);
          seg(X(x), (y - 1) * k, X(x + rand(-1.5, 1.5)), (y + l) * k, 0.8 * k, 0.35 * k, c[0], c[1], 1);
          for (let m = 1; m < 5; m++) disc(X(x + rand(-1.6, 1.6)), (y + (l * m) / 5) * k, 0.9 * k, 0.7 * k, c[1], 1);
        }
        for (let q = 0; q < 9; q++) {
          const i = rand(0, W - 1);
          starfish(i, st.floor[i | 0] + rand(5, 11) * k, rand(2, 3.1) * u, rand(0, TAU), pick([[255, 118, 142], [255, 170, 74], [120, 130, 255]]));
        }
        sunGrade(st, 0.3, 1.45);
        SOLID = 0;
        MASK = null;
      });
      st.weed = weeds(st, 16, 10, 28, [4, 52, 50], [60, 176, 112], (q) => (q < 0.5 ? rand(0, 0.2) : rand(0.78, 1)));
      st.dust = dust(st, 200);
      st.b = bubbles(st, 9);
      st.small = [];
      for (let q = 0; q < 26; q++) st.small.push({ x: rand(-16, 16), y: rand(-7, 7), ph: rand(0, TAU), c: pick([[255, 210, 90], [120, 220, 255], [255, 150, 120]]) });
    },
    under(st, t, dt) {
      sunTick(st, t);
      drawBase(st);
      const k = st.k;
      sunRays(st, t, LAGOON_B, LAGOON_HI, 0.66);
      surface(st, t, LAGOON_B, LAGOON_HI, 10, 0.72);
      sunDisc(st, t, 9 * k, LAGOON_B, [255, 254, 232]);
      netOn(st, t, LAGOON_HI, 1.15, st.rows * 0.12);
      // damselfish hovering over the coral
      const cx = st.cols * 0.5 + (30 + 9 * Math.sin(t * 0.08)) * k;
      for (const f of st.small) {
        const x = cx + (f.x + Math.sin(t * 0.7 + f.ph) * 2) * k;
        const y = 70 * k + (f.y + Math.cos(t * 0.6 + f.ph * 2) * 1.6) * k;
        const s = Math.cos(t * 0.3 + f.ph) > 0 ? 1 : -1;
        seg(x, y, x + s * 1.3 * R.u, y, 0.45, 0.62 * R.u, f.c, f.c, 0.35 + 0.65 * clamp(sunCell(st, x, y) * 2, 0, 1));
      }
      litWeeds(st, st.weed, t, 1, [214, 255, 170]);
      drawDust(st, st.dust, t, dt, LAGOON_HI);
      drawBubbles(st, st.b, t, dt);
    },
    over(st, t) {
      sunRays(st, t, LAGOON_B, LAGOON_HI, 0.2, true);
    },
  },
};


function drawScenes(over, dt) {
  SC.tick = (simTime * 14) | 0;
  SC.top = over;
  for (const s of scenes) {
    if (s.fade <= 0) continue;
    if (!s.st || s.st.cols !== R.cols || s.st.rows !== R.rows) {
      s.st = { cols: R.cols, rows: R.rows };
      s.S.init(s.st);
    }
    SC.fade = s.fade;
    SC.seed = s.seed;
    const fn = over ? s.S.over : s.S.under;
    if (fn) fn(s.st, simTime, dt);
  }
}

function drawSceneInk(half) {
  const occ = R.occ;
  const sNums = sceneInkStore.nums;
  const sChars = sceneInkStore.chars;
  const sN = sceneInkStore.n;
  R.gstamp++;
  for (let g = 0; g < sN; g++) {
    const o = g * 7;
    const i = sNums[o];
    const j = sNums[o + 1];
    if (!sNums[o + 6] && occ[j * R.cols + i] >= 0) continue;
    if (!claimGlyph((i + 0.5) * R.cell, (j + 0.5) * R.cell)) continue;
    ALPHA_IO[0] = sNums[o + 5];
    alpha3s();
    ctx.globalAlpha = ALPHA_IO[1];
    ctx.fillStyle = rgbCss(clamp(sNums[o + 2], 0, 255) | 0, clamp(sNums[o + 3], 0, 255) | 0, clamp(sNums[o + 4], 0, 255) | 0);
    ctx.fillText(sChars[g], GCELL.x, GCELL.y);
  }
  ctx.globalAlpha = 1;
}

// Large or high-DPI screens can make a full frame expensive. When the average
// frame cost gets close to the 60 fps budget, drop to ~30 fps; go back up
// once it is comfortably cheap again.
let last = 0;
let frameCost = 0;
let throttled = false;
function frame(now) {
  requestAnimationFrame(frame);
  // a zero-sized window (still loading, minimised) has nothing to draw into
  if (!R.W || !R.H) return;
  if (throttled && last && now - last < 31) return;
  const dt = last ? clamp((now - last) / 1000, 0, 0.05) : 0.016;
  last = now;
  const t0 = performance.now();
  step(dt);
  render(dt);
  frameCost = lerp(frameCost, performance.now() - t0, 0.05);
  if (!throttled && frameCost > 11) throttled = true;
  else if (throttled && frameCost < 6) throttled = false;
}

/* =========================================================================
   Clock
   ========================================================================= */

const $ = (id) => document.getElementById(id);

let clockKey = "";
function updateClock() {
  const now = new Date();
  updateLight(now);
  const loc = locale();
  // the AM/PM marker is split out so it can be set smaller
  const parts = new Intl.DateTimeFormat(loc, {
    hour: "numeric",
    minute: "2-digit",
    hourCycle: settings.clock24 ? "h23" : "h12",
  }).formatToParts(now);
  let time = "";
  let period = "";
  for (const p of parts) {
    if (p.type === "dayPeriod") period = p.value;
    else time += p.value;
  }
  time = time.trim();
  const date = now.toLocaleDateString(loc, { weekday: "long", day: "numeric", month: "long" });
  const greet = settings.greeting ? t("greeting")(now.getHours(), settings.name.trim()) : "";

  const key = `${time}|${period}|${date}|${greet}`;
  if (key === clockKey) return;
  clockKey = key;

  const timeEl = $("time");
  timeEl.textContent = time;
  if (period) {
    const span = document.createElement("span");
    span.className = "period";
    span.textContent = period;
    timeEl.append(span);
  }
  $("date").textContent = date;
  $("greeting").textContent = greet;
  $("greeting").hidden = !greet;
}

/* =========================================================================
   Screensaver mode
   ========================================================================= */

// Order the animals appear in during one run. Every monitor gets the same
// seed from the launcher, so all screens show the same animal.
function animalOrder(seed, last) {
  const ids = ANIMALS.map((a) => a.id);
  if (!settings.random) {
    const i = Math.max(0, ids.indexOf(settings.animal));
    return ids.slice(i).concat(ids.slice(0, i));
  }
  let s = seed >>> 0;
  const rnd = () => {
    // mulberry32
    s = (s + 0x6d2b79f5) >>> 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = ids.length - 1; i > 0; i--) {
    const j = (rnd() * (i + 1)) | 0;
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  // never the same animal twice in a row
  if (ids[0] === last) ids.push(ids.shift());
  return ids;
}

function readLastShown() {
  if (HOST) return HOST.last || null;
  try {
    return localStorage.getItem(LAST_SHOWN_KEY);
  } catch {
    return null;
  }
}

function noteShown(id) {
  if (HOST) {
    if (HOST.primary) postToHost({ type: "shown", animal: id });
    return;
  }
  try {
    localStorage.setItem(LAST_SHOWN_KEY, id);
  } catch {
    /* best effort */
  }
}

function startRotation(order) {
  noteShown(order[0]);
  if (!(settings.rotate > 0)) return;
  let n = 0;
  setInterval(() => {
    n = (n + 1) % order.length;
    showAnimal(order[n]);
    noteShown(order[n]);
  }, settings.rotate * 60_000);
}

// In a browser there is no launcher to close the screensaver, so any input
// goes back to the settings page. (Under the launcher, GTK handles this.)
function exitOnInput(leave) {
  const armedAt = performance.now() + 1500;
  let origin = null;
  const go = () => {
    if (performance.now() > armedAt) leave();
  };
  window.addEventListener("keydown", go);
  window.addEventListener("pointerdown", go);
  window.addEventListener("wheel", go, { passive: true });
  window.addEventListener("pointermove", (ev) => {
    if (performance.now() < armedAt) return;
    if (!origin) origin = [ev.clientX, ev.clientY];
    else if (Math.hypot(ev.clientX - origin[0], ev.clientY - origin[1]) > 16) leave();
  });
}

/* =========================================================================
   Settings mode: animal picker
   ========================================================================= */

function switchAnimal(id) {
  if (!showAnimal(id)) return;
  settings.animal = id;
  saveSettings();
}

// small line icons for the animal picker (24-unit grid, stroked with currentColor)
const ANIMAL_ICONS = {
  butterflies:
    '<path d="M12 8v10M12 8l-2-3M12 8l2-3M12 11c-2-4-7-6-8-3s2 6 8 4M12 11c2-4 7-6 8-3s-2 6-8 4M12 13c-2 1-5 3-4 5s3 0 4-3M12 13c2 1 5 3 4 5s-3 0-4-3" />',
  koi: '<path d="M3 12c3-4 9-5 13 0-4 5-10 4-13 0zM16 12l5-3.5v7z" /><circle cx="7" cy="11.5" r=".6" fill="currentColor" />',
  jellyfish: '<path d="M5 12a7 7 0 0 1 14 0zM8 12v3c0 2-1 3 0 5M12 12v7M16 12v3c0 2 1 3 0 5" />',
  dragonflies:
    '<circle cx="12" cy="5" r="1.4" /><path d="M12 6.5V21M12 9c-3-2-8-2-8 0s5 2 8 0M12 9c3-2 8-2 8 0s-5 2-8 0M12 12c-3-1-7-1-7 .8s4 1.2 7-.8M12 12c3-1 7-1 7 .8s-4 1.2-7-.8" />',
  frogs:
    '<path d="M4 15c0-4 3.5-6 8-6s8 2 8 6-3.5 4-8 4-8 0-8-4zM9 15.5c2 1 4 1 6 0" /><circle cx="8" cy="8" r="2" /><circle cx="16" cy="8" r="2" />',
  cranes: '<path d="M4 11.5c3-2.5 8-2.5 11 0-3 2.5-8 2.5-11 0zM15 11.5c1.5-2.5 0-5 1-7M16 4.5l4 1.5M9.5 13.5V21M12 13.5l1.5 7.5" />',
  dragons:
    '<path d="M12 4v13c0 2 1.5 3.5 3.5 3M12 7C10 5 6 4.5 3 6.5c1.6.8 2 2.4 2.6 3.5 1-.8 2.2-.8 3 0 .9-.8 2.4-.8 3.4 0M12 7c2-2 6-2.5 9-.5-1.6.8-2 2.4-2.6 3.5-1-.8-2.2-.8-3 0-.9-.8-2.4-.8-3.4 0M10.4 3.6 12 2l1.6 1.6" />',
  shoal: '<path d="M3 9c1.5-1.6 3.6-1.6 5.2 0-1.6 1.6-3.7 1.6-5.2 0zM8.2 9l1.6-1.2v2.4zM10 15.5c1.5-1.6 3.6-1.6 5.2 0-1.6 1.6-3.7 1.6-5.2 0zM15.2 15.5l1.6-1.2v2.4zM13.5 6c1.5-1.6 3.6-1.6 5.2 0-1.6 1.6-3.7 1.6-5.2 0zM18.7 6l1.6-1.2v2.4z" />',
  bats: '<path d="M12 9.5c-.9 0-1.4.8-1.4 1.8v1.5c0 1 .6 1.7 1.4 1.7s1.4-.7 1.4-1.7v-1.5c0-1-.5-1.8-1.4-1.8zM10.8 8.2l.4 1.6M13.2 8.2l-.4 1.6M10.6 11.5C8.5 8.5 5.5 7.5 2.5 8.5c1 1 1.4 2.4 1.4 3.8 1-.6 2-.6 2.9.2.8-.8 2-.9 3-.2M13.4 11.5c2.1-3 5.1-4 8.1-3-1 1-1.4 2.4-1.4 3.8-1-.6-2-.6-2.9.2-.8-.8-2-.9-3-.2" />',
  manta: '<path d="M12 4l-1.5 2.5L2 11l6.5 3.5L12 13l3.5 1.5L22 11l-8.5-4.5L12 4zM12 13v8M9.5 4.2l1.2 2M14.5 4.2l-1.2 2" />',
  axolotl: '<path d="M8.5 11a3.5 3.5 0 1 1 7 0c0 2.5-1.5 4-3.5 6.5C10 15 8.5 13.5 8.5 11zM12 17.5V21M8.5 10l-3-1.5M8.3 11.5H5M8.8 13l-2.8 1.5M15.5 10l3-1.5M15.7 11.5H19M15.2 13l2.8 1.5" /><circle cx="10.8" cy="10.6" r=".5" fill="currentColor" /><circle cx="13.2" cy="10.6" r=".5" fill="currentColor" />',
  hummingbird: '<path d="M14 9c1.5 0 2.5 1 2.5 2.2 0 1.4-1.5 2.6-3.8 3.2L8 16l2.5-3.2c.8-2.2 2-3.8 3.5-3.8zM16.5 10.6L22 10M11.5 10.5L7 4.5M12.5 11.2L9.5 6" /><circle cx="14.7" cy="10.6" r=".5" fill="currentColor" />',
  squid: '<path d="M12 2.5l-2.5 5v4.5c0 1.4 1.1 2.2 2.5 2.2s2.5-.8 2.5-2.2V7.5L12 2.5zM9.5 7.5L6.5 9.5l3 1M14.5 7.5l3 2-3 1M10 14.2c-.8 2.2-2 4.5-3 6.3M11.2 14.2v6.8M12.8 14.2v6.8M14 14.2c.8 2.2 2 4.5 3 6.3" /><circle cx="10.8" cy="12" r=".5" fill="currentColor" /><circle cx="13.2" cy="12" r=".5" fill="currentColor" />',
  whale: '<path d="M2.5 12c2.5-4 8-5.5 12.5-3 2.5 1.3 4.2 1 6-.5-.3 2.5-.3 4.5 0 6.5-1.8-1.5-3.5-1.8-6-.5-4.5 2.5-10 1-12.5-2.5zM9 13.5l-2.2 4.2" /><circle cx="6.5" cy="11.2" r=".6" fill="currentColor" />',
  phoenix: '<path d="M12 5l-1.5 2.5C7 5.5 4 6 2 8.5c2 .5 3.5 1.8 4.2 3.5 1.2-.8 2.6-.8 3.6 0L12 19l2.2-7c1-.8 2.4-.8 3.6 0 .7-1.7 2.2-3 4.2-3.5-2-2.5-5-3-8.5-1L12 5zM10 4.5L12 2l2 2.5M12 19c-1.5 1.5-2.5 2.5-3 3M12 19c1.5 1.5 2.5 2.5 3 3" />',
  seahorse: '<path d="M12 3.5l1 2c1.8 0 3 1.2 3 2.8l2 .8-2.2 1.2c-.6 2.8-2.2 4.2-2.2 6.2 0 2-1.5 3.5-3.2 3.5-1.4 0-2.4-1-2.4-2.2 0-1 .8-1.7 1.6-1.7M10 9.5c-1.8.8-2.5 2.5-1.6 4.2" /><circle cx="13.8" cy="7.6" r=".5" fill="currentColor" />',
  fireflies: '<circle cx="12" cy="14" r="2.2" /><path d="M12 11.8V9.5M12 9.5c-2.5-2.5-6.5-2.5-7 0s3 2.5 7 0M12 9.5c2.5-2.5 6.5-2.5 7 0s-3 2.5-7 0M12 18.5v2M7.5 17.5l-1.5 1.5M16.5 17.5l1.5 1.5" />',
  turtle: '<ellipse cx="12" cy="12" rx="4.5" ry="5.5" /><path d="M12 6.5V4M10.5 4.5h3M7.8 9.5L4 7.5M16.2 9.5L20 7.5M8.5 15.5l-2 2.5M15.5 15.5l2 2.5M12 17.5V20" />',
};

function animalIcon(id) {
  return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ANIMAL_ICONS[id] || ""}</svg>`;
}

let pickerNames = [];

function setupPicker() {
  const root = $("picker");
  const toggle = $("animalToggle");
  const menu = $("animalMenu");
  const dot = $("animalDot");

  const options = ANIMALS.map((A, n) => {
    const o = document.createElement("div");
    o.className = "animal-option";
    o.id = `animal-${A.id}`;
    o.setAttribute("role", "option");
    o.dataset.value = A.id;
    const d = document.createElement("span");
    d.className = "animal-icon";
    d.style.setProperty("--swatch", `rgb(${A.swatch.join(",")})`);
    d.innerHTML = animalIcon(A.id);
    const name = document.createElement("span");
    name.className = "name";
    o.append(d, name);
    o.addEventListener("click", () => {
      choose(A.id);
      setOpen(false, true);
    });
    o.addEventListener("pointermove", () => setActive(n));
    menu.append(o);
    return o;
  });
  pickerNames = options.map((o) => o.querySelector(".name"));

  let active = 0;
  function setActive(i) {
    active = (i + options.length) % options.length;
    options.forEach((o, k) => o.classList.toggle("active", k === active));
    menu.setAttribute("aria-activedescendant", options[active].id);
    options[active].scrollIntoView({ block: "nearest" });
  }

  function choose(id) {
    switchAnimal(id);
    sync();
  }

  function setOpen(open, refocus = false) {
    menu.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    if (open) {
      setActive(Math.max(0, ANIMALS.findIndex((a) => a.id === current)));
      menu.focus();
    } else if (refocus) {
      toggle.focus();
    }
  }

  function sync() {
    const A = ANIMAL_BY_ID[current];
    dot.style.setProperty("--swatch", `rgb(${A.swatch.join(",")})`);
    dot.innerHTML = animalIcon(A.id);
    labelPicker();
    options.forEach((o) => o.setAttribute("aria-selected", String(o.dataset.value === current)));
    syncTweaks();
  }

  toggle.addEventListener("click", () => setOpen(menu.hidden));
  toggle.addEventListener("keydown", (ev) => {
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      setOpen(true);
    }
  });
  menu.addEventListener("keydown", (ev) => {
    if (ev.key === "ArrowDown") setActive(active + 1);
    else if (ev.key === "ArrowUp") setActive(active - 1);
    else if (ev.key === "Home") setActive(0);
    else if (ev.key === "End") setActive(options.length - 1);
    else if (ev.key === "Enter" || ev.key === " ") {
      choose(ANIMALS[active].id);
      setOpen(false, true);
    } else if (ev.key === "Escape" || ev.key === "Tab") {
      setOpen(false, ev.key === "Escape");
      if (ev.key === "Tab") return;
    } else return;
    ev.preventDefault();
    ev.stopPropagation();
  });
  document.addEventListener("pointerdown", (ev) => {
    if (!menu.hidden && !root.contains(ev.target)) setOpen(false);
  });
  window.addEventListener("blur", () => setOpen(false));

  return sync;
}

function labelPicker() {
  const names = t("animals");
  pickerNames.forEach((el, n) => (el.textContent = names[ANIMALS[n].id].label));
  $("animalLabel").textContent = names[current].label;
  $("animalToggle").title = `${t("animal")}: ${names[current].label}`;
}

/* =========================================================================
   Settings mode: settings panel
   ========================================================================= */

const CONTROLS = [
  { section: "sec_saver" },
  { key: "enabled", type: "switch" },
  { key: "idleMinutes", type: "range", min: 1, max: 60, step: 1, fmt: (v) => t("minutes")(v) },
  { type: "note", key: "idleNote" },
  { key: "rotate", type: "range", min: 0, max: 30, step: 1, fmt: (v) => (v ? t("minutes")(v) : t("never")) },
  { key: "random", type: "switch" },
  { type: "action", key: "preview" },
  { section: "sec_clock" },
  { key: "lang", type: "choice", options: ["auto", "fr", "en"] },
  { key: "clock24", type: "switch" },
  { key: "greeting", label: "greeting_on", type: "switch" },
  { key: "name", type: "text" },
  { section: "sec_movement" },
  { key: "density", type: "range", min: 0.2, max: 2.5, step: 0.05, fmt: (v) => v.toFixed(2) },
  { key: "speed", type: "range", min: 0.1, max: 3, step: 0.05, fmt: (v) => v.toFixed(2) },
  { key: "direction", type: "range", min: 0, max: 359, step: 1, tune: true, fmt: (v) => `${v | 0}°` },
  { key: "spread", type: "range", min: 0, max: 1, step: 0.01, tune: true, fmt: (v) => v.toFixed(2) },
  { key: "sway", type: "range", min: 0, max: 1, step: 0.01, fmt: (v) => v.toFixed(2) },
  { section: "sec_look" },
  { key: "size", type: "range", min: 0.5, max: 2.2, step: 0.05, fmt: (v) => v.toFixed(2) },
  { key: "depth", type: "range", min: 0, max: 1, step: 0.01, fmt: (v) => v.toFixed(2) },
  { key: "cell", type: "range", min: 4, max: 16, step: 1, fmt: (v) => `${v | 0}px` },
  { key: "trails", type: "switch" },
  { key: "scenery", type: "switch" },
  { key: "daylight", type: "switch" },
];

const LANG_NAMES = { fr: "Français", en: "English" };

let controlEls = {};

function getValue(c) {
  return c.tune ? settings.tune[current][c.key] : settings[c.key];
}

function setValue(c, v) {
  if (c.tune) settings.tune[current][c.key] = v;
  else settings[c.key] = v;
  saveSettings();
  onSettingChanged(c.key);
}

function onSettingChanged(key) {
  if (key === "density" || key === "bokeh") syncPopulation();
  if (key === "cell") resize();
  if (key === "name" || key === "clock24" || key === "greeting") updateClock();
  if (key === "idleMinutes") updateIdleNote();
  if (key === "lang") applyLanguage();
  if (key === "daylight") updateLight();
}

function preview() {
  if (HOST) {
    saveSettings(true);
    postToHost({ type: "preview" });
    return;
  }
  saveSettings(true);
  location.search = "?mode=saver";
}

// Builds the panel body. Runs again when the language changes.
function buildTweaks() {
  const body = $("tweaksBody");
  const focusedId = body.contains(document.activeElement) ? document.activeElement.id : "";
  body.replaceChildren();
  controlEls = {};

  for (const c of CONTROLS) {
    if (c.section) {
      const h = document.createElement("div");
      h.className = "tweaks-section";
      h.textContent = t(c.section);
      body.append(h);
      continue;
    }
    const id = `tw-${c.key}`;

    if (c.type === "note") {
      const p = document.createElement("p");
      p.className = "note";
      p.id = id;
      body.append(p);
      controlEls[c.key] = { c, input: p };
      continue;
    }
    if (c.type === "action") {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "action";
      b.id = id;
      b.textContent = t(c.key);
      b.addEventListener("click", preview);
      body.append(b);
      continue;
    }

    const row = document.createElement("div");
    row.className = "control" + (c.type === "switch" ? " switch" : "");
    const text = t(c.label || c.key);
    let label;
    if (c.type === "choice") {
      label = document.createElement("span");
      label.className = "label";
      label.id = `${id}-label`;
    } else {
      label = document.createElement("label");
      label.htmlFor = id;
    }
    label.textContent = text;
    row.append(label);

    if (c.type === "range") {
      const o = document.createElement("output");
      o.htmlFor = id;
      const input = document.createElement("input");
      input.type = "range";
      input.id = id;
      input.min = c.min;
      input.max = c.max;
      input.step = c.step;
      input.addEventListener("input", () => {
        setValue(c, parseFloat(input.value));
        paintRange(c);
      });
      row.append(o, input);
      controlEls[c.key] = { c, input, o };
    } else if (c.type === "switch") {
      const b = document.createElement("button");
      b.type = "button";
      b.id = id;
      b.className = "toggle";
      b.setAttribute("role", "switch");
      b.addEventListener("click", () => {
        setValue(c, !getValue(c));
        paintSwitch(c);
      });
      row.append(b);
      controlEls[c.key] = { c, input: b };
    } else if (c.type === "choice") {
      const group = document.createElement("div");
      group.className = "choice";
      group.setAttribute("role", "radiogroup");
      group.setAttribute("aria-labelledby", label.id);
      for (const opt of c.options) {
        const b = document.createElement("button");
        b.type = "button";
        b.id = `${id}-${opt}`;
        b.dataset.value = opt;
        b.setAttribute("role", "radio");
        b.textContent = opt === "auto" ? t("lang_auto") : LANG_NAMES[opt];
        b.addEventListener("click", () => setValue(c, opt));
        group.append(b);
      }
      row.append(group);
      controlEls[c.key] = { c, input: group };
    } else {
      const input = document.createElement("input");
      input.type = "text";
      input.id = id;
      input.maxLength = 40;
      input.placeholder = t("namePlaceholder");
      input.spellcheck = false;
      input.addEventListener("input", () => setValue(c, input.value));
      row.append(input);
      controlEls[c.key] = { c, input };
    }
    body.append(row);
  }

  syncTweaks();
  if (focusedId && $(focusedId)) $(focusedId).focus();
}

function setupTweaksPanel(syncPicker) {
  const panel = $("tweaks");
  const toggle = $("tweaksToggle");
  const setOpen = (open) => {
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    document.documentElement.classList.toggle("tweaks-open", open);
    if (open) syncTweaks();
    syncPicker(false);
  };
  toggle.addEventListener("click", () => setOpen(panel.hidden));
  $("tweaksClose").addEventListener("click", (ev) => {
    setOpen(false);
    // return focus only for keyboard users, so mouse users don't get a stray focus ring
    if (ev.detail === 0) toggle.focus();
  });
  $("tweaksReset").addEventListener("click", () => {
    const keep = Object.fromEntries(KEEP_ON_RESET.map((k) => [k, settings[k]]));
    settings = { ...structuredClone(DEFAULTS), ...keep };
    saveSettings();
    resize();
    syncPopulation();
    updateClock();
    syncTweaks();
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && !panel.hidden) setOpen(false);
  });
  return setOpen;
}

function paintRange(c) {
  const { input, o } = controlEls[c.key];
  const v = getValue(c);
  input.value = v;
  o.textContent = c.fmt(v);
  input.style.setProperty("--p", `${((v - c.min) / (c.max - c.min)) * 100}%`);
}

function paintSwitch(c) {
  controlEls[c.key].input.setAttribute("aria-checked", String(!!getValue(c)));
}

function paintChoice(c) {
  const v = getValue(c);
  for (const b of controlEls[c.key].input.children) {
    const on = b.dataset.value === v;
    b.setAttribute("aria-checked", String(on));
    b.tabIndex = on ? 0 : -1;
  }
}

function syncTweaks() {
  for (const key in controlEls) {
    const { c, input } = controlEls[key];
    if (c.type === "range") paintRange(c);
    else if (c.type === "switch") paintSwitch(c);
    else if (c.type === "choice") paintChoice(c);
    else if (c.type === "note") updateIdleNote();
    else if (document.activeElement !== input) input.value = getValue(c);
  }
}

// What GNOME does with the screen, so the delay can be set to win the race.
function updateIdleNote() {
  const el = controlEls.idleNote && controlEls.idleNote.input;
  if (!el) return;
  const sys = HOST ? HOST.systemIdleSeconds : null;
  let text = "";
  let warn = false;
  if (sys === 0) {
    text = t("noteNever");
  } else if (typeof sys === "number" && sys > 0) {
    const m = Math.max(1, Math.round(sys / 60));
    warn = settings.idleMinutes >= m;
    text = warn ? t("noteTooLate")(m) : t("noteOk")(m);
  }
  el.textContent = text;
  el.classList.toggle("warn", warn);
}

function applyLanguage() {
  document.documentElement.lang = lang();
  for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll("[data-i18n-aria]")) el.setAttribute("aria-label", t(el.dataset.i18nAria));
  if (!IS_SAVER) {
    labelPicker();
    buildTweaks();
    if ($("hint").classList.contains("show")) $("hint").textContent = t("animals")[current].hint;
  }
  clockKey = "";
  updateClock();
}

/* =========================================================================
   Boot
   ========================================================================= */

let hintTimer = 0;
function showHint() {
  if (IS_SAVER) return;
  const el = $("hint");
  el.textContent = t("animals")[current].hint || "";
  el.classList.add("show");
  clearTimeout(hintTimer);
  hintTimer = setTimeout(hideHint, 3800);
}

function hideHint() {
  $("hint").classList.remove("show");
}

function isTyping(el) {
  return el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
}

function setupSettingsMode() {
  const syncPicker = setupPicker();
  const setOpen = setupTweaksPanel(syncPicker);
  applyLanguage();
  setOpen(true);
  showHint();

  // clicks on empty space feed or startle the animals, like in the extension
  window.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 || !ev.isPrimary) return;
    if (ev.target.closest(".glass, .tweaks, a, button, input, label")) return;
    if (document.activeElement && isTyping(document.activeElement)) document.activeElement.blur();
    tap(ev.clientX * R.dpr, ev.clientY * R.dpr);
  });

  window.addEventListener("pointermove", (ev) => {
    pointer.x = ev.clientX * R.dpr;
    pointer.y = ev.clientY * R.dpr;
    pointer.active = true;
  });
  document.addEventListener("pointerleave", () => (pointer.active = false));
  window.addEventListener("blur", () => (pointer.active = false));
}

async function boot() {
  loadSettings();
  try {
    await Promise.all([document.fonts.load('600 12px "Geist Mono"'), document.fonts.load('300 16px "Geist"')]);
  } catch {
    /* fall back to system fonts */
  }

  let order = null;
  if (IS_SAVER) {
    const seed = HOST && Number.isInteger(HOST.seed) ? HOST.seed : (Math.random() * 2 ** 31) | 0;
    order = animalOrder(seed, readLastShown());
    current = order[0];
  } else {
    current = settings.animal;
  }

  resize();
  syncPopulation(true);

  if (IS_SAVER) {
    applyLanguage();
    startRotation(order);
    if (!HOST) exitOnInput(() => (location.search = ""));
  } else {
    setupSettingsMode();
  }
  setInterval(updateClock, 1000);

  window.addEventListener("resize", () => {
    resize();
    syncPopulation();
  });

  requestAnimationFrame(frame);
}

boot();
