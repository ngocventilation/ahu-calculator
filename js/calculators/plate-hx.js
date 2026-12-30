/**
 * Fixed Plate Heat Exchanger (Cross-flow / Counterflow, Direct ε or ε-NTU)
 * ASHRAE Fundamentals Ch. 4 Heat Transfer & HVAC Systems and Equipment.
 */

window.Calculators = window.Calculators || {};

window.Calculators.plate = {
  id: "plate",
  standard: "ASHRAE Fundamentals Ch.4 · AHRI 1060",
  title: (lang) =>
    lang === "vi" ? "Bộ trao đổi nhiệt tấm (Plate Heat Exchanger)" : "Plate Heat Exchanger Calculator",
  subtitle: (lang) =>
    lang === "vi"
      ? "Trao đổi nhiệt hiện giữa gió tươi và gió thải qua tấm nhôm/nhựa, hỗ trợ dòng chéo (cross-flow), ngược chiều (counterflow) và phương pháp ε-NTU."
      : "Sensible air-to-air recovery across fixed plates with cross-flow/counterflow ε-NTU and condensation check.",

  defaults: {
    supplyFlow: 1000,   // L/s
    exhaustFlow: 1000,  // L/s
    altitude: 0,        // m
    secondProp: "wb",
    oaDb: 40.0,
    oaSecond: 26.0,
    raDb: 24.0,
    raSecond: 17.0,
    arrangement: "counterflow", // "crossflow" | "counterflow"
    effMode: "direct",          // "direct" | "ntu"
    effS: 72,                   // %
    uValue: 35,                 // W/m²·K
    area: 120                   // m²
  },

  compute(s, sys, lang) {
    const P = window.Psychro;
    const U = window.Units;
    const vi = lang === "vi";

    const p = P.atmPressure(s.altitude);
    const oa = P.state(s.oaDb, s.oaSecond, s.secondProp, p);
    const ra = P.state(s.raDb, s.raSecond, s.secondProp, p);

    const mS = Math.max(s.supplyFlow, 0.001) / 1000 / oa.v;
    const mE = Math.max(s.exhaustFlow, 0.001) / 1000 / ra.v;
    const Cs = mS * P.cp(oa.W); // kW/K
    const Ce = mE * P.cp(ra.W); // kW/K
    const Cmin = Math.min(Cs, Ce);
    const Cmax = Math.max(Cs, Ce);
    const Cr = Cmax > 0 ? Cmin / Cmax : 0;

    let eps = Math.min(Math.max(s.effS, 0), 100) / 100;
    let ntu = 0;
    if (s.effMode === "ntu") {
      ntu = (s.uValue * s.area) / 1000 / Math.max(Cmin, 1e-6);
      if (s.arrangement === "counterflow") {
        if (Math.abs(1 - Cr) < 1e-4) eps = ntu / (1 + ntu);
        else {
          const expTerm = Math.exp(-ntu * (1 - Cr));
          eps = (1 - expTerm) / (1 - Cr * expTerm);
        }
      } else {
        // Cross-flow both fluids unmixed (ASHRAE Fundamentals Ch.4)
        eps = 1 - Math.exp((Math.pow(ntu, 0.22) / Math.max(Cr, 1e-4)) * (Math.exp(-Cr * Math.pow(ntu, 0.78)) - 1));
      }
      eps = Math.min(Math.max(eps, 0), 0.99);
    }

    const q = eps * Cmin * (oa.db - ra.db);
    const tS = oa.db - q / Cs;
    const tX = ra.db + q / Ce;

    // Sensible only: humidity ratio unchanged
    const sa = P.stateFromDbW(tS, oa.W, p);
    const ea = P.stateFromDbW(tX, ra.W, p);

    const warnings = [];
    if (sa.db <= oa.dp) {
      warnings.push(
        vi
          ? `Cảnh báo đọng sương phía gió cấp: t_s (${U.fmt(sa.db, "temp", sys)} ${U.getUnit("temp", sys)}) ≤ điểm sương OA (${U.fmt(oa.dp, "temp", sys)}).`
          : `Condensation warning on supply side: leaving DB ≤ outdoor dew point.`
      );
    }
    if (ea.db <= ra.dp) {
      warnings.push(
        vi
          ? `Cảnh báo đọng sương phía gió thải: t_x (${U.fmt(ea.db, "temp", sys)} ${U.getUnit("temp", sys)}) ≤ điểm sương RA (${U.fmt(ra.dp, "temp", sys)}).`
          : `Condensation warning on exhaust side: leaving DB ≤ return dew point.`
      );
    }

    const pwU = U.getUnit("power", sys);
    const tU = U.getUnit("temp", sys);
    const modeBadge = {
      cls: q >= 0 ? "summer" : "winter",
      text: q >= 0
        ? (vi ? "Mùa hè · Thu hồi nhiệt hiện" : "Summer · Sensible precooling")
        : (vi ? "Mùa đông · Thu hồi nhiệt hiện" : "Winter · Sensible preheating")
    };

    const kpis = [
      {
        label: vi ? "Nhiệt hiện thu hồi" : "Sensible heat recovered",
        value: `${U.fmt(Math.abs(q), "power", sys)} ${pwU}`,
        sub: `${U.fmtNum(Math.abs(q) / 3.5168525, 2)} TR`,
        highlight: true
      },
      {
        label: vi ? "Gió cấp sau PHE" : "Supply air leaving",
        value: `${U.fmt(sa.db, "temp", sys)} ${tU}`,
        sub: `RH ${U.fmtNum(sa.rh, 1)}%`
      },
      {
        label: vi ? "Gió thải sau PHE" : "Exhaust air leaving",
        value: `${U.fmt(ea.db, "temp", sys)} ${tU}`,
        sub: `RH ${U.fmtNum(ea.rh, 1)}%`
      },
      {
        label: vi ? "Hiệu suất hiện (ε)" : "Sensible effectiveness",
        value: `${U.fmtNum(eps * 100, 1)}%`,
        sub: s.effMode === "ntu" ? `NTU = ${ntu.toFixed(2)}, Cr = ${Cr.toFixed(2)}` : (s.arrangement === "counterflow" ? "Counterflow" : "Cross-flow")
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

    const working = [
      { label: vi ? "Hệ số nhiệt dung" : "Capacity rates", expr: `C_s = ${Cs.toFixed(3)} kW/K;  C_e = ${Ce.toFixed(3)} kW/K;  C_min = ${Cmin.toFixed(3)} kW/K;  C_r = ${Cr.toFixed(3)}` },
      { label: vi ? "Hiệu suất (ε)" : "Effectiveness", expr: s.effMode === "ntu" ? `NTU = (${s.uValue} × ${s.area}) / (1000 × ${Cmin.toFixed(3)}) = ${ntu.toFixed(3)} → ε = ${(eps * 100).toFixed(1)}% (${s.arrangement})` : `ε = ${(eps * 100).toFixed(1)}% (${vi ? "nhập trực tiếp" : "entered directly"})` },
      { label: vi ? "Nhiệt hiện trao đổi" : "Heat recovered", expr: `Q = ε × C_min × (t_o − t_r) = ${eps.toFixed(3)} × ${Cmin.toFixed(3)} × (${oa.db.toFixed(1)} − ${ra.db.toFixed(1)}) = ${q.toFixed(2)} kW` },
      { label: vi ? "Nhiệt độ đầu ra" : "Leaving temperatures", expr: `t_s = ${oa.db.toFixed(1)} − ${q.toFixed(2)}/${Cs.toFixed(3)} = ${tS.toFixed(2)} °C;  t_x = ${ra.db.toFixed(1)} + ${q.toFixed(2)}/${Ce.toFixed(3)} = ${tX.toFixed(2)} °C` }
    ];

    const svgHtml = `
      <svg viewBox="0 0 780 280" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Plate Heat Exchanger Schematic">
        <defs>
          <marker id="ph-oa" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 1L10 5L0 9z" fill="#c2410c"/></marker>
          <marker id="ph-sa" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 1L10 5L0 9z" fill="#0369a1"/></marker>
          <marker id="ph-ra" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 1L10 5L0 9z" fill="#0f766e"/></marker>
          <marker id="ph-ea" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 1L10 5L0 9z" fill="#6d4c41"/></marker>
        </defs>
        <rect x="30" y="55" width="290" height="65" rx="4" fill="#fff2eb" stroke="#fdba74"/>
        <rect x="460" y="55" width="290" height="65" rx="4" fill="#ecf7fe" stroke="#7dd3fc"/>
        <rect x="30" y="155" width="290" height="65" rx="4" fill="#f5f1ef" stroke="#d7ccc8"/>
        <rect x="460" y="155" width="290" height="65" rx="4" fill="#ecfdf9" stroke="#5eead4"/>
        <!-- Plate core -->
        <polygon points="390,40 465,137 390,235 315,137" fill="#e2e8f0" stroke="#334155" stroke-width="2"/>
        <g stroke="#64748b" stroke-width="1">
          <line x1="345" y1="98" x2="435" y2="176"/>
          <line x1="360" y1="78" x2="450" y2="156"/>
          <line x1="330" y1="118" x2="420" y2="196"/>
          <line x1="345" y1="176" x2="435" y2="98"/>
        </g>
        <line x1="45" y1="88" x2="310" y2="88" stroke="#c2410c" stroke-width="2.5" marker-end="url(#ph-oa)"/>
        <line x1="470" y1="88" x2="735" y2="88" stroke="#0369a1" stroke-width="2.5" marker-end="url(#ph-sa)"/>
        <line x1="735" y1="188" x2="470" y2="188" stroke="#0f766e" stroke-width="2.5" marker-end="url(#ph-ra)"/>
        <line x1="310" y1="188" x2="45" y2="188" stroke="#6d4c41" stroke-width="2.5" marker-end="url(#ph-ea)"/>

        <text x="50" y="48" font-size="12" font-weight="700" fill="#c2410c">OA in</text>
        <foreignObject x="50" y="64" width="110" height="28">
          <div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml"><input type="number" step="0.1" data-svg-field="oaDb" data-unit="temp" value="${U.toDisplay(s.oaDb, "temp", sys).toFixed(1)}"/><span>DB ${tU}</span></div>
        </foreignObject>
        <foreignObject x="168" y="64" width="122" height="28">
          <div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml"><input type="number" step="50" data-svg-field="supplyFlow" data-unit="flow" value="${Math.round(U.toDisplay(s.supplyFlow, "flow", sys))}"/><span>${U.getUnit("flow", sys)}</span></div>
        </foreignObject>
        <text x="480" y="48" font-size="12" font-weight="700" fill="#0369a1">SA out: ${U.fmt(sa.db, "temp", sys)} ${tU}</text>
        <text x="480" y="106" font-size="11" font-weight="600" fill="#075985">${U.fmtNum(sa.rh, 1)}% RH · ${U.fmt(sa.W, "humRatio", sys, 1)} ${U.getUnit("humRatio", sys)}</text>

        <text x="480" y="149" font-size="12" font-weight="700" fill="#0f766e">RA in</text>
        <foreignObject x="480" y="164" width="110" height="28">
          <div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml"><input type="number" step="0.1" data-svg-field="raDb" data-unit="temp" value="${U.toDisplay(s.raDb, "temp", sys).toFixed(1)}"/><span>DB ${tU}</span></div>
        </foreignObject>
        <foreignObject x="598" y="164" width="122" height="28">
          <div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml"><input type="number" step="50" data-svg-field="exhaustFlow" data-unit="flow" value="${Math.round(U.toDisplay(s.exhaustFlow, "flow", sys))}"/><span>${U.getUnit("flow", sys)}</span></div>
        </foreignObject>
        <text x="50" y="149" font-size="12" font-weight="700" fill="#6d4c41">EA out: ${U.fmt(ea.db, "temp", sys)} ${tU}</text>
        <text x="50" y="206" font-size="11" font-weight="600" fill="#5d4037">${U.fmtNum(ea.rh, 1)}% RH · ${U.fmt(ea.W, "humRatio", sys, 1)} ${U.getUnit("humRatio", sys)}</text>

        <rect x="200" y="244" width="380" height="24" rx="12" fill="#eaf2fb" stroke="#bfd7f2"/>
        <text x="390" y="260" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0b5cad">
          Q = ${U.fmt(Math.abs(q), "power", sys)} ${pwU}  ·  ε = ${U.fmtNum(eps * 100, 1)}%  ·  ${s.arrangement === "counterflow" ? "Counterflow" : "Cross-flow"}
        </text>
      </svg>
    `;

    return {
      kpis,
      modeBadge,
      warnings,
      statesTable,
      working,
      svgHtml,
      method: vi
        ? "Trao đổi nhiệt hiện giữa 2 dòng khí không trộn lẫn qua tấm cố định. Theo ε-NTU (ASHRAE Fundamentals Ch.4): Counterflow ε = (1 − e^(−NTU(1−Cr))) / (1 − Cr·e^(−NTU(1−Cr))); Cross-flow ε = 1 − exp[(NTU^0.22 / Cr)(e^(−Cr·NTU^0.78) − 1)]."
        : "Fixed plate exchanger passes outdoor and exhaust air through alternate channels without mixing. Counterflow and cross-flow unmixed ε-NTU equations follow ASHRAE Fundamentals Ch. 4.",
      assumptions: vi
        ? ["Chỉ tính truyền nhiệt hiện (W không đổi).", "Không rò rỉ giữa hai dòng gió.", "Cảnh báo đọng sương hiển thị khi nhiệt độ ra thấp hơn điểm sương."]
        : ["Sensible heat transfer only (humidity ratio constant).", "Zero cross-leakage between streams.", "Condensation warning shown if either leaving temperature falls below its dew point."],
      csvRows: [
        ["Calculator", "Plate Heat Exchanger"],
        ["Arrangement", s.arrangement],
        ["Sensible recovered", U.toDisplay(q, "power", sys).toFixed(2), pwU],
        ["Effectiveness", (eps * 100).toFixed(1), "%"]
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
        <div class="section-heading">${vi ? "Lưu lượng & cấu hình" : "Airflow & Type"}</div>
        <div class="form-grid">
          <div class="field">
            <label for="f-supplyFlow">${vi ? "Gió tươi (OA)" : "Supply (OA)"}</label>
            <div class="input-wrap"><input id="f-supplyFlow" type="number" step="50" data-field="supplyFlow" data-unit="flow" value="${Math.round(U.toDisplay(s.supplyFlow, "flow", sys))}" /><span class="input-unit">${fU}</span></div>
          </div>
          <div class="field">
            <label for="f-exhaustFlow">${vi ? "Gió thải (RA)" : "Exhaust (RA)"}</label>
            <div class="input-wrap"><input id="f-exhaustFlow" type="number" step="50" data-field="exhaustFlow" data-unit="flow" value="${Math.round(U.toDisplay(s.exhaustFlow, "flow", sys))}" /><span class="input-unit">${fU}</span></div>
          </div>
          <div class="field" style="grid-column:1/-1;">
            <label for="f-arrangement">${vi ? "Kiểu dòng chảy" : "Flow arrangement"}</label>
            <select id="f-arrangement" data-field="arrangement">
              <option value="counterflow" ${s.arrangement === "counterflow" ? "selected" : ""}>Counterflow (${vi ? "ngược chiều" : "70–90% typical"})</option>
              <option value="crossflow" ${s.arrangement === "crossflow" ? "selected" : ""}>Cross-flow (${vi ? "chéo dòng" : "50–70% typical"})</option>
            </select>
          </div>
        </div>
      </div>

      <div class="input-section">
        <div class="section-heading"><span><span class="section-dot" style="background:var(--oa-color)"></span>OA</span></div>
        <div class="form-grid">
          <div class="field"><label for="f-oaDb">DB</label><div class="input-wrap"><input id="f-oaDb" type="number" step="0.1" data-field="oaDb" data-unit="temp" value="${U.toDisplay(s.oaDb, "temp", sys).toFixed(1)}" /><span class="input-unit">${tU}</span></div></div>
          <div class="field"><label for="f-oaSecond">${s.secondProp === "rh" ? "RH" : "WB"}</label><div class="input-wrap"><input id="f-oaSecond" type="number" step="0.1" data-field="oaSecond" data-unit="${s.secondProp === "rh" ? "none" : "temp"}" value="${(s.secondProp === "rh" ? s.oaSecond : U.toDisplay(s.oaSecond, "temp", sys)).toFixed(1)}" /><span class="input-unit">${s.secondProp === "rh" ? "%" : tU}</span></div></div>
        </div>
      </div>

      <div class="input-section">
        <div class="section-heading"><span><span class="section-dot" style="background:var(--ra-color)"></span>RA</span></div>
        <div class="form-grid">
          <div class="field"><label for="f-raDb">DB</label><div class="input-wrap"><input id="f-raDb" type="number" step="0.1" data-field="raDb" data-unit="temp" value="${U.toDisplay(s.raDb, "temp", sys).toFixed(1)}" /><span class="input-unit">${tU}</span></div></div>
          <div class="field"><label for="f-raSecond">${s.secondProp === "rh" ? "RH" : "WB"}</label><div class="input-wrap"><input id="f-raSecond" type="number" step="0.1" data-field="raSecond" data-unit="${s.secondProp === "rh" ? "none" : "temp"}" value="${(s.secondProp === "rh" ? s.raSecond : U.toDisplay(s.raSecond, "temp", sys)).toFixed(1)}" /><span class="input-unit">${s.secondProp === "rh" ? "%" : tU}</span></div></div>
        </div>
      </div>

      <div class="input-section">
        <div class="section-heading">${vi ? "Cách tính hiệu suất" : "Effectiveness from"}</div>
        <div class="radio-pills" style="margin-bottom:10px;">
          <button type="button" class="${s.effMode === "direct" ? "active" : ""}" data-set-effmode="direct">${vi ? "Nhập ε trực tiếp" : "Direct ε"}</button>
          <button type="button" class="${s.effMode === "ntu" ? "active" : ""}" data-set-effmode="ntu">U-value & Area (ε-NTU)</button>
        </div>
        ${
          s.effMode === "direct"
            ? `<div class="field"><label for="f-effS">${vi ? "Hiệu suất hiện (ε)" : "Sensible effectiveness"}</label><div class="input-wrap"><input id="f-effS" type="number" step="1" min="0" max="100" data-field="effS" data-unit="none" value="${s.effS}" /><span class="input-unit">%</span></div></div>`
            : `<div class="form-grid">
                 <div class="field"><label for="f-uValue">U-value</label><div class="input-wrap"><input id="f-uValue" type="number" step="1" data-field="uValue" data-unit="uValue" value="${U.toDisplay(s.uValue, "uValue", sys).toFixed(1)}" /><span class="input-unit">${U.getUnit("uValue", sys)}</span></div></div>
                 <div class="field"><label for="f-area">${vi ? "Diện tích tấm" : "Plate area"}</label><div class="input-wrap"><input id="f-area" type="number" step="5" data-field="area" data-unit="area" value="${U.toDisplay(s.area, "area", sys).toFixed(1)}" /><span class="input-unit">${U.getUnit("area", sys)}</span></div></div>
               </div>`
        }
      </div>
    `;
  },

  handleSpecialAction(action, value, s) {
    if (action === "effMode") {
      s.effMode = value;
      return true;
    }
    return false;
  },
  onFieldChange() {}
};
