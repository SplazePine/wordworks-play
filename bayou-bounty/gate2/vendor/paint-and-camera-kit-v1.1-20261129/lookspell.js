// ===== lookspell.js 0.1-proposed (lookspell-20261120): Lookspell, the Wizard's finishing pass (post on the finished frame).
// From the Dimillian Exercise pick ("Lookspell": bloom, exposure, light grade). All opt-in: empty text = apply() never
// touches the canvas (returns null). No getImageData / putImageData; canvas composites only; never calls Math.random.
//   exposure E          scale the frame by E (0.25..4). E > 1 adds the frame to itself ('lighter'), E < 1 multiplies grey.
//   bloom T K [R]       bright pass: per channel max(0, x - T) (T 0..1 of white) on a 1/4-size copy, blurred R px
//                       (default 12), added back K times ('lighter', 0 < K <= 4). Nothing above T = nothing added
//                       (a scene with no bright/emissive pixels stays byte-identical).
//   glow T K [R]        emissive bloom: the emitters in apply(ctx, S, { emit: [{img, x, y, w, h}] }) (screen px, top-left)
//                       at their own unlit colour, bright-passed above T at 1/2 size, blurred R px (default 10), gain K (0..16]. Repeatable
//                       (a tight core + a wide halo).
//                       An emitter's k (0..1, default 1) scales its own glow (0.1).
//                       Only what glows blooms (flames), not a bright floor. No emitters = nothing added.
//   ui X Y W H          screen rect masked out of the bloom source (UI never haloes). Repeatable. Best practice: draw UI
//                       after apply(); `ui` covers UI that is already on the frame.
//   shoulder T S        highlight roll-off: per channel above T (0..1) only (1 - S) of the excess is kept (0 < S <= 1)
//   contrast C          ctx.filter contrast(C) on the whole frame (0.5..2); costs one full-frame filter pass.
// Order: exposure, shoulder, bloom, glow, contrast. ST.LOOKSPELL = { parse, create, version }.
// Paint & Camera Kit v0.1.1-proposed copy: registers ST.LOOKSPELL only (never ST.LOOK). Drawing unchanged.
// 0.1.1 (Tier 1, Fri Nov 20 2026): registers ST.LOOKSPELL; ST.LOOK only when free. Lookcheck owns ST.LOOK (0.1 clobbered
//   ST.LOOK.check when both were on one page, Lookcheck first). Drawing unchanged.
(function (root) {
  "use strict";
  function parse(text) {
    const S = { errors: [], ui: [], bytes: (text || "").length };
    String(text || "").split(/\n/).forEach((raw, li) => {
      const t = raw.replace(/#.*$/, "").trim().split(/\s+/).filter(Boolean);
      if (!t.length) return;
      const err = m => S.errors.push("line " + (li + 1) + ": " + m);
      const n = i => +t[i];
      switch (t[0]) {
        case "exposure": { const e = n(1); if (!(e >= 0.25 && e <= 4)) err("exposure wants E (0.25..4)"); else S.exposure = e; break; }
        case "bloom": { const T = n(1), K = n(2), R = t[3] != null ? n(3) : 12; if (!(T >= 0 && T < 1) || !(K > 0 && K <= 4) || !(R >= 0 && R <= 64)) err("bloom wants T (0..1) K (0..4] [R 0..64]"); else S.bloom = { t: T, k: K, r: R }; break; }
        case "glow": { const T = n(1), K = n(2), R = t[3] != null ? n(3) : 10; if (!(T >= 0 && T < 1) || !(K > 0 && K <= 16) || !(R >= 0 && R <= 64)) err("glow wants T (0..1) K (0..16] [R 0..64]"); else (S.glow = S.glow || []).push({ t: T, k: K, r: R }); break; }
        case "ui": { const r = [n(1), n(2), n(3), n(4)]; if (r.some(v => !isFinite(v)) || r[2] <= 0 || r[3] <= 0) err("ui wants X Y W H"); else S.ui.push(r); break; }
        case "shoulder": { const T = n(1), Sv = n(2); if (!(T > 0 && T < 1) || !(Sv > 0 && Sv <= 1)) err("shoulder wants T (0..1) S (0..1]"); else S.shoulder = { t: T, s: Sv }; break; }
        case "contrast": { const c = n(1); if (!(c >= 0.5 && c <= 2)) err("contrast wants C (0.5..2)"); else S.contrast = c; break; }
        default: err("unknown word " + t[0]);
      }
    });
    S.on = S.exposure != null && S.exposure !== 1 || !!S.bloom || !!S.glow || !!S.shoulder || S.contrast != null && S.contrast !== 1;
    return S;
  }
  function create() {
    const cv = () => document.createElement("canvas");
    let snap = null, sA = null, sB = null, sC = null, sE = null, hA = null, hB = null, hC = null;
    const fit = (c, w, h) => { if (!c) c = cv(); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } return c; };
    const look = { stats: null };
    // bright pass (x - min(x, T)), ui mask, blur, add K times: shared by bloom and glow
    function brightAdd(ctx, src, Bc, Cc, T, K, R, sc, ui, ox, oy) {
      const qw = src.width, qh = src.height, gb = Bc.getContext("2d"), gc = Cc.getContext("2d"), v = Math.round(255 * T);
      gb.globalCompositeOperation = "copy"; gb.drawImage(src, 0, 0);
      gb.globalCompositeOperation = "darken"; gb.fillStyle = "rgb(" + v + "," + v + "," + v + ")"; gb.fillRect(0, 0, qw, qh);
      gb.globalCompositeOperation = "difference"; gb.drawImage(src, 0, 0);
      gb.globalCompositeOperation = "source-over"; gb.fillStyle = "#000";
      for (let i = 0; i < ui.length; i++) { const u = ui[i]; const x0 = Math.floor((u[0] - ox) / sc) - 1, y0 = Math.floor((u[1] - oy) / sc) - 1; gb.fillRect(x0, y0, Math.ceil((u[0] + u[2] - ox) / sc) + 1 - x0, Math.ceil((u[1] + u[3] - oy) / sc) + 1 - y0); }
      gc.globalCompositeOperation = "copy"; gc.filter = R > 0 ? "blur(" + (R / sc).toFixed(2) + "px)" : "none"; gc.drawImage(Bc, 0, 0); gc.filter = "none";
      // gain K at the small size (cheap): Cc = Cc x K ('lighter' copies), then one upscaled add
      if (K !== 1) {
        gb.globalCompositeOperation = "copy"; gb.drawImage(Cc, 0, 0);
        if (K < 1) { gc.globalCompositeOperation = "copy"; gc.globalAlpha = K; gc.drawImage(Bc, 0, 0); gc.globalAlpha = 1; }
        else { gc.globalCompositeOperation = "lighter"; let k = K - 1; while (k > 1e-6) { gc.globalAlpha = Math.min(1, k); gc.drawImage(Bc, 0, 0); k -= 1; } gc.globalAlpha = 1; }
      }
      ctx.globalCompositeOperation = "lighter"; ctx.imageSmoothingEnabled = true; ctx.globalAlpha = 1;
      ctx.drawImage(Cc, 0, 0, qw, qh, ox, oy, qw * sc, qh * sc);
    }
    look.apply = (ctx, S, opt) => {
      if (!S || !S.on) return null;
      const c = ctx.canvas, w = c.width, h = c.height, st = {};
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.filter = "none";
      const E = S.exposure;
      if (E != null && E !== 1) {
        if (E > 1) {
          snap = fit(snap, w, h); const sg = snap.getContext("2d"); sg.globalCompositeOperation = "copy"; sg.drawImage(c, 0, 0);
          ctx.globalCompositeOperation = "lighter"; let r = E - 1;
          while (r > 1e-6) { ctx.globalAlpha = Math.min(1, r); ctx.drawImage(snap, 0, 0); r -= 1; }
          ctx.globalAlpha = 1;
        } else { const v = Math.round(255 * E); ctx.globalCompositeOperation = "multiply"; ctx.fillStyle = "rgb(" + v + "," + v + "," + v + ")"; ctx.fillRect(0, 0, w, h); }
        st.exposure = E;
      }
      if (S.shoulder) {
        // out = min(x, T) + (1 - S) * (x - min(x, T)): m = darken(x, T); e = |x - m|; frame = m, then e added at alpha 1 - S
        snap = fit(snap, w, h); sE = fit(sE, w, h); const sg = snap.getContext("2d"), eg = sE.getContext("2d"), v = Math.round(255 * S.shoulder.t);
        sg.globalCompositeOperation = "copy"; sg.drawImage(c, 0, 0);
        ctx.globalCompositeOperation = "darken"; ctx.fillStyle = "rgb(" + v + "," + v + "," + v + ")"; ctx.fillRect(0, 0, w, h);
        eg.globalCompositeOperation = "copy"; eg.drawImage(c, 0, 0); eg.globalCompositeOperation = "difference"; eg.drawImage(snap, 0, 0);
        if (S.shoulder.s < 1) { ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = 1 - S.shoulder.s; ctx.drawImage(sE, 0, 0); ctx.globalAlpha = 1; }
        st.shoulder = S.shoulder;
      }
      if (S.bloom) {
        const B = S.bloom, qw = Math.max(1, Math.ceil(w / 4)), qh = Math.max(1, Math.ceil(h / 4));
        sA = fit(sA, qw, qh); sB = fit(sB, qw, qh); sC = fit(sC, qw, qh);
        const ga = sA.getContext("2d"); ga.globalCompositeOperation = "copy"; ga.imageSmoothingEnabled = true; if (ga.imageSmoothingQuality) ga.imageSmoothingQuality = "high";
        ga.drawImage(c, 0, 0, w, h, 0, 0, qw, qh);
        brightAdd(ctx, sA, sB, sC, B.t, B.k, B.r, 4, S.ui, 0, 0); st.bloom = B;
      }
      if (S.glow) {
        // only the emitters' box (+ 3 x the widest blur) is processed, at 1/2 size
        const em = ((opt && opt.emit) || []).filter(e => e && e.img), rmax = Math.max.apply(null, S.glow.map(q => q.r).concat([0])), mg = Math.ceil(3 * rmax) + 4;
        let x0 = w, y0 = h, x1 = 0, y1 = 0;
        for (let i = 0; i < em.length; i++) { const e = em[i]; x0 = Math.min(x0, e.x - mg); y0 = Math.min(y0, e.y - mg); x1 = Math.max(x1, e.x + e.w + mg); y1 = Math.max(y1, e.y + e.h + mg); }
        x0 = Math.max(0, Math.floor(x0 / 2) * 2); y0 = Math.max(0, Math.floor(y0 / 2) * 2); x1 = Math.min(w, Math.ceil(x1)); y1 = Math.min(h, Math.ceil(y1));
        if (em.length && x1 > x0 && y1 > y0) {
          const hw = Math.max(1, Math.ceil((x1 - x0) / 2)), hh = Math.max(1, Math.ceil((y1 - y0) / 2));
          hA = fit(hA, hw, hh); hB = fit(hB, hw, hh); hC = fit(hC, hw, hh);
          const ha = hA.getContext("2d"); ha.setTransform(1, 0, 0, 1, 0, 0); ha.globalCompositeOperation = "source-over"; ha.fillStyle = "#000"; ha.fillRect(0, 0, hw, hh);
          ha.imageSmoothingEnabled = true; if (ha.imageSmoothingQuality) ha.imageSmoothingQuality = "high";
          for (let i = 0; i < em.length; i++) { const e = em[i]; ha.globalAlpha = e.k != null ? Math.max(0, Math.min(1, e.k)) : 1; ha.drawImage(e.img, (e.x - x0) / 2, (e.y - y0) / 2, e.w / 2, e.h / 2); }
          ha.globalAlpha = 1;
          for (let gi = 0; gi < S.glow.length; gi++) { const Gw = S.glow[gi]; brightAdd(ctx, hA, hB, hC, Gw.t, Gw.k, Gw.r, 2, S.ui, x0, y0); }
        }
        st.glow = { passes: S.glow.length, emitters: em.length, box: [x0, y0, x1, y1] };
      }
      if (S.contrast != null && S.contrast !== 1) {
        snap = fit(snap, w, h); const sg = snap.getContext("2d"); sg.globalCompositeOperation = "copy"; sg.drawImage(c, 0, 0);
        ctx.globalCompositeOperation = "copy"; ctx.filter = "contrast(" + S.contrast + ")"; ctx.drawImage(snap, 0, 0); ctx.filter = "none";
        st.contrast = S.contrast;
      }
      ctx.restore(); look.stats = st; return st;
    };
    return look;
  }
  const api = { parse, create, version: "0.1.1" };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else { root.ST = root.ST || {}; root.ST.LOOKSPELL = api; /* kit v1.1 (P12): never claims ST.LOOK (Lookcheck owns it) */ }
})(typeof self !== "undefined" ? self : globalThis);
