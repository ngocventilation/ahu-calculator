/**
 * Moist-air psychrometric engine based on:
 * ASHRAE Handbook — Fundamentals (2017 / 2021), Chapter 1: Psychrometrics
 *
 * Equations implemented (all SI):
 *   - Atmospheric pressure vs altitude: Eq. 3
 *   - Saturation vapor pressure over ice & water (Hyland–Wexler): Eq. 5 & 6
 *   - Humidity ratio from RH: Eq. 20 & 22
 *   - Humidity ratio from DB & WB: Eq. 33 & 35 (water / ice)
 *   - Specific enthalpy: Eq. 30  h = 1.006*t + W*(2501 + 1.86*t)
 *   - Specific volume: Eq. 28    v = 0.287042 * T * (1 + 1.607858*W) / p
 *   - Dew point (Peppers/ASHRAE): Eq. 39 & 40 (or exact inversion via bisection)
 *   - Wet bulb from (DB, W): numerical inversion of Eq. 33/35 via bisection
 *   - Moist-air specific heat: cp = 1.006 + 1.86*W (kJ/kg·K)
 */

(function (root) {
  const Psychro = {};

  /** Standard atmospheric pressure in kPa from altitude Z in meters (ASHRAE Eq. 3). */
  Psychro.atmPressure = function (altM = 0) {
    return 101.325 * Math.pow(1 - 2.25577e-5 * altM, 5.2559);
  };

  /** Saturation vapor pressure p_ws in kPa at dry-bulb temperature t in °C (Hyland–Wexler, ASHRAE Eq. 5 & 6). */
  Psychro.pws = function (tC) {
    const T = tC + 273.15;
    let lnP;
    if (tC < 0) {
      // Over ice (Eq. 5)
      lnP =
        -5.6745359e3 / T +
        6.3925247 -
        9.677843e-3 * T +
        6.2215701e-7 * T * T +
        2.0747825e-9 * T * T * T -
        9.484024e-13 * T * T * T * T +
        4.1635019 * Math.log(T);
    } else {
      // Over liquid water (Eq. 6)
      lnP =
        -5.8002206e3 / T +
        1.3914993 -
        4.8640239e-2 * T +
        4.1764768e-5 * T * T -
        1.4452093e-8 * T * T * T +
        6.5459673 * Math.log(T);
    }
    return Math.exp(lnP) / 1000; // Pa -> kPa
  };

  /** Humidity ratio W (kg/kg dry air) from vapor pressure p_w (kPa) and atmospheric pressure p (kPa). */
  Psychro.WFromPw = function (pw, p) {
    const safePw = Math.min(Math.max(pw, 0), p * 0.999);
    return (0.621945 * safePw) / (p - safePw);
  };

  /** Vapor pressure p_w (kPa) from humidity ratio W (kg/kg) and pressure p (kPa). */
  Psychro.pwFromW = function (W, p) {
    return (p * Math.max(W, 0)) / (0.621945 + Math.max(W, 0));
  };

  /** Saturation humidity ratio W_s (kg/kg) at temperature t (°C) and pressure p (kPa). */
  Psychro.Ws = function (tC, p) {
    return Psychro.WFromPw(Psychro.pws(tC), p);
  };

  /** Humidity ratio W (kg/kg) from dry-bulb t (°C), relative humidity rh (0..100%), and p (kPa). */
  Psychro.WFromDbRh = function (tDb, rhPct, p) {
    const rh = Math.min(Math.max(rhPct, 0), 100) / 100;
    const pw = rh * Psychro.pws(tDb);
    return Psychro.WFromPw(pw, p);
  };

  /** Humidity ratio W (kg/kg) from dry-bulb tDb (°C), wet-bulb tWb (°C), and p (kPa). (ASHRAE Eq. 35/37) */
  Psychro.WFromDbWb = function (tDb, tWb, p) {
    const wb = Math.min(tWb, tDb);
    const WsStar = Psychro.Ws(wb, p);
    let W;
    if (wb >= 0) {
      W =
        ((2501 - 2.326 * wb) * WsStar - 1.006 * (tDb - wb)) /
        (2501 + 1.86 * tDb - 4.186 * wb);
    } else {
      W =
        ((2830 - 0.24 * wb) * WsStar - 1.006 * (tDb - wb)) /
        (2830 + 1.86 * tDb - 2.1 * wb);
    }
    return Math.max(W, 0);
  };

  /** Specific enthalpy h (kJ/kg dry air) from tDb (°C) and W (kg/kg). (ASHRAE Eq. 30) */
  Psychro.enthalpy = function (tDb, W) {
    return 1.006 * tDb + W * (2501 + 1.86 * tDb);
  };

  /** Dry-bulb tDb (°C) from enthalpy h (kJ/kg) and humidity ratio W (kg/kg). */
  Psychro.tFromHW = function (h, W) {
    return (h - 2501 * W) / (1.006 + 1.86 * W);
  };

  /** Specific volume v (m³/kg dry air) from tDb (°C), W (kg/kg), and p (kPa). (ASHRAE Eq. 28) */
  Psychro.specVol = function (tDb, W, p) {
    return (0.287042 * (tDb + 273.15) * (1 + 1.607858 * W)) / p;
  };

  /** Specific heat of moist air cp (kJ/kg dry air · K). */
  Psychro.cp = function (W) {
    return 1.006 + 1.86 * Math.max(W, 0);
  };

  /** Relative humidity (%) from tDb (°C), W (kg/kg), and p (kPa). */
  Psychro.rhFromDbW = function (tDb, W, p) {
    const pw = Psychro.pwFromW(W, p);
    const pws = Psychro.pws(tDb);
    if (pws <= 0) return 0;
    return Math.min(Math.max((pw / pws) * 100, 0), 100);
  };

  /** Dew point (°C) solved precisely by bisection on Hyland–Wexler pws(tdp) = pw. */
  Psychro.dewPoint = function (W, p) {
    const pw = Psychro.pwFromW(W, p);
    if (pw <= 1e-6) return -60;
    let lo = -60;
    let hi = 90;
    for (let i = 0; i < 60; i++) {
      const mid = 0.5 * (lo + hi);
      if (Psychro.pws(mid) < pw) lo = mid;
      else hi = mid;
    }
    return 0.5 * (lo + hi);
  };

  /** Wet-bulb (°C) solved precisely by bisection from tDb (°C), W (kg/kg), and p (kPa). */
  Psychro.wetBulb = function (tDb, W, p) {
    const targetW = Math.max(W, 0);
    const loBound = -40;
    let lo = loBound;
    let hi = tDb;
    if (Psychro.WFromDbWb(tDb, hi, p) <= targetW) return hi;
    for (let i = 0; i < 60; i++) {
      const mid = 0.5 * (lo + hi);
      const wMid = Psychro.WFromDbWb(tDb, mid, p);
      if (wMid < targetW) lo = mid;
      else hi = mid;
    }
    return 0.5 * (lo + hi);
  };

  /** Liquid water enthalpy h_w (kJ/kg) at temperature t (°C). */
  Psychro.waterEnthalpy = function (tC) {
    return 4.186 * tC;
  };

  /** Complete moist-air state object from (tDb, W, p). */
  Psychro.stateFromDbW = function (tDb, W, p) {
    const Wsat = Psychro.Ws(tDb, p);
    const saturated = W > Wsat;
    const Wclamped = Math.max(0, W);
    const rh = Math.min(100, Psychro.rhFromDbW(tDb, Wclamped, p));
    const h = Psychro.enthalpy(tDb, Wclamped);
    const v = Psychro.specVol(tDb, Wclamped, p);
    const tdp = Psychro.dewPoint(Wclamped, p);
    const twb = saturated ? tDb : Psychro.wetBulb(tDb, Wclamped, p);
    return {
      db: tDb,
      wb: twb,
      rh,
      dp: tdp,
      W: Wclamped, // kg/kg
      h,           // kJ/kg
      v,           // m³/kg
      rho: 1 / v,  // kg dry air / m³
      cp: Psychro.cp(Wclamped),
      saturated
    };
  };

  /** Complete moist-air state object from (tDb, secondVal, mode: "wb"|"rh", p). */
  Psychro.state = function (tDb, secondVal, mode, p) {
    let W;
    if (mode === "rh") {
      W = Psychro.WFromDbRh(tDb, secondVal, p);
    } else if (mode === "dp") {
      W = Psychro.WFromPw(Psychro.pws(Math.min(secondVal, tDb)), p);
    } else {
      W = Psychro.WFromDbWb(tDb, secondVal, p);
    }
    return Psychro.stateFromDbW(tDb, W, p);
  };

  /** Complete moist-air state object from (h, W, p), clamped if supersaturated onto saturation curve. */
  Psychro.stateFromHW = function (h, W, p, clampSaturation = true) {
    let t = Psychro.tFromHW(h, W);
    let Wuse = Math.max(0, W);
    if (clampSaturation && Wuse > Psychro.Ws(t, p)) {
      // Find saturation point with the same enthalpy h
      let lo = -40;
      let hi = 90;
      for (let i = 0; i < 60; i++) {
        const mid = 0.5 * (lo + hi);
        const hm = Psychro.enthalpy(mid, Psychro.Ws(mid, p));
        if (hm < h) lo = mid;
        else hi = mid;
      }
      t = 0.5 * (lo + hi);
      Wuse = Psychro.Ws(t, p);
    }
    return Psychro.stateFromDbW(t, Wuse, p);
  };

  /** Standard air density ρ (kg/m³) at tDb (°C) and p (kPa). */
  Psychro.dryAirDensity = function (tDb, p) {
    return p / (0.28705 * (tDb + 273.15));
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = Psychro;
  } else {
    root.Psychro = Psychro;
  }
})(typeof window !== "undefined" ? window : globalThis);
