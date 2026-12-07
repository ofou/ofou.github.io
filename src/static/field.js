/* field.js — the live field of points behind the site.

   One field of points, drawn with WebGL2, that a page shares. It starts as
   the paper's own dot grid and lifts into a figure.

   On the home page (the deck) it re-forms into one figure per plate as you
   scroll: a halftone portrait, a network, a brain, a grid of judgements, a
   map of papers, a sky of stars, a spectrogram, a globe, an interference
   pattern, and finally the grid again, settled back onto the page.

   Every other page opens with one plate (page_plate() in build.py): the
   figure forms in the plate's stage beside the title and settles back into
   the paper as you scroll into the text. Settled, the loop stops; only the
   pointer, a scroll or a resize wakes it.

   The words are real HTML; this file only decorates them. Without WebGL a
   page drops to the plain column; under reduced motion the figures
   crossfade instead of flying, and nothing moves on its own. */
(() => {
  "use strict";

  const root = document.documentElement;
  const deck = document.querySelector(".deck");
  const pagePlate = deck ? null : document.querySelector(".slide--page");
  if (!deck && !pagePlate) {
    root.classList.remove("field-js");
    return;
  }
  const PAGE = !!pagePlate;
  const scope = deck || pagePlate;
  const plates = deck ? [...deck.querySelectorAll(".slide")] : [pagePlate];
  const mqReduce = matchMedia("(prefers-reduced-motion: reduce)");
  const mqDark = matchMedia("(prefers-color-scheme: dark)");
  const mqNarrow = matchMedia("(max-width: 899px)");
  let reduce = mqReduce.matches;
  let narrow = mqNarrow.matches;

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (a, b, v) => {
    const t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const easeInOut = (t) =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;

  /* ================================================================
     Words: reveal, decode, count.
     ================================================================ */

  const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+=<>/";
  function decode(el) {
    const final = el.dataset.text || (el.dataset.text = el.textContent);
    if (reduce) {
      el.textContent = final;
      return;
    }
    const t0 = performance.now();
    const dur = 420 + final.length * 22;
    const step = (now) => {
      const p = (now - t0) / dur;
      let out = "";
      for (let i = 0; i < final.length; i++) {
        const c = final[i];
        const start = (i / final.length) * 0.5;
        if (c === " " || p >= start + 0.42) out += c;
        else if (p >= start) out += GLYPHS[(Math.random() * GLYPHS.length) | 0];
        else out += " ";
      }
      el.textContent = out;
      if (p < 1) requestAnimationFrame(step);
      else el.textContent = final;
    };
    requestAnimationFrame(step);
  }

  const numFmt = new Intl.NumberFormat("en-US");
  function counter(b) {
    const raw = b.textContent;
    const m = raw.match(/\d[\d,]*/);
    if (!m) return null;
    const value = parseInt(m[0].replace(/,/g, ""), 10);
    if (!(value >= 10)) return null;
    // The final text holds the width (see .stat b in field.css) while the
    // number counts up inside it, so the row never reflows.
    b.dataset.final = raw;
    const n = document.createElement("span");
    n.className = "n";
    n.textContent = raw;
    b.replaceChildren(n);
    return {
      n,
      raw,
      value,
      pre: raw.slice(0, m.index),
      post: raw.slice(m.index + m[0].length),
      shown: -1,
    };
  }

  /* Per-plate state. `rev` runs 0 → 1 once a plate is first read; the
     figures use it for their reveal (stars lighting, judgements sweeping,
     arcs drawing) and the numerals count up on the same curve. */
  const REVEAL_MS = 2600;
  const ps = plates.map((p) => ({
    el: p,
    t0: 0,
    rev: reduce ? 1 : 0,
    counters: [...p.querySelectorAll(".stat b")].map(counter).filter(Boolean),
    kicker: p.querySelector(".kicker-text"),
  }));
  if (!reduce)
    ps.forEach((s) =>
      s.counters.forEach((c) => (c.n.textContent = c.pre + "0" + c.post)),
    );
  if (PAGE) ps.push({ el: null, t0: 1, rev: 1, counters: [], kicker: null });

  function activate(s) {
    if (!s.el || s.el.classList.contains("is-in")) return;
    s.el.classList.add("is-in");
    s.t0 = performance.now() + 380;
    if (s.kicker) decode(s.kicker);
  }

  const io =
    "IntersectionObserver" in window
      ? new IntersectionObserver(
          (entries) => {
            for (const e of entries) {
              if (!e.isIntersecting) continue;
              const s = ps.find((x) => x.el === e.target);
              if (s) activate(s);
            }
          },
          { rootMargin: "-30% 0px -30% 0px" },
        )
      : null;
  if (io) plates.forEach((p) => io.observe(p));
  else ps.forEach(activate);

  function tickWords(now) {
    for (const s of ps) {
      if (!s.t0 || s.rev >= 1) continue;
      s.rev = reduce ? 1 : clamp((now - s.t0) / REVEAL_MS, 0, 1);
      const p = easeInOut(s.rev);
      for (const c of s.counters) {
        const v = Math.round(c.value * p);
        if (v === c.shown) continue;
        c.shown = v;
        c.n.textContent =
          s.rev >= 1 ? c.raw : c.pre + numFmt.format(v) + c.post;
      }
    }
  }

  /* Local time in Santiago, in the hero's kicker. */
  const clock = scope.querySelector(".clock");
  if (clock) {
    const f = new Intl.DateTimeFormat("en-GB", {
      timeZone: "America/Santiago",
      hour: "2-digit",
      minute: "2-digit",
    });
    const set = () => {
      clock.textContent = f.format(new Date());
      clock.dateTime = new Date().toISOString();
    };
    set();
    setInterval(set, 20000);
  }

  /* Rail: which plate is current. */
  const railLinks = [...document.querySelectorAll(".rail a")];
  let railOn = -1;
  function setRail(i) {
    if (i === railOn) return;
    railOn = i;
    railLinks.forEach((a, k) =>
      k === i ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current"),
    );
  }

  /* ================================================================
     A beat, synthesised on demand (music plate).
     ================================================================ */

  const Beat = (() => {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    let ctx = null;
    let out = null;
    let an = null;
    let bins = null;
    let noise = null;
    let timer = 0;
    let playing = false;
    let step = 0;
    let next = 0;
    const BPM = 84;
    const SIX = 60 / BPM / 4; // one sixteenth
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    // Fmaj7, Em7, Dm7, Cmaj7: the four-bar loop, voiced low and close.
    const CHORDS = [
      [53, 57, 60, 64],
      [52, 55, 59, 62],
      [50, 53, 57, 60],
      [48, 52, 55, 59],
    ];
    const BASS = [41, 40, 38, 36];
    const KICK = [1, 0, 0, 0, 0, 0, 0, 0.6, 1, 0, 0.8, 0, 0, 0, 0, 0];
    const SNARE = [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0.25];
    const HAT = [1, 0, 0.6, 0, 1, 0, 0.6, 0.4, 1, 0, 0.6, 0, 1, 0.3, 0.6, 0];

    function init() {
      ctx = new AC();
      out = ctx.createGain();
      out.gain.value = 0.0001;
      const tone = ctx.createBiquadFilter();
      tone.type = "lowpass";
      tone.frequency.value = 6800;
      tone.Q.value = 0.2;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 3;
      comp.attack.value = 0.005;
      comp.release.value = 0.22;
      an = ctx.createAnalyser();
      an.fftSize = 256;
      an.smoothingTimeConstant = 0.6;
      out.connect(tone).connect(comp).connect(an).connect(ctx.destination);
      bins = new Uint8Array(an.frequencyBinCount);

      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

      // Vinyl: sparse clicks over a little hiss, looped.
      const crackle = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
      const c = crackle.getChannelData(0);
      for (let i = 0; i < c.length; i++) {
        c[i] = (Math.random() * 2 - 1) * 0.012;
        if (Math.random() < 0.0004) c[i] += (Math.random() * 2 - 1) * 0.7;
      }
      const src = ctx.createBufferSource();
      src.buffer = crackle;
      src.loop = true;
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 1200;
      const g = ctx.createGain();
      g.gain.value = 0.22;
      src.connect(hp).connect(g).connect(out);
      src.start();
    }

    function env(g, t, peak, attack, decay) {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    }

    function kick(t, v) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(150, t);
      o.frequency.exponentialRampToValueAtTime(44, t + 0.13);
      env(g, t, 0.95 * v, 0.004, 0.42);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + 0.5);
    }

    function snare(t, v) {
      const s = ctx.createBufferSource();
      s.buffer = noise;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 1800;
      bp.Q.value = 0.8;
      const g = ctx.createGain();
      env(g, t, 0.5 * v, 0.003, 0.2);
      s.connect(bp).connect(g).connect(out);
      s.start(t, Math.random() * 0.5);
      s.stop(t + 0.26);
      const o = ctx.createOscillator();
      const og = ctx.createGain();
      o.type = "triangle";
      o.frequency.setValueAtTime(200, t);
      o.frequency.exponentialRampToValueAtTime(130, t + 0.09);
      env(og, t, 0.28 * v, 0.002, 0.1);
      o.connect(og).connect(out);
      o.start(t);
      o.stop(t + 0.14);
    }

    function hat(t, v) {
      const s = ctx.createBufferSource();
      s.buffer = noise;
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 7600;
      const g = ctx.createGain();
      env(g, t, 0.16 * v, 0.002, 0.045);
      s.connect(hp).connect(g).connect(out);
      s.start(t, Math.random() * 0.5);
      s.stop(t + 0.07);
    }

    function chord(t, notes, dur) {
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.Q.value = 0.7;
      f.frequency.setValueAtTime(520, t);
      f.frequency.linearRampToValueAtTime(1500, t + dur * 0.35);
      f.frequency.linearRampToValueAtTime(640, t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.07, t + 0.09);
      g.gain.setTargetAtTime(0.0001, t + dur - 0.3, 0.12);
      f.connect(g).connect(out);
      for (const n of notes)
        for (const det of [-7, 7]) {
          const o = ctx.createOscillator();
          o.type = "sawtooth";
          o.frequency.value = mtof(n);
          o.detune.value = det + (Math.random() - 0.5) * 6;
          o.connect(f);
          o.start(t);
          o.stop(t + dur + 0.1);
        }
      // A soft bell an octave up, on the fifth of the chord.
      const b = ctx.createOscillator();
      const bg = ctx.createGain();
      b.type = "sine";
      b.frequency.value = mtof(notes[2] + 12);
      env(bg, t + SIX * 6, 0.05, 0.01, 1.1);
      b.connect(bg).connect(out);
      b.start(t + SIX * 6);
      b.stop(t + SIX * 6 + 1.2);
    }

    function bass(t, n, dur) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const f = ctx.createBiquadFilter();
      o.type = "triangle";
      o.frequency.value = mtof(n);
      f.type = "lowpass";
      f.frequency.value = 380;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.42, t + 0.02);
      g.gain.setTargetAtTime(0.0001, t + dur * 0.8, 0.08);
      o.connect(f).connect(g).connect(out);
      o.start(t);
      o.stop(t + dur + 0.3);
    }

    function schedule() {
      while (next < ctx.currentTime + 0.15) {
        const s = step % 16;
        const bar = Math.floor(step / 16) % 4;
        const t = next + (s % 2 ? SIX * 0.16 : 0); // a little swing
        if (KICK[s]) kick(t, KICK[s]);
        if (SNARE[s]) snare(t, SNARE[s]);
        if (HAT[s]) hat(t, HAT[s] * (0.75 + Math.random() * 0.25));
        if (s === 0) {
          chord(t, CHORDS[bar], SIX * 16);
          bass(t, BASS[bar], SIX * 6);
        }
        if (s === 10) bass(t, BASS[bar] + (bar === 3 ? 7 : 0), SIX * 5);
        next += SIX;
        step++;
      }
    }

    return {
      get playing() {
        return playing;
      },
      async start() {
        if (!ctx) init();
        await ctx.resume();
        if (playing) return;
        playing = true;
        step = 0;
        next = ctx.currentTime + 0.08;
        out.gain.cancelScheduledValues(ctx.currentTime);
        out.gain.setTargetAtTime(0.8, ctx.currentTime, 0.06);
        schedule();
        timer = setInterval(schedule, 25);
      },
      stop() {
        if (!playing) return;
        playing = false;
        clearInterval(timer);
        out.gain.cancelScheduledValues(ctx.currentTime);
        out.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.08);
        setTimeout(() => !playing && ctx.suspend(), 700);
      },
      read() {
        if (!an) return null;
        an.getByteFrequencyData(bins);
        return bins;
      },
    };
  })();

  /* Button on the plate, plus a chip that follows you while it plays. */
  const beatBtn = scope.querySelector(".beat");
  const beatNote = scope.querySelector(".beat-note");
  let chip = null;
  function syncBeat() {
    const on = !!(Beat && Beat.playing);
    if (beatBtn) {
      beatBtn.setAttribute("aria-pressed", on ? "true" : "false");
      beatBtn.querySelector(".beat-label").textContent = on ? "Stop the beat" : "Play a beat";
    }
    if (chip) chip.classList.toggle("is-on", on);
    root.classList.toggle("beat-on", on);
  }
  async function toggleBeat() {
    if (!Beat) return;
    if (Beat.playing) Beat.stop();
    else {
      try {
        await Beat.start();
      } catch (_) {}
    }
    syncBeat();
  }
  if (Beat && beatBtn) {
    beatBtn.hidden = false;
    if (beatNote) beatNote.hidden = false;
    beatBtn.addEventListener("click", toggleBeat);
    chip = document.createElement("button");
    chip.type = "button";
    chip.className = "beat-chip";
    chip.innerHTML =
      '<span class="beat-icon" aria-hidden="true"><i></i><i></i><i></i></span><span>Stop the beat</span>';
    chip.addEventListener("click", toggleBeat);
    document.body.append(chip);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && Beat.playing) {
        Beat.stop();
        syncBeat();
      }
    });
  }

  /* ================================================================
     The field.
     ================================================================ */

  // The deck ships its stage in the markup; a page gets one behind
  // everything, at the top of <body>.
  let canvas = document.querySelector(".stage canvas");
  if (!canvas) {
    const stage = document.createElement("div");
    stage.className = "stage";
    stage.setAttribute("aria-hidden", "true");
    canvas = document.createElement("canvas");
    stage.append(canvas);
    document.body.prepend(stage);
  }
  let gl = null;
  try {
    gl =
      canvas &&
      canvas.getContext("webgl2", {
        alpha: true,
        antialias: false,
        premultipliedAlpha: true,
        powerPreference: "high-performance",
      });
  } catch (_) {
    gl = null;
  }

  root.classList.add("field-ready");

  if (!gl) {
    // No field: the CSS falls back to the plain column.
    root.classList.remove("field-js");
    ps.forEach(activate);
    const loop = (now) => {
      tickWords(now);
      if (ps.some((s) => s.rev < 1)) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    return;
  }

  const SCENES = [
    "paper",
    "portrait",
    "network",
    "brain",
    "matrix",
    "galaxy",
    "stars",
    "ridgeline",
    "globe",
    "waves",
    "grid",
    "router",
  ];
  const S = Object.fromEntries(SCENES.map((n, i) => [n, i]));
  const plateScene = plates.map((p) =>
    S[p.dataset.scene] === undefined ? S.grid : S[p.dataset.scene],
  );
  const plateSide = plates.map((p) => (p.dataset.side === "right" ? -1 : 1));
  // A page is its plate, then the paper it settles into.
  if (PAGE) {
    plateScene.push(S.grid);
    plateSide.push(1);
  }
  const stageEl = PAGE ? pagePlate.querySelector(".slide-stage") : null;

  const small =
    Math.min(innerWidth, innerHeight) < 700 ||
    (navigator.hardwareConcurrency || 8) <= 4;
  const N = small ? (PAGE ? 8192 : 10240) : 16384;

  /* How much room each figure needs, in world units, to fit it to a box. */
  const EXTENT = {
    [S.portrait]: [2.6, 3.2],
    [S.network]: [3.9, 2.9],
    [S.brain]: [2.95, 2.5],
    [S.matrix]: [4.3, 2.7],
    [S.galaxy]: [4.2, 2.5],
    [S.stars]: [3.6, 3.6],
    [S.ridgeline]: [4.25, 2.4],
    [S.globe]: [3.1, 3.1],
    [S.waves]: [4.1, 2.8],
    [S.router]: [4.4, 2.3],
  };

  const FOV = 34 * DEG;
  const TAN = Math.tan(FOV / 2);
  const D0 = 7;

  /* Camera per figure: distance, yaw, pitch, and how far the pointer may
     swing it. Paper and grid sit dead on so they land on the CSS dots. */
  const CAM = [
    { d: D0, yaw: 0, pitch: 0, m: 0 }, // paper
    { d: D0, yaw: 0, pitch: 0, m: 0.1 }, // portrait
    { d: 7.3, yaw: -0.42, pitch: 0.14, m: 0.14 }, // network
    { d: 6.4, yaw: 0, pitch: 0.2, m: 0.14 }, // brain
    { d: 6.9, yaw: -0.24, pitch: 0.16, m: 0.1 }, // matrix
    { d: 6.7, yaw: 0, pitch: 0.42, m: 0.14 }, // galaxy
    { d: D0, yaw: 0, pitch: 0, m: 0.2 }, // stars
    { d: 6.5, yaw: 0, pitch: 0.5, m: 0.1 }, // ridgeline
    { d: 6.5, yaw: 0, pitch: 0.06, m: 0.12 }, // globe
    { d: 6.6, yaw: 0, pitch: 0.72, m: 0.1 }, // waves
    { d: D0, yaw: 0, pitch: 0, m: 0 }, // grid
    { d: 7.0, yaw: -0.42, pitch: 0.2, m: 0.12 }, // router
  ];
  const SCREEN = (s) => s === S.paper || s === S.grid;

  /* ---------- utilities ---------- */

  function mulberry32(a) {
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(r) {
    let u = 0;
    while (u === 0) u = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * r());
  }
  function hilbert(x, y, n) {
    let d = 0;
    for (let s = n >> 1; s > 0; s >>= 1) {
      const rx = (x & s) > 0 ? 1 : 0;
      const ry = (y & s) > 0 ? 1 : 0;
      d += s * s * ((3 * rx) ^ ry);
      if (ry === 0) {
        if (rx === 1) {
          x = n - 1 - x;
          y = n - 1 - y;
        }
        const t = x;
        x = y;
        y = t;
      }
    }
    return d;
  }
  function noise3(seed) {
    const r = mulberry32(seed);
    const perm = new Uint8Array(512);
    const p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) {
      const j = (r() * (i + 1)) | 0;
      const t = p[i];
      p[i] = p[j];
      p[j] = t;
    }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
    const val = Float32Array.from({ length: 256 }, () => r());
    const h = (X, Y, Z) => val[perm[(perm[(perm[X & 255] + Y) & 255] + Z) & 255]];
    return (x, y, z) => {
      const X = Math.floor(x);
      const Y = Math.floor(y);
      const Z = Math.floor(z);
      let fx = x - X;
      let fy = y - Y;
      let fz = z - Z;
      fx = fx * fx * (3 - 2 * fx);
      fy = fy * fy * (3 - 2 * fy);
      fz = fz * fz * (3 - 2 * fz);
      const l = (a, b, t) => a + (b - a) * t;
      return l(
        l(
          l(h(X, Y, Z), h(X + 1, Y, Z), fx),
          l(h(X, Y + 1, Z), h(X + 1, Y + 1, Z), fx),
          fy,
        ),
        l(
          l(h(X, Y, Z + 1), h(X + 1, Y, Z + 1), fx),
          l(h(X, Y + 1, Z + 1), h(X + 1, Y + 1, Z + 1), fx),
          fy,
        ),
        fz,
      );
    };
  }
  function sphereDir(r) {
    let x, y, z, l;
    do {
      x = r() * 2 - 1;
      y = r() * 2 - 1;
      z = r() * 2 - 1;
      l = x * x + y * y + z * z;
    } while (l > 1 || l < 1e-5);
    l = Math.sqrt(l);
    return [x / l, y / l, z / l];
  }

  /* A scene is N points: pos (x, y, z, size) and aux (four numbers the
     shader reads per figure). Unused points ride along at size zero on
     top of a visible neighbour, so they bud out of it in the next figure. */
  function alloc() {
    return { pos: new Float32Array(N * 4), aux: new Float32Array(N * 4), k: 0 };
  }
  function put(sc, x, y, z, s, a, b, c, d) {
    if (sc.k >= N) return;
    const i = sc.k++ * 4;
    sc.pos[i] = x;
    sc.pos[i + 1] = y;
    sc.pos[i + 2] = z;
    sc.pos[i + 3] = s;
    sc.aux[i] = a;
    sc.aux[i + 1] = b;
    sc.aux[i + 2] = c;
    sc.aux[i + 3] = d;
  }
  function finish(sc, seed) {
    const r = mulberry32(seed);
    const used = Math.max(1, sc.k);
    while (sc.k < N) {
      const j = ((r() * used) | 0) * 4;
      const i = sc.k++ * 4;
      for (let q = 0; q < 4; q++) {
        sc.pos[i + q] = sc.pos[j + q];
        sc.aux[i + q] = sc.aux[j + q];
      }
      sc.pos[i + 3] = 0;
    }
    // Sort along a Hilbert curve of the x/y footprint, so point i in one
    // figure and point i in the next sit in the same part of the frame:
    // the morph reads as a flow instead of a scramble.
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity;
    for (let i = 0; i < N; i++) {
      const x = sc.pos[i * 4];
      const y = sc.pos[i * 4 + 1];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    const span = Math.max(x1 - x0, y1 - y0, 1e-6);
    const keys = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const qx = clamp(((sc.pos[i * 4] - x0) / span) * 1023, 0, 1023) | 0;
      const qy = clamp(((sc.pos[i * 4 + 1] - y0) / span) * 1023, 0, 1023) | 0;
      keys[i] = hilbert(qx, qy, 1024) + r() * 0.5;
    }
    const idx = Uint32Array.from({ length: N }, (_, i) => i).sort(
      (a, b) => keys[a] - keys[b],
    );
    const pos = new Float32Array(N * 4);
    const aux = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      const j = idx[i] * 4;
      pos.set(sc.pos.subarray(j, j + 4), i * 4);
      aux.set(sc.aux.subarray(j, j + 4), i * 4);
    }
    return { pos, aux };
  }

  /* ---------- the figures ---------- */

  let vw = 1;
  let vh = 1;
  let gridStep = 6;

  // Paper and grid: a screen-aligned lattice that lands exactly on the
  // body's 6px dots (see `body` in style.css), every other one or so.
  function genGrid(seed, introOrigin) {
    const sc = alloc();
    const k = (2 * D0 * TAN) / vh; // world units per CSS px at z = 0
    let step = 6;
    while ((Math.floor(vw / step) + 2) * (Math.floor(vh / step) + 3) > N) step += 6;
    gridStep = step;
    const cols = Math.floor(vw / step) + 2;
    const rows = Math.floor(vh / step) + 3;
    const [ox, oy] = introOrigin;
    const diag = Math.hypot(vw, vh);
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const px = i * step + 1;
        const py = (j - 1) * step + 1;
        put(
          sc,
          (px - vw / 2) * k,
          -(py - vh / 2) * k,
          0,
          2.3 * k,
          Math.hypot(px - ox, py - oy) / diag,
          0,
          0.36,
          0,
        );
      }
    return finish(sc, seed);
  }

  // Halftone: the paper lattice again, each dot sized by the photograph.
  function genPortrait(img, dark) {
    const sc = alloc();
    const aspect = img ? img.w / img.h : 0.825;
    const used = Math.floor(N * 0.95);
    const cols = Math.round(Math.sqrt(used * aspect));
    const rows = Math.floor(used / cols);
    const H = 3.05;
    const W = H * aspect;
    const sp = H / rows;
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const u = (i + 0.5) / cols;
        const v = (j + 0.5) / rows;
        // An oval cameo around the face, the way an old plate is vignetted.
        const ex = (u - 0.5) / 0.5;
        const ey = (v - 0.44) / 0.56;
        const m = 1 - smooth(0.5, 1.0, Math.sqrt(ex * ex + ey * ey));
        let l = 0.5;
        if (img) l = clamp((sample(img, u, v) - 0.06) / 0.86, 0, 1);
        else {
          // Until the photograph arrives: a soft disc.
          l = 1 - smooth(0.0, 1.0, Math.hypot(u - 0.5, v - 0.45) * 2.4);
          if (!dark) l = 1 - l;
        }
        // Midtones are lifted so the face reads and the background recedes.
        let ink = dark ? Math.pow(l, 1.45) : Math.pow(1 - l, 1.35);
        ink *= m;
        const s = ink < 0.03 ? 0 : sp * 1.06 * Math.sqrt(ink);
        put(sc, (u - 0.5) * W, (0.5 - v) * H + 0.12, 0, s, l, 0, 0, 0);
      }
    return finish(sc, 12);
  }
  function sample(img, u, v) {
    const x = u * (img.w - 1);
    const y = v * (img.h - 1);
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = Math.min(x0 + 1, img.w - 1);
    const y1 = Math.min(y0 + 1, img.h - 1);
    const fx = x - x0;
    const fy = y - y0;
    const g = (xx, yy) => img.lum[yy * img.w + xx];
    return (
      (g(x0, y0) * (1 - fx) + g(x1, y0) * fx) * (1 - fy) +
      (g(x0, y1) * (1 - fx) + g(x1, y1) * fx) * fy
    );
  }

  // A feed-forward network: layers of nodes, S-curved edges of dots.
  function genNetwork() {
    const sc = alloc();
    const r = mulberry32(21);
    const layers = [6, 10, 10, 10, 4];
    const L = layers.length;
    const nodes = [];
    layers.forEach((cnt, l) => {
      const x = -1.85 + (3.7 * l) / (L - 1);
      const tall = 0.5 + cnt * 0.21;
      for (let i = 0; i < cnt; i++) {
        const f = cnt === 1 ? 0.5 : i / (cnt - 1);
        nodes.push({
          l,
          x,
          y: (f - 0.5) * tall,
          z: (Math.cos((f - 0.5) * Math.PI) - 0.62) * 0.55,
          act: r(),
        });
      }
    });
    const per = 26;
    for (const n of nodes)
      for (let j = 0; j < per; j++) {
        const [dx, dy, dz] = sphereDir(r);
        const rr = 0.052 * Math.cbrt(r());
        put(sc, n.x + dx * rr, n.y + dy * rr, n.z + dz * rr, 0.017, n.l, 1 + n.act * 0.98, 0.36, 0.18);
      }
    const edges = [];
    for (const a of nodes)
      for (const b of nodes) if (b.l === a.l + 1) edges.push([a, b, r() * r(), r()]);
    const each = Math.floor((N - sc.k) / edges.length);
    for (const [a, b, w, hue] of edges) {
      const dx = b.x - a.x;
      for (let j = 0; j < each; j++) {
        const t = (j + r()) / each;
        const u = 1 - t;
        // cubic Bézier with horizontal tangents at both ends
        const c1x = a.x + dx * 0.5;
        const c2x = b.x - dx * 0.5;
        const x = u * u * u * a.x + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * b.x;
        const y = u * u * u * a.y + 3 * u * u * t * a.y + 3 * u * t * t * b.y + t * t * t * b.y;
        const z = u * u * u * a.z + 3 * u * u * t * a.z + 3 * u * t * t * b.z + t * t * t * b.z;
        put(sc, x, y, z, 0.011, a.l + t, Math.min(w, 0.98), hue, 0);
      }
    }
    return finish(sc, 22);
  }

  // A brain: two folded hemispheres, cerebellum, stem, and a few neurons.
  function genBrain() {
    const sc = alloc();
    const r = mulberry32(31);
    const nz = noise3(7);
    const SCALE = 1.34;
    const fold = (x, y, z) => {
      const v = nz(x * 3.2 + 11, y * 3.2, z * 3.2) * 0.72 + nz(x * 6.4, y * 6.4 + 5, z * 6.4) * 0.28;
      return Math.min(1, Math.abs(v - 0.5) / 0.085); // 0 on a sulcus, 1 on a gyrus
    };
    const nCortex = Math.floor(N * 0.7);
    const nCereb = Math.floor(N * 0.12);
    const nStem = Math.floor(N * 0.04);
    for (let i = 0; i < nCortex; i++) {
      const h = i % 2 ? 1 : -1;
      const [dx, dy, dz] = sphereDir(r);
      let x = dx * 0.6;
      let y = dy * 0.68;
      let z = dz * 1.0;
      if (dx * h < 0) x *= 0.2; // the medial wall
      if (y < -0.22) y = -0.22 + (y + 0.22) * 0.5; // flatter base
      const tb = Math.exp(-((dz - 0.1) ** 2) / 0.12 - ((dy + 0.5) ** 2) / 0.06);
      x += h * 0.13 * tb * Math.max(0, dx * h); // temporal lobe
      y -= 0.09 * tb;
      y *= 1 + 0.08 * Math.max(0, dz);
      const g = fold(x + h * 0.3, y, z);
      const sink = 1 - 0.05 * (1 - g);
      x = x * sink + h * 0.31;
      y *= sink;
      z *= sink;
      let hue = 0.36; // frontal
      if (dz < -0.45) hue = 0.02; // occipital
      else if (tb > 0.35) hue = 0.74; // temporal
      else if (dy > 0.12 && dz < 0.3) hue = 0.55; // parietal
      put(sc, x * SCALE, y * SCALE, z * SCALE, 0.021, g, 0, hue, 0.42);
    }
    for (let i = 0; i < nCereb; i++) {
      const [dx, dy, dz] = sphereDir(r);
      const x = dx * 0.47;
      const y = dy * 0.22 - 0.38;
      const z = dz * 0.3 - 0.66;
      const fol = Math.abs(Math.sin(Math.atan2(dy, dz) * 9));
      put(sc, x * SCALE, y * SCALE, z * SCALE, 0.017, 0.3 + 0.7 * fol, 1, 0.95, 0.42);
    }
    for (let i = 0; i < nStem; i++) {
      const s = r();
      const a = r() * TAU;
      const rr = 0.13 - 0.04 * s;
      put(
        sc,
        Math.cos(a) * rr * SCALE,
        (-0.32 - 0.72 * s) * SCALE,
        (-0.26 - 0.12 * s + Math.sin(a) * rr) * SCALE,
        0.017,
        0.6,
        2,
        0.2,
        0.3,
      );
    }
    while (sc.k < N) {
      const h = sc.k % 2 ? 1 : -1;
      const [dx, dy, dz] = sphereDir(r);
      const rr = Math.cbrt(r()) * 0.82;
      put(sc, (dx * 0.5 * rr + h * 0.31) * SCALE, dy * 0.55 * rr * SCALE, dz * 0.9 * rr * SCALE, 0.013, 0.45, 3, 0.36, 0);
    }
    return finish(sc, 32);
  }

  // Evaluation: 19 small multiples, 300 queries each, plus their frames.
  function genMatrix() {
    const sc = alloc();
    const r = mulberry32(41);
    const M = 19;
    const C = 300;
    const TC = 20;
    const TR = 15;
    const sp = 0.034;
    const tw = (TC - 1) * sp;
    const th = (TR - 1) * sp;
    const gx = 0.14;
    const gy = 0.16;
    const cols = 5;
    const rows = 4;
    const W = cols * tw + (cols - 1) * gx;
    const H = rows * th + (rows - 1) * gy;
    // Each tile's dotted frame gets whatever points the dots leave over, so
    // a small budget thins the frames instead of dropping the last tiles.
    const pad = 0.05;
    const per = 2 * (tw + 2 * pad) + 2 * (th + 2 * pad);
    const step = Math.max(0.011, (M * per) / Math.max(1, N - M * C - 64));
    const ability = Array.from({ length: M }, (_, i) => 2.4 - 3.1 * (i / (M - 1)) + gauss(r) * 0.08);
    const diff = Array.from({ length: C }, () => gauss(r) * 1.25).sort((a, b) => a - b);
    for (let m = 0; m < M; m++) {
      const row = Math.floor(m / cols);
      const col = m % cols;
      const inRow = row === rows - 1 ? M - cols * (rows - 1) : cols;
      const off = ((cols - inRow) * (tw + gx)) / 2;
      const x0 = -W / 2 + col * (tw + gx) + off;
      const y0 = H / 2 - row * (th + gy);
      for (let c = 0; c < C; c++) {
        const p = 1 / (1 + Math.exp(-(ability[m] - diff[c]) * 1.7));
        const ok = r() < p ? 1 : 0;
        put(sc, x0 + (c % TC) * sp, y0 - Math.floor(c / TC) * sp, 0, 0.025, c / C, ok, 0, 0);
      }
      const ax = x0 - pad;
      const bx = x0 + tw + pad;
      const ay = y0 + pad;
      const by = y0 - th - pad;
      const cnt = Math.floor(per / step);
      for (let j = 0; j < cnt; j++) {
        let d = (j / cnt) * per;
        let x, y;
        if (d < bx - ax) {
          x = ax + d;
          y = ay;
        } else if ((d -= bx - ax) < ay - by) {
          x = bx;
          y = ay - d;
        } else if ((d -= ay - by) < bx - ax) {
          x = bx - d;
          y = by;
        } else {
          d -= bx - ax;
          x = ax;
          y = by + d;
        }
        put(sc, x, y, 0, 0.0085, 0, 2, 0, 0);
      }
    }
    return finish(sc, 42);
  }

  // Retrieval: topic clusters, a query, its nearest neighbours and beams.
  function genGalaxy() {
    const sc = alloc();
    const r = mulberry32(51);
    const K = 14;
    const cl = [];
    for (let k = 0; k < K; k++) {
      const a = k * 2.39996 + 0.5;
      const rad = 0.3 + 1.42 * Math.sqrt((k + 0.5) / K);
      cl.push({
        x: Math.cos(a) * rad,
        y: gauss(r) * 0.2,
        z: Math.sin(a) * rad * 0.82,
        s: 0.09 + 0.15 * r(),
        hue: k / (K - 1),
      });
    }
    const wsum = cl.reduce((a, c) => a + c.s * c.s, 0);
    const BEAMS = 10;
    const BEAM_PTS = 54;
    const papers = N - BEAMS * BEAM_PTS - 1;
    const P = new Float32Array(papers * 4);
    for (let i = 0; i < papers; i++) {
      let x, y, z, hue;
      if (r() < 0.12) {
        const a = r() * TAU;
        const rr = Math.sqrt(r()) * 2.05;
        x = Math.cos(a) * rr;
        z = Math.sin(a) * rr * 0.82;
        y = gauss(r) * 0.22;
        hue = r();
      } else {
        let pick = r() * wsum;
        let c = cl[0];
        for (const q of cl) {
          pick -= q.s * q.s;
          if (pick <= 0) {
            c = q;
            break;
          }
        }
        x = c.x + gauss(r) * c.s;
        y = c.y + gauss(r) * c.s * 0.7;
        z = c.z + gauss(r) * c.s;
        hue = c.hue;
      }
      P.set([x, y, z, hue], i * 4);
    }
    const q = cl[4];
    const Q = [q.x + 0.06, q.y + 0.04, q.z - 0.05];
    const near = [];
    for (let i = 0; i < papers; i++) {
      const dx = P[i * 4] - Q[0];
      const dy = P[i * 4 + 1] - Q[1];
      const dz = P[i * 4 + 2] - Q[2];
      const d = dx * dx + dy * dy + dz * dz;
      if (near.length < BEAMS || d < near[near.length - 1][0]) {
        near.push([d, i]);
        near.sort((a, b) => a[0] - b[0]);
        if (near.length > BEAMS) near.pop();
      }
    }
    const isNear = new Set(near.map((n) => n[1]));
    for (let i = 0; i < papers; i++)
      put(sc, P[i * 4], P[i * 4 + 1], P[i * 4 + 2], 0.017, r(), isNear.has(i) ? 1 : 0, P[i * 4 + 3], 0.3);
    put(sc, Q[0], Q[1], Q[2], 0.07, 0, 2, 0.36, 1);
    near.forEach(([, i], b) => {
      for (let j = 0; j < BEAM_PTS; j++) {
        const t = (j + 0.5) / BEAM_PTS;
        put(
          sc,
          Q[0] + (P[i * 4] - Q[0]) * t,
          Q[1] + (P[i * 4 + 1] - Q[1]) * t,
          Q[2] + (P[i * 4 + 2] - Q[2]) * t,
          0.012,
          t,
          3 + b / 16,
          0.36,
          1,
        );
      }
    });
    return finish(sc, 52);
  }

  // Open source: ten thousand stars, and one brighter one.
  function genStars() {
    const sc = alloc();
    const r = mulberry32(61);
    const COUNT = 10000;
    const order = Uint32Array.from({ length: COUNT }, (_, i) => i);
    for (let i = COUNT - 1; i > 0; i--) {
      const j = (r() * (i + 1)) | 0;
      const t = order[i];
      order[i] = order[j];
      order[j] = t;
    }
    for (let i = 0; i < COUNT; i++) {
      let x, y;
      const z = -4.6 + r() * 5.4;
      if (r() < 0.38) {
        const u = r() * 2 - 1;
        x = u * 5.4;
        y = u * 0.62 + gauss(r) * 0.3;
      } else {
        x = (r() * 2 - 1) * 5.4;
        y = (r() * 2 - 1) * 3.1;
      }
      const b = Math.pow(r(), 5);
      const hue = r() < 0.6 ? 0.24 : r() < 0.5 ? 0.74 : 0.04;
      put(sc, x, y, z, 0.013 + 0.062 * b, order[i] / COUNT, 0, hue, 0.1 + 0.6 * b);
    }
    const H = [0.95, 0.62, 0.7];
    put(sc, H[0], H[1], H[2], 0.15, 0.999, 1, 0.36, 1);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ])
      for (let j = 1; j <= 18; j++) {
        const d = j * 0.022;
        put(sc, H[0] + dx * d, H[1] + dy * d, H[2], 0.006 + 0.05 * (1 - j / 19), 0.999, 1, 0.36, 1);
      }
    return finish(sc, 62);
  }

  // Music: a ridgeline spectrogram, rows of dots receding into depth.
  function genRidge() {
    const sc = alloc();
    const R = 46;
    const C = Math.floor(N / R);
    for (let j = 0; j < R; j++)
      for (let i = 0; i < C; i++) {
        const u = i / (C - 1);
        const v = j / (R - 1);
        put(sc, (u - 0.5) * 3.9, -0.95 + v * 0.75, 1.25 - v * 2.5, 0.017, u, v, 0, 0);
      }
    return finish(sc, 72);
  }

  // The world: land from a 1° mask, arcs from Santiago, a graticule.
  // LAND is a 360 × 180 bitmask, one bit per degree, most significant bit
  // first: rows run south from 89.5°N, columns east from 179.5°W. It was
  // rasterised from geoBoundaries country outlines (CC BY 4.0,
  // https://www.geoboundaries.org), with Antarctica added by hand.
  const LAND =
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADv//8AAj/lAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAF////x+3///wR/AAAAAAAAAAd//AAAB/gAAAAAAAAAAAAAAAAAAAAAAAAAAA////8V//////PQAAAAAAAAwP///AA4A/8AAAAAAAAAAAAAAAAAAAAAAAAAGA///9g///////9AAAAAAAAAAAdLgAHAA//4AAAAAAAAAAAAAAAAAAAAAAAMH7v//4////////4AAAAAAAAAAAAAAAAAAH//AAAAAAAAAAAAAAAAAAAAAAcYMAxP/AP///////wAAAAAAAAAAAAAAQACD5//gAAAAAAAgAAAAAAAAAAAAH/jGe+//AH///////wAAAAAAAAAAAAB/8AABf///AAAA8DIIAAAAAAAAAAAAAD/9fz/8AAAf/////gAAAAAAAAAAAAf/gAHf////gAAH//4AAAAAAAAAAAAAP44AAa/YAAAD/////wAAAAAAAAAAAA/gAAT/////YAAE/HgAAAAAAAAAAAAAP/A8e+d/gAAD////4AAAAAAAAAAAAB+AH////////v8CfAAAAAAAAAAAAAAA///4/8//4AAA////0AAAAAAAAAAAAH4AP/////////+A//AAAAA4AABAAAAAPf/8O4///gAAf///8AAAAAAAAAAAAH4A//////////////xwAADwAA//wAACAP//B8f//8AAH///wAAAAAAAD/gAAB/A////////////////gsDAAB///+P//n//n+D5f8AAD///+AAAAAAB///AA4j////////////////////8AP////////+8Hfz4f+AAH//+AAAAAAAH///5+///////////////////////wD/////////////4Z/4AD//4AAAAAAAP///+////////////////////////8M/////////////wD/8AD//wAQYAAAAf////////////////////////////+/////////////7gf+YAD/4AA/8AAAA/9f/////////////////////////DwPf////////////w//gAD/gAA/8AAAD/8//////////////////////////AMB////////////HIA/gAD/AAAHgAAAP/z//////////////////////////AAH///////////8Aw+PAAD+AAAAAAAB//H//////////////////////////AAP///////////wAA/gAAA/AAAAAAAB//H/////////////////////////gAAX//3////////wAA/4AAAAAAAAAAAB//H//////////////////////H/8AAAA/7AH///////wAA/44AAAAAAAAAAB//h//////////////////////D8AAAAAP8AA///////4AB//4AAAAAAAAAYA5+D///////////////////8A4P4AAAAADYAAP//////8AAf/+AAAAAAAAB8AC+m///////////////////4AA/wAAAAAOAAAH///////wAf/+AAAAAAAAA8AOcH///////////////////gAB/wAAAABwAAAD////////g///AAAAAAAADcAP4H///////////////////AAB/mAAAAEAAAAAf///////z///4AAAAAAAP/AHj////////////////////yAB/DAAAAQAAAABP///////x///8AAAAAAAPPB///////////////////////AB+AAAAAAAAAAAH///////5///8AAAAAAAPfz///////////////////////AA4AAAAAAAAAAAD///////////8AAAAAAAMfn///////////////////////AAwAAAAAAAAAAAD///////////sAAAAAAAAff//////////////////////7ABgAAAAAAAAAAAB/////////+sPAAAAAAAAD///////////////////////6ADAAAAAAAAAAAAAf/////3///wfgAAAAAAAf///////////////////////6AGAAAAAAAAAAAAAf/////B///gfgAAAAAAAP///////////////////////2AIAAAAAAAAAAAAAP/////////xAAAAAAAAAD//////v/x//////////////HAwAAAAAAAAAAAAAP/////5X//+AAAAAAAAAB/////v//j//////////////EHAAAAAAAAAAAAAAP/////7v/+4AAAAAAAAAD//n/+HP/H/////////////8HcAAAAAAAAAAAAAAP/////3//wgAAAAAAAAH//zz/+AD/H/////////////4H4AAAAAAAAAAAAAAf////////gAAAAAAAAAH/4F4/8AB/j////////////+APAAAAAAAAAAAAAAAP////////gAAAAAAAAAH/4E+f+Ph/j////////////8AIAAAAAAAAAAAAAAAf///////+AAAAAAAAAAH/gMPfP///x///////////v4AMAAAAAAAAAAAAAAAP///////8AAAAAAAAAAH/IMCOP///x//////////+bwAMAAAAAAAAAAAAAAAP///////4AAAAAAAAAAH/AACHH///g//////////8B4AcAAAAAAAAAAAAAAAH///////wAAAAAAAAAAH+AAYGH///w//////////+w4A4AAAAAAAAAAAAAAAD///////wAAAAAAAAAAA8f+AAD///////////////g8D4AAAAAAAAAAAAAAAB///////wAAAAAAAAAAA7/+AAAE//////////////A8/4AAAAAAAAAAAAAAAB///////gAAAAAAAAAAB//+AAAA//////////////Ah/AAAAAAAAAAAAAAAAAP/////+AAAAAAAAAAAD//+AAAB//////////////gD4AAAAAAAAAAAAAAAAAH/////8AAAAAAAAAAAH///4OAB//////////////gDAAAAAAAAAAAAAAAAAAH/////4AAAAAAAAAAAP///+P8z//////////////wCAAAAAAAAAAAAAAAAAADf////4AAAAAAAAAAAP/////////////////////wAAAAAAAAAAAAAAAAAAADf///g4AAAAAAAAAAAP/////////P///////////wAAAAAAAAAAAAAAAAAAAAv//AAcAAAAAAAAAAg//////////n///////////wAAAAAAAAAAAAAAAAAAAB3/+AAcAAAAAAAAAAB///////9//j///////////gAAAAAAAAAAAAAAAAAAAAb/+AAMAAAAAAAAAAD///////8//w3//////////AAAAAAAAAAAAAAAAAAAAAJ/+AAMAAAAAAAAAAH///////+f/8b//////////AAAAAAAAAAAAAAAAAAAAAM/+AAAAAAAAAAAAAH///////+f/84Af///////+wAAAAAAAAAAAAAAAAAAAAGf+AAAAAAAAAAAAAP////////P//+AP///////8wAAAAAAAAAAAAAAAAAAAAAP8AA/AAAAAAAAAAf////////n///AH///////wgAAAAAAAAAAAAAAAAAAAAAP+A4DwAAAAAAAAAf////////n///AH//8P//cAAAAAAAAAAAAAABAAAAAAAAP+B4A8AAAAAAAAAf////////3//+AAf/4P/+IAAAAAAAAAAAAAAAgAAAAAAAH/B4ABwAAAAAAAAf////////x//8AA//wH/8YAAAAAAAAAAAAAAAAAAAAAAAD//wAj9AAAAAAAAP////////x//4AAf/gD/8QAQAAAAAAAAAAAAAAAAAAAAAA//wAAAAAAAAAAAP////////4//wAAf+AD/+AAwAAAAAAAAAAAAAAAAAAAAAAP/wAAAAAAAAAAAf////////4/+AAAf8AD//AAwAAAAAAAAAAAAAAAAAAAAAABP/AAAAAAAAAAAf////////8/8AAAf4AAf/gAwAAAAAAAAAAAAAAAAAAAAAAAD/gAAAAAAAAAAf/////////fwAAAPwAAP/gA4AAAAAAAAAAAAAAAAAAAAAAAA/gAAAAAAAAAAf/////////+AAAAPwAAP/wAsAAAAAAAAAAAAAAAAAAAAAAAAPgAgAAAAAAAAf/////////4AAAAHwAAN/wACAAAAAAAAAAAAAAAAAAAAAAAAHgD4AAAAAAAAP/////////wYAAAHwAAMfgALAAAAAAAAAAAAAAAAAAAAAAAADgP/KAAAAAAAH//////////4AAADwAAMPABOAAAAAAAAAAAAAAAAAAAAAAAABzPf+AAAAAAAD//////////4AAADoAAMGAANAAAAAAAAAAAAAAAAAAAAAAAAA9///AAAAAAAB//////////wAAABIAAMAAAHgAAAAAAAAAAAAAAAAAAAAAAAAE///gAAAAAAB//////////wAAAAMAAGAAAPgAAAAAAAAAAAAAAAAAAAAAAAAA///4AAAAAAAf/////////gAAAAMAADAAMDAAAAAAAAAAAAAAAAAAAAAAAAAA////AAAAAAAP/h///////gAAAAAABjgAeAAAAAAAAAAAAAAAAAAAAAAAAAAA////AAAAAAACAB///////AAAAAAABzwA+AAAAAAAAAAAAAAAAAAAAAAAAAAA////IAAAAAAAAAD/////+AAAAAAAAdwB8AAAAAAAAAAAAAAAAAAAAAAAAAAB////8AAAAAAAAAD/////8AAAAAAAAPwH8AAAAAAAAAAAAAAAAAAAAAAAAAAB////8AAAAAAAAAH/////4AAAAAAAAHQf+CQAAAAAAAAAAAAAAAAAAAAAAAAD////8AAAAAAAAAH/////wAAAAAAAAHgf8+IAAAAAAAAAAAAAAAAAAAAAAAAH/////gAAAAAAAAH///z/gAAAAAAAAD4f8ATwAAAAAAAAAAAAAAAAAAAAAAAH/////4AAAAAAAAH///z/AAAAAAAAAD4P55BzAAAAAAAAAAAAAAAAAAAAAAAH//////AAAAAAAAD////+AAAAAAAAAB+P5wA74AAAAAAAAAAAAAAAAAAAAAAH//////4AAAAAAAB////8AAAAAAAAAA8C54mf/AAAAAAAAAAAAAAAAAAAAAAH//////+AAAAAAAB////8AAAAAAAAAAcAB4AH/wIAAAAAAAAAAAAAAAAAAAAH///////gAAAAAAA////4AAAAAAAAAAMABoAA/xwAAAAAAAAAAAAAAAAAAAAH///////gAAAAAAA////4AAAAAAAAAAHkAAAI/8BAAAAAAAAAAAAAAAAAAAAD///////gAAAAAAAf///8AAAAAAAAAAB/AABA/8AAAAAAAAAAAAAAAAAAAAAB///////gAAAAAAAf///8AAAAAAAAAAAH+xgAPMAAAAAAAAAAAAAAAAAAAAAB///////gAAAAAAAf///8AAAAAAAAAAAABiAAEHAAAAAAAAAAAAAAAAAAAAAA///////AAAAAAAAf///+AAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAAAAA//////+AAAAAAAAf///+AAAAAAAAAAAAAACwCAAAAAAAAAAAAAAAAAAAAAAAf/////8AAAAAAAAf///+AQAAAAAAAAAAAAB+GAAAAAAAAAAAAAAAAAAAAAAAf/////4AAAAAAAA////+AwAAAAAAAAAAAAD+HAAAAAAAAAAAAAAAAAAAAAAAP/////4AAAAAAAA////+BwAAAAAAAAAAAB38HgAAAAAAAAAAAAAAAAAAAAAAH/////4AAAAAAAA////+D4AAAAAAAAAAAD/+HwAAAAAAAAAAAAAAAAAAAAAAB/////4AAAAAAAB////8PwAAAAAAAAAAAH//HwAAAAAAAAAAAAAAAAAAAAAAA/////4AAAAAAAB////wPwAAAAAAAAAAAP///wAAAAGAAAAAAAAAAAAAAAAAAf////4AAAAAAAA////gPgAAAAAAAAAAAP///wAAAAAAAAAAAAAAAAAAAAAAAP////wAAAAAAAAf///APgAAAAAAAAAAAf///8AAAAAAAAAAAAAAAAAAAAAAAP////wAAAAAAAAf//+APgAAAAAAAAAAH////+AAAAAAAAAAAAAAAAAAAAAAAP////gAAAAAAAAP//+AfAAAAAAAAAAAf/////AAAAAAAAAAAAAAAAAAAAAAAf////AAAAAAAAAP///AfAAAAAAAAAAA//////gAAAAAAAAAAAAAAAAAAAAAAf///4AAAAAAAAAP///AfAAAAAAAAAAB//////gAAAAAAAAAAAAAAAAAAAAAAf///gAAAAAAAAAP//+AOAAAAAAAAAAB//////wAAAAAAAAAAAAAAAAAAAAAAf///AAAAAAAAAAH//4AEAAAAAAAAAAA//////4AAAAAAAAAAAAAAAAAAAAAAf///AAAAAAAAAAH//4AAAAAAAAAAAAB//////4AAAAAAAAAAAAAAAAAAAAAAf///AAAAAAAAAAH//4AAAAAAAAAAAAA//////4AAAAAAAAAAAAAAAAAAAAAAf//+AAAAAAAAAAD//4AAAAAAAAAAAAA//////8AAAAAAAAAAAAAAAAAAAAAA///8AAAAAAAAAAB//wAAAAAAAAAAAAAf/////8AAAAAAAAAAAAAAAAAAAAAA///8AAAAAAAAAAB//gAAAAAAAAAAAAAf/////4AAAAAAAAAAAAAAAAAAAAAA///4AAAAAAAAAAA//AAAAAAAAAAAAAAf/////4AAAAAAAAAAAAAAAAAAAAAA///wAAAAAAAAAAA/+AAAAAAAAAAAAAAf/gP//4AAAAAAAAAAAAAAAAAAAAAA///gAAAAAAAAAAA/4AAAAAAAAAAAAAAf8AH//gAAAAAAAAAAAAAAAAAAAAAA///AAAAAAAAAAAAcAAAAAAAAAAAAAAAeAAF//gAAAAAAAAAAAAAAAAAAAAAB//4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB//gAABAAAAAAAAAAAAAAAAAAB//4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/AAAAgAAAAAAAAAAAAAAAAAD//4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/AAAAwAAAAAAAAAAAAAAAAAD//wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADYAAAA8AAAAAAAAAAAAAAAAAD/8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA4AAAAAAAAAAAAAAAAAD/8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACYAAAAAAAAAAAAAAAAAD/gAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAeAAADwAAAAAAAAAAAAAAAAAD/wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAcAAAHAAAAAAAAAAAAAAAAAAB/gAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIAAAeAAAAAAAAAAAAAAAAAAD/gAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA8AAAAAAAAAAAAAAAAAAD+AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD4AAAAAAAAAAAAAAAAAAH+AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABwAAAAAAAAAAAAAAAAAAH/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAH4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/gAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/8AAAAAAAAAAAH///////////////////////8AAAAAAAAAAAAAAAAAAAAAD/8AAAAAAAAAAAH///////////////////////8AAAAAAAAAAAAAAAAAAAAAD/8AAAAAAAAAAAH///////////////////////8AAAAAAAAAAAAAAAAP//////8AAAAAD/////////////////////////////8AAAAAAAAAAAAAAAAP//////8AAAAAD/////////////////////////////8AAAAAAAAAAAAAAAAP//////8AAAAAD/////////////////////////////8AAAAAAAA//////////////8AAAAAAD/////////////////////////////8AAAAAAAA//////////////8AAAAAAD/////////////////////////////8AAAAAAAA///////////////////////////////////////////////////8AAAAAAAA///////////////////////////////////////////////////8AAA////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////";
  let landMask = null;
  function land() {
    if (landMask) return landMask;
    const bin = atob(LAND);
    landMask = new Uint8Array(360 * 180);
    for (let i = 0; i < landMask.length; i++)
      landMask[i] = (bin.charCodeAt(i >> 3) >> (7 - (i & 7))) & 1;
    return landMask;
  }
  function genGlobe() {
    const sc = alloc();
    const mask = land();
    const R = 1.32;
    const isLand = (lat, lon) => {
      const row = clamp(Math.floor(90 - lat), 0, 179);
      const col = (((Math.floor(lon + 180) % 360) + 360) % 360) | 0;
      return mask[row * 360 + col] === 1;
    };
    const xyz = (lat, lon, rr = R) => {
      const a = lat * DEG;
      const o = lon * DEG;
      return [rr * Math.cos(a) * Math.sin(o), rr * Math.sin(a), rr * Math.cos(a) * Math.cos(o)];
    };
    const fib = (i, M) => {
      const y = 1 - (2 * (i + 0.5)) / M;
      return [Math.asin(y) / DEG, ((i * 137.50776405) % 360) - 180];
    };
    // Work out the land fraction once, then size the sphere to the budget.
    let hit = 0;
    for (let i = 0; i < 20000; i++) if (isLand(...fib(i, 20000))) hit++;
    const budget = Math.floor(N * 0.6);
    const M = Math.round(budget / Math.max(hit / 20000, 0.05));
    for (let i = 0; i < M; i++) {
      const [lat, lon] = fib(i, M);
      if (!isLand(lat, lon)) continue;
      put(sc, ...xyz(lat, lon), 0.02, 0, 0, 0.36, 0);
    }
    const CITY = {
      santiago: [-33.45, -70.67],
      sf: [37.77, -122.42],
      amsterdam: [52.37, 4.9],
      nc: [35.99, -78.9],
      sd: [32.72, -117.16],
      london: [51.51, -0.13],
    };
    const unit = (lat, lon) => xyz(lat, lon, 1);
    const A = unit(...CITY.santiago);
    ["sf", "amsterdam", "nc", "sd"].forEach((key, ai) => {
      const B = unit(...CITY[key]);
      const dot = clamp(A[0] * B[0] + A[1] * B[1] + A[2] * B[2], -1, 1);
      const om = Math.acos(dot);
      const so = Math.sin(om);
      const P = 300;
      for (let j = 0; j < P; j++) {
        const t = j / (P - 1);
        const wa = Math.sin((1 - t) * om) / so;
        const wb = Math.sin(t * om) / so;
        const lift = R * (1 + (0.05 + 0.3 * (om / Math.PI)) * Math.sin(Math.PI * t));
        put(
          sc,
          (A[0] * wa + B[0] * wb) * lift,
          (A[1] * wa + B[1] * wb) * lift,
          (A[2] * wa + B[2] * wb) * lift,
          0.013,
          t,
          1 + ai / 8,
          0.36,
          1,
        );
      }
    });
    for (const [key, [lat, lon]] of Object.entries(CITY)) {
      const home = key === "santiago";
      const ring = home ? 3.4 : 2.4;
      for (let j = 0; j < 40; j++) {
        const a = (j / 40) * TAU;
        put(sc, ...xyz(lat + Math.sin(a) * ring, lon + (Math.cos(a) * ring) / Math.cos(lat * DEG), R * 1.004), 0.012, j / 40, 2, home ? 0.74 : 0.36, 1);
      }
      for (let j = 0; j < 6; j++)
        put(sc, ...xyz(lat, lon, R * 1.01), home ? 0.06 : 0.045, 0, 3, home ? 0.74 : 0.36, 1);
    }
    for (let lat = -60; lat <= 60; lat += 30)
      for (let lon = -180; lon < 180; lon += 1.6) put(sc, ...xyz(lat, lon, R * 0.998), 0.008, 0, 4, 0.36, 0);
    for (let lon = -180; lon < 180; lon += 30)
      for (let lat = -88; lat <= 88; lat += 1.6) put(sc, ...xyz(lat, lon, R * 0.998), 0.008, 0, 4, 0.36, 0);
    return finish(sc, 82);
  }

  // The Lab: a disc of dots for an interference pattern.
  function genWaves() {
    const sc = alloc();
    const R = 2.0;
    const sp = Math.sqrt((Math.PI * R * R) / (N * 0.985));
    for (let z = -R; z <= R; z += sp)
      for (let x = -R; x <= R; x += sp) {
        if (x * x + z * z > R * R) continue;
        put(sc, x, 0, z, 0.018, 0, 0, 0.5, 0);
      }
    return finish(sc, 92);
  }

  /* The PDF post: a stack of pages, the parser ring, four engine lanes
     (native, text, OCR, page images), the router hub and eight hosts on a
     ring. The shader flies the pages; this geometry is mirrored there, so
     change both together. */
  const RT_HUE = [0.04, 0.53, 0.76, 0.38];
  const RT_W = 0.36;
  const RT_H = 0.46;
  const rtHost = (h) => {
    const a = (h * Math.PI) / 4 + Math.PI / 8;
    return [1.95, 0.82 * Math.sin(a), 0.82 * Math.cos(a)];
  };
  const rtLane = (k) => [0, k < 2 ? 0.2 : -0.2, k === 0 || k === 2 ? 0.2 : -0.2];
  // A cubic with handles along x, a third of the way in: S-curves that
  // leave and arrive level, at the same speed as the straight parts.
  const rtCurve = (a, b, s) => {
    const d = (b[0] - a[0]) / 3;
    const q = 1 - s;
    const w0 = q * q * q;
    const w1 = 3 * q * q * s;
    const w2 = 3 * q * s * s;
    const w3 = s * s * s;
    return [
      w0 * a[0] + w1 * (a[0] + d) + w2 * (b[0] - d) + w3 * b[0],
      (w0 + w1) * a[1] + (w2 + w3) * b[1],
      (w0 + w1) * a[2] + (w2 + w3) * b[2],
    ];
  };
  // Hosts 1 and 6 take a raw PDF. Native pages mostly try a host that
  // refuses them first and bounce; the other lanes go anywhere.
  const rtFinal = (k, j) => (k === 0 ? (j % 2 === 0 ? 1 : 6) : (j * 3 + k * 2 + 1) % 8);
  const rtFirst = (k, j) => {
    if (k !== 0 || j === 1) return rtFinal(k, j);
    const i = (j * 5 + 2) % 6;
    return i < 1 ? 0 : i < 5 ? i + 1 : 7;
  };
  function rtCenter(u, k, j) {
    const C0 = [-0.62, 0, 0];
    const H0 = [0.9, 0, 0];
    const lo = rtLane(k);
    const L0 = [-0.32, lo[1], lo[2]];
    const L1 = [0.42, lo[1], lo[2]];
    const F = rtHost(rtFirst(k, j));
    const D = rtHost(rtFinal(k, j));
    if (u < 0.279) {
      const s = clamp((u - 0.03) / 0.249, 0, 1);
      const c = rtCurve([-1.9, 0, 0], C0, s);
      c[1] += 0.12 * Math.sin(Math.PI * s) ** 2;
      return c;
    }
    if (u < 0.338) return rtCurve(C0, L0, (u - 0.279) / 0.059);
    if (u < 0.482) return L0.map((v, i) => v + (L1[i] - v) * ((u - 0.338) / 0.144));
    if (u < 0.575) return rtCurve(L1, H0, (u - 0.482) / 0.093);
    if (u < 0.78) return rtCurve(H0, F, (u - 0.575) / 0.205);
    if (F !== D && u < 0.92) {
      const s = (u - 0.78) / 0.14;
      const q = 1 - s;
      const w = [q * q * q, 3 * q * q * s, 3 * q * s * s, s * s * s];
      return [0, 1, 2].map((i) => {
        const back = i === 0 ? 0.5 : 0;
        return w[0] * F[i] + w[1] * (F[i] - back) + w[2] * (D[i] - back) + w[3] * D[i];
      });
    }
    return D;
  }
  function rtSize(u) {
    let z = 1 + (0.5 - 1) * smooth(0.03, 0.279, u);
    z += (0.46 - z) * smooth(0.279, 0.338, u);
    z += (0.3 - z) * smooth(0.482, 0.575, u);
    return z + (0.36 - z) * smooth(0.575, 0.7, u);
  }
  // One page in page units (-0.5..0.5 each way): outline with a folded
  // corner (0), a heading and paragraphs of text (1), faint paper (2).
  function pageDots(n, r) {
    const W = RT_W;
    const H = RT_H;
    const F = 0.075;
    const nb = Math.round(n * 0.3);
    const nt = Math.round(n * 0.46);
    const nf = n - nb - nt;
    const out = [];
    const along = (pts, count, closed) => {
      const segs = [];
      let total = 0;
      for (let i = 1; i < pts.length; i++) {
        const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        segs.push(l);
        total += l;
      }
      for (let c = 0; c < count; c++) {
        let d = (c / (closed ? count : Math.max(1, count - 1))) * total;
        let i = 0;
        while (i < segs.length - 1 && d > segs[i]) d -= segs[i++];
        const f = Math.min(1, d / segs[i]);
        const [x0, y0] = pts[i];
        const [x1, y1] = pts[i + 1];
        out.push([x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, 0]);
      }
    };
    const nfold = Math.round(nb * 0.12);
    along(
      [
        [-W / 2, -H / 2],
        [W / 2, -H / 2],
        [W / 2, H / 2 - F],
        [W / 2 - F, H / 2],
        [-W / 2, H / 2],
        [-W / 2, -H / 2],
      ],
      nb - nfold,
      true,
    );
    along(
      [
        [W / 2 - F, H / 2],
        [W / 2 - F, H / 2 - F],
        [W / 2, H / 2 - F],
      ],
      nfold,
      false,
    );
    const x0 = -W / 2 + 0.045;
    const wMax = W - 0.09;
    let y = H / 2 - 0.075;
    const lines = [
      [x0, y, wMax * 0.5],
      [x0, y - 0.012, wMax * 0.5],
    ];
    y -= 0.06;
    let run = 0;
    while (y > -H / 2 + 0.05) {
      const last = run >= 2 + ((r() * 3) | 0);
      lines.push([x0, y, wMax * (last ? 0.3 + r() * 0.35 : 0.78 + r() * 0.22)]);
      y -= last ? 0.05 : 0.031;
      run = last ? 0 : run + 1;
    }
    const step = lines.reduce((t, l) => t + l[2], 0) / Math.max(1, nt);
    for (const [lx, ly, w] of lines) {
      const k = Math.max(1, Math.round(w / step));
      for (let i = 0; i < k; i++) out.push([lx + ((i + 0.5) * w) / k, ly, 1]);
    }
    for (let i = 0; i < nf; i++) out.push([(r() - 0.5) * (W - 0.03), (r() - 0.5) * (H - 0.03), 2]);
    return out.map(([x, yy, t]) => [x / W, yy / H, t]);
  }
  function genRouter() {
    const sc = alloc();
    const r = mulberry32(111);
    const q = N / 16384;
    const kp = Math.max(160, Math.round(540 * q));
    const C0 = [-0.62, 0, 0];
    const H0 = [0.9, 0, 0];
    // The stack: the next page on top, the outlines of four more behind.
    for (const [lx, ly, t] of pageDots(kp, mulberry32(300)))
      put(sc, -1.9 + lx * RT_W, ly * RT_H, 0, t === 2 ? 0.009 : 0.012, 0, 0, 0, 0);
    for (let i = 1; i <= 4; i++)
      for (const [lx, ly, t] of pageDots(kp, mulberry32(300 + i)))
        if (t === 0)
          put(sc, -1.9 + i * 0.022 + lx * RT_W, -i * 0.016 + ly * RT_H, -i * 0.05, 0.011, i / 10, 0, 0, 0);
    // The parser ring, three strands and a few sparks, and the router hub.
    const nr = Math.round(250 * q);
    [0.47, 0.5, 0.53].forEach((rad, si) => {
      for (let i = 0; i < nr; i++) {
        const a = (i / nr) * TAU + si * 0.37;
        put(sc, C0[0] + (si - 1) * 0.012, rad * Math.sin(a), rad * Math.cos(a), 0.012, si * 0.3, 1.25, 0, 0);
      }
    });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU;
      put(sc, C0[0], 0.5 * Math.sin(a), 0.5 * Math.cos(a), 0.028, 1, 1.25, 0, 0);
    }
    const nh = Math.round(110 * q);
    for (let i = 0; i < nh; i++) {
      const a = (i / nh) * TAU;
      put(sc, H0[0], 0.12 * Math.sin(a), 0.12 * Math.cos(a), 0.013, 0, 1.75, 0, 0);
    }
    for (let i = 0; i < Math.round(50 * q); i++) {
      const d = sphereDir(r);
      put(sc, H0[0] + d[0] * 0.045, d[1] * 0.045, d[2] * 0.045, 0.012, 0, 1.75, 0, 0);
    }
    // Hosts: small wire cubes.
    const e = 0.075;
    const ne = Math.max(6, Math.round(12 * Math.sqrt(q)));
    const edges = [];
    for (const ax of [0, 1, 2])
      for (const sa of [-1, 1])
        for (const sb of [-1, 1]) {
          const A = [0, 0, 0];
          const B = [0, 0, 0];
          const [o1, o2] = [0, 1, 2].filter((v) => v !== ax);
          A[ax] = -1;
          B[ax] = 1;
          A[o1] = B[o1] = sa;
          A[o2] = B[o2] = sb;
          edges.push([A, B]);
        }
    for (let h = 0; h < 8; h++) {
      const c = rtHost(h);
      for (const [A, B] of edges)
        for (let i = 0; i <= ne; i++) {
          const s = i / ne;
          put(sc, c[0] + e * (A[0] + (B[0] - A[0]) * s), c[1] + e * (A[1] + (B[1] - A[1]) * s),
            c[2] + e * (A[2] + (B[2] - A[2]) * s), 0.011, h / 8, 2, 0, 0);
        }
    }
    // Faint rails: the way in, the four lanes, the spokes and the host ring.
    const rail = (fn, n, hue, tint) => {
      for (let i = 0; i < n; i++) {
        const s = (i + 0.5) / n;
        const p = fn(s);
        put(sc, p[0], p[1], p[2], 0.011, s, 3, hue, tint);
      }
    };
    rail((s) => rtCurve([-1.68, 0, 0], C0, s), Math.round(90 * q), 0.38, 0.1);
    for (let k = 0; k < 4; k++) {
      const lo = rtLane(k);
      const L0 = [-0.32, lo[1], lo[2]];
      const L1 = [0.42, lo[1], lo[2]];
      rail(
        (s) =>
          s < 0.22
            ? rtCurve(C0, L0, s / 0.22)
            : s < 0.68
              ? L0.map((v, i) => v + (L1[i] - v) * ((s - 0.22) / 0.46))
              : rtCurve(L1, H0, (s - 0.68) / 0.32),
        Math.round(120 * q),
        RT_HUE[k],
        0.55,
      );
    }
    for (let h = 0; h < 8; h++) rail((s) => rtCurve(H0, rtHost(h), s), Math.round(70 * q), 0.38, 0.12);
    rail((s) => [1.95, 0.82 * Math.sin(s * TAU), 0.82 * Math.cos(s * TAU)], Math.round(240 * q), 0.38, 0.12);
    // Sixteen pages in flight, four per lane, evenly spaced in time. Each
    // sits where it is at time zero, so the intro lands on the right spot.
    for (let i = 0; i < 16; i++) {
      const k = i % 4;
      const j = (i / 4) | 0;
      const ph = i / 16;
      const c = rtCenter(ph, k, j);
      const z = rtSize(ph);
      for (const [lx, ly, t] of pageDots(kp, mulberry32(400 + i))) {
        const code = t * 64 + k * 16 + j;
        put(sc, c[0] + lx * RT_W * z, c[1] + ly * RT_H * z, c[2], t === 2 ? 0.011 : t === 1 ? 0.013 : 0.014,
          ph, 4 + (code + 0.5) / 256, lx, ly);
      }
    }
    return finish(sc, 112);
  }

  /* ---------- GL ---------- */

  const VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec4 aA;
