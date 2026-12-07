/* pdf-token-grid.js — how a rendered page becomes visual tokens.
   Drag the dpi slider: the page is snapped to the 32px token grid
   (smart_resize) and the exact billed token count updates. Shows the
   16.7M px² budget ceiling (423 dpi for Letter). Math matched billing
   on all eight live hosts of qwen/qwen4-35b-a3b (predicted + 2),
   2026-12-07. In August one host capped at 2.6M px²; in December none did. */
(function () {
  Fig.register("pdf-token-grid", function (el) {
    const cv = Fig.canvas(el, 360);
    Fig.frame(cv);
    const ctx = cv.ctx;

    const FACTOR = 32,
      MAX_PX = 16777216;
    const PAGE_IN = [8.5, 11]; // US Letter (aligns with bill-audit renders)
    const CEIL_DPI = 423; // last integer dpi whose /32 snap fits MAX_PX
    const PRICE = 0.06; // $ per M input tokens (most qwen4 hosts, 2026-12-07)
    const TICKS = [
      { d: 100, lab: "100 · read" },
      { d: 200, lab: "200" },
      { d: 300, lab: "300" },
      { d: 423, lab: "423 · ceiling" },
    ];
    const DMIN = 50,
      DMAX = 600,
      EASE_MS = 380;
    const DEFAULT_DPI = 150;

    let target = DEFAULT_DPI;
    let anim = { from: DEFAULT_DPI, to: DEFAULT_DPI, t0: 0 };

    function smartResize(hPx, wPx, budget) {
      let hb = Math.round(hPx / FACTOR) * FACTOR,
        wb = Math.round(wPx / FACTOR) * FACTOR;
      if (hb * wb > budget) {
        const beta = Math.sqrt((hPx * wPx) / budget);
        hb = Math.floor(hPx / beta / FACTOR) * FACTOR;
        wb = Math.floor(wPx / beta / FACTOR) * FACTOR;
      }
      return [hb, wb];
    }
    const tokens = (hb, wb) => (hb / FACTOR) * (wb / FACTOR);
    const easeOut = (t) => 1 - Math.pow(1 - t, 3);
    const frac = (x) => x - Math.floor(x);

    const draw = () => {
      const P = Fig.palette();
      const w = cv.w,
        h = cv.h;
      const now = performance.now();
      ctx.clearRect(0, 0, w, h);

      // eased display dpi (wall-clock progress; snap under reduced motion)
      const p = Fig.reduced() ? 1 : Math.min(1, (now - anim.t0) / EASE_MS);
      const dpi = anim.from + (anim.to - anim.from) * easeOut(p);
      const dpiR = Math.round(dpi);

      const wPx = Math.round(PAGE_IN[0] * dpi),
        hPx = Math.round(PAGE_IN[1] * dpi);
      const [hb, wb] = smartResize(hPx, wPx, MAX_PX);
      const tok = tokens(hb, wb);
      const hs = Math.round(hPx / FACTOR) * FACTOR,
        ws = Math.round(wPx / FACTOR) * FACTOR;
      const clipped = hb * wb < hs * ws;
      const lost = clipped ? 1 - (hb * wb) / (hs * ws) : 0; // pixel fraction lost

      // layout: readout beside page, or stacked underneath when narrow
      const narrow = w < 520;
      const px = 14,
        py = 26,
        axisH = 36;
      const pageH = narrow ? 132 : h - py - axisH - 12;
      const pageW = pageH * (PAGE_IN[0] / PAGE_IN[1]);

      // page mock
      ctx.fillStyle = P.wash;
      ctx.strokeStyle = clipped ? P.mute : P.accent;
      ctx.lineWidth = clipped ? 1 : 1.5;
      ctx.beginPath();
      ctx.rect(px, py, pageW, pageH);
      ctx.fill();
      ctx.stroke();

      // fake text lines — crispness degrades with the lost pixel fraction
      const nL = 15,
        mx = pageW * 0.09,
        lh = pageH / (nL + 2);
      ctx.save();
      if (lost > 0 && "filter" in ctx)
        ctx.filter = "blur(" + (lost * 2.4).toFixed(2) + "px)";
      ctx.globalAlpha = 1 - 0.55 * lost;
      ctx.fillStyle = P.ink;
      for (let i = 0; i < nL; i++) {
        const wf =
          i % 6 === 5
            ? 0.45
            : 0.6 + 0.38 * frac(Math.sin((i + 1) * 12.9898) * 43758.5453);
        ctx.fillRect(
          px + mx,
          py + lh * (i + 1.5),
          (pageW - 2 * mx) * wf,
          Math.max(1, lh * 0.32),
        );
      }
      ctx.restore();

      // token grid (cap drawn cells for perf; density is real ratio)
      const cols = wb / FACTOR,
        rows = hb / FACTOR;
      const step = Math.max(1, Math.ceil(cols / 60));
      ctx.strokeStyle = P.rule;
      ctx.lineWidth = 0.5;
      for (let c = step; c < cols; c += step) {
        const x = px + (c / cols) * pageW;
        ctx.beginPath();
        ctx.moveTo(x, py);
        ctx.lineTo(x, py + pageH);
        ctx.stroke();
      }
      for (let r = step; r < rows; r += step) {
        const y = py + (r / rows) * pageH;
        ctx.beginPath();
        ctx.moveTo(px, y);
        ctx.lineTo(px + pageW, y);
        ctx.stroke();
      }

      // readout: tokens + $ from the same count (tok)
      const cost13 = (((tok + 2) * 13) / 1e6) * PRICE;
      const rx = narrow ? px : px + pageW + 22;
      const lhR = narrow ? 15 : 18;
      let y = narrow ? py + pageH + 10 : py;
      ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      const line = (txt, c) => {
        ctx.fillStyle = c || P.ink;
        let s = txt;
        const maxW = w - rx - 10;
        while (ctx.measureText(s).width > maxW && s.length > 4)
          s = s.slice(0, -1);
        ctx.fillText(s, rx, y);
        y += lhR;
      };
      line("render   " + wPx + "\u00D7" + hPx + " px", P.mute);
      line(
        "snapped  " +
          wb +
          "\u00D7" +
          hb +
          " px" +
          (clipped ? "  \u2193 downscaled" : ""),
        clipped ? P.mute : P.ink,
      );
      line("1 token = 32\u00D732 px", P.mute);
      y += 3;
      line(tok.toLocaleString() + " tokens/page (+2 billed)", P.accent);
      line("13 pages = " + ((tok + 2) * 13).toLocaleString() + " tokens", P.ink);
      line("\u2248 $" + cost13.toFixed(4) + " at $0.06/M", P.ink);
      y += 3;
      line(
        dpi > CEIL_DPI
          ? "over the 16.7M px\u00B2 budget, resized"
          : "fits the budget (ceiling " + CEIL_DPI + " dpi)",
        P.mute,
      );

      ctx.fillStyle = P.ink;
      ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      let head = "Letter page at " + dpiR + " dpi";
      while (ctx.measureText(head).width > w - 24 && head.length > 8)
        head = head.slice(0, -1);
      ctx.fillText(head, px, 8);

      // dpi axis with notable tick marks — short labels when they would collide
      const ax0 = px,
        ax1 = w - 16,
        ay = h - 20;
      const dx = (d) => ax0 + ((d - DMIN) / (DMAX - DMIN)) * (ax1 - ax0);
      ctx.strokeStyle = P.rule;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(ax0, ay);
      ctx.lineTo(ax1, ay);
      ctx.stroke();
      ctx.font = "9px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textBaseline = "top";
      const tickLabs = narrow
        ? [
            { d: 100, lab: "100" },
            { d: 200, lab: "200" },
            { d: 300, lab: "300" },
            { d: 423, lab: "423" },
          ]
        : TICKS;
      for (let i = 0; i < tickLabs.length; i++) {
        const t = tickLabs[i];
        const x = dx(t.d);
        ctx.strokeStyle = P.mute;
        ctx.beginPath();
        ctx.moveTo(x, ay - 4);
        ctx.lineTo(x, ay + 4);
        ctx.stroke();
        ctx.fillStyle = P.mute;
        ctx.textAlign =
          i === 0 ? "left" : i === tickLabs.length - 1 ? "right" : "center";
        ctx.fillText(t.lab, x, ay + 7);
      }
      ctx.fillStyle = P.accent;
      ctx.beginPath();
      ctx.arc(dx(Math.max(DMIN, Math.min(DMAX, dpi))), ay, 3, 0, Math.PI * 2);
      ctx.fill();
    };

    Fig.controls(
      el,
      [
        {
          key: "dpi",
          label: "dpi",
          min: DMIN,
          max: DMAX,
          step: 1,
          value: target,
        },
      ],
      (k, v) => {
        // re-target the ease from the currently displayed value
        const p = Fig.reduced()
          ? 1
          : Math.min(1, (performance.now() - anim.t0) / EASE_MS);
        const cur = anim.from + (anim.to - anim.from) * easeOut(p);
        target = v;
        anim = { from: cur, to: v, t0: performance.now() };
        cv.redraw && cv.redraw();
      },
    );

    Fig.caption(
      el,
      "grid cell = one token (32\u00D732 px) \u00B7 blur = over budget, resized before encoding",
    );

    Fig.animate(cv, draw); // managed loop: pauses offscreen, honors reduced motion
    Fig.onScheme(() => cv.redraw && cv.redraw());
    el.style.minHeight = "0";
  });
})();
