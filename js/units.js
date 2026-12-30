/**
 * Unit conversion helpers between SI and IP units for HVAC / AHU calculations.
 * Internal calculations are ALWAYS performed in SI:
 *   - Temperature: °C
 *   - Airflow: L/s  (m³/s = L/s / 1000)
 *   - Altitude: m
 *   - Pressure: kPa (or Pa for fan ΔP)
 *   - Power / Load: kW
 *   - Humidity ratio: kg/kg dry air (displayed as g/kg in SI, gr/lb in IP)
 *   - Enthalpy: kJ/kg dry air
 */

window.Units = (function () {
  const FACTORS = {
    temp: {
      siUnit: "°C",
      ipUnit: "°F",
      toDisplay: (c, sys) => (sys === "IP" ? c * 9 / 5 + 32 : c),
      fromDisplay: (v, sys) => (sys === "IP" ? (v - 32) * 5 / 9 : v),
      step: (sys) => (sys === "IP" ? 0.5 : 0.1),
      decimals: 1
    },
    deltaT: {
      siUnit: "K",
      ipUnit: "°F",
      toDisplay: (k, sys) => (sys === "IP" ? k * 9 / 5 : k),
      fromDisplay: (v, sys) => (sys === "IP" ? v * 5 / 9 : v),
      decimals: 1
    },
    flow: {
      siUnit: "L/s",
      ipUnit: "CFM",
      toDisplay: (ls, sys) => (sys === "IP" ? ls * 2.118880003 : ls),
      fromDisplay: (v, sys) => (sys === "IP" ? v / 2.118880003 : v),
      decimals: (sys) => (sys === "IP" ? 0 : 0)
    },
    alt: {
      siUnit: "m",
      ipUnit: "ft",
      toDisplay: (m, sys) => (sys === "IP" ? m * 3.280839895 : m),
      fromDisplay: (v, sys) => (sys === "IP" ? v / 3.280839895 : v),
      decimals: 0
    },
    power: {
      siUnit: "kW",
      ipUnit: "MBH",
      toDisplay: (kw, sys) => (sys === "IP" ? kw * 3.412141633 : kw),
      fromDisplay: (v, sys) => (sys === "IP" ? v / 3.412141633 : v),
      decimals: (sys) => (sys === "IP" ? 1 : 2)
    },
    humRatio: {
      siUnit: "g/kg",
      ipUnit: "gr/lb",
      toDisplay: (kgkg, sys) => (sys === "IP" ? kgkg * 7000 : kgkg * 1000),
      fromDisplay: (v, sys) => (sys === "IP" ? v / 7000 : v / 1000),
      decimals: 2
    },
    enthalpy: {
      siUnit: "kJ/kg",
      ipUnit: "Btu/lb",
      toDisplay: (kjkg, sys) => (sys === "IP" ? kjkg * 0.429922614 : kjkg),
      fromDisplay: (v, sys) => (sys === "IP" ? v / 0.429922614 : v),
      decimals: 2
    },
    pressurePa: {
      siUnit: "Pa",
      ipUnit: "in. wg",
      toDisplay: (pa, sys) => (sys === "IP" ? pa / 248.84 : pa),
      fromDisplay: (v, sys) => (sys === "IP" ? v * 248.84 : v),
      decimals: (sys) => (sys === "IP" ? 2 : 0)
    },
    pressureKpa: {
      siUnit: "kPa",
      ipUnit: "psia",
      toDisplay: (kpa, sys) => (sys === "IP" ? kpa * 0.145037738 : kpa),
      fromDisplay: (v, sys) => (sys === "IP" ? v / 0.145037738 : v),
      decimals: 3
    },
    massFlow: {
      siUnit: "kg/s",
      ipUnit: "lb/h",
      toDisplay: (kgs, sys) => (sys === "IP" ? kgs * 7936.64144 : kgs),
      fromDisplay: (v, sys) => (sys === "IP" ? v / 7936.64144 : v),
      decimals: (sys) => (sys === "IP" ? 0 : 4)
    },
    uValue: {
      siUnit: "W/m²·K",
      ipUnit: "Btu/h·ft²·°F",
      toDisplay: (u, sys) => (sys === "IP" ? u * 0.1761101838 : u),
      fromDisplay: (v, sys) => (sys === "IP" ? v / 0.1761101838 : v),
      decimals: 2
    },
    area: {
      siUnit: "m²",
      ipUnit: "ft²",
      toDisplay: (m2, sys) => (sys === "IP" ? m2 * 10.7639104 : m2),
      fromDisplay: (v, sys) => (sys === "IP" ? v / 10.7639104 : v),
      decimals: 1
    },
    condensate: {
      siUnit: "L/h",
      ipUnit: "gal/h",
      toDisplay: (lh, sys) => (sys === "IP" ? lh * 0.264172052 : lh),
      fromDisplay: (v, sys) => (sys === "IP" ? v / 0.264172052 : v),
      decimals: 1
    },
    specVol: {
      siUnit: "m³/kg",
      ipUnit: "ft³/lb",
      toDisplay: (v, sys) => (sys === "IP" ? v * 16.018463 : v),
      fromDisplay: (v, sys) => (sys === "IP" ? v / 16.018463 : v),
      decimals: 4
    },
    sfp: {
      siUnit: "W/(L/s)",
      ipUnit: "W/CFM",
      toDisplay: (v, sys) => (sys === "IP" ? v / 2.118880003 : v),
      fromDisplay: (v, sys) => (sys === "IP" ? v * 2.118880003 : v),
      decimals: 2
    },
    waterFlow: {
      siUnit: "L/s",
      ipUnit: "GPM",
      toDisplay: (ls, sys) => (sys === "IP" ? ls * 15.8503231 : ls),
      fromDisplay: (v, sys) => (sys === "IP" ? v / 15.8503231 : v),
      decimals: 2
    },
    tr: {
      siUnit: "TR",
      ipUnit: "TR",
      toDisplay: (kw) => kw / 3.5168525,
      fromDisplay: (tr) => tr * 3.5168525,
      decimals: 2
    }
  };

  function getUnit(type, sys) {
    const f = FACTORS[type];
    if (!f) return "";
    return sys === "IP" ? f.ipUnit : f.siUnit;
  }

  function toDisplay(val, type, sys) {
    const f = FACTORS[type];
    if (!f || val == null || !isFinite(val)) return val;
    return f.toDisplay(val, sys);
  }

  function fromDisplay(val, type, sys) {
    const f = FACTORS[type];
    if (!f || val == null || !isFinite(val)) return val;
    return f.fromDisplay(val, sys);
  }

  function fmtNum(val, decimals = 2) {
    if (val == null || !isFinite(val)) return "–";
    return Number(val).toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  }

  function fmt(val, type, sys, overrideDecimals) {
    if (val == null || !isFinite(val)) return "–";
    const f = FACTORS[type];
    if (!f) return fmtNum(val, overrideDecimals ?? 2);
    const dv = f.toDisplay(val, sys);
    const dec =
      overrideDecimals !== undefined
        ? overrideDecimals
        : typeof f.decimals === "function"
          ? f.decimals(sys)
          : f.decimals;
    return fmtNum(dv, dec);
  }

  function fmtWithUnit(val, type, sys, overrideDecimals) {
    const u = getUnit(type, sys);
    return `${fmt(val, type, sys, overrideDecimals)}${u ? " " + u : ""}`;
  }

  return { FACTORS, getUnit, toDisplay, fromDisplay, fmt, fmtNum, fmtWithUnit };
})();