layout(location = 1) in vec4 aAx;
layout(location = 2) in vec4 aB;
layout(location = 3) in vec4 aBx;
layout(location = 4) in vec4 aSeed;

uniform mat4 uProj;
uniform mat4 uView;
uniform vec3 uCam;
uniform float uTime;
uniform float uMix;
uniform int uSA;
uniform int uSB;
uniform float uRevA;
uniform float uRevB;
uniform float uAgeA;
uniform float uAgeB;
uniform float uFit;
uniform float uPx;
uniform vec2 uMouse;
uniform vec2 uMouseW;
uniform float uMouseAmt;
uniform float uAspect;
uniform float uGridShift;
uniform float uReduce;
uniform float uPick;
uniform float uAlpha;
uniform float uIntro;
uniform vec3 uInk;
uniform vec3 uSpec[6];
uniform vec4 uAudio;
uniform float uPlaying;
uniform float uHead;
uniform vec2 uVeil;
uniform float uRest;
uniform vec3 uLens;
uniform sampler2D uSpectro;

out vec4 vColor;
out float vPx;

const float PI = 3.14159265;

vec3 spectrum(float w) {
  w = clamp(w, 0.0, 1.0);
  vec3 c = mix(uSpec[0], uSpec[1], smoothstep(0.0, 0.24, w));
  c = mix(c, uSpec[2], smoothstep(0.16, 0.42, w));
  c = mix(c, uSpec[3], smoothstep(0.34, 0.56, w));
  c = mix(c, uSpec[4], smoothstep(0.5, 0.76, w));
  return mix(c, uSpec[5], smoothstep(0.72, 1.0, w));
}
vec3 rotY(vec3 p, float a) {
  float c = cos(a), s = sin(a);
  return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
}
vec3 rotX(vec3 p, float a) {
  float c = cos(a), s = sin(a);
  return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z);
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

