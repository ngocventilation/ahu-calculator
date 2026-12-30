/**
 * Air Mixing Box Calculator (Adiabatic mixing of OA and RA)
 */

window.Calculators = window.Calculators || {};

window.Calculators.mixing = {
  id: "mixing",
  standard: "ASHRAE Fundamentals Ch.1",
  title: (lang) =>
    lang === "vi" ? "Buồng trộn gió (Mixing Box: OA + RA)" : "Air Mixing Box Calculator",
  subtitle: (lang) =>
    lang === "vi"
      ? "Tính trạng thái gió hỗn hợp (Mixed Air) từ gió tươi và gió hồi theo cân bằng khối lượng, ẩm và năng lượng."
      : "Calculate adiabatic mixed air state from outdoor and return airstreams using mass and energy conservation.",

  defaults: {
    oaFlow: 500,     // L/s
    raFlow: 1500,    // L/s
    altitude: 0,     // m
    secondProp: "wb",
    oaDb: 35.0,
    oaSecond: 27.0,
    raDb: 24.0,
    raSecond: 17.0
  },

  compute(s, sys, lang) {
    const P = window.Psychro;
    const U = window.Units;
    const vi = lang === "vi";

    const p = P.atmPressure(s.altitude);
    const oa = P.state(s.oaDb, s.oaSecond, s.secondProp, p);
    const ra = P.state(s.raDb, s.raSecond, s.secondProp, p);

    const mO = Math.max(s.oaFlow, 0) / 1000 / oa.v;
    const mR = Math.max(s.raFlow, 0) / 1000 / ra.v;
    const mT = Math.max(mO + mR, 1e-6);

    const wM = (mO * oa.W + mR * ra.W) / mT;
    const hM = (mO * oa.h + mR * ra.h) / mT;
    const ma = P.stateFromHW(hM, wM, p, true);
    const oaPct = (mO / mT) * 100;
    const mixFlowLs = mT * ma.v * 1000;

    const tU = U.getUnit("temp", sys);
    const fU = U.getUnit("flow", sys);
    const wU = U.getUnit("humRatio", sys);
    const hU = U.getUnit("enthalpy", sys);

    const kpis = [
      {
        label: vi ? "Nhiệt độ gió trộn (MA)" : "Mixed air dry bulb",
        value: `${U.fmt(ma.db, "temp", sys)} ${tU}`,
        sub: `WB ${U.fmt(ma.wb, "temp", sys)} ${tU} · RH ${U.fmtNum(ma.rh, 1)}%`,
        highlight: true
      },
      {
        label: vi ? "Tỷ lệ gió tươi (OA)" : "Outdoor air fraction",
        value: `${U.fmtNum(oaPct, 1)}%`,
        sub: `RA: ${U.fmtNum(100 - oaPct, 1)}%`
      },
      {
        label: vi ? "Lưu lượng gió trộn" : "Mixed airflow",
        value: `${U.fmt(mixFlowLs, "flow", sys)} ${fU}`,
        sub: `ṁ = ${mT.toFixed(4)} kg/s`
      },
      {
        label: vi ? "Độ ẩm & Enthalpy MA" : "Humidity & Enthalpy",
        value: `${U.fmt(ma.W, "humRatio", sys)} ${wU}`,
        sub: `h = ${U.fmt(ma.h, "enthalpy", sys)} ${hU}`
      }
    ];

    const working = [
      { label: vi ? "Lưu lượng khối khô" : "Dry-air mass flows", expr: `ṁ_o = ${mO.toFixed(4)} kg/s;  ṁ_r = ${mR.toFixed(4)} kg/s;  ṁ_mix = ${mT.toFixed(4)} kg/s` },
      { label: vi ? "Cân bằng ẩm" : "Moisture balance", expr: `W_m = (ṁ_o·W_o + ṁ_r·W_r) / ṁ_mix = ${(wM * 1000).toFixed(3)} g/kg` },
      { label: vi ? "Cân bằng năng lượng" : "Energy balance", expr: `h_m = (ṁ_o·h_o + ṁ_r·h_r) / ṁ_mix = ${hM.toFixed(2)} kJ/kg → t_m = ${ma.db.toFixed(2)} °C` }
    ];

    const svgHtml = `
      <svg viewBox="0 0 760 250" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Mixing Box Schematic">
        <rect x="40" y="38" width="240" height="65" rx="4" fill="#fff2eb" stroke="#fdba74"/>
        <rect x="40" y="142" width="240" height="65" rx="4" fill="#ecfdf9" stroke="#5eead4"/>
        <rect x="280" y="38" width="160" height="169" rx="10" fill="#f1f5f9" stroke="#334155" stroke-width="2"/>
        <rect x="440" y="80" width="280" height="86" rx="4" fill="#eef2ff" stroke="#93c5fd"/>
        <text x="360" y="128" text-anchor="middle" font-size="13" font-weight="700" fill="#1e293b">MIXING BOX</text>

        <text x="55" y="59" font-size="11.5" font-weight="700" fill="#c2410c">OA (${U.fmtNum(oaPct, 0)}%)</text>
        <foreignObject x="55" y="66" width="105" height="28"><div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml"><input type="number" step="0.1" data-svg-field="oaDb" data-unit="temp" value="${U.toDisplay(s.oaDb, "temp", sys).toFixed(1)}"/><span>${tU}</span></div></foreignObject>
        <foreignObject x="166" y="66" width="102" height="28"><div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml"><input type="number" step="50" data-svg-field="oaFlow" data-unit="flow" value="${Math.round(U.toDisplay(s.oaFlow, "flow", sys))}"/><span>${fU}</span></div></foreignObject>

        <text x="55" y="163" font-size="11.5" font-weight="700" fill="#0f766e">RA (${U.fmtNum(100 - oaPct, 0)}%)</text>
        <foreignObject x="55" y="170" width="105" height="28"><div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml"><input type="number" step="0.1" data-svg-field="raDb" data-unit="temp" value="${U.toDisplay(s.raDb, "temp", sys).toFixed(1)}"/><span>${tU}</span></div></foreignObject>
        <foreignObject x="166" y="170" width="102" height="28"><div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml"><input type="number" step="50" data-svg-field="raFlow" data-unit="flow" value="${Math.round(U.toDisplay(s.raFlow, "flow", sys))}"/><span>${fU}</span></div></foreignObject>

        <text x="462" y="106" font-size="12" font-weight="700" fill="#1d4ed8">${vi ? "Gió trộn (MA)" : "Mixed Air (MA)"}</text>
        <text x="462" y="132" font-size="18" font-weight="800" fill="#0b5cad">${U.fmt(ma.db, "temp", sys)} ${tU} · ${U.fmtNum(ma.rh, 1)}% RH</text>
        <text x="462" y="152" font-size="11" font-weight="600" fill="#334155">${U.fmt(mixFlowLs, "flow", sys)} ${fU} · W ${U.fmt(ma.W, "humRatio", sys, 1)} ${wU} · h ${U.fmt(ma.h, "enthalpy", sys, 1)} ${hU}</text>
      </svg>
    `;

    return {
      kpis,
      modeBadge: { cls: "neutral", text: ma.saturated ? (vi ? "Bão hoà sương mù (fog zone)" : "Saturated mixing") : (vi ? "Trộn đoạn nhiệt (Adiabatic mixing)" : "Adiabatic mixing") },
      warnings: ma.saturated ? [vi ? "Gió trộn rơi vào vùng bão hoà (ngưng tụ sương)." : "Mixed air state is saturated (fogging)."] : [],
      statesTable: {
        columns: ["OA", "RA", vi ? "Gió trộn (MA)" : "Mixed (MA)"],
        states: [oa, ra, ma]
      },
      working,
      svgHtml,
      method: vi
        ? "Quá trình trộn đoạn nhiệt hai dòng khí theo lưu lượng khối không khí khô: W_m = (ṁ_o·W_o + ṁ_r·W_r)/ṁ_t và h_m = (ṁ_o·h_o + ṁ_r·h_r)/ṁ_t."
        : "Adiabatic mixing of two moist-air streams by dry-air mass flow: W_m = (ṁ_o·W_o + ṁ_r·W_r)/ṁ_t and h_m = (ṁ_o·h_o + ṁ_r·h_r)/ṁ_t.",
      assumptions: vi
        ? ["Không có tổn thất nhiệt qua vỏ buồng trộn.", "Nếu điểm trộn nằm ngoài đường bão hoà 100% RH sẽ được chiếu về đường bão hoà."]
        : ["No heat loss through mixing box casing.", "Supersaturated states are clamped to the 100% RH saturation line."],
      csvRows: [
        ["Calculator", "Mixing Box"],
        ["OA fraction", oaPct.toFixed(1), "%"],
        ["MA DB", U.toDisplay(ma.db, "temp", sys).toFixed(2), tU],
        ["MA RH", ma.rh.toFixed(1), "%"],
        ["MA W", U.toDisplay(ma.W, "humRatio", sys).toFixed(2), wU],
        ["MA h", U.toDisplay(ma.h, "enthalpy", sys).toFixed(2), hU]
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
        <div class="section-heading"><span><span class="section-dot" style="background:var(--oa-color)"></span>${vi ? "Gió tươi (OA)" : "Outdoor Air (OA)"}</span></div>
        <div class="form-grid">
          <div class="field"><label for="f-oaFlow">${vi ? "Lưu lượng OA" : "OA Flow"}</label><div class="input-wrap"><input id="f-oaFlow" type="number" step="50" min="0" data-field="oaFlow" data-unit="flow" value="${Math.round(U.toDisplay(s.oaFlow, "flow", sys))}" /><span class="input-unit">${fU}</span></div></div>
          <div class="field"><label for="f-altitude">${vi ? "Cao độ" : "Altitude"}</label><div class="input-wrap"><input id="f-altitude" type="number" step="50" min="0" data-field="altitude" data-unit="alt" value="${Math.round(U.toDisplay(s.altitude, "alt", sys))}" /><span class="input-unit">${U.getUnit("alt", sys)}</span></div></div>
          <div class="field"><label for="f-oaDb">DB</label><div class="input-wrap"><input id="f-oaDb" type="number" step="0.1" data-field="oaDb" data-unit="temp" value="${U.toDisplay(s.oaDb, "temp", sys).toFixed(1)}" /><span class="input-unit">${tU}</span></div></div>
          <div class="field"><label for="f-oaSecond">${s.secondProp === "rh" ? "RH" : "WB"}</label><div class="input-wrap"><input id="f-oaSecond" type="number" step="0.1" data-field="oaSecond" data-unit="${s.secondProp === "rh" ? "none" : "temp"}" value="${(s.secondProp === "rh" ? s.oaSecond : U.toDisplay(s.oaSecond, "temp", sys)).toFixed(1)}" /><span class="input-unit">${s.secondProp === "rh" ? "%" : tU}</span></div></div>
        </div>
      </div>
      <div class="input-section">
        <div class="section-heading"><span><span class="section-dot" style="background:var(--ra-color)"></span>${vi ? "Gió hồi (RA)" : "Return Air (RA)"}</span></div>
        <div class="form-grid">
          <div class="field" style="grid-column:1/-1;"><label for="f-raFlow">${vi ? "Lưu lượng RA" : "RA Flow"}</label><div class="input-wrap"><input id="f-raFlow" type="number" step="50" min="0" data-field="raFlow" data-unit="flow" value="${Math.round(U.toDisplay(s.raFlow, "flow", sys))}" /><span class="input-unit">${fU}</span></div></div>
          <div class="field"><label for="f-raDb">DB</label><div class="input-wrap"><input id="f-raDb" type="number" step="0.1" data-field="raDb" data-unit="temp" value="${U.toDisplay(s.raDb, "temp", sys).toFixed(1)}" /><span class="input-unit">${tU}</span></div></div>
          <div class="field"><label for="f-raSecond">${s.secondProp === "rh" ? "RH" : "WB"}</label><div class="input-wrap"><input id="f-raSecond" type="number" step="0.1" data-field="raSecond" data-unit="${s.secondProp === "rh" ? "none" : "temp"}" value="${(s.secondProp === "rh" ? s.raSecond : U.toDisplay(s.raSecond, "temp", sys)).toFixed(1)}" /><span class="input-unit">${s.secondProp === "rh" ? "%" : tU}</span></div></div>
        </div>
      </div>
    `;
  },

  handleSpecialAction() { return false; },
  onFieldChange() {}
};
