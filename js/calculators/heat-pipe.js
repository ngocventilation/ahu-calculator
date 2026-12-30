/**
 * Wrap-Around Heat Pipe (WAHX) Calculator
 * Precooling before cooling coil + reheating after cooling coil.
 */

window.Calculators = window.Calculators || {};

window.Calculators.heatpipe = {
  id: "heatpipe",
  standard: "ASHRAE HVAC Systems & Equipment",
  title: (lang) =>
    lang === "vi" ? "Ống nhiệt vòng quanh coil — Heat Pipe (WAHX)" : "Wrap-Around Heat Pipe (WAHX)",
  subtitle: (lang) =>
    lang === "vi"
      ? "Tính nhiệt lượng làm lạnh sơ bộ / gia nhiệt lại (reheat) thụ động và mức giảm tải cho cooling coil."
      : "Passive precooling and reheat across a wrap-around heat pipe showing coil load reduction.",

  defaults: {
    airflow: 2000,   // L/s
    altitude: 0,     // m
    secondProp: "wb",
    t1Db: 35.0,      // Entering before precool (°C)
    t1Second: 26.0,  // WB (°C)
    t3Db: 12.0,      // Leaving cooling coil (°C)
    t3Second: 11.8,  // WB (°C)
    rows: "4",       // "2" | "4" | "6" | "8" | "custom"
    eff: 35          // %
  },

  compute(s, sys, lang) {
    const P = window.Psychro;
    const U = window.Units;
    const vi = lang === "vi";

    const p = P.atmPressure(s.altitude);
    const st1 = P.state(s.t1Db, s.t1Second, s.secondProp, p); // Entering precool
    const st3 = P.state(s.t3Db, s.t3Second, s.secondProp, p); // Leaving cooling coil

    const m = Math.max(s.airflow, 0.001) / 1000 / st1.v;
    const cp1 = P.cp(st1.W);
    const cp3 = P.cp(st3.W);
    const cpMin = Math.min(cp1, cp3);
    const eff = Math.min(Math.max(s.eff, 0), 95) / 100;

    // Heat moved by heat pipe (precool = reheat)
    const qHP = eff * m * cpMin * (st1.db - st3.db);
    const t2 = st1.db - qHP / (m * cp1);
    const t4 = st3.db + qHP / (m * cp3);
    const st2 = P.stateFromDbW(t2, st1.W, p); // After precool (entering coil)
    const st4 = P.stateFromDbW(t4, st3.W, p); // Supply after reheat

    const hw = P.waterEnthalpy(st3.wb);
    const qCoilWithout = m * (st1.h - st3.h) - Math.max(0, m * (st1.W - st3.W)) * hw;
    const qCoilWith = m * (st2.h - st3.h) - Math.max(0, m * (st2.W - st3.W)) * hw;
    const savingPct = qCoilWithout > 0 ? ((qCoilWithout - qCoilWith) / qCoilWithout) * 100 : 0;

    const warnings = [];
    if (st2.db < st1.dp) {
      warnings.push(
        vi
          ? `Lưu ý: Nhiệt độ sau precool (${U.fmt(st2.db, "temp", sys)} ${U.getUnit("temp", sys)}) thấp hơn điểm sương đầu vào (${U.fmt(st1.dp, "temp", sys)}) — có thể xảy ra đọng sương trên dàn precool.`
          : `Note: Precooled air falls below entering dew point — condensation may occur on the precool section.`
      );
    }

    const pwU = U.getUnit("power", sys);
    const tU = U.getUnit("temp", sys);
    const kpis = [
      {
        label: vi ? "Nhiệt trao đổi qua Heat Pipe" : "Heat moved (precool = reheat)",
        value: `${U.fmt(qHP, "power", sys)} ${pwU}`,
        sub: `${U.fmtNum(qHP / 3.5168525, 2)} TR`,
        highlight: true
      },
      {
        label: vi ? "Tải coil (có / không HP)" : "Coil load (with / without HP)",
        value: `${U.fmt(qCoilWith, "power", sys, 1)} / ${U.fmt(qCoilWithout, "power", sys, 1)} ${pwU}`,
        sub: `${vi ? "Tiết kiệm" : "Saving"}: ${U.fmtNum(savingPct, 1)}%`
      },
      {
        label: vi ? "Gió vào coil (t₂)" : "After precool (t₂)",
        value: `${U.fmt(st2.db, "temp", sys)} ${tU}`,
        sub: `RH ${U.fmtNum(st2.rh, 1)}%`
      },
      {
        label: vi ? "Gió cấp sau reheat (t₄)" : "Supply after reheat (t₄)",
        value: `${U.fmt(st4.db, "temp", sys)} ${tU}`,
        sub: `RH ${U.fmtNum(st4.rh, 1)}%`
      }
    ];

    const statesTable = {
      columns: [
        vi ? "1. Vào precool" : "1. Entering",
        vi ? "2. Sau precool" : "2. Precooled",
        vi ? "3. Ra cooling coil" : "3. Off coil",
        vi ? "4. Sau reheat (SA)" : "4. Supply (reheat)"
      ],
      states: [st1, st2, st3, st4]
    };

    const working = [
      { label: vi ? "Lưu lượng khối khô" : "Dry-air mass flow", expr: `ṁ = ${(s.airflow / 1000).toFixed(3)} / ${st1.v.toFixed(4)} = ${m.toFixed(4)} kg/s` },
      { label: vi ? "Nhiệt lượng qua WAHX" : "Heat moved", expr: `Q_hp = ${eff.toFixed(2)} × ${m.toFixed(4)} × ${cpMin.toFixed(4)} × (${st1.db.toFixed(1)} − ${st3.db.toFixed(1)}) = ${qHP.toFixed(2)} kW` },
      { label: vi ? "Nhiệt độ t₂ & t₄" : "Temperatures t₂ & t₄", expr: `t₂ = ${t2.toFixed(2)} °C;  t₄ = ${t4.toFixed(2)} °C` },
      { label: vi ? "So sánh tải cooling coil" : "Coil load comparison", expr: `Q_coil(no HP) = ${qCoilWithout.toFixed(2)} kW;  Q_coil(with HP) = ${qCoilWith.toFixed(2)} kW;  Tiết kiệm = ${savingPct.toFixed(1)}%` }
    ];

    const svgHtml = `
      <svg viewBox="0 0 800 260" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Wrap-Around Heat Pipe Schematic">
        <!-- Wrap-around pipes -->
        <path d="M 240 60 L 240 30 L 560 30 L 560 60" fill="none" stroke="#0b5cad" stroke-width="4" stroke-linejoin="round"/>
        <path d="M 240 190 L 240 218 L 560 218 L 560 190" fill="none" stroke="#0b5cad" stroke-width="4" stroke-linejoin="round"/>
        <text x="400" y="22" text-anchor="middle" font-size="11" font-weight="700" fill="#0b5cad">
          ${vi ? "Ống môi chất hồi lưu (Heat Pipe)" : "Refrigerant heat transfer"} · ${U.fmt(qHP, "power", sys)} ${pwU}
        </text>
        <!-- Sections -->
        <rect x="20" y="75" width="185" height="100" rx="4" fill="#fff2eb" stroke="#fdba74"/>
        <rect x="205" y="60" width="70" height="130" rx="6" fill="#dbeafe" stroke="#2563eb" stroke-width="2"/>
        <text x="240" y="130" text-anchor="middle" font-size="10.5" font-weight="700" fill="#1e3a8a" transform="rotate(-90 240 130)">PRECOOL</text>
        <rect x="275" y="75" width="85" height="100" fill="#f1f5f9" stroke="#cbd5e1"/>
        <rect x="360" y="55" width="80" height="140" rx="6" fill="#e2e8f0" stroke="#334155" stroke-width="2"/>
        <text x="400" y="130" text-anchor="middle" font-size="10.5" font-weight="700" fill="#0f172a" transform="rotate(-90 400 130)">COOLING COIL</text>
        <rect x="440" y="75" width="85" height="100" fill="#e0f2fe" stroke="#bae6fd"/>
        <rect x="525" y="60" width="70" height="130" rx="6" fill="#ffedd5" stroke="#ea580c" stroke-width="2"/>
        <text x="560" y="130" text-anchor="middle" font-size="10.5" font-weight="700" fill="#9a3412" transform="rotate(-90 560 130)">REHEAT</text>
        <rect x="595" y="75" width="185" height="100" rx="4" fill="#ecf7fe" stroke="#7dd3fc"/>

        <!-- State 1 input -->
        <text x="32" y="96" font-size="11.5" font-weight="700" fill="#c2410c">1. ${vi ? "Vào" : "In"}</text>
        <foreignObject x="32" y="104" width="110" height="28"><div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml"><input type="number" step="0.1" data-svg-field="t1Db" data-unit="temp" value="${U.toDisplay(s.t1Db, "temp", sys).toFixed(1)}"/><span>DB ${tU}</span></div></foreignObject>
        <text x="32" y="156" font-size="11" font-weight="600" fill="#9a3412">${U.fmtNum(st1.rh, 0)}% RH · ${U.fmt(st1.W, "humRatio", sys, 1)} ${U.getUnit("humRatio", sys)}</text>

        <!-- State 2 -->
        <text x="317" y="118" text-anchor="middle" font-size="11" font-weight="700" fill="#334155">2. ${U.fmt(st2.db, "temp", sys)} ${tU}</text>
        <text x="317" y="138" text-anchor="middle" font-size="10" fill="#475569">${U.fmtNum(st2.rh, 0)}% RH</text>

        <!-- State 3 -->
        <text x="482" y="118" text-anchor="middle" font-size="11" font-weight="700" fill="#0369a1">3. ${U.fmt(st3.db, "temp", sys)} ${tU}</text>
        <text x="482" y="138" text-anchor="middle" font-size="10" fill="#075985">${U.fmtNum(st3.rh, 0)}% RH</text>

        <!-- State 4 -->
        <text x="610" y="96" font-size="11.5" font-weight="700" fill="#0369a1">4. ${vi ? "Cấp (SA)" : "Supply"}</text>
        <text x="610" y="122" font-size="16" font-weight="800" fill="#0b5cad">${U.fmt(st4.db, "temp", sys)} ${tU}</text>
        <text x="610" y="144" font-size="11" font-weight="600" fill="#075985">${U.fmtNum(st4.rh, 1)}% RH · ${U.fmt(st4.W, "humRatio", sys, 1)} ${U.getUnit("humRatio", sys)}</text>

        <text x="400" y="246" text-anchor="middle" font-size="11.5" font-weight="700" fill="#15803d">
          ${vi ? "Giảm tải lạnh cho coil" : "Coil load reduction"}: ${U.fmt(qCoilWithout - qCoilWith, "power", sys)} ${pwU} (${U.fmtNum(savingPct, 1)}%)
        </text>
      </svg>
    `;

    return {
      kpis,
      modeBadge: { cls: "summer", text: vi ? "Tách ẩm hiệu quả & giảm tải lạnh" : "Free precool & reheat" },
      warnings,
      statesTable,
      working,
      svgHtml,
      method: vi
        ? "Heat pipe vòng quanh coil chuyển nhiệt hiện thụ động từ gió nóng trước coil (precool) sang gió lạnh sau coil (reheat): Q = ε·ṁ·c_p,min·(t₁ − t₃)."
        : "Wrap-around heat pipe transfers sensible heat passively from entering warm air (precool) to leaving cold air (reheat): Q = ε·ṁ·c_p,min·(t₁ − t₃).",
      assumptions: vi
        ? ["Cùng một lưu lượng gió đi qua cả hai phần precool và reheat.", "Giả thiết precool chỉ là truyền nhiệt hiện (kiểm tra cảnh báo điểm sương).", "Tổn thất áp suất qua heat pipe chưa cộng vào công suất quạt."]
        : ["Same airflow passes both sections with negligible casing heat loss.", "Precooling assumed sensible only (dew-point check alerted).", "Additional air pressure drop and fan energy are not included."],
      csvRows: [
        ["Calculator", "Wrap-Around Heat Pipe (WAHX)"],
        ["Heat moved", U.toDisplay(qHP, "power", sys).toFixed(2), pwU],
        ["Coil without HP", U.toDisplay(qCoilWithout, "power", sys).toFixed(2), pwU],
        ["Coil with HP", U.toDisplay(qCoilWith, "power", sys).toFixed(2), pwU]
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
        <div class="section-heading">${vi ? "Không khí" : "Air"}</div>
        <div class="form-grid">
          <div class="field"><label for="f-airflow">${vi ? "Lưu lượng gió" : "Airflow"}</label><div class="input-wrap"><input id="f-airflow" type="number" step="50" data-field="airflow" data-unit="flow" value="${Math.round(U.toDisplay(s.airflow, "flow", sys))}" /><span class="input-unit">${fU}</span></div></div>
          <div class="field"><label for="f-altitude">${vi ? "Cao độ" : "Altitude"}</label><div class="input-wrap"><input id="f-altitude" type="number" step="50" data-field="altitude" data-unit="alt" value="${Math.round(U.toDisplay(s.altitude, "alt", sys))}" /><span class="input-unit">${U.getUnit("alt", sys)}</span></div></div>
        </div>
      </div>
      <div class="input-section">
        <div class="section-heading">${vi ? "Gió vào trước precool (1)" : "Entering before precool (1)"}</div>
        <div class="form-grid">
          <div class="field"><label for="f-t1Db">DB</label><div class="input-wrap"><input id="f-t1Db" type="number" step="0.1" data-field="t1Db" data-unit="temp" value="${U.toDisplay(s.t1Db, "temp", sys).toFixed(1)}" /><span class="input-unit">${tU}</span></div></div>
          <div class="field"><label for="f-t1Second">WB</label><div class="input-wrap"><input id="f-t1Second" type="number" step="0.1" data-field="t1Second" data-unit="temp" value="${U.toDisplay(s.t1Second, "temp", sys).toFixed(1)}" /><span class="input-unit">${tU}</span></div></div>
        </div>
      </div>
      <div class="input-section">
        <div class="section-heading">${vi ? "Gió ra cooling coil (3)" : "Leaving cooling coil (3)"}</div>
        <div class="form-grid">
          <div class="field"><label for="f-t3Db">DB</label><div class="input-wrap"><input id="f-t3Db" type="number" step="0.1" data-field="t3Db" data-unit="temp" value="${U.toDisplay(s.t3Db, "temp", sys).toFixed(1)}" /><span class="input-unit">${tU}</span></div></div>
          <div class="field"><label for="f-t3Second">WB</label><div class="input-wrap"><input id="f-t3Second" type="number" step="0.1" data-field="t3Second" data-unit="temp" value="${U.toDisplay(s.t3Second, "temp", sys).toFixed(1)}" /><span class="input-unit">${tU}</span></div></div>
        </div>
      </div>
      <div class="input-section">
        <div class="section-heading">Heat Pipe</div>
        <div class="form-grid">
          <div class="field">
            <label for="f-rows">${vi ? "Số hàng ống (rows)" : "Rows per section"}</label>
            <select id="f-rows" data-field="rows">
              <option value="2" ${s.rows === "2" ? "selected" : ""}>2 rows (~22%)</option>
              <option value="4" ${s.rows === "4" ? "selected" : ""}>4 rows (~35%)</option>
              <option value="6" ${s.rows === "6" ? "selected" : ""}>6 rows (~45%)</option>
              <option value="8" ${s.rows === "8" ? "selected" : ""}>8 rows (~52%)</option>
              <option value="custom" ${s.rows === "custom" ? "selected" : ""}>${vi ? "Tuỳ chỉnh" : "Custom"}</option>
            </select>
          </div>
          <div class="field">
            <label for="f-eff">${vi ? "Hiệu suất (ε)" : "Effectiveness"}</label>
            <div class="input-wrap"><input id="f-eff" type="number" step="1" min="0" max="90" data-field="eff" data-unit="none" value="${s.eff}" /><span class="input-unit">%</span></div>
          </div>
        </div>
      </div>
    `;
  },

  handleSpecialAction() { return false; },
  onFieldChange(field, s) {
    const map = { "2": 22, "4": 35, "6": 45, "8": 52 };
    if (field === "rows" && map[s.rows] !== undefined) s.eff = map[s.rows];
    else if (field === "eff") s.rows = "custom";
  }
};