// The router figure's geometry, mirrored from genRouter.
vec3 rtHost(int h) {
  float a = float(h) * 0.7853982 + 0.3926991;
  return vec3(1.95, 0.82 * sin(a), 0.82 * cos(a));
}
vec3 rtLane(int k) {
  return vec3(0.0, k < 2 ? 0.2 : -0.2, (k == 0 || k == 2) ? 0.2 : -0.2);
}
vec3 rtCurve(vec3 a, vec3 b, float s) {
  float d = (b.x - a.x) / 3.0;
  float q = 1.0 - s;
  return q * q * q * a + 3.0 * q * q * s * (a + vec3(d, 0.0, 0.0))
    + 3.0 * q * s * s * (b - vec3(d, 0.0, 0.0)) + s * s * s * b;
}
int rtFinal(int k, int j) {
  return k == 0 ? (j % 2 == 0 ? 1 : 6) : (j * 3 + k * 2 + 1) % 8;
}
int rtFirst(int k, int j) {
  if (k != 0 || j == 1) return rtFinal(k, j);
  int i = (j * 5 + 2) % 6;
  return i < 1 ? 0 : (i < 5 ? i + 1 : 7);
}
float rtHue(int k) {
  return k == 0 ? 0.04 : (k == 1 ? 0.53 : (k == 2 ? 0.76 : 0.38));
}
vec3 rtCenter(float u, int k, int j) {
  vec3 C0 = vec3(-0.62, 0.0, 0.0);
  vec3 H0 = vec3(0.9, 0.0, 0.0);
  vec3 L0 = vec3(-0.32, 0.0, 0.0) + rtLane(k);
  vec3 L1 = vec3(0.42, 0.0, 0.0) + rtLane(k);
  int f = rtFirst(k, j);
  int h = rtFinal(k, j);
  vec3 F = rtHost(f);
  vec3 D = rtHost(h);
  if (u < 0.279) {
    float s = clamp((u - 0.03) / 0.249, 0.0, 1.0);
    vec3 c = rtCurve(vec3(-1.9, 0.0, 0.0), C0, s);
    float w = sin(PI * s);
    c.y += 0.12 * w * w;
    return c;
  }
  if (u < 0.338) return rtCurve(C0, L0, (u - 0.279) / 0.059);
  if (u < 0.482) return mix(L0, L1, (u - 0.338) / 0.144);
  if (u < 0.575) return rtCurve(L1, H0, (u - 0.482) / 0.093);
  if (u < 0.78) return rtCurve(H0, F, (u - 0.575) / 0.205);
  if (f != h && u < 0.92) {
    // Refused: back out toward the hub and on to a host that takes it.
    float s = (u - 0.78) / 0.14;
    float q = 1.0 - s;
    vec3 back = vec3(0.5, 0.0, 0.0);
    return q * q * q * F + 3.0 * q * q * s * (F - back) + 3.0 * q * s * s * (D - back) + s * s * s * D;
  }
  return D;
}

