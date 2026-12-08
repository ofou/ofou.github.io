/* pdf-model-lab.js — the PDF decision graph as a lab.
   Set a scenario and the graph lights the path to one of thirteen
   outcomes, while the strip below resolves the same request pinned to
   each of the eight live hosts of qwen/qwen4-35b-a3b, the level where
   file support, image caps and timeouts actually differ. Every host
   fact here was measured on 2026-12-07; the router facts (5 MiB parser
   cap, 25-file drop, no-engine default) were measured the same day.
   Nothing is sent: bills scale the measured requests, and a case that
   was never sent shows as "not tested" instead of an outcome. */
(function () {
  Fig.register("pdf-model-lab", function (el) {
    /* ---------- data ---------- */

    // The eight live hosts of qwen/qwen4-35b-a3b (2026-12-07). Prices are
    // $/M tokens. file: answered a pinned engine:"native" request with a
    // raw PDF. read: how it read one ("text" layer only, or "pages").
    // maxImg: largest image count that worked pinned (64x64 probes).
    const PROVS = [
      {
        id: "primeintellect",
        name: "PrimeIntellect",
        quant: "fp8",
        ctx: 1048576,
        inn: 0.06,
        out: 0.36,
        file: false,
        err: "400 “Invalid request.”",
        maxImg: 681,
      },
      {
        id: "chutes",
        name: "Chutes",
        quant: "fp4",
        ctx: 1048576,
        inn: 0.039,
        out: 0.29,
        file: false,
        err: "400 “File content not currently supported”",
        maxImg: 681, // router bound; 480 small probes worked, 496 timed out; real pages failed 6 of 8 times
        imgTimeout: true,
      },
      {
        id: "venice",
        name: "Venice",
        quant: "fp8",
        ctx: 500000,
        inn: 0.04,
        out: 0.3,
        file: true,
        read: "text",
        maxFiles: 5,
        maxImg: 3,
        bigFile: "413",
      },
      {
        id: "io-net",
        name: "Io Net",
        quant: "fp8",
        ctx: 262144,
        inn: 0.06,
        out: 0.36,
        file: false,
        err: "400 “Invalid request. Please check your input and try again.”",
        maxImg: 8,
      },
      {
        id: "makora",
        name: "Makora",
        quant: "fp4",
        ctx: 1048576,
        inn: 0.06,
        out: 0.36,
        file: false,
        err: "400 “Unsupported chat content part type: 'file'”",
        maxImg: 681,
      },
      {
        id: "featherless",
        name: "Featherless",
        quant: "bf16",
        ctx: 1048576,
        inn: 0.06,
        out: 0.36,
        file: false,
        err: "400 “The request was rejected as invalid.”",
        maxImg: 143,
      },
      {
        id: "akashml",
        name: "AkashML",
        quant: "fp8",
        ctx: 1048576,
        inn: 0.06,
        out: 0.36,
        file: false,
        err: "400 “Unsupported chat content part type: 'file'”",
        maxImg: 681,
      },
      {
        id: "alibaba",
        name: "Alibaba",
        quant: "?",
        ctx: 1000000,
        inn: 0.06,
        out: 0.36,
        file: true,
        read: "pages",
        maxFiles: 20, // 20 worked; more was not tried
        maxImg: 250,
        bigFile: "timeout",
      },
    ];
    const provById = Object.fromEntries(PROVS.map((p) => [p.id, p]));

    // why a host stops taking images, in its own words where it gave any
    const IMG_CAP_WHY = {
      venice: "venice: “At most 3 image(s) may be provided in one prompt.”",
      "io-net": "io-net: “supports at most 8 multimodal inputs per request”",
      featherless: "featherless: 143 images worked; from 144 it answered “produced no output”",
      alibaba: "alibaba: “Exceeded limit on max number of data-uri items : 250”",
    };

    // measured router constants (2026-12-07)
    const CF_MB = 5.24; // cloudflare-ai: 5,240,002 bytes ok, 5,245,002 refused (5 MiB)
    const PREFLIGHT = 1536; // tokens the router counted per 64x64 test image before sending
    const PROMPT_TOK = 111; // the contract's instruction as billed (scan 69, résumé 64)
    // Bills scale first requests (no cache discount): born-digital files
    // scale the 13-page contract, scans the one-page scan. Each keeps the
    // prompt tokens and the answer's length on its path, and OpenRouter
    // billed 99% of the provider's price on every request (247 of 247 with
    // cost_details), plus $0.002 a page when OCR ran. At 13 pages they
    // reproduce the post's contract table; at one page, its scan table.
    const CONTRACT = { pages: 13, cf: 6356, ocr: 6137, venice: 6064, alibaba: 35507 };
    const OUT_TOK = { images: 190, cf: 205, ocr: 202, venice: 229, alibaba: 232 };
    const SCAN = { pages: 1, prompt: 69, ocr: 2491, alibaba: 5695 };
    const SCAN_OUT = { ocr: 84, alibaba: 75 };
    const BILLED = 0.99;
    const OCR_FEE = 0.002; // $ per page, mistral-ocr
    const ALI_FEE = 0.003; // $ per page, alibaba's listed parsing fee, never billed

    const LEAF = {
      G1: { r: 1, cls: "good", name: "best fidelity" },
      G2: { r: 2, cls: "good", name: "correct, cheap" },
      G3: { r: 3, cls: "good", name: "text only" },
      Y1: { r: 4, cls: "pricey", name: "pays for OCR" },
      S1: { r: 5, cls: "silent", name: "read nothing" },
      S2: { r: 6, cls: "silent", name: "last 25 only" },
      S3: { r: 7, cls: "silent", name: "resized" },
      S4: { r: 8, cls: "silent", name: "OCR by default" },
      U1: { r: 9, cls: "undef", name: "timed out" },
      H1: { r: 10, cls: "err", name: "400 file input" },
      H2: { r: 11, cls: "err", name: "400/413 size" },
      H3: { r: 12, cls: "err", name: "400 count/ctx" },
      H4: { r: 13, cls: "err", name: "raise aspect" },
      // not a leaf of the graph: a case I never sent, so no outcome is drawn
      UT: { r: 14, cls: "untested", name: "not tested", hidden: true },
    };
    const GRAPH_LEAVES = Object.keys(LEAF).filter((id) => !LEAF[id].hidden);
    function cssFill(expr) {
      const c = document.createElement("canvas").getContext("2d");
      c.fillStyle = expr;
      return c.fillStyle;
    }
    // a canvas can't see CSS variables, so a color-mix() of var()s comes back
    // black; mix the two resolved colors here instead
    function mix(a, b, t) {
      const rgb = (s) => [1, 3, 5].map((i) => parseInt(cssFill(s).slice(i, i + 2), 16));
      const [x, y] = [rgb(a), rgb(b)];
      return "#" + x.map((v, i) => Math.round(v * t + y[i] * (1 - t)).toString(16).padStart(2, "0")).join("");
    }
    function leafPalette() {
      const g = (n) =>
        getComputedStyle(document.documentElement).getPropertyValue(n).trim();
      return {
        good: cssFill(g("--ok") || "#16a34a"),
        pricey: cssFill(g("--warn") || "#ca8a04"),
        silent: mix(g("--warn") || "#ca8a04", g("--fail") || "#dc2626", 0.4),
        undef: cssFill(g("--accent") || "#2d4fa1"),
        err: cssFill(g("--fail") || "#dc2626"),
        unpub: cssFill(g("--warn") || "#ca8a04"),
        untested: cssFill(g("--mute") || "#777"),
      };
    }
    function withA(css, a) {
      const c = document.createElement("canvas").getContext("2d");
      c.fillStyle = css;
      const s = c.fillStyle;
      if (s[0] === "#") {
        const n = s.length === 4;
        const r = n ? parseInt(s[1] + s[1], 16) : parseInt(s.slice(1, 3), 16);
        const g = n ? parseInt(s[2] + s[2], 16) : parseInt(s.slice(3, 5), 16);
        const b = n ? parseInt(s[3] + s[3], 16) : parseInt(s.slice(5, 7), 16);
        return `rgba(${r},${g},${b},${a})`;
      }
      const m = (s.match(/[\d.]+/g) || [0, 0, 0]).map(Number);
      return `rgba(${m[0]},${m[1]},${m[2]},${a})`;
    }

    /* ---------- state ---------- */
    const S = {
      prov: "makora",
      sort: "best",
      route: "images",
      engine: "cf",
      scan: false,
      pages: 13,
      dpi: 100,
      mb: 2,
      files: 1,
    };

    /* ---------- resolver: scenario x host -> one of the 13 leaves ---------- */
    const FACTOR = 32;
    const MAX_PX = 16777216;
    function smartResize(w, h, budget) {
      let wb = Math.round(w / FACTOR) * FACTOR,
        hb = Math.round(h / FACTOR) * FACTOR;
      if (wb * hb > budget) {
        const beta = Math.sqrt((w * h) / budget);
        wb = Math.max(FACTOR, Math.floor(w / beta / FACTOR) * FACTOR);
        hb = Math.max(FACTOR, Math.floor(h / beta / FACTOR) * FACTOR);
      }
      return [wb, hb];
    }
    const fmt = (n) => Math.round(n).toLocaleString("en-US");
    // two significant digits below a tenth of a cent ($0.00045, not $0.0004)
    const usd = (n) => n.toFixed(n < 0.001 ? 5 : 4);
    const money = (n) => "$" + usd(n);
    const fmtCtx = (n) => (n >= 1e6 ? "1M" : Math.round(n / 1000) + "K");
    const imgTok = (s) => {
      const [wb, hb] = smartResize(8.5 * s.dpi, 11 * s.dpi, MAX_PX);
      return { wb, hb, tpp: (wb / FACTOR) * (hb / FACTOR) + 2 };
    };
    const bill = (u, tok, out) => (BILLED * (tok * u.inn + out * u.out)) / 1e6;
    // a bill with its parts kept, so the readout can show the arithmetic
    const priced = (u, tok, out, fee = 0) => ({ tok, out, fee, cost: bill(u, tok, out) + fee });
    const fileTok = (k, pages) =>
      ((CONTRACT[k] - PROMPT_TOK) / CONTRACT.pages) * pages + PROMPT_TOK;
    const scanTok = (k, pages) => (SCAN[k] - SCAN.prompt) * pages + SCAN.prompt;
    const filePriced = (u, k, pages, scan) =>
      scan
        ? priced(u, scanTok(k, pages), SCAN_OUT[k])
        : priced(u, fileTok(k, pages), OUT_TOK[k]);
    const ocrPriced = (u, pages, scan) => {
      const r = filePriced(u, "ocr", pages, scan);
      return priced(u, r.tok, r.out, OCR_FEE * pages);
    };
    // every attachment has the set number of pages
    const docPages = (s) => s.pages * s.files;
    const times = (a, b) => `${Math.round(a / b)}×`;

    function resolveProv(p, s) {
      if (s.route === "images") {
        const { tpp } = imgTok(s);
        const total = s.pages * tpp + PROMPT_TOK;
        const pre = ["START", "ROUTE", "AR", "BUD"];
        if (s.pages > p.maxImg) {
          const why = [
            IMG_CAP_WHY[p.id] ||
              `the router counted ${fmt(PREFLIGHT)} tokens per small test image before sending, plus some text, and refused 682 of them for passing the ${fmtCtx(p.ctx)} context`,
            "unpinned, the router tries the next provider; pinned, the request ends here",
          ];
          return {
            leaf: "H3",
            path: [...pre, "H3"],
            cost: null,
            why,
            gate: "provider image cap (unpublished)",
          };
        }
        if (total > p.ctx)
          return {
            leaf: "H3",
            path: [...pre, "H3"],
            cost: null,
            why: [`${fmt(total)} visual tokens > ${p.name}'s ${fmtCtx(p.ctx)} window`],
            gate: "provider context window (published)",
          };
        const bp = priced(p, total, OUT_TOK.images);
        if (p.imgTimeout)
          return {
            leaf: "U1",
            path: [...pre, "U1"],
            cost: null,
            odds: "6 of 8",
            ifOk: bp,
            why: [
              "with real page renders, six of eight requests that reached chutes failed: three pinned ones with a 504 inside an HTTP 200 after about three minutes, three unpinned ones with a 504 before the router moved on",
              "the other two, the same 13-page contract 50 minutes after a failure and again the next day, took 139 s and 60 s, got every field right and billed by the formula",
              "synthetic test images of every size went through in the billing check, so it does take images",
            ],
            gate: "provider behavior (unpublished)",
          };
        if (s.dpi > 423)
          return {
            leaf: "S3",
            path: [...pre, "PIX", "S3"],
            ...bp,
            why: [
              `${Math.round(8.5 * s.dpi)}×${Math.round(11 * s.dpi)} px is over the model's 16.7M px² budget: every provider resizes it to the 423 dpi grid`,
              "you upload the extra pixels and they are thrown away before encoding",
            ],
            gate: "model preprocessing config (published)",
          };
        return {
          leaf: "G1",
          path: [...pre, "PIX", "G1"],
          ...bp,
          why: [
            `${s.pages} pages × ${fmt(tpp)} tokens + ${PROMPT_TOK} of prompt ≈ ${fmt(total)} tokens, ${((total / p.ctx) * 100).toFixed(1)}% of ${fmtCtx(p.ctx)}`,
            "in the billing check, all eight providers billed exactly what the preprocessing config predicts, plus 2 markers per image",
          ],
          gate: "none, only published facts",
        };
      }

      const p0 = ["START", "ROUTE", "ENG"];
      const n = docPages(s);
      if (s.engine === "cf" || s.engine === "ocr") {
        const pre = [...p0, "PIN", "PSZ"];
        if (s.engine === "cf" && s.mb > CF_MB)
          return {
            leaf: "H2",
            path: [...pre, "H2"],
            cost: null,
            why: [
              "400 “The file exceeds the maximum size supported by the file parser.” The cap is 5 MiB.",
              "the parse fails before any provider is involved, pinned or not",
            ],
            gate: "parser size cap (unpublished)",
          };
        if (s.scan) {
          if (s.engine === "cf")
            return {
              leaf: "S1",
              path: [...pre, "DOC", "S1"],
              ...priced(p, 137, 113), // as measured on the scan: a 113-token answer
              why: [
                "the free parser lifts the text layer; a scan has none, so the whole prompt came to 137 tokens on the one-page scan",
                "the model returned empty fields and said the file looked empty; the response was an ordinary 200",
              ],
              gate: "parser behavior on scans (measured)",
            };
          return {
            leaf: "Y1",
            path: [...pre, "DOC", "Y1"],
            ...ocrPriced(p, n, true),
            why: [
              "OCR read every field on the scan, at $2 per 1,000 pages on top of the tokens",
              "page images and alibaba's native path read the same scan for less",
            ],
            gate: "price list (published)",
          };
        }
        const pre2 = [...pre, "DOC", "FCT"];
        if (s.engine === "cf" && s.files > 25)
          return {
            leaf: "S2",
            path: [...pre2, "S2"],
            ...filePriced(p, "cf", s.pages * 25),
            why: [
              `only the last 25 files reach the model (with 30, files 6 to 30), so ${s.files} cost what 25 do: HTTP 200, and nothing says what was dropped`,
              "mistral-ocr read all 40 of 40 in the same test",
            ],
            gate: "parser attachment cap (unpublished)",
          };
        if (s.engine === "ocr")
          return {
            leaf: "Y1",
            path: [...pre2, "Y1"],
            ...ocrPriced(p, n),
            why: [
              "correct fields, but the page count came back wrong (10 of 13 on the contract)",
              "the OCR fee was 98% of the bill: $0.026 of $0.0264 on 13 pages",
            ],
            gate: "price list (published)",
          };
        return {
          leaf: "G3",
          path: [...pre2, "G3"],
          ...filePriced(p, "cf", n),
          why: [
            "every field and the page count right on the résumé and the contract",
            "text only: whatever the pages show visually does not arrive",
          ],
          gate: "none beyond the 5 MiB and 25-file caps",
        };
      }

      if (s.engine === "native") {
        const pre = [...p0, "SUPP"];
        if (!p.file)
          return {
            leaf: "H1",
            path: [...pre, "H1"],
            cost: null,
            why: [
              `${p.name}: ${p.err}`,
              "the model's catalog entry lists text, image and video, so nothing tells you this in advance",
            ],
            gate: "provider file support (unpublished)",
          };
        if (p.bigFile === "413" && s.mb > 25)
          return {
            leaf: "H2",
            path: [...pre, "NSZ", "H2"],
            cost: null,
            why: [
              "venice's docs give 25 MB per file; a 32 MB file got 413 Request Entity Too Large after 12 s",
              "sizes between 25 and 32 MB were not tried",
            ],
            gate: "provider size cap (its docs)",
          };
        if (s.mb >= 32)
          return {
            leaf: "U1",
            path: [...pre, "NSZ", "U1"],
            cost: null,
            why: ["“A Timeout Occurred” after 135 s on a 32 MB file, although alibaba's docs allow 150 MB"],
            gate: "provider behavior (unpublished)",
          };
        if (s.files > p.maxFiles)
          return p.id === "venice"
            ? {
                leaf: "H3",
                path: [...pre, "NSZ", "NFC", "H3"],
                cost: null,
                why: ["venice: “At most, 5 file(s) …” on the 6th attachment"],
                gate: "provider attachment cap (unpublished)",
              }
            : {
                leaf: "UT",
                path: [...pre, "NSZ", "NFC"],
                cost: null,
                why: [`20 files worked on ${p.name}; more were not tried, so I can't say what ${s.files} do`],
                gate: "not tested",
              };
        if (p.read === "text" && s.scan)
          return {
            leaf: "S1",
            path: [...pre, "NSZ", "NFC", "S1"],
            ...priced(p, 83, 41), // as measured on the scan: a 41-token answer
            why: [
              "venice reads the text layer only: the scan came in as 83 tokens and every field came back empty",
            ],
            gate: "provider ingestion (its docs)",
          };
        if (p.read === "pages") {
          const r = filePriced(p, "alibaba", n, s.scan);
          return {
            leaf: "G1",
            path: [...pre, "NSZ", "NFC", "G1"],
            ...r,
            why: [
              s.scan
                ? "alibaba looks at the pages: it read the one-page scan, a dense poster, as 5,695 tokens, every field right"
                : "alibaba looks at the pages: about 2,750 tokens per Letter page, three times the 100 dpi image route",
              s.scan
                ? "the text-layer paths found nothing on the same scan"
                : "it described the contract's stamp as round, which no text layer says",
              `its docs list a parsing fee of $0.003 a page that OpenRouter didn't bill; with it, ≈ ${money(r.cost + ALI_FEE * n)}`,
            ],
            gate: "provider ingestion (its docs)",
          };
        }
        return {
          leaf: "G2",
          path: [...pre, "NSZ", "NFC", "G2"],
          ...filePriced(p, "venice", n),
          why: [
            "venice extracts the text layer itself: about 470 tokens per page, no parser fee",
            "it got every field on the contract, but called the 4-page résumé 1 page",
          ],
          gate: "provider ingestion (its docs)",
        };
      }

      // no engine named: OpenRouter ran mistral-ocr in every run,
      // pinned to venice or alibaba included
      if (s.scan)
        return {
          leaf: "Y1",
          path: [...p0, "DEF", "Y1"],
          ...ocrPriced(p, n, true),
          why: [
            "no engine means mistral-ocr for this model, on every provider, file-capable ones included",
            "on a scan OCR reads the page, though page images and alibaba's native path read it for less",
          ],
          gate: "router default (documented, easy to miss)",
        };
      const o = ocrPriced(p, n);
      const cf = filePriced(p, "cf", n);
      const nat = p.file ? filePriced(p, p.read === "pages" ? "alibaba" : "venice", n) : null;
      return {
        leaf: "S4",
        path: [...p0, "DEF", "S4"],
        ...o,
        why: [
          "no engine means mistral-ocr for this model, on every provider, file-capable ones included",
          // on venice the two cheap paths print the same; one ratio, not two
          nat && money(nat.cost) === money(cf.cost)
            ? `≈ ${money(o.cost)} here: about ${times(o.cost, cf.cost)} the ${money(cf.cost)} with cloudflare-ai or native named`
            : `≈ ${money(o.cost)} here: ${times(o.cost, cf.cost)} the ${money(cf.cost)} with cloudflare-ai named` +
              (nat ? `, ${times(o.cost, nat.cost)} the ${money(nat.cost)} with native` : ""),
          "measured: 59× the free parser on the contract (io-net); pinned, 81× native on venice and 12× on alibaba (the résumé)",
        ],
        gate: "router default (documented, easy to miss)",
      };
    }

    /* ---------- controls ---------- */
    const top = document.createElement("div");
    el.appendChild(top);

    const blurb = document.createElement("p");
    blurb.className = "meta";
    blurb.style.cssText =
      "margin:0 0 .45rem;font:11px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace";
    blurb.textContent =
      "one request, pinned to each of the eight live providers \u00B7 bills scaled from requests measured 2026-12-07";
    top.appendChild(blurb);

    function chipRow(parent, label, options, get, set) {
      const wrap = document.createElement("span");
      wrap.style.cssText =
        "display:inline-flex;flex-wrap:wrap;align-items:center;gap:.3rem;max-width:100%";
      const lab = document.createElement("span");
      lab.textContent = label;
      lab.style.cssText = "font:10px ui-monospace,monospace;opacity:.6";
      wrap.appendChild(lab);
      const btns = options.map((o) => {
        const b = Fig.chip(o.label, () => {
          set(o.value);
          refresh();
        });
        b.dataset.val = o.value;
        b.style.whiteSpace = "nowrap";
        wrap.appendChild(b);
        return b;
      });
      parent.appendChild(wrap);
      return {
        sync() {
          btns.forEach((b) => {
            const on = b.dataset.val === get();
            b.style.opacity = on ? "1" : ".45";
            b.style.borderColor = on ? "var(--accent)" : "var(--rule)";
          });
        },
        wrap,
      };
    }
    function slider(parent, key, label, min, max, step) {
      const row = document.createElement("label");
      row.style.cssText =
        "display:inline-flex;align-items:center;gap:.35rem;font:10px ui-monospace,monospace";
      const lab = document.createElement("span");
      lab.textContent = label;
      lab.style.opacity = ".6";
      const inp = document.createElement("input");
      inp.type = "range";
      inp.min = min;
      inp.max = max;
      inp.step = step;
      inp.value = S[key];
      const out = document.createElement("output");
      out.textContent = S[key];
      inp.addEventListener("input", () => {
        S[key] = parseFloat(inp.value);
        out.textContent = inp.value;
        activePreset = null;
        refresh();
      });
      row.append(lab, inp, out);
      parent.appendChild(row);
      return { input: inp, row, out };
    }

    // presets mirror the post's sweeps + the opening green view
    const PRESETS = [
      {
        id: "img100",
        label: "images \u00B7 100 dpi",
        apply() {
          Object.assign(S, { route: "images", scan: false, dpi: 100, pages: 13, mb: 2, files: 1 });
        },
      },
      {
        id: "img3",
        label: "images \u00B7 3 pages",
        apply() {
          Object.assign(S, { route: "images", scan: false, dpi: 100, pages: 3, mb: 2, files: 1 });
        },
      },
      {
        id: "native",
        label: "file \u00B7 native",
        apply() {
          Object.assign(S, { route: "file", engine: "native", scan: false, dpi: 100, pages: 13, mb: 2, files: 1 });
        },
      },
      {
        id: "nativescan",
        label: "file \u00B7 native \u00B7 scan",
        apply() {
          Object.assign(S, { route: "file", engine: "native", scan: true, dpi: 100, pages: 1, mb: 2, files: 1 });
        },
      },
      {
        id: "cfscan",
        label: "file \u00B7 cloudflare-ai \u00B7 scan",
        apply() {
          Object.assign(S, { route: "file", engine: "cf", scan: true, dpi: 100, pages: 1, mb: 2, files: 1 });
        },
      },
      {
        id: "omit",
        label: "file \u00B7 no engine",
        apply() {
          Object.assign(S, { route: "file", engine: "omit", scan: false, dpi: 100, pages: 13, mb: 2, files: 1 });
        },
      },
    ];
    let activePreset = "img100";

    const presetBar = document.createElement("div");
    presetBar.style.cssText =
      "display:flex;gap:.35rem;flex-wrap:wrap;align-items:center;margin-bottom:.45rem";
    const presetLab = document.createElement("span");
    presetLab.textContent = "sweep";
    presetLab.style.cssText = "font:10px ui-monospace,monospace;opacity:.6";
    presetBar.appendChild(presetLab);
    const presetBtns = PRESETS.map((p) => {
      const b = Fig.chip(p.label, () => {
        activePreset = p.id;
        p.apply();
        // keep slider outputs in sync with Object.assign
        pgR.input.value = S.pages;
        pgR.out.textContent = S.pages;
        dpiR.input.value = S.dpi;
        dpiR.out.textContent = S.dpi;
        mbR.input.value = S.mb;
        mbR.out.textContent = S.mb;
        flR.input.value = S.files;
        flR.out.textContent = S.files;
        refresh();
      });
      b.dataset.preset = p.id;
      b.style.whiteSpace = "nowrap";
      presetBar.appendChild(b);
      return b;
    });
    top.appendChild(presetBar);
    function syncPresets() {
      presetBtns.forEach((b) => {
        const on = b.dataset.preset === activePreset;
        b.style.opacity = on ? "1" : ".45";
        b.style.borderColor = on ? "var(--accent)" : "var(--rule)";
      });
    }

    const bar1 = document.createElement("div");
    bar1.style.cssText =
      "display:flex;gap:.9rem;flex-wrap:wrap;margin-bottom:.35rem;align-items:center";
    top.appendChild(bar1);
    const routeR = chipRow(
      bar1,
      "route",
      [
        { label: "page images", value: "images" },
        { label: "send file", value: "file" },
      ],
      () => S.route,
      (v) => {
        S.route = v;
        activePreset = null;
      },
    );
    const engR = chipRow(
      bar1,
      "engine",
      [
        { label: "native", value: "native" },
        { label: "cloudflare-ai", value: "cf" },
        { label: "mistral-ocr", value: "ocr" },
        { label: "none", value: "omit" },
      ],
      () => S.engine,
      (v) => {
        S.engine = v;
        activePreset = null;
      },
    );
    const scanR = chipRow(
      bar1,
      "document",
      [
        { label: "born-digital", value: "0" },
        { label: "scan", value: "1" },
      ],
      () => String(+S.scan),
      (v) => {
        S.scan = v === "1";
        activePreset = null;
      },
    );
    const fileOnlyHint = document.createElement("span");
    fileOnlyHint.style.cssText =
      "font:9px ui-monospace,monospace;opacity:.55;display:none";
    fileOnlyHint.textContent = "engine and document apply to the file route";
    bar1.appendChild(fileOnlyHint);

    const bar2 = document.createElement("div");
    bar2.style.cssText =
      "display:flex;gap:1rem;flex-wrap:wrap;margin-bottom:.5rem";
    top.appendChild(bar2);
    const sortR = chipRow(
      bar2,
      "sort",
      [
        { label: "best first", value: "best" },
        { label: "roster order", value: "index" },
      ],
      () => S.sort,
      (v) => {
        S.sort = v;
      },
    );
    const pgR = slider(bar2, "pages", "pages", 1, 300, 1);
    const dpiR = slider(bar2, "dpi", "dpi", 50, 450, 1);
    const mbR = slider(bar2, "mb", "size MB", 0.2, 40, 0.2);
    const flR = slider(bar2, "files", "attachments", 1, 48, 1);

    /* ---------- canvas (one surface: graph + strip) ---------- */
    // height tracks the strip (8 host rows) and width
    const cvHeight = (w) => {
      const L = layout(w);
      return Math.ceil(L.swY + L.nRows * L.rh + 22);
    };
    const cv = Fig.canvas(el, cvHeight);
    Fig.frame(cv);
    const ctx = cv.ctx;

    function layout(w) {
      const W = w || cv.w || 600;
      const tight = W < 520;
      const mid = W < 700;
      const nRows = PROVS.length;
      const leafW = tight ? (W < 420 ? 84 : Math.min(104, W * 0.3)) : 114;
      // title + full legend need ~600px beside the leaf column
      const stackLeg = tight || W < 740;
      const gy = stackLeg ? 38 : 22;
      const gH = tight ? 186 : 208;
      const swY = gy + gH + 24;
      const rh = tight ? 15 : 16.5;
      return { W, tight, mid, stackLeg, leafW, gy, gH, swY, rh, nRows, x0: 6 };
    }

    // decision-node geometry: column index, y as a fraction of gH.
    // Columns are packed by measured label width (see graphGeom), so
    // nodes never overlap whatever the figure's width.
    const N = {
      START: [0, 0.42],
      ROUTE: [1, 0.42],
      AR: [2, 0.06],
      BUD: [2, 0.24],
      PIX: [2, 0.44],
      ENG: [2, 0.68],
      DEF: [2, 0.96],
      SUPP: [3, 0.54],
      PIN: [3, 0.78],
      NSZ: [4, 0.46],
      PSZ: [4, 0.78],
      NFC: [5, 0.46],
      DOC: [5, 0.66],
      FCT: [5, 0.86],
    };
    const NLABEL = {
      START: "PDF",
      ROUTE: "file or images?",
      AR: "> 200:1?",
      BUD: "provider takes it?",
      PIX: "> 423 dpi?",
      ENG: "engine?",
      SUPP: "file parts?",
      NSZ: "size ok?",
      NFC: "how it reads",
      PIN: "pinned? (no effect)",
      PSZ: "≤ 5 MiB (cf)?",
      DOC: "scan?",
      FCT: "≤ 25 files?",
      DEF: "no engine",
    };
    const UNP = new Set(["BUD", "SUPP", "NSZ", "PSZ", "FCT"]);
    const EDGES = [
      ["START", "ROUTE", ""],
      ["ROUTE", "AR", "images"],
      ["AR", "H4", "yes"],
      ["AR", "BUD", "no"],
      ["BUD", "H3", "too many"],
      ["BUD", "U1", "504"],
      ["BUD", "PIX", "yes"],
      ["PIX", "S3", "yes"],
      ["PIX", "G1", "no"],
      ["ROUTE", "ENG", "file"],
      ["ENG", "SUPP", "native"],
      ["ENG", "PIN", "cf / ocr"],
      ["ENG", "DEF", "none"],
      ["SUPP", "H1", "no"],
      ["SUPP", "NSZ", "yes"],
      ["NSZ", "H2", "413"],
      ["NSZ", "U1", "timeout"],
      ["NSZ", "NFC", "yes"],
      ["NFC", "H3", "6th file"],
      ["NFC", "S1", "text, scan"],
      ["NFC", "G2", "text"],
      ["NFC", "G1", "pages"],
      ["PIN", "PSZ", "either"],
      ["PSZ", "H2", "no"],
      ["PSZ", "DOC", "yes"],
      ["DOC", "S1", "scan+cf"],
      ["DOC", "Y1", "scan+ocr"],
      ["DOC", "FCT", "digital"],
      ["FCT", "S2", "26+"],
      ["FCT", "G3", "cf"],
      ["FCT", "Y1", "ocr"],
      ["DEF", "Y1", "scan"],
      ["DEF", "S4", "digital"],
    ];

    const MONO = "9px ui-monospace, SFMono-Regular, Menlo, monospace";
    const MONO10 = "10px ui-monospace, SFMono-Regular, Menlo, monospace";

    /* Pick the longest label set whose packed columns fit the decision
       span, then spread the columns over ~72% of it (the rest is the fan
       of edges into the leaves). If even the tiny set can't fit, START
       folds above ROUTE to free a column. */
    function graphGeom(ctx_, L) {
      const dw = L.W - L.leafW - 24;
      const MIN_GAP = 8;
      ctx_.font = MONO;
      let pick = null;
      for (const fold of [false, true]) {
        for (const set of ["full", "short", "tiny"]) {
          const cols = [];
          for (const id of Object.keys(N)) {
            if (fold && id === "START") continue;
            const c = N[id][0];
            const w = ctx_.measureText(nodeLab(id, set)).width + 12;
            cols[c] = Math.max(cols[c] || 0, w);
          }
          const used = cols.filter((w) => w != null);
          const sum = used.reduce((a, b) => a + b, 0);
          pick = { set, fold, cols, sum, n: used.length };
          if (sum + (used.length - 1) * MIN_GAP <= dw) break;
        }
        if (pick.sum + (pick.n - 1) * MIN_GAP <= dw) break;
      }
      const span = Math.min(dw, Math.max(dw * 0.72, pick.sum + (pick.n - 1) * MIN_GAP));
      const gap = Math.max(2, (span - pick.sum) / Math.max(1, pick.n - 1));
      const cx = [];
      let x = L.x0;
      pick.cols.forEach((w, c) => {
        if (w == null) return;
        cx[c] = x + w / 2;
        x += w + gap;
      });
      const pos = {};
      for (const id of Object.keys(N)) {
        let [c, fy] = N[id];
        if (pick.fold && id === "START") {
          c = 1;
          fy = 0.16;
        }
        const lab = nodeLab(id, pick.set);
        const w = ctx_.measureText(lab).width + 12;
        pos[id] = { x: cx[c] - w / 2, y: L.gy + fy * L.gH - 10, w, h: 20, lab };
      }
      return pos;
    }

    function nodeRect(ctx_, id, L) {
      const { W, leafW, gy, gH } = L;
      if (LEAF[id]) {
        // 13 leaves share gH: keep a 2px gutter so they never overlap
        const h = Math.min(20, gH / 13 - 2);
        const y = gy + ((LEAF[id].r - 0.5) / 13) * gH;
        return { x: W - leafW - 4, y: y - h / 2, w: leafW, h };
      }
      return L.geom[id];
    }
    function borderPt(r, tx, ty) {
      const cx = r.x + r.w / 2,
        cy = r.y + r.h / 2;
      const dx = tx - cx,
        dy = ty - cy;
      const t = Math.min(
        Math.abs((r.w / 2 + 4) / (dx || 1e-9)),
        Math.abs((r.h / 2 + 4) / (dy || 1e-9)),
      );
      return [cx + dx * t, cy + dy * t];
    }
    function roundRect(ctx_, x, y, w, h, r) {
      ctx_.beginPath();
      ctx_.moveTo(x + r, y);
      ctx_.arcTo(x + w, y, x + w, y + h, r);
      ctx_.arcTo(x + w, y + h, x, y + h, r);
      ctx_.arcTo(x, y + h, x, y, r);
      ctx_.arcTo(x, y, x + w, y, r);
      ctx_.closePath();
    }

    const SHORT = {
      ROUTE: "route?",
      SUPP: "files?",
      NFC: "reads",
      NSZ: "size?",
      FCT: "\u2264 25?",
      DEF: "none",
    };
    const TINY = {
      ...SHORT,
      AR: ">200:1?",
      BUD: "takes?",
      PIX: ">423?",
      PIN: "pin?",
      PSZ: "size?",
    };
    function nodeLab(id, set) {
      if (set === "tiny") return TINY[id] || NLABEL[id];
      if (set === "short") return SHORT[id] || NLABEL[id];
      return NLABEL[id];
    }

    function drawGraph(ctx_, L) {
      const pal = Fig.palette();
      const COLORS = leafPalette();
      const W = L.W;
      const m = provById[S.prov];
      const res = resolveProv(m, S);
      const onPath = new Set(res.path);
      const activeEdge = new Set();
      for (let i = 0; i < res.path.length - 1; i++)
        activeEdge.add(res.path[i] + ">" + res.path[i + 1]);

      const dw = W - L.leafW - 24;
      L.geom = graphGeom(ctx_, L);
      ctx_.clearRect(0, 0, W, L.swY - 8);
      ctx_.textBaseline = "middle";
      ctx_.font = "10px ui-monospace, monospace";
      ctx_.fillStyle = pal.mute;
      ctx_.textAlign = "left";
      let title = L.tight
        ? m.name.toUpperCase()
        : "DECISION GRAPH \u2014 " + m.name.toUpperCase();
      while (ctx_.measureText(title).width > (L.stackLeg ? W - 12 : dw * 0.42) && title.length > 4)
        title = title.slice(0, -1);
      ctx_.fillText(title, 6, 12);

      ctx_.font = "8.5px ui-monospace, monospace";
      const leg = L.tight
        ? [
            ["good", "ok"],
            ["pricey", "$"],
            ["silent", "silent"],
            ["undef", "504"],
            ["err", "err"],
          ]
        : [
            ["good", "correct"],
            ["pricey", "overpriced"],
            ["silent", "silent"],
            ["undef", "timed out"],
            ["err", "loud error"],
          ];
      const legY = L.stackLeg ? 26 : 12;
      let lx = W - L.leafW - 8;
      for (let i = leg.length - 1; i >= 0; i--) {
        const [k, lab] = leg[i];
        ctx_.fillStyle = pal.mute;
        ctx_.textAlign = "right";
        ctx_.fillText(lab, lx, legY);
        lx -= ctx_.measureText(lab).width + 5;
        ctx_.fillStyle = withA(COLORS[k], 0.22);
        ctx_.fillRect(lx - 9, legY - 5, 9, 9);
        ctx_.strokeStyle = COLORS[k];
        ctx_.strokeRect(lx - 8.5, legY - 4.5, 8, 8);
        lx -= 16;
      }
      ctx_.setLineDash([3, 2]);
      ctx_.strokeStyle = COLORS.unpub;
      ctx_.strokeRect(lx - 8.5, legY - 4.5, 8, 8);
      ctx_.setLineDash([]);
      ctx_.textAlign = "right";
      ctx_.fillStyle = COLORS.unpub;
      const unLab = L.tight ? "unpub" : "unpublished";
      ctx_.fillText(unLab, lx - 12, legY);
      ctx_.textAlign = "left";

      const edgeLabels = [];
      for (const [a, b, lab] of EDGES) {
        const ra = nodeRect(ctx_, a, L),
          rb = nodeRect(ctx_, b, L);
        const [ax, ay] = borderPt(ra, rb.x + rb.w / 2, rb.y + rb.h / 2);
        const [bx, by] = borderPt(rb, ra.x + ra.w / 2, ra.y + ra.h / 2);
        const act = activeEdge.has(a + ">" + b);
        ctx_.strokeStyle = act ? pal.accent : pal.rule;
        ctx_.lineWidth = act ? 2 : 1;
        ctx_.globalAlpha = act ? 1 : 0.3;
        ctx_.beginPath();
        ctx_.moveTo(ax, ay);
        ctx_.lineTo(bx, by);
        ctx_.stroke();
        const ang = Math.atan2(by - ay, bx - ax);
        ctx_.beginPath();
        ctx_.moveTo(bx, by);
        ctx_.lineTo(bx - 6 * Math.cos(ang - 0.4), by - 6 * Math.sin(ang - 0.4));
        ctx_.lineTo(bx - 6 * Math.cos(ang + 0.4), by - 6 * Math.sin(ang + 0.4));
        ctx_.closePath();
        ctx_.fillStyle = act ? pal.accent : pal.mute;
        ctx_.fill();
        // labels go on last so nodes never paint over them
        if (act && lab) edgeLabels.push([lab, ax, ay, bx, by]);
        ctx_.globalAlpha = 1;
      }
      for (const id of Object.keys(N)) {
        const r = nodeRect(ctx_, id, L);
        const act = onPath.has(id);
        const unp = UNP.has(id);
        ctx_.globalAlpha = act ? 1 : 0.5;
        roundRect(ctx_, r.x, r.y, r.w, r.h, 4);
        ctx_.fillStyle = pal.paper;
        ctx_.fill();
        ctx_.setLineDash(unp ? [4, 3] : []);
        ctx_.strokeStyle = act ? pal.accent : unp ? COLORS.unpub : pal.mute;
        ctx_.lineWidth = act ? 2 : 1;
        ctx_.stroke();
        ctx_.setLineDash([]);
        ctx_.font = MONO;
        ctx_.fillStyle = act ? pal.ink : pal.mute;
        ctx_.textAlign = "center";
        ctx_.fillText(r.lab, r.x + r.w / 2, r.y + r.h / 2 + 0.5);
        if (unp) {
          ctx_.fillStyle = COLORS.unpub;
          ctx_.fillText("?", r.x + r.w - 5, r.y + 5);
        }
        ctx_.textAlign = "left";
        ctx_.globalAlpha = 1;
      }
      for (const id of GRAPH_LEAVES) {
        const Lf = LEAF[id];
        const r = nodeRect(ctx_, id, L);
        const act = onPath.has(id);
        const c = COLORS[Lf.cls];
        ctx_.globalAlpha = act ? 1 : 0.45;
        roundRect(ctx_, r.x, r.y, r.w, r.h, 4);
        ctx_.fillStyle = withA(c, act ? 0.22 : 0.1);
        ctx_.fill();
        ctx_.strokeStyle = c;
        ctx_.lineWidth = act ? 2 : 1;
        ctx_.stroke();
        ctx_.font = MONO;
        ctx_.fillStyle = act ? pal.ink : pal.mute;
        let nm = `[${Lf.r}] ${Lf.name}`;
        while (ctx_.measureText(nm).width > r.w - 10 && nm.length > 4)
          nm = nm.slice(0, -1);
        ctx_.fillText(nm, r.x + 6, r.y + r.h / 2 + 0.5);
        ctx_.globalAlpha = 1;
      }
      ctx_.font = "8px ui-monospace, monospace";
      ctx_.textAlign = "center";
      // slide each label along its edge to the first spot clear of every
      // box; on narrow figures the midpoint can land on a neighbour node.
      // When no spot on the line is clear, try the same spots just beside
      // it, and failing that take the one that covers the least box area.
      const boxes = [...Object.keys(N), ...GRAPH_LEAVES].map((id) => nodeRect(ctx_, id, L));
      const covered = (x, y, tw) => {
        const x0 = x - tw / 2 - 3,
          x1 = x + tw / 2 + 3,
          y0 = y - 6,
          y1 = y + 6;
        if (x0 < 0 || x1 > W || y0 < L.gy - 6 || y1 > L.gy + L.gH + 6) return Infinity;
        let a = 0;
        for (const r of boxes)
          a +=
            Math.max(0, Math.min(x1, r.x + r.w) - Math.max(x0, r.x)) *
            Math.max(0, Math.min(y1, r.y + r.h) - Math.max(y0, r.y));
        return a;
      };
      for (const [lab, ax, ay, bx, by] of edgeLabels) {
        const tw = ctx_.measureText(lab).width;
        const len = Math.hypot(bx - ax, by - ay) || 1;
        const nx = -(by - ay) / len,
          ny = (bx - ax) / len;
        // how far along the normal the label must move to clear its line
        const off = Math.abs(nx) * (tw / 2 + 3) + Math.abs(ny) * 6 + 2;
        let best = null;
        search: for (const o of [0, off, -off])
          for (const t of [0.5, 0.38, 0.62, 0.26, 0.74, 0.15, 0.85]) {
            const x = ax + (bx - ax) * t + nx * o,
              y = ay + (by - ay) * t + ny * o;
            const c = covered(x, y, tw);
            if (!best || c < best.c) best = { x, y, c };
            if (c === 0) break search;
          }
        const mx = best.x,
          my = best.y;
        boxes.push({ x: mx - tw / 2 - 3, y: my - 6, w: tw + 6, h: 12 });
        ctx_.fillStyle = pal.paper;
        ctx_.fillRect(mx - tw / 2 - 3, my - 6, tw + 6, 12);
        ctx_.fillStyle = pal.accent;
        ctx_.fillText(lab, mx, my);
      }
      ctx_.textAlign = "left";
    }

    let provOrder = PROVS.slice();
    const byCost = (a, b) => (a.rr.cost ?? Infinity) - (b.rr.cost ?? Infinity);

    function drawStrip() {
      const L = layout();
      const ctx_ = cv.ctx;
      const W = L.W,
        pal = Fig.palette();
      const COLORS = leafPalette();
      let rows = PROVS.map((u) => ({ u, rr: resolveProv(u, S) }));
      if (S.sort === "best") {
        rows.sort(
          (a, b) => LEAF[a.rr.leaf].r - LEAF[b.rr.leaf].r || byCost(a, b),
        );
      }
      provOrder = rows.map((r) => r.u);

      const selId = S.prov;
      const showVendor = !L.tight;
      const showScore = !L.tight;
      const showCost = !L.tight;
      const showGate = !L.mid;
      const nameX = 22;
      const vendorX = 118;
      const scoreX = 168;
      const chipX = L.tight ? Math.min(148, W * 0.38) : showScore ? scoreX + 16 : 168;
      const chipW = L.tight
        ? Math.max(90, W - chipX - 8)
        : showGate
          ? 150
          : Math.min(160, W - chipX - (showCost ? 70 : 8));
      const costX = chipX + chipW + (showCost ? 52 : 0);
      const gateX = showGate ? costX + 16 : W + 10;

      ctx_.clearRect(0, L.swY - 22, W, cv.h - L.swY + 26);
      ctx_.textBaseline = "middle";
      ctx_.font = "10px ui-monospace, monospace";
      ctx_.fillStyle = pal.mute;
      const headMax = (showScore ? scoreX - 24 : chipX) - 12;
      // Drop whole words before cutting letters, so a narrow column says
      // "PROVIDERS" rather than "EIGHT PROVIDERS, PINN".
      const heads = ["EIGHT PROVIDERS, PINNED", "8 PROVIDERS, PINNED", "PROVIDERS"];
      if (S.sort === "best") heads.unshift(`${heads[0]} \u00B7 BEST FIRST`);
      let head = heads.find((h) => ctx_.measureText(h).width <= headMax) ?? heads.at(-1);
      while (ctx_.measureText(head).width > headMax && head.length > 6)
        head = head.slice(0, -1);
      ctx_.fillText(head, 6, L.swY - 12);
      ctx_.font = "8.5px ui-monospace, monospace";
      if (showScore) {
        ctx_.textAlign = "right";
        ctx_.fillText("ctx", scoreX, L.swY - 12);
      }
      if (showCost) {
        ctx_.textAlign = "right";
        ctx_.fillText("$ in", costX, L.swY - 12);
      }
      ctx_.textAlign = "left";
      ctx_.fillText("leaf", chipX + 6, L.swY - 12);
      if (showGate) ctx_.fillText("decided by", gateX, L.swY - 12);

      rows.forEach((row, i) => {
        const { u: mm, rr } = row;
        const y = L.swY + i * L.rh;
        const LC = COLORS[LEAF[rr.leaf].cls];
        const sel = mm.id === selId;
        if (sel) {
          ctx_.fillStyle = pal.wash;
          ctx_.fillRect(2, y - 1, W - 6, L.rh - 2);
        }
        ctx_.strokeStyle = sel ? pal.accent : "transparent";
        ctx_.lineWidth = 1.5;
        ctx_.strokeRect(2, y - 1, W - 6, L.rh - 2);
        ctx_.font = MONO10;
        ctx_.fillStyle = sel ? pal.ink : pal.mute;
        if (mm.file) ctx_.fillText("\u25C6", 6, y + L.rh / 2);
        let nm = mm.name;
        const nameMax = (showVendor ? vendorX : chipX) - nameX - 4;
        while (ctx_.measureText(nm).width > nameMax && nm.length > 3)
          nm = nm.slice(0, -1);
        ctx_.fillText(nm, nameX, y + L.rh / 2);
        if (showVendor) {
          ctx_.font = MONO;
          ctx_.fillStyle = pal.mute;
          ctx_.fillText(
            mm.quant,
            vendorX,
            y + L.rh / 2,
          );
        }
        if (showScore) {
          ctx_.font = MONO10;
          ctx_.fillStyle = sel ? pal.ink : pal.mute;
          ctx_.textAlign = "right";
          ctx_.fillText(
            fmtCtx(mm.ctx),
            scoreX,
            y + L.rh / 2,
          );
          ctx_.textAlign = "left";
        }
        ctx_.fillStyle = withA(LC, sel ? 0.22 : 0.12);
        ctx_.fillRect(chipX, y + 1.5, chipW, L.rh - 5);
        ctx_.strokeStyle = LC;
        ctx_.setLineDash(LEAF[rr.leaf].hidden ? [3, 2] : []);
        ctx_.strokeRect(chipX + 0.5, y + 2, chipW - 1, L.rh - 6);
        ctx_.setLineDash([]);
        ctx_.fillStyle = LC;
        ctx_.font = MONO;
        let leaf = LEAF[rr.leaf].hidden
          ? LEAF[rr.leaf].name
          : `[${LEAF[rr.leaf].r}] ${LEAF[rr.leaf].name}${rr.odds ? ", " + rr.odds : ""}`;
        while (ctx_.measureText(leaf).width > chipW - 10 && leaf.length > 4)
          leaf = leaf.slice(0, -1);
        ctx_.fillText(leaf, chipX + 6, y + L.rh / 2);
        if (showCost) {
          ctx_.fillStyle = sel ? pal.ink : pal.mute;
          ctx_.textAlign = "right";
          ctx_.font = MONO10;
          ctx_.fillText(
            rr.cost == null ? "\u2014" : usd(rr.cost),
            costX,
            y + L.rh / 2,
          );
          ctx_.textAlign = "left";
        }
        if (showGate) {
          ctx_.font = MONO;
          ctx_.fillStyle = pal.mute;
          let g = rr.gate;
          while (ctx_.measureText(g).width > W - gateX - 8 && g.length > 3)
            g = g.slice(0, -1);
          ctx_.fillText(g, gateX, y + L.rh / 2);
        }
      });
      ctx_.fillStyle = pal.mute;
      ctx_.font = "8.5px ui-monospace, monospace";
      let foot = "\u25C6 takes a raw PDF \u00B7 dashed: not tested \u00B7 scaled from runs of 2026-12-07 \u00B7 click a row";
      while (ctx_.measureText(foot).width > W - 12 && foot.length > 8)
        foot = foot.slice(0, -1);
      ctx_.fillText(foot, 6, L.swY + rows.length * L.rh + 10);
    }

    function draw() {
      const L = layout();
      drawGraph(cv.ctx, L);
      drawStrip();
    }

    function rowAt(my) {
      const L = layout();
      const i = Math.floor((my - L.swY + 1.5) / L.rh);
      return i >= 0 && i < provOrder.length ? provOrder[i].id : null;
    }
    cv.el.addEventListener("click", (e) => {
      const r = cv.el.getBoundingClientRect();
      const id = rowAt(e.clientY - r.top);
      if (id) {
        S.prov = id;
        refresh();
      }
    });
    cv.el.addEventListener("mousemove", (e) => {
      const r = cv.el.getBoundingClientRect();
      cv.el.style.cursor = rowAt(e.clientY - r.top) ? "pointer" : "default";
    });

    /* ---------- readout ---------- */
    const ro = document.createElement("div");
    ro.style.cssText = "margin-top:.55rem";
    el.appendChild(ro);

    function renderReadout() {
      const u = provById[S.prov];
      const res = resolveProv(u, S);
      const L = LEAF[res.leaf];
      const c = leafPalette()[L.cls];
      ro.innerHTML = "";
      const badge = document.createElement("span");
      badge.textContent = `${u.name.toUpperCase()} \u2192 ${L.hidden ? "" : `[${L.r}] `}${L.name.toUpperCase()}${res.odds ? ", " + res.odds : ""}`;
      badge.style.cssText = `display:inline-block;padding:.18rem .55rem;border:1.5px solid ${c};border-radius:3px;font:700 11px ui-monospace,monospace;color:${c};background:${withA(c, 0.12)};margin-bottom:.3rem`;
      ro.appendChild(badge);
      const bits = [];
      // the whole sum, so a reader can redo it: 99% of the provider's price
      // for the tokens in and out, plus the OCR fee where OCR ran
      const sum = (r) =>
        `0.99 × (${fmt(r.tok)} in × $${u.inn} + ${fmt(r.out)} out × $${u.out}) per million` +
        (r.fee ? ` + ${money(r.fee)} OCR fee (${fmt(r.fee / OCR_FEE)} pages)` : "") +
        ` ≈ ${money(r.cost)}`;
      // the file paths scale a measured request; page images follow the
      // formula, even where the provider looks at the pages (alibaba)
      const from = S.route === "images" ? "" : ` (scaled from the measured ${S.scan ? "scan" : "contract"})`;
      if (res.cost != null) bits.push(`bill: ${sum(res)}${from}`);
      else if (res.ifOk)
        bits.push(`bill: none on the ${res.odds} requests that timed out; one that goes through bills by the formula, ${sum(res.ifOk)}`);
      else if (L.hidden) bits.push("bill: unknown, this case was never sent");
      else bits.push("bill: none, the request fails before anything is billed");
      bits.push(`decided by: ${res.gate}`);
      bits.push(
        `provider: ${u.quant}, ${fmtCtx(u.ctx)} context, $${u.inn}/M in, $${u.out}/M out (roster of 2026-12-07)`,
      );
      bits.forEach((t) => {
        const p = document.createElement("div");
        p.style.cssText = "font:12px/1.5 ui-monospace,monospace;margin:.1rem 0";
        p.textContent = t;
        ro.appendChild(p);
      });
      const ul = document.createElement("ul");
      ul.style.cssText =
        "margin:.3rem 0 0;padding-left:1.1rem;font:12px/1.55 ui-monospace,monospace";
      res.why.forEach((w) => {
        const li = document.createElement("li");
        li.textContent = w;
        ul.appendChild(li);
      });
      ro.appendChild(ul);
    }

    /* ---------- wiring ---------- */
    function refresh() {
      const file = S.route === "file";
      [routeR, engR, scanR, sortR].forEach((r) => r.sync());
      syncPresets();
      [engR, scanR].forEach((r) => {
        r.wrap.style.opacity = file ? "1" : ".35";
        r.wrap.style.pointerEvents = file ? "auto" : "none";
      });
      fileOnlyHint.style.display = file ? "none" : "inline";
      [
        [pgR, true],
        [dpiR, true],
        [mbR, file],
        [flR, file],
      ].forEach(([r, on]) => {
        r.input.disabled = !on;
        r.row.style.opacity = on ? "1" : ".35";
      });
      if (cv.h !== cvHeight(cv.w)) cv.fit();
      draw();
      renderReadout();
    }
    cv.redraw = refresh;
    el.__lab = { S, provById };
    refresh();
    // The stylesheet reserves room so the page doesn't jump while the lab
    // loads. Once it has drawn, let it hug its content, so a short readout
    // (a refused request, say) doesn't leave a blank band under it.
    el.style.minHeight = "0";
  });
})();
