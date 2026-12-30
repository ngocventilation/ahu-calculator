/**
 * Psychrometrics Calculator with live SVG Psychrometric Chart (ASHRAE Ch.1)
 */

window.Calculators = window.Calculators || {};

window.Calculators.psychro = {
  id: "psychro",
  standard: "ASHRAE Fundamentals Ch.1 (Hyland–Wexler)",
  title: (lang) =>
    lang === "vi" ? "Biểu đồ & tính chất không khí ẩm (Psychrometrics)" : "Psychrometric Calculator & Chart",
  subtitle: (lang) =>
    lang === "vi"
      ? "Nhập 2 thông số độc lập để tra đầy đủ DB, WB, RH, DP, W, Enthalpy, thể tích riêng và hiển thị trực tiếp trên biểu đồ."
      : "Enter any two moist-air properties to compute the full ASHRAE state and plot it on the live psychrometric chart.",

  defaults: {
    altitude: 0,
    mode: "wb",   // "wb" | "rh" | "dp"
    db: 32.0,
    second: 25.0
  },

  compute(s, sys, lang) {
    const P = window.Psychro;
    const U = window.Units;
    const vi = lang === "vi";

    const p = P.atmPressure(s.altitude);
    const st = P.state(s.db, s.second, s.mode, p);

    const tU = U.getUnit("temp", sys);
    const wU = U.getUnit("humRatio", sys);
    const hU = U.getUnit("enthalpy", sys);

    const kpis = [
      { label: "DB / WB", value: `${U.fmt(st.db, "temp", sys)} / ${U.fmt(st.wb, "temp", sys)} ${tU}`, sub: `DP: ${U.fmt(st.dp, "temp", sys)} ${tU}`, highlight: true },
      { label: vi ? "Độ ẩm tương đối (RH)" : "Relative humidity", value: `${U.fmtNum(st.rh, 1)}%`, sub: st.saturated ? (vi ? "Bão hoà" : "Saturated") : (vi ? "Chưa bão hoà" : "Unsaturated") },
      { label: vi ? "Độ chứa ẩm (W)" : "Humidity ratio (W)", value: `${U.fmt(st.W, "humRatio", sys)} ${wU}`, sub: `p_atm = ${U.fmtNum(p, 2)} kPa` },
      { label: "Enthalpy (h)", value: `${U.fmt(st.h, "enthalpy", sys)} ${hU}`, sub: `v = ${U.fmt(st.v, "specVol", sys)} ${U.getUnit("specVol", sys)}` }
    ];

    // Build crisp SVG Psychrometric Chart (DB 0..50 °C, W 0..30 g/kg)
    const padL = 52, padR = 54, padT = 22, padB = 40;
    const Wpx = 760, Hpx = 320;
    const xMin = 0, xMax = 50, yMin = 0, yMax = 30;
    const xOf = (t) => padL + ((t - xMin) / (xMax - xMin)) * (Wpx - padL - padR);
    const yOf = (wg) => Hpx - padB - ((wg - yMin) / (yMax - yMin)) * (Hpx - padT - padB);

    function curvePath(rhPct) {
      let d = "";
      let started = false;
      for (let t = 0; t <= 50; t += 0.5) {
        const wg = P.WFromDbRh(t, rhPct, p) * 1000;
        if (wg > yMax) break;
        const x = xOf(t).toFixed(1);
        const y = yOf(wg).toFixed(1);
        d += !started ? `M ${x} ${y}` : ` L ${x} ${y}`;
        started = true;
      }
      return d;
    }

    let grid = "";
    for (let t = 0; t <= 50; t += 5) {
      const x = xOf(t);
      grid += `<line x1="${x}" y1="${padT}" x2="${x}" y2="${Hpx - padB}" stroke="#e2e8f0" stroke-width="1"/>`;
      grid += `<text x="${x}" y="${Hpx - padB + 16}" text-anchor="middle" font-size="10" fill="#475569">${sys === "IP" ? Math.round(t * 9 / 5 + 32) : t}</text>`;
    }
    for (let w = 0; w <= 30; w += 5) {
      const y = yOf(w);
      grid += `<line x1="${padL}" y1="${y}" x2="${Wpx - padR}" y2="${y}" stroke="#e2e8f0" stroke-width="1"/>`;
      grid += `<text x="${Wpx - padR + 8}" y="${y + 3}" font-size="10" fill="#475569">${w}</text>`;
    }

    const rhCurves = [20, 40, 60, 80, 100]
      .map((rh) => {
        const path = `<path d="${curvePath(rh)}" fill="none" stroke="${rh === 100 ? "#0f172a" : "#94a3b8"}" stroke-width="${rh === 100 ? 2.2 : 1.1}" stroke-dasharray="${rh === 100 ? "" : "4,3"}"/>`;
        // Place small label at a clean temperature along the curve
        const labelT = rh === 100 ? 26 : rh === 80 ? 31 : rh === 60 ? 36 : rh === 40 ? 41 : 44;
        const labelW = P.WFromDbRh(labelT, rh, p) * 1000;
        const label =
          labelW <= yMax - 1
            ? `<text x="${(xOf(labelT) - 2).toFixed(1)}" y="${(yOf(labelW) - 4).toFixed(1)}" text-anchor="end" font-size="9" font-weight="600" fill="${rh === 100 ? "#0f172a" : "#64748b"}">${rh}%</text>`
            : "";
        return path + label;
      })
      .join("");

    const px = xOf(Math.min(Math.max(st.db, xMin), xMax));
    const py = yOf(Math.min(Math.max(st.W * 1000, yMin), yMax));

    const svgHtml = `
      <svg viewBox="0 0 ${Wpx} ${Hpx}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Psychrometric Chart">
        <rect x="${padL}" y="${padT}" width="${Wpx - padL - padR}" height="${Hpx - padT - padB}" fill="#fafcff" stroke="#cbd5e1"/>
        ${grid}
        ${rhCurves}
        <!-- Point crosshair -->
        <line x1="${px}" y1="${Hpx - padB}" x2="${px}" y2="${py}" stroke="#0b5cad" stroke-width="1.2" stroke-dasharray="3,3"/>
        <line x1="${px}" y1="${py}" x2="${Wpx - padR}" y2="${py}" stroke="#0b5cad" stroke-width="1.2" stroke-dasharray="3,3"/>
        <circle cx="${px}" cy="${py}" r="6" fill="#0b5cad" stroke="#ffffff" stroke-width="2"/>
        <text x="${px + 10}" y="${py - 8}" font-size="11" font-weight="800" fill="#0b5cad">
          ${U.fmt(st.db, "temp", sys)} ${tU} · ${U.fmtNum(st.rh, 1)}% RH · ${U.fmt(st.W, "humRatio", sys, 1)} ${wU}
        </text>
        <text x="${(padL + Wpx - padR) / 2}" y="${Hpx - 6}" text-anchor="middle" font-size="11" font-weight="700" fill="#334155">
          ${vi ? "Nhiệt độ bầu khô DB" : "Dry-Bulb Temperature"} (${tU})
        </text>
        <text x="${Wpx - 12}" y="${(padT + Hpx - padB) / 2}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#334155" transform="rotate(-90 ${Wpx - 12} ${(padT + Hpx - padB) / 2})">
          W (g/kg dry air)
        </text>
        <text x="${padL + 8}" y="${padT + 14}" font-size="10" font-weight="700" fill="#334155">p = ${p.toFixed(2)} kPa</text>
      </svg>
    `;

    return {
      kpis,
      modeBadge: { cls: "neutral", text: `ASHRAE Hyland–Wexler · Z = ${s.altitude} m` },
      warnings: [],
      statesTable: { columns: [vi ? "Điểm trạng thái" : "State point"], states: [st] },
      working: [
        { label: "p_atm", expr: `p = 101.325×(1 − 2.25577×10⁻⁵ × ${s.altitude})^5.2559 = ${p.toFixed(3)} kPa` },
        { label: "p_ws(DB)", expr: `p_ws(${st.db.toFixed(1)} °C) = ${P.pws(st.db).toFixed(4)} kPa` },
        { label: "Enthalpy", expr: `h = 1.006×${st.db.toFixed(2)} + ${st.W.toFixed(5)}×(2501 + 1.86×${st.db.toFixed(2)}) = ${st.h.toFixed(2)} kJ/kg` },
        { label: "Density & v", expr: `v = ${st.v.toFixed(4)} m³/kg;  ρ_da = ${(1 / st.v).toFixed(4)} kg/m³` }
      ],
      svgHtml,
      method: vi
        ? "Tính toán chính xác theo ASHRAE Handbook Fundamentals Chương 1 (công thức Hyland–Wexler cho áp suất bão hoà trên nước và băng)."
        : "Exact moist-air equations from ASHRAE Handbook Fundamentals Chapter 1 (Hyland–Wexler saturation vapor pressure).",
      assumptions: vi
        ? ["Không khí ẩm tuân theo mô hình khí lý tưởng hiệu chỉnh theo ASHRAE."]
        : ["Standard moist-air ideal-gas correlations per ASHRAE Fundamentals."],
      csvRows: [
        ["Calculator", "Psychrometrics"],
        ["DB", U.toDisplay(st.db, "temp", sys).toFixed(2), tU],
        ["WB", U.toDisplay(st.wb, "temp", sys).toFixed(2), tU],
        ["RH", st.rh.toFixed(1), "%"],
        ["DP", U.toDisplay(st.dp, "temp", sys).toFixed(2), tU],
        ["W", U.toDisplay(st.W, "humRatio", sys).toFixed(2), wU],
        ["h", U.toDisplay(st.h, "enthalpy", sys).toFixed(2), hU]
      ]
    };
  },

  renderInputs(s, sys, lang) {
    const U = window.Units;
    const vi = lang === "vi";
    const tU = U.getUnit("temp", sys);
    const lblMap = { wb: "WB", rh: "RH", dp: "DP" };
    return `
      <div class="input-section">
        <div class="section-heading">${vi ? "Thông số thứ hai" : "Second property"}</div>
        <div class="radio-pills">
          <button type="button" class="${s.mode === "wb" ? "active" : ""}" data-set-pmode="wb">WB</button>
          <button type="button" class="${s.mode === "rh" ? "active" : ""}" data-set-pmode="rh">RH %</button>
          <button type="button" class="${s.mode === "dp" ? "active" : ""}" data-set-pmode="dp">DP</button>
        </div>
      </div>
      <div class="input-section">
        <div class="form-grid">
          <div class="field"><label for="f-db">DB</label><div class="input-wrap"><input id="f-db" type="number" step="0.1" data-field="db" data-unit="temp" value="${U.toDisplay(s.db, "temp", sys).toFixed(1)}" /><span class="input-unit">${tU}</span></div></div>
          <div class="field"><label for="f-second">${lblMap[s.mode]}</label><div class="input-wrap"><input id="f-second" type="number" step="0.1" data-field="second" data-unit="${s.mode === "rh" ? "none" : "temp"}" value="${(s.mode === "rh" ? s.second : U.toDisplay(s.second, "temp", sys)).toFixed(1)}" /><span class="input-unit">${s.mode === "rh" ? "%" : tU}</span></div></div>
          <div class="field" style="grid-column:1/-1;"><label for="f-altitude">${vi ? "Cao độ" : "Site altitude"}</label><div class="input-wrap"><input id="f-altitude" type="number" step="50" min="0" data-field="altitude" data-unit="alt" value="${Math.round(U.toDisplay(s.altitude, "alt", sys))}" /><span class="input-unit">${U.getUnit("alt", sys)}</span></div></div>
        </div>
      </div>
    `;
  },

  handleSpecialAction(action, value, s) {
    if (action === "pmode" && s.mode !== value) {
      const P = window.Psychro;
      const p = P.atmPressure(s.altitude);
      const st = P.state(s.db, s.second, s.mode, p);
      s.mode = value;
      s.second = Number((value === "rh" ? st.rh : value === "dp" ? st.dp : st.wb).toFixed(1));
      return true;
    }
    return false;
  },
  onFieldChange() {}
};