struct Pt { vec3 p; float s; vec3 c; float a; };

Pt scene(int sc, vec4 P, vec4 X, vec4 seed, float rev, float age) {
  vec3 p = P.xyz;
  float s = P.w;
  float a = 1.0;
  float hue = X.z;
  float tint = X.w;
  float glow = 0.0;
  float t = uTime;
  float live = 1.0 - uReduce;

  if (sc == 0 || sc == 10) {
    p.y += uGridShift;
    if (sc == 0) {
      a = 0.0;
    } else {
      // Settled paper: faint (or gone, on a page), brightening a little
      // under the pointer.
      float d = length(p.xy - uMouseW);
      float lens = exp(-d * d * uLens.z) * uMouseAmt * live;
      s *= 1.0 + uLens.x * lens;
      a = uRest + uLens.y * lens;
      tint = 0.5 * lens;
      hue = 0.36;
    }
  } else {
    if (sc == 1) {
      p.z += (X.x - 0.5) * 0.34;
      p.z += 0.03 * sin(t * 0.9 + p.y * 3.0 + p.x * 2.0) * live;
    } else if (sc == 2) {
      float kind = floor(X.y);
      float w = fract(X.y);
      float front = mod(t * 0.62, 5.8) - 0.7;
      float d = X.x - front;
      float pulse = exp(-d * d * 9.0) * live;
      if (kind < 0.5) {
        glow = pulse * (0.15 + 0.85 * w);
        a = 0.34 + 0.66 * glow;
        s *= 1.0 + glow * 1.6;
        hue = mix(0.24, 0.9, X.z);
        tint = glow;
      } else {
        glow = pulse;
        s *= 1.0 + glow * 0.9;
      }
      p += 0.01 * vec3(sin(t * 1.3 + seed.y * 40.0), cos(t * 1.1 + seed.z * 40.0), 0.0) * live;
    } else if (sc == 3) {
      float g = X.x;
      float kind = floor(X.y + 0.5);
      vec3 q = p;
      p = rotY(p, 0.95 + age * 0.14 * live);
      float wave = sin(dot(q, vec3(0.25, 0.35, 0.9)) * 3.2 - t * 1.6);
      float band = smoothstep(0.8, 1.0, wave) * live;
      float ph = fract(seed.x * 17.0 + t * (0.11 + 0.21 * seed.y));
      float spike = exp(-ph * 70.0) * step(0.5, seed.z) * live;
      glow = max(band * 0.45, spike);
      hue = mix(hue, 0.74, spike);
      tint = mix(tint, 1.0, spike);
      s *= (0.5 + 0.65 * g) * (1.0 + spike * 2.2);
      a = kind > 2.5 ? 0.5 : 0.5 + 0.5 * g;
    } else if (sc == 4) {
      float kind = floor(X.y + 0.5);
      float r = X.x;
      float sweep = rev * 1.04;
      float judged = smoothstep(r, r + 0.012, sweep);
      float flash = exp(-pow((sweep - r) * 28.0, 2.0)) * step(r, sweep);
      if (kind > 1.5) {
        a = 0.32 * smoothstep(0.0, 0.25, rev + 0.12);
        tint = 0.0;
      } else if (kind > 0.5) {
        tint = 0.92 * judged;
        hue = 0.36;
        s *= 0.68 + 0.36 * judged;
      } else {
        tint = 0.95 * judged;
        hue = 0.97;
        s *= mix(0.68, 0.5, judged);
      }
      glow = flash;
      s *= 1.0 + flash;
      p.y += 0.016 * sin(t * 0.8 + p.x * 1.6) * live;
    } else if (sc == 5) {
      float kind = floor(X.y + 0.001);
      p = rotY(p, age * 0.06 * live);
      if (kind > 2.5) {
        float bi = fract(X.y);
        float head = rev * 1.5 - bi * 0.5;
        float on = smoothstep(X.x - 0.03, X.x, head);
        float run = exp(-pow((fract(t * 0.45 + bi * 3.7) - X.x) * 7.0, 2.0)) * live;
        a = on * (0.45 + 0.55 * run);
        s *= on * (1.0 + run * 1.2);
        glow = run * on;
      } else if (kind > 1.5) {
        float pul = 0.5 + 0.5 * sin(t * 3.2);
        s *= 1.0 + 0.35 * pul * live;
        glow = 0.5;
      } else if (kind > 0.5) {
        float on = smoothstep(0.55, 0.95, rev);
        tint = mix(tint, 1.0, on);
        hue = mix(hue, 0.74, on);
        s *= 1.0 + 1.5 * on;
        glow = on * 0.6;
      }
    } else if (sc == 6) {
      float kind = floor(X.y + 0.5);
      float r = X.x;
      float lit = smoothstep(r - 0.004, r, rev * 1.002);
      float tw = 0.78 + 0.22 * sin(t * (1.3 + seed.y * 2.6) + seed.z * 50.0) * live;
      float pop = exp(-max(rev - r, 0.0) * 160.0) * lit;
      if (kind > 0.5) {
        float on = smoothstep(0.96, 1.0, rev);
        a = on;
        s *= on * (0.92 + 0.08 * sin(t * 2.0));
        glow = on;
      } else {
        a = lit;
        s *= tw * lit * (1.0 + pop * 1.6);
        glow = pop;
      }
      p = rotY(p, 0.04 * sin(t * 0.06) * live);
    } else if (sc == 7) {
      float u = X.x;
      float v = X.y;
      float x = u * 2.0 - 1.0;
      float env = exp(-pow(x / 0.42, 2.0));
      float n1 = vnoise(vec2(u * 22.0 + v * 7.0, v * 6.1 + t * 0.5 * live));
      float n2 = vnoise(vec2(u * 57.0 - t * 0.7 * live, v * 13.0));
      float idle = env * (0.1 + 0.9 * n1 * n1) * (0.55 + 0.45 * n2) + 0.015 * n2;
      float spec = 0.0;
      if (uPlaying > 0.001) {
        float fu = pow(abs(x), 0.62);
        float fx = fu * 110.0;
        int row = int(mod(uHead - floor(v * 63.0 + 0.5) + 64.0, 64.0));
        float s0 = texelFetch(uSpectro, ivec2(int(fx), row), 0).r;
        float s1 = texelFetch(uSpectro, ivec2(min(int(fx) + 1, 127), row), 0).r;
        spec = mix(s0, s1, fract(fx));
        spec = spec * spec * (1.0 - 0.4 * fu);
      }
      float h = mix(idle, spec * 1.2, uPlaying);
      p.y += h * 0.9;
      glow = h * 0.7;
      tint = clamp(h * 1.6, 0.0, 1.0);
      hue = 0.12 + 0.88 * clamp(h * 1.25, 0.0, 1.0);
      s *= 0.75 + 0.9 * h;
      a = 1.0 - v * 0.55;
    } else if (sc == 8) {
      float kind = floor(X.y + 0.001);
      vec3 q = rotY(p, 1.02 + 0.38 * sin(age * 0.11) * live);
      q = rotX(q, 0.16);
      float vis = smoothstep(-0.18, 0.32, dot(normalize(q), normalize(uCam)));
      p = q;
      if (kind > 3.5) {
        a = 0.3 * mix(0.2, 1.0, vis);
        s *= mix(0.6, 1.0, vis);
      } else if (kind > 2.5) {
        a = vis;
        s *= mix(0.4, 1.0, vis);
        glow = 0.4 * vis;
      } else if (kind > 1.5) {
        float pul = 0.5 + 0.5 * sin(t * 2.4 - X.x * 12.566);
        a = vis * (0.55 + 0.45 * pul);
        s *= vis;
      } else if (kind > 0.5) {
        float ai = fract(X.y) * 8.0;
        float head = rev * 1.45 - ai * 0.1;
        float on = smoothstep(X.x - 0.02, X.x, head);
        float run = exp(-pow((fract(t * 0.3 + ai * 0.23) - X.x) * 9.0, 2.0)) * live;
        a = on * (0.55 + 0.45 * run) * mix(0.3, 1.0, vis);
        s *= on * (1.0 + 1.2 * run);
        glow = run * on;
      } else {
        a = mix(0.12, 1.0, vis);
        s *= mix(0.5, 1.0, vis);
      }
    } else if (sc == 9) {
      vec2 xz = p.xz;
      vec2 s1 = vec2(-0.7 + 0.25 * sin(t * 0.21), -0.3 + 0.2 * cos(t * 0.17));
      vec2 s2 = vec2(0.72 + 0.2 * cos(t * 0.19), 0.35 + 0.18 * sin(t * 0.23));
      float r1 = length(xz - s1);
      float r2 = length(xz - s2);
      float ph = t * 2.4 * live + 1.3;
      float h = 0.5 * (sin(r1 * 15.0 - ph) / (1.0 + r1 * 1.3) + sin(r2 * 15.0 - ph) / (1.0 + r2 * 1.3));
      p.y += h * 0.2;
      tint = clamp(abs(h) * 1.7, 0.0, 1.0);
      hue = 0.52 + 0.42 * h;
      s *= 0.7 + 0.75 * abs(h);
      glow = max(h, 0.0) * 0.5;
    } else if (sc == 11) {
      float kind = floor(X.y);
      float cyc = t / 14.0;
      if (kind > 3.5) {
        // A page in flight. The ring is the parser: after it the free
        // parser keeps only the text, OCR scans the page, page images
        // break into tiles, and native passes the file through.
        int code = int(fract(X.y) * 256.0);
        int part = code / 64;
        int k = (code / 16) % 4;
        int j = code % 16;
        float u = fract(cyc + X.x);
        bool bounce = rtFirst(k, j) != rtFinal(k, j);
        float uEnd = bounce ? 0.92 : 0.78;
        float sz = mix(1.0, 0.5, smoothstep(0.03, 0.279, u));
        sz = mix(sz, 0.46, smoothstep(0.279, 0.338, u));
        sz = mix(sz, 0.3, smoothstep(0.482, 0.575, u));
        sz = mix(sz, 0.36, smoothstep(0.575, 0.7, u));
        float gone = smoothstep(uEnd, uEnd + 0.05, u);
        float tf = smoothstep(0.262, 0.3, u);
        vec2 l = X.zw;
        if (k == 3) {
          vec2 g = vec2(4.0, 5.0);
          vec2 cen = (floor((l + 0.5) * g) + 0.5) / g - 0.5;
          l = mix(l, cen + (l - cen) * 0.55, tf);
        }
        vec3 off = rotY(vec3(l.x * 0.36, l.y * 0.46, 0.0), 0.3 * sin(u * 11.0 + float(j) * 1.7 + float(k)));
        p = rtCenter(u, k, j) + off * sz;
        hue = rtHue(k);
        tint = mix(0.1, 0.9, tf);
        a = smoothstep(0.0, 0.025, u) * (1.0 - gone) * (part == 2 ? 0.32 : (part == 1 ? 0.9 : 1.0));
        s *= mix(1.0, sz, 0.45) * (1.0 - gone);
        if (k == 1 && part != 1) {
          a *= 1.0 - tf;
          s *= 1.0 - 0.6 * tf;
        }
        if (k == 2) {
          float scan = 0.55 - 1.1 * fract(t * 0.75 + float(j) * 0.37);
          float band = exp(-pow((X.w - scan) * 14.0, 2.0)) * tf;
          glow = band;
          s *= 1.0 + 0.9 * band;
        }
        if (bounce) {
          float hit = exp(-pow((u - 0.78) * 50.0, 2.0));
          hue = mix(hue, 1.0, hit);
          tint = max(tint, hit);
          glow = max(glow, hit);
        }
      } else if (kind > 2.5) {
        // Rails, with a slow shimmer running along them.
        float sh = exp(-pow((fract(X.x - t * 0.12) - 0.5) * 9.0, 2.0));
        hue = X.z;
        tint = X.w;
        a = 0.3 + 0.3 * sh;
        glow = 0.3 * sh;
      } else if (kind > 1.5) {
        // A host. It lights in the lane's colour when a page lands, and
        // flashes rose when it refuses a raw PDF.
        int h = int(X.x * 8.0 + 0.5);
        vec3 hc = rtHost(h);
        p = hc + rotY(rotX(p - hc, 0.5), t * 0.25 + float(h) * 0.8);
        bool acc = h == 1 || h == 6;
        hue = 0.38;
        tint = acc ? 0.55 : 0.08;
        float lh = acc ? 0.04 : 0.38;
        float lit = 0.0;
        float no = 0.0;
        for (int i = 0; i < 16; i++) {
          int kk = i % 4;
          int jj = i / 4;
          float ui = fract(cyc + float(i) / 16.0);
          int f = rtFirst(kk, jj);
          int d = rtFinal(kk, jj);
          float e1 = exp(-pow((ui - 0.79) * 30.0, 2.0));
          if (f == h && f != d) no = max(no, e1);
          if (d == h) {
            float e = f == d ? e1 : exp(-pow((ui - 0.93) * 30.0, 2.0));
            if (e > lit) {
              lit = e;
              lh = rtHue(kk);
            }
          }
        }
        hue = mix(mix(acc ? 0.04 : 0.38, lh, lit), 1.0, no);
        tint = max(tint, max(lit, no));
        glow = max(lit, no);
        s *= 1.0 + 0.9 * glow;
        a = 0.75 + 0.25 * glow;
      } else if (kind > 0.5) {
        // The parser ring (three strands, a few sparks) and the router hub:
        // both turn, and pulse as each page passes through.
        bool hub = fract(X.y) > 0.5;
        vec3 c0 = hub ? vec3(0.9, 0.0, 0.0) : vec3(-0.62, 0.0, 0.0);
        float spark = step(0.95, X.x);
        float spin = hub ? 0.9 : (spark > 0.5 ? 0.7 : (X.x > 0.45 ? -0.22 : 0.3));
        p = c0 + rotX(p - c0, t * spin);
        float at = hub ? 0.575 : 0.279;
        float d = (fract(cyc * 16.0 - at * 16.0 + 0.5) - 0.5) / 16.0;
        float pulse = exp(-pow(d * 45.0, 2.0));
        hue = 0.38;
        tint = 0.3 + 0.6 * pulse;
        glow = max(pulse, 0.6 * spark);
        s *= (1.0 + 0.7 * pulse);
      } else {
        // The stack: the outline of each page behind fades with depth.
        a = 1.0 - X.x * 1.6;
        tint = 0.0;
      }
    }
    p *= uFit;
    s *= uFit;
  }
  Pt o;
  o.p = p;
  o.s = s;
  o.a = a;
  o.c = mix(uInk, spectrum(hue), clamp(tint + glow * 0.5, 0.0, 1.0));
  return o;
}

