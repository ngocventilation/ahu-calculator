/**
 * Export to CSV (Excel-friendly with UTF-8 BOM), localStorage Save/Load, and Print Company Header.
 */

window.Report = (function () {
  const SAVED_KEY = "ahu_calc_saved_projects_v1";
  const META_KEY = "ahu_calc_company_meta_v1";

  function exportCsv(filename, rows, statesTable, sys) {
    const U = window.Units;
    const allRows = [...rows];
    if (statesTable && statesTable.states && statesTable.states.length) {
      allRows.push([]);
      allRows.push(["Psychrometric States", ...statesTable.columns]);
      const tU = U.getUnit("temp", sys);
      const wU = U.getUnit("humRatio", sys);
      const hU = U.getUnit("enthalpy", sys);
      const vU = U.getUnit("specVol", sys);
      allRows.push([`Dry bulb (${tU})`, ...statesTable.states.map((st) => U.toDisplay(st.db, "temp", sys).toFixed(2))]);
      allRows.push([`Wet bulb (${tU})`, ...statesTable.states.map((st) => U.toDisplay(st.wb, "temp", sys).toFixed(2))]);
      allRows.push(["Relative humidity (%)", ...statesTable.states.map((st) => st.rh.toFixed(1))]);
      allRows.push([`Dew point (${tU})`, ...statesTable.states.map((st) => U.toDisplay(st.dp, "temp", sys).toFixed(2))]);
      allRows.push([`Humidity ratio (${wU})`, ...statesTable.states.map((st) => U.toDisplay(st.W, "humRatio", sys).toFixed(2))]);
      allRows.push([`Enthalpy (${hU})`, ...statesTable.states.map((st) => U.toDisplay(st.h, "enthalpy", sys).toFixed(2))]);
      allRows.push([`Specific volume (${vU})`, ...statesTable.states.map((st) => U.toDisplay(st.v, "specVol", sys).toFixed(4))]);
    }

    const csv = allRows
      .map((r) =>
        (r || [])
          .map((cell) => {
            const s = String(cell ?? "");
            return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
          })
          .join(",")
      )
      .join("\r\n");

    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function loadSavedList() {
    try {
      return JSON.parse(localStorage.getItem(SAVED_KEY) || "[]");
    } catch {
      return [];
    }
  }

  function saveCalculation(title, calcId, data) {
    const list = loadSavedList();
    list.unshift({
      id: Date.now().toString(36),
      title: title || calcId,
      calcId,
      data: JSON.parse(JSON.stringify(data)),
      savedAt: new Date().toISOString()
    });
    localStorage.setItem(SAVED_KEY, JSON.stringify(list.slice(0, 50)));
  }

  function deleteSaved(id) {
    const list = loadSavedList().filter((item) => item.id !== id);
    localStorage.setItem(SAVED_KEY, JSON.stringify(list));
  }

  function loadMeta() {
    try {
      return JSON.parse(localStorage.getItem(META_KEY) || "{}");
    } catch {
      return {};
    }
  }

  function saveMeta(meta) {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  }

  return { exportCsv, loadSavedList, saveCalculation, deleteSaved, loadMeta, saveMeta };
})();
