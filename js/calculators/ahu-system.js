/**
 * Full AHU System Process Calculator
 * Features:
 *   - Modular section checkboxes (Exhaust EA, ERW, Mixing Box RA, G4, F7/F9, Cooling Coil)
 *   - Live Psychrometric Process Chart (OA -> ERW -> MA -> CA -> SA) with enthalpy & RH grid
 *   - Architectural AHU Schematic with Room box, RA return loop, and TIC·HIC sensor link
 *   - Range sliders synced live with numeric inputs
 *   - Zero third-party branding (strictly AHU Calculator Suite)
 */

window.Calculators = window.Calculators || {};

window.Calculators.system = {
  id: "system",
  standard: "ASHRAE 90.1 · Fundamentals Ch.1",
  title: (lang) =>
    lang === "vi" ? "Tính toán tổng thể AHU (End-to-End Process)" : "Full AHU System Calculator",
  subtitle: (lang) =>
    lang === "vi"
      ? "Tích chọn từng khoang (Gió thải EA, ERW, Buồng trộn RA, Lọc G4/F7, Cooling Coil) — đồ thị nhiệt ẩm Psychrometric và sơ đồ nguyên lý cập nhật trực tiếp."
      : "Toggle each section (EA, ERW, RA Mixing, G4/F7 Filters, Cooling Coil) — live psychrometric chart and architectural schematic update immediately.",

  defaults: {
    hasExhaust: false,
    hasErw: false,
    hasMixing: true,
    hasFilterG4: true,
    hasFilterF7: true,
    hasCoil: true,
    hasPlate: false,
    hasHeatPipe: false,

    supplyFlow: 3000,    // L/s
    oaFlow: 900,         // L/s
    altitude: 0,
    oaDb: 36.0,
    oaWb: 28.0,
    raDb: 24.0,
    raRh: 50.0,
    erwEffS: 75,         // %
    erwEffL: 70,         // %
    offCoilDb: 13.0,     // °C
    offCoilRh: 92.0,     // %
    fanDp: 750,          // Pa
    fanEff: 65,          // %
    chwDeltaT: 5.0       // K
  },

  /**
   * Build crisp live SVG Psychrometric Process Chart (DB 5..42 °C, W 0..25 g/kg).
   * Plots constant-RH curves (10..100%), constant-enthalpy lines (h kJ/kg), and process arrows.
   */
  buildProcessChart(pts, flags, sys, lang, p) {
    const P = window.Psychro;
    const U = window.Units;
    const vi = lang === "vi";
    const tU = U.getUnit("temp", sys);
    const wU = U.getUnit("humRatio", sys);
    const hU = U.getUnit("enthalpy", sys);

    const Wpx = 780, Hpx = 318;
    const padL = 44, padR = 54, padT = 28, padB = 38;
    const xMin = 5, xMax = 42, yMin = 0, yMax = 25;
    const xOf = (t) => padL + ((t - xMin) / (xMax - xMin)) * (Wpx - padL - padR);
    const yOf = (wg) => Hpx - padB - ((wg - yMin) / (yMax - yMin)) * (Hpx - padT - padB);

    // Horizontal W gridlines + right axis ticks
    let grid = "";
    for (let w = 0; w <= 25; w += 5) {
      const y = yOf(w).toFixed(1);
      grid += `<line x1="${padL}" y1="${y}" x2="${Wpx - padR}" y2="${y}" stroke="#e2e8f0" stroke-width="0.9"/>`;
      grid += `<text x="${Wpx - padR + 8}" y="${(yOf(w) + 3.5).toFixed(1)}" font-size="9.5" font-weight="600" fill="#64748b">${w}</text>`;
    }
    // Vertical DB gridlines + bottom axis ticks
    for (let t = 5; t <= 40; t += 5) {
      const x = xOf(t).toFixed(1);
      grid += `<line x1="${x}" y1="${padT}" x2="${x}" y2="${Hpx - padB}" stroke="#e2e8f0" stroke-width="0.9"/>`;
      const dispT = sys === "IP" ? Math.round((t * 9) / 5 + 32) : t;
      grid += `<text x="${x}" y="${Hpx - padB + 16}" text-anchor="middle" font-size="9.5" font-weight="600" fill="#64748b">${dispT}</text>`;
    }

    // Slanted constant-enthalpy lines (h = 20..100 kJ/kg)
    let hLines = "";
    for (let h = 20; h <= 100; h += 10) {
      // Find saturation point at enthalpy h
      let lo = -10, hi = 45;
      for (let i = 0; i < 40; i++) {
        const mid = 0.5 * (lo + hi);
        if (P.enthalpy(mid, P.Ws(mid, p)) < h) lo = mid;
        else hi = mid;
      }
      const tSat = 0.5 * (lo + hi);
      const wSat = P.Ws(tSat, p) * 1000;
      const tEnd = Math.min(xMax, h / 1.006);
      const wEnd = Math.max(yMin, ((h - 1.006 * tEnd) / (2501 + 1.86 * tEnd)) * 1000);
      if (tSat >= xMin && tSat <= xMax && wSat <= yMax + 2) {
        const x1 = xOf(tSat).toFixed(1);
        const y1 = yOf(Math.min(wSat, yMax)).toFixed(1);
        const x2 = xOf(tEnd).toFixed(1);
        const y2 = yOf(wEnd).toFixed(1);
        hLines += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#cbd5e1" stroke-width="0.8" stroke-dasharray="3,3"/>`;
        if (wSat <= yMax - 0.5 && h >= 30 && h <= 80) {
          hLines += `<text x="${(xOf(tSat) - 6).toFixed(1)}" y="${(yOf(wSat) - 6).toFixed(1)}" text-anchor="end" font-size="8.5" font-weight="600" fill="#64748b">${h}</text>`;
        }
      }
    }

    // Constant RH curves (10%..100%)
    const rhLevels = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    const rhCurves = rhLevels
      .map((rh) => {
        let d = "";
        let started = false;
        let lastT = xMin, lastW = 0;
        for (let t = xMin; t <= xMax; t += 0.5) {
          const wg = P.WFromDbRh(t, rh, p) * 1000;
          if (wg > yMax) break;
          d += !started ? `M ${xOf(t).toFixed(1)} ${yOf(wg).toFixed(1)}` : ` L ${xOf(t).toFixed(1)} ${yOf(wg).toFixed(1)}`;
          started = true;
          lastT = t;
          lastW = wg;
        }
        const bold = rh === 100;
        let lbl = "";
        if ([20, 40, 60, 80, 100].includes(rh)) {
          lbl = `<text x="${xOf(lastT).toFixed(1)}" y="${(yOf(lastW) - 5).toFixed(1)}" text-anchor="${rh === 100 ? "middle" : "end"}" font-size="8.5" font-weight="${bold ? "800" : "600"}" fill="${bold ? "#0b5cad" : "#64748b"}">${rh}%</text>`;
        }
        return `<path d="${d}" fill="none" stroke="${bold ? "#0b5cad" : "#b8c7d9"}" stroke-width="${bold ? 2 : 0.9}" opacity="${bold ? 0.9 : 0.85}"/>${lbl}`;
      })
      .join("");

    // Helper for point coordinate
    const pt = (st) => ({
      x: xOf(Math.min(Math.max(st.db, xMin), xMax)),
      y: yOf(Math.min(Math.max(st.W * 1000, yMin), yMax))
    });

    const pOA = pt(pts.oa);
    const pERW = pt(pts.oaAfterErw);
    const pRA = pt(pts.ra);
    const pMA = pt(pts.ma);
    const pCA = pt(pts.offCoil);
    const pSA = pt(pts.sa);

    // Process paths
    let lines = "";
    if (flags.hasErw) {
      lines += `<line x1="${pOA.x.toFixed(1)}" y1="${pOA.y.toFixed(1)}" x2="${pERW.x.toFixed(1)}" y2="${pERW.y.toFixed(1)}" stroke="#d97706" stroke-width="2.2" stroke-dasharray="5,3" marker-end="url(#pc-arr-erw)"/>`;
    }
    if (flags.hasMixing) {
      const start = flags.hasErw ? pERW : pOA;
      lines += `<line x1="${start.x.toFixed(1)}" y1="${start.y.toFixed(1)}" x2="${pRA.x.toFixed(1)}" y2="${pRA.y.toFixed(1)}" stroke="#7c3aed" stroke-width="1.8" stroke-dasharray="5,4" opacity="0.85"/>`;
      lines += `<line x1="${pRA.x.toFixed(1)}" y1="${pRA.y.toFixed(1)}" x2="${pMA.x.toFixed(1)}" y2="${pMA.y.toFixed(1)}" stroke="#7c3aed" stroke-width="2" stroke-dasharray="4,3"/>`;
    }
    if (flags.hasCoil) {
      const cStart = flags.hasMixing ? pMA : (flags.hasErw ? pERW : pOA);
      lines += `<line x1="${cStart.x.toFixed(1)}" y1="${cStart.y.toFixed(1)}" x2="${pCA.x.toFixed(1)}" y2="${pCA.y.toFixed(1)}" stroke="#0b5cad" stroke-width="2.6" marker-end="url(#pc-arr-cool)"/>`;
    }
    // Fan heat segment (sensible horizontal right)
    lines += `<line x1="${pCA.x.toFixed(1)}" y1="${pCA.y.toFixed(1)}" x2="${pSA.x.toFixed(1)}" y2="${pSA.y.toFixed(1)}" stroke="#ea580c" stroke-width="2.2"/>`;

    // Helper for clean pill label box
    const pill = (pObj, text, bg, fg, stroke, dx = 0, dy = -16) => {
      const lx = Math.max(padL + 18, Math.min(Wpx - padR - 18, pObj.x + dx));
      const ly = Math.max(padT + 14, Math.min(Hpx - padB - 14, pObj.y + dy));
      const w = Math.max(30, text.length * 6.8 + 12);
      return `
        <g>
          <rect x="${(lx - w / 2).toFixed(1)}" y="${(ly - 10).toFixed(1)}" width="${w.toFixed(1)}" height="18" rx="5" fill="${bg}" stroke="${stroke}" stroke-width="1.2"/>
          <text x="${lx.toFixed(1)}" y="${(ly + 2.5).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="800" fill="${fg}">${text}</text>
        </g>`;
    };

    let dots = "";
    // OA
    dots += `<circle cx="${pOA.x.toFixed(1)}" cy="${pOA.y.toFixed(1)}" r="4.5" fill="#c2410c" stroke="#fff" stroke-width="1.5"/>`;
    dots += pill(pOA, "OA", "#fff2eb", "#c2410c", "#fb923c", -4, -18);
    // ERW out
    if (flags.hasErw) {
      dots += `<circle cx="${pERW.x.toFixed(1)}" cy="${pERW.y.toFixed(1)}" r="4" fill="#d97706" stroke="#fff" stroke-width="1.4"/>`;
      dots += pill(pERW, "ERW", "#fef3c7", "#b45309", "#f59e0b", 0, -18);
    }
    // RA & MA
    if (flags.hasMixing) {
      dots += `<circle cx="${pRA.x.toFixed(1)}" cy="${pRA.y.toFixed(1)}" r="4" fill="#7c3aed" stroke="#fff" stroke-width="1.4"/>`;
      dots += pill(pRA, "RA", "#f3e8ff", "#6d28d9", "#c084fc", 0, 19);
      dots += `<circle cx="${pMA.x.toFixed(1)}" cy="${pMA.y.toFixed(1)}" r="4.2" fill="#4338ca" stroke="#fff" stroke-width="1.4"/>`;
      dots += pill(pMA, "MA", "#eef2ff", "#3730a3", "#818cf8", 4, -17);
    }
    // CA (off coil)
    if (flags.hasCoil) {
      dots += `<circle cx="${pCA.x.toFixed(1)}" cy="${pCA.y.toFixed(1)}" r="4.5" fill="#0284c7" stroke="#fff" stroke-width="1.5"/>`;
      dots += pill(pCA, "CA", "#e0f2fe", "#0369a1", "#38bdf8", -10, -18);
    }
    // SA (final supply, highlighted ring)
    dots += `<circle cx="${pSA.x.toFixed(1)}" cy="${pSA.y.toFixed(1)}" r="7" fill="none" stroke="#0b5cad" stroke-width="1.5" opacity="0.45"/>`;
    dots += `<circle cx="${pSA.x.toFixed(1)}" cy="${pSA.y.toFixed(1)}" r="4.5" fill="#0b5cad" stroke="#fff" stroke-width="1.5"/>`;
    dots += pill(pSA, "SA", "#0b5cad", "#ffffff", "#0b5cad", 8, 21);

    const saSub = `${U.fmt(pts.sa.db, "temp", sys)} ${tU} · ${U.fmtNum(pts.sa.rh, 1)}% RH · ${U.fmt(pts.sa.W, "humRatio", sys, 2)} ${wU} · ${U.fmt(pts.sa.h, "enthalpy", sys, 1)} ${hU}`;

    return `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${vi ? "Đồ thị nhiệt ẩm · Psychrometric Chart" : "Psychrometric Process Chart"}</h2>
            <span class="card-subtitle"><strong>SA:</strong> ${saSub}</span>
          </div>
          <span class="card-subtitle">--- h (kJ/kg) · p = ${p.toFixed(2)} kPa</span>
        </div>
        <div class="diagram-wrap" style="padding:10px 12px 2px 12px; background:#ffffff;">
          <svg viewBox="0 0 ${Wpx} ${Hpx}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="AHU Psychrometric Process Chart">
            <defs>
              <marker id="pc-arr-cool" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L10 5L0 9z" fill="#0b5cad"/></marker>
              <marker id="pc-arr-erw" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto"><path d="M0 1L10 5L0 9z" fill="#d97706"/></marker>
            </defs>
            <rect x="${padL}" y="${padT}" width="${Wpx - padL - padR}" height="${Hpx - padT - padB}" fill="#fafcff" stroke="#cbd5e1" stroke-width="1"/>
            ${grid}
            ${hLines}
            ${rhCurves}
            ${lines}
            ${dots}
            <text x="${(padL + Wpx - padR) / 2}" y="${Hpx - 8}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#334155">
              ${vi ? "Nhiệt độ bầu khô DB" : "Dry-Bulb Temperature"} (${tU})
            </text>
            <text x="${Wpx - 10}" y="${padT - 8}" text-anchor="end" font-size="9.5" font-weight="700" fill="#475569">W (g/kg)</text>
          </svg>
        </div>
        <div class="psychro-legend">
          ${flags.hasErw ? `<span class="legend-item"><span class="legend-line dashed" style="border-color:#d97706;"></span>${vi ? "Thu hồi nhiệt ERW" : "ERW Recovery"}</span>` : ""}
          ${flags.hasMixing ? `<span class="legend-item"><span class="legend-line dashed" style="border-color:#7c3aed;"></span>${vi ? "Hòa trộn OA + RA" : "Mixing OA + RA"}</span>` : ""}
          ${flags.hasCoil ? `<span class="legend-item"><span class="legend-line" style="border-color:#0b5cad;"></span>${vi ? "Làm lạnh AHU" : "Cooling Coil"}</span>` : ""}
          <span class="legend-item"><span class="legend-line" style="border-color:#ea580c;"></span>${vi ? "Nhiệt quạt cấp" : "Fan Heat"}</span>
          <span style="margin-left:auto; font-size:0.72rem; color:var(--text-muted);">${vi ? "W theo kg khí khô" : "W per kg dry air"}</span>
        </div>
      </div>
    `;
  },

  compute(s, sys, lang) {
    const P = window.Psychro;
    const U = window.Units;
    const vi = lang === "vi";

    const hasExhaust = !!s.hasExhaust;
    const hasErw = hasExhaust && !!s.hasErw;
    const hasMixing = !!s.hasMixing;
    const hasFilterG4 = !!s.hasFilterG4;
    const hasFilterF7 = !!s.hasFilterF7;
    const hasCoil = !!s.hasCoil;

    const p = P.atmPressure(s.altitude);
    const oa = P.state(s.oaDb, s.oaWb, "wb", p);
    const ra = P.state(s.raDb, s.raRh, "rh", p);

    const oaFlow = hasMixing ? Math.min(Math.max(s.oaFlow, 0), s.supplyFlow) : s.supplyFlow;
    const raFlow = hasMixing ? Math.max(0, s.supplyFlow - oaFlow) : 0;

    // 1. Optional ERW
    const mO = oaFlow / 1000 / oa.v;
    const mRTotal = raFlow / 1000 / ra.v;
    let oaAfterErw = oa;
    let erwSavedKw = 0;
    if (hasErw && oaFlow > 0) {
      const epsS = Math.min(Math.max(s.erwEffS, 0), 100) / 100;
      const epsL = Math.min(Math.max(s.erwEffL, 0), 100) / 100;
      oaAfterErw = P.stateFromDbW(
        oa.db - epsS * (oa.db - ra.db),
        oa.W - epsL * (oa.W - ra.W),
        p
      );
      erwSavedKw = mO * (oa.h - oaAfterErw.h);
    }

    // 2. Mixing
    const mT = Math.max(mO + mRTotal, 1e-6);
    const ma = hasMixing
      ? P.stateFromHW((mO * oaAfterErw.h + mRTotal * ra.h) / mT, (mO * oaAfterErw.W + mRTotal * ra.W) / mT, p, true)
      : oaAfterErw;

    // 3. Cooling Coil
    let offCoil = ma;
    let condKgS = 0, qCoil = 0, qSens = 0, qLat = 0, shr = 1, chwLs = 0;
    if (hasCoil) {
      offCoil = P.state(s.offCoilDb, s.offCoilRh, "rh", p);
      condKgS = Math.max(0, mT * (ma.W - offCoil.W));
      qCoil = mT * (ma.h - offCoil.h) - condKgS * P.waterEnthalpy(offCoil.wb);
      qSens = mT * P.cp(offCoil.W) * (ma.db - offCoil.db);
      qLat = qCoil - qSens;
      shr = Math.abs(qCoil) > 1e-6 ? qSens / qCoil : 1;
      chwLs = s.chwDeltaT > 0 ? Math.abs(qCoil) / (4.186 * s.chwDeltaT) : 0;
    }

    // 4. Supply Fan Heat
    const fanEff = Math.min(Math.max(s.fanEff, 10), 95) / 100;
    const fanPowerKw = (s.supplyFlow / 1000) * s.fanDp / (1000 * fanEff);
    const sfp = s.supplyFlow > 0 ? (fanPowerKw * 1000) / s.supplyFlow : 0;
    const dTFan = fanPowerKw / (mT * P.cp(offCoil.W));
    const sa = P.stateFromDbW(offCoil.db + dTFan, offCoil.W, p);

    const pwU = U.getUnit("power", sys);
    const tU = U.getUnit("temp", sys);
    const fU = U.getUnit("flow", sys);
    const condU = U.getUnit("condensate", sys);
    const chwU = U.getUnit("waterFlow", sys);
    const condLh = condKgS * 3600;
    const oaPct = s.supplyFlow > 0 ? Math.round((oaFlow / s.supplyFlow) * 100) : 100;
    const raPct = 100 - oaPct;

    // Clean reference-style KPI strip
    const kpis = [
      {
        label: hasCoil ? (vi ? "Tổng tải lạnh" : "Total cooling load") : (vi ? "Làm lạnh" : "Cooling"),
        value: hasCoil ? `${U.fmt(qCoil, "power", sys)} ${pwU}` : (vi ? "Không lắp" : "None"),
        sub: hasCoil ? `${U.fmtNum(qCoil / 3.5168525, 2)} TR · SHR ${U.fmtNum(shr, 2)}` : (vi ? "Thông gió" : "Ventilation"),
        accent: "accent-blue",
        highlight: true
      },
      {
        label: vi ? "Gió cấp SA" : "Supply air (SA)",
        value: `${U.fmt(sa.db, "temp", sys)} ${tU}`,
        sub: `RH ${U.fmtNum(sa.rh, 1)}% · ${U.fmt(s.supplyFlow, "flow", sys)} ${fU}`,
        accent: "accent-teal"
      },
      {
        label: vi ? "Nước ngưng" : "Condensate",
        value: hasCoil ? `${U.fmt(condLh, "condensate", sys)} ${condU}` : "0.0",
        sub: hasCoil ? `CHW ${U.fmt(chwLs, "waterFlow", sys)} ${chwU}` : (vi ? "Không có coil" : "No coil"),
        accent: "accent-slate"
      },
      {
        label: hasErw ? (vi ? "Thu hồi ERW" : "ERW Saved") : (vi ? "Quạt cấp & SFP" : "Supply Fan & SFP"),
        value: hasErw ? `${U.fmt(erwSavedKw, "power", sys)} ${pwU}` : `${U.fmt(fanPowerKw, "power", sys)} ${pwU}`,
        sub: hasErw
          ? `${vi ? "Quạt" : "Fan"}: ${U.fmt(fanPowerKw, "power", sys, 1)} ${pwU}`
          : `SFP ${U.fmt(sfp, "sfp", sys)} ${U.getUnit("sfp", sys)}`
      }
    ];

    // Live Psychrometric Chart HTML (placed cleanly above schematic!)
    const extraChartHtml = this.buildProcessChart(
      { oa, oaAfterErw, ra, ma, offCoil, sa },
      { hasErw, hasMixing, hasCoil },
      sys,
      lang,
      p
    );

    // =========================================================================
    // Clean Architectural Schematic ("Sơ đồ nguyên lý") with Room & RA Loop
    // =========================================================================
    const activeTags = [
      hasExhaust ? "EA" : null,
      hasErw ? "ERW" : null,
      hasMixing ? "MIX" : "100% OA",
      hasFilterG4 ? "G4" : null,
      hasFilterF7 ? "F7" : null,
      hasCoil ? "COIL" : null,
      "FAN"
    ].filter(Boolean).join(" · ");

    const sections = [];
    if (hasExhaust) sections.push({ type: hasErw ? "erw" : "exhaust", w: hasErw ? 82 : 62 });
    if (hasFilterG4 || hasFilterF7) sections.push({ type: "filters", w: hasFilterG4 && hasFilterF7 ? 72 : 48 });
    if (hasCoil) sections.push({ type: "coil", w: 88 });
    sections.push({ type: "fan", w: 78 });

    const ahuX = 268;
    const ahuY = 104;
    const ahuH = 88;
    let cx = ahuX;
    const placed = sections.map((sec) => {
      const o = { ...sec, x: cx };
      cx += sec.w;
      return o;
    });
    const ahuRight = cx;
    const ahuW = ahuRight - ahuX;
    const roomX = ahuRight + 148;
    const roomW = 132;
    const svgW = roomX + roomW + 24;
    const svgH = 308;

    let secSvg = "";
    let topCtrlSvg = "";

    placed.forEach((sec, i) => {
      const mx = sec.x + sec.w / 2;
      if (i > 0) {
        secSvg += `<line x1="${sec.x}" y1="${ahuY}" x2="${sec.x}" y2="${ahuY + ahuH}" stroke="#cbd5e1" stroke-width="1"/>`;
      }
      if (sec.type === "erw") {
        secSvg += `
          <rect x="${mx - 12}" y="${ahuY + 12}" width="24" height="64" rx="3" fill="#e2e8f0" stroke="#0f766e" stroke-width="1.4"/>
          <line x1="${mx - 5}" y1="${ahuY + 12}" x2="${mx - 5}" y2="${ahuY + 76}" stroke="#475569" stroke-width="0.9"/>
          <line x1="${mx}" y1="${ahuY + 12}" x2="${mx}" y2="${ahuY + 76}" stroke="#475569" stroke-width="0.9"/>
          <line x1="${mx + 5}" y1="${ahuY + 12}" x2="${mx + 5}" y2="${ahuY + 76}" stroke="#475569" stroke-width="0.9"/>
          <text x="${mx}" y="${ahuY + ahuH + 15}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#0f766e">ERW</text>
        `;
        topCtrlSvg += `
          <path d="M ${mx} ${ahuY} L ${mx} 52" fill="none" stroke="#78716c" stroke-width="2" marker-end="url(#sch-arr-ea)"/>
          <rect x="${mx - 22}" y="28" width="44" height="18" rx="4" fill="#f5f5f4" stroke="#a8a29e"/>
          <text x="${mx}" y="40" text-anchor="middle" font-size="8.5" font-weight="800" fill="#57534e">EA</text>
        `;
      } else if (sec.type === "exhaust") {
        secSvg += `
          <path d="M ${mx} ${ahuY + 34} L ${mx} ${ahuY}" fill="none" stroke="#78716c" stroke-width="1.8"/>
          <text x="${mx}" y="${ahuY + ahuH + 15}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#57534e">EA</text>
        `;
        topCtrlSvg += `
          <path d="M ${mx} ${ahuY} L ${mx} 52" fill="none" stroke="#78716c" stroke-width="2" marker-end="url(#sch-arr-ea)"/>
          <rect x="${mx - 22}" y="28" width="44" height="18" rx="4" fill="#f5f5f4" stroke="#a8a29e"/>
          <text x="${mx}" y="40" text-anchor="middle" font-size="8.5" font-weight="800" fill="#57534e">EA</text>
        `;
      } else if (sec.type === "filters") {
        if (hasFilterG4 && hasFilterF7) {
          secSvg += `
            <polyline points="${mx - 14},${ahuY + 14} ${mx - 22},${ahuY + 26} ${mx - 14},${ahuY + 38} ${mx - 22},${ahuY + 50} ${mx - 14},${ahuY + 62} ${mx - 22},${ahuY + 74}" fill="none" stroke="#475569" stroke-width="1.5"/>
            <g fill="#f1f5f9" stroke="#334155" stroke-width="1.1">
              <path d="M ${mx + 2} ${ahuY + 16} L ${mx + 20} ${ahuY + 21} L ${mx + 20} ${ahuY + 28} L ${mx + 2} ${ahuY + 33} Z"/>
              <path d="M ${mx + 2} ${ahuY + 36} L ${mx + 20} ${ahuY + 41} L ${mx + 20} ${ahuY + 48} L ${mx + 2} ${ahuY + 53} Z"/>
              <path d="M ${mx + 2} ${ahuY + 56} L ${mx + 20} ${ahuY + 61} L ${mx + 20} ${ahuY + 68} L ${mx + 2} ${ahuY + 73} Z"/>
            </g>
            <text x="${mx}" y="${ahuY + ahuH + 15}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#64748b">G4+F7</text>
          `;
        } else {
          secSvg += `
            <polyline points="${mx + 4},${ahuY + 14} ${mx - 6},${ahuY + 26} ${mx + 4},${ahuY + 38} ${mx - 6},${ahuY + 50} ${mx + 4},${ahuY + 62} ${mx - 6},${ahuY + 74}" fill="none" stroke="#475569" stroke-width="1.6"/>
            <text x="${mx}" y="${ahuY + ahuH + 15}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#64748b">${hasFilterG4 ? "G4" : "F7"}</text>
          `;
        }
      } else if (sec.type === "coil") {
        secSvg += `
          <rect x="${mx - 18}" y="${ahuY + 12}" width="36" height="64" rx="2" fill="#e0f2fe" stroke="#0284c7" stroke-width="1.3"/>
          <path d="M ${mx - 10} ${ahuY + 20} L ${mx + 10} ${ahuY + 28} L ${mx - 10} ${ahuY + 36} L ${mx + 10} ${ahuY + 44} L ${mx - 10} ${ahuY + 52} L ${mx + 10} ${ahuY + 60} L ${mx - 10} ${ahuY + 68}" fill="none" stroke="#0b5cad" stroke-width="1.9" stroke-linejoin="round"/>
          <!-- Condensate drain tick centered cleanly inside coil column -->
          <line x1="${mx}" y1="${ahuY + 76}" x2="${mx}" y2="${ahuY + ahuH + 4}" stroke="#0284c7" stroke-width="1.6"/>
          <text x="${mx}" y="${ahuY + ahuH + 15}" text-anchor="middle" font-size="8.3" font-weight="700" fill="#0369a1">${U.fmt(condLh, "condensate", sys, 1)} ${condU}</text>
        `;
        // Top CHWS/CHWR valve + TIC·HIC sensor dashed control line to Room
        topCtrlSvg += `
          <line x1="${mx}" y1="${ahuY}" x2="${mx}" y2="70" stroke="#0b5cad" stroke-width="1.6"/>
          <polygon points="${mx - 6},76 ${mx},70 ${mx + 6},76" fill="#0b5cad"/>
          <rect x="${mx - 28}" y="42" width="56" height="20" rx="10" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.2"/>
          <text x="${mx}" y="55" text-anchor="middle" font-size="8.5" font-weight="800" fill="#475569">TIC · HIC</text>
          <path d="M ${mx + 28} 52 L ${roomX + roomW / 2} 52 L ${roomX + roomW / 2} ${ahuY - 8}" fill="none" stroke="#94a3b8" stroke-width="1.2" stroke-dasharray="4,3"/>
        `;
      } else if (sec.type === "fan") {
        secSvg += `
          <circle cx="${mx}" cy="${ahuY + 44}" r="22" fill="#e0f2fe" stroke="#0284c7" stroke-width="1.6"/>
          <circle cx="${mx}" cy="${ahuY + 44}" r="4" fill="#0b5cad"/>
          <path d="M ${mx} ${ahuY + 44} Q ${mx - 10} ${ahuY + 26} ${mx + 8} ${ahuY + 28} Q ${mx + 6} ${ahuY + 40} ${mx} ${ahuY + 44}" fill="#0b5cad"/>
          <path d="M ${mx} ${ahuY + 44} Q ${mx + 16} ${ahuY + 50} ${mx + 6} ${ahuY + 62} Q ${mx - 2} ${ahuY + 54} ${mx} ${ahuY + 44}" fill="#0b5cad"/>
          <path d="M ${mx} ${ahuY + 44} Q ${mx - 16} ${ahuY + 56} ${mx - 14} ${ahuY + 38} Q ${mx - 6} ${ahuY + 42} ${mx} ${ahuY + 44}" fill="#0b5cad"/>
          <text x="${mx}" y="${ahuY + ahuH + 15}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#0369a1">${U.fmt(fanPowerKw, "power", sys, 1)} ${pwU}</text>
        `;
      }
    });

    const ahuMidX = ahuX + ahuW / 2;
    const midY = ahuY + ahuH / 2; // 148
    const mixX = 180;
    const loopY = 266;

    const svgHtml = `
      <svg viewBox="0 0 ${svgW} ${svgH}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Clean Architectural AHU Schematic">
        <defs>
          <marker id="sch-arr-oa" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L10 5L0 9z" fill="#c2410c"/></marker>
          <marker id="sch-arr-ma" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L10 5L0 9z" fill="#475569"/></marker>
          <marker id="sch-arr-sa" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M0 1L10 5L0 9z" fill="#0b5cad"/></marker>
          <marker id="sch-arr-ra" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L10 5L0 9z" fill="#7c3aed"/></marker>
          <marker id="sch-arr-ea" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L10 5L0 9z" fill="#78716c"/></marker>
        </defs>

        <!-- Weather Louver OA Intake -->
        <rect x="20" y="${midY - 24}" width="22" height="48" rx="2" fill="#f8fafc" stroke="#64748b" stroke-width="1.4"/>
        <g stroke="#475569" stroke-width="1.5">
          <line x1="23" y1="${midY - 14}" x2="39" y2="${midY - 18}"/>
          <line x1="23" y1="${midY - 4}" x2="39" y2="${midY - 8}"/>
          <line x1="23" y1="${midY + 6}" x2="39" y2="${midY + 2}"/>
          <line x1="23" y1="${midY + 16}" x2="39" y2="${midY + 12}"/>
        </g>

        <!-- OA Duct Line + Pill + Inline Flow Input -->
        <line x1="42" y1="${midY}" x2="${hasMixing ? mixX - 6 : ahuX - 4}" y2="${midY}" stroke="#c2410c" stroke-width="2.4" marker-end="url(#sch-arr-oa)"/>
        <rect x="82" y="${midY - 28}" width="40" height="18" rx="5" fill="#fff2eb" stroke="#fdba74" stroke-width="1.2"/>
        <text x="102" y="${midY - 16}" text-anchor="middle" font-size="9" font-weight="800" fill="#c2410c">OA</text>
        <text x="102" y="${midY + 17}" text-anchor="middle" font-size="10" font-weight="700" fill="#9a3412">${U.fmt(oa.db, "temp", sys)} ${tU}</text>
        <foreignObject x="58" y="${midY + 23}" width="88" height="26">
          <div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml">
            <input type="number" step="50" min="0" data-svg-field="oaFlow" data-unit="flow" value="${Math.round(U.toDisplay(oaFlow, "flow", sys))}" ${!hasMixing ? "disabled" : ""} />
            <span>${fU}</span>
          </div>
        </foreignObject>

        ${
          hasMixing
            ? `
          <!-- Mixing node & MA line (widened for crisp separation) -->
          <circle cx="${mixX}" cy="${midY}" r="5" fill="#ffffff" stroke="#475569" stroke-width="1.8"/>
          <line x1="${mixX + 5}" y1="${midY}" x2="${ahuX - 3}" y2="${midY}" stroke="#475569" stroke-width="1.8" marker-end="url(#sch-arr-ma)"/>
          <rect x="${mixX + 20}" y="${midY - 28}" width="38" height="18" rx="5" fill="#eef2ff" stroke="#c7d2fe" stroke-width="1.2"/>
          <text x="${mixX + 39}" y="${midY - 16}" text-anchor="middle" font-size="9" font-weight="800" fill="#4338ca">MA</text>
          <text x="${mixX + 39}" y="${midY + 16}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#475569">${U.fmt(ma.db, "temp", sys)} ${tU}</text>

          <!-- Return Air (RA) dashed loop from Room back to mixing node (generous clearance below AHU labels) -->
          <path d="M ${roomX + roomW / 2} ${ahuY + ahuH + 8} L ${roomX + roomW / 2} ${loopY} L ${mixX} ${loopY} L ${mixX} ${midY + 8}" fill="none" stroke="#7c3aed" stroke-width="1.8" stroke-dasharray="6,4" marker-end="url(#sch-arr-ra)"/>
          <rect x="${ahuMidX - 66}" y="${loopY - 12}" width="132" height="22" rx="6" fill="#f3e8ff" stroke="#d8b4fe" stroke-width="1.2"/>
          <text x="${ahuMidX}" y="${loopY + 3}" text-anchor="middle" font-size="9.5" font-weight="800" fill="#6d28d9">
            RA · ${U.fmt(raFlow, "flow", sys)} ${fU} (${raPct}%)
          </text>
        `
            : ""
        }

        <!-- Clean Light-Framed AHU Casing -->
        <rect x="${ahuX}" y="${ahuY}" width="${ahuW}" height="${ahuH}" rx="4" fill="#fafcff" stroke="#475569" stroke-width="1.6"/>
        ${topCtrlSvg}
        ${secSvg}

        <!-- AHU Summary Caption cleanly between component labels and RA loop -->
        <text x="${ahuMidX}" y="${ahuY + ahuH + 34}" text-anchor="middle" font-size="10" font-weight="800" fill="#0b5cad">
          AHU · ${hasCoil ? `${U.fmt(qCoil, "power", sys, 1)} ${pwU}` : `${U.fmt(fanPowerKw, "power", sys, 1)} ${pwU}`}
        </text>
        ${hasCoil ? `<text x="${ahuMidX}" y="${ahuY + ahuH + 47}" text-anchor="middle" font-size="9" font-weight="600" fill="#64748b">CA ${U.fmt(offCoil.db, "temp", sys)} ${tU} · ${U.fmtNum(offCoil.rh, 0)}% RH</text>` : ""}

        <!-- Supply Air (SA) Duct Line + Pill + Inline Flow Input -->
        <line x1="${ahuRight}" y1="${midY}" x2="${roomX - 4}" y2="${midY}" stroke="#0b5cad" stroke-width="2.6" marker-end="url(#sch-arr-sa)"/>
        <rect x="${ahuRight + 48}" y="${midY - 28}" width="40" height="18" rx="5" fill="#0b5cad"/>
        <text x="${ahuRight + 68}" y="${midY - 16}" text-anchor="middle" font-size="9" font-weight="800" fill="#ffffff">SA</text>
        <text x="${ahuRight + 68}" y="${midY + 17}" text-anchor="middle" font-size="10" font-weight="800" fill="#0b5cad">${U.fmt(sa.db, "temp", sys)} ${tU}</text>
        <foreignObject x="${ahuRight + 22}" y="${midY + 23}" width="94" height="26">
          <div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml">
            <input type="number" step="100" min="1" data-svg-field="supplyFlow" data-unit="flow" value="${Math.round(U.toDisplay(s.supplyFlow, "flow", sys))}" />
            <span>${fU}</span>
          </div>
        </foreignObject>

        <!-- Conditioned Room Block (Phòng) -->
        <rect x="${roomX}" y="${ahuY - 8}" width="${roomW}" height="${ahuH + 16}" rx="6" fill="#f8fafc" stroke="#334155" stroke-width="1.8"/>
        <!-- Ceiling diffuser symbol -->
        <line x1="${roomX + 18}" y1="${ahuY + 8}" x2="${roomX + roomW - 18}" y2="${ahuY + 8}" stroke="#64748b" stroke-width="1.2"/>
        <polygon points="${roomX + roomW / 2 - 14},${ahuY + 8} ${roomX + roomW / 2 + 14},${ahuY + 8} ${roomX + roomW / 2 + 20},${ahuY + 16} ${roomX + roomW / 2 - 20},${ahuY + 16}" fill="#e0f2fe" stroke="#0284c7" stroke-width="1"/>
        <text x="${roomX + roomW / 2}" y="${midY - 8}" text-anchor="middle" font-size="10" font-weight="700" fill="#475569">${vi ? "Phòng" : "Room"}</text>
        <text x="${roomX + roomW / 2}" y="${midY + 10}" text-anchor="middle" font-size="14" font-weight="800" fill="#0f172a">${U.fmt(ra.db, "temp", sys)} ${tU}</text>
        <text x="${roomX + roomW / 2}" y="${midY + 26}" text-anchor="middle" font-size="10" font-weight="600" fill="#475569">${U.fmtNum(ra.rh, 1)}% RH</text>
        <text x="${roomX + roomW / 2}" y="${midY + 42}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#94a3b8">TE · HE</text>

        <!-- Footer caption -->
        <text x="${svgW / 2}" y="${svgH - 10}" text-anchor="middle" font-size="9.5" fill="#64748b">
          ${vi ? "Gió ngoài" : "OA"} ${U.fmt(oaFlow, "flow", sys)} ${fU} (${oaPct}%) · ${hasMixing ? `${vi ? "Gió hồi" : "RA"} ${U.fmt(raFlow, "flow", sys)} ${fU} (${raPct}%) · ` : ""}${vi ? "Cấp vào phòng" : "Supply"} ${U.fmt(sa.db, "temp", sys)} ${tU} · ${U.fmtNum(sa.rh, 1)}% RH
        </text>
      </svg>
    `;

    // Working steps
    const working = [];
    if (hasErw) {
      working.push({
        label: "ERW",
        expr: `OA ${oa.db.toFixed(1)}°C → ${oaAfterErw.db.toFixed(2)}°C, W ${(oaAfterErw.W * 1000).toFixed(2)} g/kg, Q_saved = ${erwSavedKw.toFixed(2)} kW`
      });
    }
    if (hasMixing) {
      working.push({
        label: vi ? "Buồng trộn (MA)" : "Mixing box (MA)",
        expr: `OA ${oaPct}% + RA ${raPct}% → t_m = ${ma.db.toFixed(2)} °C, W_m = ${(ma.W * 1000).toFixed(2)} g/kg, h_m = ${ma.h.toFixed(2)} kJ/kg`
      });
    }
    if (hasCoil) {
      working.push({
        label: "Cooling Coil (CA)",
        expr: `Q_total = ${qCoil.toFixed(2)} kW (Q_s = ${qSens.toFixed(2)}, Q_L = ${qLat.toFixed(2)} kW);  SHR = ${shr.toFixed(3)};  CHW = ${chwLs.toFixed(2)} L/s;  ${vi ? "Nước ngưng" : "Cond."} = ${condLh.toFixed(1)} L/h`
      });
    }
    working.push({
      label: vi ? "Quạt cấp (SA)" : "Supply fan (SA)",
      expr: `P_fan = ${(s.supplyFlow / 1000).toFixed(2)} × ${s.fanDp} / (1000 × ${fanEff.toFixed(2)}) = ${fanPowerKw.toFixed(2)} kW;  ΔT_fan = +${dTFan.toFixed(2)} K → t_SA = ${sa.db.toFixed(2)} °C`
    });

    // Color-coded states table
    const stCols = [`<span class="state-tag oa">OA</span>${vi ? "Gió ngoài" : "Outdoor"}`];
    const stList = [oa];
    if (hasErw) { stCols.push(`<span class="state-tag erw">ERW</span>${vi ? "Sau ERW" : "After ERW"}`); stList.push(oaAfterErw); }
    if (hasMixing) {
      stCols.push(`<span class="state-tag ra">RA</span>${vi ? "Gió hồi" : "Return"}`);
      stCols.push(`<span class="state-tag ma">MA</span>${vi ? "Hòa trộn" : "Mixed"}`);
      stList.push(ra, ma);
    }
    if (hasCoil) { stCols.push(`<span class="state-tag ca">CA</span>${vi ? "Ra dàn" : "Off Coil"}`); stList.push(offCoil); }
    stCols.push(`<span class="state-tag sa">SA</span>${vi ? "Gió cấp" : "Supply"}`);
    stList.push(sa);

    return {
      kpis,
      extraChartHtml,
      modeBadge: {
        cls: hasCoil ? "summer" : "neutral",
        text: `${hasMixing ? "AHU" : "FAHU 100% OA"} · ${activeTags}`
      },
      warnings: [],
      statesTable: { columns: stCols, states: stList },
      working,
      svgHtml,
      method: vi
        ? "Chuỗi xử lý không khí mô-đun theo ASHRAE Fundamentals Ch.1 (Hyland–Wexler): chỉ tính các khoang đang được bật (ERW, Hòa trộn OA+RA, Cooling Coil, Quạt cấp draw-through)."
        : "Modular AHU process chain per ASHRAE Fundamentals Ch.1 (Hyland–Wexler): computes only enabled sections (ERW, OA+RA mixing, Cooling Coil, draw-through supply fan heat).",
      assumptions: vi
        ? ["Quạt bố trí kiểu draw-through (sau coil).", "Bỏ qua tổn thất nhiệt qua vỏ AHU và ống gió.", "ERW yêu cầu bật Gió thải (EA)."]
        : ["Draw-through supply fan arrangement.", "Negligible casing and duct heat gains.", "ERW requires Exhaust Air (EA) enabled."],
      csvRows: [
        ["Calculator", "Full AHU System"],
        ["Config", activeTags],
        ["Supply flow", U.toDisplay(s.supplyFlow, "flow", sys).toFixed(0), fU],
        ["OA flow", U.toDisplay(oaFlow, "flow", sys).toFixed(0), fU],
        ["ERW saved", U.toDisplay(erwSavedKw, "power", sys).toFixed(2), pwU],
        ["Cooling coil load", U.toDisplay(qCoil, "power", sys).toFixed(2), pwU],
        ["Fan power", U.toDisplay(fanPowerKw, "power", sys).toFixed(2), pwU],
        ["SFP", U.toDisplay(sfp, "sfp", sys).toFixed(2), U.getUnit("sfp", sys)]
      ]
    };
  },

  renderInputs(s, sys, lang) {
    const U = window.Units;
    const vi = lang === "vi";
    const tU = U.getUnit("temp", sys);
    const fU = U.getUnit("flow", sys);

    const chip = (field, label, checked, disabled = false) => `
      <label class="check-chip ${checked ? "checked" : ""} ${disabled ? "disabled" : ""}">
        <input type="checkbox" data-field="${field}" ${checked ? "checked" : ""} ${disabled ? "disabled" : ""} />
        <span>${label}</span>
      </label>`;

    return `
      <div class="input-section">
        <div class="section-heading">${vi ? "Thành phần hiển thị trên sơ đồ" : "AHU Components"}</div>
        <div class="component-checks">
          ${chip("hasExhaust", vi ? "Gió thải (EA)" : "Exhaust (EA)", s.hasExhaust)}
          ${chip("hasErw", vi ? "Bánh xe ERW" : "ERW Wheel", s.hasExhaust && s.hasErw, !s.hasExhaust)}
          ${chip("hasMixing", vi ? "Buồng trộn (RA)" : "Mixing (RA)", s.hasMixing)}
          ${chip("hasCoil", "Cooling Coil", s.hasCoil)}
          ${chip("hasFilterG4", vi ? "Lọc thô G4" : "Filter G4", s.hasFilterG4)}
          ${chip("hasFilterF7", vi ? "Lọc túi F7/F9" : "Bag F7/F9", s.hasFilterF7)}
          ${chip("hasPlate", vi ? "Trao đổi tấm (PHE)" : "Plate HX (PHE)", s.hasPlate)}
          ${chip("hasHeatPipe", "Heat Pipe (WAHX)", s.hasHeatPipe)}
        </div>
        <p class="hidden-note">${vi ? "Chỉ những tab tương ứng với thành phần được tích chọn mới hiển thị trên thanh menu." : "Only tabs for ticked components appear in the top navigation bar."}</p>
      </div>

      <div class="input-section">
        <div class="section-heading">${vi ? "Lưu lượng gió" : "Airflow"}</div>
        <div class="form-grid form-grid-1">
          <div class="field">
            <label for="f-supplyFlow">${vi ? "Tổng gió cấp (SA)" : "Supply airflow"}</label>
            <div class="input-wrap"><input id="f-supplyFlow" type="number" step="100" data-field="supplyFlow" data-unit="flow" value="${Math.round(U.toDisplay(s.supplyFlow, "flow", sys))}" /><span class="input-unit">${fU}</span></div>
            <input type="range" class="input-slider" min="${Math.round(U.toDisplay(500, "flow", sys))}" max="${Math.round(U.toDisplay(15000, "flow", sys))}" step="100" data-field="supplyFlow" data-unit="flow" value="${Math.round(U.toDisplay(s.supplyFlow, "flow", sys))}" />
          </div>
          <div class="field">
            <label for="f-oaFlow">${vi ? "Gió tươi (OA)" : "Outdoor air (OA)"}</label>
            <div class="input-wrap"><input id="f-oaFlow" type="number" step="50" data-field="oaFlow" data-unit="flow" value="${Math.round(U.toDisplay(s.hasMixing ? s.oaFlow : s.supplyFlow, "flow", sys))}" ${!s.hasMixing ? "disabled" : ""} /><span class="input-unit">${fU}</span></div>
            ${s.hasMixing ? `<input type="range" class="input-slider teal" min="0" max="${Math.round(U.toDisplay(s.supplyFlow, "flow", sys))}" step="50" data-field="oaFlow" data-unit="flow" value="${Math.round(U.toDisplay(s.oaFlow, "flow", sys))}" />` : ""}
          </div>
        </div>
      </div>

      <div class="input-section">
        <div class="section-heading">${vi ? "Điều kiện không khí" : "Air Conditions"}</div>
        <div class="form-grid">
          <div class="field"><label for="f-oaDb"><span class="state-tag oa" style="min-width:26px;padding:1px 4px;margin-right:3px;">OA</span>DB</label><div class="input-wrap"><input id="f-oaDb" type="number" step="0.1" data-field="oaDb" data-unit="temp" value="${U.toDisplay(s.oaDb, "temp", sys).toFixed(1)}" /><span class="input-unit">${tU}</span></div></div>
          <div class="field"><label for="f-oaWb">WB</label><div class="input-wrap"><input id="f-oaWb" type="number" step="0.1" data-field="oaWb" data-unit="temp" value="${U.toDisplay(s.oaWb, "temp", sys).toFixed(1)}" /><span class="input-unit">${tU}</span></div></div>
          ${
            s.hasMixing || (s.hasExhaust && s.hasErw)
              ? `<div class="field"><label for="f-raDb"><span class="state-tag ra" style="min-width:26px;padding:1px 4px;margin-right:3px;">RA</span>DB</label><div class="input-wrap"><input id="f-raDb" type="number" step="0.1" data-field="raDb" data-unit="temp" value="${U.toDisplay(s.raDb, "temp", sys).toFixed(1)}" /><span class="input-unit">${tU}</span></div></div>
                 <div class="field"><label for="f-raRh">RH</label><div class="input-wrap"><input id="f-raRh" type="number" step="1" data-field="raRh" data-unit="none" value="${s.raRh}" /><span class="input-unit">%</span></div></div>`
              : ""
          }
        </div>
      </div>

      ${
        s.hasCoil
          ? `<div class="input-section">
               <div class="section-heading"><span><span class="state-tag ca" style="min-width:26px;padding:1px 4px;">CA</span>${vi ? "Gió ra dàn lạnh (Off-coil)" : "Off-Coil Condition"}</span></div>
               <div class="form-grid">
                 <div class="field">
                   <label for="f-offCoilDb">T off-coil</label>
                   <div class="input-wrap"><input id="f-offCoilDb" type="number" step="0.5" data-field="offCoilDb" data-unit="temp" value="${U.toDisplay(s.offCoilDb, "temp", sys).toFixed(1)}" /><span class="input-unit">${tU}</span></div>
                   <input type="range" class="input-slider" min="${Math.round(U.toDisplay(8, "temp", sys))}" max="${Math.round(U.toDisplay(22, "temp", sys))}" step="0.5" data-field="offCoilDb" data-unit="temp" value="${U.toDisplay(s.offCoilDb, "temp", sys).toFixed(1)}" />
                 </div>
                 <div class="field">
                   <label for="f-offCoilRh">RH</label>
                   <div class="input-wrap"><input id="f-offCoilRh" type="number" step="1" data-field="offCoilRh" data-unit="none" value="${s.offCoilRh}" /><span class="input-unit">%</span></div>
                   <input type="range" class="input-slider teal" min="70" max="100" step="1" data-field="offCoilRh" data-unit="none" value="${s.offCoilRh}" />
                 </div>
               </div>
             </div>`
          : ""
      }

      <button type="button" class="details-toggle" data-toggle-details>
        <span>${vi ? "Thông số chi tiết quạt" : "More details (fan"}${s.hasErw && s.hasExhaust ? " & ERW" : ""})</span>
        <span>▾</span>
      </button>
      <div class="details-panel">
        <div class="input-section">
          <div class="form-grid">
            ${
              s.hasExhaust && s.hasErw
                ? `<div class="field"><label for="f-erwEffS">ERW εs</label><div class="input-wrap"><input id="f-erwEffS" type="number" step="1" data-field="erwEffS" data-unit="none" value="${s.erwEffS}" /><span class="input-unit">%</span></div></div>
                   <div class="field"><label for="f-erwEffL">ERW εL</label><div class="input-wrap"><input id="f-erwEffL" type="number" step="1" data-field="erwEffL" data-unit="none" value="${s.erwEffL}" /><span class="input-unit">%</span></div></div>`
                : ""
            }
            <div class="field"><label for="f-fanDp">${vi ? "Cột áp quạt" : "Fan ΔP"}</label><div class="input-wrap"><input id="f-fanDp" type="number" step="25" data-field="fanDp" data-unit="pressurePa" value="${Math.round(U.toDisplay(s.fanDp, "pressurePa", sys))}" /><span class="input-unit">${U.getUnit("pressurePa", sys)}</span></div></div>
            <div class="field"><label for="f-fanEff">${vi ? "Hiệu suất tổng quạt" : "Fan total eff."}</label><div class="input-wrap"><input id="f-fanEff" type="number" step="1" min="20" max="90" data-field="fanEff" data-unit="none" value="${s.fanEff}" /><span class="input-unit">%</span></div></div>
          </div>
        </div>
      </div>
    `;
  },

  renderQuickBar(s, lang) {
    const vi = lang === "vi";
    const items = [
      { field: "hasExhaust", label: vi ? "Gió thải (EA)" : "Exhaust (EA)", checked: !!s.hasExhaust, disabled: false },
      { field: "hasErw", label: vi ? "Bánh xe ERW" : "ERW Wheel", checked: !!(s.hasExhaust && s.hasErw), disabled: !s.hasExhaust },
      { field: "hasMixing", label: vi ? "Buồng trộn (RA)" : "Mixing (RA)", checked: !!s.hasMixing, disabled: false },
      { field: "hasCoil", label: "Cooling Coil", checked: !!s.hasCoil, disabled: false },
      { field: "hasFilterG4", label: vi ? "Lọc G4" : "Filter G4", checked: !!s.hasFilterG4, disabled: false },
      { field: "hasFilterF7", label: vi ? "Lọc F7/F9" : "Bag F7/F9", checked: !!s.hasFilterF7, disabled: false },
      { field: "hasPlate", label: "PHE", checked: !!s.hasPlate, disabled: false },
      { field: "hasHeatPipe", label: "Heat Pipe", checked: !!s.hasHeatPipe, disabled: false }
    ];
    return `
      <span class="quick-bar-label">${vi ? "Khoang AHU:" : "Sections:"}</span>
      ${items
        .map(
          (it) => `<button type="button" class="quick-chip ${it.checked ? "active" : ""}" data-quick-toggle="${it.field}" ${it.disabled ? "disabled" : ""} aria-pressed="${it.checked}">
            <span class="dot"></span>${it.label}
          </button>`
        )
        .join("")}
    `;
  },

  handleSpecialAction() { return false; },
  onFieldChange(field, s) {
    if (field === "hasExhaust" && !s.hasExhaust) s.hasErw = false;
    else if (field === "hasErw" && s.hasErw) s.hasExhaust = true;
  }
};