void main() {
  Pt A = scene(uSA, aA, aAx, aSeed, uRevA, uAgeA);
  Pt B = scene(uSB, aB, aBx, aSeed, uRevB, uAgeB);
  float m;
  if (uPick >= 0.0) {
    m = uPick;
  } else {
    float spread = uIntro > 0.5 ? 0.6 : 0.42;
    float st = (uIntro > 0.5 ? aAx.x : aSeed.x) * spread;
    m = clamp((uMix - st) / (1.0 - spread), 0.0, 1.0);
    m = m * m * (3.0 - 2.0 * m);
  }
  vec3 p = mix(A.p, B.p, m);
  vec3 dir = normalize(aSeed.yzw - 0.5 + vec3(1e-3));
  p += dir * sin(m * PI) * (0.22 + 0.5 * aSeed.x) * (1.0 - uReduce) * max(uFit, 0.5);
  float size = mix(A.s, B.s, m) * (1.0 + 0.22 * uAudio.y * uPlaying);
  vec3 col = mix(A.c, B.c, m);
  float alpha = mix(A.a, B.a, m);

  vec4 vp = uView * vec4(p, 1.0);
  vec4 cp = uProj * vp;
  vec2 d = cp.xy / cp.w - uMouse;
  d.x *= uAspect;
  float r = length(d);
  // The pointer parts a figure's dots. On the lattice it only swells it:
  // dots move out a few pixels, most at mid-radius and not at all under
  // the pointer, so no hole or streaks open up there.
  float lattice = mix(uSA == 0 || uSA == 10 ? 1.0 : 0.0, uSB == 0 || uSB == 10 ? 1.0 : 0.0, m);
  float push = uMouseAmt * (1.0 - smoothstep(0.0, 0.2, r)) * (1.0 - uReduce);
  vec2 shove = mix((d / max(r, 1e-4)) * 0.075, d * 0.3, lattice);
  vp.xy += shove * push * (-vp.z) / uProj[1][1];
  gl_Position = uProj * vp;

  // The star field fills the frame, so it thins out behind the words.
  float veil = mix(uSA == 6 ? 0.9 : 0.0, uSB == 6 ? 0.9 : 0.0, m);
  if (veil > 0.0) {
    vec2 n = gl_Position.xy / gl_Position.w;
    float copy = uVeil.y > 0.5
      ? 1.0 - smoothstep(-0.5, 0.05, n.y)
      : 1.0 - smoothstep(-0.05, 0.22, n.x * uVeil.x);
    alpha *= 1.0 - veil * copy;
  }

  float px = size * uPx / max(-vp.z, 0.05) * (1.0 + push * mix(0.5, 0.15, lattice));
  vPx = max(px, 1.4);
  float cov = clamp(px / 1.4, 0.0, 1.0);
  gl_PointSize = min(vPx, 64.0);
  vColor = vec4(col, alpha * cov * cov * uAlpha);
}`;

  const FRAG = `#version 300 es
