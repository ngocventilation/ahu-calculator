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

    const svgHtml = `
      <svg viewBox="0 0 860 240" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Full AHU Process Schematic">
        <!-- Air path -->
        <rect x="20" y="90" width="820" height="72" rx="8" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.5"/>
        <!-- OA block -->
        <rect x="20" y="90" width="125" height="72" rx="6" fill="#fff2eb" stroke="#fdba74"/>
        <text x="82" y="112" text-anchor="middle" font-size="11" font-weight="700" fill="#c2410c">OA</text>
        <text x="82" y="131" text-anchor="middle" font-size="12" font-weight="800" fill="#9a3412">${U.fmt(oa.db, "temp", sys)} ${tU}</text>
        <text x="82" y="148" text-anchor="middle" font-size="10" fill="#9a3412">${U.fmt(oaFlow, "flow", sys)} ${fU}</text>

        <!-- ERW block -->
        <rect x="165" y="75" width="105" height="102" rx="8" fill="${s.useErw === "yes" ? "#e0f2fe" : "#f1f5f9"}" stroke="${s.useErw === "yes" ? "#0284c7" : "#cbd5e1"}" stroke-width="2"/>
        <text x="217" y="115" text-anchor="middle" font-size="11" font-weight="700" fill="${s.useErw === "yes" ? "#0369a1" : "#64748b"}">ERW</text>
        <text x="217" y="134" text-anchor="middle" font-size="10.5" font-weight="700" fill="#0f172a">${s.useErw === "yes" ? `${U.fmt(oaAfterErw.db, "temp", sys)} ${tU}` : "BYPASS"}</text>
        <text x="217" y="150" text-anchor="middle" font-size="9.5" fill="#475569">${s.useErw === "yes" ? `-${U.fmt(erwSavedKw, "power", sys, 1)} ${pwU}` : ""}</text>

        <!-- RA inlet from top -->
        <rect x="305" y="20" width="90" height="58" rx="6" fill="#ecfdf9" stroke="#5eead4"/>
        <text x="350" y="42" text-anchor="middle" font-size="10.5" font-weight="700" fill="#0f766e">RA ${U.fmt(ra.db, "temp", sys)} ${tU}</text>
        <text x="350" y="59" text-anchor="middle" font-size="9.5" fill="#115e59">${U.fmt(raFlow, "flow", sys)} ${fU}</text>
        <line x1="350" y1="78" x2="350" y2="90" stroke="#0f766e" stroke-width="2"/>

        <!-- Mixing -->
        <rect x="300" y="90" width="100" height="72" fill="#eef2ff" stroke="#818cf8" stroke-width="1.5"/>
        <text x="350" y="115" text-anchor="middle" font-size="10.5" font-weight="700" fill="#3730a3">MIX (MA)</text>
        <text x="350" y="135" text-anchor="middle" font-size="12" font-weight="800" fill="#1e3a8a">${U.fmt(ma.db, "temp", sys)} ${tU}</text>
        <text x="350" y="150" text-anchor="middle" font-size="9.5" fill="#3730a3">${U.fmtNum(ma.rh, 0)}% RH</text>

        <!-- Cooling Coil -->
        <rect x="430" y="72" width="110" height="108" rx="8" fill="#dbeafe" stroke="#2563eb" stroke-width="2"/>
        <text x="485" y="112" text-anchor="middle" font-size="10.5" font-weight="700" fill="#1e40af">COOLING COIL</text>
        <text x="485" y="132" text-anchor="middle" font-size="12" font-weight="800" fill="#0b5cad">${U.fmt(qCoil, "power", sys, 1)} ${pwU}</text>
        <text x="485" y="150" text-anchor="middle" font-size="9.5" fill="#1e3a8a">Off: ${U.fmt(offCoil.db, "temp", sys)} ${tU}</text>

        <!-- Supply Fan -->
        <circle cx="622" cy="126" r="36" fill="#fef3c7" stroke="#d97706" stroke-width="2"/>
        <text x="622" y="122" text-anchor="middle" font-size="10" font-weight="700" fill="#92400e">FAN</text>
        <text x="622" y="138" text-anchor="middle" font-size="10" font-weight="800" fill="#78350f">${U.fmt(fanPowerKw, "power", sys, 1)} ${pwU}</text>

        <!-- SA output -->
        <rect x="688" y="90" width="152" height="72" rx="6" fill="#ecf7fe" stroke="#0284c7" stroke-width="1.5"/>
        <text x="764" y="112" text-anchor="middle" font-size="11" font-weight="700" fill="#0369a1">${vi ? "Gió cấp (SA)" : "Supply Air (SA)"}</text>
        <text x="764" y="132" text-anchor="middle" font-size="13.5" font-weight="800" fill="#0b5cad">${U.fmt(sa.db, "temp", sys)} ${tU}</text>
        <text x="764" y="150" text-anchor="middle" font-size="10" fill="#075985">${U.fmtNum(sa.rh, 1)}% RH · ${U.fmt(s.supplyFlow, "flow", sys)} ${fU}</text>

        <!-- Footer caption -->
        <text x="430" y="212" text-anchor="middle" font-size="11.5" font-weight="700" fill="#334155">
          ${vi ? "Tổng tải coil" : "Coil Load"}: ${U.fmt(qCoil, "power", sys)} ${pwU} (${U.fmtNum(qCoil / 3.5168525, 2)} TR)  ·  SFP: ${U.fmt(sfp, "sfp", sys)} ${U.getUnit("sfp", sys)}  ·  CHW: ${U.fmt(chwLs, "waterFlow", sys)} ${U.getUnit("waterFlow", sys)}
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
