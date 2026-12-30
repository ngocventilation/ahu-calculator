/**
 * Cooling Coil Calculator (Sensible, Latent, Condensate, Water Flow, SHR)
 * ASHRAE Handbook Fundamentals Ch. 1 Psychrometrics.
 */

window.Calculators = window.Calculators || {};

window.Calculators.coil = {
  id: "coil",
  standard: "ASHRAE Fundamentals Ch.1 · AHRI 410",
  title: (lang) =>
    lang === "vi" ? "Tính toán Cooling Coil (Dàn lạnh)" : "Cooling Coil Calculator",
  subtitle: (lang) =>
    lang === "vi"
      ? "Tính công suất lạnh tổng, hiện, ẩn, hệ số SHR, lượng nước ngưng và lưu lượng nước lạnh CHW."
      : "Calculate total, sensible, and latent cooling capacity, SHR, condensate rate, and chilled water flow.",

  defaults: {
    airflow: 2000,      // L/s
    altitude: 0,        // m
    secondProp: "wb",
    onDb: 29.5,         // °C
    onSecond: 21.0,     // °C WB
    offDb: 13.0,        // °C
    offSecond: 12.6,    // °C WB
    chwDeltaT: 5.0      // K
  },

  compute(s, sys, lang) {
    const P = window.Psychro;
    const U = window.Units;
    const vi = lang === "vi";

    const p = P.atmPressure(s.altitude);
    const airOn = P.state(s.onDb, s.onSecond, s.secondProp, p);
    const airOff = P.state(s.offDb, s.offSecond, s.secondProp, p);

    const mAir = Math.max(s.airflow, 0.001) / 1000 / airOn.v;
    const condRateKgS = Math.max(0, mAir * (airOn.W - airOff.W));
    const hw = P.waterEnthalpy(airOff.wb);

    // Total load: Q = m(h1-h2) - m(W1-W2)*hw
    const qTotal = mAir * (airOn.h - airOff.h) - condRateKgS * hw;
    const qSens = mAir * P.cp(airOff.W) * (airOn.db - airOff.db);
    const qLat = qTotal - qSens;
    const shr = Math.abs(qTotal) > 1e-6 ? qSens / qTotal : 1;
    const condLh = condRateKgS * 3600; // kg/s -> L/h (density 1 kg/L)
    const chwLs = s.chwDeltaT > 0 ? Math.abs(qTotal) / (4.186 * s.chwDeltaT) : 0;

    const warnings = [];
    if (airOff.db > airOn.db) {
      warnings.push(
        vi
          ? "Nhiệt độ gió ra lớn hơn gió vào — đang ở chế độ gia nhiệt (heating)."
          : "Leaving dry bulb exceeds entering dry bulb — coil is in heating mode."
      );
    }

    const modeBadge = {
      cls: qTotal >= 0 ? "summer" : "winter",
      text: qTotal >= 0
        ? (vi ? "Làm lạnh & tách ẩm" : "Cooling & dehumidifying")
        : (vi ? "Gia nhiệt" : "Heating")
    };

    const pwU = U.getUnit("power", sys);
    const kpis = [
      {
        label: vi ? "Tổng công suất lạnh" : "Total cooling capacity",
        value: `${U.fmt(qTotal, "power", sys)} ${pwU}`,
        sub: `${U.fmtNum(qTotal / 3.5168525, 2)} TR`,
        highlight: true
      },
      {
        label: vi ? "Nhiệt hiện / Nhiệt ẩn" : "Sensible / latent",
        value: `${U.fmt(qSens, "power", sys, 1)} / ${U.fmt(qLat, "power", sys, 1)} ${pwU}`,
        sub: `SHR = ${U.fmtNum(shr, 3)}`
      },
      {
        label: vi ? "Lượng nước ngưng" : "Condensate rate",
        value: `${U.fmt(condLh, "condensate", sys)} ${U.getUnit("condensate", sys)}`,
        sub: `ΔW = ${U.fmt(Math.max(0, airOn.W - airOff.W), "humRatio", sys)} ${U.getUnit("humRatio", sys)}`
      },
      {
        label: vi ? "Lưu lượng nước lạnh CHW" : "Chilled water flow",
        value: `${U.fmt(chwLs, "waterFlow", sys)} ${U.getUnit("waterFlow", sys)}`,
        sub: `ΔT = ${U.fmt(s.chwDeltaT, "deltaT", sys)} ${U.getUnit("deltaT", sys)}`
      }
    ];

    const statesTable = {
      columns: [vi ? "Gió vào coil (On)" : "Entering (On coil)", vi ? "Gió ra coil (Off)" : "Leaving (Off coil)"],
      states: [airOn, airOff]
    };

    const tU = U.getUnit("temp", sys);
    const fU = U.getUnit("flow", sys);
    const wU = U.getUnit("humRatio", sys);
    const hU = U.getUnit("enthalpy", sys);

    const working = [
      { label: vi ? "Áp suất khí quyển" : "Atmospheric pressure", expr: `p = ${p.toFixed(3)} kPa (Z = ${s.altitude} m)` },
      { label: vi ? "Lưu lượng khối khô" : "Dry-air mass flow", expr: `ṁ = ${(s.airflow / 1000).toFixed(3)} / ${airOn.v.toFixed(4)} = ${mAir.toFixed(4)} kg/s` },
      { label: vi ? "Tổng công suất lạnh" : "Total capacity", expr: `Q_total = ṁ(h₁ − h₂) − ṁ_c·h_w = ${mAir.toFixed(4)}×(${airOn.h.toFixed(2)} − ${airOff.h.toFixed(2)}) − ${condRateKgS.toFixed(5)}×${hw.toFixed(2)} = ${qTotal.toFixed(2)} kW` },
      { label: vi ? "Công suất hiện & ẩn" : "Sensible & latent", expr: `Q_s = ${mAir.toFixed(4)}×${P.cp(airOff.W).toFixed(4)}×(${airOn.db.toFixed(1)} − ${airOff.db.toFixed(1)}) = ${qSens.toFixed(2)} kW;  Q_L = ${qLat.toFixed(2)} kW;  SHR = ${shr.toFixed(3)}` },
      { label: vi ? "Nước ngưng & CHW" : "Condensate & CHW", expr: `ṁ_c = ${condLh.toFixed(1)} L/h;  V_chw = ${Math.abs(qTotal).toFixed(2)} / (4.186 × ${s.chwDeltaT.toFixed(1)}) = ${chwLs.toFixed(2)} L/s` }
    ];

    const secondLabel = s.secondProp === "rh" ? "RH" : "WB";
    const secondUnit = s.secondProp === "rh" ? "%" : tU;

    const svgHtml = `
      <svg viewBox="0 0 780 280" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Cooling Coil Schematic">
        <defs>
          <marker id="cc-arr-in" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#c2410c"/>
          </marker>
          <marker id="cc-arr-out" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#0369a1"/>
          </marker>
        </defs>
        <!-- Duct -->
        <rect x="30" y="70" width="300" height="120" rx="6" fill="#fff2eb" stroke="#fdba74" stroke-width="1.5"/>
        <rect x="450" y="70" width="300" height="120" rx="6" fill="#ecf7fe" stroke="#7dd3fc" stroke-width="1.5"/>
        <!-- Coil body -->
        <rect x="330" y="50" width="120" height="160" rx="10" fill="#e2e8f0" stroke="#334155" stroke-width="2"/>
        <g stroke="#0284c7" stroke-width="3" fill="none">
          <path d="M 355 72 L 425 72 C 436 72 436 96 425 96 L 355 96 C 344 96 344 120 355 120 L 425 120 C 436 120 436 144 425 144 L 355 144 C 344 144 344 168 355 168 L 425 168 C 436 168 436 190 425 190 L 355 190"/>
        </g>
        <text x="390" y="38" text-anchor="middle" font-size="12" font-weight="700" fill="#1e293b">COOLING COIL</text>
        <!-- Condensate pan -->
        <path d="M 325 212 L 455 212 L 445 232 L 335 232 Z" fill="#dbeafe" stroke="#3b82f6" stroke-width="1.5"/>
        <text x="390" y="252" text-anchor="middle" font-size="11" font-weight="700" fill="#1d4ed8">
          ${vi ? "Nước ngưng" : "Condensate"}: ${U.fmt(condLh, "condensate", sys)} ${U.getUnit("condensate", sys)}
        </text>
        <!-- Arrows -->
        <line x1="45" y1="130" x2="320" y2="130" stroke="#c2410c" stroke-width="2.5" marker-end="url(#cc-arr-in)"/>
        <line x1="460" y1="130" x2="735" y2="130" stroke="#0369a1" stroke-width="2.5" marker-end="url(#cc-arr-out)"/>
        <!-- Inputs on coil -->
        <text x="50" y="92" font-size="12" font-weight="700" fill="#c2410c">${vi ? "Gió vào coil" : "Entering air"}</text>
        <foreignObject x="50" y="100" width="115" height="28">
          <div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml">
            <input type="number" step="0.1" data-svg-field="onDb" data-unit="temp" value="${U.toDisplay(s.onDb, "temp", sys).toFixed(1)}"/>
            <span>DB ${tU}</span>
          </div>
        </foreignObject>
        <foreignObject x="172" y="100" width="118" height="28">
          <div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml">
            <input type="number" step="0.1" data-svg-field="onSecond" data-unit="${s.secondProp === "rh" ? "none" : "temp"}" value="${(s.secondProp === "rh" ? s.onSecond : U.toDisplay(s.onSecond, "temp", sys)).toFixed(1)}"/>
            <span>${secondLabel} ${secondUnit}</span>
          </div>
        </foreignObject>
        <text x="50" y="160" font-size="11" font-weight="600" fill="#9a3412">
          ${U.fmtNum(airOn.rh, 0)}% RH · ${U.fmt(airOn.W, "humRatio", sys, 1)} ${wU} · ${U.fmt(airOn.h, "enthalpy", sys, 1)} ${hU}
        </text>
        <foreignObject x="50" y="206" width="140" height="28">
          <div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml">
            <input type="number" step="50" data-svg-field="airflow" data-unit="flow" value="${Math.round(U.toDisplay(s.airflow, "flow", sys))}"/>
            <span>${fU}</span>
          </div>
        </foreignObject>
        <!-- Off coil -->
        <text x="470" y="92" font-size="12" font-weight="700" fill="#0369a1">${vi ? "Gió ra coil" : "Leaving air"}</text>
        <foreignObject x="470" y="100" width="115" height="28">
          <div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml">
            <input type="number" step="0.1" data-svg-field="offDb" data-unit="temp" value="${U.toDisplay(s.offDb, "temp", sys).toFixed(1)}"/>
            <span>DB ${tU}</span>
          </div>
        </foreignObject>
        <foreignObject x="592" y="100" width="118" height="28">
          <div class="svg-input-box" xmlns="http://www.w3.org/1999/xhtml">
            <input type="number" step="0.1" data-svg-field="offSecond" data-unit="${s.secondProp === "rh" ? "none" : "temp"}" value="${(s.secondProp === "rh" ? s.offSecond : U.toDisplay(s.offSecond, "temp", sys)).toFixed(1)}"/>
            <span>${secondLabel} ${secondUnit}</span>
          </div>
        </foreignObject>
        <text x="470" y="160" font-size="11" font-weight="600" fill="#075985">
          ${U.fmtNum(airOff.rh, 0)}% RH · ${U.fmt(airOff.W, "humRatio", sys, 1)} ${wU} · ${U.fmt(airOff.h, "enthalpy", sys, 1)} ${hU}
        </text>
        <text x="470" y="224" font-size="12" font-weight="800" fill="#0b5cad">
          Q = ${U.fmt(qTotal, "power", sys)} ${pwU} (${U.fmtNum(qTotal / 3.5168525, 2)} TR) · SHR ${U.fmtNum(shr, 2)}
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
        ? "Tính toán tính chất không khí ẩm theo ASHRAE Fundamentals Ch.1 (Hyland–Wexler). Công suất tổng Q = ṁ(h₁ − h₂) − ṁ(W₁ − W₂)h_w với nước ngưng thoát ở nhiệt độ bầu ướt ra coil. Q_s = ṁ(1.006 + 1.86 W₂)(t₁ − t₂); Q_L = Q − Q_s."
        : "Moist-air properties per ASHRAE Fundamentals Ch. 1 (Hyland–Wexler). Total load Q = ṁ(h₁ − h₂) − ṁ(W₁ − W₂)h_w with condensate leaving at leaving wet bulb. Sensible Q_s = ṁ(1.006 + 1.86 W₂)(t₁ − t₂); latent = total − sensible.",
      assumptions: vi
        ? ["Một cooling coil ở trạng thái ổn định.", "Lưu lượng là lưu lượng tại điều kiện gió vào coil.", "Chưa cộng nhiệt quạt, tổn thất đường ống và hệ số an toàn."]
        : ["Single cooling coil at steady state.", "Airflow is volume flow at entering condition.", "Fan heat, duct gains, and safety margins are not included."],
      csvRows: [
        ["Calculator", "Cooling Coil"],
        ["Total load", U.toDisplay(qTotal, "power", sys).toFixed(2), pwU],
        ["Sensible load", U.toDisplay(qSens, "power", sys).toFixed(2), pwU],
        ["Latent load", U.toDisplay(qLat, "power", sys).toFixed(2), pwU],
        ["SHR", shr.toFixed(3), "-"],
        ["Condensate", U.toDisplay(condLh, "condensate", sys).toFixed(1), U.getUnit("condensate", sys)],
        ["CHW flow", U.toDisplay(chwLs, "waterFlow", sys).toFixed(2), U.getUnit("waterFlow", sys)]
      ]
    };
  },

  renderInputs(s, sys, lang) {
    const U = window.Units;
    const vi = lang === "vi";
    const tU = U.getUnit("temp", sys);
    const fU = U.getUnit("flow", sys);
    const aU = U.getUnit("alt", sys);
    const dtU = U.getUnit("deltaT", sys);
    const spLbl = s.secondProp === "rh" ? "RH" : "WB";
    const spUnit = s.secondProp === "rh" ? "%" : tU;

    return `
      <div class="input-section">
        <div class="section-heading">${vi ? "Không khí" : "Air"}</div>
        <div class="form-grid">
          <div class="field">
            <label for="f-airflow">${vi ? "Lưu lượng gió" : "Airflow"}</label>
            <div class="input-wrap">
              <input id="f-airflow" type="number" step="50" min="1" data-field="airflow" data-unit="flow" value="${Math.round(U.toDisplay(s.airflow, "flow", sys))}" />
              <span class="input-unit">${fU}</span>
            </div>
          </div>
          <div class="field">
            <label for="f-altitude">${vi ? "Cao độ" : "Site altitude"}</label>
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
        <div class="section-heading"><span><span class="section-dot" style="background:var(--oa-color)"></span>${vi ? "Gió vào coil (On coil)" : "Entering air (on coil)"}</span></div>
        <div class="form-grid">
          <div class="field">
            <label for="f-onDb">DB</label>
            <div class="input-wrap">
              <input id="f-onDb" type="number" step="0.1" data-field="onDb" data-unit="temp" value="${U.toDisplay(s.onDb, "temp", sys).toFixed(1)}" />
              <span class="input-unit">${tU}</span>
            </div>
          </div>
          <div class="field">
            <label for="f-onSecond">${spLbl}</label>
            <div class="input-wrap">
              <input id="f-onSecond" type="number" step="0.1" data-field="onSecond" data-unit="${s.secondProp === "rh" ? "none" : "temp"}" value="${(s.secondProp === "rh" ? s.onSecond : U.toDisplay(s.onSecond, "temp", sys)).toFixed(1)}" />
              <span class="input-unit">${spUnit}</span>
            </div>
          </div>
        </div>
      </div>

      <div class="input-section">
        <div class="section-heading"><span><span class="section-dot" style="background:var(--sa-color)"></span>${vi ? "Gió ra coil (Off coil)" : "Leaving air (off coil)"}</span></div>
        <div class="form-grid">
          <div class="field">
            <label for="f-offDb">DB</label>
            <div class="input-wrap">
              <input id="f-offDb" type="number" step="0.1" data-field="offDb" data-unit="temp" value="${U.toDisplay(s.offDb, "temp", sys).toFixed(1)}" />
              <span class="input-unit">${tU}</span>
            </div>
          </div>
          <div class="field">
            <label for="f-offSecond">${spLbl}</label>
            <div class="input-wrap">
              <input id="f-offSecond" type="number" step="0.1" data-field="offSecond" data-unit="${s.secondProp === "rh" ? "none" : "temp"}" value="${(s.secondProp === "rh" ? s.offSecond : U.toDisplay(s.offSecond, "temp", sys)).toFixed(1)}" />
              <span class="input-unit">${spUnit}</span>
            </div>
          </div>
        </div>
      </div>

      <button type="button" class="details-toggle" data-toggle-details>
        <span>${vi ? "Thông số chi tiết (1 thông số)" : "More details (1 more input)"}</span>
        <span>▾</span>
      </button>
      <div class="details-panel">
        <div class="input-section">
          <div class="field">
            <label for="f-chwDeltaT">${vi ? "Chênh nhiệt nước lạnh (CHW ΔT)" : "Chilled water ΔT"}</label>
            <div class="input-wrap">
              <input id="f-chwDeltaT" type="number" step="0.5" min="1" max="15" data-field="chwDeltaT" data-unit="deltaT" value="${U.toDisplay(s.chwDeltaT, "deltaT", sys).toFixed(1)}" />
              <span class="input-unit">${dtU}</span>
            </div>
          </div>
        </div>
      </div>
    `;
  },

  handleSpecialAction(action, value, s) {
    if (action === "secondProp" && s.secondProp !== value) {
      const P = window.Psychro;
      const p = P.atmPressure(s.altitude);
      const a1 = P.state(s.onDb, s.onSecond, s.secondProp, p);
      const a2 = P.state(s.offDb, s.offSecond, s.secondProp, p);
      s.secondProp = value;
      s.onSecond = Number((value === "rh" ? a1.rh : a1.wb).toFixed(1));
      s.offSecond = Number((value === "rh" ? a2.rh : a2.wb).toFixed(1));
      return true;
    }
    return false;
  },
  onFieldChange() {}
};
