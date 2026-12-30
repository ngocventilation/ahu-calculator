/**
 * Full AHU System Process Calculator (Modular Cutaway Schematic)
 * Users can tick/untick individual AHU sections (Exhaust EA, ERW, Mixing Box RA,
 * Pre-Filter G4, Bag Filter F7/F9, Cooling Coil). Unticked sections are omitted
 * from both the thermodynamics and the SVG schematic, and the casing compacts cleanly.
 */

window.Calculators = window.Calculators || {};

window.Calculators.system = {
  id: "system",
  standard: "ASHRAE 90.1 · Fundamentals Ch.1",
  title: (lang) =>
    lang === "vi" ? "Tính toán tổng thể AHU (End-to-End Process)" : "Full AHU System Calculator",
  subtitle: (lang) =>
    lang === "vi"
      ? "Tích chọn từng khoang thành phần (Gió thải EA, ERW, Buồng trộn RA, Lọc G4/F7, Cooling Coil) — sơ đồ mặt cắt và phép tính tự động cập nhật."
      : "Toggle each AHU section (Exhaust EA, ERW, Mixing Box RA, G4/F7 Filters, Cooling Coil) — both schematic and calculations update dynamically.",

  defaults: {
    // Modular component checkboxes
    hasExhaust: false,   // Gió thải (EA)
    hasErw: false,       // Bánh xe thu hồi nhiệt (ERW — requires EA)
    hasMixing: true,     // Buồng trộn gió hồi (RA)
    hasFilterG4: true,   // Lọc thô G4
    hasFilterF7: true,   // Lọc tinh túi F7/F9
    hasCoil: true,       // Cooling Coil (dàn lạnh)

    // Design parameters
    supplyFlow: 3000,    // L/s total supply
    oaFlow: 900,         // L/s outdoor air
    altitude: 0,
    oaDb: 36.0,
    oaWb: 28.0,
    raDb: 24.0,
    raRh: 50.0,
    erwEffS: 75,         // %
    erwEffL: 70,         // %
    offCoilDb: 13.0,     // °C
    offCoilRh: 92.0,     // %
    fanDp: 750,          // Pa total static pressure
    fanEff: 65,          // % total efficiency (fan + motor + VFD)
    chwDeltaT: 5.0       // K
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

    // If no mixing box, this is a 100% Outdoor Air AHU (FAHU / DOAS)
    const oaFlow = hasMixing ? Math.min(Math.max(s.oaFlow, 0), s.supplyFlow) : s.supplyFlow;
    const raFlow = hasMixing ? Math.max(0, s.supplyFlow - oaFlow) : 0;

    // 1. Optional ERW on OA branch (only when both EA and ERW are enabled)
    const mO = oaFlow / 1000 / oa.v;
    const mRTotal = raFlow / 1000 / ra.v;
    let oaAfterErw = oa;
    let erwSavedKw = 0;

    if (hasErw && oaFlow > 0) {
      const epsS = Math.min(Math.max(s.erwEffS, 0), 100) / 100;
      const epsL = Math.min(Math.max(s.erwEffL, 0), 100) / 100;
      const tErw = oa.db - epsS * (oa.db - ra.db);
      const wErw = oa.W - epsL * (oa.W - ra.W);
      oaAfterErw = P.stateFromDbW(tErw, wErw, p);
      erwSavedKw = mO * (oa.h - oaAfterErw.h);
    }

    // 2. Mixing Box (or 100% OA pass-through)
    const mT = Math.max(mO + mRTotal, 1e-6);
    const ma = hasMixing
      ? P.stateFromHW((mO * oaAfterErw.h + mRTotal * ra.h) / mT, (mO * oaAfterErw.W + mRTotal * ra.W) / mT, p, true)
      : oaAfterErw;

    // 3. Optional Cooling Coil
    let offCoil = ma;
    let condKgS = 0;
    let qCoil = 0;
    let qSens = 0;
    let qLat = 0;
    let shr = 1;
    let chwLs = 0;

    if (hasCoil) {
      offCoil = P.state(s.offCoilDb, s.offCoilRh, "rh", p);
      condKgS = Math.max(0, mT * (ma.W - offCoil.W));
      qCoil = mT * (ma.h - offCoil.h) - condKgS * P.waterEnthalpy(offCoil.wb);
      qSens = mT * P.cp(offCoil.W) * (ma.db - offCoil.db);
      qLat = qCoil - qSens;
      shr = Math.abs(qCoil) > 1e-6 ? qSens / qCoil : 1;
      chwLs = s.chwDeltaT > 0 ? Math.abs(qCoil) / (4.186 * s.chwDeltaT) : 0;
    }

    // 4. Supply Fan Power & Draw-through Fan Heat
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
    const wU = U.getUnit("humRatio", sys);
    const hU = U.getUnit("enthalpy", sys);
    const condLh = condKgS * 3600;
    const oaPct = s.supplyFlow > 0 ? Math.round((oaFlow / s.supplyFlow) * 100) : 100;
    const raPct = 100 - oaPct;

    // KPI Cards
    const kpis = [
      {
        label: hasCoil
          ? (vi ? "Tổng tải Cooling Coil" : "Total cooling coil load")
          : (vi ? "Trạng thái Cooling Coil" : "Cooling coil"),
        value: hasCoil ? `${U.fmt(qCoil, "power", sys)} ${pwU}` : (vi ? "Không lắp" : "None"),
        sub: hasCoil
          ? `${U.fmtNum(qCoil / 3.5168525, 2)} TR · SHR ${U.fmtNum(shr, 2)}`
          : (vi ? "AHU thông gió / lọc khí" : "Ventilation only"),
        highlight: true
      },
      {
        label: vi ? "Năng lượng thu hồi ERW" : "ERW energy saved",
        value: hasErw ? `${U.fmt(erwSavedKw, "power", sys)} ${pwU}` : (vi ? "Không lắp" : "None"),
        sub: hasErw
          ? `${vi ? "Giảm" : "Saved"} ${U.fmtNum(erwSavedKw / 3.5168525, 2)} TR`
          : hasExhaust
            ? (vi ? "Có gió thải EA (không ERW)" : "EA present (no ERW)")
            : (vi ? "Không gió thải / ERW" : "No EA / ERW")
      },
      {
        label: vi ? "Công suất quạt cấp & SFP" : "Supply fan power & SFP",
        value: `${U.fmt(fanPowerKw, "power", sys)} ${pwU}`,
        sub: `SFP = ${U.fmt(sfp, "sfp", sys)} ${U.getUnit("sfp", sys)} (ΔT +${U.fmt(dTFan, "deltaT", sys)} ${U.getUnit("deltaT", sys)})`
      },
      {
        label: vi ? "Gió cấp vào phòng (SA)" : "Final supply air (SA)",
        value: `${U.fmt(sa.db, "temp", sys)} ${tU}`,
        sub: hasCoil
          ? `RH ${U.fmtNum(sa.rh, 1)}% · CHW ${U.fmt(chwLs, "waterFlow", sys)} ${chwU}`
          : `RH ${U.fmtNum(sa.rh, 1)}% · ${U.fmt(s.supplyFlow, "flow", sys)} ${fU}`
      }
    ];

    // Working Steps
    const working = [];
    if (hasErw) {
      working.push({
        label: "1. ERW",
        expr: `OA ${oa.db.toFixed(1)}°C → ${oaAfterErw.db.toFixed(2)}°C, W ${(oaAfterErw.W * 1000).toFixed(2)} g/kg, Q_saved = ${erwSavedKw.toFixed(2)} kW`
      });
    }
    if (hasMixing) {
      working.push({
        label: vi ? "Buồng trộn (MA)" : "Mixing box",
        expr: `OA ${oaPct}% + RA ${raPct}% → t_m = ${ma.db.toFixed(2)} °C, W_m = ${(ma.W * 1000).toFixed(2)} g/kg, h_m = ${ma.h.toFixed(2)} kJ/kg`
      });
    } else {
      working.push({
        label: vi ? "100% gió tươi (FAHU)" : "100% Outdoor Air",
        expr: `OA = SA = ${U.fmt(s.supplyFlow, "flow", sys)} ${fU} (${vi ? "không có buồng trộn RA" : "no RA mixing"})`
      });
    }
    if (hasCoil) {
      working.push({
        label: "Cooling Coil",
        expr: `Q_total = ${qCoil.toFixed(2)} kW (Q_s = ${qSens.toFixed(2)}, Q_L = ${qLat.toFixed(2)} kW);  CHW = ${chwLs.toFixed(2)} L/s;  ${vi ? "Nước ngưng" : "Cond."} = ${condLh.toFixed(1)} L/h`
      });
    }
    working.push({
      label: vi ? "Quạt cấp (Draw-through)" : "Supply fan heat",
      expr: `P_fan = ${(s.supplyFlow / 1000).toFixed(2)} × ${s.fanDp} / (1000 × ${fanEff.toFixed(2)}) = ${fanPowerKw.toFixed(2)} kW;  ΔT_fan = +${dTFan.toFixed(2)} K → t_SA = ${sa.db.toFixed(2)} °C`
    });

    // Dynamic States Table
    const stCols = ["OA"];
    const stList = [oa];
    if (hasErw) { stCols.push("After ERW"); stList.push(oaAfterErw); }
    if (hasMixing) { stCols.push("RA", "MA (Mixed)"); stList.push(ra, ma); }
    if (hasCoil) { stCols.push("Off Coil"); stList.push(offCoil); }
    stCols.push("SA (Final)");
    stList.push(sa);

    // =========================================================================
    // Dynamic Modular Cutaway SVG Builder
    // =========================================================================
    const leftPad = 114; // OA rain hood & duct occupies x: 14..114
    const rightDuctW = 132; // flexible collar + SA duct + label
    const casingTop = 136;
    const casingH = 184;
    const innerTop = casingTop + 12; // 148
    const innerH = casingH - 24;     // 160
    const airMidY = 230;

    // Build ordered section list
    const sections = [];
    if (hasExhaust) {
      sections.push({ type: hasErw ? "erw" : "exhaust", w: hasErw ? 148 : 96 });
    }
    if (hasMixing) {
      sections.push({ type: "mixing", w: 142 });
    }
    if (hasFilterG4 || hasFilterF7) {
      sections.push({ type: "filters", w: hasFilterG4 && hasFilterF7 ? 116 : 68 });
    }
    if (hasCoil) {
      sections.push({ type: "coil", w: 152 });
    }
    sections.push({ type: "fan", w: 150 });

    let curX = leftPad + 12; // start inside left double-skin wall
    const placed = sections.map((sec) => {
      const pSec = { ...sec, x: curX };
      curX += sec.w;
      return pSec;
    });
    const casingRight = curX + 12;
    const casingW = casingRight - leftPad;
    const svgW = casingRight + rightDuctW;
    const svgH = 438;

    // Build internal SVG fragments & joint dividers
    let jointsSvg = "";
    let internalsSvg = "";
    let topDuctsSvg = "";
    let drainSvg = "";
    let arrowSvg = "";

    placed.forEach((sec, idx) => {
      const cx = sec.x + sec.w / 2;
      if (idx > 0) {
        jointsSvg += `<line x1="${sec.x}" y1="${innerTop}" x2="${sec.x}" y2="${innerTop + innerH}" stroke="#94a3b8" stroke-width="1" stroke-dasharray="4,3"/>`;
      }

      if (sec.type === "erw") {
        // Upper EA exhaust duct
        const dx = cx - 38;
        topDuctsSvg += `
          <rect x="${dx}" y="70" width="76" height="66" fill="#f5f5f4" stroke="#78716c" stroke-width="1.4"/>
          <line x1="${dx - 10}" y1="70" x2="${dx + 86}" y2="70" stroke="#57534e" stroke-width="2"/>
          <g stroke="#57534e" stroke-width="2">
            <line x1="${dx + 10}" y1="88" x2="${dx + 66}" y2="96"/>
            <line x1="${dx + 10}" y1="100" x2="${dx + 66}" y2="108"/>
          </g>
          <text x="${cx}" y="60" text-anchor="middle" font-size="10" font-weight="800" fill="#57534e">EA ${vi ? "THẢI" : "EXHAUST"}</text>
        `;
        internalsSvg += `
          <text x="${cx}" y="${innerTop + 13}" text-anchor="middle" font-size="8.5" font-weight="800" fill="#475569" letter-spacing="0.04em">ERW / ${vi ? "THU HỒI" : "RECOVERY"}</text>
          <!-- Horizontal deck split OA / EA -->
          <rect x="${sec.x}" y="200" width="${sec.w}" height="4" fill="#64748b"/>
          <!-- Active Rotary Wheel -->
          <rect x="${cx - 19}" y="164" width="38" height="128" rx="4" fill="url(#ahu-rotor)" stroke="#0f172a" stroke-width="1.5"/>
          <g stroke="#334155" stroke-width="0.9">
            <line x1="${cx - 12}" y1="164" x2="${cx - 12}" y2="292"/>
            <line x1="${cx - 6}" y1="164" x2="${cx - 6}" y2="292"/>
            <line x1="${cx}" y1="164" x2="${cx}" y2="292"/>
            <line x1="${cx + 6}" y1="164" x2="${cx + 6}" y2="292"/>
            <line x1="${cx + 12}" y1="164" x2="${cx + 12}" y2="292"/>
          </g>
          <circle cx="${cx}" cy="202" r="5" fill="#0b5cad" stroke="#fff" stroke-width="1.2"/>
          <path d="M ${cx - 14} 238 C ${cx - 14} 248 ${cx + 14} 248 ${cx + 14} 238" fill="none" stroke="#0b5cad" stroke-width="1.6" stroke-dasharray="3,2"/>
          <rect x="${cx + 22}" y="192" width="16" height="16" rx="2" fill="#334155"/>
          <line x1="${cx}" y1="202" x2="${cx + 22}" y2="200" stroke="#1e293b" stroke-width="1.4"/>
          <rect x="${cx - 52}" y="276" width="104" height="20" rx="10" fill="#0369a1"/>
          <text x="${cx}" y="289" text-anchor="middle" font-size="9.5" font-weight="700" fill="#fff">
            -${U.fmt(erwSavedKw, "power", sys, 1)} ${pwU} (${s.erwEffS}%)
          </text>
          <path d="M ${sec.x + sec.w - 18} 178 L ${cx} 178 L ${cx} 118" fill="none" stroke="#78716c" stroke-width="2" marker-end="url(#ahu-arr-ea)"/>
        `;
        arrowSvg += `<path d="M ${cx + 22} ${airMidY} L ${sec.x + sec.w + 18} ${airMidY}" fill="none" stroke="#d97706" stroke-width="2.4" marker-end="url(#ahu-arr-erw)"/>`;
      } else if (sec.type === "exhaust") {
        // Standalone EA exhaust / relief duct without ERW
        const dx = cx - 34;
        topDuctsSvg += `
          <rect x="${dx}" y="70" width="68" height="66" fill="#f5f5f4" stroke="#78716c" stroke-width="1.4"/>
          <line x1="${dx - 10}" y1="70" x2="${dx + 78}" y2="70" stroke="#57534e" stroke-width="2"/>
          <g stroke="#57534e" stroke-width="2">
            <line x1="${dx + 10}" y1="88" x2="${dx + 58}" y2="96"/>
            <line x1="${dx + 10}" y1="100" x2="${dx + 58}" y2="108"/>
          </g>
          <text x="${cx}" y="60" text-anchor="middle" font-size="10" font-weight="800" fill="#57534e">EA ${vi ? "THẢI" : "EXHAUST"}</text>
        `;
        internalsSvg += `
          <text x="${cx}" y="${innerTop + 13}" text-anchor="middle" font-size="8.5" font-weight="800" fill="#475569">${vi ? "THẢI GIÓ EA" : "EXHAUST"}</text>
          <path d="M ${cx} 195 L ${cx} 118" fill="none" stroke="#78716c" stroke-width="2.2" marker-end="url(#ahu-arr-ea)"/>
          <rect x="${sec.x + 12}" y="200" width="${sec.w - 24}" height="4" fill="#94a3b8"/>
        `;
        arrowSvg += `<path d="M ${sec.x + 10} ${airMidY} L ${sec.x + sec.w + 18} ${airMidY}" fill="none" stroke="#c2410c" stroke-width="2.4" marker-end="url(#ahu-arr-oa)"/>`;
      } else if (sec.type === "mixing") {
        const dx = cx - 55;
        topDuctsSvg += `
          <rect x="${dx}" y="70" width="110" height="66" fill="#ecfdf9" stroke="#14b8a6" stroke-width="1.4"/>
          <line x1="${dx - 10}" y1="70" x2="${dx + 120}" y2="70" stroke="#0f766e" stroke-width="2"/>
          <g stroke="#0f766e" stroke-width="2">
            <line x1="${dx + 14}" y1="90" x2="${dx + 96}" y2="98"/>
            <line x1="${dx + 14}" y1="102" x2="${dx + 96}" y2="110"/>
            <line x1="${dx + 14}" y1="114" x2="${dx + 96}" y2="122"/>
          </g>
          <rect x="${dx + 100}" y="96" width="14" height="16" rx="2" fill="#0f766e"/>
          <rect x="${dx - 2}" y="32" width="114" height="32" rx="5" fill="#ecfdf9" stroke="#14b8a6" stroke-width="1.2"/>
          <text x="${cx}" y="46" text-anchor="middle" font-size="9.5" font-weight="800" fill="#0f766e">RA ${U.fmt(ra.db, "temp", sys)} ${tU} · ${U.fmtNum(ra.rh, 0)}%</text>
          <text x="${cx}" y="58" text-anchor="middle" font-size="8.5" font-weight="600" fill="#115e59">${U.fmt(raFlow, "flow", sys)} ${fU} (${raPct}%)</text>
        `;
        internalsSvg += `
          <text x="${cx}" y="${innerTop + 13}" text-anchor="middle" font-size="8.5" font-weight="800" fill="#475569" letter-spacing="0.04em">${vi ? "BUỒNG TRỘN" : "MIXING BOX"}</text>
          <path d="M ${cx} 76 L ${cx} 192" fill="none" stroke="#0f766e" stroke-width="2.5" marker-end="url(#ahu-arr-ra)"/>
          <circle cx="${cx}" cy="${airMidY}" r="19" fill="#eef2ff" stroke="#6366f1" stroke-width="1.6" stroke-dasharray="5,3"/>
          <text x="${cx}" y="${airMidY + 3}" text-anchor="middle" font-size="9.5" font-weight="800" fill="#3730a3">MIX</text>
          <text x="${cx}" y="270" text-anchor="middle" font-size="9" font-weight="700" fill="#4338ca">OA ${oaPct}% / RA ${raPct}%</text>
        `;
        arrowSvg += `<path d="M ${cx + 22} ${airMidY} L ${sec.x + sec.w + 14} ${airMidY}" fill="none" stroke="#4f46e5" stroke-width="2.4" marker-end="url(#ahu-arr-ma)"/>`;
      } else if (sec.type === "filters") {
        let lbl = hasFilterG4 && hasFilterF7 ? (vi ? "LỌC G4 + F7" : "FILTERS G4/F7") : hasFilterG4 ? (vi ? "LỌC G4" : "FILTER G4") : (vi ? "LỌC TÚI F7" : "BAG F7/F9");
        internalsSvg += `<text x="${cx}" y="${innerTop + 13}" text-anchor="middle" font-size="8.5" font-weight="800" fill="#475569" letter-spacing="0.04em">${lbl}</text>`;
        let fx = sec.x + 16;
        if (hasFilterG4) {
          internalsSvg += `
            <rect x="${fx}" y="170" width="16" height="120" fill="#f8fafc" stroke="#475569" stroke-width="1.4"/>
            <polyline points="${fx + 2},176 ${fx + 14},184 ${fx + 2},192 ${fx + 14},200 ${fx + 2},208 ${fx + 14},216 ${fx + 2},224 ${fx + 14},232 ${fx + 2},240 ${fx + 14},248 ${fx + 2},256 ${fx + 14},264 ${fx + 2},272 ${fx + 14},280 ${fx + 2},286" fill="none" stroke="#334155" stroke-width="1.3"/>
            <text x="${fx + 8}" y="302" text-anchor="middle" font-size="8" font-weight="700" fill="#475569">G4</text>
          `;
          fx += 34;
        }
        if (hasFilterF7) {
          internalsSvg += `
            <circle cx="${fx - 6}" cy="178" r="7" fill="#fff" stroke="#334155" stroke-width="1.2"/>
            <line x1="${fx - 6}" y1="178" x2="${fx - 3}" y2="174" stroke="#dc2626" stroke-width="1.3"/>
            <rect x="${fx}" y="170" width="8" height="120" fill="#475569"/>
            <g fill="#f1f5f9" stroke="#334155" stroke-width="1.2">
              <path d="M ${fx + 8} 174 L ${fx + 44} 180 L ${fx + 44} 190 L ${fx + 8} 196 Z"/>
              <path d="M ${fx + 8} 198 L ${fx + 44} 204 L ${fx + 44} 214 L ${fx + 8} 220 Z"/>
              <path d="M ${fx + 8} 222 L ${fx + 44} 228 L ${fx + 44} 238 L ${fx + 8} 244 Z"/>
              <path d="M ${fx + 8} 246 L ${fx + 44} 252 L ${fx + 44} 262 L ${fx + 8} 268 Z"/>
              <path d="M ${fx + 8} 270 L ${fx + 44} 276 L ${fx + 44} 284 L ${fx + 8} 288 Z"/>
            </g>
            <text x="${fx + 26}" y="302" text-anchor="middle" font-size="8" font-weight="700" fill="#475569">F7/F9</text>
          `;
        }
        arrowSvg += `<path d="M ${sec.x + sec.w - 6} ${airMidY} L ${sec.x + sec.w + 20} ${airMidY}" fill="none" stroke="#4f46e5" stroke-width="2.2" marker-end="url(#ahu-arr-ma)"/>`;
      } else if (sec.type === "coil") {
        const bx = cx - 38;
        internalsSvg += `
          <text x="${cx}" y="${innerTop + 13}" text-anchor="middle" font-size="8.5" font-weight="800" fill="#475569" letter-spacing="0.04em">COOLING COIL</text>
          <rect x="${bx}" y="170" width="68" height="114" rx="2" fill="url(#ahu-coil-fin)" stroke="#1e40af" stroke-width="1.6"/>
          <g stroke="#60a5fa" stroke-width="0.9">
            <line x1="${bx + 10}" y1="170" x2="${bx + 10}" y2="284"/>
            <line x1="${bx + 20}" y1="170" x2="${bx + 20}" y2="284"/>
            <line x1="${bx + 30}" y1="170" x2="${bx + 30}" y2="284"/>
            <line x1="${bx + 40}" y1="170" x2="${bx + 40}" y2="284"/>
            <line x1="${bx + 50}" y1="170" x2="${bx + 50}" y2="284"/>
            <line x1="${bx + 60}" y1="170" x2="${bx + 60}" y2="284"/>
          </g>
          <g stroke="#b45309" stroke-width="2" fill="none">
            <circle cx="${bx + 14}" cy="184" r="3" fill="#fff"/>
            <circle cx="${bx + 34}" cy="184" r="3" fill="#fff"/>
            <circle cx="${bx + 54}" cy="184" r="3" fill="#fff"/>
            <circle cx="${bx + 14}" cy="208" r="3" fill="#fff"/>
            <circle cx="${bx + 34}" cy="208" r="3" fill="#fff"/>
            <circle cx="${bx + 54}" cy="208" r="3" fill="#fff"/>
            <circle cx="${bx + 14}" cy="232" r="3" fill="#fff"/>
            <circle cx="${bx + 34}" cy="232" r="3" fill="#fff"/>
            <circle cx="${bx + 54}" cy="232" r="3" fill="#fff"/>
            <circle cx="${bx + 14}" cy="256" r="3" fill="#fff"/>
            <circle cx="${bx + 34}" cy="256" r="3" fill="#fff"/>
            <circle cx="${bx + 54}" cy="256" r="3" fill="#fff"/>
          </g>
          <!-- Droplet eliminator -->
          <g stroke="#475569" stroke-width="1.5" fill="none">
            <path d="M ${bx + 76} 174 L ${bx + 81} 188 L ${bx + 76} 202 L ${bx + 81} 216 L ${bx + 76} 230 L ${bx + 81} 244 L ${bx + 76} 258 L ${bx + 81} 272 L ${bx + 76} 282"/>
            <path d="M ${bx + 84} 174 L ${bx + 89} 188 L ${bx + 84} 202 L ${bx + 89} 216 L ${bx + 84} 230 L ${bx + 89} 244 L ${bx + 84} 258 L ${bx + 89} 272 L ${bx + 84} 282"/>
          </g>
          <!-- Condensate drain pan -->
          <polygon points="${bx - 8},286 ${bx + 94},286 ${bx + 88},300 ${bx - 2},300" fill="#dbeafe" stroke="#1e40af" stroke-width="1.4"/>
        `;
        // Top piping & capacity pill cleanly ABOVE the casing top border
        topDuctsSvg += `
          <path d="M ${bx + 18} 170 L ${bx + 18} 68 L ${bx - 24} 68" fill="none" stroke="#1d4ed8" stroke-width="3" marker-end="url(#ahu-arr-chws)"/>
          <path d="M ${bx + 50} 170 L ${bx + 50} 86 L ${bx + 100} 86" fill="none" stroke="#dc2626" stroke-width="3" marker-end="url(#ahu-arr-chwr)"/>
          <polygon points="${bx + 68},80 ${bx + 78},86 ${bx + 68},92" fill="#dc2626"/>
          <polygon points="${bx + 88},80 ${bx + 78},86 ${bx + 88},92" fill="#dc2626"/>
          <line x1="${bx + 78}" y1="86" x2="${bx + 78}" y2="70" stroke="#1e293b" stroke-width="1.4"/>
          <rect x="${bx + 71}" y="60" width="14" height="10" rx="2" fill="#334155"/>
          <text x="${bx - 28}" y="72" text-anchor="end" font-size="9.5" font-weight="800" fill="#1d4ed8">CHWS</text>
          <text x="${bx + 106}" y="90" font-size="9.5" font-weight="800" fill="#dc2626">CHWR (${U.fmt(chwLs, "waterFlow", sys)} ${chwU})</text>
          <rect x="${cx - 56}" y="106" width="112" height="22" rx="11" fill="#1d4ed8" stroke="#fff" stroke-width="1.5"/>
          <text x="${cx}" y="120" text-anchor="middle" font-size="9.5" font-weight="700" fill="#fff">
            ${U.fmt(qCoil, "power", sys, 1)} ${pwU} · SHR ${U.fmtNum(shr, 2)}
          </text>
        `;
        drainSvg = `
          <path d="M ${cx} 300 L ${cx} 354 C ${cx} 366 ${cx + 18} 366 ${cx + 18} 354 L ${cx + 18} 348 L ${cx + 46} 348" fill="none" stroke="#0284c7" stroke-width="2.4"/>
          <text x="${cx + 52}" y="352" font-size="9.5" font-weight="700" fill="#0369a1">
            ${vi ? "Nước ngưng" : "Drain"}: ${U.fmt(condLh, "condensate", sys)} ${condU}
          </text>
        `;
        arrowSvg += `<path d="M ${bx + 96} ${airMidY} L ${sec.x + sec.w + 18} ${airMidY}" fill="none" stroke="#0284c7" stroke-width="2.5" marker-end="url(#ahu-arr-sa)"/>`;
      } else if (sec.type === "fan") {
        internalsSvg += `
          <text x="${cx}" y="${innerTop + 13}" text-anchor="middle" font-size="8.5" font-weight="800" fill="#475569" letter-spacing="0.04em">${vi ? "QUẠT CẤP EC" : "EC PLUG FAN"}</text>
          <rect x="${sec.x + 18}" y="166" width="5" height="106" fill="#475569"/>
          <path d="M ${sec.x + 23} 200 L ${sec.x + 35} 208 L ${sec.x + 35} 248 L ${sec.x + 23} 256 Z" fill="#cbd5e1" stroke="#334155" stroke-width="1.2"/>
          <ellipse cx="${sec.x + 51}" cy="228" rx="18" ry="33" fill="#fef3c7" stroke="#b45309" stroke-width="1.8"/>
          <g stroke="#92400e" stroke-width="1.5">
            <line x1="${sec.x + 37}" y1="205" x2="${sec.x + 65}" y2="213"/>
            <line x1="${sec.x + 34}" y1="217" x2="${sec.x + 68}" y2="222"/>
            <line x1="${sec.x + 33}" y1="228" x2="${sec.x + 69}" y2="228"/>
            <line x1="${sec.x + 34}" y1="239" x2="${sec.x + 68}" y2="234"/>
            <line x1="${sec.x + 37}" y1="251" x2="${sec.x + 65}" y2="243"/>
          </g>
          <rect x="${sec.x + 67}" y="223" width="16" height="10" fill="#64748b"/>
          <rect x="${sec.x + 83}" y="206" width="44" height="44" rx="5" fill="url(#ahu-motor)" stroke="#0f172a" stroke-width="1.5"/>
          <g stroke="#64748b" stroke-width="1">
            <line x1="${sec.x + 88}" y1="214" x2="${sec.x + 122}" y2="214"/>
            <line x1="${sec.x + 88}" y1="221" x2="${sec.x + 122}" y2="221"/>
            <line x1="${sec.x + 88}" y1="228" x2="${sec.x + 122}" y2="228"/>
            <line x1="${sec.x + 88}" y1="235" x2="${sec.x + 122}" y2="235"/>
            <line x1="${sec.x + 88}" y1="242" x2="${sec.x + 122}" y2="242"/>
          </g>
          <!-- Pedestal stops cleanly above pill badge (zero text overlap!) -->
          <path d="M ${sec.x + 92} 250 L ${sec.x + 89} 268 M ${sec.x + 118} 250 L ${sec.x + 121} 268" stroke="#334155" stroke-width="3.5" stroke-linecap="round"/>
          <!-- Clean white pill badge for fan power & SFP -->
          <rect x="${sec.x + 10}" y="272" width="${sec.w - 20}" height="31" rx="6" fill="#ffffff" fill-opacity="0.95" stroke="#fbbf24" stroke-width="1.1"/>
          <text x="${cx}" y="285" text-anchor="middle" font-size="9" font-weight="800" fill="#92400e">
            ${U.fmt(fanPowerKw, "power", sys, 1)} ${pwU} · ${Math.round(U.toDisplay(s.fanDp, "pressurePa", sys))} ${U.getUnit("pressurePa", sys)}
          </text>
          <text x="${cx}" y="297" text-anchor="middle" font-size="8.2" font-weight="700" fill="#b45309">
            SFP ${U.fmt(sfp, "sfp", sys)} ${U.getUnit("sfp", sys)} (+${U.fmt(dTFan, "deltaT", sys)} ${U.getUnit("deltaT", sys)})
          </text>
        `;
      }
    });

    // Dynamic vibration isolator legs evenly spaced across steel base skid
    const legCount = Math.max(3, Math.round(casingW / 180) + 1);
    let legsSvg = "";
    for (let i = 0; i < legCount; i++) {
      const lx = leftPad + 22 + (i * (casingW - 68)) / Math.max(1, legCount - 1);
      legsSvg += `<rect x="${lx.toFixed(0)}" y="334" width="24" height="8" rx="1" fill="#334155"/>`;
    }

    // Dynamic bottom node summary items
    const nodes = [
      { c: "#c2410c", txt: `OA: ${U.fmt(oa.db, "temp", sys)} ${tU} / ${U.fmtNum(oa.rh, 0)}%` }
    ];
    if (hasErw) nodes.push({ c: "#d97706", txt: `ERW: ${U.fmt(oaAfterErw.db, "temp", sys)} ${tU}` });
    if (hasMixing) nodes.push({ c: "#4f46e5", txt: `MA: ${U.fmt(ma.db, "temp", sys)} ${tU} / ${U.fmtNum(ma.rh, 0)}%` });
    if (hasCoil) nodes.push({ c: "#0284c7", txt: `Off-Coil: ${U.fmt(offCoil.db, "temp", sys)} ${tU}` });
    nodes.push({ c: "#0b5cad", txt: `SA: ${U.fmt(sa.db, "temp", sys)} ${tU} / ${U.fmtNum(sa.rh, 1)}%` });

    const stripW = svgW - 32;
    const nodeSpacing = (stripW - 140) / nodes.length;
    const nodesSvg = nodes
      .map((n, i) => {
        const nx = 34 + i * nodeSpacing;
        return `<circle cx="${nx}" cy="390" r="4.5" fill="${n.c}"/><text x="${nx + 10}" y="393" font-size="9.5" font-weight="700" fill="#334155">${n.txt}</text>`;
      })
      .join("");

    const activeTags = [
      hasExhaust ? "EA" : null,
      hasErw ? "ERW" : null,
      hasMixing ? "MIX" : "100% OA",
      hasFilterG4 ? "G4" : null,
      hasFilterF7 ? "F7" : null,
      hasCoil ? "COIL" : null,
      "FAN"
    ].filter(Boolean).join(" · ");

    const svgHtml = `
      <svg viewBox="0 0 ${svgW} ${svgH}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Modular AHU Cutaway Engineering Schematic">
        <defs>
          <marker id="ahu-arr-oa" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M0 1L10 5L0 9z" fill="#c2410c"/></marker>
          <marker id="ahu-arr-erw" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M0 1L10 5L0 9z" fill="#d97706"/></marker>
          <marker id="ahu-arr-ra" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M0 1L10 5L0 9z" fill="#0f766e"/></marker>
          <marker id="ahu-arr-ea" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M0 1L10 5L0 9z" fill="#78716c"/></marker>
          <marker id="ahu-arr-ma" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M0 1L10 5L0 9z" fill="#4f46e5"/></marker>
          <marker id="ahu-arr-sa" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M0 1L10 5L0 9z" fill="#0284c7"/></marker>
          <marker id="ahu-arr-chws" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto"><path d="M0 1L10 5L0 9z" fill="#1d4ed8"/></marker>
          <marker id="ahu-arr-chwr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto"><path d="M0 1L10 5L0 9z" fill="#dc2626"/></marker>
          <linearGradient id="ahu-rotor" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#e2e8f0"/><stop offset="40%" stop-color="#94a3b8"/><stop offset="70%" stop-color="#f1f5f9"/><stop offset="100%" stop-color="#64748b"/></linearGradient>
          <linearGradient id="ahu-coil-fin" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#dbeafe"/><stop offset="50%" stop-color="#bfdbfe"/><stop offset="100%" stop-color="#93c5fd"/></linearGradient>
          <linearGradient id="ahu-air-zone" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#fff4ec"/>
            <stop offset="45%" stop-color="${hasMixing ? "#eef2ff" : "#fff4ec"}"/>
            <stop offset="70%" stop-color="${hasCoil ? "#e0f2fe" : "#eef2ff"}"/>
            <stop offset="100%" stop-color="#e0f2fe"/>
          </linearGradient>
          <linearGradient id="ahu-motor" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#475569"/><stop offset="50%" stop-color="#334155"/><stop offset="100%" stop-color="#1e293b"/></linearGradient>
          <linearGradient id="ahu-skid" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#475569"/><stop offset="100%" stop-color="#1e293b"/></linearGradient>
          <pattern id="ahu-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="#cbd5e1" stroke-width="1.2"/></pattern>
        </defs>

        <!-- Title bar -->
        <text x="16" y="20" font-size="11" font-weight="800" fill="#0f1f33" letter-spacing="0.04em">
          ${vi ? "MẶT CẮT CHI TIẾT TỔ MÁY AHU (CẤU HÌNH ĐỘNG)" : "MODULAR AHU CUTAWAY SCHEMATIC"}
        </text>
        <text x="${svgW - 16}" y="20" text-anchor="end" font-size="10" font-weight="700" fill="#0b5cad">${activeTags}</text>

        <!-- OA Rain Hood & Duct -->
        <path d="M 14 180 L 54 180 L 54 278 L 30 278 L 14 202 Z" fill="#fff2eb" stroke="#c2410c" stroke-width="1.5"/>
        <rect x="54" y="186" width="60" height="86" fill="#fff2eb" stroke="#fb923c" stroke-width="1.4"/>
        <g stroke="#9a3412" stroke-width="2" stroke-linecap="round">
          <line x1="25" y1="198" x2="48" y2="192"/><line x1="28" y1="212" x2="48" y2="206"/>
          <line x1="31" y1="226" x2="48" y2="220"/><line x1="34" y1="240" x2="48" y2="234"/>
          <line x1="37" y1="254" x2="48" y2="248"/><line x1="40" y1="268" x2="48" y2="262"/>
        </g>

        <!-- Flexible Collar & SA Duct -->
        <path d="M ${casingRight} 184 L ${casingRight + 18} 184 L ${casingRight + 18} 274 L ${casingRight} 274 Z" fill="#475569" stroke="#1e293b"/>
        <g stroke="#94a3b8" stroke-width="1.2">
          <line x1="${casingRight + 4}" y1="184" x2="${casingRight + 4}" y2="274"/>
          <line x1="${casingRight + 9}" y1="184" x2="${casingRight + 9}" y2="274"/>
          <line x1="${casingRight + 14}" y1="184" x2="${casingRight + 14}" y2="274"/>
        </g>
        <rect x="${casingRight + 18}" y="186" width="100" height="86" fill="#ecf7fe" stroke="#0284c7" stroke-width="1.5"/>

        <!-- Top Ducts / Piping -->
        ${topDuctsSvg}

        <!-- Double-skin Casing -->
        <rect x="${leftPad}" y="${casingTop}" width="${casingW}" height="${casingH}" rx="5" fill="#475569" stroke="#1e293b" stroke-width="2"/>
        <rect x="${leftPad + 6}" y="${casingTop + 6}" width="${casingW - 12}" height="${casingH - 12}" rx="3" fill="url(#ahu-hatch)"/>
        <rect x="${leftPad + 12}" y="${innerTop}" width="${casingW - 24}" height="${innerH}" rx="2" fill="url(#ahu-air-zone)" stroke="#64748b"/>

        <!-- OA Intake Damper blades inside left wall -->
        <g stroke="#c2410c" stroke-width="2.2" stroke-linecap="round">
          <line x1="${leftPad + 16}" y1="196" x2="${leftPad + 30}" y2="204"/>
          <line x1="${leftPad + 16}" y1="216" x2="${leftPad + 30}" y2="224"/>
          <line x1="${leftPad + 16}" y1="236" x2="${leftPad + 30}" y2="244"/>
          <line x1="${leftPad + 16}" y1="256" x2="${leftPad + 30}" y2="264"/>
        </g>

        <!-- Section dividers & internals -->
        ${jointsSvg}
        ${internalsSvg}

        <!-- OA entry arrow & SA exit arrow -->
        <path d="M 58 ${airMidY} L ${leftPad + 48} ${airMidY}" fill="none" stroke="#c2410c" stroke-width="2.5" marker-end="url(#ahu-arr-oa)"/>
        ${arrowSvg}
        <path d="M ${casingRight - 14} ${airMidY} L ${svgW - 26} ${airMidY}" fill="none" stroke="#0284c7" stroke-width="2.8" marker-end="url(#ahu-arr-sa)"/>

        <!-- Base Steel Skid & Legs -->
        <rect x="${leftPad - 4}" y="${casingTop + casingH}" width="${casingW + 8}" height="14" rx="2" fill="url(#ahu-skid)"/>
        ${legsSvg}
        <line x1="${leftPad - 24}" y1="342" x2="${casingRight + 24}" y2="342" stroke="#94a3b8" stroke-width="1.2"/>

        <!-- Condensate P-trap drain -->
        ${drainSvg}

        <!-- Inline Editable Inputs -->
        <text x="16" y="142" font-size="10.5" font-weight="800" fill="#c2410c">${vi ? "GIÓ TƯƠI (OA)" : "OUTDOOR AIR (OA)"}</text>
        <foreignObject x="16" y="148" width="92" height="26">
          <div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml">
            <input type="number" step="50" min="0" data-svg-field="oaFlow" data-unit="flow" value="${Math.round(U.toDisplay(oaFlow, "flow", sys))}" ${!hasMixing ? "disabled" : ""} />
            <span>${fU}</span>
          </div>
        </foreignObject>
        <text x="16" y="298" font-size="11" font-weight="800" fill="#9a3412">${U.fmt(oa.db, "temp", sys)} ${tU} · ${U.fmtNum(oa.rh, 0)}%</text>
        <text x="16" y="312" font-size="9" font-weight="600" fill="#7c2d12">W ${U.fmt(oa.W, "humRatio", sys, 1)} · h ${U.fmt(oa.h, "enthalpy", sys, 1)}</text>

        <text x="${casingRight + 24}" y="142" font-size="10.5" font-weight="800" fill="#0369a1">${vi ? "GIÓ CẤP (SA)" : "SUPPLY AIR (SA)"}</text>
        <foreignObject x="${casingRight + 24}" y="148" width="96" height="26">
          <div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml">
            <input type="number" step="100" min="1" data-svg-field="supplyFlow" data-unit="flow" value="${Math.round(U.toDisplay(s.supplyFlow, "flow", sys))}" />
            <span>${fU}</span>
          </div>
        </foreignObject>
        <text x="${casingRight + 24}" y="298" font-size="12" font-weight="800" fill="#0b5cad">${U.fmt(sa.db, "temp", sys)} ${tU}</text>
        <text x="${casingRight + 24}" y="312" font-size="9.5" font-weight="600" fill="#075985">${U.fmtNum(sa.rh, 1)}% RH · h ${U.fmt(sa.h, "enthalpy", sys, 1)}</text>

        <!-- Bottom Node Summary Bar -->
        <rect x="16" y="373" width="${stripW}" height="34" rx="7" fill="#f8fafc" stroke="#e2e8f0"/>
        ${nodesSvg}
        <text x="${svgW - 28}" y="393" text-anchor="end" font-size="9.5" font-weight="800" fill="#15803d">
          ${hasCoil ? `${vi ? "Tải" : "Load"}: ${U.fmtNum(qCoil / 3.5168525, 2)} TR` : `${U.fmt(fanPowerKw, "power", sys, 1)} ${pwU}`}
        </text>
        <text x="${svgW / 2}" y="424" text-anchor="middle" font-size="9.2" fill="#64748b">
          W (${wU}) · h (${hU}) · ${vi ? "Tích/bỏ tích các thành phần ở cột bên trái để thêm hoặc ẩn khoang trên sơ đồ." : "Tick/untick components on the left panel to add or hide AHU sections."}
        </text>
      </svg>
    `;

    return {
      kpis,
      modeBadge: {
        cls: hasCoil ? "summer" : "neutral",
        text: `${hasMixing ? "AHU" : "FAHU 100% OA"} · ${activeTags}`
      },
      warnings: [],
      statesTable: { columns: stCols, states: stList },
      working,
      svgHtml,
      method: vi
        ? "Chuỗi xử lý AHU mô-đun: chỉ tính toán các khoang đang được tích chọn (ERW, Buồng trộn, Cooling Coil, Quạt cấp draw-through ΔT = P_fan/(ṁ·c_p))."
        : "Modular AHU chain: computes only enabled sections (ERW, Mixing Box, Cooling Coil, draw-through supply fan heat ΔT = P_fan/(ṁ·c_p)).",
      assumptions: vi
        ? ["Quạt bố trí kiểu draw-through (sau coil).", "Bỏ qua tổn thất nhiệt qua vỏ AHU.", "ERW yêu cầu bật Gió thải (EA)."]
        : ["Draw-through supply fan arrangement.", "Negligible casing heat gain.", "ERW requires Exhaust Air (EA) to be enabled."],
      csvRows: [
        ["Calculator", "Modular Full AHU System"],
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
        <div class="section-heading">${vi ? "Thành phần hiển thị trên sơ đồ" : "AHU Components (Show / Hide)"}</div>
        <div class="component-checks">
          ${chip("hasExhaust", vi ? "Gió thải (EA)" : "Exhaust (EA)", s.hasExhaust)}
          ${chip("hasErw", vi ? "Bánh xe ERW" : "ERW Wheel", s.hasExhaust && s.hasErw, !s.hasExhaust)}
          ${chip("hasMixing", vi ? "Buồng trộn (RA)" : "Mixing (RA)", s.hasMixing)}
          ${chip("hasCoil", vi ? "Cooling Coil" : "Cooling Coil", s.hasCoil)}
          ${chip("hasFilterG4", vi ? "Lọc thô G4" : "Filter G4", s.hasFilterG4)}
          ${chip("hasFilterF7", vi ? "Lọc túi F7/F9" : "Bag F7/F9", s.hasFilterF7)}
        </div>
        ${!s.hasExhaust ? `<p class="hidden-note">${vi ? "Tích 'Gió thải (EA)' để hiện khoang thải gió và bật bánh xe ERW." : "Tick 'Exhaust (EA)' to show the exhaust duct and enable ERW."}</p>` : ""}
      </div>

      <div class="input-section">
        <div class="section-heading">${vi ? "Lưu lượng hệ thống" : "System Airflow"}</div>
        <div class="form-grid">
          <div class="field">
            <label for="f-supplyFlow">${vi ? "Tổng gió cấp (SA)" : "Supply flow"}</label>
            <div class="input-wrap"><input id="f-supplyFlow" type="number" step="100" data-field="supplyFlow" data-unit="flow" value="${Math.round(U.toDisplay(s.supplyFlow, "flow", sys))}" /><span class="input-unit">${fU}</span></div>
          </div>
          <div class="field">
            <label for="f-oaFlow">${vi ? "Gió tươi (OA)" : "Outdoor air"}</label>
            <div class="input-wrap"><input id="f-oaFlow" type="number" step="50" data-field="oaFlow" data-unit="flow" value="${Math.round(U.toDisplay(s.hasMixing ? s.oaFlow : s.supplyFlow, "flow", sys))}" ${!s.hasMixing ? "disabled" : ""} /><span class="input-unit">${fU}</span></div>
          </div>
        </div>
      </div>

      <div class="input-section">
        <div class="section-heading">${vi ? "Điều kiện thiết kế (OA" : "Design Conditions (OA"}${s.hasMixing || (s.hasExhaust && s.hasErw) ? " & RA)" : ")"}</div>
        <div class="form-grid">
          <div class="field"><label for="f-oaDb">OA DB</label><div class="input-wrap"><input id="f-oaDb" type="number" step="0.1" data-field="oaDb" data-unit="temp" value="${U.toDisplay(s.oaDb, "temp", sys).toFixed(1)}" /><span class="input-unit">${tU}</span></div></div>
          <div class="field"><label for="f-oaWb">OA WB</label><div class="input-wrap"><input id="f-oaWb" type="number" step="0.1" data-field="oaWb" data-unit="temp" value="${U.toDisplay(s.oaWb, "temp", sys).toFixed(1)}" /><span class="input-unit">${tU}</span></div></div>
          ${
            s.hasMixing || (s.hasExhaust && s.hasErw)
              ? `<div class="field"><label for="f-raDb">RA DB</label><div class="input-wrap"><input id="f-raDb" type="number" step="0.1" data-field="raDb" data-unit="temp" value="${U.toDisplay(s.raDb, "temp", sys).toFixed(1)}" /><span class="input-unit">${tU}</span></div></div>
                 <div class="field"><label for="f-raRh">RA RH</label><div class="input-wrap"><input id="f-raRh" type="number" step="1" data-field="raRh" data-unit="none" value="${s.raRh}" /><span class="input-unit">%</span></div></div>`
              : ""
          }
        </div>
      </div>

      ${
        s.hasCoil
          ? `<div class="input-section">
               <div class="section-heading">Cooling Coil</div>
               <div class="form-grid">
                 <div class="field"><label for="f-offCoilDb">Off-coil DB</label><div class="input-wrap"><input id="f-offCoilDb" type="number" step="0.1" data-field="offCoilDb" data-unit="temp" value="${U.toDisplay(s.offCoilDb, "temp", sys).toFixed(1)}" /><span class="input-unit">${tU}</span></div></div>
                 <div class="field"><label for="f-offCoilRh">Off-coil RH</label><div class="input-wrap"><input id="f-offCoilRh" type="number" step="1" data-field="offCoilRh" data-unit="none" value="${s.offCoilRh}" /><span class="input-unit">%</span></div></div>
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
      { field: "hasFilterF7", label: vi ? "Lọc F7/F9" : "Bag F7/F9", checked: !!s.hasFilterF7, disabled: false }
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
    if (field === "hasExhaust" && !s.hasExhaust) {
      s.hasErw = false;
    } else if (field === "hasErw" && s.hasErw) {
      s.hasExhaust = true;
    }
  }
};
