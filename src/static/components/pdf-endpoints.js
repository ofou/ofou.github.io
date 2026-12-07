/* pdf-endpoints.js — the live endpoint table as a figure: quant, context,
   pricing bars (in/out per M tokens), cache pricing, 1-day uptime.
   Rows re-sort with a glide animation when the metric chip changes.
   Data snapshot: /models/qwen/qwen4-35b-a3b/endpoints, 2026-12-07.
   nativePdf = answered a pinned engine:"native" request with a raw PDF. */
(function () {
  Fig.register("pdf-endpoints", function (el) {
    const cv = Fig.canvas(el, 380);
    Fig.frame(cv);
    const ctx = cv.ctx;

    // [tag, quant, ctx, maxOut, $in/M, $out/M, $cacheRead/M, $cacheWrite/M, up1d, nativePdf]
    const ROWS = [
      ["primeintellect/flex", "fp8", 1048576, 65536, 0.03, 0.18, 0.0015, null, 100, false],
      ["chutes/fp4", "fp4", 1048576, 65536, 0.039, 0.29, 0.002925, null, 97.6, false],
      ["venice/fp8", "fp8", 500000, 65536, 0.04, 0.3, null, null, 100, true],
      ["io-net/fp8", "fp8", 262144, 65536, 0.06, 0.36, 0.003, null, 100, false],
      ["makora/fp4", "fp4", 1048576, 262144, 0.06, 0.36, 0.003, null, 100, false],
      ["featherless/bf16", "bf16", 1048576, 32768, 0.06, 0.36, 0.003, null, 99.9, false],
      ["primeintellect/fp8", "fp8", 1048576, 65536, 0.06, 0.36, 0.003, null, 99.2, false],
      ["morph/fp8", "fp8", 1048576, 131072, 0.06, 0.36, 0.003, null, 0, false],
      ["akashml/fp8", "fp8", 1048576, 262144, 0.06, 0.36, 0.003, null, 99.7, false],
      ["alibaba", "?", 1000000, 131072, 0.06, 0.36, 0.003, 0.075, 100, true],
      ["primeintellect/fast", "fp8", 1048576, 65536, 0.12, 0.72, 0.006, null, 99.9, false],
    ];
    // uptime bar scales from 94 so a few points of difference stay visible
    // prices print as listed, except dimes get two decimals ($0.30, not $0.3)
    const usd = (v) => "$" + (v >= 0.1 ? v.toFixed(2) : String(v));
    const MODES = [
      {
        label: "$ / M output tok",
        get: (r) => r[5],
        max: 0.72,
        fmt: usd,
        best: "low",
      },
      {
        label: "$ / M input tok",
        get: (r) => r[4],
        max: 0.12,
        fmt: usd,
        best: "low",
      },
      {
        label: "$ / M cached-in",
        get: (r) => r[6],
        max: 0.006,
        fmt: usd,
        best: "low",
      },
      {
        label: "uptime 1d",
        get: (r) => r[8],
        min: 94,
        max: 100,
        fmt: (v) => v.toFixed(1) + "%",
        best: "high",
      },
    ];
    let mode = 0;
    let animStart = performance.now(); // bar growth (wall-clock)
    let sortStart = performance.now() - 1e4; // row glide (wall-clock)
    let chips = [];

    const ease = (t) => 1 - Math.pow(1 - Math.min(Math.max(t, 0), 1), 3);
    const fmtCtx = (n) =>
      n >= 1e6 ? "1M" : n >= 1000 ? Math.round(n / 1000) + "K" : n;
    // narrow screens: shorten the long PrimeIntellect tags
    const shortTag = (t, narrow) =>
      narrow ? t.replace("primeintellect", "prime") : t;

    // rank[i] = vertical slot of ROWS[i] under the current metric (best at top)
    const ranksFor = (mm) => {
      const idx = ROWS.map((_, i) => i);
      idx.sort((a, b) => {
        const va = MODES[mm].get(ROWS[a]),
          vb = MODES[mm].get(ROWS[b]);
        const ka = va == null ? Infinity : MODES[mm].best === "high" ? -va : va;
        const kb = vb == null ? Infinity : MODES[mm].best === "high" ? -vb : vb;
        return ka - kb || a - b;
      });
      const rank = new Array(ROWS.length);
      idx.forEach((rowIdx, slot) => {
        rank[rowIdx] = slot;
      });
      return rank;
    };
    let rankTo = ranksFor(0);
    let rankFrom = rankTo.slice();

    const slotOf = (i, t) => rankFrom[i] + (rankTo[i] - rankFrom[i]) * t;

    function syncChips() {
      chips.forEach((b, i) => {
        const on = i === mode;
        b.setAttribute("aria-pressed", on ? "true" : "false");
        b.style.opacity = on ? "1" : ".45";
        b.style.borderColor = on ? "var(--accent)" : "var(--rule)";
        b.style.color = on ? "var(--accent)" : "";
      });
    }

    const draw = () => {
      const P = Fig.palette();
      const now = performance.now();
      const grow = ease((now - animStart) / 600);
      const glide = ease((now - sortStart) / 450);
      const w = cv.w,
        h = cv.h;
      ctx.clearRect(0, 0, w, h);

      const m = MODES[mode];
      const narrow = w < 560;
      const showUp = mode !== 3; // uptime metric already owns the bar
      const rowH = (h - 34) / ROWS.length;
      const xLabel = 8;
      const nameW = narrow ? Math.min(96, w * 0.27) : 132;
      const xQuant = xLabel + nameW + 6;
      const xCtx = xQuant + (narrow ? 0 : 36);
      const xBar = narrow ? xQuant + 34 : xCtx + 40;
      const rightPad = showUp ? (narrow ? 48 : 56) : narrow ? 28 : 36;
      const barW = Math.max(48, w - xBar - rightPad);

      ctx.font = "9px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textBaseline = "middle";
      ctx.fillStyle = P.mute;
      ctx.textAlign = "left";
      ctx.fillText("provider", xLabel, 12);
      ctx.fillText("quant", xQuant, 12);
      if (!narrow) ctx.fillText("ctx", xCtx, 12);
      ctx.fillText(m.label + " \u2193", xBar, 12);
      ctx.textAlign = "right";
      if (showUp) ctx.fillText("up 1d", w - 14, 12);

      // draw back-to-front by animated slot so gliding rows overlap sanely
      const order = ROWS.map((_, i) => i).sort(
        (a, b) => slotOf(b, glide) - slotOf(a, glide),
      );
      order.forEach((i) => {
        const r = ROWS[i];
        const y = 26 + slotOf(i, glide) * rowH + rowH / 2;
        const val = m.get(r);

        if (r[9]) {
          // native-pdf rows (venice, alibaba): subtle wash band
          ctx.fillStyle = P.wash;
          ctx.fillRect(2, y - rowH / 2 + 1, w - 4, rowH - 2);
        }

        ctx.textAlign = "left";
        ctx.fillStyle = P.ink;
        ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
        const nameX = xLabel;
        const full = shortTag(r[0], narrow);
        let name = full;
        while (
          ctx.measureText(name).width > xQuant - nameX - 6 &&
          name.length > 3
        )
          name = name.slice(0, -1);
        if (name !== full) name = name.slice(0, -1) + "\u2026";
        ctx.fillStyle = r[8] === 0 ? P.mute : P.ink;
        ctx.fillText(name, nameX, y);
        ctx.fillStyle = r[1] === "bf16" ? P.accent : P.mute;
        ctx.fillText(r[1], xQuant, y);
        if (!narrow) {
          ctx.fillStyle = r[2] >= 1e6 ? P.accent : r[2] < 3e5 ? P.mute : P.ink;
          ctx.fillText(fmtCtx(r[2]), xCtx, y);
        }

        // metric bar (price or uptime), grown with wall-clock easing
        if (val != null) {
          ctx.strokeStyle = P.rule;
          ctx.strokeRect(xBar, y - 5, barW, 10);
          const lo = m.min || 0;
          const frac = Math.max((val - lo) / (m.max - lo), 0) * grow;
          ctx.fillStyle = r[9] ? P.accent : P.mute;
          ctx.fillRect(xBar, y - 5, barW * frac, 10);
          // value label rides right of the bar end, but never into the
          // right-hand uptime column: near a full bar it moves inside
          // the fill, right-aligned, in paper ink for contrast.
          const label = m.fmt(val);
          const lx = xBar + barW * frac + 6;
          const lw = ctx.measureText(label).width;
          const rightW = showUp
            ? ctx.measureText(r[8].toFixed(1) + "%").width + 18
            : 18;
          if (lx + lw > w - 10 - rightW - 8) {
            ctx.textAlign = "right";
            ctx.fillStyle = P.paper;
            ctx.fillText(label, xBar + barW * frac - 5, y);
            ctx.textAlign = "left";
          } else {
            ctx.fillStyle = P.ink;
            ctx.fillText(label, lx, y);
          }
        } else {
          // no cache pricing on this endpoint: explicit muted dash, no bar frame
          ctx.fillStyle = P.mute;
          ctx.fillText("\u2014", xBar, y);
        }

        // right chrome: uptime (when not the active metric) + ◆ pdf mark
        ctx.textAlign = "right";
        if (showUp) {
          ctx.fillStyle = r[8] >= 99.5 ? P.ink : P.mute;
          ctx.fillText(r[8].toFixed(1) + "%", w - (r[9] ? 22 : 8), y);
        }
        if (r[9]) {
          ctx.fillStyle = P.ink;
          ctx.fillText("\u25C6", w - 8, y);
        }
      });
    };

    const setMode = (i) => {
      if (i === mode) return;
      // capture current (possibly mid-glide) slots as the new starting points
      const t = ease((performance.now() - sortStart) / 450);
      rankFrom = ROWS.map((_, j) => slotOf(j, t));
      mode = i;
      rankTo = ranksFor(i);
      sortStart = animStart = performance.now();
      syncChips();
      cv.redraw && cv.redraw();
    };

    const bar = document.createElement("div");
    bar.style.cssText =
      "display:flex;gap:.4rem;flex-wrap:wrap;margin-top:.5rem";
    MODES.forEach((mm, i) => {
      const b = Fig.chip(mm.label, () => setMode(i));
      b.style.whiteSpace = "nowrap";
      chips.push(b);
      bar.appendChild(b);
    });
    el.appendChild(bar);
    syncChips();

    Fig.caption(
      el,
      "best at top \u00B7 \u25C6 = took a raw PDF when pinned (Dec 7; flex and fast untested) \u00B7 \u2014 = no cache price \u00B7 morph was down",
    );

    Fig.animate(cv, draw);
    Fig.onScheme(draw);
    el.style.minHeight = "0";
  });
})();
