/**
 * Energy Recovery Wheel (Rotary Heat / Enthalpy Wheel) Calculator
 * Modeled closely on ASHRAE Handbook HVAC Systems & Equipment and AHRI Standard 1060.
 */

window.Calculators = window.Calculators || {};

window.Calculators.wheel = {
  id: "wheel",
  standard: "ASHRAE Fundamentals Ch.1 · AHRI 1060",
  title: (lang) =>
    lang === "vi"
      ? "Bánh xe thu hồi nhiệt (Energy Recovery Wheel)"
      : "Energy Recovery Wheel Calculator",
  subtitle: (lang) =>
    lang === "vi"
      ? "Tính toán trao đổi nhiệt hiện/ẩn, hiệu suất tổng, carryover (EATR), hệ số OACF và năng lượng thu hồi qua bánh xe nhiệt."
      : "Calculate sensible & latent recovery, total effectiveness, EATR carry-over, OACF, and plant load reduction across a rotary wheel.",

  defaults: {
    supplyFlow: 1000,   // L/s (to building)
    returnFlow: 1000,   // L/s (from building)
    altitude: 0,        // m
    secondProp: "wb",   // "wb" | "rh"
    oaDb: 46.0,         // °C
    oaSecond: 29.0,     // °C WB (or % RH)
    raDb: 24.0,         // °C
    raSecond: 17.1,     // °C WB (or % RH)
    wheelType: "enthalpy", // "enthalpy" | "sensible" | "custom"
    effS: 75,           // % sensible effectiveness
    effL: 70,           // % latent effectiveness
    oacf: 1.0,          // Outdoor Air Correction Factor
    eatr: 0,            // % Exhaust Air Transfer Ratio
    elecPrice: 2500,    // optional cost placeholder not needed, keep clean engineering params
    wheelDp: 150,       // Pa typical wheel ΔP (for reference)
    motorW: 120         // W wheel drive motor (for reference)
  },

  compute(s, sys, lang) {
    const P = window.Psychro;
    const U = window.Units;
    const vi = lang === "vi";

    const p = P.atmPressure(s.altitude);
    const oa = P.state(s.oaDb, s.oaSecond, s.secondProp, p);
    const ra = P.state(s.raDb, s.raSecond, s.secondProp, p);

    const effS = Math.min(Math.max(s.effS, 0), 100) / 100;
    const effL = Math.min(Math.max(s.effL, 0), 100) / 100;
    const oacf = Math.max(s.oacf, 1.0);
    const eatr = Math.min(Math.max(s.eatr, 0), 50) / 100;

    // Dry-air mass flows (volume flow at entering conditions)
    const mS = Math.max(s.supplyFlow, 0.001) / 1000 / oa.v; // kg/s
    const mE = Math.max(s.returnFlow, 0.001) / 1000 / ra.v; // kg/s
    const mMin = Math.min(mS, mE);
    const ratio = mMin / mS;

    // Air leaving the wheel (supply side) before EATR mixing
    const tLeaveWheel = oa.db - effS * ratio * (oa.db - ra.db);
    const wLeaveWheel = oa.W - effL * ratio * (oa.W - ra.W);
    const hLeaveWheel = P.enthalpy(tLeaveWheel, wLeaveWheel);

    // Apply EATR carry-over: fraction `eatr` of supply air is return air
    const wS = (1 - eatr) * wLeaveWheel + eatr * ra.W;
    const hS = (1 - eatr) * hLeaveWheel + eatr * ra.h;
    const tS = P.tFromHW(hS, wS);
    const sa = P.stateFromDbW(tS, wS, p);

    // Mass & energy balance for exhaust leaving
    const mO = oacf * mS;                 // outdoor air intake mass flow
    const mPurge = Math.max(0, mO - mS);  // purge + leakage mass flow to exhaust
    const mX = mE + mPurge;               // exhaust leaving mass flow

    // Energy & moisture conservation: mO*hO + mE*hR = mS*hS + mX*hX
    const wX = Math.max(0, (mO * oa.W + mE * ra.W - mS * sa.W) / mX);
    const hX = (mO * oa.h + mE * ra.h - mS * sa.h) / mX;
    const tX = P.tFromHW(hX, wX);
    const ea = P.stateFromDbW(tX, wX, p);

    // Volume flows
    const oaIntakeLs = mO * oa.v * 1000;
    const eaLeaveLs = mX * ea.v * 1000;
    const purgeLs = Math.max(0, oaIntakeLs - s.supplyFlow);

    // Energy recovered (positive in summer when outdoor air is precooled)
    const cpS = P.cp(sa.W);
    const qTotal = mS * (oa.h - sa.h);
    const qSens = mS * cpS * (oa.db - sa.db);
    const qLat = qTotal - qSens;
    const denom = mMin * (oa.h - ra.h);
    const totalEff = Math.abs(denom) > 1e-6 ? (qTotal / denom) * 100 : 0;

    // Mode detection
    let modeBadge;
    if (oa.h > ra.h + 0.2) {
      modeBadge = {
        cls: "summer",
        text: vi ? "Mùa hè · Làm mát sơ bộ gió tươi" : "Summer · Outdoor air precooled"
      };
    } else if (oa.h < ra.h - 0.2) {
      modeBadge = {
        cls: "winter",
        text: vi ? "Mùa đông · Gia nhiệt sơ bộ gió tươi" : "Winter · Outdoor air preheated"
      };
    } else {
      modeBadge = {
        cls: "neutral",
        text: vi ? "Trung hoà · Chênh enthalpy thấp" : "Neutral · Minimal enthalpy difference"
      };
    }

    const warnings = [];
    if (oa.db < 0 && ea.db < 2) {
      warnings.push(
        vi
          ? "Cảnh báo mùa đông: Nhiệt độ gió thải gần hoặc dưới 0 °C — cần kiểm tra chống đóng băng (frost control / preheat)."
          : "Winter frost note: Exhaust temperature is near or below 0 °C — check frost control requirements."
      );
    }
    if (s.wheelType === "sensible" && s.effL > 10) {
      warnings.push(
        vi
          ? "Bánh xe hiện (Sensible-only) thường có hiệu suất ẩn gần 0%."
          : "A sensible-only wheel typically has latent effectiveness near 0%."
      );
    }

    const absTot = Math.abs(qTotal);
    const kpis = [
      {
        label: vi ? "Tổng năng lượng thu hồi" : "Total energy recovered",
        value: `${U.fmt(absTot, "power", sys)} ${U.getUnit("power", sys)}`,
        sub: modeBadge.text,
        highlight: true
      },
      {
        label: vi ? "Nhiệt hiện / Nhiệt ẩn" : "Sensible / latent",
        value: `${U.fmt(Math.abs(qSens), "power", sys, 1)} / ${U.fmt(Math.abs(qLat), "power", sys, 1)} ${U.getUnit("power", sys)}`,
        sub: `${vi ? "Hiệu suất tổng" : "Total eff."}: ${U.fmtNum(totalEff, 1)}%`
      },
      {
        label: vi ? "Giảm tải lạnh cho máy" : "Load taken off plant",
        value: `${U.fmtNum(absTot / 3.5168525, 2)} TR`,
        sub: `${vi ? "Lưu lượng gió tươi" : "OA intake"}: ${U.fmt(oaIntakeLs, "flow", sys)} ${U.getUnit("flow", sys)}`
      },
      {
        label: vi ? "Gió thải ra / Gió purge" : "Exhaust leaving / Purge",
        value: `${U.fmt(eaLeaveLs, "flow", sys)} ${U.getUnit("flow", sys)}`,
        sub: `Purge & leakage: ${U.fmt(purgeLs, "flow", sys)} ${U.getUnit("flow", sys)}`
      }
    ];

    const statesTable = {
      columns: [
        vi ? "Gió tươi (OA)" : "Outdoor (OA)",
        vi ? "Gió cấp (SA)" : "Supply (SA)",
        vi ? "Gió hồi (RA)" : "Return (RA)",
        vi ? "Gió thải (EA)" : "Exhaust (EA)"
      ],
      states: [oa, sa, ra, ea]
    };

    const tUnit = U.getUnit("temp", sys);
    const wUnit = U.getUnit("humRatio", sys);
    const hUnit = U.getUnit("enthalpy", sys);
    const fUnit = U.getUnit("flow", sys);
    const pUnit = U.getUnit("pressureKpa", sys);
    const mUnit = U.getUnit("massFlow", sys);
    const pwUnit = U.getUnit("power", sys);

    const working = [
      {
        label: vi ? "Áp suất khí quyển" : "Atmospheric pressure",
        expr: `p = 101.325 × (1 − 2.25577×10⁻⁵ × ${s.altitude})^5.2559 = ${U.fmtNum(p, 3)} kPa (${U.fmt(p, "pressureKpa", sys)} ${pUnit})`
      },
      {
        label: vi ? "Trạng thái OA & RA" : "Outdoor & return air",
        expr: `W_o = ${U.fmt(oa.W, "humRatio", sys)} ${wUnit}, h_o = ${U.fmt(oa.h, "enthalpy", sys)} ${hUnit};  W_r = ${U.fmt(ra.W, "humRatio", sys)} ${wUnit}, h_r = ${U.fmt(ra.h, "enthalpy", sys)} ${hUnit}`
      },
      {
        label: vi ? "Lưu lượng khối không khí khô" : "Dry-air mass flows",
        expr: `ṁ_s = ${(s.supplyFlow / 1000).toFixed(3)} / ${oa.v.toFixed(4)} = ${U.fmt(mS, "massFlow", sys)} ${mUnit};  ṁ_e = ${(s.returnFlow / 1000).toFixed(3)} / ${ra.v.toFixed(4)} = ${U.fmt(mE, "massFlow", sys)} ${mUnit};  ṁ_min / ṁ_s = ${ratio.toFixed(3)}`
      },
      {
        label: vi ? "Sau bánh xe (phía gió cấp)" : "Leaving wheel (supply side)",
        expr: `t = ${s.oaDb.toFixed(1)} − ${effS.toFixed(2)} × ${ratio.toFixed(3)} × (${s.oaDb.toFixed(1)} − ${s.raDb.toFixed(1)}) = ${tLeaveWheel.toFixed(2)} °C;  W = ${(oa.W * 1000).toFixed(3)} − ${effL.toFixed(2)} × ${ratio.toFixed(3)} × (${(oa.W * 1000).toFixed(3)} − ${(ra.W * 1000).toFixed(3)}) = ${(wLeaveWheel * 1000).toFixed(3)} g/kg`
      },
      {
        label: "Carry-over (EATR)",
        expr: `EATR ${(eatr * 100).toFixed(1)}%: t_s = ${U.fmt(sa.db, "temp", sys)} ${tUnit}, W_s = ${U.fmt(sa.W, "humRatio", sys)} ${wUnit}, h_s = ${U.fmt(sa.h, "enthalpy", sys)} ${hUnit}`
      },
      {
        label: vi ? "Trạng thái gió thải (EA)" : "Exhaust leaving",
        expr: `ṁ_o = ${oacf.toFixed(2)} × ${mS.toFixed(4)} = ${mO.toFixed(4)} kg/s;  ṁ_x = ${mX.toFixed(4)} kg/s;  t_x = ${U.fmt(ea.db, "temp", sys)} ${tUnit}, W_x = ${U.fmt(ea.W, "humRatio", sys)} ${wUnit}, h_x = ${U.fmt(ea.h, "enthalpy", sys)} ${hUnit}`
      },
      {
        label: vi ? "Năng lượng thu hồi" : "Recovered energy",
        expr: `Q_total = ${mS.toFixed(4)} × (${oa.h.toFixed(2)} − ${sa.h.toFixed(2)}) = ${qTotal.toFixed(2)} kW${sys === "IP" ? ` (${U.fmt(qTotal, "power", sys)} ${pwUnit})` : ""};  Q_s = ${mS.toFixed(4)} × ${cpS.toFixed(4)} × (${oa.db.toFixed(1)} − ${sa.db.toFixed(2)}) = ${qSens.toFixed(2)} kW;  Q_L = ${qLat.toFixed(2)} kW`
      },
      {
        label: vi ? "Hiệu suất tổng" : "Total effectiveness",
        expr: `ε_total = ${qTotal.toFixed(2)} / (${mMin.toFixed(4)} × (${oa.h.toFixed(2)} − ${ra.h.toFixed(2)})) = ${totalEff.toFixed(1)}%`
      }
    ];

    const secondLabel = s.secondProp === "rh" ? "RH" : "WB";
    const secondUnit = s.secondProp === "rh" ? "%" : tUnit;

    const svgHtml = `
      <svg viewBox="0 0 820 350" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Energy Recovery Wheel Schematic">
        <defs>
          <marker id="arr-oa" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#c2410c"/>
          </marker>
          <marker id="arr-sa" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#0369a1"/>
          </marker>
          <marker id="arr-ra" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#0f766e"/>
          </marker>
          <marker id="arr-ea" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#6d4c41"/>
          </marker>
          <linearGradient id="wheelGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#f1f5f9"/>
            <stop offset="50%" stop-color="#cbd5e1"/>
            <stop offset="100%" stop-color="#e2e8f0"/>
          </linearGradient>
        </defs>

        <!-- Casing outline -->
        <rect x="295" y="45" width="230" height="230" rx="14" fill="#f8fafc" stroke="#64748b" stroke-width="2"/>
        <line x1="295" y1="160" x2="525" y2="160" stroke="#94a3b8" stroke-width="2" stroke-dasharray="6,4"/>

        <!-- Duct bands -->
        <rect x="25" y="72" width="270" height="66" rx="4" fill="#fff2eb" stroke="#fdba74" stroke-width="1.5"/>
        <rect x="525" y="72" width="270" height="66" rx="4" fill="#ecf7fe" stroke="#7dd3fc" stroke-width="1.5"/>
        <rect x="25" y="182" width="270" height="66" rx="4" fill="#f5f1ef" stroke="#d7ccc8" stroke-width="1.5"/>
        <rect x="525" y="182" width="270" height="66" rx="4" fill="#ecfdf9" stroke="#5eead4" stroke-width="1.5"/>

        <!-- Wheel rotor body -->
        <rect x="378" y="62" width="64" height="196" rx="6" fill="url(#wheelGrad)" stroke="#334155" stroke-width="2"/>
        <g stroke="#64748b" stroke-width="1">
          <line x1="388" y1="62" x2="388" y2="258"/>
          <line x1="398" y1="62" x2="398" y2="258"/>
          <line x1="410" y1="62" x2="410" y2="258"/>
          <line x1="422" y1="62" x2="422" y2="258"/>
          <line x1="432" y1="62" x2="432" y2="258"/>
        </g>
        <!-- Rotation indicator -->
        <ellipse cx="410" cy="160" rx="44" ry="12" fill="none" stroke="#0b5cad" stroke-width="1.8" stroke-dasharray="5,3"/>
        <text x="410" y="34" text-anchor="middle" font-size="12" font-weight="700" fill="#1e293b">
          ${vi ? "Bánh xe thu hồi nhiệt" : "Energy Recovery Wheel"}
        </text>

        <!-- Airflow arrows -->
        <line x1="38" y1="105" x2="365" y2="105" stroke="#c2410c" stroke-width="2.5" marker-end="url(#arr-oa)"/>
        <line x1="452" y1="105" x2="778" y2="105" stroke="#0369a1" stroke-width="2.5" marker-end="url(#arr-sa)"/>
        <line x1="778" y1="215" x2="452" y2="215" stroke="#0f766e" stroke-width="2.5" marker-end="url(#arr-ra)"/>
        <line x1="365" y1="215" x2="38" y2="215" stroke="#6d4c41" stroke-width="2.5" marker-end="url(#arr-ea)"/>

        <!-- OA Label & inline inputs -->
        <text x="42" y="64" font-size="12" font-weight="700" fill="#c2410c">${vi ? "Gió tươi vào (OA)" : "Outdoor air in (OA)"}</text>
        <foreignObject x="42" y="76" width="110" height="28">
          <div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml">
            <input type="number" step="0.1" data-svg-field="oaDb" data-unit="temp" value="${U.toDisplay(s.oaDb, "temp", sys).toFixed(1)}" aria-label="OA DB" />
            <span>DB ${tUnit}</span>
          </div>
        </foreignObject>
        <foreignObject x="158" y="76" width="114" height="28">
          <div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml">
            <input type="number" step="0.1" data-svg-field="oaSecond" data-unit="${s.secondProp === "rh" ? "none" : "temp"}" value="${(s.secondProp === "rh" ? s.oaSecond : U.toDisplay(s.oaSecond, "temp", sys)).toFixed(1)}" aria-label="OA ${secondLabel}" />
            <span>${secondLabel} ${secondUnit}</span>
          </div>
        </foreignObject>
        <text x="42" y="128" font-size="11" font-weight="600" fill="#9a3412">
          ${U.fmt(oa.rh, null, sys, 0)}% RH · ${U.fmt(oa.W, "humRatio", sys, 1)} ${wUnit} · ${U.fmt(oa.h, "enthalpy", sys, 1)} ${hUnit}
        </text>

        <!-- SA Output & flow input -->
        <text x="542" y="64" font-size="12" font-weight="700" fill="#0369a1">${vi ? "Gió cấp ra (SA)" : "Supply air out (SA)"}</text>
        <foreignObject x="542" y="76" width="128" height="28">
          <div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml">
            <input type="number" step="10" data-svg-field="supplyFlow" data-unit="flow" value="${Math.round(U.toDisplay(s.supplyFlow, "flow", sys))}" aria-label="Supply Flow" />
            <span>${fUnit}</span>
          </div>
        </foreignObject>
        <text x="680" y="94" font-size="13" font-weight="800" fill="#0369a1">${U.fmt(sa.db, "temp", sys)} ${tUnit}</text>
        <text x="542" y="128" font-size="11" font-weight="600" fill="#075985">
          ${U.fmtNum(sa.rh, 0)}% RH · ${U.fmt(sa.W, "humRatio", sys, 1)} ${wUnit} · ${U.fmt(sa.h, "enthalpy", sys, 1)} ${hUnit}
        </text>

        <!-- RA Label & inline inputs -->
        <text x="542" y="175" font-size="12" font-weight="700" fill="#0f766e">${vi ? "Gió hồi vào (RA)" : "Return air in (RA)"}</text>
        <foreignObject x="542" y="186" width="110" height="28">
          <div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml">
            <input type="number" step="0.1" data-svg-field="raDb" data-unit="temp" value="${U.toDisplay(s.raDb, "temp", sys).toFixed(1)}" aria-label="RA DB" />
            <span>DB ${tUnit}</span>
          </div>
        </foreignObject>
        <foreignObject x="658" y="186" width="114" height="28">
          <div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml">
            <input type="number" step="0.1" data-svg-field="raSecond" data-unit="${s.secondProp === "rh" ? "none" : "temp"}" value="${(s.secondProp === "rh" ? s.raSecond : U.toDisplay(s.raSecond, "temp", sys)).toFixed(1)}" aria-label="RA ${secondLabel}" />
            <span>${secondLabel} ${secondUnit}</span>
          </div>
        </foreignObject>
        <text x="542" y="239" font-size="11" font-weight="600" fill="#115e59">
          ${U.fmtNum(ra.rh, 0)}% RH · ${U.fmt(ra.W, "humRatio", sys, 1)} ${wUnit} · ${U.fmt(ra.h, "enthalpy", sys, 1)} ${hUnit}
        </text>

        <!-- EA Output & flow input -->
        <text x="42" y="175" font-size="12" font-weight="700" fill="#6d4c41">${vi ? "Gió thải ra (EA)" : "Exhaust air out (EA)"}</text>
        <foreignObject x="42" y="186" width="128" height="28">
          <div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml">
            <input type="number" step="10" data-svg-field="returnFlow" data-unit="flow" value="${Math.round(U.toDisplay(s.returnFlow, "flow", sys))}" aria-label="Return Flow" />
            <span>${fUnit}</span>
          </div>
        </foreignObject>
        <text x="180" y="204" font-size="13" font-weight="800" fill="#5d4037">${U.fmt(ea.db, "temp", sys)} ${tUnit}</text>
        <text x="42" y="239" font-size="11" font-weight="600" fill="#5d4037">
          ${U.fmtNum(ea.rh, 0)}% RH · ${U.fmt(ea.W, "humRatio", sys, 1)} ${wUnit} · ${U.fmt(ea.h, "enthalpy", sys, 1)} ${hUnit}
        </text>

        <!-- Wheel controls bar below casing -->
        <foreignObject x="285" y="285" width="250" height="28">
          <div class="svg-pill-group" xmlns="http://www.w3.org/1999/xhtml">
            <button type="button" class="${s.wheelType === "enthalpy" ? "active" : ""}" data-svg-preset="enthalpy">${vi ? "Enthalpy" : "Enthalpy"}</button>
            <button type="button" class="${s.wheelType === "sensible" ? "active" : ""}" data-svg-preset="sensible">${vi ? "Hiện" : "Sensible"}</button>
            <button type="button" class="${s.wheelType === "custom" ? "active" : ""}" data-svg-preset="custom">${vi ? "Tuỳ chỉnh" : "Custom"}</button>
          </div>
        </foreignObject>

        <foreignObject x="115" y="285" width="150" height="28">
          <div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml">
            <input type="number" step="1" min="0" max="100" data-svg-field="effS" data-unit="none" value="${s.effS}" aria-label="Sensible effectiveness" />
            <span>εs %</span>
          </div>
        </foreignObject>
        <foreignObject x="555" y="285" width="150" height="28">
          <div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml">
            <input type="number" step="1" min="0" max="100" data-svg-field="effL" data-unit="none" value="${s.effL}" aria-label="Latent effectiveness" />
            <span>εL %</span>
          </div>
        </foreignObject>

        <!-- Bottom summary banner -->
        <rect x="200" y="320" width="420" height="24" rx="12" fill="#eaf2fb" stroke="#bfd7f2"/>
        <text x="410" y="336" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0b5cad">
          ${vi ? "Thu hồi" : "Recovered"}: ${U.fmt(absTot, "power", sys)} ${pwUnit} (${U.fmtNum(absTot / 3.5168525, 2)} TR)  ·  ${vi ? "Hiệu suất tổng" : "Total eff."}: ${U.fmtNum(totalEff, 1)}%
        </text>
      </svg>
    `;

    const method = vi
      ? "Định nghĩa hiệu suất theo ASHRAE Handbook HVAC Systems and Equipment (chương thu hồi nhiệt không khí–không khí) và thuật ngữ định mức AHRI Standard 1060. Không khí cấp sau bánh xe: t = t_o − ε_s(ṁ_min/ṁ_s)(t_o − t_r) và W = W_o − ε_L(ṁ_min/ṁ_s)(W_o − W_r). EATR là tỷ lệ gió thải bị cuốn theo sang gió cấp. OACF là tỷ lệ gió tươi lấy vào chia cho gió cấp; phần dư (purge/rò rỉ) đi ra theo gió thải. Năng lượng thu hồi Q_total = ṁ_s(h_o − h_s), Q_s = ṁ_s c_p(t_o − t_s), Q_L = Q_total − Q_s."
      : "Effectiveness definitions from ASHRAE Handbook HVAC Systems and Equipment (air-to-air energy recovery chapter) and AHRI Standard 1060 rating terms. Supply leaving wheel: t = t_o − ε_s(ṁ_min/ṁ_s)(t_o − t_r) and W = W_o − ε_L(ṁ_min/ṁ_s)(W_o − W_r). EATR mixes return air into supply by humidity ratio and enthalpy. OACF = outdoor intake / supply airflow, with purge and leakage leaving with exhaust. Exhaust state follows mass and energy conservation.";

    const assumptions = vi
      ? [
          "Áp dụng cho một bánh xe thu hồi nhiệt ở trạng thái ổn định với hiệu suất cho trước từ nhà sản xuất.",
          "Giá trị mẫu (enthalpy: 70–80% hiện, 60–75% ẩn; sensible-only: ~0% ẩn) dùng cho nghiên cứu sơ bộ, cần xác nhận lại khi chọn thiết bị.",
          "Lưu lượng là lưu lượng thể tích tại điều kiện không khí đi vào; lưu lượng khối khô ṁ = V / v.",
          "Nhiệt quạt, tổn thất áp suất bánh xe và công suất motor chưa cộng vào tải lạnh."
        ]
      : [
          "Applies to one energy recovery wheel at steady state with manufacturer-rated effectiveness at design airflows.",
          "Typical presets (enthalpy wheel ~70–80% sensible & 60–75% latent; sensible-only ~0% latent) are starting points, not product data.",
          "Airflows are volume flows at entering conditions; dry-air mass flow ṁ = V / v.",
          "Fan heat, wheel pressure drop, and drive motor power are not included."
        ];

    const csvRows = [
      ["Calculator", "Energy Recovery Wheel"],
      ["Standard", this.standard],
      [],
      ["Input", "Value", "Unit"],
      ["Supply airflow", U.toDisplay(s.supplyFlow, "flow", sys).toFixed(1), fUnit],
      ["Return airflow", U.toDisplay(s.returnFlow, "flow", sys).toFixed(1), fUnit],
      ["Altitude", U.toDisplay(s.altitude, "alt", sys).toFixed(0), U.getUnit("alt", sys)],
      ["Sensible effectiveness", s.effS, "%"],
      ["Latent effectiveness", s.effL, "%"],
      ["OACF", s.oacf, "-"],
      ["EATR", s.eatr, "%"],
      [],
      ["Result", "Value", "Unit"],
      ["Total energy recovered", U.toDisplay(qTotal, "power", sys).toFixed(2), pwUnit],
      ["Sensible recovered", U.toDisplay(qSens, "power", sys).toFixed(2), pwUnit],
      ["Latent recovered", U.toDisplay(qLat, "power", sys).toFixed(2), pwUnit],
      ["Plant load reduction", (qTotal / 3.5168525).toFixed(2), "TR"],
      ["Total effectiveness", totalEff.toFixed(1), "%"]
    ];

    return { kpis, modeBadge, warnings, statesTable, working, svgHtml, method, assumptions, csvRows };
  },

  renderInputs(s, sys, lang) {
    const U = window.Units;
    const vi = lang === "vi";
    const tU = U.getUnit("temp", sys);
    const fU = U.getUnit("flow", sys);
    const aU = U.getUnit("alt", sys);
    const spLbl = s.secondProp === "rh" ? (vi ? "Độ ẩm (RH)" : "Relative humidity") : (vi ? "Bầu ướt (WB)" : "Wet bulb");
    const spUnit = s.secondProp === "rh" ? "%" : tU;
    const spVal = s.secondProp === "rh" ? s.oaSecond : U.toDisplay(s.oaSecond, "temp", sys);
    const raSpVal = s.secondProp === "rh" ? s.raSecond : U.toDisplay(s.raSecond, "temp", sys);

    return `
      <div class="input-section">
        <div class="section-heading">${vi ? "Lưu lượng & cao độ" : "Airflow & Site"}</div>
        <div class="form-grid">
          <div class="field">
            <label for="f-supplyFlow">${vi ? "Gió cấp (tới phòng)" : "Supply airflow"}</label>
            <div class="input-wrap">
              <input id="f-supplyFlow" type="number" step="10" min="1" data-field="supplyFlow" data-unit="flow" value="${Math.round(U.toDisplay(s.supplyFlow, "flow", sys))}" />
              <span class="input-unit">${fU}</span>
            </div>
          </div>
          <div class="field">
            <label for="f-returnFlow">${vi ? "Gió hồi (từ phòng)" : "Return airflow"}</label>
            <div class="input-wrap">
              <input id="f-returnFlow" type="number" step="10" min="1" data-field="returnFlow" data-unit="flow" value="${Math.round(U.toDisplay(s.returnFlow, "flow", sys))}" />
              <span class="input-unit">${fU}</span>
            </div>
          </div>
          <div class="field" style="grid-column: 1 / -1;">
            <label for="f-altitude">${vi ? "Cao độ công trình" : "Site altitude"}</label>
            <div class="input-wrap">
              <input id="f-altitude" type="number" step="50" min="0" data-field="altitude" data-unit="alt" value="${Math.round(U.toDisplay(s.altitude, "alt", sys))}" />
              <span class="input-unit">${aU}</span>
            </div>
          </div>
        </div>
      </div>

      <div class="input-section">
        <div class="section-heading">${vi ? "Thông số ẩm thứ hai" : "Second property"}</div>
        <div class="radio-pills">
          <button type="button" class="${s.secondProp === "wb" ? "active" : ""}" data-set-second="wb">${vi ? "Bầu ướt (WB)" : "Wet bulb (WB)"}</button>
          <button type="button" class="${s.secondProp === "rh" ? "active" : ""}" data-set-second="rh">${vi ? "Độ ẩm (RH)" : "Relative humidity (RH)"}</button>
        </div>
      </div>

      <div class="input-section">
        <div class="section-heading"><span><span class="section-dot" style="background:var(--oa-color)"></span>${vi ? "Gió tươi ngoài trời (OA)" : "Outdoor air (entering)"}</span></div>
        <div class="form-grid">
          <div class="field">
            <label for="f-oaDb">${vi ? "Bầu khô (DB)" : "Dry bulb"}</label>
            <div class="input-wrap">
              <input id="f-oaDb" type="number" step="0.1" data-field="oaDb" data-unit="temp" value="${U.toDisplay(s.oaDb, "temp", sys).toFixed(1)}" />
              <span class="input-unit">${tU}</span>
            </div>
          </div>
          <div class="field">
            <label for="f-oaSecond">${spLbl}</label>
            <div class="input-wrap">
              <input id="f-oaSecond" type="number" step="0.1" data-field="oaSecond" data-unit="${s.secondProp === "rh" ? "none" : "temp"}" value="${spVal.toFixed(1)}" />
              <span class="input-unit">${spUnit}</span>
            </div>
          </div>
        </div>
      </div>

      <div class="input-section">
        <div class="section-heading"><span><span class="section-dot" style="background:var(--ra-color)"></span>${vi ? "Gió hồi từ phòng (RA)" : "Return air (from building)"}</span></div>
        <div class="form-grid">
          <div class="field">
            <label for="f-raDb">${vi ? "Bầu khô (DB)" : "Dry bulb"}</label>
            <div class="input-wrap">
              <input id="f-raDb" type="number" step="0.1" data-field="raDb" data-unit="temp" value="${U.toDisplay(s.raDb, "temp", sys).toFixed(1)}" />
              <span class="input-unit">${tU}</span>
            </div>
          </div>
          <div class="field">
            <label for="f-raSecond">${spLbl}</label>
            <div class="input-wrap">
              <input id="f-raSecond" type="number" step="0.1" data-field="raSecond" data-unit="${s.secondProp === "rh" ? "none" : "temp"}" value="${raSpVal.toFixed(1)}" />
              <span class="input-unit">${spUnit}</span>
            </div>
          </div>
        </div>
      </div>

      <div class="input-section">
        <div class="section-heading">${vi ? "Bánh xe nhiệt" : "Wheel"}</div>
        <div class="form-grid form-grid-1" style="margin-bottom:10px;">
          <div class="field">
            <label for="f-wheelType">${vi ? "Loại bánh xe" : "Wheel type"}</label>
            <select id="f-wheelType" data-field="wheelType">
              <option value="enthalpy" ${s.wheelType === "enthalpy" ? "selected" : ""}>${vi ? "Bánh xe Enthalpy (điển hình: 75% / 70%)" : "Enthalpy wheel (typical: 75% / 70%)"}</option>
              <option value="sensible" ${s.wheelType === "sensible" ? "selected" : ""}>${vi ? "Bánh xe hiện Sensible-only (75% / 0%)" : "Sensible-only wheel (typical: 75% / 0%)"}</option>
              <option value="custom" ${s.wheelType === "custom" ? "selected" : ""}>${vi ? "Tuỳ chỉnh" : "Custom"}</option>
            </select>
          </div>
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="f-effS">${vi ? "Hiệu suất hiện (εs)" : "Sensible eff. (εs)"}</label>
            <div class="input-wrap">
              <input id="f-effS" type="number" step="1" min="0" max="100" data-field="effS" data-unit="none" value="${s.effS}" />
              <span class="input-unit">%</span>
            </div>
          </div>
          <div class="field">
            <label for="f-effL">${vi ? "Hiệu suất ẩn (εL)" : "Latent eff. (εL)"}</label>
            <div class="input-wrap">
              <input id="f-effL" type="number" step="1" min="0" max="100" data-field="effL" data-unit="none" value="${s.effL}" />
              <span class="input-unit">%</span>
            </div>
          </div>
        </div>
      </div>

      <button type="button" class="details-toggle" data-toggle-details>
        <span>${vi ? "Thông số chi tiết (2 thông số)" : "More details (2 more inputs)"}</span>
        <span>▾</span>
      </button>
      <div class="details-panel">
        <div class="input-section">
          <div class="form-grid">
            <div class="field">
              <label for="f-oacf">OACF (${vi ? "gió tươi ÷ gió cấp" : "OA ÷ supply"})</label>
              <div class="input-wrap">
                <input id="f-oacf" type="number" step="0.01" min="1" max="1.5" data-field="oacf" data-unit="none" value="${s.oacf}" />
                <span class="input-unit">−</span>
              </div>
            </div>
            <div class="field">
              <label for="f-eatr">EATR (${vi ? "tỷ lệ rò gió thải" : "carry-over"})</label>
              <div class="input-wrap">
                <input id="f-eatr" type="number" step="0.5" min="0" max="30" data-field="eatr" data-unit="none" value="${s.eatr}" />
                <span class="input-unit">%</span>
              </div>
            </div>
          </div>
          <p class="hidden-note">${vi ? "Mặc định: OACF = 1.00, EATR = 0% (không rò rỉ chéo)." : "Default: OACF = 1.00, EATR = 0% (zero carry-over)."}</p>
        </div>
      </div>
    `;
  },

  handleSpecialAction(action, value, s) {
    if (action === "preset") {
      s.wheelType = value;
      if (value === "enthalpy") {
        s.effS = 75;
        s.effL = 70;
      } else if (value === "sensible") {
        s.effS = 75;
        s.effL = 0;
      }
      return true;
    }
    if (action === "secondProp") {
      if (s.secondProp === value) return false;
      const P = window.Psychro;
      const p = P.atmPressure(s.altitude);
      const oa = P.state(s.oaDb, s.oaSecond, s.secondProp, p);
      const ra = P.state(s.raDb, s.raSecond, s.secondProp, p);
      s.secondProp = value;
      s.oaSecond = Number((value === "rh" ? oa.rh : oa.wb).toFixed(1));
      s.raSecond = Number((value === "rh" ? ra.rh : ra.wb).toFixed(1));
      return true;
    }
    return false;
  },

  onFieldChange(field, s) {
    if (field === "wheelType") {
      if (s.wheelType === "enthalpy") {
        s.effS = 75;
        s.effL = 70;
      } else if (s.wheelType === "sensible") {
        s.effS = 75;
        s.effL = 0;
      }
    } else if (field === "effS" || field === "effL") {
      s.wheelType = "custom";
    }
  }
};
