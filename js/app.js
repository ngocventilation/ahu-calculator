/**
 * Main Application Controller for AHU Calculator Suite
 * Handles tab navigation, SI/IP toggle, VI/EN toggle, two-way SVG/form input sync,
 * live calculation rendering, modal dialogs, CSV export, and printable reports.
 */

(function () {
  const CALC_ORDER = ["system", "wheel", "coil", "mixing", "plate", "heatpipe", "psychro"];
  const NAV_KEYS = {
    system: "navSystem",
    wheel: "navWheel",
    coil: "navCoil",
    mixing: "navMixing",
    plate: "navPlate",
    heatpipe: "navHeatPipe",
    psychro: "navPsychro"
  };

  let state = {
    activeCalc: "system",
    unitSys: "SI",
    lang: "vi",
    data: {}
  };

  let lastResult = null;
  let detailsOpen = false;

  // Initialize defaults for every calculator
  CALC_ORDER.forEach((id) => {
    state.data[id] = JSON.parse(JSON.stringify(window.Calculators[id].defaults));
  });

  // Elements
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function showToast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove("show"), 2200);
  }

  function applyStaticI18n() {
    const t = (k) => window.I18N.t(k, state.lang);
    $("#brandTitle").textContent = t("appTitle");
    $("#brandSub").textContent = t("appSub");
    $("#btnResetText").textContent = t("resetBtn");
    $("#btnCsvText").textContent = t("exportCsvBtn");
    $("#btnSaveText").textContent = t("saveBtn");
    $("#btnSavedText").textContent = t("savedBtn");
    $("#btnPrintText").textContent = t("printBtn");
    $("#btnCompanyText").textContent = t("companyBtn");
    $("#btnEnlarge").textContent = t("enlargeBtn");
    $("#diagramHintText").textContent = t("diagramHint");
    $("#stateTableTitle").textContent = t("stateTableTitle");
    const liveEl = $("#liveIndicatorText");
    if (liveEl) liveEl.textContent = state.lang === "vi" ? "Tự động cập nhật" : "Live updating";
    $("#workingTitle").textContent = t("workingTitle");
    $("#methodTitle").textContent = t("methodTitle");
    $("#assumptionsTitle").textContent = t("assumptionsTitle");
    $("#disclaimerText").textContent = t("disclaimer");
    $("#footerText").textContent = t("footerText");
    $("#lblCompanyName").textContent = t("companyName");
    $("#lblPreparedBy").textContent = t("preparedBy");
    $("#lblProjectName").textContent = t("projectName");
    $("#lblUploadLogo").textContent = t("uploadLogo");
    $("#btnRemoveLogo").textContent = t("removeLogo");
    $("#logoNote").textContent = t("logoNote");

    renderTabs();
  }

  function getVisibleTabs() {
    const sysCfg = state.data.system || {};
    return CALC_ORDER.filter((id) => {
      if (id === "system" || id === "psychro") return true;
      if (id === "wheel") return !!(sysCfg.hasExhaust && sysCfg.hasErw);
      if (id === "coil") return !!sysCfg.hasCoil;
      if (id === "mixing") return !!sysCfg.hasMixing;
      if (id === "plate") return !!sysCfg.hasPlate;
      if (id === "heatpipe") return !!sysCfg.hasHeatPipe;
      return true;
    });
  }

  function renderTabs() {
    const nav = $("#calcTabs");
    const visible = getVisibleTabs();
    if (!visible.includes(state.activeCalc)) {
      state.activeCalc = "system";
    }
    nav.innerHTML = visible.map((id) => {
      const label = window.I18N.t(NAV_KEYS[id], state.lang);
      return `<button type="button" class="calc-tab ${state.activeCalc === id ? "active" : ""}" data-calc="${id}">${label}</button>`;
    }).join("");
  }

  function updatePrintHeader() {
    const meta = window.Report.loadMeta();
    const calc = window.Calculators[state.activeCalc];
    $("#printCompany").textContent = meta.company || "AHU Calculator Suite";
    const parts = [];
    if (meta.project) parts.push(`${state.lang === "vi" ? "Dự án" : "Project"}: ${meta.project}`);
    if (meta.preparedBy) parts.push(`${state.lang === "vi" ? "Người lập" : "By"}: ${meta.preparedBy}`);
    parts.push(new Date().toLocaleDateString(state.lang === "vi" ? "vi-VN" : "en-US"));
    $("#printMeta").textContent = `${calc.title(state.lang)} · ${parts.join(" · ")}`;
    const logoWrap = $("#printLogoWrap");
    if (meta.logo) {
      logoWrap.innerHTML = `<img src="${meta.logo}" alt="Company logo" />`;
    } else {
      logoWrap.innerHTML = "";
    }
  }

  function renderStateTable(stTable) {
    const U = window.Units;
    const t = (k) => window.I18N.t(k, state.lang);
    const sys = state.unitSys;
    const tU = U.getUnit("temp", sys);
    const wU = U.getUnit("humRatio", sys);
    const hU = U.getUnit("enthalpy", sys);
    const vU = U.getUnit("specVol", sys);

    const head = `<tr><th>${t("colProperty")}</th>${stTable.columns.map((c) => `<th>${c}</th>`).join("")}</tr>`;
    const rows = [
      [`${t("propDb")}, ${tU}`, stTable.states.map((st) => U.fmt(st.db, "temp", sys))],
      [`${t("propWb")}, ${tU}`, stTable.states.map((st) => U.fmt(st.wb, "temp", sys))],
      [`${t("propRh")}, %`, stTable.states.map((st) => U.fmtNum(st.rh, 1))],
      [`${t("propDp")}, ${tU}`, stTable.states.map((st) => U.fmt(st.dp, "temp", sys))],
      [`${t("propW")}, ${wU}`, stTable.states.map((st) => U.fmt(st.W, "humRatio", sys))],
      [`${t("propH")}, ${hU}`, stTable.states.map((st) => U.fmt(st.h, "enthalpy", sys))],
      [`${t("propV")}, ${vU}`, stTable.states.map((st) => U.fmt(st.v, "specVol", sys))]
    ];

    $("#statesThead").innerHTML = head;
    $("#statesTbody").innerHTML = rows
      .map(([lbl, vals]) => `<tr><td>${lbl}</td>${vals.map((v) => `<td>${v}</td>`).join("")}</tr>`)
      .join("");
  }

  function renderOutputsOnly() {
    const calc = window.Calculators[state.activeCalc];
    const data = state.data[state.activeCalc];
    const res = calc.compute(data, state.unitSys, state.lang);
    lastResult = res;

    // Header
    $("#pageTitle").textContent = calc.title(state.lang);
    $("#pageSubtitle").textContent = calc.subtitle(state.lang);
    $("#pageStandard").textContent = calc.standard;

    // Mode badge
    const badge = $("#modeBadge");
    if (res.modeBadge) {
      badge.className = `mode-banner ${res.modeBadge.cls}`;
      badge.textContent = res.modeBadge.text;
      badge.style.display = "inline-flex";
    } else {
      badge.style.display = "none";
    }

    // Warnings
    const warnEl = $("#warningsBox");
    if (res.warnings && res.warnings.length) {
      warnEl.innerHTML = res.warnings.map((w) => `<div class="alert-box alert-warning">⚠ <span>${w}</span></div>`).join("");
      warnEl.style.display = "flex";
      warnEl.style.flexDirection = "column";
      warnEl.style.gap = "8px";
    } else {
      warnEl.innerHTML = "";
      warnEl.style.display = "none";
    }

    // Diagram (preserve focus if user is typing inside SVG input)
    const activeSvgField =
      document.activeElement && document.activeElement.dataset && document.activeElement.dataset.svgField
        ? document.activeElement.dataset.svgField
        : null;
    if (!activeSvgField) {
      $("#diagramWrap").innerHTML = res.svgHtml;
    } else {
      // Update only non-focused text/elements by replacing SVG later or keeping it smooth
      // Save cursor position
      const selStart = document.activeElement.selectionStart;
      const selEnd = document.activeElement.selectionEnd;
      $("#diagramWrap").innerHTML = res.svgHtml;
      const refocused = $(`#diagramWrap [data-svg-field="${activeSvgField}"]`);
      if (refocused) {
        refocused.focus();
        try { refocused.setSelectionRange(selStart, selEnd); } catch {}
      }
    }

    // Quick component toggle bar (above schematic)
    const quickBarEl = $("#diagramQuickBar");
    if (quickBarEl) {
      quickBarEl.innerHTML = calc.renderQuickBar ? calc.renderQuickBar(data, state.lang) : "";
    }

    // Show inline-edit hint only on schematics that have embedded inputs
    const hasSvgInputs = !!$("#diagramWrap [data-svg-field]");
    const hintEl = $("#diagramHintText");
    if (hintEl && hintEl.parentElement) {
      hintEl.parentElement.style.display = hasSvgInputs ? "flex" : "none";
    }

    // Keep enlarged diagram modal live-synced if currently open
    if ($("#enlargeModal").classList.contains("open")) {
      const mQuick = calc.renderQuickBar
        ? `<div class="diagram-quick-bar modal-quick-bar">${calc.renderQuickBar(data, state.lang)}</div>`
        : "";
      $("#enlargeBody").innerHTML = `${mQuick}${res.svgHtml}`;
    }

    // Optional Live Psychrometric Process Chart
    const extraEl = $("#extraChartSlot");
    if (extraEl) {
      if (res.extraChartHtml) {
        extraEl.innerHTML = res.extraChartHtml;
        extraEl.style.display = "block";
      } else {
        extraEl.innerHTML = "";
        extraEl.style.display = "none";
      }
    }

    // KPIs
    $("#kpiGrid").innerHTML = res.kpis
      .map(
        (k) => `
        <div class="kpi-card ${k.highlight ? "highlight" : ""}">
          <div class="kpi-label">${k.label}</div>
          <div class="kpi-value ${k.accent || ""}">${k.value}</div>
          ${k.sub ? `<div class="kpi-sub">${k.sub}</div>` : ""}
        </div>`
      )
      .join("");

    // State table
    renderStateTable(res.statesTable);

    // Working
    $("#workingList").innerHTML = res.working
      .map(
        (w) => `
        <div class="working-row">
          <div class="working-label">${w.label}</div>
          <div class="working-block">${w.expr}</div>
        </div>`
      )
      .join("");

    // Method & assumptions
    $("#methodText").textContent = res.method;
    $("#assumptionsList").innerHTML = (res.assumptions || []).map((a) => `<li>${a}</li>`).join("");

    updatePrintHeader();
  }

  function renderAll() {
    renderTabs();
    const calc = window.Calculators[state.activeCalc];
    const data = state.data[state.activeCalc];
    $("#inputPanelBody").innerHTML = calc.renderInputs(data, state.unitSys, state.lang);
    const detailsPanel = $(".details-panel");
    if (detailsPanel && detailsOpen) detailsPanel.classList.add("open");
    renderOutputsOnly();
  }

  function syncValueToForm(field, siValue, unitType) {
    const el = $(`#inputPanelBody [data-field="${field}"]`);
    if (!el || document.activeElement === el) return;
    if (el.tagName === "SELECT") {
      el.value = siValue;
      return;
    }
    const disp = unitType && unitType !== "none" ? window.Units.fromDisplay : null;
    if (disp) {
      el.value = Number(window.Units.toDisplay(siValue, unitType, state.unitSys).toFixed(unitType === "flow" || unitType === "alt" ? 0 : 1));
    } else {
      el.value = siValue;
    }
  }

  function handleNumericInput(el, isSvg) {
    const field = isSvg ? el.dataset.svgField : el.dataset.field;
    const unitType = el.dataset.unit || "none";
    const data = state.data[state.activeCalc];
    const calc = window.Calculators[state.activeCalc];

    if (el.tagName === "SELECT") {
      data[field] = el.value;
      if (calc.onFieldChange) calc.onFieldChange(field, data);
      renderAll();
      return;
    }

    const raw = parseFloat(el.value);
    if (!isFinite(raw)) return;
    const siVal = unitType !== "none" ? window.Units.fromDisplay(raw, unitType, state.unitSys) : raw;
    data[field] = siVal;
    if (calc.onFieldChange) calc.onFieldChange(field, data);

    // Sync counterpart control without breaking typing/drag focus
    if (isSvg) {
      syncValueToForm(field, siVal, unitType);
      // If wheel eff changed via svg, update dropdown & counterpart
      if (state.activeCalc === "wheel" && (field === "effS" || field === "effL")) {
        const sel = $(`#inputPanelBody [data-field="wheelType"]`);
        if (sel) sel.value = data.wheelType;
      }
      renderOutputsOnly();
    } else {
      // Sync paired range <-> number inputs sharing the same data-field
      $$(`#inputPanelBody [data-field="${field}"]`).forEach((peer) => {
        if (peer === el) return;
        peer.value = el.value;
      });
      renderOutputsOnly();
    }
  }

  // Event bindings
  function bindEvents() {
    // Calculator tab click
    $("#calcTabs").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-calc]");
      if (!btn) return;
      state.activeCalc = btn.dataset.calc;
      detailsOpen = false;
      renderTabs();
      renderAll();
    });

    // SI / IP switcher
    $("#unitToggle").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-unit-sys]");
      if (!btn) return;
      state.unitSys = btn.dataset.unitSys;
      $$("#unitToggle button").forEach((b) => b.classList.toggle("active", b === btn));
      renderAll();
    });

    // VI / EN switcher
    $("#langToggle").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-lang]");
      if (!btn) return;
      state.lang = btn.dataset.lang;
      $$("#langToggle button").forEach((b) => b.classList.toggle("active", b === btn));
      applyStaticI18n();
      renderAll();
    });

    // Form input live updates
    $("#inputPanelBody").addEventListener("input", (e) => {
      if (e.target.matches("[data-field]") && e.target.tagName !== "SELECT" && e.target.type !== "checkbox") {
        handleNumericInput(e.target, false);
      }
    });
    $("#inputPanelBody").addEventListener("change", (e) => {
      if (e.target.matches("input[type='checkbox'][data-field]")) {
        const field = e.target.dataset.field;
        const data = state.data[state.activeCalc];
        const calc = window.Calculators[state.activeCalc];
        data[field] = e.target.checked;
        if (calc.onFieldChange) calc.onFieldChange(field, data);
        renderAll();
        return;
      }
      if (e.target.matches("select[data-field]")) {
        handleNumericInput(e.target, false);
      }
    });
    $("#inputPanelBody").addEventListener("click", (e) => {
      const toggle = e.target.closest("[data-toggle-details]");
      if (toggle) {
        detailsOpen = !detailsOpen;
        const panel = $(".details-panel");
        if (panel) panel.classList.toggle("open", detailsOpen);
        return;
      }
      const spBtn = e.target.closest("[data-set-second]");
      if (spBtn) {
        const calc = window.Calculators[state.activeCalc];
        if (calc.handleSpecialAction("secondProp", spBtn.dataset.setSecond, state.data[state.activeCalc])) renderAll();
        return;
      }
      const effBtn = e.target.closest("[data-set-effmode]");
      if (effBtn) {
        const calc = window.Calculators[state.activeCalc];
        if (calc.handleSpecialAction("effMode", effBtn.dataset.setEffmode, state.data[state.activeCalc])) renderAll();
        return;
      }
      const pmBtn = e.target.closest("[data-set-pmode]");
      if (pmBtn) {
        const calc = window.Calculators[state.activeCalc];
        if (calc.handleSpecialAction("pmode", pmBtn.dataset.setPmode, state.data[state.activeCalc])) renderAll();
      }
    });

    // SVG inline input live updates
    $("#diagramWrap").addEventListener("input", (e) => {
      if (e.target.matches("[data-svg-field]")) {
        handleNumericInput(e.target, true);
      }
    });
    $("#diagramWrap").addEventListener("click", (e) => {
      const presetBtn = e.target.closest("[data-svg-preset]");
      if (presetBtn) {
        const calc = window.Calculators[state.activeCalc];
        if (calc.handleSpecialAction("preset", presetBtn.dataset.svgPreset, state.data[state.activeCalc])) renderAll();
      }
    });

    // Toolbar buttons
    $("#btnReset").addEventListener("click", () => {
      state.data[state.activeCalc] = JSON.parse(JSON.stringify(window.Calculators[state.activeCalc].defaults));
      renderAll();
      showToast(window.I18N.t("toastReset", state.lang));
    });

    $("#btnCsv").addEventListener("click", () => {
      if (!lastResult) return;
      const fname = `ahu-${state.activeCalc}-${new Date().toISOString().slice(0, 10)}.csv`;
      window.Report.exportCsv(fname, lastResult.csvRows || [], lastResult.statesTable, state.unitSys);
      showToast(window.I18N.t("toastCsv", state.lang));
    });

    $("#btnPrint").addEventListener("click", () => {
      updatePrintHeader();
      window.print();
    });

    $("#btnCompany").addEventListener("click", () => {
      $("#reportMetaPanel").classList.toggle("open");
    });

    // Company metadata inputs
    const meta = window.Report.loadMeta();
    $("#metaCompany").value = meta.company || "";
    $("#metaPreparedBy").value = meta.preparedBy || "";
    $("#metaProject").value = meta.project || "";
    if (meta.logo) {
      $("#logoPreview").src = meta.logo;
      $("#logoPreview").style.display = "block";
    }
    const saveMetaFromForm = () => {
      const m = window.Report.loadMeta();
      m.company = $("#metaCompany").value;
      m.preparedBy = $("#metaPreparedBy").value;
      m.project = $("#metaProject").value;
      window.Report.saveMeta(m);
      updatePrintHeader();
    };
    ["#metaCompany", "#metaPreparedBy", "#metaProject"].forEach((id) => $(id).addEventListener("input", saveMetaFromForm));

    $("#metaLogoInput").addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const m = window.Report.loadMeta();
        m.logo = reader.result;
        window.Report.saveMeta(m);
        $("#logoPreview").src = reader.result;
        $("#logoPreview").style.display = "block";
        updatePrintHeader();
      };
      reader.readAsDataURL(file);
    });
    $("#btnRemoveLogo").addEventListener("click", () => {
      const m = window.Report.loadMeta();
      delete m.logo;
      window.Report.saveMeta(m);
      $("#logoPreview").style.display = "none";
      $("#metaLogoInput").value = "";
      updatePrintHeader();
    });

    // Quick toggle chips (above diagram & inside enlarged modal)
    const handleQuickToggle = (e) => {
      const chip = e.target.closest("[data-quick-toggle]");
      if (!chip || chip.disabled) return;
      const field = chip.dataset.quickToggle;
      const data = state.data[state.activeCalc];
      const calc = window.Calculators[state.activeCalc];
      data[field] = !data[field];
      if (calc.onFieldChange) calc.onFieldChange(field, data);
      renderAll();
    };
    $("#diagramQuickBar").addEventListener("click", handleQuickToggle);
    $("#enlargeBody").addEventListener("click", handleQuickToggle);

    // Enlarge diagram modal
    $("#btnEnlarge").addEventListener("click", () => {
      if (!lastResult) return;
      const calc = window.Calculators[state.activeCalc];
      const data = state.data[state.activeCalc];
      $("#enlargeTitle").textContent = calc.title(state.lang);
      const mQuick = calc.renderQuickBar
        ? `<div class="diagram-quick-bar modal-quick-bar">${calc.renderQuickBar(data, state.lang)}</div>`
        : "";
      $("#enlargeBody").innerHTML = `${mQuick}${lastResult.svgHtml}`;
      $("#enlargeModal").classList.add("open");
    });

    // Save project modal
    $("#btnSave").addEventListener("click", () => {
      const calc = window.Calculators[state.activeCalc];
      $("#saveModalTitle").textContent = window.I18N.t("saveModalTitle", state.lang);
      $("#lblCalcTitle").textContent = window.I18N.t("calcTitleLabel", state.lang);
      $("#saveCalcTitle").value = `${calc.title(state.lang)} — ${new Date().toLocaleDateString()}`;
      $("#saveModal").classList.add("open");
    });

    $("#btnSaveConfirm").addEventListener("click", () => {
      const title = $("#saveCalcTitle").value.trim();
      window.Report.saveCalculation(title, state.activeCalc, state.data[state.activeCalc]);
      $("#saveModal").classList.remove("open");
      showToast(window.I18N.t("toastSaved", state.lang));
    });

    // Saved list modal
    const renderSavedModal = () => {
      const list = window.Report.loadSavedList();
      const t = (k) => window.I18N.t(k, state.lang);
      $("#savedModalTitle").textContent = t("savedModalTitle");
      if (!list.length) {
        $("#savedList").innerHTML = `<p style="color:var(--text-muted); font-size:0.86rem;">${t("noSaved")}</p>`;
      } else {
        $("#savedList").innerHTML = list
          .map(
            (item) => `
            <div class="saved-item">
              <div class="saved-item-info">
                <div class="saved-item-title">${item.title}</div>
                <div class="saved-item-meta">${item.calcId.toUpperCase()} · ${new Date(item.savedAt).toLocaleString()}</div>
              </div>
              <div style="display:flex; gap:6px;">
                <button type="button" class="btn btn-primary" data-load-saved="${item.id}">${t("load")}</button>
                <button type="button" class="btn btn-danger" data-del-saved="${item.id}">${t("delete")}</button>
              </div>
            </div>`
          )
          .join("");
      }
    };

    $("#btnSaved").addEventListener("click", () => {
      renderSavedModal();
      $("#savedModal").classList.add("open");
    });

    $("#savedList").addEventListener("click", (e) => {
      const loadBtn = e.target.closest("[data-load-saved]");
      if (loadBtn) {
        const item = window.Report.loadSavedList().find((x) => x.id === loadBtn.dataset.loadSaved);
        if (item && window.Calculators[item.calcId]) {
          state.activeCalc = item.calcId;
          state.data[item.calcId] = JSON.parse(JSON.stringify(item.data));
          $("#savedModal").classList.remove("open");
          renderTabs();
          renderAll();
          showToast(window.I18N.t("toastLoaded", state.lang));
        }
        return;
      }
      const delBtn = e.target.closest("[data-del-saved]");
      if (delBtn) {
        window.Report.deleteSaved(delBtn.dataset.delSaved);
        renderSavedModal();
      }
    });

    // Close modals
    $$("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => btn.closest(".modal-backdrop").classList.remove("open"));
    });
    $$(".modal-backdrop").forEach((m) => {
      m.addEventListener("click", (e) => {
        if (e.target === m) m.classList.remove("open");
      });
    });
  }

  // Boot
  applyStaticI18n();
  bindEvents();
  renderAll();
})();