precision highp float;
in vec4 vColor;
in float vPx;
uniform float uDark;
out vec4 frag;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r = length(c);
  float edge = 1.0 - smoothstep(1.0 - 2.4 / vPx, 1.0, r);
  float a = vColor.a * edge;
  if (a < 0.003) discard;
  frag = vec4(vColor.rgb * a, a * (1.0 - 0.42 * uDark));
}`;

  function compile(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(sh) || "shader");
    return sh;
  }

  let prog = null;
  let U = {};
  let bufs = [];
  let seedBuf = null;
  let vao = null;
  let spectro = null;

  function setupGL() {
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(prog) || "link");
    gl.useProgram(prog);
    U = {};
    const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(prog, i);
      const name = info.name.replace(/\[0\]$/, "");
      U[name] = gl.getUniformLocation(prog, info.name);
    }
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    for (let l = 0; l < 5; l++) gl.enableVertexAttribArray(l);

    const r = mulberry32(99);
    const seeds = Float32Array.from({ length: N * 4 }, () => r());
    seedBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, seedBuf);
    gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);
    gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 0, 0);

    bufs = SCENES.map(() => ({ pos: gl.createBuffer(), aux: gl.createBuffer() }));

    spectro = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, spectro);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 128, 64, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(128 * 64));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(U.uSpectro, 0);

    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    bound = [-1, -1];
  }

  function upload(s, data) {
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs[s].pos);
    gl.bufferData(gl.ARRAY_BUFFER, data.pos, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs[s].aux);
    gl.bufferData(gl.ARRAY_BUFFER, data.aux, gl.STATIC_DRAW);
    if (bound[0] === s || bound[1] === s) bound = [-1, -1];
  }

  let bound = [-1, -1];
  function bindPair(a, b) {
    if (bound[0] === a && bound[1] === b) return;
    const set = (loc, buf) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 0, 0);
    };
    set(0, bufs[a].pos);
    set(1, bufs[a].aux);
    set(2, bufs[b].pos);
    set(3, bufs[b].aux);
    bound = [a, b];
  }

  /* ---------- palette ---------- */

  const swatch = document
    .createElement("canvas")
    .getContext("2d", { willReadFrequently: true });
  function rgb(css) {
    swatch.clearRect(0, 0, 1, 1);
    swatch.fillStyle = "#000";
    swatch.fillStyle = css;
    swatch.fillRect(0, 0, 1, 1);
    const d = swatch.getImageData(0, 0, 1, 1).data;
    return [d[0] / 255, d[1] / 255, d[2] / 255];
  }
  let dark = mqDark.matches;
  function applyPalette() {
    dark = mqDark.matches;
    const cs = getComputedStyle(root);
    const ink = rgb(cs.getPropertyValue("--ink").trim() || (dark ? "#dcd8ce" : "#1a1917"));
    const acc = rgb(cs.getPropertyValue("--accent").trim() || (dark ? "#7e9ce6" : "#2d4fa1"));
    const mixc = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    // The brand spectrum the footer aurora uses: violet, azure, accent,
    // teal, amber, rose. Deeper on paper, brighter at night.
    const spec = [
      [0.5, 0.34, 0.94],
      mixc(acc, [0.3, 0.55, 1.0], 0.5),
      acc,
      mixc(acc, [0.06, 0.76, 0.7], 0.5),
      [0.98, 0.64, 0.28],
      [0.94, 0.4, 0.5],
    ].map((c) => c.map((v) => clamp(v * (dark ? 1.08 : 0.8), 0, 1)));
    gl.useProgram(prog);
    gl.uniform3fv(U.uInk, ink);
    gl.uniform3fv(U.uSpec, spec.flat());
    gl.uniform1f(U.uDark, dark ? 1 : 0);
  }

  /* ---------- portrait image ---------- */

  let photo = null;
  function loadPhoto() {
    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        try {
          const c = document.createElement("canvas");
          c.width = img.naturalWidth;
          c.height = img.naturalHeight;
          const x = c.getContext("2d", { willReadFrequently: true });
          x.drawImage(img, 0, 0);
          const d = x.getImageData(0, 0, c.width, c.height).data;
          const lum = new Float32Array(c.width * c.height);
          for (let i = 0; i < lum.length; i++)
            lum[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
          photo = { w: c.width, h: c.height, lum };
        } catch (_) {
          photo = null;
        }
        resolve();
      };
      img.onerror = () => resolve();
      img.src = "/static/images/portrait-halftone.jpg";
    });
  }

  /* ---------- layout & scroll ---------- */

  let anchors = [];
  let maxScroll = 1;
  function measure() {
    if (PAGE) return;
    const sy = scrollY;
    anchors = plates.map((p) => {
      const c = p.querySelector(".slide-copy") || p;
      const r = c.getBoundingClientRect();
      return r.top + sy + r.height / 2;
    });
    maxScroll = Math.max(1, root.scrollHeight - innerHeight);
    const line = innerHeight * (narrow ? 0.62 : 0.5);
    // The last plate must be reachable before the page runs out.
    anchors[anchors.length - 1] = Math.min(anchors[anchors.length - 1], maxScroll + line - 4);
  }
  // A page: the figure holds while the title is in view and settles into
  // the paper as the plate scrolls away (0 = figure, 1 = paper).
  function pageTarget() {
    const r = pagePlate.getBoundingClientRect();
    const h = Math.max(1, r.height);
    return clamp((0.22 * h - r.top) / (0.78 * h), 0, 1);
  }
  function plateTarget() {
    if (PAGE) return pageTarget();
    const line = scrollY + innerHeight * (narrow ? 0.62 : 0.5);
    if (line <= anchors[0]) return 0;
    for (let i = 0; i < anchors.length - 1; i++)
      if (line < anchors[i + 1]) return i + (line - anchors[i]) / Math.max(1, anchors[i + 1] - anchors[i]);
    return anchors.length - 1;
  }

  // Where the visual sits: lens shift in NDC per plate side.
  const shiftFor = (scene, side) => {
    if (SCREEN(scene)) return [0, 0];
    return narrow ? [0, 0.34] : [0.4 * side, 0];
  };

  let dpr = 1;
  function resize() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    vw = canvas.clientWidth || innerWidth;
    vh = canvas.clientHeight || innerHeight;
    canvas.width = Math.max(1, Math.round(vw * dpr));
    canvas.height = Math.max(1, Math.round(vh * dpr));
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  function introOrigin() {
    if (stageEl) {
      const r = stageEl.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2];
    }
    const [sx, sy] = shiftFor(plateScene[0], plateSide[0]);
    return [vw * (0.5 + sx / 2), vh * (0.5 - sy / 2)];
  }

  function buildScreenScenes() {
    upload(S.paper, genGrid(2, introOrigin()));
    upload(S.grid, genGrid(3, introOrigin()));
  }
  function buildPortrait() {
    upload(S.portrait, genPortrait(photo, dark));
  }
  const GEN = {
    [S.network]: genNetwork,
    [S.brain]: genBrain,
    [S.matrix]: genMatrix,
    [S.galaxy]: genGalaxy,
    [S.stars]: genStars,
    [S.ridgeline]: genRidge,
    [S.globe]: genGlobe,
    [S.waves]: genWaves,
    [S.router]: genRouter,
  };
  const used = new Set(plateScene);
  function buildAll() {
    buildScreenScenes();
    if (used.has(S.portrait)) buildPortrait();
    for (const s of used) if (GEN[s]) upload(s, GEN[s]());
  }

  /* ---------- pointer ---------- */

  const mouse = { x: 0, y: 0, amt: 0, target: 0, last: 0 };
  function onPointer(e) {
    mouse.x = (e.clientX / vw) * 2 - 1;
    mouse.y = 1 - (e.clientY / vh) * 2;
    mouse.target = 1;
    mouse.last = performance.now();
  }
  addEventListener("pointermove", onPointer, { passive: true });
  addEventListener("pointerdown", onPointer, { passive: true });
  document.addEventListener("pointerleave", () => (mouse.target = 0));
  addEventListener("blur", () => (mouse.target = 0));

  /* ---------- matrices ---------- */

  const proj = new Float32Array(16);
  const view = new Float32Array(16);
  function perspective(aspect, sx, sy) {
    const f = 1 / TAN;
    const near = 0.1;
    const far = 60;
    proj.fill(0);
    proj[0] = f / aspect;
    proj[5] = f;
    proj[8] = -sx;
    proj[9] = -sy;
    proj[10] = (far + near) / (near - far);
    proj[11] = -1;
    proj[14] = (2 * far * near) / (near - far);
  }
  function lookAt(e) {
    let zx = e[0];
    let zy = e[1];
    let zz = e[2];
    let l = Math.hypot(zx, zy, zz);
    zx /= l;
    zy /= l;
    zz /= l;
    let xx = zz;
    let xy = 0;
    let xz = -zx;
    l = Math.hypot(xx, xy, xz) || 1;
    xx /= l;
    xz /= l;
    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;
    view[0] = xx;
    view[1] = yx;
    view[2] = zx;
    view[3] = 0;
    view[4] = xy;
    view[5] = yy;
    view[6] = zy;
    view[7] = 0;
    view[8] = xz;
    view[9] = yz;
    view[10] = zz;
    view[11] = 0;
    view[12] = -(xx * e[0] + xy * e[1] + xz * e[2]);
    view[13] = -(yx * e[0] + yy * e[1] + yz * e[2]);
    view[14] = -(zx * e[0] + zy * e[1] + zz * e[2]);
    view[15] = 1;
  }

  /* ---------- the loop ---------- */

  let cur = null;
  let time = 0;
  let last = performance.now();
  let raf = 0;
  let intro = reduce ? 1 : 0;
  let introT0 = 0;
  let introReady = false;
  let playing = 0;
  let head = 0;
  let frameNo = 0;
  const audio = [0, 0, 0, 0];

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const raw = Math.max(0, (now - last) / 1000);
    const dt = Math.min(0.05, raw); // the animation clock never leaps
    last = now;
    if (!reduce) time += dt;
    frameNo++;

    tickWords(now);

    const target = plateTarget();
    if (cur === null) cur = target;
    // Following the scroll uses real elapsed time, so a dropped frame
    // catches up instead of leaving the figure behind the words.
    cur += (target - cur) * (1 - Math.exp(-Math.min(raw, 0.5) * (reduce ? 30 : 6)));
    if (Math.abs(target - cur) < 1e-4) cur = target;

    const last2 = plateScene.length - 2;
    let i = Math.floor(cur);
    let fr = cur - i;
    if (i > last2) {
      i = last2;
      fr = 1;
    }
    let A = plateScene[i];
    let B = plateScene[i + 1];
    let pa = i;
    let pb = i + 1;
    let mix = PAGE ? smooth(0, 1, cur) : smooth(0.24, 0.76, fr);
    setRail(Math.round(cur));

    let introOn = 0;
    if (intro < 1) {
      if (introReady) {
        if (!introT0) introT0 = now;
        intro = clamp((now - introT0) / 2600, 0, 1);
      }
      const k = PAGE ? 0 : Math.round(cur);
      pb = k;
      pa = k;
      B = plateScene[k];
      A = S.paper;
      mix = introReady ? intro : 0;
      introOn = 1;
      // On a page that is already scrolled past its plate, the intro has
      // nothing to show: settle straight onto the paper.
      if (PAGE && cur > 0.98) intro = 1;
    }

    // Pointer influence eases in and out; it rests after a quiet spell.
    if (now - mouse.last > 2600) mouse.target = 0;
    mouse.amt += (mouse.target - mouse.amt) * (1 - Math.exp(-dt * 4));

    // Camera: blend the two figures' cameras with the same curve.
    const ca = CAM[A];
    const cb = CAM[B];
    const lerp = (x, y) => x + (y - x) * mix;
    const swing = lerp(ca.m, cb.m) * mouse.amt * (reduce ? 0 : 1);
    const yaw = lerp(ca.yaw, cb.yaw) + mouse.x * swing;
    const pitch = lerp(ca.pitch, cb.pitch) - mouse.y * swing * 0.6;
    const d = lerp(ca.d, cb.d);
    const eye = [d * Math.sin(yaw) * Math.cos(pitch), d * Math.sin(pitch), d * Math.cos(yaw) * Math.cos(pitch)];
    const aspect = vw / vh;
    const visH = 2 * d * TAN;
    const visW = visH * aspect;
    let fit;
    let sax, say, sbx, sby;
    if (PAGE) {
      // The figure sits in the plate's stage, and scrolls with it.
      const r = stageEl.getBoundingClientRect();
      const fig = SCREEN(A) ? B : A;
      const [ew, eh] = EXTENT[fig] || [3.6, 3.6];
      const ppw = vh / visH;
      fit = Math.max(0.05, Math.min(r.width / (ew * ppw), r.height / (eh * ppw)));
      const cx = ((r.left + r.width / 2) / vw) * 2 - 1;
      const cy = 1 - ((r.top + r.height / 2) / vh) * 2;
      [sax, say] = SCREEN(A) ? [0, 0] : [cx, cy];
      [sbx, sby] = SCREEN(B) ? [0, 0] : [cx, cy];
    } else {
      [sax, say] = shiftFor(A, plateSide[pa]);
      [sbx, sby] = shiftFor(B, plateSide[pb]);
      // How big the figures may be in this window.
      const fitFor = (sc) => {
        const [ew, eh] = EXTENT[sc] || [3.6, 3.6];
        return narrow
          ? Math.min((visW * 0.92) / ew, (visH * 0.42) / eh)
          : Math.min(1.25, (visW * 0.47) / ew, (visH * 0.74) / eh);
      };
      fit = lerp(fitFor(A), fitFor(B));
    }
    perspective(aspect, lerp(sax, sbx), lerp(say, sby));
    lookAt(eye);

    // Audio → uniforms and the spectrogram texture.
    const on = Beat && Beat.playing ? 1 : 0;
    playing += (on - playing) * (1 - Math.exp(-dt * 3));
    if (Beat && playing > 0.002 && frameNo % 2 === 0) {
      const b = Beat.read();
      if (b) {
        head = (head + 1) % 64;
        gl.bindTexture(gl.TEXTURE_2D, spectro);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, head, 128, 1, gl.RED, gl.UNSIGNED_BYTE, b);
        const avg = (a, z) => {
          let s = 0;
          for (let q = a; q < z; q++) s += b[q];
          return s / (z - a) / 255;
        };
        audio[1] = avg(1, 6);
        audio[2] = avg(8, 40);
        audio[3] = avg(50, 110);
        audio[0] = avg(1, 110);
      }
    }

    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(prog);
    gl.bindVertexArray(vao);
    bindPair(A, B);
    gl.uniformMatrix4fv(U.uProj, false, proj);
    gl.uniformMatrix4fv(U.uView, false, view);
    gl.uniform3fv(U.uCam, eye);
    gl.uniform1f(U.uTime, time);
    gl.uniform1i(U.uSA, A);
    gl.uniform1i(U.uSB, B);
    gl.uniform1f(U.uRevA, ps[pa].rev);
    gl.uniform1f(U.uRevB, ps[pb].rev);
    const age = (s) => (s.t0 ? Math.max(0, now - s.t0) / 1000 : 0);
    gl.uniform1f(U.uAgeA, age(ps[pa]));
    gl.uniform1f(U.uAgeB, age(ps[pb]));
    gl.uniform1f(U.uFit, fit);
    gl.uniform1f(U.uPx, (canvas.height / 2) / TAN);
    gl.uniform2f(U.uMouse, mouse.x, mouse.y);
    gl.uniform2f(U.uMouseW, mouse.x * (visW / 2), mouse.y * (visH / 2));
    gl.uniform1f(U.uMouseAmt, reduce ? 0 : mouse.amt);
    gl.uniform1f(U.uAspect, aspect);
    gl.uniform1f(U.uGridShift, ((scrollY % gridStep) * (2 * D0 * TAN)) / vh);
    gl.uniform1f(U.uReduce, reduce ? 1 : 0);
    gl.uniform1f(U.uIntro, introOn);
    gl.uniform4fv(U.uAudio, audio);
    gl.uniform1f(U.uPlaying, playing);
    gl.uniform1f(U.uHead, head);
    const vs = A === S.stars ? plateSide[pa] : B === S.stars ? plateSide[pb] : 1;
    gl.uniform2f(U.uVeil, vs, narrow ? 1 : 0);
    // The settled paper: a faint lattice on the deck, nothing on a page
    // (the CSS dots are already there); the pointer lens is smaller there.
    gl.uniform1f(U.uRest, PAGE ? 0 : 0.22);
    if (PAGE) gl.uniform3f(U.uLens, 0.4, 0.22, 14);
    else gl.uniform3f(U.uLens, 0.5, 0.26, 5);

    if (reduce) {
      // No flight: the two figures crossfade in place.
      gl.uniform1f(U.uMix, mix);
      gl.uniform1f(U.uPick, 0);
      gl.uniform1f(U.uAlpha, 1 - mix);
      if (mix < 0.999) gl.drawArrays(gl.POINTS, 0, N);
      gl.uniform1f(U.uPick, 1);
      gl.uniform1f(U.uAlpha, mix);
      if (mix > 0.001) gl.drawArrays(gl.POINTS, 0, N);
    } else {
      gl.uniform1f(U.uMix, mix);
      gl.uniform1f(U.uPick, -1);
      gl.uniform1f(U.uAlpha, 1);
      gl.drawArrays(gl.POINTS, 0, N);
    }

    // Settled on the paper with nothing moving: stop until something does.
    const onPaper = (mix >= 1 && SCREEN(B)) || (mix <= 0 && SCREEN(A));
    if (
      onPaper &&
      intro >= 1 &&
      Math.abs(target - cur) < 1e-4 &&
      mouse.amt < 0.002 &&
      mouse.target === 0 &&
      playing < 0.002 &&
      !ps.some((s) => s.t0 && s.rev < 1)
    )
      stop();
  }

  function start() {
    if (raf || document.hidden) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  const wake = () => start();
  addEventListener("scroll", wake, { passive: true });
  addEventListener("pointermove", wake, { passive: true });
  addEventListener("pointerdown", wake, { passive: true });
  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
  }

  /* ---------- boot ---------- */

  try {
    setupGL();
    resize();
    applyPalette();
    buildAll();
  } catch (err) {
    console.error("field:", err);
    root.classList.remove("field-js");
    ps.forEach(activate);
    return;
  }
  root.classList.add("gl-on");
  measure();
  start();

  // The intro waits for the photograph (or a short timeout), so the
  // grid lifts straight into the face instead of into a placeholder.
  if (used.has(S.portrait)) {
    Promise.race([loadPhoto(), new Promise((r) => setTimeout(r, 1400))]).then(() => {
      if (photo) buildPortrait();
      introReady = true;
      start();
    });
    // A late photograph still replaces the placeholder.
    setTimeout(() => photo && buildPortrait(), 1500);
  } else introReady = true;

  let resizeTimer = 0;
  new ResizeObserver(() => {
    resize();
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      narrow = mqNarrow.matches;
      buildScreenScenes();
      measure();
      start();
    }, 120);
    start();
  }).observe(canvas);
  new ResizeObserver(() => {
    measure();
    start();
  }).observe(scope);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
  addEventListener("load", measure);

  mqDark.addEventListener("change", () => {
    applyPalette();
    if (used.has(S.portrait)) buildPortrait();
    start();
  });
  mqReduce.addEventListener("change", () => {
    reduce = mqReduce.matches;
    if (reduce) {
      intro = 1;
      ps.forEach((s) => s.t0 && (s.rev = 1));
    }
  });
  mqNarrow.addEventListener("change", () => {
    narrow = mqNarrow.matches;
    measure();
  });
  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));

  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    stop();
  });
  canvas.addEventListener("webglcontextrestored", () => {
    try {
      setupGL();
      resize();
      applyPalette();
      buildAll();
      start();
    } catch (_) {
      root.classList.remove("field-js");
    }
  });
})();
