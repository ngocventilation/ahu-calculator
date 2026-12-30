/**
 * Full AHU System Process Calculator
 * OA -> [Optional Energy Recovery Wheel] -> Mixing Box (with RA) -> Cooling Coil -> Supply Fan Heat -> SA
 */

window.Calculators = window.Calculators || {};

window.Calculators.system = {
  id: "system",
  standard: "ASHRAE 90.1 · Fundamentals Ch.1",
  title: (lang) =>
    lang === "vi" ? "Tính toán tổng thể AHU (End-to-End Process)" : "Full AHU System Calculator",
  subtitle: (lang) =>
    lang === "vi"
      ? "Mô phỏng toàn bộ chuỗi xử lý không khí: Gió tươi → Bánh xe nhiệt (tuỳ chọn) → Buồng trộn → Cooling Coil → Nhiệt quạt → Gió cấp (SA)."
      : "End-to-end AHU simulation: OA → Optional ERW → Mixing Box → Cooling Coil → Supply Fan Heat → SA.",

  defaults: {
    supplyFlow: 3000,    // L/s total supply
    oaFlow: 900,         // L/s outdoor air
    altitude: 0,
    oaDb: 36.0,
    oaWb: 28.0,
    raDb: 24.0,
    raRh: 50.0,
    useErw: "yes",       // "yes" | "no"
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

    const p = P.atmPressure(s.altitude);
    const oa = P.state(s.oaDb, s.oaWb, "wb", p);
    const ra = P.state(s.raDb, s.raRh, "rh", p);

    const oaFlow = Math.min(Math.max(s.oaFlow, 0), s.supplyFlow);
    const raFlow = Math.max(0, s.supplyFlow - oaFlow);

    // Optional ERW on OA branch (balanced with exhaust = OA flow)
    const mO = oaFlow / 1000 / oa.v;
    const mRTotal = raFlow / 1000 / ra.v;
    let oaAfterErw = oa;
    let erwSavedKw = 0;

    if (s.useErw === "yes" && oaFlow > 0) {
      const epsS = Math.min(Math.max(s.erwEffS, 0), 100) / 100;
      const epsL = Math.min(Math.max(s.erwEffL, 0), 100) / 100;
      const tErw = oa.db - epsS * (oa.db - ra.db);
      const wErw = oa.W - epsL * (oa.W - ra.W);
      oaAfterErw = P.stateFromDbW(tErw, wErw, p);
      erwSavedKw = mO * (oa.h - oaAfterErw.h);
    }

    // Mixing Box (OA after ERW + RA recirculated)
    const mT = Math.max(mO + mRTotal, 1e-6);
    const wMix = (mO * oaAfterErw.W + mRTotal * ra.W) / mT;
    const hMix = (mO * oaAfterErw.h + mRTotal * ra.h) / mT;
    const ma = P.stateFromHW(hMix, wMix, p, true);

    // Cooling Coil (Mixed Air -> Off Coil)
    const offCoil = P.state(s.offCoilDb, s.offCoilRh, "rh", p);
    const condKgS = Math.max(0, mT * (ma.W - offCoil.W));
    const qCoil = mT * (ma.h - offCoil.h) - condKgS * P.waterEnthalpy(offCoil.wb);
    const qSens = mT * P.cp(offCoil.W) * (ma.db - offCoil.db);
    const qLat = qCoil - qSens;
    const shr = Math.abs(qCoil) > 1e-6 ? qSens / qCoil : 1;
    const chwLs = s.chwDeltaT > 0 ? Math.abs(qCoil) / (4.186 * s.chwDeltaT) : 0;

    // Supply Fan Power & Draw-through Fan Heat
    const fanEff = Math.min(Math.max(s.fanEff, 10), 95) / 100;
    const fanPowerKw = (s.supplyFlow / 1000) * s.fanDp / (1000 * fanEff); // kW
    const sfp = s.supplyFlow > 0 ? (fanPowerKw * 1000) / s.supplyFlow : 0; // W/(L/s)
    const dTFan = fanPowerKw / (mT * P.cp(offCoil.W));
    const sa = P.stateFromDbW(offCoil.db + dTFan, offCoil.W, p);

    const pwU = U.getUnit("power", sys);
    const tU = U.getUnit("temp", sys);
    const fU = U.getUnit("flow", sys);

    const kpis = [
      {
        label: vi ? "Tổng tải Cooling Coil" : "Total cooling coil load",
        value: `${U.fmt(qCoil, "power", sys)} ${pwU}`,
        sub: `${U.fmtNum(qCoil / 3.5168525, 2)} TR · SHR ${U.fmtNum(shr, 2)}`,
        highlight: true
      },
      {
        label: vi ? "Năng lượng thu hồi ERW" : "ERW energy saved",
        value: `${U.fmt(erwSavedKw, "power", sys)} ${pwU}`,
        sub: s.useErw === "yes" ? `${vi ? "Giảm" : "Saved"} ${U.fmtNum(erwSavedKw / 3.5168525, 2)} TR` : (vi ? "Không bật ERW" : "ERW bypassed")
      },
      {
        label: vi ? "Công suất quạt cấp & SFP" : "Supply fan power & SFP",
        value: `${U.fmt(fanPowerKw, "power", sys)} ${pwU}`,
        sub: `SFP = ${U.fmt(sfp, "sfp", sys)} ${U.getUnit("sfp", sys)} (ΔT +${U.fmt(dTFan, "deltaT", sys)} ${U.getUnit("deltaT", sys)})`
      },
      {
        label: vi ? "Gió cấp vào phòng (SA)" : "Final supply air (SA)",
        value: `${U.fmt(sa.db, "temp", sys)} ${tU}`,
        sub: `RH ${U.fmtNum(sa.rh, 1)}% · CHW ${U.fmt(chwLs, "waterFlow", sys)} ${U.getUnit("waterFlow", sys)}`
      }
    ];

    const working = [
      { label: "1. ERW", expr: s.useErw === "yes" ? `OA ${oa.db.toFixed(1)}°C → ${oaAfterErw.db.toFixed(2)}°C, W ${(oaAfterErw.W * 1000).toFixed(2)} g/kg, Q_saved = ${erwSavedKw.toFixed(2)} kW` : (vi ? "Bỏ qua bánh xe nhiệt (bypass)." : "Bypassed.") },
      { label: vi ? "2. Buồng trộn (MA)" : "2. Mixing box", expr: `OA ${(oaFlow / s.supplyFlow * 100).toFixed(0)}% + RA ${(raFlow / s.supplyFlow * 100).toFixed(0)}% → t_m = ${ma.db.toFixed(2)} °C, W_m = ${(ma.W * 1000).toFixed(2)} g/kg, h_m = ${ma.h.toFixed(2)} kJ/kg` },
      { label: "3. Cooling Coil", expr: `Q_total = ${qCoil.toFixed(2)} kW (Q_s = ${qSens.toFixed(2)}, Q_L = ${qLat.toFixed(2)} kW);  CHW = ${chwLs.toFixed(2)} L/s;  ${vi ? "Nước ngưng" : "Cond."} = ${(condKgS * 3600).toFixed(1)} L/h` },
      { label: vi ? "4. Quạt cấp (Draw-through)" : "4. Supply fan heat", expr: `P_fan = ${(s.supplyFlow / 1000).toFixed(2)} × ${s.fanDp} / (1000 × ${fanEff.toFixed(2)}) = ${fanPowerKw.toFixed(2)} kW;  ΔT_fan = +${dTFan.toFixed(2)} K → t_SA = ${sa.db.toFixed(2)} °C` }
    ];

    const condLh = condKgS * 3600;
    const erwOn = s.useErw === "yes";
    const oaPct = s.supplyFlow > 0 ? Math.round((oaFlow / s.supplyFlow) * 100) : 0;
    const raPct = 100 - oaPct;
    const condU = U.getUnit("condensate", sys);
    const chwU = U.getUnit("waterFlow", sys);
    const wU = U.getUnit("humRatio", sys);
    const hU = U.getUnit("enthalpy", sys);

    const svgHtml = `
      <svg viewBox="0 0 980 435" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Detailed AHU Cutaway Engineering Schematic">
        <defs>
          <!-- Arrowhead markers -->
          <marker id="ahu-arr-oa" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M0 1L10 5L0 9z" fill="#c2410c"/></marker>
          <marker id="ahu-arr-erw" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M0 1L10 5L0 9z" fill="#d97706"/></marker>
          <marker id="ahu-arr-ra" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M0 1L10 5L0 9z" fill="#0f766e"/></marker>
          <marker id="ahu-arr-ea" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M0 1L10 5L0 9z" fill="#78716c"/></marker>
          <marker id="ahu-arr-ma" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M0 1L10 5L0 9z" fill="#4f46e5"/></marker>
          <marker id="ahu-arr-sa" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M0 1L10 5L0 9z" fill="#0284c7"/></marker>
          <marker id="ahu-arr-chws" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto"><path d="M0 1L10 5L0 9z" fill="#1d4ed8"/></marker>
          <marker id="ahu-arr-chwr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto"><path d="M0 1L10 5L0 9z" fill="#dc2626"/></marker>

          <!-- Casing & component gradients -->
          <linearGradient id="ahu-casing" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#f8fafc"/>
            <stop offset="100%" stop-color="#eef2f6"/>
          </linearGradient>
          <linearGradient id="ahu-insul" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#cbd5e1"/>
            <stop offset="100%" stop-color="#94a3b8"/>
          </linearGradient>
          <linearGradient id="ahu-rotor" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#e2e8f0"/>
            <stop offset="35%" stop-color="#94a3b8"/>
            <stop offset="65%" stop-color="#f1f5f9"/>
            <stop offset="100%" stop-color="#64748b"/>
          </linearGradient>
          <linearGradient id="ahu-coil-fin" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#dbeafe"/>
            <stop offset="50%" stop-color="#bfdbfe"/>
            <stop offset="100%" stop-color="#93c5fd"/>
          </linearGradient>
          <linearGradient id="ahu-air-zone" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#fff4ec"/>
            <stop offset="22%" stop-color="${erwOn ? "#fef3c7" : "#fff4ec"}"/>
            <stop offset="40%" stop-color="#eef2ff"/>
            <stop offset="63%" stop-color="#eef2ff"/>
            <stop offset="69%" stop-color="#e0f2fe"/>
            <stop offset="100%" stop-color="#e0f2fe"/>
          </linearGradient>
          <linearGradient id="ahu-motor" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#475569"/>
            <stop offset="50%" stop-color="#334155"/>
            <stop offset="100%" stop-color="#1e293b"/>
          </linearGradient>
          <linearGradient id="ahu-skid" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#475569"/>
            <stop offset="100%" stop-color="#1e293b"/>
          </linearGradient>
          <pattern id="ahu-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="8" stroke="#cbd5e1" stroke-width="1.2"/>
          </pattern>
        </defs>

        <!-- Title bar -->
        <text x="16" y="20" font-size="11" font-weight="800" fill="#0f1f33" letter-spacing="0.04em">
          ${vi ? "MẶT CẮT CHI TIẾT TỔ MÁY AHU (DRAW-THROUGH)" : "DETAILED AHU CUTAWAY SCHEMATIC (DRAW-THROUGH)"}
        </text>
        <text x="964" y="20" text-anchor="end" font-size="10" font-weight="600" fill="#64748b">
          ${vi ? "Vỏ 2 lớp cách nhiệt PU · Đế thép C · " : "Double-Skin PU Casing · Steel Base Skid · "}${erwOn ? "ERW ACTIVE" : "ERW BYPASS"}
        </text>

        <!-- ================== DUCTS (OUTSIDE CASING) ================== -->
        <!-- OA Intake Rain Hood & Duct (Left) -->
        <path d="M 14 176 L 54 176 L 54 274 L 30 274 L 14 198 Z" fill="#fff2eb" stroke="#c2410c" stroke-width="1.5"/>
        <rect x="54" y="182" width="60" height="86" fill="#fff2eb" stroke="#fb923c" stroke-width="1.4"/>
        <!-- Rain Louvers -->
        <g stroke="#9a3412" stroke-width="2" stroke-linecap="round">
          <line x1="25" y1="194" x2="48" y2="188"/>
          <line x1="28" y1="208" x2="48" y2="202"/>
          <line x1="31" y1="222" x2="48" y2="216"/>
          <line x1="34" y1="236" x2="48" y2="230"/>
          <line x1="37" y1="250" x2="48" y2="244"/>
          <line x1="40" y1="264" x2="48" y2="258"/>
        </g>

        <!-- EA Exhaust Duct (Top Left from ERW) -->
        <rect x="136" y="72" width="76" height="60" fill="${erwOn ? "#f5f5f4" : "#f8fafc"}" stroke="${erwOn ? "#78716c" : "#cbd5e1"}" stroke-width="1.4" ${erwOn ? "" : 'stroke-dasharray="4,3"'}/>
        <line x1="126" y1="72" x2="222" y2="72" stroke="${erwOn ? "#57534e" : "#cbd5e1"}" stroke-width="2"/>
        <!-- Exhaust damper blades -->
        <g stroke="${erwOn ? "#57534e" : "#94a3b8"}" stroke-width="2">
          <line x1="146" y1="88" x2="202" y2="96"/>
          <line x1="146" y1="100" x2="202" y2="108"/>
        </g>

        <!-- RA Return Air Duct (Top Center) -->
        <rect x="294" y="72" width="110" height="60" fill="#ecfdf9" stroke="#14b8a6" stroke-width="1.4"/>
        <line x1="284" y1="72" x2="414" y2="72" stroke="#0f766e" stroke-width="2"/>
        <!-- RA Motorized Damper -->
        <g stroke="#0f766e" stroke-width="2">
          <line x1="308" y1="90" x2="390" y2="98"/>
          <line x1="308" y1="102" x2="390" y2="110"/>
          <line x1="308" y1="114" x2="390" y2="122"/>
        </g>
        <rect x="394" y="96" width="14" height="16" rx="2" fill="#0f766e"/>

        <!-- Flexible Canvas Collar & SA Discharge Duct (Right) -->
        <path d="M 848 180 L 866 180 L 866 270 L 848 270 Z" fill="#475569" stroke="#1e293b" stroke-width="1"/>
        <g stroke="#94a3b8" stroke-width="1.2">
          <line x1="852" y1="180" x2="852" y2="270"/>
          <line x1="857" y1="180" x2="857" y2="270"/>
          <line x1="862" y1="180" x2="862" y2="270"/>
        </g>
        <rect x="866" y="182" width="100" height="86" fill="#ecf7fe" stroke="#0284c7" stroke-width="1.5"/>

        <!-- ================== DOUBLE-SKIN AHU CASING ================== -->
        <!-- Outer frame (double-skin wall) -->
        <rect x="114" y="132" width="734" height="184" rx="5" fill="#475569" stroke="#1e293b" stroke-width="2"/>
        <!-- Inner insulated wall cavity -->
        <rect x="120" y="138" width="722" height="172" rx="3" fill="url(#ahu-hatch)"/>
        <!-- Interior airflow chamber -->
        <rect x="126" y="144" width="710" height="160" rx="2" fill="url(#ahu-air-zone)" stroke="#64748b" stroke-width="1"/>

        <!-- Section vertical panel joints -->
        <g stroke="#94a3b8" stroke-width="1" stroke-dasharray="4,3">
          <line x1="274" y1="144" x2="274" y2="304"/>
          <line x1="422" y1="144" x2="422" y2="304"/>
          <line x1="538" y1="144" x2="538" y2="304"/>
          <line x1="690" y1="144" x2="690" y2="304"/>
        </g>

        <!-- Base Steel Skid Channel & Vibration Isolators -->
        <rect x="110" y="316" width="742" height="14" rx="2" fill="url(#ahu-skid)"/>
        <!-- Steel channel web highlights -->
        <line x1="114" y1="320" x2="848" y2="320" stroke="#94a3b8" stroke-width="1" opacity="0.5"/>
        <!-- Rubber mounts / legs -->
        <g fill="#334155">
          <rect x="136" y="330" width="24" height="8" rx="1"/>
          <rect x="330" y="330" width="24" height="8" rx="1"/>
          <rect x="524" y="330" width="24" height="8" rx="1"/>
          <rect x="718" y="330" width="24" height="8" rx="1"/>
          <rect x="816" y="330" width="24" height="8" rx="1"/>
        </g>
        <!-- Ground reference line -->
        <line x1="90" y1="338" x2="880" y2="338" stroke="#94a3b8" stroke-width="1.2"/>

        <!-- Section Header Labels Inside Casing -->
        <g font-size="8.5" font-weight="800" fill="#475569" letter-spacing="0.04em" text-anchor="middle">
          <text x="200" y="156">ERW / ${vi ? "THU HỒI" : "RECOVERY"}</text>
          <text x="348" y="156">${vi ? "BUỒNG TRỘN" : "MIXING BOX"}</text>
          <text x="480" y="156">${vi ? "LỌC G4 + F7" : "FILTERS G4/F7"}</text>
          <text x="614" y="156">COOLING COIL</text>
          <text x="763" y="156">${vi ? "QUẠT CẤP EC" : "EC PLUG FAN"}</text>
        </g>

        <!-- ================== SECTION 1: ERW (ENERGY RECOVERY WHEEL) ================== -->
        <!-- OA Intake Damper -->
        <g stroke="#c2410c" stroke-width="2.2" stroke-linecap="round">
          <line x1="132" y1="192" x2="148" y2="200"/>
          <line x1="132" y1="212" x2="148" y2="220"/>
          <line x1="132" y1="232" x2="148" y2="240"/>
          <line x1="132" y1="252" x2="148" y2="260"/>
        </g>
        <!-- Horizontal deck divider splitting EA (top) and OA (bottom) -->
        <rect x="126" y="198" width="148" height="4" fill="#64748b"/>
        ${
          erwOn
            ? `
          <!-- Active Rotary Wheel -->
          <rect x="184" y="162" width="38" height="128" rx="4" fill="url(#ahu-rotor)" stroke="#0f172a" stroke-width="1.5"/>
          <g stroke="#334155" stroke-width="0.9">
            <line x1="191" y1="162" x2="191" y2="290"/>
            <line x1="197" y1="162" x2="197" y2="290"/>
            <line x1="203" y1="162" x2="203" y2="290"/>
            <line x1="209" y1="162" x2="209" y2="290"/>
            <line x1="215" y1="162" x2="215" y2="290"/>
          </g>
          <!-- Center shaft & rotation arrow -->
          <circle cx="203" cy="200" r="5" fill="#0b5cad" stroke="#fff" stroke-width="1.2"/>
          <path d="M 189 236 C 189 246 217 246 217 236" fill="none" stroke="#0b5cad" stroke-width="1.6" stroke-dasharray="3,2"/>
          <!-- Drive motor box -->
          <rect x="225" y="190" width="16" height="16" rx="2" fill="#334155"/>
          <line x1="203" y1="200" x2="225" y2="198" stroke="#1e293b" stroke-width="1.4"/>
          <!-- Saved badge -->
          <rect x="150" y="274" width="106" height="20" rx="10" fill="#0369a1"/>
          <text x="203" y="287" text-anchor="middle" font-size="9.5" font-weight="700" fill="#fff">
            -${U.fmt(erwSavedKw, "power", sys, 1)} ${pwU} (${s.erwEffS}%)
          </text>
          <!-- EA return arrow going out top -->
          <path d="M 244 176 L 174 176 L 174 86" fill="none" stroke="#78716c" stroke-width="2" marker-end="url(#ahu-arr-ea)"/>
          <text x="174" y="64" text-anchor="middle" font-size="10" font-weight="700" fill="#57534e">EA ${vi ? "THẢI" : "EXHAUST"}</text>
        `
            : `
          <!-- Bypassed state -->
          <rect x="184" y="162" width="38" height="128" rx="4" fill="#f1f5f9" stroke="#94a3b8" stroke-width="1.2" stroke-dasharray="4,3"/>
          <text x="203" y="228" text-anchor="middle" font-size="8.5" font-weight="800" fill="#64748b" transform="rotate(-90 203 228)">BYPASS</text>
          <text x="174" y="64" text-anchor="middle" font-size="9.5" font-weight="600" fill="#94a3b8">EA OFF</text>
        `
        }

        <!-- ================== SECTION 2: MIXING BOX ================== -->
        <!-- OA into mixing chamber -->
        <path d="M 60 230 L 176 230" fill="none" stroke="#c2410c" stroke-width="2.5" marker-end="url(#ahu-arr-oa)"/>
        <path d="M 225 230 L 316 230" fill="none" stroke="${erwOn ? "#d97706" : "#c2410c"}" stroke-width="2.5" marker-end="url(#ahu-arr-${erwOn ? "erw" : "oa"})"/>
        <!-- RA flowing down into mixing box -->
        <path d="M 349 78 L 349 182" fill="none" stroke="#0f766e" stroke-width="2.5" marker-end="url(#ahu-arr-ra)"/>
        <!-- Mixing swirl indicator -->
        <circle cx="348" cy="226" r="18" fill="none" stroke="#6366f1" stroke-width="1.5" stroke-dasharray="5,3"/>
        <text x="348" y="229" text-anchor="middle" font-size="9.5" font-weight="800" fill="#3730a3">MIX</text>
        <text x="348" y="264" text-anchor="middle" font-size="9" font-weight="700" fill="#4338ca">OA ${oaPct}% / RA ${raPct}%</text>
        <!-- Mixed air arrow to filters -->
        <path d="M 372 226 L 434 226" fill="none" stroke="#4f46e5" stroke-width="2.5" marker-end="url(#ahu-arr-ma)"/>

        <!-- ================== SECTION 3: PRE-FILTER (G4) & BAG FILTER (F7) ================== -->
        <!-- Pre-filter G4 (pleated zig-zag) -->
        <rect x="440" y="166" width="16" height="122" fill="#f8fafc" stroke="#475569" stroke-width="1.4"/>
        <polyline points="442,172 454,180 442,188 454,196 442,204 454,212 442,220 454,228 442,236 454,244 442,252 454,260 442,268 454,276 442,284" fill="none" stroke="#334155" stroke-width="1.3"/>
        <text x="448" y="299" text-anchor="middle" font-size="8" font-weight="700" fill="#475569">G4</text>

        <!-- Bag filter F7 (multi-pocket) -->
        <rect x="478" y="166" width="8" height="122" fill="#475569"/>
        <g fill="#f1f5f9" stroke="#334155" stroke-width="1.2">
          <path d="M 486 170 L 524 176 L 524 186 L 486 192 Z"/>
          <path d="M 486 194 L 524 200 L 524 210 L 486 216 Z"/>
          <path d="M 486 218 L 524 224 L 524 234 L 486 240 Z"/>
          <path d="M 486 242 L 524 248 L 524 258 L 486 264 Z"/>
          <path d="M 486 266 L 524 272 L 524 282 L 486 286 Z"/>
        </g>
        <text x="504" y="299" text-anchor="middle" font-size="8" font-weight="700" fill="#475569">F7/F9</text>
        <!-- Magnehelic ΔP gauge -->
        <circle cx="468" cy="176" r="8" fill="#fff" stroke="#334155" stroke-width="1.3"/>
        <line x1="468" y1="176" x2="472" y2="172" stroke="#dc2626" stroke-width="1.3"/>

        <!-- ================== SECTION 4: CHILLED WATER COOLING COIL ================== -->
        <!-- Finned coil bank -->
        <rect x="576" y="166" width="68" height="114" rx="2" fill="url(#ahu-coil-fin)" stroke="#1e40af" stroke-width="1.6"/>
        <!-- Vertical aluminum fins -->
        <g stroke="#60a5fa" stroke-width="0.9">
          <line x1="586" y1="166" x2="586" y2="280"/>
          <line x1="596" y1="166" x2="596" y2="280"/>
          <line x1="606" y1="166" x2="606" y2="280"/>
          <line x1="616" y1="166" x2="616" y2="280"/>
          <line x1="626" y1="166" x2="626" y2="280"/>
          <line x1="636" y1="166" x2="636" y2="280"/>
        </g>
        <!-- Copper serpentine tubes -->
        <g stroke="#b45309" stroke-width="2" fill="none">
          <circle cx="590" cy="180" r="3" fill="#fff"/>
          <circle cx="610" cy="180" r="3" fill="#fff"/>
          <circle cx="630" cy="180" r="3" fill="#fff"/>
          <circle cx="590" cy="204" r="3" fill="#fff"/>
          <circle cx="610" cy="204" r="3" fill="#fff"/>
          <circle cx="630" cy="204" r="3" fill="#fff"/>
          <circle cx="590" cy="228" r="3" fill="#fff"/>
          <circle cx="610" cy="228" r="3" fill="#fff"/>
          <circle cx="630" cy="228" r="3" fill="#fff"/>
          <circle cx="590" cy="252" r="3" fill="#fff"/>
          <circle cx="610" cy="252" r="3" fill="#fff"/>
          <circle cx="630" cy="252" r="3" fill="#fff"/>
        </g>
        <!-- Droplet eliminator blades -->
        <g stroke="#475569" stroke-width="1.5" fill="none">
          <path d="M 652 170 L 657 184 L 652 198 L 657 212 L 652 226 L 657 240 L 652 254 L 657 268 L 652 278"/>
          <path d="M 660 170 L 665 184 L 660 198 L 665 212 L 660 226 L 665 240 L 660 254 L 665 268 L 660 278"/>
        </g>
        <!-- Stainless Sloped Condensate Drain Pan -->
        <polygon points="566,282 670,282 664,296 572,296" fill="#dbeafe" stroke="#1e40af" stroke-width="1.4"/>
        <!-- P-trap condensate drain pipe underneath skid -->
        <path d="M 618 296 L 618 352 C 618 364 636 364 636 352 L 636 346 L 666 346" fill="none" stroke="#0284c7" stroke-width="2.5"/>
        <text x="672" y="350" font-size="9.5" font-weight="700" fill="#0369a1">
          ${vi ? "Nước ngưng" : "Drain"}: ${U.fmt(condLh, "condensate", sys)} ${condU}
        </text>

        <!-- CHWS (Supply - Blue) & CHWR (Return - Red) Piping on Top -->
        <path d="M 594 166 L 594 84 L 548 84" fill="none" stroke="#1d4ed8" stroke-width="3" marker-end="url(#ahu-arr-chws)"/>
        <path d="M 626 166 L 626 102 L 678 102" fill="none" stroke="#dc2626" stroke-width="3" marker-end="url(#ahu-arr-chwr)"/>
        <!-- 2-way modulating control valve on CHWR -->
        <polygon points="644,96 654,102 644,108" fill="#dc2626"/>
        <polygon points="664,96 654,102 664,108" fill="#dc2626"/>
        <line x1="654" y1="102" x2="654" y2="86" stroke="#1e293b" stroke-width="1.4"/>
        <rect x="647" y="76" width="14" height="10" rx="2" fill="#334155"/>
        <text x="544" y="88" text-anchor="end" font-size="9.5" font-weight="800" fill="#1d4ed8">CHWS</text>
        <text x="684" y="106" font-size="9.5" font-weight="800" fill="#dc2626">CHWR (${U.fmt(chwLs, "waterFlow", sys)} ${chwU})</text>
        <!-- Coil capacity pill -->
        <rect x="562" y="122" width="104" height="20" rx="10" fill="#1d4ed8"/>
        <text x="614" y="135" text-anchor="middle" font-size="9.5" font-weight="700" fill="#fff">
          ${U.fmt(qCoil, "power", sys, 1)} ${pwU} · SHR ${U.fmtNum(shr, 2)}
        </text>

        <!-- Air arrow off-coil into fan -->
        <path d="M 670 226 L 716 226" fill="none" stroke="#0284c7" stroke-width="2.5" marker-end="url(#ahu-arr-sa)"/>

        <!-- ================== SECTION 5: EC PLUG FAN & MOTOR ================== -->
        <!-- Mounting partition bulkhead -->
        <rect x="720" y="160" width="5" height="140" fill="#475569"/>
        <!-- Bellmouth inlet cone -->
        <path d="M 720 198 L 732 206 L 732 246 L 720 254 Z" fill="#cbd5e1" stroke="#334155" stroke-width="1.2"/>
        <!-- Impeller housing / blades -->
        <ellipse cx="748" cy="226" rx="18" ry="34" fill="#fef3c7" stroke="#b45309" stroke-width="1.8"/>
        <g stroke="#92400e" stroke-width="1.5">
          <line x1="734" y1="202" x2="762" y2="210"/>
          <line x1="731" y1="214" x2="765" y2="220"/>
          <line x1="730" y1="226" x2="766" y2="226"/>
          <line x1="731" y1="238" x2="765" y2="232"/>
          <line x1="734" y1="250" x2="762" y2="242"/>
        </g>
        <!-- Motor shaft & finned motor -->
        <rect x="764" y="221" width="16" height="10" fill="#64748b"/>
        <rect x="780" y="204" width="44" height="44" rx="5" fill="url(#ahu-motor)" stroke="#0f172a" stroke-width="1.5"/>
        <g stroke="#64748b" stroke-width="1">
          <line x1="785" y1="212" x2="819" y2="212"/>
          <line x1="785" y1="219" x2="819" y2="219"/>
          <line x1="785" y1="226" x2="819" y2="226"/>
          <line x1="785" y1="233" x2="819" y2="233"/>
          <line x1="785" y1="240" x2="819" y2="240"/>
        </g>
        <!-- Motor pedestal -->
        <path d="M 786 248 L 780 304 M 818 248 L 824 304" stroke="#334155" stroke-width="4" stroke-linecap="round"/>
        <!-- Fan badge -->
        <text x="772" y="282" text-anchor="middle" font-size="9.5" font-weight="800" fill="#92400e">
          ${U.fmt(fanPowerKw, "power", sys, 1)} ${pwU} · ${Math.round(U.toDisplay(s.fanDp, "pressurePa", sys))} ${U.getUnit("pressurePa", sys)}
        </text>
        <text x="772" y="295" text-anchor="middle" font-size="8.5" font-weight="700" fill="#b45309">
          SFP ${U.fmt(sfp, "sfp", sys)} ${U.getUnit("sfp", sys)} (+${U.fmt(dTFan, "deltaT", sys)} ${U.getUnit("deltaT", sys)})
        </text>

        <!-- SA Discharge arrow -->
        <path d="M 836 226 L 952 226" fill="none" stroke="#0284c7" stroke-width="2.8" marker-end="url(#ahu-arr-sa)"/>

        <!-- ================== INLINE EDITABLE INPUTS ON SCHEMATIC ================== -->
        <!-- OA Flow input -->
        <text x="16" y="138" font-size="10.5" font-weight="800" fill="#c2410c">${vi ? "GIÓ TƯƠI (OA)" : "OUTDOOR AIR (OA)"}</text>
        <foreignObject x="16" y="144" width="92" height="26">
          <div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml">
            <input type="number" step="50" min="0" data-svg-field="oaFlow" data-unit="flow" value="${Math.round(U.toDisplay(s.oaFlow, "flow", sys))}" aria-label="OA Flow" />
            <span>${fU}</span>
          </div>
        </foreignObject>
        <text x="16" y="294" font-size="11" font-weight="800" fill="#9a3412">${U.fmt(oa.db, "temp", sys)} ${tU} · ${U.fmtNum(oa.rh, 0)}%</text>
        <text x="16" y="308" font-size="9" font-weight="600" fill="#7c2d12">W ${U.fmt(oa.W, "humRatio", sys, 1)} · h ${U.fmt(oa.h, "enthalpy", sys, 1)}</text>

        <!-- SA Flow input -->
        <text x="872" y="138" font-size="10.5" font-weight="800" fill="#0369a1">${vi ? "GIÓ CẤP (SA)" : "SUPPLY AIR (SA)"}</text>
        <foreignObject x="872" y="144" width="96" height="26">
          <div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml">
            <input type="number" step="100" min="1" data-svg-field="supplyFlow" data-unit="flow" value="${Math.round(U.toDisplay(s.supplyFlow, "flow", sys))}" aria-label="SA Flow" />
            <span>${fU}</span>
          </div>
        </foreignObject>
        <text x="872" y="294" font-size="12" font-weight="800" fill="#0b5cad">${U.fmt(sa.db, "temp", sys)} ${tU}</text>
        <text x="872" y="308" font-size="9.5" font-weight="600" fill="#075985">${U.fmtNum(sa.rh, 1)}% RH · h ${U.fmt(sa.h, "enthalpy", sys, 1)}</text>

        <!-- RA Callout above RA duct -->
        <rect x="292" y="36" width="114" height="30" rx="5" fill="#ecfdf9" stroke="#14b8a6" stroke-width="1.2"/>
        <text x="349" y="49" text-anchor="middle" font-size="9.5" font-weight="800" fill="#0f766e">RA ${U.fmt(ra.db, "temp", sys)} ${tU} · ${U.fmtNum(ra.rh, 0)}%</text>
        <text x="349" y="61" text-anchor="middle" font-size="8.5" font-weight="600" fill="#115e59">${U.fmt(raFlow, "flow", sys)} ${fU} (${raPct}%)</text>

        <!-- ================== BOTTOM NODE SUMMARY STRIP ================== -->
        <rect x="16" y="370" width="948" height="34" rx="7" fill="#f8fafc" stroke="#e2e8f0"/>
        <g font-size="9.5" font-weight="700" fill="#334155">
          <circle cx="34" cy="387" r="5" fill="#c2410c"/>
          <text x="44" y="390">OA: ${U.fmt(oa.db, "temp", sys)} ${tU} / ${U.fmtNum(oa.rh, 0)}%</text>

          <circle cx="176" cy="387" r="5" fill="#d97706"/>
          <text x="186" y="390">ERW Out: ${U.fmt(oaAfterErw.db, "temp", sys)} ${tU} / ${U.fmtNum(oaAfterErw.rh, 0)}%</text>

          <circle cx="348" cy="387" r="5" fill="#4f46e5"/>
          <text x="358" y="390">MA: ${U.fmt(ma.db, "temp", sys)} ${tU} / ${U.fmtNum(ma.rh, 0)}%</text>

          <circle cx="496" cy="387" r="5" fill="#0284c7"/>
          <text x="506" y="390">Off-Coil: ${U.fmt(offCoil.db, "temp", sys)} ${tU} / ${U.fmtNum(offCoil.rh, 0)}%</text>

          <circle cx="670" cy="387" r="5" fill="#0b5cad"/>
          <text x="680" y="390">SA: ${U.fmt(sa.db, "temp", sys)} ${tU} / ${U.fmtNum(sa.rh, 1)}%</text>

          <text x="950" y="390" text-anchor="end" fill="#15803d">
            ${vi ? "Tổng tải" : "Total"}: ${U.fmtNum(qCoil / 3.5168525, 2)} TR
          </text>
        </g>
        <text x="490" y="422" text-anchor="middle" font-size="9.5" fill="#64748b">
          W (${wU}) · h (${hU}) · ${vi ? "Quạt bố trí sau coil (draw-through), mũi tên chỉ chiều chuyển động không khí và nước lạnh." : "Draw-through arrangement; arrows indicate airflow and chilled water direction."}
        </text>
      </svg>
    `;

    return {
      kpis,
      modeBadge: { cls: "summer", text: s.useErw === "yes" ? (vi ? "Chu trình AHU có thu hồi nhiệt ERW" : "AHU with Energy Recovery Wheel") : (vi ? "Chu trình AHU tiêu chuẩn" : "Standard AHU Mixing Process") },
      warnings: [],
      statesTable: {
        columns: ["OA", "After ERW", "RA", "MA (Mixed)", "Off Coil", "SA (Final)"],
        states: [oa, oaAfterErw, ra, ma, offCoil, sa]
      },
      working,
      svgHtml,
      method: vi
        ? "Chuỗi quá trình liên tiếp: (1) ERW trao đổi nhiệt OA–EA, (2) Trộn đoạn nhiệt với RA, (3) Cooling coil làm lạnh/tách ẩm đến điều kiện off-coil, (4) Quạt cấp kiểu draw-through cộng nhiệt quạt ΔT = P_fan/(ṁ·c_p)."
        : "Sequential AHU model: (1) optional ERW preconditioning, (2) adiabatic mixing with return air, (3) cooling coil to off-coil condition, (4) draw-through supply fan heat ΔT = P_fan/(ṁ·c_p).",
      assumptions: vi
        ? ["Quạt kiểu draw-through (nằm sau coil).", "Bỏ qua tổn thất nhiệt qua vỏ AHU."]
        : ["Draw-through supply fan arrangement.", "Negligible casing heat gain."],
      csvRows: [
        ["Calculator", "Full AHU System"],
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
    return `
      <div class="input-section">
        <div class="section-heading">${vi ? "Lưu lượng hệ thống" : "System Airflow"}</div>
        <div class="form-grid">
          <div class="field"><label for="f-supplyFlow">${vi ? "Tổng gió cấp (SA)" : "Supply flow"}</label><div class="input-wrap"><input id="f-supplyFlow" type="number" step="100" data-field="supplyFlow" data-unit="flow" value="${Math.round(U.toDisplay(s.supplyFlow, "flow", sys))}" /><span class="input-unit">${fU}</span></div></div>
          <div class="field"><label for="f-oaFlow">${vi ? "Gió tươi (OA)" : "Outdoor air"}</label><div class="input-wrap"><input id="f-oaFlow" type="number" step="50" data-field="oaFlow" data-unit="flow" value="${Math.round(U.toDisplay(s.oaFlow, "flow", sys))}" /><span class="input-unit">${fU}</span></div></div>
        </div>
      </div>
      <div class="input-section">
        <div class="section-heading">${vi ? "Điều kiện thiết kế (OA & RA)" : "Design Conditions"}</div>
        <div class="form-grid">
          <div class="field"><label for="f-oaDb">OA DB</label><div class="input-wrap"><input id="f-oaDb" type="number" step="0.1" data-field="oaDb" data-unit="temp" value="${U.toDisplay(s.oaDb, "temp", sys).toFixed(1)}" /><span class="input-unit">${tU}</span></div></div>
          <div class="field"><label for="f-oaWb">OA WB</label><div class="input-wrap"><input id="f-oaWb" type="number" step="0.1" data-field="oaWb" data-unit="temp" value="${U.toDisplay(s.oaWb, "temp", sys).toFixed(1)}" /><span class="input-unit">${tU}</span></div></div>
          <div class="field"><label for="f-raDb">RA DB</label><div class="input-wrap"><input id="f-raDb" type="number" step="0.1" data-field="raDb" data-unit="temp" value="${U.toDisplay(s.raDb, "temp", sys).toFixed(1)}" /><span class="input-unit">${tU}</span></div></div>
          <div class="field"><label for="f-raRh">RA RH</label><div class="input-wrap"><input id="f-raRh" type="number" step="1" data-field="raRh" data-unit="none" value="${s.raRh}" /><span class="input-unit">%</span></div></div>
        </div>
      </div>
      <div class="input-section">
        <div class="section-heading">${vi ? "Thu hồi nhiệt ERW & Coil" : "ERW & Coil"}</div>
        <div class="form-grid">
          <div class="field" style="grid-column:1/-1;">
            <select data-field="useErw">
              <option value="yes" ${s.useErw === "yes" ? "selected" : ""}>${vi ? "Có sử dụng bánh xe nhiệt (ERW)" : "Include Energy Recovery Wheel"}</option>
              <option value="no" ${s.useErw === "no" ? "selected" : ""}>${vi ? "Không dùng ERW (bypass)" : "No ERW (bypass)"}</option>
            </select>
          </div>
          <div class="field"><label for="f-offCoilDb">Off-coil DB</label><div class="input-wrap"><input id="f-offCoilDb" type="number" step="0.1" data-field="offCoilDb" data-unit="temp" value="${U.toDisplay(s.offCoilDb, "temp", sys).toFixed(1)}" /><span class="input-unit">${tU}</span></div></div>
          <div class="field"><label for="f-offCoilRh">Off-coil RH</label><div class="input-wrap"><input id="f-offCoilRh" type="number" step="1" data-field="offCoilRh" data-unit="none" value="${s.offCoilRh}" /><span class="input-unit">%</span></div></div>
        </div>
      </div>
      <button type="button" class="details-toggle" data-toggle-details>
        <span>${vi ? "Thông số chi tiết quạt & ERW" : "More details (ERW & fan)"}</span>
        <span>▾</span>
      </button>
      <div class="details-panel">
        <div class="input-section">
          <div class="form-grid">
            <div class="field"><label for="f-erwEffS">ERW εs</label><div class="input-wrap"><input id="f-erwEffS" type="number" step="1" data-field="erwEffS" data-unit="none" value="${s.erwEffS}" /><span class="input-unit">%</span></div></div>
            <div class="field"><label for="f-erwEffL">ERW εL</label><div class="input-wrap"><input id="f-erwEffL" type="number" step="1" data-field="erwEffL" data-unit="none" value="${s.erwEffL}" /><span class="input-unit">%</span></div></div>
            <div class="field"><label for="f-fanDp">${vi ? "Cột áp quạt" : "Fan ΔP"}</label><div class="input-wrap"><input id="f-fanDp" type="number" step="25" data-field="fanDp" data-unit="pressurePa" value="${Math.round(U.toDisplay(s.fanDp, "pressurePa", sys))}" /><span class="input-unit">${U.getUnit("pressurePa", sys)}</span></div></div>
            <div class="field"><label for="f-fanEff">${vi ? "Hiệu suất tổng quạt" : "Fan total eff."}</label><div class="input-wrap"><input id="f-fanEff" type="number" step="1" min="20" max="90" data-field="fanEff" data-unit="none" value="${s.fanEff}" /><span class="input-unit">%</span></div></div>
          </div>
        </div>
      </div>
    `;
  },

  handleSpecialAction() { return false; },
  onFieldChange() {}
};
