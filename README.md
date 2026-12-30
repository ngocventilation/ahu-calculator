# AHU Calculator Suite

Web-based engineering calculator suite for **Air Handling Unit (AHU)** design checks, modeled after the clean, transparent engineering workflow of `calcforengineers.com` — with live interactive SVG schematics, step-by-step working, SI/IP unit switching, bilingual VI/EN UI, CSV/Excel export, local project saving, and print-ready PDF reports.

## Calculators Included

1. **Energy Recovery Wheel (ERW / Rotary Enthalpy Wheel)** — Sensible & latent effectiveness, OACF, EATR carry-over, purge/leakage airflow, total effectiveness, plant load reduction (`kW` & `TR`), exhaust state balance.
2. **Cooling Coil** — Total, sensible, and latent cooling capacity, SHR, condensate rate, chilled water flow (`CHW`).
3. **Plate Heat Exchanger (PHE)** — Cross-flow and counterflow fixed plate exchangers, direct effectiveness or `ε-NTU` (`U-value` & plate area), condensation dew-point check.
4. **Wrap-Around Heat Pipe (WAHX)** — Passive precooling and reheat, row-count presets, coil load saving comparison, dew-point warning.
5. **Mixing Box** — Adiabatic mixing of outdoor air (OA) and return air (RA) by dry-air mass flow.
6. **Full AHU System Process** — End-to-end simulation: `OA → Optional ERW → Mixing Box → Cooling Coil → Supply Fan Heat (SFP) → SA`.
7. **Psychrometrics & Live Chart** — Exact ASHRAE moist-air property lookup (`DB`, `WB`, `RH`, `DP`, `W`, `h`, `v`, `ρ`) plotted on an interactive SVG psychrometric chart.

## Engineering Standards & Equations

- **ASHRAE Handbook — Fundamentals (2017/2021), Chapter 1 (Psychrometrics)**:
  - Standard atmospheric pressure vs. altitude (Eq. 3)
  - Hyland–Wexler saturation vapor pressure over water and ice (Eq. 5 & 6)
  - Humidity ratio, enthalpy (Eq. 30), specific volume (Eq. 28), dew point & wet-bulb inversion via bisection
- **ASHRAE Handbook — HVAC Systems and Equipment** (Air-to-Air Energy Recovery) & **AHRI Standard 1060** (OACF, EATR, sensible/latent/total effectiveness)
- **ASHRAE Fundamentals Chapter 4 (Heat Transfer)** (`ε-NTU` for counterflow & cross-flow unmixed heat exchangers)

## Features

- **Interactive SVG schematics**: edit key inputs directly inside the schematic diagram, synced two-way with the form.
- **SI / IP unit switcher** (`°C / °F`, `L/s / CFM`, `kW / MBH`, `g/kg / gr/lb`, `kJ/kg / Btu/lb`, `Pa / in. wg`, `m / ft`).
- **VI / EN language toggle**.
- **Step-by-step working**: every intermediate substituted equation is shown transparently.
- **Export Excel (CSV)** with UTF-8 BOM support for Vietnamese text.
- **Save / Load projects** locally via browser `localStorage`.
- **Print / PDF report** with customizable company name, engineer name, project name, and local company logo.

## Local Usage

No build step or server dependencies required — open `index.html` directly in any modern browser, or serve locally:

```bash
python3 -m http.server 8080
```

## GitHub Pages Deployment

Since this is a pure static HTML/CSS/JS site, you can publish it directly via **GitHub Repository Settings → Pages → Source: `Deploy from a branch` → `main` / `/ (root)`**.

## Disclaimer

Results are intended for preliminary design, verification, and educational purposes. Confirm all final designs against applicable local codes, project specifications, and manufacturer selection software.
