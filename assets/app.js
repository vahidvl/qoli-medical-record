/* Qoli (Tileh) Medical Record & Clinical Decision System — Interactive Application (v3.0) */
(function () {
  "use strict";

  const state = {
    activeTab: "overview",
    selectedTimelineId: null,
    tlFilter: "all",
    cloudFilter: "all",
    selectedCloudId: null,
    refFilter: "all",
    refTierFilter: "all",
    refSearch: "",
    cbcMode: "rbc",
    xrayLeft: "p1_lat_full",
    xrayRight: "p4_lat",
    xrayBrightness: 100,
    xrayContrast: 105,
    xrayInvert: false,
    reportIncludeXrays: true,
    openLayers: new Set(["l1", "l2", "l3", "l4"]),
    caseViewMode: "all", // all | quadrant | matrix | compare | cards
    caseCatFilter: "all",
    caseOutcomeFilter: "all",
    caseSearch: "",
    selectedQuadrantCaseId: "case_lw_4",
    pinnedCaseIds: ["case_lw_4", "case_lw_1", "case_impa_1"],
    openCaseIds: new Set(["case_lw_4", "case_lw_1", "case_impa_1"]),
    bayesSelections: {
      baermann: "pending",
      limb_xray: "pending",
      upc: "pending",
      spo2_hct: "pending",
      agp_pocus: "pending",
      temp_pulse: "pending"
    },
    simHydratedHct: 41.5,
    simSpo2: 96,
    calcWeightKg: 3.25,
    modelFilter: "all",
    modelSearch: "",
    openModelIds: new Set(["mo_carbon_v3", "mo_neon_v1"]),
    tpAvailFilter: "all",
    tpSearch: "",
    openProtocolIds: new Set(["tp_lungworm", "tp_mycoplasma"]),
    lb: { items: [], idx: 0, zoomIdx: 0, invert: false, hiContrast: false }
  };

  const ZOOM_LEVELS = [1, 1.8, 2.6];
  const dbm = window.QoliDB;

  function D() {
    return dbm.data;
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function toast(msg, ms = 3200) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove("show"), ms);
  }

  function uid(prefix) {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  }

  function safeUrl(u) {
    const s = String(u || "").trim();
    if (/^https?:\/\//i.test(s)) return s;
    return "#";
  }

  function formatFaTime(iso) {
    if (!iso) return "—";
    try {
      return new Date(iso).toLocaleString("fa-IR", { dateStyle: "short", timeStyle: "short" });
    } catch (_) {
      return iso;
    }
  }

  function parseRefBounds(refStr) {
    const s = String(refStr || "").replace(/≥/g, "");
    const m = s.match(/([0-9]+(?:\.[0-9]+)?)\s*[–-]\s*([0-9]+(?:\.[0-9]+)?)/);
    if (!m) return null;
    const lo = parseFloat(m[1]);
    const hi = parseFloat(m[2]);
    if (Number.isNaN(lo) || Number.isNaN(hi) || hi <= lo) return null;
    return { lo, hi };
  }

  function buildRangeGaugeHTML(val, refStr, flag) {
    const numVal = Number(val);
    const bounds = parseRefBounds(refStr);
    if (Number.isNaN(numVal) || !bounds || flag === "typo") return "";
    const span = bounds.hi - bounds.lo;
    // Normal zone occupies 18%..82% (64% width)
    const rel = (numVal - bounds.lo) / span;
    const pct = Math.max(4, Math.min(96, 18 + rel * 64));
    const dotColor = flag === "high" || numVal > bounds.hi
      ? "var(--rose)"
      : (flag === "low" || numVal < bounds.lo ? "var(--blue)" : "var(--emerald)");
    return `<span class="lab-gauge" aria-hidden="true" title="موقعیت نسبت به بازه مرجع (${esc(refStr)})">
      <span class="lab-gauge-norm"></span>
      <span class="lab-gauge-dot" style="left:${pct.toFixed(1)}%;background:${dotColor};"></span>
    </span>`;
  }

  /* ==================== THEME ==================== */
  function initTheme() {
    let saved = "light";
    try {
      const t = localStorage.getItem("qoli_theme_v2");
      if (t === "dark" || t === "light") saved = t;
    } catch (_) {}
    applyTheme(saved);
    document.getElementById("btn-theme-toggle").addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      applyTheme(next);
      try { localStorage.setItem("qoli_theme_v2", next); } catch (_) {}
    });
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const icon = document.getElementById("theme-icon");
    const label = document.getElementById("theme-label");
    if (theme === "dark") {
      icon.textContent = "☀️";
      label.textContent = "تم روشن";
    } else {
      icon.textContent = "🌙";
      label.textContent = "تم تیره";
    }
  }

  /* ==================== SYNC UI ==================== */
  function updateSyncUI() {
    const dot = document.getElementById("header-sync-dot");
    const label = document.getElementById("header-sync-label");
    const banner = document.getElementById("sync-banner");
    const bannerText = document.getElementById("sync-banner-text");
    const pendingFiles = dbm.pendingUploadCount();

    dot.className = "sync-dot";
    if (dbm.dirty) {
      dot.classList.add("dirty");
      label.textContent = pendingFiles > 0 ? `ذخیره‌نشده (${pendingFiles} فایل)` : "ذخیره‌نشده";
      banner.style.display = "block";
      bannerText.textContent = pendingFiles > 0
        ? `تغییرات محلی + ${pendingFiles} فایل جدید در مرورگر ذخیره شده است. برای ثبت دائمی در گیت‌هاب همگام‌سازی کنید.`
        : "تغییرات جدید در حافظه مرورگر (IndexedDB) ذخیره شده و آماده ثبت دائمی در گیت‌هاب است.";
    } else {
      dot.classList.add("synced");
      label.textContent = dbm.gh.token ? "همگام با گیت‌هاب" : "دیتابیس";
      banner.style.display = "none";
    }
  }

  function renderSyncModalStatus() {
    const box = document.getElementById("sync-modal-status");
    const pendingFiles = dbm.pendingUploadCount();
    const tokenState = dbm.gh.token ? "✅ توکن روی این دستگاه ذخیره است" : "⚠️ توکن وارد نشده (فقط ذخیره محلی IndexedDB فعال است)";
    box.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:4px;">
        <div><strong>وضعیت اتصال:</strong> ${tokenState}</div>
        <div><strong>وضعیت تغییرات:</strong> ${dbm.dirty ? `دارای تغییرات محلی ذخیره‌نشده در گیت‌هاب (${pendingFiles} فایل جدید)` : "بدون تغییر ذخیره‌نشده"}</div>
        <div><strong>آخرین ذخیره محلی:</strong> ${formatFaTime(dbm.lastSavedAt)}</div>
        <div><strong>آخرین همگام‌سازی گیت‌هاب:</strong> ${formatFaTime(dbm.lastSyncedAt)}</div>
      </div>
    `;
    document.getElementById("gh-owner").value = dbm.gh.owner || "vahidvl";
    document.getElementById("gh-repo").value = dbm.gh.repo || "qoli-medical-record";
    document.getElementById("gh-branch").value = dbm.gh.branch || "main";
    document.getElementById("gh-token").value = dbm.gh.token || "";
  }

  async function handleSyncPush() {
    if (!dbm.gh.token) {
      openSyncModal();
      toast("ابتدا توکن گیت‌هاب را وارد و ذخیره کنید.");
      return;
    }
    const dot = document.getElementById("header-sync-dot");
    dot.className = "sync-dot syncing";
    try {
      const res = await dbm.syncToGitHub();
      toast(`✅ با موفقیت در گیت‌هاب ثبت شد! (${res.uploadedCount} فایل جدید آپلود شد)`);
      renderSyncModalStatus();
      updateSyncUI();
    } catch (err) {
      toast("❌ خطا در همگام‌سازی: " + err.message, 5000);
      updateSyncUI();
    }
  }

  function openSyncModal() {
    renderSyncModalStatus();
    document.getElementById("sync-modal").classList.add("open");
    document.getElementById("sync-modal-close")?.focus();
  }

  /* ==================== GENERIC CRUD MODAL ==================== */
  let modalSubmitFn = null;
  let lastTriggerEl = null;

  function openFormModal(title, fields, onSubmit) {
    lastTriggerEl = document.activeElement;
    document.getElementById("crud-modal-title").textContent = title;
    const container = document.getElementById("crud-modal-fields");
    container.innerHTML = fields.map((f) => {
      const fullCls = f.full ? "form-group full" : "form-group";
      const val = f.value != null ? f.value : "";
      if (f.type === "textarea") {
        return `<div class="${fullCls}">
          <label for="mf_${esc(f.name)}">${esc(f.label)}</label>
          <textarea class="input" id="mf_${esc(f.name)}" name="${esc(f.name)}" placeholder="${esc(f.placeholder || "")}" ${f.required ? "required" : ""}>${esc(val)}</textarea>
        </div>`;
      }
      if (f.type === "select") {
        return `<div class="${fullCls}">
          <label for="mf_${esc(f.name)}">${esc(f.label)}</label>
          <select class="input" id="mf_${esc(f.name)}" name="${esc(f.name)}">
            ${(f.options || []).map((opt) => `<option value="${esc(opt.value)}" ${String(opt.value) === String(val) ? "selected" : ""}>${esc(opt.label)}</option>`).join("")}
          </select>
        </div>`;
      }
      if (f.type === "file") {
        return `<div class="${fullCls}">
          <label for="mf_${esc(f.name)}">${esc(f.label)}</label>
          <input class="input" id="mf_${esc(f.name)}" name="${esc(f.name)}" type="file" accept="${esc(f.accept || "*/*")}" ${f.required ? "required" : ""}>
        </div>`;
      }
      return `<div class="${fullCls}">
        <label for="mf_${esc(f.name)}">${esc(f.label)}</label>
        <input class="input ${f.ltr ? "ltr" : ""}" id="mf_${esc(f.name)}" name="${esc(f.name)}" type="${esc(f.type || "text")}" step="${esc(f.step || "any")}" value="${esc(val)}" placeholder="${esc(f.placeholder || "")}" ${f.required ? "required" : ""}>
      </div>`;
    }).join("");
    modalSubmitFn = onSubmit;
    document.getElementById("crud-modal").classList.add("open");
    const firstInput = container.querySelector("input, select, textarea");
    if (firstInput) firstInput.focus();
  }

  function closeFormModal() {
    document.getElementById("crud-modal").classList.remove("open");
    modalSubmitFn = null;
    if (lastTriggerEl && typeof lastTriggerEl.focus === "function") {
      try { lastTriggerEl.focus(); } catch (_) {}
    }
  }

  /* ==================== LIGHTBOX ==================== */
  function openLightbox(mediaItems, startIdx = 0) {
    const imgs = (mediaItems || []).filter((m) => m && (!m.mime || m.mime.startsWith("image/")));
    if (!imgs.length) return;
    state.lb = {
      items: imgs,
      idx: Math.max(0, Math.min(startIdx, imgs.length - 1)),
      zoomIdx: 0,
      invert: false,
      hiContrast: false
    };
    renderLightbox();
    document.getElementById("lightbox").classList.add("open");
    document.getElementById("lb-close-btn")?.focus();
  }

  function renderLightbox() {
    const { items, idx, zoomIdx, invert, hiContrast } = state.lb;
    const item = items[idx];
    if (!item) return;
    document.getElementById("lb-title").textContent = item.title || "";
    document.getElementById("lb-meta").textContent = `${item.date || ""} · ${item.clinic || ""} (${idx + 1}/${items.length})`;
    document.getElementById("lb-caption").textContent = item.caption || "";
    const img = document.getElementById("lb-img");
    img.src = dbm.resolveMediaSrc(item);
    img.alt = item.title || "";
    const z = ZOOM_LEVELS[zoomIdx];
    img.style.transform = `scale(${z})`;
    const filters = [];
    if (invert) filters.push("invert(1)");
    if (hiContrast) filters.push("contrast(135%) brightness(105%)");
    img.style.filter = filters.join(" ") || "none";
    document.getElementById("lb-zoom-btn").textContent = `🔍 بزرگ‌نمایی (${z}x)`;
    document.getElementById("lb-prev-btn").style.display = items.length > 1 ? "" : "none";
    document.getElementById("lb-next-btn").style.display = items.length > 1 ? "" : "none";
  }

  function closeLightbox() {
    document.getElementById("lightbox").classList.remove("open");
  }

  /* ==================== HEADER, TABS & GLOBAL SEARCH ==================== */
  function renderHeader() {
    const db = D();
    const p = db.profile;
    const weights = db.weights || [];
    const lastW = weights.length ? weights[weights.length - 1] : null;
    const wText = lastW ? `${lastW.kg} kg` : "۳٫۲۵ kg";
    const totalCases = db.similar_cases?.cases?.length || 0;
    const totalRefs = (db.references || []).length;

    const cntCasesEl = document.getElementById("tab-cnt-cases");
    if (cntCasesEl) cntCasesEl.textContent = String(totalCases);
    const cntRefsEl = document.getElementById("tab-cnt-refs");
    if (cntRefsEl) cntRefsEl.textContent = String(totalRefs);
    const cntModelsEl = document.getElementById("tab-cnt-models");
    if (cntModelsEl) {
      const distinctModels = new Set((db.model_opinions?.entries || []).map((e) => e.model_name).filter(Boolean)).size;
      cntModelsEl.textContent = String(distinctModels || 3);
    }
    const cntTpEl = document.getElementById("tab-cnt-treatment");
    if (cntTpEl) {
      cntTpEl.textContent = String((db.treatment_protocols?.protocols || []).length);
    }

    document.getElementById("header-chips").innerHTML = `
      <span class="chip chip-primary">${esc(p.sex)} · ${esc(p.age)}</span>
      <span class="chip">${esc(p.location)}</span>
      <span class="chip chip-emerald">رشد +۸۰٫۶٪: <span class="ltr">${esc(weights[0]?.kg || 1.8)} → ${esc(wText)}</span></span>
      <span class="chip chip-amber">VHS قلب: <span class="ltr">~7.6 v (نرمال)</span></span>
      <span class="chip chip-blue">${(db.media || []).length} مدرک · ${totalCases} کیس · ${totalRefs} منبع EBM</span>
    `;
  }

  function switchTab(tabId, focusTab = false) {
    state.activeTab = tabId;
    document.querySelectorAll(".tab-btn").forEach((b) => {
      const on = b.dataset.tab === tabId;
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.setAttribute("tabindex", on ? "0" : "-1");
      if (on) {
        try {
          b.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
        } catch (_) {}
        if (focusTab) b.focus();
      }
    });
    document.querySelectorAll(".tab-panel").forEach((p) => {
      const on = p.id === `tab-${tabId}`;
      p.classList.toggle("active", on);
      if (on) p.removeAttribute("hidden");
      else p.setAttribute("hidden", "");
    });
    if (tabId === "report") renderReport();
  }

  function runGlobalSearch(rawQuery) {
    const resEl = document.getElementById("global-search-results");
    const q = String(rawQuery || "").trim().toLowerCase();
    if (!q || q.length < 2) {
      resEl.hidden = true;
      resEl.innerHTML = "";
      return;
    }
    const db = D();
    const hits = [];

    for (const a of (db.proportional_analytics?.audit_highlights || [])) {
      const hay = `${a.title_fa} ${a.metric_ltr} ${a.explanation_fa}`.toLowerCase();
      if (hay.includes(q)) {
        hits.push({ tab: "certainty", cat: "📐 ممیزی و قیاس تناسبی", title: a.title_fa, sub: a.metric_ltr });
      }
    }
    for (const c of (db.similar_cases?.cases || [])) {
      const hay = `${c.title_fa} ${c.citation} ${c.protocol?.drugs || ""} ${c.takeaway_for_qoli_fa || ""}`.toLowerCase();
      if (hay.includes(q)) {
        hits.push({ tab: "cases", caseId: c.id, cat: `🔬 کیس مشابه (تطابق ${c.match_pct}%)`, title: c.title_fa, sub: c.citation });
      }
    }
    for (const m of (db.medications || [])) {
      const hay = `${m.drug} ${m.class} ${m.actual_usage} ${m.clinical_response} ${m.risk_note}`.toLowerCase();
      if (hay.includes(q)) {
        hits.push({ tab: "overview", layer: "l5", cat: `💊 کارنامه دارویی (${m.date})`, title: m.drug, sub: `${m.actual_usage} — ${m.clinical_response}` });
      }
    }
    for (const t of (db.timeline || [])) {
      const hay = `${t.title} ${t.date} ${(t.happened || []).join(" ")} ${t.analysis || ""}`.toLowerCase();
      if (hay.includes(q)) {
        hits.push({ tab: "timeline", tlId: t.id, cat: `🕒 تایم‌لاین (${t.date})`, title: t.title, sub: t.analysis || "" });
      }
    }
    for (const p of (db.treatment_protocols?.protocols || [])) {
      const pHay = `${p.diagnosis_fa} ${p.entry_gate_fa} ${p.status_label_fa}`.toLowerCase();
      if (pHay.includes(q)) {
        hits.push({ tab: "treatment", tpId: p.id, cat: `💊 پروتکل درمان (اولویت ${p.priority})`, title: p.diagnosis_fa, sub: p.cure_rate_fa });
      }
      for (const dr of (p.drugs || [])) {
        const dHay = `${dr.generic_name} ${dr.brands_fa} ${dr.role_fa} ${dr.sourcing_tip_fa}`.toLowerCase();
        if (dHay.includes(q)) {
          hits.push({ tab: "treatment", tpId: p.id, cat: `💊 دارو (${dr.availability_label_fa})`, title: dr.generic_name, sub: `${dr.brands_fa} — ${p.diagnosis_fa}` });
        }
      }
    }
    for (const r of (db.references || [])) {
      const hay = `${r.title} ${r.publisher} ${r.pillar_short_fa || ""} ${r.note_fa || ""}`.toLowerCase();
      if (hay.includes(q)) {
        hits.push({ tab: "analysis", refQ: q, cat: `📚 مطالعه علمی (${r.year})`, title: r.title, sub: r.note_fa || r.publisher });
      }
    }

    const topHits = hits.slice(0, 12);
    if (!topHits.length) {
      resEl.innerHTML = `<div style="padding:10px 12px;font-size:12px;color:var(--text-soft);">موردی برای «${esc(rawQuery)}» یافت نشد.</div>`;
      resEl.hidden = false;
      return;
    }

    resEl.innerHTML = topHits.map((h, i) => `
      <button class="gs-item" type="button" data-gs-idx="${i}">
        <span class="gs-cat">${esc(h.cat)}</span>
        <span class="gs-title">${esc(h.title)}</span>
        <span class="gs-sub">${esc(h.sub)}</span>
      </button>
    `).join("");
    resEl.hidden = false;

    resEl.querySelectorAll("[data-gs-idx]").forEach((btn) => {
      btn.onclick = () => {
        const h = topHits[Number(btn.dataset.gsIdx)];
        resEl.hidden = true;
        if (h.tpId) {
          state.tpAvailFilter = "all";
          state.tpSearch = "";
          state.openProtocolIds.add(h.tpId);
          renderTreatmentProtocols();
          switchTab("treatment");
          setTimeout(() => {
            document.querySelector(`[data-tp-card="${h.tpId}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
          }, 80);
          return;
        }
        if (h.caseId) {
          state.caseCatFilter = "all";
          state.caseSearch = "";
          state.openCaseIds.add(h.caseId);
          state.selectedQuadrantCaseId = h.caseId;
          renderSimilarCases();
          switchTab("cases");
          setTimeout(() => {
            document.querySelector(`[data-case-id="${h.caseId}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
          }, 80);
          return;
        }
        if (h.tlId) {
          state.tlFilter = "all";
          state.selectedTimelineId = h.tlId;
          renderTimeline();
          switchTab("timeline");
          return;
        }
        if (h.layer) {
          state.openLayers.add(h.layer);
          renderOverview();
          switchTab("overview");
          setTimeout(() => {
            document.querySelector(`[data-layer="${h.layer}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
          }, 80);
          return;
        }
        if (h.refQ) {
          state.refFilter = "all";
          state.refTierFilter = "all";
          state.refSearch = rawQuery.trim();
          renderAnalysis();
          switchTab("analysis");
          setTimeout(() => {
            document.getElementById("studies-library-card")?.scrollIntoView({ behavior: "smooth", block: "start" });
          }, 80);
          return;
        }
        switchTab(h.tab);
      };
    });
  }

  /* ==================== SVG HELPERS ==================== */
  function buildWeightSVG() {
    const weights = [...(D().weights || [])].sort((a, b) => (a.date_iso || "").localeCompare(b.date_iso || ""));
    if (!weights.length) return `<div style="padding:16px;color:var(--text-soft);">داده‌ای ثبت نشده است.</div>`;
    const W = 680, H = 238, padL = 54, padR = 36, padT = 30, padB = 48;
    // Reference male DSH 25th..75th corridor aligned with Qoli's timepoints
    const refMedians = [1.75, 2.42, 3.30];
    const allVals = [...weights.map((w) => Number(w.kg) || 0), 1.4, 3.8];
    const minKg = Math.max(0.5, Math.floor(Math.min(...allVals) * 2) / 2);
    const maxKg = Math.ceil(Math.max(...allVals) * 2) / 2;
    const xStep = weights.length > 1 ? (W - padL - padR) / (weights.length - 1) : 0;
    const toY = (v) => padT + ((maxKg - v) / Math.max(0.5, maxKg - minKg)) * (H - padT - padB);

    const pts = weights.map((w, i) => ({
      ...w,
      x: weights.length > 1 ? padL + i * xStep : W / 2,
      y: toY(Number(w.kg)),
      med: refMedians[Math.min(i, refMedians.length - 1)]
    }));

    const gridLines = [];
    for (let v = minKg; v <= maxKg + 0.01; v += 0.5) {
      const y = toY(v);
      gridLines.push(`<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border)" stroke-dasharray="4,4"/>
        <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="var(--text-soft)" font-size="11.5">${v.toFixed(1)}</text>`);
    }

    // Normal male DSH 25th–75th percentile corridor polygon
    let corridorPoly = "";
    let medianPath = "";
    if (pts.length >= 2) {
      const upper = pts.map((p) => `${p.x.toFixed(1)},${toY(p.med * 1.12).toFixed(1)}`);
      const lower = [...pts].reverse().map((p) => `${p.x.toFixed(1)},${toY(p.med * 0.88).toFixed(1)}`);
      corridorPoly = `<polygon points="${[...upper, ...lower].join(" ")}" fill="var(--blue)" fill-opacity="0.08"/>`;
      medianPath = `<path d="${pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${toY(p.med).toFixed(1)}`).join(" ")}" fill="none" stroke="var(--blue)" stroke-opacity="0.55" stroke-width="1.8" stroke-dasharray="5,4"/>`;
    }

    const linePath = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    const areaPath = pts.length > 1
      ? `${linePath} L${pts[pts.length - 1].x.toFixed(1)},${H - padB} L${pts[0].x.toFixed(1)},${H - padB} Z`
      : "";

    return `<svg viewBox="0 0 ${W} ${H}" style="direction:ltr;width:100%;max-width:680px;height:auto;" role="img" aria-label="نمودار رشد وزنی قلی در مقایسه با صدک ۵۰ درصد گربه نر سالم">
      <title>رشد وزنی قلی از ۱٫۸ به ۳٫۲۵ کیلوگرم منطبق بر صدک ۵۰٪ گربه نر سالم</title>
      ${gridLines.join("")}
      ${corridorPoly}
      ${medianPath}
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="var(--border-strong)"/>
      ${areaPath ? `<path d="${areaPath}" fill="var(--emerald)" fill-opacity="0.13"/>` : ""}
      ${pts.length > 1 ? `<path d="${linePath}" fill="none" stroke="var(--emerald)" stroke-width="3.2" stroke-linecap="round"/>` : ""}
      ${pts.map((p) => `
        <circle cx="${p.x}" cy="${p.y}" r="6.5" fill="var(--surface)" stroke="var(--emerald)" stroke-width="3"/>
        <text x="${p.x}" y="${p.y - 12}" text-anchor="middle" fill="var(--text)" font-size="12.5" font-weight="800">${Number(p.kg).toFixed(2).replace(/\.00$/, "")} kg</text>
        <text x="${p.x}" y="${H - padB + 22}" text-anchor="middle" direction="rtl" fill="var(--text-muted)" font-size="11.5">${esc(p.date)}</text>
      `).join("")}
      <text x="16" y="18" text-anchor="start" fill="var(--text-soft)" font-size="11.5" font-weight="700">kg</text>
    </svg>`;
  }

  function buildCbcSVG() {
    const labs = D().labs || [];
    const l1 = labs[0];
    const l2 = labs[labs.length - 1];
    if (!l1 || !l2) return `<div style="padding:16px;color:var(--text-soft);">برای مقایسه حداقل ۲ آزمایش لازم است.</div>`;

    const wbc1 = Number(l1.cbc?.WBC?.value ?? 13.5) * 1000;
    const wbc2 = Number(l2.cbc?.WBC?.value ?? 8.9) * 1000;

    let metrics;
    if (state.cbcMode === "rbc") {
      metrics = [
        { label: "HCT (%)", v1: Number(l1.cbc?.HCT?.value ?? 0), v2: Number(l2.cbc?.HCT?.value ?? 0), max: 60, hi: 45 },
        { label: "RBC (×10⁶)", v1: Number(l1.cbc?.RBC?.value ?? 0), v2: Number(l2.cbc?.RBC?.value ?? 0), max: 14, hi: 10 },
        { label: "Hb (g/dL)", v1: Number(l1.cbc?.Hb?.value ?? 0), v2: Number(l2.cbc?.Hb?.value ?? 0), max: 20, hi: 15 },
        { label: "MCV (fL)", v1: Number(l1.cbc?.MCV?.value ?? 0), v2: Number(l2.cbc?.MCV?.value ?? 0), max: 65, hi: 55 }
      ];
    } else if (state.cbcMode === "abs") {
      metrics = [
        { label: "Seg (/µL)", v1: Math.round(wbc1 * (Number(l1.cbc?.Seg?.value ?? 0) / 100)), v2: Math.round(wbc2 * (Number(l2.cbc?.Seg?.value ?? 0) / 100)), max: 13500, hi: 12500 },
        { label: "Band (/µL)", v1: Math.round(wbc1 * (Number(l1.cbc?.Band?.value ?? 0) / 100)), v2: Math.round(wbc2 * (Number(l2.cbc?.Band?.value ?? 0) / 100)), max: 700, hi: 300 },
        { label: "Lym (/µL)", v1: Math.round(wbc1 * (Number(l1.cbc?.Lym?.value ?? 0) / 100)), v2: Math.round(wbc2 * (Number(l2.cbc?.Lym?.value ?? 0) / 100)), max: 8500, hi: 7500 },
        { label: "Eos (/µL)", v1: Math.round(wbc1 * (Number(l1.cbc?.Eos?.value ?? 0) / 100)), v2: Math.round(wbc2 * (Number(l2.cbc?.Eos?.value ?? 0) / 100)), max: 1700, hi: 1500 }
      ];
    } else {
      metrics = [
        { label: "WBC (×10³)", v1: Number(l1.cbc?.WBC?.value ?? 0), v2: Number(l2.cbc?.WBC?.value ?? 0), max: 22, hi: 19.5 },
        { label: "Seg (%)", v1: Number(l1.cbc?.Seg?.value ?? 0), v2: Number(l2.cbc?.Seg?.value ?? 0), max: 90, hi: 80 },
        { label: "Band (%)", v1: Number(l1.cbc?.Band?.value ?? 0), v2: Number(l2.cbc?.Band?.value ?? 0), max: 10, hi: 3 },
        { label: "Eos (%)", v1: Number(l1.cbc?.Eos?.value ?? 0), v2: Number(l2.cbc?.Eos?.value ?? 0), max: 15, hi: 12 },
        { label: "Lym (%)", v1: Number(l1.cbc?.Lym?.value ?? 0), v2: Number(l2.cbc?.Lym?.value ?? 0), max: 65, hi: 56 }
      ];
    }

    const W = 680, H = 238, padL = 36, padR = 24, padT = 28, padB = 48;
    const slotW = (W - padL - padR) / metrics.length;
    const barW = Math.min(36, slotW * 0.28);
    const chartH = H - padT - padB;

    const groups = metrics.map((m, i) => {
      const cx = padL + slotW * i + slotW / 2;
      const isHi2 = m.v2 > m.hi;
      const h1 = Math.max(3, Math.min(chartH, (m.v1 / m.max) * chartH));
      const h2 = Math.max(3, Math.min(chartH, (m.v2 / m.max) * chartH));
      const yRef = padT + chartH - Math.min(chartH, (m.hi / m.max) * chartH);
      return `
        <line x1="${cx - barW - 10}" y1="${yRef}" x2="${cx + barW + 10}" y2="${yRef}" stroke="var(--amber)" stroke-dasharray="3,3" stroke-width="1.5"/>
        <rect x="${cx - barW - 3}" y="${padT + chartH - h1}" width="${barW}" height="${h1}" rx="5" fill="var(--blue)"/>
        <text x="${cx - barW / 2 - 3}" y="${padT + chartH - h1 - 6}" text-anchor="middle" fill="var(--text-muted)" font-size="11" font-weight="700">${m.v1}</text>
        <rect x="${cx + 3}" y="${padT + chartH - h2}" width="${barW}" height="${h2}" rx="5" fill="${isHi2 ? "var(--rose)" : "var(--primary)"}"/>
        <text x="${cx + barW / 2 + 3}" y="${padT + chartH - h2 - 6}" text-anchor="middle" fill="${isHi2 ? "var(--rose)" : "var(--text)"}" font-size="11" font-weight="800">${m.v2}</text>
        <text x="${cx}" y="${H - padB + 22}" text-anchor="middle" fill="var(--text)" font-size="11.5" font-weight="700">${esc(m.label)}</text>
      `;
    }).join("");

    return `<svg viewBox="0 0 ${W} ${H}" style="direction:ltr;width:100%;max-width:680px;height:auto;" role="img" aria-label="نمودار مقایسه CBC قلی">
      <title>مقایسه شاخص‌های خونی ۱۸ شهریور و ۲۸ آذر</title>
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="var(--border-strong)"/>
      ${groups}
    </svg>`;
  }

  function buildDonutSVG(items, palette) {
    const total = Math.max(1, items.reduce((s, x) => s + (Number(x.probability_pct) || 0), 0));
    const R = 64, cx = 82, cy = 82, circ = 2 * Math.PI * R;
    let offset = 0;
    const arcs = items.map((it, i) => {
      const pct = (Number(it.probability_pct) || 0) / total;
      const len = pct * circ;
      const seg = `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${palette[i % palette.length]}" stroke-width="24"
        stroke-dasharray="${len.toFixed(2)} ${circ.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}"
        transform="rotate(-90 ${cx} ${cy})"><title>${esc(it.name_fa)}: ${it.probability_pct}%</title></circle>`;
      offset += len;
      return seg;
    }).join("");
    return `<svg viewBox="0 0 164 164" style="direction:ltr;width:152px;height:152px;flex-shrink:0;" role="img" aria-label="نمودار حلقه‌ای توزیع احتمالات تشخیصی">
      <circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="var(--surface-3)" stroke-width="24"/>
      ${arcs}
      <text x="${cx}" y="${cy + 5}" text-anchor="middle" fill="var(--text)" font-size="14" font-weight="800">${total}%</text>
    </svg>`;
  }

  function buildTimelineFlowSVG() {
    const nodes = [
      { id: "tl_1", x: 12, y: 72, w: 112, h: 52, t1: "اواسط تیر", t2: "پیدایش و ضدکک", c: "var(--primary)" },
      { id: "tl_2", x: 140, y: 72, w: 120, h: 52, t1: "۱۳ مرداد", t2: "سری ۱ + Rx1 کامل", c: "var(--blue)" },
      { id: "tl_3", x: 276, y: 72, w: 124, h: 52, t1: "۱۸ شهریور", t2: "CBC1 + لغو Rx2", c: "var(--amber)" },
      { id: "tl_4", x: 416, y: 72, w: 132, h: 52, t1: "شهریور–آبان", t2: "فنبندازول ۲ دوره", c: "var(--emerald)" },
      { id: "tl_5", x: 564, y: 72, w: 122, h: 52, t1: "۷ آذر (دلفین)", t2: "سری ۳ + داکسی", c: "var(--blue)" },
      { id: "tl_6", x: 702, y: 72, w: 140, h: 52, t1: "۲۴ آذر (انشعاب)", t2: "کوآموکسی‌کلاو LA", c: "var(--purple)" },
      { id: "tl_7", x: 866, y: 16, w: 146, h: 52, t1: "۲۷–۲۸ آذر", t2: "ورم دست + Band=534", c: "var(--rose)" },
      { id: "tl_9", x: 866, y: 74, w: 146, h: 50, t1: "۳۰ آذر", t2: "ادرار کف‌دار + لغو BAL", c: "var(--amber)" },
      { id: "tl_10", x: 866, y: 132, w: 146, h: 52, t1: "۳ دی / پیگیری", t2: "خشکی پای عقب + ویزیت", c: "var(--emerald)" }
    ];
    const arrows = [
      "M124,98 L140,98", "M260,98 L276,98", "M400,98 L416,98", "M548,98 L564,98", "M686,98 L702,98",
      "M842,86 L866,44", "M842,98 L866,98", "M842,110 L866,156"
    ];
    return `<svg viewBox="0 0 1026 198" style="direction:ltr;width:100%;min-width:760px;height:auto;" role="img" aria-label="نمودار مسیر زمانی پرونده قلی">
      <defs><marker id="arr1" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,1 L9,5 L0,9 z" fill="var(--text-soft)"/></marker></defs>
      ${arrows.map((d) => `<path d="${d}" stroke="var(--text-soft)" stroke-width="2" fill="none" marker-end="url(#arr1)"/>`).join("")}
      ${nodes.map((n) => `
        <g data-jump-tl="${n.id}" style="cursor:pointer;">
          <rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="10" fill="var(--surface)" stroke="${n.c}" stroke-width="2.2"/>
          <text x="${n.x + n.w / 2}" y="${n.y + 21}" text-anchor="middle" direction="rtl" fill="var(--text)" font-size="11.3" font-weight="800">${esc(n.t1)}</text>
          <text x="${n.x + n.w / 2}" y="${n.y + 39}" text-anchor="middle" direction="rtl" fill="var(--text-muted)" font-size="10.4">${esc(n.t2)}</text>
        </g>`).join("")}
    </svg>`;
  }

  function buildRoadmapFlowSVG() {
    return `<svg viewBox="0 0 1110 202" style="direction:ltr;width:100%;min-width:760px;height:auto;" role="img" aria-label="فلوچارت تصمیم‌گیری خط درمانی">
      <defs><marker id="arr2" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,1 L9,5 L0,9 z" fill="var(--text-soft)"/></marker></defs>
      <rect x="14" y="66" width="180" height="70" rx="10" fill="var(--rose-soft)" stroke="var(--rose)" stroke-width="2"/>
      <text x="104" y="94" text-anchor="middle" direction="rtl" fill="var(--text)" font-size="12" font-weight="800">فاز ۰: تثبیت خانگی</text>
      <text x="104" y="114" text-anchor="middle" direction="rtl" fill="var(--text-muted)" font-size="11">لغو BAL + آب بوقلمون</text>

      <path d="M194,101 L226,101" stroke="var(--text-soft)" stroke-width="2" marker-end="url(#arr2)"/>

      <rect x="228" y="56" width="218" height="90" rx="10" fill="var(--blue-soft)" stroke="var(--blue)" stroke-width="2"/>
      <text x="337" y="84" text-anchor="middle" direction="rtl" fill="var(--text)" font-size="12" font-weight="800">فاز ۱: ۶ تست بدون بیهوشی</text>
      <text x="337" y="106" text-anchor="middle" direction="rtl" fill="var(--text-muted)" font-size="11">UA/UPC/SBP + تب/نبض + SpO2</text>
      <text x="337" y="124" text-anchor="middle" direction="rtl" fill="var(--text-muted)" font-size="11">بائرمن ۳ روزه + عکس پنجه + CBC</text>

      <path d="M446,84 L490,38" stroke="var(--text-soft)" stroke-width="2" marker-end="url(#arr2)"/>
      <path d="M446,101 L490,101" stroke="var(--text-soft)" stroke-width="2" marker-end="url(#arr2)"/>
      <path d="M446,118 L490,164" stroke="var(--text-soft)" stroke-width="2" marker-end="url(#arr2)"/>

      <rect x="492" y="12" width="310" height="52" rx="9" fill="var(--emerald-soft)" stroke="var(--emerald)" stroke-width="2"/>
      <text x="647" y="34" text-anchor="middle" direction="rtl" fill="var(--text)" font-size="11.5" font-weight="800">شاخه ۱: کرم ریه (Profender روز ۰ و ۱۴)</text>
      <text x="647" y="52" text-anchor="middle" direction="rtl" fill="var(--text-muted)" font-size="10.8">کارایی ۹۹٫۲–۱۰۰٪ + پایش تنفسی ۷ روزه</text>

      <rect x="492" y="75" width="310" height="52" rx="9" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="2"/>
      <text x="647" y="97" text-anchor="middle" direction="rtl" fill="var(--text)" font-size="11.5" font-weight="800">شاخه ۲: کلیوی/ایمنی (بر اساس برش ۴گانه UPC)</text>
      <text x="647" y="115" text-anchor="middle" direction="rtl" fill="var(--text-muted)" font-size="10.8">ثبت پرچم Co-amoxiclav + تلمیسارتان فقط در UPC پایدار >0.4</text>

      <rect x="492" y="138" width="310" height="52" rx="9" fill="var(--amber-soft)" stroke="var(--amber)" stroke-width="2"/>
      <text x="647" y="160" text-anchor="middle" direction="rtl" fill="var(--text)" font-size="11.5" font-weight="800">شاخه ۳: تداوم تب یا ضایعه استخوانی</text>
      <text x="647" y="178" text-anchor="middle" direction="rtl" fill="var(--text-muted)" font-size="10.8">AGP + POCUS شکم / FNA قارچ و مایکوباکتریا</text>

      <path d="M802,38 L848,88" stroke="var(--text-soft)" stroke-width="2" marker-end="url(#arr2)"/>
      <path d="M802,101 L848,101" stroke="var(--text-soft)" stroke-width="2" marker-end="url(#arr2)"/>
      <path d="M802,164 L848,114" stroke="var(--text-soft)" stroke-width="2" marker-end="url(#arr2)"/>

      <rect x="850" y="66" width="244" height="70" rx="10" fill="var(--purple-soft)" stroke="var(--purple)" stroke-width="2"/>
      <text x="972" y="94" text-anchor="middle" direction="rtl" fill="var(--text)" font-size="12" font-weight="800">فاز ۳ (صرفاً در ابهام پایدار)</text>
      <text x="972" y="114" text-anchor="middle" direction="rtl" fill="var(--text-muted)" font-size="10.8">تله‌رادیولوژی / FNA سونوگرافی پس از ثبات</text>
    </svg>`;
  }

  /* ==================== TAB 1: OVERVIEW ==================== */
  function renderOverview() {
    const db = D();
    const p = db.profile;
    const cs = p.current_status;
    const cr = p.crisis_summary;
    const labs = db.labs || [];
    const l1 = labs[0];
    const l2 = labs[labs.length - 1];
    const hct1 = l1?.cbc?.HCT?.value ?? 33.5;
    const hct2 = l2?.cbc?.HCT?.value ?? 51.1;

    const radiographs = (db.media || []).filter((m) => m.category === "radiograph" && (!m.mime || m.mime.startsWith("image/")));
    if (radiographs.length) {
      if (!radiographs.some((r) => r.id === state.xrayLeft)) state.xrayLeft = radiographs[0].id;
      if (!radiographs.some((r) => r.id === state.xrayRight)) state.xrayRight = radiographs[radiographs.length - 1].id;
    }
    const leftImg = radiographs.find((r) => r.id === state.xrayLeft);
    const rightImg = radiographs.find((r) => r.id === state.xrayRight);
    const xrayFilterStr = `${state.xrayInvert ? "invert(1) " : ""}brightness(${state.xrayBrightness}%) contrast(${state.xrayContrast}%)`;

    const kpiHtml = `
      <div class="kpi-grid">
        <div class="kpi-card danger">
          <div class="kpi-label">جهش هماتوکریت (HCT)</div>
          <div class="kpi-val num"><span class="ltr">${hct1}% → ${hct2}%</span></div>
          <div class="kpi-note">کم‌آبی خالص رد شد؛ نیاز به SpO2</div>
        </div>
        <div class="kpi-card warn">
          <div class="kpi-label">نوتروفیل Band مطلق</div>
          <div class="kpi-val num"><span class="ltr">135 → 534 /µL</span></div>
          <div class="kpi-note">+۲۹۶٪ شیفت به چپ (سقف ۳۰۰)</div>
        </div>
        <div class="kpi-card ok">
          <div class="kpi-label">رشد آلومتریک ۱۳۷ روزه</div>
          <div class="kpi-val num"><span class="ltr">1.8 → 3.25 kg</span></div>
          <div class="kpi-note">+۸۰٫۶٪ منطبق بر صدک ۵۰٪ سالم</div>
        </div>
        <div class="kpi-card blue">
          <div class="kpi-label">بیومتری قلب (VHS) و افیوژن</div>
          <div class="kpi-val num"><span class="ltr">~7.6 v</span></div>
          <div class="kpi-note">نرمال (&lt;8.0v) · صفر افیوژن در ۴ سری</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">آلبومین، A:G و لنفوسیت</div>
          <div class="kpi-val num"><span class="ltr">Alb 3.5 · A:G 0.81</span></div>
          <div class="kpi-note">لنفوسیت ۳,۷۳۸/µL (بدون لنفوپنی)</div>
        </div>
        <div class="kpi-card warn">
          <div class="kpi-label">اسپات‌آن کرم ریه و UPC</div>
          <div class="kpi-val">۰ نوبت</div>
          <div class="kpi-note">اولویت ۱ ویزیت پیش‌رو (بدون بیهوشی)</div>
        </div>
      </div>
    `;

    const dailyRows = (db.daily_logs || []).map((lg) => `
      <tr>
        <td><strong>${esc(lg.date)}</strong></td>
        <td>${esc(lg.temp || "—")}</td>
        <td class="num">${lg.rr != null ? esc(lg.rr) + "/min" : "—"}</td>
        <td class="num">${lg.hr != null ? esc(lg.hr) + " bpm" : "—"}</td>
        <td><span class="chip ${lg.swelling_score >= 3 ? "chip-rose" : lg.swelling_score >= 1 ? "chip-amber" : "chip-emerald"}">${esc(lg.swelling_score ?? 0)} / 5</span></td>
        <td>${esc(lg.appetite || "—")}</td>
        <td>${esc(lg.cough || "—")}</td>
        <td>${esc(lg.note || "")}</td>
        <td class="no-print" style="white-space:nowrap;">
          <button class="btn btn-xs" type="button" data-edit-log="${esc(lg.id)}" aria-label="ویرایش پایش ${esc(lg.date)}">ویرایش</button>
          <button class="btn btn-xs btn-danger" type="button" data-del-log="${esc(lg.id)}" aria-label="حذف پایش ${esc(lg.date)}">حذف</button>
        </td>
      </tr>
    `).join("");

    const weightRows = (db.weights || []).map((w) => `
      <tr>
        <td><strong>${esc(w.date)}</strong></td>
        <td class="num"><strong>${esc(w.kg)} kg</strong></td>
        <td>${esc(w.source)}</td>
        <td>${esc(w.note || "")}</td>
        <td class="no-print" style="white-space:nowrap;">
          <button class="btn btn-xs" type="button" data-edit-weight="${esc(w.id)}">ویرایش</button>
          <button class="btn btn-xs btn-danger" type="button" data-del-weight="${esc(w.id)}">حذف</button>
        </td>
      </tr>
    `).join("");

    const medRows = (db.medications || []).map((m) => `
      <tr>
        <td style="white-space:nowrap;"><strong>${esc(m.date)}</strong></td>
        <td><strong>${esc(m.drug)}</strong></td>
        <td><span class="chip">${esc(m.class)}</span></td>
        <td>${esc(m.actual_usage)}</td>
        <td>${esc(m.clinical_response)}</td>
        <td>${esc(m.xray_response)}</td>
        <td style="color:var(--text-soft);">${esc(m.risk_note || "")}</td>
        <td class="no-print" style="white-space:nowrap;">
          <button class="btn btn-xs" type="button" data-edit-med="${esc(m.id)}">ویرایش</button>
          <button class="btn btn-xs btn-danger" type="button" data-del-med="${esc(m.id)}">حذف</button>
        </td>
      </tr>
    `).join("");

    const cbcKeys = ["WBC", "RBC", "Hb", "HCT", "MCV", "MCH", "MCHC", "PLT", "Seg", "Band", "Lym", "Eos", "Mono", "Baso"];
    const wbc1 = Number(l1?.cbc?.WBC?.value ?? 13.5) * 1000;
    const wbc2 = Number(l2?.cbc?.WBC?.value ?? 8.9) * 1000;
    const diffPctSet = new Set(["Seg", "Band", "Lym", "Eos", "Mono"]);

    const cbcCompareRows = cbcKeys.map((k) => {
      const a = l1?.cbc?.[k];
      const b = l2?.cbc?.[k];
      const flagCls = b?.flag === "high" ? "flag-high" : b?.flag === "typo" ? "flag-typo" : b?.flag === "low" ? "flag-low" : "";
      const refTxt = b?.ref || a?.ref || "";
      const noteTxt = b?.note ? `<div style="font-size:11px;color:var(--amber);">${esc(b.note)}</div>` : "";
      const absSub = diffPctSet.has(k) && b
        ? `<div style="font-size:10.8px;color:var(--text-soft);" class="ltr">Abs: ${a ? Math.round(wbc1 * a.value / 100) : "—"} → <strong>${Math.round(wbc2 * b.value / 100)}</strong> /µL</div>`
        : "";
      const gauge = b ? buildRangeGaugeHTML(b.value, refTxt, b.flag) : "";
      return `<tr>
        <th scope="row"><strong>${esc(k)}</strong></th>
        <td class="num">${a ? esc(a.value) : "—"}</td>
        <td class="num ${flagCls}">
          <span>${b ? esc(b.value) : "—"} ${b?.flag === "high" ? "↑" : b?.flag === "typo" ? "⚠" : ""}</span>
          ${gauge}
          ${absSub}
          ${noteTxt}
        </td>
        <td class="num" style="color:var(--text-soft);">${esc(refTxt)} ${esc(b?.unit || a?.unit || "")}</td>
      </tr>`;
    }).join("");

    const biochemRows = Object.entries(l2?.biochem || {}).map(([k, v]) => `
      <tr>
        <th scope="row"><strong>${esc(k)}</strong></th>
        <td class="num">
          <strong>${esc(v.value)}</strong>
          ${buildRangeGaugeHTML(v.value, v.ref, v.flag)}
        </td>
        <td class="num" style="color:var(--text-soft);">${esc(v.ref)} ${esc(v.unit)}</td>
      </tr>
    `).join("");

    document.getElementById("tab-overview").innerHTML = `
      <div class="status-banner">
        <div style="min-width:0;flex:1;">
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px;">
            <span class="chip chip-emerald">آخرین وضعیت ثبت‌شده (${esc(cs.date)})</span>
            <span class="chip chip-primary">نسخه ۳٫۰ ممیزی‌شده با قیاس‌های تناسبی</span>
          </div>
          <h2>${esc(cs.headline)}</h2>
          <p>${esc(cs.details)}</p>
        </div>
        <button class="btn btn-sm no-print" id="btn-edit-status" type="button">✏️ ویرایش وضعیت</button>
      </div>

      <div class="quick-nav-strip no-print">
        <button class="quick-nav-card" type="button" data-goto-tab="certainty">
          <div>
            <div class="quick-nav-title">📐 شبیه‌ساز بیزین و قیاس‌های تناسبی</div>
            <div class="quick-nav-sub">ورود نتایج ویزیت فردا ← محاسبه زنده قطعیت + دوز وزن‌محور</div>
          </div>
          <span class="chip chip-primary">باز کردن ←</span>
        </button>
        <button class="quick-nav-card" type="button" data-goto-tab="cases">
          <div>
            <div class="quick-nav-title">🔬 مقایسه بصری قلی با ${(db.similar_cases?.cases || []).length} مطالعه همتا (N=${(db.similar_cases?.cases || []).reduce((acc, c) => acc + (Number(c.sample_n) || 1), 0)})</div>
            <div class="quick-nav-sub">نقشه دوبعدی شانس نجات، ماتریس اثرانگشت ۱۰بُعدی و میز مقایسه مستقیم</div>
          </div>
          <span class="chip chip-emerald">${(db.similar_cases?.cases || []).length} مطالعه ←</span>
        </button>
        <button class="quick-nav-card" type="button" data-goto-tab="rescue">
          <div>
            <div class="quick-nav-title">🚑 برنامه نجات و چک‌لیست ۸گانه دامپزشک</div>
            <div class="quick-nav-sub">صفر بیهوشی · منع مضاعف NSAID · پروتکل ۲ دوزه Profender</div>
          </div>
          <span class="chip chip-rose">چک‌لیست ←</span>
        </button>
      </div>

      <div class="section-gap">${kpiHtml}</div>

      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h2 class="card-title">📈 پایش روزانه علائم حیاتی قلی (تب، تنفس خواب، ضربان و ورم)</h2>
            <p class="card-sub">ثبت هر روز به صورت خودکار در حافظه مرورگر ذخیره و در گزارش فنی دامپزشک (A4) درج می‌شود.</p>
          </div>
          <button class="btn btn-primary btn-sm no-print" id="btn-add-log" type="button">+ ثبت پایش جدید</button>
        </div>
        <div class="table-wrap">
          <table>
            <caption class="visually-hidden">جدول پایش روزانه علائم حیاتی قلی</caption>
            <thead><tr><th scope="col">تاریخ</th><th scope="col">دما / تب</th><th scope="col">تنفس خواب</th><th scope="col">ضربان قلب</th><th scope="col">شدت ورم (۰–۵)</th><th scope="col">اشتها</th><th scope="col">سرفه</th><th scope="col">توضیحات</th><th scope="col" class="no-print">عملیات</th></tr></thead>
            <tbody>${dailyRows || `<tr><td colspan="9" style="text-align:center;color:var(--text-soft);">موردی ثبت نشده است.</td></tr>`}</tbody>
          </table>
        </div>
      </div>

      <div class="grid-2 section-gap">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">⚖️ منحنی رشد وزنی قلی در برابر صدک ۵۰٪ گربه نر سالم</h2>
              <p class="card-sub">نوار آبی = دالان طبیعی صدک ۲۵ تا ۷۵٪ گربه نر DSH | خط سبز = رشد واقعی قلی (+۸۰٫۶٪)</p>
            </div>
            <button class="btn btn-soft btn-sm no-print" id="btn-add-weight" type="button">+ ثبت وزن</button>
          </div>
          <div class="legend-row">
            <span class="legend-item"><span class="legend-swatch" style="background:var(--emerald);"></span>وزن ثبت‌شده قلی</span>
            <span class="legend-item"><span class="legend-swatch" style="background:var(--blue);opacity:0.55;"></span>میانه استاندارد بچه‌گربه نر DSH</span>
          </div>
          <div class="chart-box">${buildWeightSVG()}</div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">🩸 مقایسه آزمایش خون (۱۸ شهریور در برابر ۲۸ آذر)</h2>
              <p class="card-sub">شامل نمای جدید «شمارش مطلق /µL» که جهش ۴برابری Band به 534/µL را آشکار می‌کند</p>
            </div>
            <div class="filter-row">
              <button class="filter-pill ${state.cbcMode === "rbc" ? "active" : ""}" type="button" data-cbc-mode="rbc">گلبول قرمز</button>
              <button class="filter-pill ${state.cbcMode === "abs" ? "active" : ""}" type="button" data-cbc-mode="abs">شمارش مطلق (/µL)</button>
              <button class="filter-pill ${state.cbcMode === "wbc" ? "active" : ""}" type="button" data-cbc-mode="wbc">درصد سفید (%)</button>
            </div>
          </div>
          <div class="legend-row">
            <span class="legend-item"><span class="legend-swatch" style="background:var(--blue);"></span>۱۸ شهریور</span>
            <span class="legend-item"><span class="legend-swatch" style="background:var(--primary);"></span>۲۸ آذر (نرمال)</span>
            <span class="legend-item"><span class="legend-swatch" style="background:var(--rose);"></span>۲۸ آذر (بالای مرجع)</span>
            <span class="legend-item"><span class="legend-swatch" style="background:var(--amber);"></span>سقف مرجع</span>
          </div>
          <div class="chart-box">${buildCbcSVG()}</div>
        </div>
      </div>

      <div class="section-gap">
        <div class="layer-card ${state.openLayers.has("l1") ? "open" : ""}" data-layer="l1">
          <button class="layer-toggle" type="button" aria-expanded="${state.openLayers.has("l1")}">
            <div class="layer-title-wrap">
              <div class="layer-title">لایه ۱: هویت، محیط زندگی و تاریخچه پایه (کاملاً خالص قلی)</div>
              <div class="layer-sub">${esc(p.official_name)} (${esc(p.nickname)}) · ${esc(p.sex)} · ${esc(p.location)}</div>
            </div>
            <span class="layer-chevron" aria-hidden="true">▾</span>
          </button>
          <div class="layer-body">
            <div class="grid-3">
              <div class="report-box"><strong>شماره پرونده:</strong> ${esc(p.file_number)}</div>
              <div class="report-box"><strong>سبک زندگی:</strong> ${esc(p.lifestyle)}</div>
              <div class="report-box"><strong>اپیدمیولوژی خانه:</strong> ${esc(p.epidemiology_note)}</div>
            </div>
            <div style="margin-top:12px;" class="table-wrap">
              <table>
                <thead><tr><th scope="col">تاریخ</th><th scope="col">وزن</th><th scope="col">منبع ثبت</th><th scope="col">یادداشت</th><th scope="col" class="no-print">عملیات</th></tr></thead>
                <tbody>${weightRows}</tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="layer-card l2 ${state.openLayers.has("l2") ? "open" : ""}" data-layer="l2">
          <button class="layer-toggle" type="button" aria-expanded="${state.openLayers.has("l2")}">
            <div class="layer-title-wrap">
              <div class="layer-title">لایه ۲: بیماری مزمن ۵ ماهه ریه (۴ سری رادیوگرافی + پاسخ درمانی)</div>
              <div class="layer-sub">الگوی منتشر ندولار/برونکواینتراستیشیال · مقاوم به ۶ خانواده آنتی‌بیوتیک · قلب سالم (VHS≈7.6v)</div>
            </div>
            <span class="layer-chevron" aria-hidden="true">▾</span>
          </button>
          <div class="layer-body">
            <ul style="margin:0;padding-right:18px;font-size:13px;color:var(--text-muted);">
              <li>در هر ۴ سری عکس (۱۳ مرداد، ۱۸ شهریور، ۷ آذر، ۲۴ آذر) الگوی منتشر میکروندولار/برونکواینتراستیشیال در هر دو ریه ثابت مانده و با هیچ آنتی‌بیوتیکی پاک نشده است.</li>
              <li><strong>مقایسه دیجیتال ۷ آذر و ۲۴ آذر (کلینیک دلفین):</strong> بدون تغییر رادیوگرافیک؛ قلب (VHS ≈ 7.6 مهره)، نای و دیافراگم کاملاً طبیعی و بدون افیوژن.</li>
              <li><strong>تاییدشده:</strong> ۲ دوره فنبندازول (۱۰ + ۱۴ روز) سرفه‌ها را قطع کرد؛ در نسخه دلفین فقط <strong>۱ بار نبولایزر</strong> انجام شد و قطع مجدد سرفه با داکسی‌سیکلین (۷٫۷ mg/kg q12h، اما دوره کوتاه ۵–۱۰ روزه) و Eurovet رخ داد.</li>
              <li><strong>نقطه کور کلیدی:</strong> قلی هیچ‌وقت قطره پشت‌گردنی مخصوص کرم ریه (Profender / Advocate / Broadline) دریافت نکرده است.</li>
            </ul>
          </div>
        </div>

        <div class="layer-card l3 ${state.openLayers.has("l3") ? "open" : ""}" data-layer="l3">
          <button class="layer-toggle" type="button" aria-expanded="${state.openLayers.has("l3")}">
            <div class="layer-title-wrap">
              <div class="layer-title">لایه ۳: اپیزود حاد پنجه‌ها، تب، ادرار کف‌دار و خشکی پای عقب (۲۷ آذر تا ۳ دی)</div>
              <div class="layer-sub">ورم قرینه بافت نرم دست جلو ۳ روز پس از Co-amoxiclav LA ← فروکش خودبه‌خودی ← خشکی پای عقب</div>
            </div>
            <span class="layer-chevron" aria-hidden="true">▾</span>
          </button>
          <div class="layer-body">
            <div class="grid-2" style="font-size:13px;">
              <div class="tl-section ok" style="margin-top:0;">
                <h4>یافته‌های کلیدی تاییدشده</h4>
                <ul>
                  <li><strong>مورفولوژی دقیق ورم:</strong> ${esc(cr.paw_morphology)}</li>
                  <li><strong>محل تزریق کوآموکسی‌کلاو LA:</strong> ${esc(cr.injection_site)}</li>
                  <li><strong>سیر ورم:</strong> ${esc(cr.swelling_course)}</li>
                  <li><strong>یافته ۳۰ آذر:</strong> ${esc(cr.urine_stool_30_azar || "")}</li>
                </ul>
              </div>
              <div class="tl-section miss" style="margin-top:0;">
                <h4>علائم حیاتی بحران (۲۷–۲۸ آذر)</h4>
                <ul>
                  <li><strong>تنفس استراحت (RR):</strong> <span class="ltr">${esc(cr.rr_rest)}</span></li>
                  <li><strong>ضربان قلب (HR حین تب و درد):</strong> <span class="ltr">${esc(cr.hr_rest)}</span></li>
                  <li><strong>تب / دما:</strong> ${esc(cr.fever_status)}</li>
                  <li><strong>پالس‌اکسیمتر (SpO2):</strong> ${esc(cr.spo2_status)}</li>
                </ul>
              </div>
            </div>
          </div>
        </div>

        <div class="layer-card l4 ${state.openLayers.has("l4") ? "open" : ""}" data-layer="l4">
          <button class="layer-toggle" type="button" aria-expanded="${state.openLayers.has("l4")}">
            <div class="layer-title-wrap">
              <div class="layer-title">لایه ۴: پروفایل آزمایشگاهی کامل با گیج بصری بازه مرجع و شمارش مطلق</div>
              <div class="layer-sub">HCT=51.1% · Band=534/µL (6%) · MCHC=13.1 جابه‌جایی تایپی 31.1 (واقعی 30.7) · Alb=3.5 · Scr=1.6</div>
            </div>
            <span class="layer-chevron" aria-hidden="true">▾</span>
          </button>
          <div class="layer-body">
            <div class="grid-2">
              <div class="table-wrap">
                <table>
                  <thead><tr><th scope="col">CBC</th><th scope="col">۱۸ شهریور</th><th scope="col">۲۸ آذر + گیج مرجع</th><th scope="col">بازه مرجع</th></tr></thead>
                  <tbody>${cbcCompareRows}</tbody>
                </table>
              </div>
              <div>
                <div class="table-wrap">
                  <table>
                    <thead><tr><th scope="col">بیوشیمی (۲۸ آذر)</th><th scope="col">مقدار + گیج مرجع</th><th scope="col">بازه مرجع</th></tr></thead>
                    <tbody>${biochemRows}</tbody>
                  </table>
                </div>
                <div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:6px;">
                  ${(l2?.kits || []).map((k) => `<span class="chip chip-emerald">${esc(k.name)}: ${esc(k.result)}</span>`).join("")}
                </div>
              </div>
            </div>
            <div class="no-print" style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;">
              <button class="btn btn-soft btn-sm" id="btn-add-lab" type="button">+ ثبت آزمایش جدید</button>
              <button class="btn btn-sm" type="button" data-view-media="lab_cbc1">🖼 برگه CBC1</button>
              <button class="btn btn-sm" type="button" data-view-media="lab_cbc2_biochem">🖼 برگه CBC2 و بیوشیمی</button>
              <button class="btn btn-sm" type="button" data-view-media="invoice_azar">🖼 فیش کیت‌ها</button>
            </div>
          </div>
        </div>

        <div class="layer-card l5 ${state.openLayers.has("l5") ? "open" : ""}" data-layer="l5">
          <button class="layer-toggle" type="button" aria-expanded="${state.openLayers.has("l5")}">
            <div class="layer-title-wrap">
              <div class="layer-title">لایه ۵: کارنامه دقیق دارویی (${(db.medications || []).length} مورد ثبت‌شده)</div>
              <div class="layer-sub">شامل اجرای واقعی نسخه‌ها (لغو Rx2، ۲ دوره فنبندازول، ۱ بار نبولایزر، توقف Rx4 و لغو BAL)</div>
            </div>
            <span class="layer-chevron" aria-hidden="true">▾</span>
          </button>
          <div class="layer-body">
            <div style="margin-bottom:8px;display:flex;justify-content:flex-end;" class="no-print">
              <button class="btn btn-primary btn-sm" id="btn-add-med" type="button">+ افزودن دارو/درمان</button>
            </div>
            <div class="table-wrap">
              <table>
                <thead><tr><th scope="col">تاریخ</th><th scope="col">دارو</th><th scope="col">گروه</th><th scope="col">مصرف واقعی</th><th scope="col">پاسخ بالینی</th><th scope="col">پاسخ عکس</th><th scope="col">نکته/ریسک</th><th scope="col" class="no-print">عملیات</th></tr></thead>
                <tbody>${medRows}</tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h2 class="card-title">🩻 مقایسه‌گر تخصصی رادیوگرافی با پیش‌تنظیم‌های بالینی</h2>
            <p class="card-sub">مقایسه شانه‌به‌شانه هر دو سری دلخواه با فیلتر معکوس نگاتیو، کنتراست و بزرگ‌نمایی کامل</p>
          </div>
          <div class="filter-row no-print">
            <button class="btn btn-xs btn-soft" type="button" data-xray-preset="p1_lat_full:p4_lat">سیر ۵ماهه (مرداد ↔ ۲۴ آذر)</button>
            <button class="btn btn-xs btn-soft" type="button" data-xray-preset="p3_lat:p4_lat">دیجیتال دلفین (۷ آذر ↔ ۲۴ آذر)</button>
            <button class="btn btn-xs btn-soft" type="button" data-xray-preset="p4_lat:p4_vd">نیمرخ ↔ VD (۲۴ آذر)</button>
          </div>
        </div>
        <div class="slider-row">
          <label>روشنایی: <input type="range" id="xray-bright" min="60" max="170" value="${state.xrayBrightness}"> <span class="num" id="xray-bright-val">${state.xrayBrightness}%</span></label>
          <label>کنتراست: <input type="range" id="xray-contrast" min="70" max="180" value="${state.xrayContrast}"> <span class="num" id="xray-contrast-val">${state.xrayContrast}%</span></label>
          <button class="btn btn-xs ${state.xrayInvert ? "btn-primary" : ""}" id="btn-xray-invert" type="button">◐ نگاتیو (معکوس رنگ)</button>
          <button class="btn btn-xs" id="btn-xray-reset" type="button">بازنشانی نور</button>
        </div>
        <div class="xray-grid">
          <div class="xray-pane">
            <label for="sel-xray-left" class="visually-hidden">انتخاب تصویر رادیوگرافی سمت راست</label>
            <select class="input" id="sel-xray-left">
              ${radiographs.map((r) => `<option value="${esc(r.id)}" ${r.id === state.xrayLeft ? "selected" : ""}>${esc(r.date)} — ${esc(r.title)}</option>`).join("")}
            </select>
            <div class="xray-frame" data-open-xray="left">
              ${leftImg ? `<img src="${esc(dbm.resolveMediaSrc(leftImg))}" alt="${esc(leftImg.title)}" style="filter:${xrayFilterStr};">` : ""}
            </div>
            <div class="xray-meta">${leftImg ? `<strong>${esc(leftImg.clinic)}</strong> — ${esc(leftImg.caption)}` : ""}</div>
          </div>
          <div class="xray-pane">
            <label for="sel-xray-right" class="visually-hidden">انتخاب تصویر رادیوگرافی سمت چپ</label>
            <select class="input" id="sel-xray-right">
              ${radiographs.map((r) => `<option value="${esc(r.id)}" ${r.id === state.xrayRight ? "selected" : ""}>${esc(r.date)} — ${esc(r.title)}</option>`).join("")}
            </select>
            <div class="xray-frame" data-open-xray="right">
              ${rightImg ? `<img src="${esc(dbm.resolveMediaSrc(rightImg))}" alt="${esc(rightImg.title)}" style="filter:${xrayFilterStr};">` : ""}
            </div>
            <div class="xray-meta">${rightImg ? `<strong>${esc(rightImg.clinic)}</strong> — ${esc(rightImg.caption)}` : ""}</div>
          </div>
        </div>
      </div>
    `;

    // Bind events
    document.querySelectorAll("[data-goto-tab]").forEach((btn) => {
      btn.onclick = () => switchTab(btn.dataset.gotoTab);
    });

    document.getElementById("btn-edit-status").onclick = () => {
      openFormModal("ویرایش آخرین وضعیت قلی", [
        { name: "date", label: "تاریخ", value: cs.date, required: true },
        { name: "headline", label: "تیتر وضعیت فعلی", value: cs.headline, required: true, full: true },
        { name: "details", label: "جزئیات", value: cs.details, type: "textarea", full: true }
      ], async (fd) => {
        cs.date = fd.date;
        cs.headline = fd.headline;
        cs.details = fd.details;
        await dbm.commitLocal("status_updated");
        renderOverview();
        toast("وضعیت فعلی به‌روزرسانی شد.");
      });
    };

    document.getElementById("btn-add-log").onclick = () => openDailyLogModal(null);
    document.querySelectorAll("[data-edit-log]").forEach((b) => {
      b.onclick = () => openDailyLogModal(db.daily_logs.find((x) => x.id === b.dataset.editLog));
    });
    document.querySelectorAll("[data-del-log]").forEach((b) => {
      b.onclick = async () => {
        if (!confirm("این رکورد پایش روزانه حذف شود؟")) return;
        db.daily_logs = db.daily_logs.filter((x) => x.id !== b.dataset.delLog);
        await dbm.commitLocal("log_deleted");
        renderOverview();
        toast("حذف شد.");
      };
    });

    document.getElementById("btn-add-weight").onclick = () => openWeightModal(null);
    document.querySelectorAll("[data-edit-weight]").forEach((b) => {
      b.onclick = () => openWeightModal(db.weights.find((x) => x.id === b.dataset.editWeight));
    });
    document.querySelectorAll("[data-del-weight]").forEach((b) => {
      b.onclick = async () => {
        if (!confirm("این وزن حذف شود؟")) return;
        db.weights = db.weights.filter((x) => x.id !== b.dataset.delWeight);
        await dbm.commitLocal("weight_deleted");
        renderHeader();
        renderOverview();
        toast("حذف شد.");
      };
    });

    document.getElementById("btn-add-med").onclick = () => openMedModal(null);
    document.querySelectorAll("[data-edit-med]").forEach((b) => {
      b.onclick = () => openMedModal(db.medications.find((x) => x.id === b.dataset.editMed));
    });
    document.querySelectorAll("[data-del-med]").forEach((b) => {
      b.onclick = async () => {
        if (!confirm("این دارو حذف شود؟")) return;
        db.medications = db.medications.filter((x) => x.id !== b.dataset.delMed);
        await dbm.commitLocal("med_deleted");
        renderOverview();
        toast("حذف شد.");
      };
    });

    document.getElementById("btn-add-lab").onclick = () => openNewLabModal();

    document.querySelectorAll("[data-cbc-mode]").forEach((b) => {
      b.onclick = () => {
        state.cbcMode = b.dataset.cbcMode;
        renderOverview();
      };
    });

    document.querySelectorAll(".layer-card .layer-toggle").forEach((btn) => {
      btn.onclick = () => {
        const card = btn.closest(".layer-card");
        const id = card.dataset.layer;
        if (state.openLayers.has(id)) state.openLayers.delete(id);
        else state.openLayers.add(id);
        const open = state.openLayers.has(id);
        card.classList.toggle("open", open);
        btn.setAttribute("aria-expanded", String(open));
      };
    });

    document.querySelectorAll("[data-view-media]").forEach((btn) => {
      btn.onclick = () => {
        const m = (db.media || []).find((x) => x.id === btn.dataset.viewMedia);
        if (m) openLightbox([m], 0);
      };
    });

    document.querySelectorAll("[data-xray-preset]").forEach((btn) => {
      btn.onclick = () => {
        const [l, r] = btn.dataset.xrayPreset.split(":");
        if (radiographs.some((x) => x.id === l)) state.xrayLeft = l;
        if (radiographs.some((x) => x.id === r)) state.xrayRight = r;
        renderOverview();
      };
    });

    const slLeft = document.getElementById("sel-xray-left");
    const slRight = document.getElementById("sel-xray-right");
    slLeft.onchange = () => { state.xrayLeft = slLeft.value; renderOverview(); };
    slRight.onchange = () => { state.xrayRight = slRight.value; renderOverview(); };

    const updateFilters = () => {
      const f = `${state.xrayInvert ? "invert(1) " : ""}brightness(${state.xrayBrightness}%) contrast(${state.xrayContrast}%)`;
      document.querySelectorAll(".xray-frame img").forEach((im) => { im.style.filter = f; });
      document.getElementById("xray-bright-val").textContent = `${state.xrayBrightness}%`;
      document.getElementById("xray-contrast-val").textContent = `${state.xrayContrast}%`;
    };
    document.getElementById("xray-bright").oninput = (e) => { state.xrayBrightness = +e.target.value; updateFilters(); };
    document.getElementById("xray-contrast").oninput = (e) => { state.xrayContrast = +e.target.value; updateFilters(); };
    document.getElementById("btn-xray-invert").onclick = () => {
      state.xrayInvert = !state.xrayInvert;
      renderOverview();
    };
    document.getElementById("btn-xray-reset").onclick = () => {
      state.xrayBrightness = 100;
      state.xrayContrast = 105;
      state.xrayInvert = false;
      renderOverview();
    };
    document.querySelectorAll("[data-open-xray]").forEach((el) => {
      el.onclick = () => {
        const idx = radiographs.findIndex((r) => r.id === (el.dataset.openXray === "left" ? state.xrayLeft : state.xrayRight));
        openLightbox(radiographs, Math.max(0, idx));
      };
    });
  }

  /* ==================== TAB 2: PROPORTIONAL ANALOGIES & COMPUTATIONAL CERTAINTY ==================== */
  function computeBayesianPosteriors(be) {
    const lungPriors = be?.lung_priors || [];
    const acutePriors = be?.acute_priors || [];
    const tests = be?.tests || [];

    const lungScores = lungPriors.map((h) => h.prior);
    const acuteScores = acutePriors.map((h) => h.prior);

    let activeTestCount = 0;
    for (const t of tests) {
      const selVal = state.bayesSelections[t.id] || "pending";
      if (selVal !== "pending") activeTestCount++;
      const opt = (t.options || []).find((o) => o.value === selVal) || t.options?.[0];
      if (!opt) continue;
      for (let i = 0; i < lungScores.length; i++) {
        lungScores[i] *= (opt.lung_lr?.[i] ?? 1);
      }
      for (let j = 0; j < acuteScores.length; j++) {
        acuteScores[j] *= (opt.acute_lr?.[j] ?? 1);
      }
    }

    const lungSum = Math.max(1e-9, lungScores.reduce((a, b) => a + b, 0));
    const acuteSum = Math.max(1e-9, acuteScores.reduce((a, b) => a + b, 0));

    const lungPost = lungPriors.map((h, i) => {
      const post = Math.round((lungScores[i] / lungSum) * 1000) / 10;
      return { ...h, post, delta: Math.round((post - h.prior) * 10) / 10 };
    });
    const acutePost = acutePriors.map((h, j) => {
      const post = Math.round((acuteScores[j] / acuteSum) * 1000) / 10;
      return { ...h, post, delta: Math.round((post - h.prior) * 10) / 10 };
    });

    return { lungPost, acutePost, activeTestCount };
  }

  function buildGrowthTrajectoryCompareSVG(points) {
    if (!points || !points.length) return "";
    const W = 660, H = 235, padL = 48, padR = 28, padT = 24, padB = 46;
    const minKg = 1.0, maxKg = 3.8;
    const xStep = (W - padL - padR) / Math.max(1, points.length - 1);
    const toX = (i) => padL + i * xStep;
    const toY = (v) => padT + ((maxKg - v) / (maxKg - minKg)) * (H - padT - padB);

    const makePath = (key, color, dash = "", width = 2.6) => {
      const coords = [];
      points.forEach((p, idx) => {
        if (p[key] != null) coords.push({ x: toX(idx), y: toY(p[key]), v: p[key] });
      });
      if (!coords.length) return "";
      const d = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
      return `
        <path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" ${dash ? `stroke-dasharray="${dash}"` : ""} stroke-linecap="round"/>
        ${coords.map((c) => `<circle cx="${c.x}" cy="${c.y}" r="4.5" fill="var(--surface)" stroke="${color}" stroke-width="2.4"/>`).join("")}
      `;
    };

    const grid = [1.5, 2.0, 2.5, 3.0, 3.5].map((v) => `
      <line x1="${padL}" y1="${toY(v)}" x2="${W - padR}" y2="${toY(v)}" stroke="var(--border)" stroke-dasharray="3,3"/>
      <text x="${padL - 8}" y="${toY(v) + 4}" text-anchor="end" fill="var(--text-soft)" font-size="11">${v.toFixed(1)}</text>
    `).join("");

    return `<svg viewBox="0 0 ${W} ${H}" style="direction:ltr;width:100%;height:auto;" role="img" aria-label="قیاس تناسبی منحنی رشد قلی در برابر مسیر بیماری‌ها">
      <title>مقایسه رشد +۸۰٫۶٪ قلی با صدک ۵۰٪ سالم، هیستوپلاسموز منتشر و FIP درمان‌نشده</title>
      ${grid}
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="var(--border-strong)"/>
      ${makePath("median_dsh_kg", "var(--blue)", "5,4", 2)}
      ${makePath("disseminated_mycosis_kg", "var(--amber)", "4,3", 2.2)}
      ${makePath("untreated_fip_kg", "var(--rose)", "3,3", 2.2)}
      ${makePath("qoli_kg", "var(--emerald)", "", 3.4)}
      <text x="${toX(1) + 12}" y="${toY(1.45) + 14}" fill="var(--rose)" font-size="10.8" font-weight="700" direction="rtl">FIP کلاسیک بدون دارو (میانه بقا ۳–۶ هفته)</text>
      ${points.map((p, i) => `
        <text x="${toX(i)}" y="${H - padB + 21}" text-anchor="middle" direction="rtl" fill="var(--text-muted)" font-size="11">${esc(p.label_fa)}</text>
      `).join("")}
    </svg>`;
  }

  function renderCertainty() {
    const container = document.getElementById("tab-certainty");
    if (!container) return;
    const pa = D().proportional_analytics;
    if (!pa) {
      container.innerHTML = `<div class="card"><p style="color:var(--text-soft);">موتور قیاس‌های تناسبی در دیتابیس بارگذاری نشده است.</p></div>`;
      return;
    }

    const be = pa.bayesian_engine || {};
    const { lungPost, acutePost, activeTestCount } = computeBayesianPosteriors(be);
    const topLung = [...lungPost].sort((a, b) => b.post - a.post)[0];
    const topAcute = [...acutePost].sort((a, b) => b.post - a.post)[0];

    // Live interactive hematocrit / plasma volume math
    const hctPostHyd = Number(state.simHydratedHct) || 41.5;
    const spo2Val = Number(state.simSpo2) || 96;
    const dehydDrop = Math.max(0, 51.1 - hctPostHyd).toFixed(1);
    const hctInterp = spo2Val < 93 && hctPostHyd >= 47
      ? "⚠️ با SpO2 زیر ۹۳٪ و ماندگاری HCT بالای ۴۷٪ پس از آب‌رسانی، «پلی‌سیتمی ثانویه واقعی ناشی از هیپوکسی مزمن ۵ماهه ریه» اثبات می‌شود (نیازمند اکسیژن‌رسانی/درمان سریع علت پارانشیم ریه و پرهیز مطلق از استرس)."
      : hctPostHyd <= 44 && spo2Val >= 94
        ? "✅ با SpO2 طبیعی (≥۹۴٪) و بازگشت HCT به ≤۴۴٪ پس از آب‌رسانی، اثبات می‌شود که جهش ۵۱٫۱٪ در ۲۸ آذر ترکیبی از «کم‌آبی خفیف‌تا‌متوسط + انقباض سمپاتیک طحال حین خون‌گیری دردناک» بوده و پلی‌سیتمی هیپوکسیک پایدار وجود ندارد!"
        : "🔍 ناحیه بینابینی: اگر SpO2 طبیعی است اما HCT هنوز بین ۴۴–۴۷٪ مانده، یا آب‌رسانی هنوز کامل نشده یا بخشی از انقباض استرسی طحال حین نمونه‌گیری مجدد رخ داده است (مقایسه همزمان با Total Protein کلیدی است).";

    // Weight-proportional dose calculations (vet decision-support reference)
    const w = Math.max(1.0, Math.min(8.0, Number(state.calcWeightKg) || 3.25));
    const emodepsideMg = (w * 3.0).toFixed(2);
    const praziMg = (w * 12.0).toFixed(1);
    const profenderTube = w <= 2.5 ? "پیپت Small (0.35 mL برای 0.5–2.5 kg)" : w <= 5.0 ? "پیپت Medium (0.70 mL برای 2.5–5.0 kg)" : "پیپت Large (1.12 mL برای 5–8 kg)";
    const advocateTube = w <= 4.0 ? "پیپت گربه ≤4 kg (0.4 mL)" : "پیپت گربه 4–8 kg (0.8 mL)";
    const doxyMinMg = (w * 5.0).toFixed(1);
    const doxyMaxMg = (w * 10.0).toFixed(1);
    const telmiMg = (w * 1.0).toFixed(2);
    const gabaMinMg = (w * 5.0).toFixed(1);
    const gabaMaxMg = (w * 10.0).toFixed(1);
    const dailyWaterMl = Math.round(w * 48);

    const activeUpcSel = state.bayesSelections.upc;
    const upcZoneMap = { lt02: "Z1", b02_04: "Z2", m04_20: "Z3", ge20: "Z4" };
    const highlightedZone = upcZoneMap[activeUpcSel] || "";

    container.innerHTML = `
      <div class="certainty-hero">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:12px;">
          <div style="flex:1;min-width:260px;">
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px;">
              <span class="chip chip-primary">موتور قطعیت محاسباتی و قیاس‌های تناسبی</span>
              <span class="chip chip-emerald">مبتنی بر داده‌های خام پرونده + ۲۰ کوهورت و ۶۸ منبع</span>
            </div>
            <h2 style="margin:0 0 6px;font-size:18px;font-weight:900;">📐 ممیزی کمّی پرونده و شبیه‌ساز تصمیم‌گیری بالینی قلی (تیله)</h2>
            <p style="margin:0;font-size:13px;color:var(--text-muted);line-height:1.7;">
              در این بخش، تمام اعداد خام آزمایش‌ها، دوز نسخه‌ها و منحنی رشد قلی از حالت توصیفی به <strong>نسبت‌های تناسبی دقیق، معادلات فیزیولوژیک و احتمالات پسین بیزین (Bayesian Posteriors)</strong> تبدیل شده‌اند تا ابهام بالینی به حداقل برسد. <em>تمام محاسبات صرفاً ابزار کمکی شواهد‌محور برای بررسی مشترک با دامپزشک معالج در ویزیت دامپزشکی است.</em>
            </p>
          </div>
        </div>
      </div>

      <!-- SECTION 1: interactive Bayesian Simulator -->
      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h2 class="card-title">🧮 ۱. شبیه‌ساز زنده بیزین — به‌روزرسانی احتمالات با جواب آزمایش‌های آتی</h2>
            <p class="card-sub">نتیجه هر کدام از ۶ تست غیرتهاجمی فردا را انتخاب کنید تا احتمال هر تشخیص بر اساس نسبت درست‌نمایی (Likelihood Ratio) مقالات مرجع به‌صورت آنی محاسبه شود.</p>
          </div>
          <div class="filter-row no-print">
            <button class="btn btn-xs btn-soft" type="button" data-bayes-preset="lungworm_drug">سناریو ۱: بائرمن مثبت + UPC پاک</button>
            <button class="btn btn-xs btn-soft" type="button" data-bayes-preset="myco_reactive">سناریو ۲: بائرمن منفی + تب/IMPA واکنشی</button>
            <button class="btn btn-xs btn-soft" type="button" data-bayes-preset="icgn_alert">سناریو ۳: پروتئینوری ICGN (UPC≥2)</button>
            <button class="btn btn-xs" type="button" id="btn-bayes-reset">↺ بازنشانی</button>
          </div>
        </div>

        <div class="bayes-layout">
          <div class="bayes-controls">
            <div style="font-size:12.2px;font-weight:800;color:var(--primary);display:flex;justify-content:space-between;">
              <span>ورودی نتایج معاینه و آزمایش‌ها (صفر بیهوشی)</span>
              <span class="num">${activeTestCount} از ۶ تست وارد شده</span>
            </div>
            ${(be.tests || []).map((t) => {
              const cur = state.bayesSelections[t.id] || "pending";
              return `<div class="bayes-test-box ${cur !== "pending" ? "active-test" : ""}">
                <label class="bayes-test-label" for="bsel_${esc(t.id)}">${esc(t.label_fa)}</label>
                <div class="bayes-test-src">مرجع LR: ${esc(t.source_fa)}</div>
                <select class="input" id="bsel_${esc(t.id)}" data-bayes-test="${esc(t.id)}" style="font-size:12px;padding:6px 8px;">
                  ${(t.options || []).map((o) => `<option value="${esc(o.value)}" ${o.value === cur ? "selected" : ""}>${esc(o.label_fa)}</option>`).join("")}
                </select>
              </div>`;
            }).join("")}
          </div>

          <div class="bayes-output-pane">
            <div class="bayes-verdict-banner">
              <div style="font-weight:800;font-size:13.8px;margin-bottom:4px;">
                🎯 خروجی فعلی موتور بیزین (${activeTestCount === 0 ? "احتمالات پیشین پیش از آزمایش‌های جدید" : `احتمالات پسین با اعمال ${activeTestCount} تست`}):
              </div>
              <div>• <strong>محور مزمن ۵ماهه ریه:</strong> صدرنشین = <strong>${esc(topLung?.short_fa || "")} (${topLung?.post}%)</strong></div>
              <div style="margin-top:2px;">• <strong>محور حاد اندام/کلیه/تب:</strong> صدرنشین = <strong>${esc(topAcute?.short_fa || "")} (${topAcute?.post}%)</strong></div>
              <div style="margin-top:6px;font-size:11.8px;color:var(--text-muted);">خط عمودی تیره روی هر نوار = احتمال پیشین (Prior) قبل از آزمایش؛ طول نوار رنگی = احتمال پسین (Posterior).</div>
            </div>

            <div class="grid-2">
              <div class="card" style="padding:13px;">
                <h3 style="margin:0 0 8px;font-size:13.8px;font-weight:800;">🫁 احتمالات پسین محور مزمن ریه</h3>
                ${lungPost.map((h) => {
                  const dSign = h.delta > 0 ? `+${h.delta}%` : h.delta < 0 ? `${h.delta}%` : "بدون تغییر";
                  const dCls = h.delta > 0.4 ? "chip-emerald" : h.delta < -0.4 ? "chip-rose" : "";
                  return `<div class="bayes-bar-row">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:12.2px;">
                      <strong style="min-width:0;">${esc(h.short_fa)}</strong>
                      <span style="display:flex;align-items:center;gap:5px;flex-shrink:0;">
                        ${activeTestCount > 0 ? `<span class="chip ${dCls} num" style="font-size:10.5px;padding:0 6px;">${dSign}</span>` : ""}
                        <strong class="num" style="font-size:13.5px;color:${esc(h.color)};">${h.post}%</strong>
                      </span>
                    </div>
                    <div class="bayes-dual-track">
                      <span class="bayes-prior-marker" style="left:${h.prior}%;" title="احتمال پیشین: ${h.prior}%"></span>
                      <div class="bayes-post-fill" style="inline-size:${Math.min(100, h.post)}%;background:${esc(h.color)};"></div>
                    </div>
                  </div>`;
                }).join("")}
              </div>

              <div class="card" style="padding:13px;">
                <h3 style="margin:0 0 8px;font-size:13.8px;font-weight:800;">🐾 احتمالات پسین محور حاد (پنجه/پای عقب/ادرار)</h3>
                ${acutePost.map((h) => {
                  const dSign = h.delta > 0 ? `+${h.delta}%` : h.delta < 0 ? `${h.delta}%` : "بدون تغییر";
                  const dCls = h.delta > 0.4 ? "chip-emerald" : h.delta < -0.4 ? "chip-rose" : "";
                  return `<div class="bayes-bar-row">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:12.2px;">
                      <strong style="min-width:0;">${esc(h.short_fa)}</strong>
                      <span style="display:flex;align-items:center;gap:5px;flex-shrink:0;">
                        ${activeTestCount > 0 ? `<span class="chip ${dCls} num" style="font-size:10.5px;padding:0 6px;">${dSign}</span>` : ""}
                        <strong class="num" style="font-size:13.5px;color:${esc(h.color)};">${h.post}%</strong>
                      </span>
                    </div>
                    <div class="bayes-dual-track">
                      <span class="bayes-prior-marker" style="left:${h.prior}%;" title="احتمال پیشین: ${h.prior}%"></span>
                      <div class="bayes-post-fill" style="inline-size:${Math.min(100, h.post)}%;background:${esc(h.color)};"></div>
                    </div>
                  </div>`;
                }).join("")}
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- SECTION 2: 5 Forensic Audit Pillars -->
      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h2 class="card-title">🔍 ۲. یافته‌های ممیزی کمّی، هماتولوژیک و فارماکوکینتیک پرونده</h2>
            <p class="card-sub">استخراج‌شده از تطبیق مستقیم برگه‌های آزمایش، دست‌خط ۴ نسخه و رادیوگرافی‌های دیجیتال قلی</p>
          </div>
        </div>
        <div class="audit-grid">
          ${(pa.audit_highlights || []).map((a, idx) => `
            <article class="audit-card ${esc(a.severity)} ${idx === 0 ? "span-2" : ""}">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <span class="chip ${a.severity === "critical" ? "chip-rose" : a.severity === "high" ? "chip-amber" : a.severity === "ok" ? "chip-emerald" : "chip-blue"}">${esc(a.badge_fa)}</span>
              </div>
              <h3 style="margin:0;font-size:14.2px;font-weight:800;">${esc(a.title_fa)}</h3>
              <div class="mono-formula">${esc(a.metric_ltr)}</div>
              <p style="margin:0;font-size:12.7px;color:var(--text-muted);line-height:1.68;">${esc(a.explanation_fa)}</p>
            </article>
          `).join("")}
        </div>
      </div>

      <!-- SECTION 3: HCT 3-Factor Proportional Decomposition + Growth Trajectory -->
      <div class="grid-2 section-gap">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">🩸 ۳. تفکیک تناسبی ۳عاملی جهش هماتوکریت (33.5% ← 51.1%)</h2>
              <p class="card-sub">چرا کم‌آبی به‌تنهایی از نظر ریاضی غیرممکن است؟ (معادله بقای حجم پلاسما + کوهورت ۷۴ گربه PMC9312296)</p>
            </div>
          </div>

          <div class="hct-stack-track" role="img" aria-label="تفکیک هماتوکریت ۵۱.۱ درصد به پایه ۳۳.۵ درصد، بلوغ سنی ۵ درصد، کم‌آبی ۴.۵ درصد و جزء طحالی یا هیپوکسیک ۸.۱ درصد">
            <div class="hct-seg" style="width:65.5%;background:#334155;" title="خط پایه شهریور: 33.5%">پایه شهریور 33.5%</div>
            <div class="hct-seg" style="width:9.8%;background:#059669;" title="بلوغ سنی: +5.0%">+5% سن</div>
            <div class="hct-seg" style="width:8.8%;background:#d97706;" title="هموکانسنتریشن کم‌آبی: +4.5%">+4.5%</div>
            <div class="hct-seg" style="width:15.9%;background:#e11d48;" title="انقباض طحال یا هیپوکسی ریه: +8.1%">+8.1% طحال/O₂</div>
          </div>

          <div style="display:flex;flex-direction:column;gap:7px;font-size:12.3px;margin-top:10px;">
            ${(pa.hct_decomposition?.components || []).map((c) => `
              <div style="padding:8px 10px;border-radius:8px;background:var(--surface-2);border-right:3px solid ${esc(c.color)};">
                <div style="display:flex;justify-content:space-between;font-weight:800;">
                  <span>${esc(c.label_fa)}</span>
                  <span class="ltr">+${c.delta_pct_pts}% (${c.from_hct}→${c.to_hct}%)</span>
                </div>
                <div style="color:var(--text-muted);margin-top:2px;">${esc(c.basis_fa)}</div>
              </div>
            `).join("")}
          </div>

          <div style="margin-top:12px;padding:11px 13px;border-radius:10px;background:var(--surface-3);border:1px solid var(--border);">
            <div style="font-weight:800;font-size:12.6px;margin-bottom:8px;">🧪 تستر تفکیکی فردا (ورود SpO2 و HCT پس از هیدراتاسیون):</div>
            <div class="grid-2" style="gap:10px;">
              <label style="font-size:12px;font-weight:700;">
                SpO2 فردا (%): <strong class="num" id="sim-spo2-val">${spo2Val}%</strong>
                <input type="range" id="sim-spo2-range" min="84" max="100" step="1" value="${spo2Val}" style="width:100%;">
              </label>
              <label style="font-size:12px;font-weight:700;">
                HCT پس از آب‌رسانی (%): <strong class="num" id="sim-hct-val">${hctPostHyd}%</strong> (<span id="sim-hct-drop">افت ${dehydDrop}%-</span>)
                <input type="range" id="sim-hct-range" min="35" max="53" step="0.5" value="${hctPostHyd}" style="width:100%;">
              </label>
            </div>
            <div id="sim-hct-interp" style="margin-top:8px;font-size:12.3px;color:var(--text);background:var(--surface);padding:8px 10px;border-radius:8px;border:1px solid var(--border);">
              ${hctInterp}
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">📈 ۴. قیاس تناسبی رشد وزنی قلی (+۸۰٫۶٪) با مسیر بیماری‌ها</h2>
              <p class="card-sub">قوی‌ترین شاهد کمّی علیه FIP سیستمیک ۵ماهه و قارچ منتشر پیشرفته</p>
            </div>
          </div>
          <div class="legend-row">
            <span class="legend-item"><span class="legend-swatch" style="background:var(--emerald);"></span>قلی (+۱۹٫۴ g/d اولیه؛ ۳٫۲۵ kg)</span>
            <span class="legend-item"><span class="legend-swatch" style="background:var(--blue);"></span>صدک ۵۰٪ نر سالم</span>
            <span class="legend-item"><span class="legend-swatch" style="background:var(--amber);"></span>هیستوپلاسموز منتشر (۵۰٪ افت وزن)</span>
            <span class="legend-item"><span class="legend-swatch" style="background:var(--rose);"></span>FIP کلاسیک بدون ضدویروس</span>
          </div>
          <div class="chart-box">${buildGrowthTrajectoryCompareSVG(pa.growth_comparison?.points)}</div>
          <div class="report-box" style="margin-top:10px;font-size:12.3px;">
            <strong>نسبت تناسبی کلیدی:</strong> قلی طی ۱۳۷ روز درگیری منتشر ریه بدون دریافت ضدویروس یا ضدقارچ، <strong>+۱٫۴۵ کیلوگرم (+۸۰٫۶٪)</strong> وزن اضافه کرده است (۹۷٪ میانه وزن گربه نر ۷٫۵ ماهه سالم). این شاخص به‌طور مستقل احتمال FIP آغازشده از مردادماه را به نزدیک صفر می‌رساند (تنها فرضیه قابل‌بررسی برای FIP، سوار شدن اخیر بر بیماری زمینه‌ای است که فردا با AGP سرم تعیین تکلیف می‌شود).
          </div>
        </div>
      </div>

      <!-- SECTION 4: 4-Zone Renal UPC & Cauxin Classifier -->
      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h2 class="card-title">🧪 ۵. ماتریس ۴ناحیه‌ای تفسیر کمی ادرار کف‌دار (UPC × کاکسین نر عقیم‌نشده × آلبومین ۳٫۵)</h2>
            <p class="card-sub">مبتنی بر برش‌های IRIS 2023، اجماع iCatCare 2026، کوهورت ۱۴۰ گربه (PMC9219505) و کوهورت ۶۸ گربه بیوپسی کلیه Rossi 2019 (PMC6702729)</p>
          </div>
        </div>
        <div class="upc-grid">
          ${(pa.upc_zones || []).map((z) => `
            <div class="upc-card ${highlightedZone === z.zone ? "highlighted" : ""}" style="border-block-start-color:${esc(z.color)};">
              <div class="mono" style="font-size:13px;font-weight:800;color:${esc(z.color)};">${esc(z.range_ltr)}</div>
              <div style="font-size:13px;font-weight:800;color:var(--text);">${esc(z.title_fa)}</div>
              <div style="font-size:12px;color:var(--text-muted);line-height:1.58;">${esc(z.interpretation_fa)}</div>
              <div style="margin-top:auto;padding-top:6px;border-top:1px dashed var(--border);font-size:11.8px;font-weight:700;color:var(--text);">
                🩺 اقدام: ${esc(z.action_fa)}
              </div>
            </div>
          `).join("")}
        </div>
      </div>

      <!-- SECTION 5: Pharmacokinetic Rx1-Rx4 Table + Live Weight-Proportional Dose Calculator -->
      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h2 class="card-title">💊 ۶. جدول ممیزی تناسب دوز و طول دوره ۴ نسخه قبلی (Rx1 تا Rx4)</h2>
            <p class="card-sub">مقایسه دوز واقعی دریافت‌شده قلی بر حسب mg/kg با پنجره استاندارد ریشه‌کنی</p>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">نسخه و وزن وقت</th>
                <th scope="col">داروی کلیدی</th>
                <th scope="col">دوز و مدت دریافتی واقعی</th>
                <th scope="col">پنجره استاندارد مرجع</th>
                <th scope="col">تناسب طول دوره</th>
                <th scope="col">نتیجه ممیزی بالینی</th>
              </tr>
            </thead>
            <tbody>
              ${(pa.pk_audit_rows || []).map((r) => `
                <tr>
                  <td style="white-space:nowrap;"><strong>${esc(r.rx_fa)}</strong></td>
                  <td>${esc(r.drug_fa)}</td>
                  <td class="mono" style="font-size:11.8px;">${esc(r.delivered_ltr)}</td>
                  <td class="mono" style="font-size:11.8px;color:var(--text-muted);">${esc(r.target_ltr)}</td>
                  <td style="min-width:110px;">
                    <div class="num" style="font-size:11.5px;font-weight:800;">${r.duration_ratio_pct}%</div>
                    <div class="progress-track" style="height:7px;margin-top:3px;">
                      <div class="progress-fill" style="width:${Math.min(100, r.duration_ratio_pct)}%;background:${r.duration_ratio_pct >= 80 ? "var(--emerald)" : r.duration_ratio_pct >= 45 ? "var(--amber)" : "var(--rose)"};"></div>
                    </div>
                  </td>
                  <td>${esc(r.verdict_fa)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h2 class="card-title">⚖️ ۷. مرجع محاسبه تناسبی دوز و آب‌رسانی بر اساس وزن دقیق ترازو</h2>
            <p class="card-sub">فردا پس از وزن‌کشی دقیق قلی در کلینیک، عدد ترازو را وارد کنید تا مقادیر مرجع متناسب با وزن روز برای مرور با دامپزشک معالج محاسبه شود.</p>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <label for="inp-calc-weight" style="font-size:12.5px;font-weight:800;">وزن روز قلی (kg):</label>
            <input class="input num ltr" id="inp-calc-weight" type="number" min="1.2" max="7.5" step="0.05" value="${w}" style="width:92px;font-weight:800;">
          </div>
        </div>

        <div class="dose-grid" id="dose-calc-grid">
          <div class="dose-card">
            <span class="chip chip-emerald" style="align-self:flex-start;">اولویت ۱ کرم ریه (ESCCAP 2026)</span>
            <strong>Profender Spot-On (روز ۰ و روز ۱۴)</strong>
            <div class="dose-val-box" id="dose-prof-tube">${esc(profenderTube)}</div>
            <div style="font-size:11.8px;color:var(--text-muted);">حداقل دوز هدف: <span class="ltr" id="dose-prof-mg">${emodepsideMg} mg emodepside + ${praziMg} mg praziquantel</span> (پس از نمونه‌گیری بائرمن ۳ روزه؛ پایش تنفس تا روز ۷).</div>
          </div>

          <div class="dose-card">
            <span class="chip chip-blue" style="align-self:flex-start;">جایگزین کرم ریه (در نبود Profender)</span>
            <strong>Advocate Spot-On (ماهانه × ۳ نوبت)</strong>
            <div class="dose-val-box" id="dose-adv-tube">${esc(advocateTube)}</div>
            <div style="font-size:11.8px;color:var(--text-muted);">حداقل دوز هدف: <span class="ltr" id="dose-adv-mg">${(w * 1.0).toFixed(2)} mg moxidectin + ${(w * 10).toFixed(1)} mg imidacloprid</span> (هرگز همزمان با Profender زده نشود).</div>
          </div>

          <div class="dose-card">
            <span class="chip chip-primary" style="align-self:flex-start;">پوشش مایکوپلاسما / آزمون IMPA</span>
            <strong>Doxycycline خوراکی (دوره کامل ۴–۸ هفته)</strong>
            <div class="dose-val-box ltr" id="dose-doxy-mg">${doxyMinMg} – ${doxyMaxMg} mg PO q12h</div>
            <div style="font-size:11.8px;color:var(--text-muted);">الزام حیاتی گربه: سوسپانسیون مایع یا بلع فوری حداقل <strong>۴ تا ۵ میلی‌لیتر آب/آب بوقلمون</strong> پس از هر نوبت برای پیشگیری از زخم مری.</div>
          </div>

          <div class="dose-card">
            <span class="chip chip-amber" style="align-self:flex-start;">فقط در UPC پایدار &gt; 0.4 و هیدراته</span>
            <strong>Telmisartan خوراکی (iCatCare 2026)</strong>
            <div class="dose-val-box ltr" id="dose-telmi-mg">${telmiMg} mg PO q24h (1 mg/kg)</div>
            <div style="font-size:11.8px;color:var(--rose);font-weight:700;">منع مطلق شروع در حالت کم‌آبی یا افت فشار! ابتدا اصلاح کامل هیدراتاسیون و تایید UPC و SBP.</div>
          </div>

          <div class="dose-card">
            <span class="chip chip-purple" style="align-self:flex-start;">تسكین درد/استرس ویزیت (جایگزین ایمن NSAID)</span>
            <strong>Gabapentin خوراکی (با تجویز دامپزشک)</strong>
            <div class="dose-val-box ltr" id="dose-gaba-mg">${gabaMinMg} – ${gabaMaxMg} mg PO</div>
            <div style="font-size:11.8px;color:var(--text-muted);">منع مطلق تمام NSAIDها (ملوکسیکام/کتوپروفن) به دلیل دگزامتازون ۲۸ آذر و Scr=1.6 (ISFM/AAFP 2024).</div>
          </div>

          <div class="dose-card">
            <span class="chip chip-emerald" style="align-self:flex-start;">بودجه مایعات روزانه ایمن برای ریه</span>
            <strong>نیاز کل آب + آب‌بوقلمون روزانه</strong>
            <div class="dose-val-box ltr" id="dose-water-ml">~${dailyWaterMl} mL / 24h (45–50 mL/kg)</div>
            <div style="font-size:11.8px;color:var(--text-muted);">اولویت با هیدراتاسیون خوراکی تدریجی است تا بدون تحمیل بار حجمی ناگهانی به ریه، HCT و غلظت ادرار اصلاح شود.</div>
          </div>
        </div>
      </div>
    `;

    // Bind Bayesian selectors & presets
    container.querySelectorAll("[data-bayes-test]").forEach((sel) => {
      sel.onchange = () => {
        state.bayesSelections[sel.dataset.bayesTest] = sel.value;
        renderCertainty();
      };
    });

    container.querySelectorAll("[data-bayes-preset]").forEach((btn) => {
      btn.onclick = () => {
        const p = btn.dataset.bayesPreset;
        if (p === "lungworm_drug") {
          state.bayesSelections = { baermann: "pos", limb_xray: "clean", upc: "lt02", spo2_hct: "norm_drop", agp_pocus: "normal", temp_pulse: "afebrile_warm" };
        } else if (p === "myco_reactive") {
          state.bayesSelections = { baermann: "neg", limb_xray: "clean", upc: "b02_04", spo2_hct: "norm_drop", agp_pocus: "normal", temp_pulse: "febrile_warm" };
        } else if (p === "icgn_alert") {
          state.bayesSelections = { baermann: "pending", limb_xray: "clean", upc: "ge20", spo2_hct: "norm_drop", agp_pocus: "mod", temp_pulse: "febrile_warm" };
        }
        renderCertainty();
      };
    });

    const resetBtn = document.getElementById("btn-bayes-reset");
    if (resetBtn) {
      resetBtn.onclick = () => {
        Object.keys(state.bayesSelections).forEach((k) => { state.bayesSelections[k] = "pending"; });
        renderCertainty();
      };
    }

    const updateHctTesterInPlace = () => {
      const s = Number(state.simSpo2) || 96;
      const h = Number(state.simHydratedHct) || 41.5;
      const drop = Math.max(0, 51.1 - h).toFixed(1);
      const interp = s < 93 && h >= 47
        ? "⚠️ با SpO2 زیر ۹۳٪ و ماندگاری HCT بالای ۴۷٪ پس از آب‌رسانی، «پلی‌سیتمی ثانویه واقعی ناشی از هیپوکسی مزمن ۵ماهه ریه» اثبات می‌شود (نیازمند اکسیژن‌رسانی/درمان سریع علت پارانشیم ریه و پرهیز مطلق از استرس)."
        : h <= 44 && s >= 94
          ? "✅ با SpO2 طبیعی (≥۹۴٪) و بازگشت HCT به ≤۴۴٪ پس از آب‌رسانی، اثبات می‌شود که جهش ۵۱٫۱٪ در ۲۸ آذر ترکیبی از «کم‌آبی خفیف‌تا‌متوسط + انقباض سمپاتیک طحال حین خون‌گیری دردناک» بوده و پلی‌سیتمی هیپوکسیک پایدار وجود ندارد!"
          : "🔍 ناحیه بینابینی: اگر SpO2 طبیعی است اما HCT هنوز بین ۴۴–۴۷٪ مانده، یا آب‌رسانی هنوز کامل نشده یا بخشی از انقباض استرسی طحال حین نمونه‌گیری مجدد رخ داده است (مقایسه همزمان با Total Protein کلیدی است).";
      const elS = document.getElementById("sim-spo2-val");
      const elH = document.getElementById("sim-hct-val");
      const elD = document.getElementById("sim-hct-drop");
      const elI = document.getElementById("sim-hct-interp");
      if (elS) elS.textContent = `${s}%`;
      if (elH) elH.textContent = `${h}%`;
      if (elD) elD.textContent = `افت ${drop}%-`;
      if (elI) elI.textContent = interp;
    };

    document.getElementById("sim-spo2-range").oninput = (e) => {
      state.simSpo2 = Number(e.target.value);
      updateHctTesterInPlace();
    };
    document.getElementById("sim-hct-range").oninput = (e) => {
      state.simHydratedHct = Number(e.target.value);
      updateHctTesterInPlace();
    };
    const wInp = document.getElementById("inp-calc-weight");
    wInp.oninput = (e) => {
      const v = parseFloat(e.target.value);
      if (!Number.isNaN(v) && v >= 1.0 && v <= 8.0) {
        state.calcWeightKg = v;
        const pTube = v <= 2.5 ? "پیپت Small (0.35 mL برای 0.5–2.5 kg)" : v <= 5.0 ? "پیپت Medium (0.70 mL برای 2.5–5.0 kg)" : "پیپت Large (1.12 mL برای 5–8 kg)";
        const aTube = v <= 4.0 ? "پیپت گربه ≤4 kg (0.4 mL)" : "پیپت گربه 4–8 kg (0.8 mL)";
        const setTxt = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
        setTxt("dose-prof-tube", pTube);
        setTxt("dose-prof-mg", `${(v * 3.0).toFixed(2)} mg emodepside + ${(v * 12.0).toFixed(1)} mg praziquantel`);
        setTxt("dose-adv-tube", aTube);
        setTxt("dose-adv-mg", `${(v * 1.0).toFixed(2)} mg moxidectin + ${(v * 10).toFixed(1)} mg imidacloprid`);
        setTxt("dose-doxy-mg", `${(v * 5.0).toFixed(1)} – ${(v * 10.0).toFixed(1)} mg PO q12h`);
        setTxt("dose-telmi-mg", `${(v * 1.0).toFixed(2)} mg PO q24h (1 mg/kg)`);
        setTxt("dose-gaba-mg", `${(v * 5.0).toFixed(1)} – ${(v * 10.0).toFixed(1)} mg PO`);
        setTxt("dose-water-ml", `~${Math.round(v * 48)} mL / 24h (45–50 mL/kg)`);
      }
    };
  }

  /* ==================== TAB 3: HUMAN-PERCEPTIBLE SIMILAR CASES & COHORT ANALYTICS ==================== */
  function computeWeightedFingerprintScore(fp, dims) {
    if (!Array.isArray(fp) || !dims?.length) return null;
    let num = 0, den = 0;
    dims.forEach((d, i) => {
      const w = Number(d.weight) || 1;
      const val = Number(fp[i] ?? 0); // 0, 1, 2
      num += (val / 2) * w;
      den += w;
    });
    return den > 0 ? Math.round((num / den) * 100) : null;
  }

  function buildCasesQuadrantSVG(cases, catMap) {
    const W = 660, H = 340, padL = 54, padR = 26, padT = 24, padB = 46;
    const minX = 55, maxX = 100; // Match %
    const minY = 45, maxY = 102; // Prognosis/Cure %
    const toX = (m) => padL + ((Math.max(minX, Math.min(maxX, m)) - minX) / (maxX - minX)) * (W - padL - padR);
    const toY = (p) => padT + ((maxY - Math.max(minY, Math.min(maxY, p))) / (maxY - minY)) * (H - padT - padB);

    const catProg = new Map();
    (D().similar_cases?.categories || []).forEach((c) => catProg.set(c.id, c.prognosis_pct || 80));

    // Golden Rescue Zone: Match >= 80% and Cure >= 82%
    const gx = toX(80), gy = toY(100), gw = toX(100) - gx, gh = toY(82) - gy;

    const xTicks = [60, 70, 80, 90, 100];
    const yTicks = [50, 65, 80, 90, 100];

    const bubbles = cases.map((c, idx) => {
      const cat = catMap.get(c.category_id);
      const baseProg = c.outcome === "cured"
        ? Math.max(catProg.get(c.category_id) || 88, 88)
        : c.outcome === "controlled"
          ? (catProg.get(c.category_id) || 72)
          : 52;
      // Deterministic slight jitter to prevent exact overlap
      const jitY = ((idx % 3) - 1) * 1.6;
      const x = toX(Number(c.match_pct) || 75);
      const y = toY(baseProg + jitY);
      const n = Number(c.sample_n) || 1;
      const r = Math.max(7.5, Math.min(20, 7.5 + Math.log10(n + 1) * 6.5));
      const isSel = state.selectedQuadrantCaseId === c.id;
      const color = cat?.color || "var(--primary)";
      return `<g data-quad-case="${esc(c.id)}" style="cursor:pointer;">
        <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${esc(color)}" fill-opacity="${isSel ? "0.92" : "0.68"}" stroke="${isSel ? "var(--text)" : "#ffffff"}" stroke-width="${isSel ? "2.8" : "1.5"}">
          <title>${esc(c.title_fa)} — تطابق ${c.match_pct}% | حجم نمونه n=${n}</title>
        </circle>
        ${n >= 25 || isSel ? `<text x="${x.toFixed(1)}" y="${(y + 3.5).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="9.5" font-weight="800">n=${n}</text>` : ""}
      </g>`;
    }).join("");

    return `<svg viewBox="0 0 ${W} ${H}" style="direction:ltr;width:100%;height:auto;" role="img" aria-label="نقشه دوبعدی تطابق بالینی با قلی در برابر نرخ بهبودی در ۲۰ مطالعه علمی">
      <title>نقشه دوبعدی تطابق بالینی با قلی در برابر نرخ بهبودی؛ اندازه هر دایره متناسب با حجم نمونه مطالعه است</title>
      <rect x="${gx}" y="${gy}" width="${gw}" height="${gh}" rx="8" fill="var(--emerald)" fill-opacity="0.11" stroke="var(--emerald)" stroke-dasharray="4,4"/>
      <text x="${gx + gw - 8}" y="${gy + 16}" text-anchor="end" direction="rtl" fill="var(--emerald)" font-size="11" font-weight="800">★ ناحیه طلایی نجات قلی (تطابق ≥۸۰٪ + بهبودی بالا)</text>

      ${xTicks.map((v) => `
        <line x1="${toX(v)}" y1="${padT}" x2="${toX(v)}" y2="${H - padB}" stroke="var(--border)" stroke-dasharray="3,3"/>
        <text x="${toX(v)}" y="${H - padB + 17}" text-anchor="middle" fill="var(--text-soft)" font-size="10.8">${v}%</text>
      `).join("")}
      ${yTicks.map((v) => `
        <line x1="${padL}" y1="${toY(v)}" x2="${W - padR}" y2="${toY(v)}" stroke="var(--border)" stroke-dasharray="3,3"/>
        <text x="${padL - 8}" y="${toY(v) + 4}" text-anchor="end" fill="var(--text-soft)" font-size="10.8">${v}%</text>
      `).join("")}

      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="var(--border-strong)"/>
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="var(--border-strong)"/>

      ${bubbles}

      <text x="${(padL + W - padR) / 2}" y="${H - 8}" text-anchor="middle" direction="rtl" fill="var(--text)" font-size="11.5" font-weight="800">میزان تطابق تناسبی با پرونده قلی (%)</text>
      <text x="15" y="${(padT + H - padB) / 2}" text-anchor="middle" transform="rotate(-90 15 ${(padT + H - padB) / 2})" direction="rtl" fill="var(--text)" font-size="11.5" font-weight="800">نرخ بهبودی مستند (%)</text>
    </svg>`;
  }

  function renderSimilarCases() {
    const container = document.getElementById("tab-cases");
    if (!container) return;
    const sc = D().similar_cases;
    if (!sc) {
      container.innerHTML = `<div class="card"><p style="color:var(--text-soft);">بخش پژوهش کیس‌های مشابه در دیتابیس موجود نیست.</p></div>`;
      return;
    }

    const categories = sc.categories || [];
    const cases = sc.cases || [];
    const dims = sc.fingerprint_dimensions || [];
    const catMap = new Map(categories.map((c) => [c.id, c]));
    const triage = sc.triage_alert_fa || {};

    const totalCases = cases.length;
    const totalCatsN = cases.reduce((s, c) => s + (Number(c.sample_n) || 1), 0);
    const curedCount = cases.filter((c) => c.outcome === "cured").length;
    const controlledCount = cases.filter((c) => c.outcome === "controlled").length;
    const avgMatch = totalCases ? Math.round(cases.reduce((s, c) => s + (+c.match_pct || 0), 0) / totalCases) : 0;

    const q = (state.caseSearch || "").trim().toLowerCase();
    const filtered = cases
      .filter((c) => state.caseCatFilter === "all" || c.category_id === state.caseCatFilter)
      .filter((c) => state.caseOutcomeFilter === "all" || c.outcome === state.caseOutcomeFilter)
      .filter((c) => {
        if (!q) return true;
        const hay = [
          c.title_fa, c.citation, c.signalment, c.diagnostics_fa,
          c.protocol?.drugs, c.takeaway_for_qoli_fa,
          ...(c.similarities_fa || [])
        ].join(" ").toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => (+b.match_pct || 0) - (+a.match_pct || 0));

    const quadCase = cases.find((c) => c.id === state.selectedQuadrantCaseId) || filtered[0] || cases[0];
    const quadCat = quadCase ? catMap.get(quadCase.category_id) : null;
    const pinnedCases = state.pinnedCaseIds.map((id) => cases.find((c) => c.id === id)).filter(Boolean);

    const outcomeChip = (o, lbl) => {
      if (o === "cured") return `<span class="chip chip-emerald">✅ ${esc(lbl || "بهبود کامل")}</span>`;
      if (o === "controlled") return `<span class="chip chip-blue">🩺 ${esc(lbl || "قابل کنترل")}</span>`;
      return `<span class="chip chip-rose">⚠️ ${esc(lbl || "درس عبرت")}</span>`;
    };

    const showQuadrant = state.caseViewMode === "all" || state.caseViewMode === "quadrant";
    const showMatrix = state.caseViewMode === "all" || state.caseViewMode === "matrix";
    const showCompare = state.caseViewMode === "all" || state.caseViewMode === "compare";
    const showCards = state.caseViewMode === "all" || state.caseViewMode === "cards";

    container.innerHTML = `
      <div class="triage-alert-card">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
          <div>
            <span class="chip chip-rose" style="margin-bottom:6px;">اولویت عملیاتی — ویزیت پیش‌رو</span>
            <h2>🚨 ${esc(triage.title || "")}</h2>
          </div>
          <span class="chip chip-emerald num">${totalCases} مطالعه همتا · مجموعاً N=${totalCatsN} گربه</span>
        </div>
        <p>${esc(triage.summary || "")}</p>
        <div class="grid-2">
          <div class="triage-box danger">
            <h3>🔴 علائم هشدار فوری امشب (اورژانس بدون صبر تا فردا)</h3>
            <ul>${(triage.tonight_red_flags || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
          </div>
          <div class="triage-box action">
            <h3>🩺 ۵ اولویت کلیدی ویزیت پیش‌رو (صفر بیهوشی)</h3>
            <ul>${(triage.tomorrow_vet_top5 || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
          </div>
        </div>
      </div>

      <div class="kpi-grid section-gap">
        <div class="kpi-card">
          <div class="kpi-label">مطالعات و کیس‌های همتا</div>
          <div class="kpi-val num">${totalCases}</div>
          <div class="kpi-note">۱۰۰٪ دارای لینک PMC/PubMed</div>
        </div>
        <div class="kpi-card blue">
          <div class="kpi-label">مجموع جمعیت گربه‌ها (N)</div>
          <div class="kpi-val num">${totalCatsN} گربه</div>
          <div class="kpi-note">شامل کارآزمایی‌ها و کوهورت‌ها</div>
        </div>
        <div class="kpi-card ok">
          <div class="kpi-label">بهبود کامل مستند</div>
          <div class="kpi-val num">${curedCount} مطالعه</div>
          <div class="kpi-note">ریشه‌کنی کامل با پروتکل هدفمند</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">کنترل پایدار بالینی</div>
          <div class="kpi-val num">${controlledCount} مطالعه</div>
          <div class="kpi-note">مهار موفق با پایش مرحله‌ای</div>
        </div>
        <div class="kpi-card warn">
          <div class="kpi-label">میانگین تطابق با قلی</div>
          <div class="kpi-val num">${avgMatch}%</div>
          <div class="kpi-note">ارزیابی‌شده در ۱۰ بُعد بالینی</div>
        </div>
        <div class="kpi-card ok">
          <div class="kpi-label">نرخ نجات ۳ علت اول</div>
          <div class="kpi-val num">۹۲–۱۰۰٪</div>
          <div class="kpi-note">کرم ریه (۲ دوز)، مایکوپلاسما، IMPA واکنشی</div>
        </div>
      </div>

      <!-- View Mode Switcher & Category Filter Cards -->
      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h2 class="card-title">🎛️ قطب‌نمای ادراک بصری کیس‌ها (انتخاب نحوه مشاهده و فیلتر ۶ دسته تشخیصی)</h2>
            <p class="card-sub">برای درک سریع انسانی بدون غرق شدن در متن، می‌توانید بین «نقشه دوبعدی»، «ماتریس اثرانگشت ۱۰بُعدی»، «میز مقایسه شانه‌به‌شانه با قلی» و «کارت‌های پروتکل» جابه‌جا شوید.</p>
          </div>
          <div class="segmented-tabs no-print" role="group" aria-label="انتخاب نمای بصری مقایسه کیس‌ها">
            ${[
              ["all", "✨ نمای جامع"],
              ["quadrant", "🎯 نقشه دوبعدی"],
              ["matrix", "🧬 ماتریس اثرانگشت"],
              ["compare", `⚖️ میز مقایسه (${pinnedCases.length})`],
              ["cards", "🗂️ کارت‌های پروتکل"]
            ].map(([k, lbl]) => `<button class="seg-btn ${state.caseViewMode === k ? "active" : ""}" type="button" data-case-view="${k}">${lbl}</button>`).join("")}
          </div>
        </div>

        <div class="cat-grid">
          ${categories.map((cat) => {
            const catCases = cases.filter((c) => c.category_id === cat.id);
            const catN = catCases.reduce((s, c) => s + (Number(c.sample_n) || 1), 0);
            const active = state.caseCatFilter === cat.id;
            return `<button class="cat-card ${active ? "active" : ""}" style="border-block-start-color:${esc(cat.color)};" data-pick-cat="${esc(cat.id)}" type="button">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                <span class="cat-card-title">${esc(cat.short_fa)}</span>
                <span class="chip num">${catCases.length} مطالعه · n=${catN}</span>
              </div>
              <div class="cat-meters">
                <div>
                  <div class="cat-meter-row"><span>تطابق تناسبی با قلی</span><span class="num">${cat.match_pct}%</span></div>
                  <div class="progress-track" style="height:6px;margin-top:3px;"><div class="progress-fill" style="width:${cat.match_pct}%;background:${esc(cat.color)};"></div></div>
                </div>
                <div>
                  <div class="cat-meter-row"><span>نرخ بهبودی مستند</span><span class="num" style="color:var(--emerald);">${cat.prognosis_pct}%</span></div>
                  <div class="progress-track" style="height:6px;margin-top:3px;"><div class="progress-fill" style="width:${cat.prognosis_pct}%;background:var(--emerald);"></div></div>
                </div>
              </div>
              <div class="cat-card-clue">${esc(cat.qoli_clue_fa)}</div>
              <div style="font-size:11.4px;color:var(--text-soft);"><strong>استاندارد تشخیصی:</strong> ${esc(cat.gold_diagnostic_fa)}</div>
            </button>`;
          }).join("")}
        </div>
        ${state.caseCatFilter !== "all" ? `<div style="margin-top:10px;display:flex;justify-content:flex-end;"><button class="btn btn-sm" id="btn-clear-cat-filter" type="button">✕ حذف فیلتر دسته و نمایش هر ۲۰ مطالعه</button></div>` : ""}
      </div>

      <!-- VIEW 1: 2D Clinical Quadrant Scatter Plot -->
      ${showQuadrant ? `
      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h2 class="card-title">🎯 لایه ۱: نقشه دوبعدی تطابق بالینی × نرخ بهبودی (اندازه حباب = حجم نمونه N)</h2>
            <p class="card-sub">روی هر حباب کلیک کنید تا خلاصه تطبیقی و پروتکل برنده همان مطالعه در پنل سمت چپ نمایش داده شود.</p>
          </div>
        </div>
        <div class="quadrant-layout">
          <div class="chart-box">${buildCasesQuadrantSVG(filtered.length ? filtered : cases, catMap)}</div>
          <div class="quadrant-inspector">
            ${quadCase ? `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                <span class="chip" style="border-color:${esc(quadCat?.color || "var(--primary)")};">${esc(quadCat?.short_fa || "")}</span>
                <span class="chip chip-primary num">تطابق ${quadCase.match_pct}% · n=${quadCase.sample_n || 1}</span>
              </div>
              <h3 style="margin:0;font-size:14px;font-weight:800;line-height:1.5;">${esc(quadCase.title_fa)}</h3>
              <div style="font-size:11.5px;color:var(--text-soft);">${esc(quadCase.citation)}</div>
              <div>${outcomeChip(quadCase.outcome, quadCase.outcome_label_fa)}</div>
              <div class="report-box" style="font-size:12px;">
                <strong>💊 خط درمان مستند:</strong> ${esc(quadCase.protocol?.drugs || "")}
              </div>
              <div class="report-box" style="font-size:12px;background:var(--primary-soft);border-color:color-mix(in srgb, var(--primary) 30%, transparent);">
                <strong>🎯 درس مستقیم برای قلی:</strong> ${esc(quadCase.takeaway_for_qoli_fa || "")}
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:auto;">
                <button class="btn btn-xs btn-primary" type="button" data-pin-case="${esc(quadCase.id)}">
                  ${state.pinnedCaseIds.includes(quadCase.id) ? "📌 پین‌شده در میز مقایسه" : "📌 افزودن به میز مقایسه با قلی"}
                </button>
                <a class="btn btn-xs btn-soft" href="${esc(safeUrl(quadCase.url))}" target="_blank" rel="noopener noreferrer">🔗 مقاله اصلی ↗</a>
              </div>
            ` : ""}
          </div>
        </div>
      </div>` : ""}

      <!-- VIEW 2: 10-Dimension Fingerprint Heatmap Matrix -->
      ${showMatrix && dims.length ? `
      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h2 class="card-title">🧬 لایه ۲: ماتریس اثرانگشت ۱۰بُعدی — قیاس خط‌به‌خط «قلی» با ۲۰ مطالعه واقعی</h2>
            <p class="card-sub">ردیف اول خط مبنای ۱۰۰٪ قلی است. برای ادراک فوری چشمی (حتی بدون اتکا به رنگ): <span class="fp-cell fp-2" style="inline-size:20px;block-size:18px;font-size:11px;">●</span> تطابق مستقیم کامل · <span class="fp-cell fp-1" style="inline-size:20px;block-size:18px;font-size:11px;">◐</span> تطابق نسبی/بخشی · <span class="fp-cell fp-0" style="inline-size:20px;block-size:18px;font-size:11px;">·</span> عدم حضور در آن کیس</p>
          </div>
        </div>
        <div class="fp-matrix-wrap">
          <table class="fp-table">
            <caption class="visually-hidden">ماتریس اثرانگشت ۱۰ بعدی مقایسه بالینی قلی با ۲۰ مطالعه منتشرشده</caption>
            <thead>
              <tr>
                <th scope="col" class="sticky-col">کیس / مطالعه بالینی</th>
                <th scope="col">حجم نمونه</th>
                <th scope="col">تشابه وزن‌دار</th>
                ${dims.map((d) => `<th scope="col" title="${esc(d.qoli_val)}">${esc(d.short_fa)}</th>`).join("")}
                <th scope="col" class="no-print">مقایسه</th>
              </tr>
            </thead>
            <tbody>
              <tr class="qoli-baseline-row">
                <td class="sticky-col">🐾 <strong>قلی (تیله) — پرونده مرجع</strong><div style="font-size:10.8px;color:var(--primary);font-weight:700;">نر ۷٫۵ ماهه · ۳٫۲۵ kg · گیلان</div></td>
                <td class="num">۱ (مرجع)</td>
                <td class="num"><span class="chip chip-primary">100%</span></td>
                ${dims.map((d) => `<td title="${esc(d.qoli_val)}"><span class="fp-cell fp-2">●</span></td>`).join("")}
                <td class="no-print">—</td>
              </tr>
              ${filtered.map((c) => {
                const cat = catMap.get(c.category_id);
                const fp = c.fingerprint || [];
                const wScore = computeWeightedFingerprintScore(fp, dims) ?? c.match_pct;
                const pinned = state.pinnedCaseIds.includes(c.id);
                return `<tr>
                  <td class="sticky-col">
                    <div style="font-weight:700;color:var(--text);line-height:1.4;">${esc(c.title_fa.slice(0, 58))}${c.title_fa.length > 58 ? "…" : ""}</div>
                    <div style="font-size:10.5px;color:${esc(cat?.color || "var(--text-soft)")};font-weight:700;">${esc(cat?.short_fa || "")} · ${esc(c.study_type_fa || "")}</div>
                  </td>
                  <td class="num"><strong>n=${c.sample_n || 1}</strong></td>
                  <td class="num"><strong>${c.match_pct}%</strong><div style="font-size:10px;color:var(--text-soft);">بُعدی: ${wScore}%</div></td>
                  ${dims.map((_, idx) => {
                    const v = fp[idx] ?? 0;
                    const sym = v === 2 ? "●" : v === 1 ? "◐" : "·";
                    return `<td><span class="fp-cell fp-${v}">${sym}</span></td>`;
                  }).join("")}
                  <td class="no-print">
                    <button class="btn btn-xs ${pinned ? "btn-primary" : ""}" type="button" data-pin-case="${esc(c.id)}" title="افزودن یا حذف از میز مقایسه شانه‌به‌شانه">
                      ${pinned ? "📌 فعال" : "+ پین"}
                    </button>
                  </td>
                </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>` : ""}

      <!-- VIEW 3: Side-by-Side Pin & Compare Workbench vs Qoli -->
      ${showCompare ? `
      <div class="card section-gap" id="compare-bench-card">
        <div class="card-header">
          <div>
            <h2 class="card-title">⚖️ لایه ۳: میز مقایسه مستقیم شانه‌به‌شانه — «قلی» در برابر کیس‌های منتخب (${pinnedCases.length}/3)</h2>
            <p class="card-sub">تا ۳ مطالعه را از ماتریس بالا یا کارت‌های پایین «📌 پین» کنید تا تمام ابعاد تشخیصی و درمانی آن‌ها ستون‌به‌ستون کنار قلی قرار بگیرد.</p>
          </div>
          <button class="btn btn-xs no-print" type="button" id="btn-reset-pins">بازنشانی به ۳ کیس مکمل پیش‌فرض</button>
        </div>

        ${pinnedCases.length ? `
        <div class="table-wrap">
          <table class="compare-table">
            <thead>
              <tr>
                <th scope="col" style="width:150px;">محور قیاس</th>
                <th scope="col" class="qoli-col" style="min-width:230px;">🐾 قلی (تیله) — وضعیت فعلی</th>
                ${pinnedCases.map((c) => {
                  const cat = catMap.get(c.category_id);
                  return `<th scope="col" style="min-width:230px;">
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px;">
                      <span class="chip" style="border-color:${esc(cat?.color || "")};">${esc(cat?.short_fa || "")} (${c.match_pct}%)</span>
                      <button class="btn btn-xs btn-danger no-print" type="button" data-pin-case="${esc(c.id)}" aria-label="برداشتن از میز مقایسه">✕</button>
                    </div>
                    <div style="margin-top:5px;white-space:normal;line-height:1.4;">${esc(c.title_fa)}</div>
                  </th>`;
                }).join("")}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">سن، جنس و زیستگاه</th>
                <td class="qoli-col"><strong>نر ۷٫۵ ماهه DSH (۳٫۲۵ kg)</strong> — امدادی فومن گیلان، کاملاً خانگی از تیرماه</td>
                ${pinnedCases.map((c) => `<td>${esc(c.signalment)} <span class="chip num">n=${c.sample_n || 1}</span></td>`).join("")}
              </tr>
              <tr>
                <th scope="row">شباهت کلیدی با قلی</th>
                <td class="qoli-col">ندول منتشر ۵ماهه ریه + رشد +۸۰٫۶٪ + قطع سرفه با فنبندازول/داکسی + اپیزود حاد دست جلو ← خشکی پای عقب + ادرار کف‌دار</td>
                ${pinnedCases.map((c) => `<td>${esc((c.similarities_fa || [])[0] || "")}</td>`).join("")}
              </tr>
              <tr>
                <th scope="row">تفاوت کلیدی با قلی</th>
                <td class="qoli-col">خط مبنای قیاس (Alb=3.5، A:G=0.81، بدون افیوژن، بدون دریافت اسپات‌آن کرم ریه)</td>
                ${pinnedCases.map((c) => `<td>${esc((c.differences_fa || [])[0] || "—")}</td>`).join("")}
              </tr>
              <tr>
                <th scope="row">آزمایش تعیین‌کننده</th>
                <td class="qoli-col"><strong>برنامه ویزیت پیش‌رو:</strong> بائرمن ۳ روزه + UA/UPC/SBP + SpO2 + عکس ساده پنجه + CBC کنترلی</td>
                ${pinnedCases.map((c) => `<td>${esc(c.diagnostics_fa || "")}</td>`).join("")}
              </tr>
              <tr>
                <th scope="row">پروتکل دارویی موفق</th>
                <td class="qoli-col">در انتظار تایید دامپزشک معالج در ویزیت پیش‌رو (منع مطلق NSAID و مروپنم تجربی)</td>
                ${pinnedCases.map((c) => `<td><strong>${esc(c.protocol?.drugs || "")}</strong><div style="font-size:11.5px;color:var(--text-soft);margin-top:3px;">مدت: ${esc(c.protocol?.duration || "")}</div></td>`).join("")}
              </tr>
              <tr>
                <th scope="row">سیر زمانی بهبودی</th>
                <td class="qoli-col">ورم دست جلو فروکش کرده؛ سرفه قطع است؛ پایش تب، پای عقب و ریه در جریان</td>
                ${pinnedCases.map((c) => `<td>${outcomeChip(c.outcome, c.outcome_label_fa)}<div style="margin-top:4px;font-size:12px;">${esc(c.recovery_course_fa || "")}</div></td>`).join("")}
              </tr>
              <tr>
                <th scope="row">کاربرد مستقیم</th>
                <td class="qoli-col"><strong>هدف:</strong> تبدیل ابهام چندارگانی به تصمیم قطعی بدون بیهوشی</td>
                ${pinnedCases.map((c) => `<td style="font-weight:700;color:var(--primary);">${esc(c.takeaway_for_qoli_fa || "")}</td>`).join("")}
              </tr>
            </tbody>
          </table>
        </div>` : `<p style="color:var(--text-soft);">هیچ کیسی پین نشده است؛ روی دکمه «📌 پین» کنار هر کیس کلیک کنید.</p>`}
      </div>` : ""}

      <!-- VIEW 4: Detailed Case Cards with Visual Recovery Timeline Strip -->
      ${showCards ? `
      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h2 class="card-title">🔬 لایه ۴: کارت‌های تفصیلی پروتکل و سیر درمان (${filtered.length} از ${totalCases} مطالعه)</h2>
            <p class="card-sub">هر کارت مجهز به نوار زمانی بهبود بالینی/رادیوگرافیک، حجم نمونه، دکمه مقایسه مستقیم با قلی و لینک اصل مقاله در PubMed/PMC است.</p>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;" class="no-print">
            <button class="btn btn-sm" id="btn-expand-all-cases" type="button">باز کردن همه</button>
            <button class="btn btn-sm" id="btn-collapse-all-cases" type="button">بستن همه</button>
            <button class="btn btn-primary btn-sm" id="btn-add-case" type="button">+ افزودن کیس مشابه</button>
          </div>
        </div>

        <div class="case-toolbar">
          <div class="filter-row">
            <button class="filter-pill ${state.caseCatFilter === "all" ? "active" : ""}" type="button" data-case-cat="all">همه دسته‌ها (${totalCases})</button>
            ${categories.map((cat) => {
              const cnt = cases.filter((c) => c.category_id === cat.id).length;
              return `<button class="filter-pill ${state.caseCatFilter === cat.id ? "active" : ""}" type="button" data-case-cat="${esc(cat.id)}">${esc(cat.short_fa)} (${cnt})</button>`;
            }).join("")}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <label for="sel-case-outcome" class="visually-hidden">فیلتر بر اساس نتیجه نهایی</label>
            <select class="input" id="sel-case-outcome" style="width:auto;min-width:155px;">
              <option value="all" ${state.caseOutcomeFilter === "all" ? "selected" : ""}>همه نتایج</option>
              <option value="cured" ${state.caseOutcomeFilter === "cured" ? "selected" : ""}>✅ بهبود کامل</option>
              <option value="controlled" ${state.caseOutcomeFilter === "controlled" ? "selected" : ""}>🩺 قابل کنترل</option>
              <option value="fatal_lesson" ${state.caseOutcomeFilter === "fatal_lesson" ? "selected" : ""}>⚠️ درس عبرت</option>
            </select>
            <label for="inp-case-search" class="visually-hidden">جستجو در کیس‌های مشابه</label>
            <input class="input case-search" id="inp-case-search" type="search" value="${esc(state.caseSearch)}" placeholder="جستجو در نام دارو، علائم، گونه...">
          </div>
        </div>

        ${filtered.length ? filtered.map((c) => {
          const cat = catMap.get(c.category_id);
          const isOpen = state.openCaseIds.has(c.id);
          const pinned = state.pinnedCaseIds.includes(c.id);
          return `<article class="case-card ${isOpen ? "open" : ""}" style="border-inline-start-color:${esc(cat?.color || "var(--primary)")};" data-case-id="${esc(c.id)}">
            <button class="case-card-head" type="button" data-toggle-case="${esc(c.id)}" aria-expanded="${isOpen}">
              <div style="min-width:0;flex:1;">
                <div class="case-card-title">${esc(c.title_fa)}</div>
                <div class="case-card-cite">${esc(c.citation)} · ${esc(c.signalment)}</div>
              </div>
              <div class="case-badges">
                <span class="chip" style="border-color:${esc(cat?.color || "var(--border)")};">${esc(cat?.short_fa || c.category_id)}</span>
                <span class="chip num">n=${c.sample_n || 1}</span>
                <span class="chip chip-primary num">تطابق ${esc(c.match_pct)}%</span>
                ${outcomeChip(c.outcome, c.outcome_label_fa)}
                <span style="font-size:15px;color:var(--text-soft);" aria-hidden="true">${isOpen ? "▴" : "▾"}</span>
              </div>
            </button>
            <div class="case-recovery-strip">
              <span><strong>نوع مطالعه:</strong> ${esc(c.study_type_fa || "گزارش بالینی")}</span>
              ${c.recovery_days_clinical ? `<span>⏱ <strong>پاسخ بالینی اولیه:</strong> ~روز ${c.recovery_days_clinical}</span>` : ""}
              ${c.recovery_weeks_xray ? `<span>🩻 <strong>پاکسازی رادیوگرافیک:</strong> ~هفته ${c.recovery_weeks_xray}</span>` : ""}
              <button class="btn btn-xs ${pinned ? "btn-primary" : ""} no-print" style="margin-inline-start:auto;" type="button" data-pin-case="${esc(c.id)}">
                ${pinned ? "📌 در میز مقایسه" : "📌 مقایسه با قلی"}
              </button>
            </div>
            <div class="case-card-body">
              <div class="grid-2">
                <div class="case-layer sim" style="margin-top:0;">
                  <h4>✅ شباهت‌ها با پرونده قلی</h4>
                  <ul>${(c.similarities_fa || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
                </div>
                <div class="case-layer diff" style="margin-top:0;">
                  <h4>⚖️ تفاوت‌ها با پرونده قلی</h4>
                  <ul>${(c.differences_fa || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
                </div>
              </div>

              <div class="case-layer">
                <h4>🧪 روند تشخیصی انجام‌شده</h4>
                <div style="color:var(--text-muted);">${esc(c.diagnostics_fa || "")}</div>
              </div>

              <div class="case-layer proto">
                <h4>💊 پروتکل دقیق درمانی مستند در مقاله (صرفاً جهت بررسی دامپزشک معالج)</h4>
                <div class="proto-grid">
                  <div class="proto-kv"><strong>دارو و دوز دقیق</strong>${esc(c.protocol?.drugs || "")}</div>
                  <div class="proto-kv"><strong>مدت زمان درمان</strong>${esc(c.protocol?.duration || "")}</div>
                  <div class="proto-kv"><strong>پایش و پیگیری</strong>${esc(c.protocol?.monitoring || "")}</div>
                  <div class="proto-kv" style="border-color:color-mix(in srgb, var(--rose) 35%, transparent);"><strong style="color:var(--rose);">⚠️ هشدار کلیدی</strong>${esc(c.protocol?.caution || "")}</div>
                </div>
              </div>

              <div class="case-layer">
                <h4>📈 سیر بهبودی و پیش‌آگهی واقعی</h4>
                <div style="color:var(--text-muted);"><strong>پیش‌آگهی:</strong> ${esc(c.prognosis_fa || "")}</div>
                <div style="color:var(--text-muted);margin-top:4px;"><strong>نتیجه واقعی:</strong> ${esc(c.recovery_course_fa || "")}</div>
              </div>

              <div class="case-layer takeaway">
                <h4>🎯 کاربرد مستقیم این مطالعه برای نجات و تصمیم‌گیری قلی</h4>
                <div style="color:var(--text);font-weight:600;">${esc(c.takeaway_for_qoli_fa || "")}</div>
              </div>

              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:12px;">
                <a class="btn btn-soft btn-sm" href="${esc(safeUrl(c.url))}" target="_blank" rel="noopener noreferrer">🔗 مطالعه اصل مقاله در PubMed / PMC ↗</a>
                <button class="btn btn-xs btn-danger no-print" data-del-case="${esc(c.id)}" type="button">حذف کیس</button>
              </div>
            </div>
          </article>`;
        }).join("") : `<div style="padding:18px;text-align:center;color:var(--text-soft);">مطالعه‌ای با این فیلتر پیدا نشد.</div>`}
      </div>` : ""}

      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h2 class="card-title">📋 جدول مرجع مقایسه پروتکل‌های خط اول شواهد‌محور (۶ دسته تشخیصی)</h2>
            <p class="card-sub">برای مرور سریع همراه با دامپزشک معالج در ویزیت دامپزشکی — تنظیم دوز نهایی صرفاً بر عهده دامپزشک است.</p>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">دسته تشخیصی</th>
                <th scope="col">پروتکل خط اول شواهد‌محور</th>
                <th scope="col">مدت درمان</th>
                <th scope="col">زمان انتظار پاسخ</th>
                <th scope="col">هشدار حیاتی اختصاصی قلی</th>
              </tr>
            </thead>
            <tbody>
              ${(sc.protocol_matrix || []).map((row) => `
                <tr>
                  <td><strong>${esc(row.category)}</strong></td>
                  <td>${esc(row.first_line)}</td>
                  <td style="white-space:nowrap;">${esc(row.duration)}</td>
                  <td>${esc(row.expected_response)}</td>
                  <td style="color:var(--rose);font-weight:600;">${esc(row.warning)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    // Bind events
    container.querySelectorAll("[data-case-view]").forEach((btn) => {
      btn.onclick = () => {
        state.caseViewMode = btn.dataset.caseView;
        renderSimilarCases();
      };
    });

    container.querySelectorAll("[data-pick-cat], [data-case-cat]").forEach((el) => {
      el.onclick = () => {
        const val = el.dataset.pickCat || el.dataset.caseCat;
        state.caseCatFilter = (el.dataset.pickCat && state.caseCatFilter === val) ? "all" : val;
        renderSimilarCases();
      };
    });
    const clr = document.getElementById("btn-clear-cat-filter");
    if (clr) clr.onclick = () => { state.caseCatFilter = "all"; renderSimilarCases(); };

    container.querySelectorAll("[data-quad-case]").forEach((g) => {
      g.onclick = () => {
        state.selectedQuadrantCaseId = g.dataset.quadCase;
        renderSimilarCases();
      };
    });

    container.querySelectorAll("[data-pin-case]").forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const id = btn.dataset.pinCase;
        if (state.pinnedCaseIds.includes(id)) {
          state.pinnedCaseIds = state.pinnedCaseIds.filter((x) => x !== id);
          toast("از میز مقایسه برداشته شد.");
        } else {
          if (state.pinnedCaseIds.length >= 3) state.pinnedCaseIds.shift();
          state.pinnedCaseIds.push(id);
          toast("📌 به میز مقایسه مستقیم با قلی اضافه شد.");
        }
        renderSimilarCases();
      };
    });

    const resetPinsBtn = document.getElementById("btn-reset-pins");
    if (resetPinsBtn) {
      resetPinsBtn.onclick = () => {
        state.pinnedCaseIds = ["case_lw_4", "case_lw_1", "case_impa_1"].filter((id) => cases.some((c) => c.id === id));
        renderSimilarCases();
      };
    }

    const outSel = document.getElementById("sel-case-outcome");
    if (outSel) {
      outSel.onchange = (e) => {
        state.caseOutcomeFilter = e.target.value;
        renderSimilarCases();
      };
    }
    const searchEl = document.getElementById("inp-case-search");
    if (searchEl) {
      searchEl.oninput = (e) => {
        state.caseSearch = e.target.value;
        const pos = e.target.selectionStart;
        renderSimilarCases();
        const refreshed = document.getElementById("inp-case-search");
        if (refreshed) {
          refreshed.focus();
          try { refreshed.setSelectionRange(pos, pos); } catch (_) {}
        }
      };
    }

    container.querySelectorAll("[data-toggle-case]").forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.toggleCase;
        if (state.openCaseIds.has(id)) state.openCaseIds.delete(id);
        else state.openCaseIds.add(id);
        const open = state.openCaseIds.has(id);
        btn.closest(".case-card").classList.toggle("open", open);
        btn.setAttribute("aria-expanded", String(open));
        const arrow = btn.querySelector(".case-badges span:last-child");
        if (arrow) arrow.textContent = open ? "▴" : "▾";
      };
    });

    const expAll = document.getElementById("btn-expand-all-cases");
    if (expAll) expAll.onclick = () => { filtered.forEach((c) => state.openCaseIds.add(c.id)); renderSimilarCases(); };
    const colAll = document.getElementById("btn-collapse-all-cases");
    if (colAll) colAll.onclick = () => { state.openCaseIds.clear(); renderSimilarCases(); };
    const addCaseBtn = document.getElementById("btn-add-case");
    if (addCaseBtn) addCaseBtn.onclick = () => openAddCaseModal();

    container.querySelectorAll("[data-del-case]").forEach((btn) => {
      btn.onclick = async () => {
        if (!confirm("این کیس از بانک کیس‌های مشابه حذف شود؟")) return;
        D().similar_cases.cases = D().similar_cases.cases.filter((c) => c.id !== btn.dataset.delCase);
        await dbm.commitLocal("case_deleted");
        renderHeader();
        renderSimilarCases();
        toast("کیس حذف شد.");
      };
    });
  }

  /* ==================== TAB 4: ANALYSIS, ROADMAP & UPGRADED STUDIES WORKSTATION ==================== */
  function renderDiffSection(title, sub, listKey, palette) {
    const items = D()[listKey] || [];
    const cards = items.map((it, i) => `
      <div class="diff-card" data-diff-card="${esc(it.id)}">
        <div class="diff-head">
          <div style="display:flex;align-items:center;gap:8px;min-width:0;">
            <span style="width:10px;height:10px;border-radius:999px;background:${palette[i % palette.length]};flex-shrink:0;"></span>
            <span class="diff-name">${i + 1}. ${esc(it.name_fa)}</span>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <span class="diff-pct num">${esc(it.probability_pct)}%</span>
            <button class="btn btn-xs no-print" type="button" data-edit-diff="${listKey}:${esc(it.id)}">ویرایش</button>
          </div>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, +it.probability_pct || 0)}%;background:${palette[i % palette.length]};"></div></div>
        <div class="diff-body">
          <div><strong>شواهد موافق:</strong><ul>${(it.evidence_for_fa || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
          <div style="margin-top:6px;"><strong>شواهد مخالف:</strong><ul>${(it.evidence_against_fa || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
          <div style="margin-top:6px;"><strong>تست تاییدکننده:</strong> ${esc(it.confirming_test_fa || "")}</div>
          <div style="margin-top:4px;font-size:11.5px;color:var(--text-soft);">منبع: ${esc(it.source_ref || "")}</div>
          <button class="btn btn-xs btn-danger no-print" type="button" style="margin-top:8px;" data-del-diff="${listKey}:${esc(it.id)}">حذف این تشخیص</button>
        </div>
      </div>
    `).join("");

    return `<div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${title}</h2>
          <p class="card-sub">${sub}</p>
        </div>
        <button class="btn btn-soft btn-sm no-print" type="button" data-add-diff="${listKey}">+ افزودن</button>
      </div>
      <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-bottom:8px;">
        ${buildDonutSVG(items, palette)}
        <div style="flex:1;min-width:180px;font-size:12px;color:var(--text-muted);display:flex;flex-direction:column;gap:5px;">
          ${items.map((it, i) => `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <span style="display:flex;align-items:center;gap:6px;"><span style="width:9px;height:9px;border-radius:3px;background:${palette[i % palette.length]};flex-shrink:0;"></span>${esc(it.name_fa.split("(")[0].trim())}</span>
            <strong class="num">${esc(it.probability_pct)}%</strong>
          </div>`).join("")}
        </div>
      </div>
      ${cards}
    </div>`;
  }

  function renderAnalysis() {
    const db = D();
    const allSteps = (db.roadmap_phases || []).flatMap((p) => p.steps || []);
    const doneSteps = allSteps.filter((s) => s.done).length;
    const pctDone = allSteps.length ? Math.round((doneSteps / allSteps.length) * 100) : 0;

    const refs = db.references || [];
    const pillarLabels = {
      lungworm: "🪱 کرم‌های ریوی گربه",
      mycosis: "🍄 قارچ عمقی و مایکوباکتریا",
      paw_impa: "🐾 حساسیت بتالاکتام، IMPA و HO",
      hematology: "🩸 هماتولوژی، HCT و Band",
      iscaid_bal: "🛡️ گایدلاین آنتی‌بیوتیک و مسکن",
      renal_proteinuria: "🧪 کلیه، UPC، کاکسین و ICGN",
      case_study: "🔬 کارآزمایی‌ها و کیس‌های همتا",
      fip_systemic: "🌡️ تب، FIP خشک و AGP"
    };
    const tierMeta = [
      { id: "guideline", lbl: "سطح ۱: گایدلاین‌ها و اجماع جهانی", sub: "ESCCAP 2026, ISFM/AAFP 2024, iCatCare 2026, ABCD, IRIS", badgeCls: "chip-emerald" },
      { id: "rct", lbl: "سطح ۲: کارآزمایی‌های کنترل‌شده (RCT)", sub: "Profender RCT، Advocate، GS-441524 42d LMU", badgeCls: "chip-blue" },
      { id: "cohort", lbl: "سطح ۳: مطالعات کوهورت و ROC بالینی", sub: "ICGN n=68، UPCR n=140، Pyrexia n=106، HCT n=74", badgeCls: "chip-amber" },
      { id: "case", lbl: "سطح ۴: کیس‌های همتا و مرور تخصصی", sub: "بچه‌گربه‌های هم‌سن و اپیدمیولوژی ایران", badgeCls: "chip-purple" }
    ];

    const pillars = [...new Set(refs.map((r) => r.pillar_id))];
    const rq = (state.refSearch || "").trim().toLowerCase();
    const filteredRefs = refs
      .filter((r) => state.refFilter === "all" || r.pillar_id === state.refFilter)
      .filter((r) => {
        if (state.refTierFilter === "all") return true;
        const t = r.tier || "review";
        if (state.refTierFilter === "case") return t === "case" || t === "review";
        return t === state.refTierFilter;
      })
      .filter((r) => {
        if (!rq) return true;
        return `${r.title} ${r.publisher} ${r.year} ${r.ebm_grade} ${r.note_fa || ""} ${r.pillar_title || ""}`.toLowerCase().includes(rq);
      });

    document.getElementById("tab-analysis").innerHTML = `
      <div class="grid-2">
        ${renderDiffSection("🫁 احتمالات بیماری مزمن ۵ ماهه ریه", "کالیبره‌شده با ممیزی فارماکوکینتیک Rx1–Rx4 و منحنی رشد +۸۰٫۶٪", "lung_differentials", ["#0d6e66", "#b45309", "#1d4ed8", "#0369a1", "#64748b"])}
        ${renderDiffSection("🐾 احتمالات اپیزود حاد پنجه‌ها، پای عقب و ادرار", "واکنش کمپلکس ایمنی نوع ۳ در برابر کاکسین/کم‌آبی و درگیری استخوانی", "paw_differentials", ["#be123c", "#047857", "#b45309", "#64748b"])}
      </div>

      <!-- UPGRADED STUDIES & EBVM PYRAMID WORKSTATION -->
      <div class="card section-gap" id="studies-library-card">
        <div class="card-header">
          <div>
            <h2 class="card-title">📚 کاوشگر مطالعات علمی و هرم شواهد پزشکی (EBVM — ${refs.length} منبع مستند)</h2>
            <p class="card-sub">هر منبع بر اساس سطح شواهد بالینی، محور بیماری قلی و «چکیده کاربردی مستقیم فارسی» طبقه‌بندی شده است تا هم مالک و هم دامپزشک در چند ثانیه به سند اصلی برسند.</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;" class="no-print">
            ${(state.refFilter !== "all" || state.refTierFilter !== "all" || state.refSearch) ? `<button class="btn btn-sm" id="btn-reset-ref-filters" type="button">✕ نمایش همه (${refs.length})</button>` : ""}
            <button class="btn btn-soft btn-sm" id="btn-add-ref" type="button">+ افزودن منبع علمی</button>
          </div>
        </div>

        <!-- 4-Tier EBVM Pyramid Filter Cards -->
        <div class="ebvm-tier-grid no-print">
          ${tierMeta.map((tm) => {
            const cnt = refs.filter((r) => tm.id === "case" ? ((r.tier || "review") === "case" || (r.tier || "review") === "review") : r.tier === tm.id).length;
            const active = state.refTierFilter === tm.id;
            return `<button class="ebvm-tier-btn ${active ? "active" : ""}" type="button" data-ref-tier="${tm.id}">
              <span class="ebvm-tier-num num">${cnt} منبع</span>
              <span class="ebvm-tier-lbl">${esc(tm.lbl)}</span>
              <span class="ebvm-tier-sub">${esc(tm.sub)}</span>
            </button>`;
          }).join("")}
        </div>

        <div class="case-toolbar" style="margin-bottom:12px;">
          <div class="filter-row">
            <button class="filter-pill ${state.refFilter === "all" ? "active" : ""}" type="button" data-ref-filter="all">همه محورها (${refs.length})</button>
            ${pillars.map((pid) => {
              const cnt = refs.filter((r) => r.pillar_id === pid).length;
              return `<button class="filter-pill ${state.refFilter === pid ? "active" : ""}" type="button" data-ref-filter="${esc(pid)}">${esc(pillarLabels[pid] || pid)} (${cnt})</button>`;
            }).join("")}
          </div>
          <div style="min-width:240px;flex:1 1 240px;max-width:340px;">
            <label for="inp-ref-search" class="visually-hidden">جستجو در کتابخانه مطالعات علمی</label>
            <input class="input" id="inp-ref-search" type="search" value="${esc(state.refSearch)}" placeholder="جستجو در عنوان مقاله، دارو، سال، PMC...">
          </div>
        </div>

        <div style="font-size:12px;color:var(--text-soft);margin-bottom:10px;">
          در حال نمایش <strong class="num">${filteredRefs.length}</strong> منبع از <strong class="num">${refs.length}</strong> مطالعه داوری‌شده
        </div>

        <div class="ref-grid">
          ${filteredRefs.map((r) => {
            const t = r.tier || "review";
            const tBadge = t === "guideline" ? ["گایدلاین مرجع", "chip-emerald"]
              : t === "rct" ? ["کارآزمایی کنترل‌شده", "chip-blue"]
              : t === "cohort" ? ["مطالعه کوهورت", "chip-amber"]
              : ["کیس / مرور تخصصی", "chip-purple"];
            return `
              <article class="ref-card tier-${esc(t)}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                  <div style="display:flex;gap:5px;flex-wrap:wrap;">
                    <span class="chip ${tBadge[1]}">${tBadge[0]}</span>
                    <span class="chip">${esc(r.pillar_short_fa || pillarLabels[r.pillar_id] || r.pillar_id)}</span>
                    ${r.sample_fa ? `<span class="chip num">${esc(r.sample_fa)}</span>` : ""}
                  </div>
                  <button class="btn btn-xs btn-danger no-print" type="button" data-del-ref="${esc(r.id)}" aria-label="حذف منبع">×</button>
                </div>
                <a class="ref-title" href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener noreferrer" lang="en">${esc(r.title)} ↗</a>
                ${r.note_fa ? `<div class="ref-note-fa"><strong>کاربرد برای قلی:</strong> ${esc(r.note_fa)}</div>` : ""}
                <div class="ref-meta">
                  <span>${esc(r.publisher)} (${esc(r.year)})</span>
                  <button class="btn btn-xs no-print" type="button" data-copy-ref="${esc(r.title)} — ${esc(r.url)}">📋 کپی ارجاع</button>
                </div>
              </article>
            `;
          }).join("")}
        </div>
      </div>

      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h2 class="card-title">🚨 هشدارهای حیاتی ایمنی و داروشناسی (ممیزی‌شده در نسخه ۳٫۰)</h2>
            <p class="card-sub">شامل منع مضاعف NSAID، پرهیز از مروپنم تجربی، پیشگیری از تنگی مری داکسی‌سیکلین و بهداشت نمونه‌گیری بائرمن</p>
          </div>
          <button class="btn btn-soft btn-sm no-print" id="btn-add-warn" type="button">+ افزودن هشدار</button>
        </div>
        <div class="warn-grid">
          ${(db.safety_warnings || []).map((w) => `
            <div class="warn-card ${esc(w.severity || "high")}">
              <div style="display:flex;justify-content:space-between;gap:6px;">
                <h4>${esc(w.title)}</h4>
                <button class="btn btn-xs btn-danger no-print" type="button" data-del-warn="${esc(w.id)}" aria-label="حذف هشدار">×</button>
              </div>
              <p>${esc(w.text)}</p>
            </div>
          `).join("")}
        </div>
      </div>

      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h2 class="card-title">🧭 خط درمانی مرحله‌ای و چک‌لیست تعاملی (فاز ۰ تا ۳)</h2>
            <p class="card-sub">تیک زدن هر مورد مستقیماً در دیتابیس ذخیره می‌شود.</p>
          </div>
          <span class="chip chip-emerald num">${doneSteps} از ${allSteps.length} اقدام تکمیل شده (${pctDone}%)</span>
        </div>
        <div class="progress-track" style="height:12px;margin-bottom:14px;">
          <div class="progress-fill" style="width:${pctDone}%;background:var(--emerald);"></div>
        </div>
        <div class="chart-box">${buildRoadmapFlowSVG()}</div>

        ${(db.roadmap_phases || []).map((ph) => `
          <div class="phase-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <div>
                <strong style="font-size:14px;">${esc(ph.title_fa)}</strong>
                <span class="chip" style="margin-right:6px;">${esc(ph.timeframe_fa)}</span>
              </div>
              <button class="btn btn-xs btn-soft no-print" type="button" data-add-step="${esc(ph.phase)}">+ افزودن اقدام</button>
            </div>
            ${(ph.steps || []).map((st) => `
              <div class="check-item ${st.done ? "done" : ""}">
                <input type="checkbox" id="chk_${esc(st.id)}" data-toggle-step="${esc(ph.phase)}:${esc(st.id)}" ${st.done ? "checked" : ""}>
                <div style="flex:1;min-width:0;">
                  <label for="chk_${esc(st.id)}" class="check-title" style="cursor:pointer;display:block;">${esc(st.label_fa)}</label>
                  <div class="check-meta">${esc(st.rationale_fa || "")}</div>
                  ${st.safety_note_fa ? `<div class="check-safe">⚠️ ${esc(st.safety_note_fa)}</div>` : ""}
                </div>
                <button class="btn btn-xs btn-danger no-print" type="button" data-del-step="${esc(ph.phase)}:${esc(st.id)}" aria-label="حذف گام">×</button>
              </div>
            `).join("")}
          </div>
        `).join("")}
      </div>

      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h2 class="card-title">📝 یادداشت‌های بالینی و نظرات دامپزشکان</h2>
            <p class="card-sub">ثبت نظر دامپزشک معتمد، سوالات ویزیت یا تغییرات جدید.</p>
          </div>
          <button class="btn btn-primary btn-sm no-print" id="btn-add-note" type="button">+ افزودن یادداشت</button>
        </div>
        ${(db.clinical_notes || []).map((n) => `
          <div class="tl-section think" style="margin-top:8px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <strong>${esc(n.author)} · <span style="color:var(--text-soft);font-weight:500;">${esc(n.date)}</span></strong>
              <div style="display:flex;gap:6px;" class="no-print">
                <button class="btn btn-xs" type="button" data-edit-note="${esc(n.id)}">ویرایش</button>
                <button class="btn btn-xs btn-danger" type="button" data-del-note="${esc(n.id)}">حذف</button>
              </div>
            </div>
            <p style="margin:6px 0 0;font-size:13px;color:var(--text-muted);white-space:pre-wrap;">${esc(n.text)}</p>
          </div>
        `).join("")}
      </div>
    `;

    // Bind events
    document.querySelectorAll(".diff-card .diff-head").forEach((h) => {
      h.onclick = (e) => {
        if (e.target.closest("[data-edit-diff]")) return;
        h.closest(".diff-card").classList.toggle("open");
      };
    });
    document.querySelectorAll("[data-add-diff]").forEach((b) => {
      b.onclick = () => openDiffModal(b.dataset.addDiff, null);
    });
    document.querySelectorAll("[data-edit-diff]").forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        const [k, id] = b.dataset.editDiff.split(":");
        openDiffModal(k, db[k].find((x) => x.id === id));
      };
    });
    document.querySelectorAll("[data-del-diff]").forEach((b) => {
      b.onclick = async () => {
        const [k, id] = b.dataset.delDiff.split(":");
        db[k] = db[k].filter((x) => x.id !== id);
        await dbm.commitLocal("diff_deleted");
        renderAnalysis();
      };
    });

    document.querySelectorAll("[data-ref-tier]").forEach((btn) => {
      btn.onclick = () => {
        const t = btn.dataset.refTier;
        state.refTierFilter = state.refTierFilter === t ? "all" : t;
        renderAnalysis();
      };
    });
    document.querySelectorAll("[data-ref-filter]").forEach((b) => {
      b.onclick = () => { state.refFilter = b.dataset.refFilter; renderAnalysis(); };
    });
    const refSearchEl = document.getElementById("inp-ref-search");
    if (refSearchEl) {
      refSearchEl.oninput = (e) => {
        state.refSearch = e.target.value;
        const pos = e.target.selectionStart;
        renderAnalysis();
        const r = document.getElementById("inp-ref-search");
        if (r) {
          r.focus();
          try { r.setSelectionRange(pos, pos); } catch (_) {}
        }
      };
    }
    const rstRefs = document.getElementById("btn-reset-ref-filters");
    if (rstRefs) {
      rstRefs.onclick = () => {
        state.refFilter = "all";
        state.refTierFilter = "all";
        state.refSearch = "";
        renderAnalysis();
      };
    }
    document.querySelectorAll("[data-copy-ref]").forEach((btn) => {
      btn.onclick = async () => {
        try {
          await navigator.clipboard.writeText(btn.dataset.copyRef);
          toast("📋 ارجاع علمی کپی شد.");
        } catch (_) {
          toast("کپی خودکار در این مرورگر مجاز نبود.");
        }
      };
    });

    document.getElementById("btn-add-ref").onclick = () => {
      openFormModal("افزودن منبع علمی جدید", [
        { name: "title", label: "عنوان مقاله / گایدلاین", required: true, full: true },
        { name: "publisher", label: "ناشر / ژورنال", required: true },
        { name: "year", label: "سال", value: "2026" },
        { name: "pillar_id", label: "محور بالینی", type: "select", value: "lungworm", options: Object.entries(pillarLabels).map(([v, l]) => ({ value: v, label: l })) },
        { name: "tier", label: "سطح هرم شواهد", type: "select", value: "cohort", options: [
          { value: "guideline", label: "گایدلاین / اجماع جهانی" },
          { value: "rct", label: "کارآزمایی کنترل‌شده (RCT)" },
          { value: "cohort", label: "مطالعه کوهورت / ROC" },
          { value: "case", label: "گزارش کیس / مرور تخصصی" }
        ]},
        { name: "note_fa", label: "چکیده کاربردی برای پرونده قلی", type: "textarea", full: true },
        { name: "url", label: "لینک معتبر (https://...)", ltr: true, required: true, full: true }
      ], async (fd) => {
        db.references.unshift({ id: uid("ref"), ebm_grade: "Peer-Reviewed", ...fd });
        await dbm.commitLocal("ref_added");
        renderHeader();
        renderAnalysis();
        toast("منبع علمی جدید ثبت شد.");
      });
    };
    document.querySelectorAll("[data-del-ref]").forEach((b) => {
      b.onclick = async () => {
        db.references = db.references.filter((x) => x.id !== b.dataset.delRef);
        await dbm.commitLocal("ref_deleted");
        renderHeader();
        renderAnalysis();
      };
    });

    document.getElementById("btn-add-warn").onclick = () => {
      openFormModal("افزودن هشدار ایمنی", [
        { name: "title", label: "عنوان هشدار", required: true, full: true },
        { name: "severity", label: "سطح اهمیت", type: "select", value: "high", options: [{ value: "critical", label: "بحرانی (قرمز)" }, { value: "high", label: "مهم (نارنجی)" }, { value: "info", label: "اطلاعاتی (آبی)" }] },
        { name: "text", label: "متن هشدار", type: "textarea", required: true, full: true }
      ], async (fd) => {
        db.safety_warnings.push({ id: uid("warn"), ...fd });
        await dbm.commitLocal("warn_added");
        renderAnalysis();
      });
    };
    document.querySelectorAll("[data-del-warn]").forEach((b) => {
      b.onclick = async () => {
        db.safety_warnings = db.safety_warnings.filter((x) => x.id !== b.dataset.delWarn);
        await dbm.commitLocal("warn_deleted");
        renderAnalysis();
      };
    });

    document.querySelectorAll("[data-toggle-step]").forEach((chk) => {
      chk.onchange = async () => {
        const [p, sid] = chk.dataset.toggleStep.split(":");
        const ph = db.roadmap_phases.find((x) => String(x.phase) === p);
        const st = ph?.steps?.find((x) => x.id === sid);
        if (st) {
          st.done = chk.checked;
          await dbm.commitLocal("step_toggled");
          renderAnalysis();
        }
      };
    });
    document.querySelectorAll("[data-add-step]").forEach((b) => {
      b.onclick = () => {
        const p = b.dataset.addStep;
        openFormModal(`افزودن اقدام به فاز ${p}`, [
          { name: "label_fa", label: "عنوان اقدام", required: true, full: true },
          { name: "rationale_fa", label: "دلیل علمی / توضیح", type: "textarea", full: true },
          { name: "safety_note_fa", label: "نکته ایمنی", full: true }
        ], async (fd) => {
          const ph = db.roadmap_phases.find((x) => String(x.phase) === p);
          ph.steps.push({ id: uid("st"), ...fd, done: false });
          await dbm.commitLocal("step_added");
          renderAnalysis();
        });
      };
    });
    document.querySelectorAll("[data-del-step]").forEach((b) => {
      b.onclick = async () => {
        const [p, sid] = b.dataset.delStep.split(":");
        const ph = db.roadmap_phases.find((x) => String(x.phase) === p);
        if (ph) ph.steps = ph.steps.filter((x) => x.id !== sid);
        await dbm.commitLocal("step_deleted");
        renderAnalysis();
      };
    });

    document.getElementById("btn-add-note").onclick = () => openNoteModal(null);
    document.querySelectorAll("[data-edit-note]").forEach((b) => {
      b.onclick = () => openNoteModal(db.clinical_notes.find((x) => x.id === b.dataset.editNote));
    });
    document.querySelectorAll("[data-del-note]").forEach((b) => {
      b.onclick = async () => {
        db.clinical_notes = db.clinical_notes.filter((x) => x.id !== b.dataset.delNote);
        await dbm.commitLocal("note_deleted");
        renderAnalysis();
      };
    });
  }

  /* ==================== TAB 6: TIMELINE ==================== */
  function renderTimeline() {
    const db = D();
    const list = db.timeline || [];
    const filtered = state.tlFilter === "all" ? list : list.filter((x) => x.category === state.tlFilter);
    if (!state.selectedTimelineId || !list.some((x) => x.id === state.selectedTimelineId)) {
      state.selectedTimelineId = filtered[filtered.length - 1]?.id || list[0]?.id || null;
    }
    const sel = list.find((x) => x.id === state.selectedTimelineId);
    const mediaMap = new Map((db.media || []).map((m) => [m.id, m]));
    const selMedia = (sel?.media_ids || []).map((id) => mediaMap.get(id)).filter(Boolean);

    const galleryHtml = selMedia.length ? `<div class="gallery-grid">${selMedia.map((m) => {
      const src = dbm.resolveMediaSrc(m);
      const isImg = !m.mime || m.mime.startsWith("image/");
      const isAudio = m.mime && m.mime.startsWith("audio/");
      return `<div class="media-card">
        ${isImg
          ? `<img class="media-thumb" src="${esc(src)}" alt="${esc(m.title)}" data-tl-lb="${esc(m.id)}">`
          : isAudio
            ? `<div class="media-file-icon"><span>🎵 فایل صوتی</span><audio controls src="${esc(src)}" style="width:100%;height:32px;"></audio></div>`
            : `<a class="media-file-icon" href="${esc(src)}" target="_blank" rel="noopener"><span>📄 ${esc(m.mime || "فایل")}</span><span style="color:var(--primary);font-weight:700;">باز کردن / دانلود</span></a>`}
        <div class="media-card-body">
          <div class="media-card-title">${esc(m.title)}</div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">
            <span>${esc(m.date)}</span>
            <button class="btn btn-xs btn-danger no-print" type="button" data-del-media="${esc(m.id)}" aria-label="حذف فایل ${esc(m.title)}">✕</button>
          </div>
        </div>
      </div>`;
    }).join("")}</div>` : `<div style="font-size:12.5px;color:var(--text-soft);margin-top:8px;">فایلی به این مقطع پیوست نشده است.</div>`;

    document.getElementById("tab-timeline").innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">🔀 نقشه انشعاب زمانی پرونده قلی (قابل کلیک)</h2>
            <p class="card-sub">روی هر گره کلیک کنید تا مستقیم به همان مقطع در تایم‌لاین بروید.</p>
          </div>
          <button class="btn btn-primary btn-sm no-print" id="btn-add-tl" type="button">+ افزودن رویداد جدید</button>
        </div>
        <div class="chart-box">${buildTimelineFlowSVG()}</div>
      </div>

      <div class="section-gap filter-row" style="margin-bottom:12px;">
        ${[
          ["all", `همه (${list.length})`],
          ["xray", "تصویربرداری"],
          ["lab", "آزمایش"],
          ["med", "دارو / درمان"],
          ["crisis", "بحران حاد"],
          ["care", "مراقبت و پیگیری"]
        ].map(([k, lbl]) => `<button class="filter-pill ${state.tlFilter === k ? "active" : ""}" type="button" data-tl-filter="${k}">${lbl}</button>`).join("")}
      </div>

      <div class="timeline-layout">
        <div class="tl-rail">
          ${filtered.map((t) => `
            <button class="tl-item cat-${esc(t.category)} ${t.id === state.selectedTimelineId ? "active" : ""}" type="button" data-tl-pick="${esc(t.id)}">
              <div class="tl-item-date">${esc(t.date)} · ${esc(t.badge || "")}</div>
              <div class="tl-item-title">${esc(t.title)}</div>
            </button>
          `).join("")}
        </div>

        <div class="card">
          ${sel ? `
            <div class="card-header">
              <div>
                <div class="chip chip-primary" style="margin-bottom:4px;">${esc(sel.date)} · ${esc(sel.badge || "")}</div>
                <h2 class="card-title">${esc(sel.title)}</h2>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;" class="no-print">
                <button class="btn btn-soft btn-sm" id="btn-tl-upload" type="button">📎 آپلود عکس / PDF / صوت</button>
                <button class="btn btn-sm" id="btn-edit-tl" type="button">✏️ ویرایش</button>
                <button class="btn btn-danger btn-sm" id="btn-del-tl" type="button">حذف</button>
              </div>
            </div>

            <div>
              <strong style="font-size:13px;">گالری مدارک و فایل‌های پیوست (${selMedia.length})</strong>
              ${galleryHtml}
            </div>

            <div class="tl-section ok">
              <h4>✅ اتفاقاتی که افتاده</h4>
              <ul>${(sel.happened || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
            </div>
            <div class="tl-section miss">
              <h4>⚠️ اتفاقاتی که باید می‌افتاد و نیفتاده</h4>
              <ul>${(sel.missed || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
            </div>
            <div class="tl-section think">
              <h4>🧠 نظر تخصصی، حدسیات و تحلیل در این مقطع</h4>
              <p style="margin:0;font-size:13px;color:var(--text-muted);">${esc(sel.analysis || "")}</p>
            </div>
          ` : `<p style="color:var(--text-soft);">یک رویداد را از فهرست انتخاب کنید.</p>`}
        </div>
      </div>
    `;

    document.querySelectorAll("[data-jump-tl]").forEach((g) => {
      g.onclick = () => {
        state.tlFilter = "all";
        state.selectedTimelineId = g.dataset.jumpTl;
        renderTimeline();
      };
    });
    document.querySelectorAll("[data-tl-filter]").forEach((b) => {
      b.onclick = () => { state.tlFilter = b.dataset.tlFilter; renderTimeline(); };
    });
    document.querySelectorAll("[data-tl-pick]").forEach((b) => {
      b.onclick = () => { state.selectedTimelineId = b.dataset.tlPick; renderTimeline(); };
    });
    document.getElementById("btn-add-tl").onclick = () => openTimelineModal(null);
    if (sel) {
      document.getElementById("btn-edit-tl").onclick = () => openTimelineModal(sel);
      document.getElementById("btn-del-tl").onclick = async () => {
        if (!confirm("این رویداد از تایم‌لاین حذف شود؟")) return;
        db.timeline = db.timeline.filter((x) => x.id !== sel.id);
        state.selectedTimelineId = db.timeline[0]?.id || null;
        await dbm.commitLocal("tl_deleted");
        renderTimeline();
        toast("رویداد حذف شد.");
      };
      document.getElementById("btn-tl-upload").onclick = () => openUploadModal(sel);
    }
    document.querySelectorAll("[data-tl-lb]").forEach((img) => {
      img.onclick = () => {
        const onlyImgs = selMedia.filter((m) => !m.mime || m.mime.startsWith("image/"));
        const idx = onlyImgs.findIndex((m) => m.id === img.dataset.tlLb);
        openLightbox(onlyImgs, Math.max(0, idx));
      };
    });
    document.querySelectorAll("[data-del-media]").forEach((btn) => {
      btn.onclick = async () => {
        if (!confirm("این فایل از پرونده حذف شود؟")) return;
        await dbm.deleteMedia(btn.dataset.delMedia);
        renderHeader();
        renderTimeline();
        toast("فایل حذف شد.");
      };
    });
  }

  /* ==================== TAB 7: DATA CLOUD & 2D ATTENTION-GAP QUADRANT ==================== */
  function buildAttentionGapQuadrantSVG(items) {
    const W = 680, H = 290, padL = 52, padR = 26, padT = 22, padB = 44;
    const toX = (c) => padL + (Math.max(0, Math.min(100, c)) / 100) * (W - padL - padR);
    const toY = (t) => padT + ((100 - Math.max(0, Math.min(100, t))) / 100) * (H - padT - padB);
    const catColors = { blind: "var(--rose)", over: "var(--amber)", good: "var(--emerald)", risk: "var(--purple)" };

    return `<svg viewBox="0 0 ${W} ${H}" style="direction:ltr;width:100%;height:auto;" role="img" aria-label="نمودار دوبعدی شکاف توجه کلینیک در برابر اهمیت علمی واقعی">
      <title>ربع بالا-چپ نقاط کور حیاتی پرونده با اهمیت بالای ۸۰ درصد و توجه کلینیک زیر ۲۰ درصد را نمایش می‌دهد</title>
      <rect x="${padL}" y="${padT}" width="${toX(30) - padL}" height="${toY(75) - padT}" rx="6" fill="var(--rose)" fill-opacity="0.09" stroke="var(--rose)" stroke-dasharray="4,4"/>
      <text x="${padL + 8}" y="${padT + 16}" fill="var(--rose)" font-size="10.8" font-weight="800">نقاط کور حیاتی (اهمیت بالا، توجه کم کلینیک)</text>

      <rect x="${toX(65)}" y="${toY(40)}" width="${W - padR - toX(65)}" height="${H - padB - toY(40)}" rx="6" fill="var(--amber)" fill-opacity="0.10" stroke="var(--amber)" stroke-dasharray="4,4"/>
      <text x="${W - padR - 8}" y="${H - padB - 10}" text-anchor="end" fill="var(--amber)" font-size="10.5" font-weight="800">تمرکز بیش‌ازحد / کم‌بازده (آنتی‌بیوتیک/BAL)</text>

      <line x1="${padL}" y1="${toY(50)}" x2="${W - padR}" y2="${toY(50)}" stroke="var(--border)" stroke-dasharray="3,3"/>
      <line x1="${toX(50)}" y1="${padT}" x2="${toX(50)}" y2="${H - padB}" stroke="var(--border)" stroke-dasharray="3,3"/>
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="var(--border-strong)"/>
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="var(--border-strong)"/>

      ${items.map((it) => {
        const x = toX(it.clinic_attn || 0);
        const y = toY(it.true_imp || 0);
        const sel = state.selectedCloudId === it.id;
        const col = catColors[it.cat] || "var(--primary)";
        return `<g data-cloud-pick="${esc(it.id)}" style="cursor:pointer;">
          <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${sel ? 9 : 6.5}" fill="${col}" fill-opacity="0.82" stroke="${sel ? "var(--text)" : "#fff"}" stroke-width="${sel ? 2.5 : 1.3}">
            <title>${esc(it.label)} — توجه کلینیک: ${it.clinic_attn}% | اهمیت واقعی: ${it.true_imp}%</title>
          </circle>
        </g>`;
      }).join("")}

      <text x="${(padL + W - padR) / 2}" y="${H - 8}" text-anchor="middle" direction="rtl" fill="var(--text)" font-size="11.3" font-weight="800">میزان توجه قبلی در کلینیک‌ها (۰٪ تا ۱۰۰٪)</text>
      <text x="16" y="${(padT + H - padB) / 2}" text-anchor="middle" transform="rotate(-90 16 ${(padT + H - padB) / 2})" direction="rtl" fill="var(--text)" font-size="11.3" font-weight="800">اهمیت علمی واقعی (%)</text>
    </svg>`;
  }

  function renderDataCloud() {
    const db = D();
    const items = db.data_cloud || [];
    const filtered = state.cloudFilter === "all" ? items : items.filter((x) => x.cat === state.cloudFilter);
    if (!state.selectedCloudId || !items.some((x) => x.id === state.selectedCloudId)) {
      state.selectedCloudId = filtered[0]?.id || null;
    }
    const sel = items.find((x) => x.id === state.selectedCloudId);
    const catMeta = {
      blind: { label: "🔴 نقاط کور و کم‌توجهی‌ها", cls: "chip-rose" },
      over: { label: "🟠 بیش‌ازحد تمرکزشده", cls: "chip-amber" },
      good: { label: "🟢 شواهد مثبت امیدوارکننده", cls: "chip-emerald" },
      risk: { label: "🔵 ریسک‌های دارویی و تناقض‌ها", cls: "chip-purple" }
    };

    const gapRows = (db.attention_gap || []).map((g) => `
      <div style="padding:8px 0;border-bottom:1px solid var(--border);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:5px;">
          <strong style="font-size:12.5px;">${esc(g.label)}</strong>
          <div style="display:flex;align-items:center;gap:8px;font-size:11.5px;">
            <span style="color:var(--amber);font-weight:700;">توجه کلینیک: ${esc(g.clinic_pct)}%</span>
            <span style="color:var(--primary);font-weight:700;">اهمیت واقعی: ${esc(g.true_pct)}%</span>
            <button class="btn btn-xs no-print" type="button" data-edit-gap="${esc(g.id)}">ویرایش</button>
            <button class="btn btn-xs btn-danger no-print" type="button" data-del-gap="${esc(g.id)}">×</button>
          </div>
        </div>
        <div style="display:grid;gap:4px;">
          <div class="progress-track" style="height:8px;margin-top:0;"><div class="progress-fill" style="width:${Math.min(100, +g.clinic_pct || 0)}%;background:var(--amber);"></div></div>
          <div class="progress-track" style="height:8px;margin-top:0;"><div class="progress-fill" style="width:${Math.min(100, +g.true_pct || 0)}%;background:var(--primary);"></div></div>
        </div>
      </div>
    `).join("");

    document.getElementById("tab-datacloud").innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">☁️ ابر داده و نقشه دوبعدی نقاط کور پرونده</h2>
            <p class="card-sub">روی هر حباب در ابر داده یا نقطه در نمودار ربع‌ها کلیک کنید تا شکاف بین «توجه کلینیک» و «اهمیت واقعی» باز شود.</p>
          </div>
          <button class="btn btn-primary btn-sm no-print" id="btn-add-cloud" type="button">+ افزودن گره جدید</button>
        </div>
        <div class="filter-row" style="margin-bottom:12px;">
          <button class="filter-pill ${state.cloudFilter === "all" ? "active" : ""}" type="button" data-cloud-filter="all">همه (${items.length})</button>
          ${Object.entries(catMeta).map(([k, v]) => `<button class="filter-pill ${state.cloudFilter === k ? "active" : ""}" type="button" data-cloud-filter="${k}">${v.label}</button>`).join("")}
        </div>
        <div class="grid-2">
          <div class="cloud-wrap">
            ${filtered.map((c) => {
              const fs = Math.round(11.5 + ((+c.size || 70) - 55) * 0.14);
              return `<button class="cloud-bubble ${esc(c.cat)} ${c.id === state.selectedCloudId ? "selected" : ""}" type="button" style="font-size:${fs}px;" data-cloud-pick="${esc(c.id)}">${esc(c.label)}</button>`;
            }).join("")}
          </div>
          <div class="chart-box" style="background:var(--surface-2);border:1px solid var(--border);border-radius:var(--radius);padding:10px;">
            ${buildAttentionGapQuadrantSVG(filtered)}
          </div>
        </div>
        ${sel ? `
          <div class="tl-section think" style="margin-top:14px;">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
              <div>
                <span class="chip ${catMeta[sel.cat]?.cls || ""}">${catMeta[sel.cat]?.label || ""}</span>
                <h4 style="margin-top:6px;">${esc(sel.label)}</h4>
              </div>
              <div style="display:flex;gap:6px;" class="no-print">
                <button class="btn btn-xs" id="btn-edit-cloud" type="button">ویرایش</button>
                <button class="btn btn-xs btn-danger" id="btn-del-cloud" type="button">حذف</button>
              </div>
            </div>
            <p style="margin:6px 0 8px;font-size:13px;color:var(--text-muted);">${esc(sel.detail)}</p>
            <div class="grid-2">
              <div><small>میزان توجه فعلی در کلینیک‌ها: <strong>${esc(sel.clinic_attn)}%</strong></small><div class="progress-track"><div class="progress-fill" style="width:${sel.clinic_attn}%;background:var(--amber);"></div></div></div>
              <div><small>اهمیت واقعی کلینیکال: <strong>${esc(sel.true_imp)}%</strong></small><div class="progress-track"><div class="progress-fill" style="width:${sel.true_imp}%;background:var(--primary);"></div></div></div>
            </div>
          </div>
        ` : ""}
      </div>

      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h2 class="card-title">⚖️ نمودار میله‌ای شکاف توجه (توجه کلینیک در برابر اهمیت علمی)</h2>
            <p class="card-sub">نوار کهربایی: میزان توجه کلینیک‌ها | نوار سبزآبی: اهمیت واقعی علمی</p>
          </div>
          <button class="btn btn-soft btn-sm no-print" id="btn-add-gap" type="button">+ افزودن شاخص</button>
        </div>
        <div>${gapRows}</div>
      </div>
    `;

    document.querySelectorAll("[data-cloud-filter]").forEach((b) => {
      b.onclick = () => { state.cloudFilter = b.dataset.cloudFilter; renderDataCloud(); };
    });
    document.querySelectorAll("[data-cloud-pick]").forEach((b) => {
      b.onclick = () => { state.selectedCloudId = b.dataset.cloudPick; renderDataCloud(); };
    });
    document.getElementById("btn-add-cloud").onclick = () => openCloudModal(null);
    if (sel) {
      document.getElementById("btn-edit-cloud").onclick = () => openCloudModal(sel);
      document.getElementById("btn-del-cloud").onclick = async () => {
        if (!confirm("این گره حذف شود؟")) return;
        db.data_cloud = db.data_cloud.filter((x) => x.id !== sel.id);
        state.selectedCloudId = null;
        await dbm.commitLocal("cloud_deleted");
        renderDataCloud();
        toast("حذف شد.");
      };
    }
    document.getElementById("btn-add-gap").onclick = () => openGapModal(null);
    document.querySelectorAll("[data-edit-gap]").forEach((b) => {
      b.onclick = () => openGapModal(db.attention_gap.find((x) => x.id === b.dataset.editGap));
    });
    document.querySelectorAll("[data-del-gap]").forEach((b) => {
      b.onclick = async () => {
        db.attention_gap = db.attention_gap.filter((x) => x.id !== b.dataset.delGap);
        await dbm.commitLocal("gap_deleted");
        renderDataCloud();
        toast("حذف شد.");
      };
    });
  }

  /* ==================== TAB 8: AI MODEL OPINIONS ==================== */
  function renderModelOpinions() {
    const container = document.getElementById("tab-models");
    if (!container) return;
    const db = D();
    const mo = db.model_opinions;
    if (!mo) {
      container.innerHTML = `<div class="card"><p style="color:var(--text-soft);">بخش نظرات مدل‌ها هنوز در دیتابیس موجود نیست.</p></div>`;
      return;
    }

    const entries = mo.entries || [];
    const matrix = mo.consensus_matrix || [];
    const modelNames = Array.from(new Set(entries.map((e) => e.model_name).filter(Boolean)));
    const q = (state.modelSearch || "").trim().toLowerCase();
    const filtered = entries.filter((e) => {
      if (state.modelFilter !== "all" && e.model_name !== state.modelFilter) return false;
      if (q) {
        const hay = [
          e.model_name, e.provider_tag, e.stance_fa, e.summary_fa,
          ...(e.top_hypotheses || []), ...(e.action_plan || []), ...(e.cautions || []),
          e.strengths_or_notes_fa, e.raw_quote_fa
        ].join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const consensusCount = matrix.filter((r) => r.status === "consensus").length;
    const refinedCount = matrix.filter((r) => r.status !== "consensus").length;

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">🤖 ${esc(mo.title_fa)}</h2>
            <div class="card-sub">${esc(mo.subtitle_fa)}</div>
          </div>
          <div class="no-print" style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-primary btn-sm" id="btn-add-model-opinion" type="button">+ افزودن نظر مدل جدید</button>
            <button class="btn btn-sm" id="btn-add-cm-row" type="button">+ افزودن ردیف مقایسه</button>
          </div>
        </div>
        <div class="grid-4" style="margin-top:8px;">
          <div class="kpi-card">
            <div class="kpi-label">مدل‌های ثبت‌شده</div>
            <div class="kpi-value">${modelNames.length}</div>
            <div class="kpi-sub">${esc(modelNames.join(" · ") || "—")}</div>
          </div>
          <div class="kpi-card blue">
            <div class="kpi-label">تعداد گزارش‌ها / نوبت‌ها</div>
            <div class="kpi-value">${entries.length}</div>
            <div class="kpi-sub">قابل ویرایش و افزودن نامحدود</div>
          </div>
          <div class="kpi-card ok">
            <div class="kpi-label">محورهای اجماع</div>
            <div class="kpi-value">${consensusCount}</div>
            <div class="kpi-sub">اتفاق نظر شواهد‌محور</div>
          </div>
          <div class="kpi-card warn">
            <div class="kpi-label">محورهای اصلاح / تکمیل</div>
            <div class="kpi-value">${refinedCount}</div>
            <div class="kpi-sub">کالیبره‌شده با داده‌های خام</div>
          </div>
        </div>
      </div>

      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h3 class="card-title">⚖️ لایه ۱: ماتریس مقایسه، اجماع و کالیبراسیون کمّی (کربن · نئون · کلاود)</h3>
            <div class="card-sub">نگاه یک‌صفحه‌ای روی ۸ محور بالینی پرونده قلی: هم‌افزایی کربن (ممیزی ریاضی/فارماکوکینتیک)، نئون (سنتز EBVM) و کلاود (مشاوره نقاط کور)</div>
          </div>
        </div>
        <div class="model-matrix-grid">
          ${matrix.map((row) => `
            <div class="model-cm-card ${esc(row.status || "consensus")}">
              <div class="model-cm-head">
                <div class="model-cm-topic">${esc(row.topic_fa)}</div>
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <span class="badge ${row.status === "consensus" ? "badge-emerald" : row.status === "divergent" ? "badge-purple" : "badge-amber"}">${esc(row.status_label_fa)}</span>
                  <button class="btn btn-xs btn-danger no-print" type="button" data-del-cm="${esc(row.id)}">حذف</button>
                </div>
              </div>
              <div class="model-cm-cols ${row.carbon_view_fa ? "cols-3" : ""}">
                ${row.carbon_view_fa ? `
                <div class="model-cm-col carbon-col">
                  <strong>📐 ممیزی کمّی کربن (Carbon)</strong>
                  ${esc(row.carbon_view_fa)}
                </div>` : ""}
                <div class="model-cm-col">
                  <strong>🟢 نظر نئون (Neon)</strong>
                  ${esc(row.neon_view_fa)}
                </div>
                <div class="model-cm-col">
                  <strong>🟠 نظر کلاود (Claude)</strong>
                  ${esc(row.claude_view_fa)}
                </div>
              </div>
              <div class="model-cm-verdict">
                <strong>جمع‌بندی عملیاتی برای دامپزشک:</strong> ${esc(row.clinical_verdict_fa)}
              </div>
            </div>
          `).join("") || `<p style="color:var(--text-soft);">ردیفی برای مقایسه ثبت نشده است.</p>`}
        </div>
      </div>

      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h3 class="card-title">🗂️ لایه ۲: آرشیو کامل نظرات مدل‌ها (${filtered.length} از ${entries.length})</h3>
            <div class="card-sub">روی هر کارت کلیک کنید تا فرضیه‌ها، برنامه اقدام، هشدارها و متن مرجع باز شود.</div>
          </div>
          <div class="no-print" style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="btn btn-sm" id="btn-expand-all-models" type="button">باز کردن همه</button>
            <button class="btn btn-sm" id="btn-collapse-all-models" type="button">بستن همه</button>
          </div>
        </div>

        <div class="model-toolbar no-print">
          <div class="filter-row" style="margin:0;">
            <button class="filter-pill ${state.modelFilter === "all" ? "active" : ""}" type="button" data-model-filter="all">همه مدل‌ها (${entries.length})</button>
            ${modelNames.map((mn) => {
              const cnt = entries.filter((x) => x.model_name === mn).length;
              return `<button class="filter-pill ${state.modelFilter === mn ? "active" : ""}" type="button" data-model-filter="${esc(mn)}">${esc(mn)} (${cnt})</button>`;
            }).join("")}
          </div>
          <label for="inp-model-search" class="visually-hidden">جستجو در متن نظرات مدل‌ها</label>
          <input class="input case-search" id="inp-model-search" type="search" placeholder="جستجو در متن نظرات مدل‌ها..." value="${esc(state.modelSearch)}">
        </div>

        <div>
          ${filtered.map((entry) => {
            const isOpen = state.openModelIds.has(entry.id);
            const color = entry.accent_color || "var(--primary)";
            return `
              <article class="model-entry-card ${isOpen ? "open" : ""}" style="border-inline-start-color:${esc(color)};">
                <button class="model-entry-head" type="button" data-toggle-model="${esc(entry.id)}" aria-expanded="${isOpen}">
                  <div>
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                      <span class="model-badge" style="background:${esc(color)};">${esc(entry.model_name)}</span>
                      <strong style="font-size:14px;color:var(--text);">${esc(entry.provider_tag || "")}</strong>
                    </div>
                    <div style="font-size:12px;color:var(--text-soft);margin-top:4px;">${esc(entry.date_fa || "")} · ${esc(entry.stance_fa || "")}</div>
                  </div>
                  <div class="case-badges">
                    <span style="font-size:14px;color:var(--text-soft);" aria-hidden="true">${isOpen ? "▴" : "▾"}</span>
                  </div>
                </button>
                <div class="model-entry-body">
                  <p style="margin:0 0 10px;font-size:13px;color:var(--text);">${esc(entry.summary_fa)}</p>

                  ${(entry.top_hypotheses || []).length ? `
                    <div class="case-layer sim">
                      <h4>🎯 فرضیه‌ها و تحلیل کلیدی</h4>
                      <ul>${entry.top_hypotheses.map((h) => `<li>${esc(h)}</li>`).join("")}</ul>
                    </div>` : ""}

                  ${(entry.action_plan || []).length ? `
                    <div class="case-layer proto">
                      <h4>📋 برنامه اقدام پیشنهادی</h4>
                      <ul>${entry.action_plan.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>
                    </div>` : ""}

                  ${(entry.cautions || []).length ? `
                    <div class="case-layer diff">
                      <h4>⚠️ هشدارها، محدودیت‌ها و اصلاحات</h4>
                      <ul>${entry.cautions.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>
                    </div>` : ""}

                  ${entry.strengths_or_notes_fa ? `
                    <div class="case-layer takeaway">
                      <h4>💡 ارزش افزوده / جمع‌بندی</h4>
                      <div>${esc(entry.strengths_or_notes_fa)}</div>
                    </div>` : ""}

                  ${entry.raw_quote_fa ? `
                    <details style="margin-top:10px;">
                      <summary style="cursor:pointer;font-size:12.5px;font-weight:700;color:var(--primary);">مشاهده چکیده / نقل‌قول مستقیم این مدل</summary>
                      <div class="model-quote">${esc(entry.raw_quote_fa)}</div>
                    </details>` : ""}

                  <div class="no-print" style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;flex-wrap:wrap;">
                    <button class="btn btn-xs" type="button" data-edit-model="${esc(entry.id)}">✏️ ویرایش نظر</button>
                    <button class="btn btn-xs btn-danger" type="button" data-del-model="${esc(entry.id)}">🗑️ حذف</button>
                  </div>
                </div>
              </article>
            `;
          }).join("") || `<div class="report-box" style="margin-top:10px;">موردی با این فیلتر یافت نشد.</div>`}
        </div>
      </div>
    `;

    document.getElementById("btn-add-model-opinion").onclick = () => openModelOpinionModal(null);
    document.getElementById("btn-add-cm-row").onclick = () => openConsensusRowModal();
    document.querySelectorAll("[data-model-filter]").forEach((btn) => {
      btn.onclick = () => {
        state.modelFilter = btn.dataset.modelFilter;
        renderModelOpinions();
      };
    });
    const srch = document.getElementById("inp-model-search");
    if (srch) {
      srch.oninput = (e) => {
        state.modelSearch = e.target.value;
        const pos = e.target.selectionStart;
        renderModelOpinions();
        const r = document.getElementById("inp-model-search");
        if (r) {
          r.focus();
          try { r.setSelectionRange(pos, pos); } catch (_) {}
        }
      };
    }
    document.querySelectorAll("[data-toggle-model]").forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.toggleModel;
        if (state.openModelIds.has(id)) state.openModelIds.delete(id);
        else state.openModelIds.add(id);
        const open = state.openModelIds.has(id);
        btn.closest(".model-entry-card").classList.toggle("open", open);
        btn.setAttribute("aria-expanded", String(open));
        const arrow = btn.querySelector(".case-badges span:last-child");
        if (arrow) arrow.textContent = open ? "▴" : "▾";
      };
    });
    document.getElementById("btn-expand-all-models").onclick = () => {
      filtered.forEach((e) => state.openModelIds.add(e.id));
      renderModelOpinions();
    };
    document.getElementById("btn-collapse-all-models").onclick = () => {
      state.openModelIds.clear();
      renderModelOpinions();
    };
    document.querySelectorAll("[data-edit-model]").forEach((btn) => {
      btn.onclick = () => {
        const found = (D().model_opinions?.entries || []).find((x) => x.id === btn.dataset.editModel);
        if (found) openModelOpinionModal(found);
      };
    });
    document.querySelectorAll("[data-del-model]").forEach((btn) => {
      btn.onclick = async () => {
        if (!confirm("این نظر مدل از آرشیو حذف شود؟")) return;
        D().model_opinions.entries = D().model_opinions.entries.filter((x) => x.id !== btn.dataset.delModel);
        await dbm.commitLocal("model_opinion_deleted");
        renderModelOpinions();
        toast("نظر مدل حذف شد.");
      };
    });
    document.querySelectorAll("[data-del-cm]").forEach((btn) => {
      btn.onclick = async () => {
        if (!confirm("این ردیف مقایسه حذف شود؟")) return;
        D().model_opinions.consensus_matrix = D().model_opinions.consensus_matrix.filter((x) => x.id !== btn.dataset.delCm);
        await dbm.commitLocal("consensus_row_deleted");
        renderModelOpinions();
        toast("ردیف مقایسه حذف شد.");
      };
    });
  }

  /* ==================== TAB 5: RESCUE PLAN ==================== */
  function renderRescuePlan() {
    const container = document.getElementById("tab-rescue");
    if (!container) return;
    const db = D();
    const rp = db.rescue_plan;
    if (!rp) {
      container.innerHTML = `<div class="card"><p style="color:var(--text-soft);">بخش برنامه نجات هنوز در دیتابیس موجود نیست.</p></div>`;
      return;
    }

    const checklist = (rp.vet_checklist || []).slice().sort((a, b) => (a.priority || 99) - (b.priority || 99));
    const doneCnt = checklist.filter((c) => c.done).length;
    const pct = checklist.length ? Math.round((doneCnt / checklist.length) * 100) : 0;
    const lp = rp.lungworm_protocol || {};
    const notes = rp.notes || [];

    container.innerHTML = `
      <div class="rescue-banner">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:10px;">
          <div>
            <h2 style="margin:0 0 6px;font-size:17px;font-weight:800;color:var(--text);">🚑 ${esc(rp.title_fa)}</h2>
            <div style="font-size:12.5px;color:var(--text-muted);">${esc(rp.disclaimer_fa)}</div>
          </div>
          <span class="badge badge-primary">آپدیت: ${esc(rp.updated_fa || "")}</span>
        </div>
        <div class="report-box" style="margin-top:12px;background:var(--surface);">
          <strong>وضعیت فعلی قلی:</strong> ${esc(rp.status_now_fa)}
        </div>
        ${rp.neon_review_fa ? `
          <div class="rescue-neon-audit" style="margin-top:10px;">
            <strong>🔬 بازبینی و تکمیل شواهد‌محور روی این برنامه:</strong> ${esc(rp.neon_review_fa)}
          </div>` : ""}
      </div>

      <div class="card rescue-red-card section-gap">
        <div class="card-header" style="margin-bottom:8px;">
          <h3 class="card-title" style="color:var(--rose);">🚨 علائم هشدار فوری (در صورت مشاهده، بدون معطلی اورژانس!)</h3>
        </div>
        <ul style="margin:0;padding-right:20px;font-size:13px;color:var(--text);line-height:1.75;">
          ${(rp.red_flags || []).map((rf) => `<li><strong>${esc(rf)}</strong></li>`).join("")}
        </ul>
      </div>

      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h3 class="card-title">✅ چک‌لیست اولویت‌دار ویزیت دامپزشک (${doneCnt} از ${checklist.length} — ${pct}%)</h3>
            <div class="card-sub">تیک زدن هر مورد فوراً در دیتابیس مرورگر ذخیره و در گزارش پرینتی دامپزشک منعکس می‌شود.</div>
          </div>
          <button class="btn btn-sm btn-primary no-print" id="btn-add-rescue-check" type="button">+ افزودن مورد جدید</button>
        </div>
        <div class="progress-track" style="height:11px;margin-bottom:10px;">
          <div class="progress-fill" id="rescue-progress-fill" style="width:${pct}%;background:var(--emerald);"></div>
        </div>
        <div>
          ${checklist.map((item) => `
            <div class="check-item ${item.done ? "done" : ""}">
              <input type="checkbox" id="rchk_${esc(item.id)}" data-rescue-chk="${esc(item.id)}" ${item.done ? "checked" : ""}>
              <label for="rchk_${esc(item.id)}" style="flex:1;min-width:0;cursor:pointer;">
                <span style="font-size:13px;font-weight:700;color:var(--text);${item.done ? "text-decoration:line-through;opacity:0.65;" : ""}">
                  <span class="badge badge-primary" style="margin-left:6px;">اولویت ${esc(item.priority)}</span>
                  ${esc(item.item_fa)}
                </span>
              </label>
              <button class="btn btn-xs btn-danger no-print" type="button" data-del-rescue-chk="${esc(item.id)}" aria-label="حذف از چک‌لیست">✕</button>
            </div>
          `).join("")}
        </div>
      </div>

      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h3 class="card-title">🔄 بازخوانی تایم‌لاین (اپیزود حاد دست‌ها در برابر ریه مزمن)</h3>
            <div class="card-sub">تلفیق بازبینی تایم‌لاین با داده‌های کمّی پرونده قلی</div>
          </div>
        </div>
        <div>
          ${(rp.timeline_reinterpretation || []).map((item) => `
            <div class="rescue-reinterp-row">
              <div class="rescue-reinterp-point">• ${esc(item.point_fa)}</div>
              <div class="rescue-reinterp-meaning">${esc(item.meaning_fa)}</div>
            </div>
          `).join("")}
        </div>
        ${rp.allergy_flag_fa ? `<div class="rescue-allergy-box">⚠️ پرچم احتیاط دارویی: ${esc(rp.allergy_flag_fa)}</div>` : ""}
      </div>

      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h3 class="card-title">🪱 پروتکل پیشنهادی کرم ریه (برای مطرح‌کردن با دامپزشک)</h3>
            <div class="card-sub">${esc(lp.rationale_fa || "")}</div>
          </div>
        </div>

        <div class="rescue-opt-grid">
          ${(lp.options || []).map((opt) => `
            <div class="rescue-opt-card rank-${esc(opt.rank)}">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <span class="badge ${opt.rank === 1 ? "badge-emerald" : opt.rank === 2 ? "badge-blue" : "badge-amber"}">اولویت ${esc(opt.rank)}</span>
              </div>
              <div style="font-size:13.5px;font-weight:800;color:var(--text);" dir="ltr">${esc(opt.product)}</div>
              <div style="font-size:12.2px;color:var(--text-muted);"><strong>دوز:</strong> <span class="ltr">${esc(opt.dose)}</span></div>
              <div style="font-size:12.4px;color:var(--text);"><strong>ریتم:</strong> ${esc(opt.schedule_fa)}</div>
              <div style="font-size:12.3px;color:var(--emerald);font-weight:700;">${esc(opt.efficacy_fa)}</div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:auto;padding-top:4px;">
                ${(opt.urls || []).map((u, idx) => `<a class="btn btn-xs" href="${esc(safeUrl(u))}" target="_blank" rel="noopener noreferrer">🔗 منبع ${idx + 1}</a>`).join("")}
              </div>
            </div>
          `).join("")}
        </div>

        <h4 style="margin:16px 0 6px;font-size:13.8px;font-weight:800;color:var(--text);">🗓️ گام‌های زمان‌بندی‌شده اجرا و پایش</h4>
        <div class="rescue-step-list">
          ${(lp.steps || []).map((st, idx) => `
            <div class="rescue-step">
              <span class="rescue-step-num">${idx + 1}</span>
              <div style="min-width:0;">
                <div style="font-size:13px;font-weight:800;color:var(--text);">${esc(st.day_fa)}</div>
                <div style="font-size:12.5px;color:var(--text-muted);margin-top:2px;">${esc(st.action_fa)}</div>
              </div>
            </div>
          `).join("")}
        </div>

        <div class="warn-card high" style="margin-top:12px;">
          <h4>⚠️ احتیاط‌های ضروری پروتکل کرم ریه</h4>
          <ul style="margin:6px 0 0;padding-right:18px;color:var(--text-muted);">
            ${(lp.cautions || []).map((c) => `<li>${esc(c)}</li>`).join("")}
          </ul>
        </div>
      </div>

      <div class="card section-gap">
        <div class="warn-card info" style="margin:0;">
          <h4>💊 وضعیت درد و قانون ایمنی مسکن</h4>
          <p>${esc(rp.pain_note_fa || "")}</p>
        </div>
      </div>

      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h3 class="card-title">📝 یادداشت‌های برنامه نجات و ویزیت (${notes.length})</h3>
            <div class="card-sub">نتیجه ویزیت دامپزشک، پاسخ معاینه یا مشاهدات شبانه را اینجا ثبت کنید.</div>
          </div>
          <button class="btn btn-sm btn-primary no-print" id="btn-add-rescue-note" type="button">+ افزودن یادداشت</button>
        </div>
        <div>
          ${notes.map((n) => `
            <div class="rescue-note-item">
              <div style="min-width:0;">
                <div style="font-size:11.5px;font-weight:700;color:var(--text-soft);">${esc(n.date)}</div>
                <div style="font-size:13px;color:var(--text);margin-top:3px;white-space:pre-wrap;">${esc(n.text)}</div>
              </div>
              <button class="btn btn-xs btn-danger no-print" type="button" data-del-rescue-note="${esc(n.id)}">حذف</button>
            </div>
          `).join("") || `<p style="color:var(--text-soft);font-size:12.8px;margin:0;">هنوز یادداشتی ثبت نشده است.</p>`}
        </div>
      </div>
    `;

    document.querySelectorAll("[data-rescue-chk]").forEach((inp) => {
      inp.onchange = async () => {
        const item = (D().rescue_plan.vet_checklist || []).find((x) => x.id === inp.dataset.rescueChk);
        if (!item) return;
        item.done = inp.checked;
        await dbm.commitLocal("rescue_check");
        renderRescuePlan();
        renderReport();
      };
    });
    document.querySelectorAll("[data-del-rescue-chk]").forEach((btn) => {
      btn.onclick = async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!confirm("این مورد از چک‌لیست حذف شود؟")) return;
        D().rescue_plan.vet_checklist = D().rescue_plan.vet_checklist.filter((x) => x.id !== btn.dataset.delRescueChk);
        await dbm.commitLocal("rescue_check_deleted");
        renderRescuePlan();
        renderReport();
        toast("از چک‌لیست حذف شد.");
      };
    });
    document.getElementById("btn-add-rescue-check").onclick = () => openRescueChecklistModal();
    document.getElementById("btn-add-rescue-note").onclick = () => openRescueNoteModal();
    document.querySelectorAll("[data-del-rescue-note]").forEach((btn) => {
      btn.onclick = async () => {
        if (!confirm("این یادداشت حذف شود؟")) return;
        D().rescue_plan.notes = (D().rescue_plan.notes || []).filter((n) => n.id !== btn.dataset.delRescueNote);
        await dbm.commitLocal("rescue_note_deleted");
        renderRescuePlan();
        toast("یادداشت حذف شد.");
      };
    });
  }

  /* ==================== TAB 9: PRINTABLE VETERINARY REPORT (A4) ==================== */
  function buildPlainVetSummary() {
    const db = D();
    const p = db.profile;
    const cs = p.current_status;
    const cr = p.crisis_summary;
    const l1 = db.labs[0];
    const l2 = db.labs[db.labs.length - 1];
    return [
      `گزارش ارجاع دامپزشکی و ممیزی کمّی — ${p.official_name} (${p.nickname})`,
      `مشخصات: ${p.species} | ${p.sex} | ${p.age} | ${p.location} | رشد وزنی (+۸۰٫۶٪): 1.8 → 2.5 → 3.25 kg | VHS قلب ≈ 7.6 v (نرمال)`,
      `وضعیت فعلی (${cs.date}): ${cs.headline}. ${cs.details}`,
      `بحران حاد (${cr.date}): ۳ روز پس از Co-amoxiclav LA، ورم قرینه بافت نرم دو دست جلو (پَدها، ناخن‌ها و محل تزریق سالم)، تب تاییدشده، RR=${cr.rr_rest}، HR=${cr.hr_rest}. کاهش ورم پیش از دارو آغاز شد. ۳۰ آذر ادرار کف‌دار + مدفوع خشک؛ ۳ دی خشکی پای عقب.`,
      `آزمایش خون و شمارش مطلق (${l1?.date} → ${l2?.date}): HCT ${l1?.cbc?.HCT?.value}% → ${l2?.cbc?.HCT?.value}% | Band مطلق 135 → 534/µL (+296%, سقف 300) | Seg مطلق 8100 → 4094/µL (-49.5%) | لنفوسیت مطلق 3738/µL (نرمال، بدون لنفوپنی) | MCHC چاپی 13.1 جابه‌جایی تایپی 31.1 (واقعی 30.7) | TP 7.8, Alb 3.5, Glob 4.3 (A:G=0.81), ALT 82, Scr 1.6 | FIV/FeLV/Toxo منفی.`,
      `ممیزی کمّی: ۱) کم‌آبی خالص برای HCT=51.1% نیازمند افت ۵۱٫۸٪ حجم پلاسما است که با TP=7.8 رد می‌شود (ترکیب بلوغ سنی + هموکانسنتریشن خفیف + انقباض طحال یا هیپوکسی ریه ← تفکیک با SpO2). ۲) داکسی‌سیکلین دلفین (7.7 mg/kg q12h) سرفه را قطع کرد ولی طول دوره فقط ~۲۰٪ دوره ۳۵–۶۵ روزه مایکوپلاسما بود. ۳) هیچ اسپات‌آن کرم ریه (Profender/Advocate) مصرف نشده است.`,
      `۶ اقدام پیشنهادی ویزیت پیش‌رو (صفر بیهوشی): ۱) دمای رکتال + نبض فمورال و معاینه پای عقب ۲) آزمایش کامل ادرار (USG+رسوب+قند) + نسبت کمی UPC + فشار خون (SBP) ۳) SpO2 + تکرار کنترل‌شده CBC/HCT/TP و Scr/Alb پس از هیدراتاسیون ۴) رادیوگرافی ساده پنجه‌ها و پای عقب ۵) بائرمن ۳ روزه + فلوتاسیون پیش از Profender (روز ۰ و ۱۴) ۶) منع مطلق NSAID نزدیک دگزا (ISFM/AAFP 2024) و پرهیز از مروپنم تجربی.`
    ].join("\n\n");
  }

  function renderReport() {
    const db = D();
    const p = db.profile;
    const cs = p.current_status;
    const cr = p.crisis_summary;
    const l1 = db.labs[0];
    const l2 = db.labs[db.labs.length - 1];
    const keyXrays = ["p1_lat_full", "p2_lat", "p3_lat", "p4_lat"]
      .map((id) => (db.media || []).find((m) => m.id === id))
      .filter(Boolean);
    const cbcKeys = ["WBC", "RBC", "Hb", "HCT", "MCV", "MCH", "MCHC", "PLT", "Seg", "Band", "Lym", "Eos"];

    document.getElementById("tab-report").innerHTML = `
      <div class="card no-print" style="margin-bottom:14px;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
          <label style="display:flex;align-items:center;gap:8px;font-weight:700;cursor:pointer;">
            <input type="checkbox" id="chk-report-xrays" ${state.reportIncludeXrays ? "checked" : ""} style="width:16px;height:16px;accent-color:var(--primary);">
            شامل کردن ۴ تصویر کلیدی نیمرخ رادیوگرافی در نسخه چاپی
          </label>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn" id="btn-copy-vet-txt" type="button">📋 کپی خلاصه متنی برای پیام‌رسان</button>
            <button class="btn btn-primary" id="btn-print-report" type="button">🖨️ چاپ / ذخیره PDF (A4)</button>
          </div>
        </div>
      </div>

      <article class="report-sheet" id="report-sheet">
        <div class="report-header">
          <div>
            <h2>گزارش فنی، ممیزی کمّی و ارجاع بالینی دامپزشکی — ${esc(p.official_name)} (${esc(p.nickname)})</h2>
            <div class="sub">${esc(p.species)} | ${esc(p.sex)} | ${esc(p.age)} | ${esc(p.location)} | شماره پرونده: ${esc(p.file_number)}</div>
          </div>
          <div style="text-align:left;font-size:12px;color:#475569;">
            <div><strong>تاریخ تولید گزارش:</strong> ${new Date().toLocaleDateString("fa-IR")}</div>
            <div><strong>نسخه ۳٫۰:</strong> ۴ سری رادیوگرافی + ۲ آزمایش + ۲۰ مطالعه همتا + ۶۸ منبع EBVM</div>
          </div>
        </div>

        <section class="report-sec">
          <h3>۱. چکیده بالینی و وضعیت فعلی</h3>
          <div class="report-box">
            <div><strong>وضعیت فعلی (${esc(cs.date)}):</strong> ${esc(cs.headline)}. ${esc(cs.details)}</div>
            <div style="margin-top:4px;"><strong>زمینه:</strong> ${esc(p.lifestyle)}. ${esc(p.epidemiology_note)} واکسن و عقیم‌سازی به تعویق افتاده است.</div>
            <div style="margin-top:4px;"><strong>رشد وزنی تاییدشده (+۸۰٫۶٪ در ۱۳۷ روز):</strong> ${(db.weights || []).map((w) => `${esc(w.date)}: ${esc(w.kg)} kg`).join(" ← ")}</div>
            <div style="margin-top:4px;"><strong>خلاصه بحران حاد (${esc(cr.date)}):</strong> ۳ روز پس از Co-amoxiclav LA زیرپوستی پشت گردن/کتف (محل تزریق کاملاً سالم)، ${esc(cr.paw_morphology)}. <strong>تب:</strong> ${esc(cr.fever_status)} | <strong>RR:</strong> <span class="ltr">${esc(cr.rr_rest)}</span> | <strong>HR:</strong> <span class="ltr">${esc(cr.hr_rest)}</span> | <strong>SpO2:</strong> ${esc(cr.spo2_status)}. سیر ورم: ${esc(cr.swelling_course)}.</div>
          </div>
        </section>

        <section class="report-sec">
          <h3>۲. جدول تطبیقی آزمایش خون (شهریور در برابر آذر)، بیوشیمی و ممیزی کمّی</h3>
          <div class="grid-2" style="gap:10px;">
            <table>
              <thead><tr><th scope="col">CBC</th><th scope="col">۱۸ شهریور</th><th scope="col">۲۸ آذر</th><th scope="col">مرجع</th></tr></thead>
              <tbody>
                ${cbcKeys.map((k) => {
                  const a = l1?.cbc?.[k], b = l2?.cbc?.[k];
                  return `<tr><td><strong>${esc(k)}</strong></td><td class="num">${a ? esc(a.value) : "—"}</td><td class="num"><strong>${b ? esc(b.value) : "—"}</strong>${b?.flag === "high" ? " ↑" : b?.flag === "typo" ? " (تایپ؛ ~30.7)" : ""}</td><td class="num">${esc(b?.ref || a?.ref || "")}</td></tr>`;
                }).join("")}
              </tbody>
            </table>
            <div>
              <table>
                <thead><tr><th scope="col">بیوشیمی (۲۸ آذر)</th><th scope="col">مقدار</th><th scope="col">مرجع</th></tr></thead>
                <tbody>
                  ${Object.entries(l2?.biochem || {}).map(([k, v]) => `<tr><td><strong>${esc(k)}</strong></td><td class="num">${esc(v.value)}</td><td class="num">${esc(v.ref)} ${esc(v.unit)}</td></tr>`).join("")}
                </tbody>
              </table>
              <div class="report-box" style="margin-top:8px;">
                ${(l2?.kits || []).map((k) => `<div>• <strong>${esc(k.name)}:</strong> ${esc(k.result)}</div>`).join("")}
              </div>
            </div>
          </div>
          <div class="report-box" style="margin-top:8px;">
            <div><strong>یافته‌های ممیزی کمّی و قیاس تناسبی:</strong></div>
            <div>• <strong>شمارش مطلق لکوسیتی:</strong> Band مطلق از <span class="ltr">135/µL</span> به <span class="ltr">534/µL</span> (+۲۹۶٪، بالای سقف ۳۰۰) جهش کرده درحالی‌که Seg بالغ از <span class="ltr">8,100</span> به <span class="ltr">4,094/µL</span> (-۴۹٫۵٪) کاهش یافته و لنفوسیت مطلق کاملاً طبیعی (<span class="ltr">3,738/µL</span>) مانده است.</div>
            <div>• <strong>معادله حجم پلاسما برای HCT=51.1%:</strong> کم‌آبی خالص نیازمند افت ۵۱٫۸٪ حجم پلاسما و TP پایه ۳٫۷۶ است (غیرممکن)؛ تفکیک بین انقباض سمپاتیک طحال (+۲۸٪ در PMC9312296) و پلی‌سیتمی هیپوکسیک نیازمند زوج <strong>SpO2 + تکرار HCT/TP</strong> است.</div>
            <div>• <strong>برش ۴گانه UPC برای ادرار کف‌دار:</strong> زیر ۰٫۲ پاک (کاکسین فیزیولوژیک نر عقیم‌نشده ۰٫۸۷ g/L + ادرار غلیظ) | ۰٫۲–۰٫۴ مرزی | ۰٫۴–۲٫۰ پروتئینوری واکنشی | ≥۲٫۰ (برش ROC=3.8 در Rossi 2019) ناحیه گلومرولی ICGN.</div>
          </div>
        </section>

        <section class="report-sec">
          <h3>۳. خلاصه ۴ سری رادیوگرافی قفسه سینه (VHS قلب ≈ 7.6 v نرمال)</h3>
          <div class="report-box">
            <div>• <strong>۱۳ مرداد (بیمارستان گیلان):</strong> الگوی منتشر برونکواینتراستیشیال + گره‌های ریز در کل هر دو ریه. قلب و دیافراگم طبیعی، بدون افیوژن.</div>
            <div>• <strong>۱۸ شهریور (بیمارستان گیلان):</strong> عدم پاکسازی پس از دوره کامل Rx1 (کلیندامایسین + ماربوفلوکساسین ۵٫۵۶ mg/kg × ۷ روز + اسپری فلوتیکازون/سالمترول).</div>
            <div>• <strong>۷ آذر (کلینیک دلفین — دیجیتال):</strong> الگوی ندولار/گره‌ای درشت و منتشر دوطرفه با ضخیم‌شدگی برونش‌ها. قلب (VHS≈7.6v)، نای و دیافراگم طبیعی.</div>
            <div>• <strong>۲۴ آذر (کلینیک دلفین — دیجیتال):</strong> بدون تغییر رادیوگرافیک نسبت به ۷ آذر (بازه داکسی‌سیکلین ≤۱۷ روز؛ تنها ~۲۰٪ دوره لازم برای مایکوپلاسمای پارانشیمی).</div>
          </div>
          ${state.reportIncludeXrays ? `<div class="report-xrays">${keyXrays.map((m) => `<div class="report-xray-card"><img src="${esc(dbm.resolveMediaSrc(m))}" alt="${esc(m.title)}"><div><strong>${esc(m.date)}</strong> — ${esc(m.clinic)}</div></div>`).join("")}</div>` : ""}
        </section>

        <section class="report-sec">
          <h3>۴. کارنامه دقیق مصرف واقعی داروها (تطبیق‌شده)</h3>
          <table>
            <thead><tr><th scope="col">تاریخ</th><th scope="col">دارو</th><th scope="col">مصرف واقعی</th><th scope="col">پاسخ بالینی / عکس</th></tr></thead>
            <tbody>
              ${(db.medications || []).map((m) => `<tr><td>${esc(m.date)}</td><td><strong>${esc(m.drug)}</strong></td><td>${esc(m.actual_usage)}</td><td>${esc(m.clinical_response)} / ${esc(m.xray_response)}</td></tr>`).join("")}
            </tbody>
          </table>
        </section>

        <section class="report-sec">
          <h3>۵. اولویت‌بندی تشخیص‌های افتراقی (EBVM)</h3>
          <div class="grid-2" style="gap:10px;">
            <div class="report-box">
              <strong>الف) درگیری مزمن ۵ ماهه ریه:</strong>
              <ol style="margin:6px 0 0;padding-right:18px;">
                ${(db.lung_differentials || []).map((d) => `<li><strong>${esc(d.probability_pct)}%</strong> — ${esc(d.name_fa)}</li>`).join("")}
              </ol>
            </div>
            <div class="report-box">
              <strong>ب) اپیزود حاد اندام‌ها، تب و ادرار کف‌دار:</strong>
              <ol style="margin:6px 0 0;padding-right:18px;">
                ${(db.paw_differentials || []).map((d) => `<li><strong>${esc(d.probability_pct)}%</strong> — ${esc(d.name_fa)}</li>`).join("")}
              </ol>
            </div>
          </div>
        </section>

        ${db.rescue_plan ? `
        <section class="report-sec">
          <h3>۶. 🚑 چک‌لیست اولویت‌دار ویزیت پیش‌رو (صفر بیهوشی) و برنامه پیشنهادی کرم ریه</h3>
          <div class="report-box">
            <div style="color:#9f1239;font-weight:700;"><strong>پرچم احتیاط دارویی:</strong> ${esc(db.rescue_plan.allergy_flag_fa)} | منع اکید NSAID نزدیک دگزامتازون و در Scr=1.6 (ISFM/AAFP 2024).</div>
            <div style="margin-top:8px;"><strong>چک‌لیست ۸گانه ویزیت:</strong></div>
            <ul style="margin:4px 0 0;padding-right:18px;list-style:none;">
              ${(db.rescue_plan.vet_checklist || []).slice().sort((a, b) => (a.priority || 99) - (b.priority || 99)).map((c) => `<li>${c.done ? "☑" : "☐"} <strong>(${esc(c.priority)})</strong> ${esc(c.item_fa)}</li>`).join("")}
            </ul>
            <div style="margin-top:8px;"><strong>ریتم پیشنهادی کرم ریه (Profender روز ۰ و ۱۴ پس از بائرمن ۳ روزه — پوشش همزمان A. abstrusus و T. brevior):</strong></div>
            <ol style="margin:4px 0 0;padding-right:18px;">
              ${(db.rescue_plan.lungworm_protocol?.steps || []).map((st) => `<li><strong>${esc(st.day_fa)}:</strong> ${esc(st.action_fa)}</li>`).join("")}
            </ol>
          </div>
        </section>` : ""}

        <section class="report-sec">
          <h3>۷. آخرین ثبت‌های پایش روزانه</h3>
          <table>
            <thead><tr><th scope="col">تاریخ</th><th scope="col">تب</th><th scope="col">تنفس</th><th scope="col">ضربان</th><th scope="col">ورم (۰–۵)</th><th scope="col">توضیحات</th></tr></thead>
            <tbody>
              ${(db.daily_logs || []).map((l) => `<tr><td>${esc(l.date)}</td><td>${esc(l.temp || "—")}</td><td class="num">${l.rr ?? "—"}</td><td class="num">${l.hr ?? "—"}</td><td class="num">${l.swelling_score ?? 0}/5</td><td>${esc(l.note || "")}</td></tr>`).join("")}
            </tbody>
          </table>
        </section>

        ${db.treatment_protocols ? (() => {
          const tp = db.treatment_protocols;
          const ar = tp.active_recommendation || {};
          const wKg = Number(tp.weight_kg) || 3.25;
          const activeProt = (tp.protocols || []).find((x) => x.id === ar.protocol_id) || (tp.protocols || [])[0];
          const primaryDrugs = (activeProt?.drugs || []).filter((dr) => dr.is_primary);
          return `
        <section class="report-sec">
          <h3>💊 پروتکل درمان قطعی فعال و داروهای اولویت‌دار (وزن مبنا: ${wKg} kg)</h3>
          <div class="report-box">
            <div><strong>${esc(ar.headline_fa || "")}</strong></div>
            <div style="margin-top:4px;">${esc(ar.rationale_fa || "")}</div>
            ${primaryDrugs.length ? `
              <table style="margin-top:8px;">
                <thead><tr><th>داروی ژنریک</th><th>اسامی تجاری / ایران</th><th>دوز محاسبه‌شده (${wKg} kg)</th><th>موجودی</th></tr></thead>
                <tbody>
                  ${primaryDrugs.map((dr) => {
                    const mn = dr.dose_min_mg_kg != null ? +(Number(dr.dose_min_mg_kg) * wKg).toFixed(1) : null;
                    const mx = dr.dose_max_mg_kg != null ? +(Number(dr.dose_max_mg_kg) * wKg).toFixed(1) : null;
                    const dStr = mn != null ? (mx != null && mx !== mn ? `${mn} – ${mx} mg` : `${mn} mg`) : "طبق برچسب";
                    return `<tr><td class="ltr"><strong>${esc(dr.generic_name)}</strong></td><td>${esc(dr.brands_fa)}</td><td class="ltr num">${esc(dStr)}</td><td>${esc(dr.availability_label_fa)}</td></tr>`;
                  }).join("")}
                </tbody>
              </table>` : ""}
            ${(ar.hard_blocks_fa || []).length ? `<div style="margin-top:8px;color:#9f1239;"><strong>خط قرمزهای ایمنی:</strong> ${ar.hard_blocks_fa.map((b) => esc(b)).join(" | ")}</div>` : ""}
          </div>
        </section>`;
        })() : ""}

        <div class="report-footer">
          <span>تهیه‌شده از سامانه پرونده پزشکی پویا و تصمیم‌یار بالینی — قلی (تیله)</span>
          <span>مبتنی بر ${(db.similar_cases?.cases || []).length} مطالعه بالینی همتا (N=${(db.similar_cases?.cases || []).reduce((acc, c) => acc + (Number(c.sample_n) || 1), 0)}) و ${(db.references || []).length} منبع معتبر EBVM</span>
        </div>
      </article>
    `;

    document.getElementById("chk-report-xrays").onchange = (e) => {
      state.reportIncludeXrays = e.target.checked;
      renderReport();
    };
    document.getElementById("btn-print-report").onclick = () => window.print();
    document.getElementById("btn-copy-vet-txt").onclick = async () => {
      try {
        await navigator.clipboard.writeText(buildPlainVetSummary());
        toast("✅ خلاصه متنی ممیزی‌شده برای ارسال به دامپزشک کپی شد.");
      } catch (_) {
        toast("کپی خودکار مجاز نبود؛ از پرینت یا انتخاب متن استفاده کنید.");
      }
    };
  }

  /* ==================== CRUD MODAL HELPERS ==================== */
  function openDailyLogModal(existing) {
    openFormModal(existing ? "ویرایش پایش روزانه" : "ثبت پایش روزانه جدید", [
      { name: "date", label: "تاریخ", value: existing?.date || new Date().toLocaleDateString("fa-IR"), required: true },
      { name: "temp", label: "دما / تب (درجه یا توضیح)", value: existing?.temp || "", placeholder: "مثلاً ۳۸٫۷ یا طبیعی" },
      { name: "rr", label: "تنفس در خواب (عدد در دقیقه)", type: "number", value: existing?.rr ?? "" },
      { name: "hr", label: "ضربان قلب در استراحت (bpm)", type: "number", value: existing?.hr ?? "" },
      { name: "swelling_score", label: "شدت ورم پنجه‌ها (۰ تا ۵)", type: "number", value: existing?.swelling_score ?? 0 },
      { name: "appetite", label: "اشتها", type: "select", value: existing?.appetite || "خوب", options: [{ value: "عالی", label: "عالی" }, { value: "خوب", label: "خوب" }, { value: "متوسط", label: "متوسط" }, { value: "کم", label: "کم" }, { value: "امتناع کامل", label: "امتناع کامل" }] },
      { name: "cough", label: "سرفه", type: "select", value: existing?.cough || "خیر", options: [{ value: "خیر", label: "خیر" }, { value: "تک‌وتوک", label: "تک‌وتوک" }, { value: "زیاد", label: "زیاد" }] },
      { name: "twitch", label: "پرش دست / خشکی پای عقب", value: existing?.twitch || "خیر" },
      { name: "note", label: "یادداشت و مشاهدات", type: "textarea", value: existing?.note || "", full: true }
    ], async (fd) => {
      const rec = {
        id: existing ? existing.id : uid("log"),
        date: fd.date,
        temp: fd.temp,
        rr: fd.rr !== "" ? Number(fd.rr) : null,
        hr: fd.hr !== "" ? Number(fd.hr) : null,
        swelling_score: fd.swelling_score !== "" ? Number(fd.swelling_score) : 0,
        appetite: fd.appetite,
        cough: fd.cough,
        twitch: fd.twitch,
        note: fd.note
      };
      if (existing) Object.assign(existing, rec);
      else D().daily_logs.push(rec);
      await dbm.commitLocal("log_saved");
      renderOverview();
      toast("پایش روزانه ذخیره شد.");
    });
  }

  function openWeightModal(existing) {
    openFormModal(existing ? "ویرایش وزن" : "ثبت وزن جدید", [
      { name: "date", label: "تاریخ (شمسی)", value: existing?.date || new Date().toLocaleDateString("fa-IR"), required: true },
      { name: "date_iso", label: "تاریخ مرتب‌سازی (میلادی)", type: "date", value: existing?.date_iso || new Date().toISOString().slice(0, 10), required: true },
      { name: "kg", label: "وزن (کیلوگرم)", type: "number", step: "0.05", value: existing?.kg ?? "", required: true },
      { name: "source", label: "منبع ثبت", value: existing?.source || "ترازو منزل / کلینیک" },
      { name: "note", label: "یادداشت", type: "textarea", value: existing?.note || "", full: true }
    ], async (fd) => {
      const rec = {
        id: existing ? existing.id : uid("w"),
        date: fd.date,
        date_iso: fd.date_iso,
        kg: Number(fd.kg),
        source: fd.source,
        note: fd.note
      };
      if (existing) Object.assign(existing, rec);
      else D().weights.push(rec);
      state.calcWeightKg = Number(fd.kg) || state.calcWeightKg;
      await dbm.commitLocal("weight_saved");
      renderHeader();
      renderOverview();
      renderCertainty();
      toast("وزن ذخیره شد.");
    });
  }

  function openMedModal(existing) {
    openFormModal(existing ? "ویرایش دارو" : "افزودن دارو یا درمان جدید", [
      { name: "date", label: "تاریخ", value: existing?.date || "", required: true },
      { name: "drug", label: "نام دارو و دوز", value: existing?.drug || "", required: true },
      { name: "class", label: "گروه دارویی", value: existing?.class || "" },
      { name: "actual_usage", label: "میزان مصرف واقعی", value: existing?.actual_usage || "" },
      { name: "clinical_response", label: "پاسخ بالینی", value: existing?.clinical_response || "" },
      { name: "xray_response", label: "پاسخ رادیوگرافی", value: existing?.xray_response || "نامشخص" },
      { name: "risk_note", label: "نکته یا هشدار ایمنی", type: "textarea", value: existing?.risk_note || "", full: true }
    ], async (fd) => {
      const rec = { id: existing ? existing.id : uid("med"), ...fd };
      if (existing) Object.assign(existing, rec);
      else D().medications.push(rec);
      await dbm.commitLocal("med_saved");
      renderOverview();
      toast("دارو ذخیره شد.");
    });
  }

  function openNewLabModal() {
    openFormModal("ثبت نتیجه آزمایش جدید", [
      { name: "title", label: "عنوان آزمایش", placeholder: "مثلاً CBC + آزمایش ادرار جدید", required: true },
      { name: "date", label: "تاریخ (شمسی)", value: new Date().toLocaleDateString("fa-IR"), required: true },
      { name: "clinic", label: "کلینیک / آزمایشگاه", value: "" },
      { name: "HCT", label: "HCT (%)", type: "number", step: "0.1" },
      { name: "RBC", label: "RBC (×10⁶)", type: "number", step: "0.01" },
      { name: "Hb", label: "Hb (g/dL)", type: "number", step: "0.1" },
      { name: "WBC", label: "WBC (×10³)", type: "number", step: "0.1" },
      { name: "Seg", label: "Seg (%)", type: "number", step: "1" },
      { name: "Band", label: "Band (%)", type: "number", step: "1" },
      { name: "Lym", label: "Lym (%)", type: "number", step: "1" },
      { name: "Eos", label: "Eos (%)", type: "number", step: "1" },
      { name: "PLT", label: "PLT (×10³)", type: "number", step: "1" },
      { name: "note", label: "توضیحات / UPC / SpO2 / بیوشیمی", type: "textarea", full: true }
    ], async (fd) => {
      const cbc = {};
      for (const k of ["HCT", "RBC", "Hb", "WBC", "Seg", "Band", "Lym", "Eos", "PLT"]) {
        if (fd[k] !== "") cbc[k] = { value: Number(fd[k]), ref: "", unit: "", flag: "normal" };
      }
      D().labs.push({
        id: uid("lab"),
        title: fd.title,
        date: fd.date,
        date_iso: new Date().toISOString().slice(0, 10),
        clinic: fd.clinic,
        cbc,
        biochem: {},
        note: fd.note
      });
      await dbm.commitLocal("lab_saved");
      renderOverview();
      toast("آزمایش جدید ذخیره شد.");
    });
  }

  function openTimelineModal(existing) {
    openFormModal(existing ? "ویرایش رویداد تایم‌لاین" : "افزودن رویداد جدید به تایم‌لاین", [
      { name: "date", label: "تاریخ", value: existing?.date || new Date().toLocaleDateString("fa-IR"), required: true },
      { name: "category", label: "دسته‌بندی", type: "select", value: existing?.category || "care", options: [
        { value: "care", label: "مراقبت و پیگیری" },
        { value: "xray", label: "تصویربرداری" },
        { value: "lab", label: "آزمایش" },
        { value: "med", label: "دارو / درمان" },
        { value: "crisis", label: "بحران حاد" }
      ]},
      { name: "title", label: "عنوان رویداد", value: existing?.title || "", required: true, full: true },
      { name: "badge", label: "برچسب کوتاه", value: existing?.badge || "به‌روزرسانی" },
      { name: "happened", label: "اتفاقاتی که افتاده (هر مورد در یک خط)", type: "textarea", value: (existing?.happened || []).join("\n"), full: true },
      { name: "missed", label: "موارد جاافتاده (هر مورد در یک خط)", type: "textarea", value: (existing?.missed || []).join("\n"), full: true },
      { name: "analysis", label: "نظر تخصصی و تحلیل", type: "textarea", value: existing?.analysis || "", full: true }
    ], async (fd) => {
      const splitLines = (s) => String(s || "").split("\n").map((l) => l.trim()).filter(Boolean);
      const rec = {
        id: existing ? existing.id : uid("tl"),
        date: fd.date,
        category: fd.category,
        title: fd.title,
        badge: fd.badge,
        media_ids: existing ? (existing.media_ids || []) : [],
        happened: splitLines(fd.happened),
        missed: splitLines(fd.missed),
        analysis: fd.analysis
      };
      if (existing) Object.assign(existing, rec);
      else D().timeline.push(rec);
      state.selectedTimelineId = rec.id;
      await dbm.commitLocal("tl_saved");
      renderTimeline();
      toast("رویداد تایم‌لاین ذخیره شد.");
    });
  }

  function openUploadModal(tlItem) {
    openFormModal(`آپلود فایل برای: ${tlItem.title}`, [
      { name: "file", label: "انتخاب تصویر، PDF، فایل صوتی یا سند", type: "file", accept: "image/*,application/pdf,audio/*,.doc,.docx,.txt", required: true, full: true },
      { name: "title", label: "عنوان فایل", placeholder: "مثلاً عکس پنجه‌ها / برگ آزمایش جدید", required: true },
      { name: "category", label: "نوع فایل", type: "select", value: "radiograph", options: [
        { value: "radiograph", label: "رادیوگرافی / تصویر بالینی (اضافه به مقایسه‌گر)" },
        { value: "lab", label: "برگه آزمایش" },
        { value: "rx", label: "نسخه" },
        { value: "doc", label: "سند / PDF / صوت" }
      ]},
      { name: "date", label: "تاریخ", value: tlItem.date || new Date().toLocaleDateString("fa-IR") },
      { name: "clinic", label: "کلینیک / منبع", value: "" },
      { name: "caption", label: "توضیح / کپشن", type: "textarea", full: true }
    ], async (fd, formEl) => {
      const fileInput = formEl.querySelector('input[type="file"]');
      const file = fileInput?.files?.[0];
      if (!file) throw new Error("لطفاً یک فایل انتخاب کنید.");
      const mediaItem = await dbm.saveUpload(file, {
        title: fd.title,
        date: fd.date,
        category: fd.category,
        clinic: fd.clinic,
        caption: fd.caption
      });
      tlItem.media_ids = tlItem.media_ids || [];
      tlItem.media_ids.push(mediaItem.id);
      await dbm.commitLocal("tl_media_linked");
      renderHeader();
      renderTimeline();
      renderOverview();
      toast("✅ فایل با موفقیت در حافظه ذخیره شد. برای ثبت دائمی، همگام‌سازی گیت‌هاب را بزنید.");
    });
  }

  function openCloudModal(existing) {
    openFormModal(existing ? "ویرایش گره ابر داده" : "افزودن گره جدید", [
      { name: "label", label: "عنوان کوتاه", value: existing?.label || "", required: true },
      { name: "cat", label: "دسته‌بندی", type: "select", value: existing?.cat || "blind", options: [
        { value: "blind", label: "🔴 نقطه کور / کم‌توجهی" },
        { value: "over", label: "🟠 بیش‌ازحد تمرکزشده" },
        { value: "good", label: "🟢 شاهد مثبت" },
        { value: "risk", label: "🔵 ریسک دارویی / تناقض" }
      ]},
      { name: "clinic_attn", label: "توجه فعلی کلینیک (%)", type: "number", value: existing?.clinic_attn ?? 10 },
      { name: "true_imp", label: "اهمیت واقعی علمی (%)", type: "number", value: existing?.true_imp ?? 80 },
      { name: "size", label: "وزن نمایشی حباب (60–100)", type: "number", value: existing?.size ?? 80 },
      { name: "detail", label: "توضیح تخصصی", type: "textarea", value: existing?.detail || "", full: true }
    ], async (fd) => {
      const rec = {
        id: existing ? existing.id : uid("dc"),
        label: fd.label,
        cat: fd.cat,
        clinic_attn: Math.max(0, Math.min(100, +fd.clinic_attn || 0)),
        true_imp: Math.max(0, Math.min(100, +fd.true_imp || 0)),
        size: Math.max(55, Math.min(105, +fd.size || 75)),
        detail: fd.detail
      };
      if (existing) Object.assign(existing, rec);
      else D().data_cloud.push(rec);
      state.selectedCloudId = rec.id;
      await dbm.commitLocal("cloud_saved");
      renderDataCloud();
      toast("ذخیره شد.");
    });
  }

  function openGapModal(existing) {
    openFormModal(existing ? "ویرایش شاخص شکاف توجه" : "افزودن شاخص جدید", [
      { name: "label", label: "عنوان شاخص", value: existing?.label || "", required: true, full: true },
      { name: "clinic_pct", label: "توجه کلینیک (%)", type: "number", value: existing?.clinic_pct ?? 10 },
      { name: "true_pct", label: "اهمیت واقعی (%)", type: "number", value: existing?.true_pct ?? 80 }
    ], async (fd) => {
      const rec = {
        id: existing ? existing.id : uid("ag"),
        label: fd.label,
        clinic_pct: Math.max(0, Math.min(100, +fd.clinic_pct || 0)),
        true_pct: Math.max(0, Math.min(100, +fd.true_pct || 0))
      };
      if (existing) Object.assign(existing, rec);
      else D().attention_gap.push(rec);
      await dbm.commitLocal("gap_saved");
      renderDataCloud();
      toast("ذخیره شد.");
    });
  }

  function openDiffModal(listKey, existing) {
    openFormModal(existing ? "ویرایش تشخیص افتراقی" : "افزودن تشخیص افتراقی", [
      { name: "name_fa", label: "نام تشخیص", value: existing?.name_fa || "", required: true, full: true },
      { name: "probability_pct", label: "درصد احتمال (%)", type: "number", value: existing?.probability_pct ?? 10, required: true },
      { name: "source_ref", label: "منبع", value: existing?.source_ref || "" },
      { name: "evidence_for_fa", label: "شواهد موافق (هر مورد در یک خط)", type: "textarea", value: (existing?.evidence_for_fa || []).join("\n"), full: true },
      { name: "evidence_against_fa", label: "شواهد مخالف (هر مورد در یک خط)", type: "textarea", value: (existing?.evidence_against_fa || []).join("\n"), full: true },
      { name: "confirming_test_fa", label: "آزمایش تاییدکننده", value: existing?.confirming_test_fa || "", full: true }
    ], async (fd) => {
      const splitL = (s) => String(s || "").split("\n").map((x) => x.trim()).filter(Boolean);
      const rec = {
        id: existing ? existing.id : uid("diff"),
        rank: existing?.rank || 1,
        name_fa: fd.name_fa,
        probability_pct: Math.max(0, Math.min(100, +fd.probability_pct || 0)),
        source_ref: fd.source_ref,
        evidence_for_fa: splitL(fd.evidence_for_fa),
        evidence_against_fa: splitL(fd.evidence_against_fa),
        confirming_test_fa: fd.confirming_test_fa
      };
      if (existing) Object.assign(existing, rec);
      else D()[listKey].push(rec);
      await dbm.commitLocal("diff_saved");
      renderAnalysis();
    });
  }

  function openNoteModal(existing) {
    openFormModal(existing ? "ویرایش یادداشت" : "افزودن یادداشت بالینی", [
      { name: "date", label: "تاریخ", value: existing?.date || new Date().toLocaleDateString("fa-IR"), required: true },
      { name: "author", label: "ثبت‌کننده / دامپزشک", value: existing?.author || "صاحب پرونده", required: true },
      { name: "text", label: "متن یادداشت", type: "textarea", value: existing?.text || "", required: true, full: true }
    ], async (fd) => {
      const rec = { id: existing ? existing.id : uid("note"), ...fd };
      if (existing) Object.assign(existing, rec);
      else D().clinical_notes.push(rec);
      await dbm.commitLocal("note_saved");
      renderAnalysis();
    });
  }

  function openAddCaseModal() {
    const cats = (D().similar_cases?.categories || []).map((c) => ({ value: c.id, label: c.short_fa }));
    openFormModal("افزودن کیس یا مطالعه همتای جدید", [
      { name: "title_fa", label: "عنوان مطالعه / کیس", required: true, full: true },
      { name: "category_id", label: "دسته‌بندی", type: "select", value: cats[0]?.value || "lungworm", options: cats },
      { name: "match_pct", label: "درصد تطابق با قلی (%)", type: "number", value: 80, required: true },
      { name: "sample_n", label: "حجم نمونه گربه‌ها (N)", type: "number", value: 1 },
      { name: "outcome", label: "نتیجه نهایی", type: "select", value: "cured", options: [
        { value: "cured", label: "✅ بهبود کامل" },
        { value: "controlled", label: "🩺 قابل کنترل" },
        { value: "fatal_lesson", label: "⚠️ درس عبرت" }
      ]},
      { name: "outcome_label_fa", label: "برچسب کوتاه نتیجه", value: "بهبود کامل" },
      { name: "citation", label: "نویسنده / ژورنال / سال", required: true, full: true },
      { name: "url", label: "لینک معتبر مقاله (https://...)", ltr: true, required: true, full: true },
      { name: "signalment", label: "سن و مشخصات گربه کیس", full: true },
      { name: "similarities_fa", label: "شباهت‌ها با قلی (هر مورد در یک خط)", type: "textarea", full: true },
      { name: "differences_fa", label: "تفاوت‌ها با قلی (هر مورد در یک خط)", type: "textarea", full: true },
      { name: "diagnostics_fa", label: "روند تشخیصی", type: "textarea", full: true },
      { name: "drugs", label: "پروتکل دارویی و دوز", type: "textarea", full: true },
      { name: "duration", label: "مدت درمان" },
      { name: "caution", label: "هشدار کلیدی" },
      { name: "prognosis_fa", label: "پیش‌آگهی", full: true },
      { name: "recovery_course_fa", label: "سیر بهبودی واقعی", type: "textarea", full: true },
      { name: "takeaway_for_qoli_fa", label: "کاربرد مستقیم برای قلی", type: "textarea", full: true }
    ], async (fd) => {
      const splitL = (s) => String(s || "").split("\n").map((x) => x.trim()).filter(Boolean);
      const rec = {
        id: uid("case"),
        category_id: fd.category_id,
        title_fa: fd.title_fa,
        citation: fd.citation,
        url: fd.url,
        signalment: fd.signalment,
        sample_n: Math.max(1, Number(fd.sample_n) || 1),
        study_type_fa: Number(fd.sample_n) > 1 ? `مطالعه (n=${fd.sample_n})` : "گزارش کیس",
        match_pct: Math.max(0, Math.min(100, +fd.match_pct || 75)),
        outcome: fd.outcome,
        outcome_label_fa: fd.outcome_label_fa,
        prognosis_fa: fd.prognosis_fa,
        fingerprint: [2, 2, 1, 2, 1, 1, 1, 0, 2, 2],
        similarities_fa: splitL(fd.similarities_fa),
        differences_fa: splitL(fd.differences_fa),
        diagnostics_fa: fd.diagnostics_fa,
        protocol: { drugs: fd.drugs, duration: fd.duration, monitoring: "پایش با دامپزشک معالج", caution: fd.caution },
        recovery_course_fa: fd.recovery_course_fa,
        takeaway_for_qoli_fa: fd.takeaway_for_qoli_fa
      };
      D().similar_cases.cases.unshift(rec);
      state.openCaseIds.add(rec.id);
      await dbm.commitLocal("case_added");
      renderHeader();
      renderSimilarCases();
      toast("مطالعه جدید اضافه شد.");
    });
  }

  function openModelOpinionModal(existing) {
    const splitL = (s) => String(s || "").split("\n").map((x) => x.trim()).filter(Boolean);
    openFormModal(existing ? "ویرایش نظر مدل" : "افزودن نظر مدل جدید (قابل سفارشی‌سازی)", [
      { name: "model_name", label: "نام مدل (مثلاً نئون، کربن، کلاود، GPT، دامپزشک)", value: existing?.model_name || "", required: true },
      { name: "provider_tag", label: "عنوان نوبت / نقش", value: existing?.provider_tag || "مشاوره تخصصی جدید" },
      { name: "date_fa", label: "تاریخ ثبت", value: existing?.date_fa || new Date().toLocaleDateString("fa-IR"), required: true },
      { name: "accent_color", label: "رنگ شاخص کارت", type: "select", value: existing?.accent_color || "#0f766e", options: [
        { value: "#0f766e", label: "سبز-آبی کلینیکی (کربن)" },
        { value: "#0d6e66", label: "سبز فیروزه‌ای بالینی (نئون)" },
        { value: "#c26a2b", label: "نارنجی گرم (کلاود)" },
        { value: "#1d4ed8", label: "آبی کبالت" },
        { value: "#0369a1", label: "آبی اقیانوسی" },
        { value: "#047857", label: "سبز زمردی (دامپزشک)" },
        { value: "#be123c", label: "زرشکی (هشدار)" }
      ]},
      { name: "stance_fa", label: "موضع کوتاه / تیتر اصلی", value: existing?.stance_fa || "", full: true, required: true },
      { name: "summary_fa", label: "خلاصه تحلیل", type: "textarea", value: existing?.summary_fa || "", full: true, required: true },
      { name: "top_hypotheses", label: "فرضیه‌های اصلی (هر مورد در یک خط)", type: "textarea", value: (existing?.top_hypotheses || []).join("\n"), full: true },
      { name: "action_plan", label: "برنامه اقدام پیشنهادی (هر مورد در یک خط)", type: "textarea", value: (existing?.action_plan || []).join("\n"), full: true },
      { name: "cautions", label: "هشدارها و محدودیت‌ها (هر مورد در یک خط)", type: "textarea", value: (existing?.cautions || []).join("\n"), full: true },
      { name: "strengths_or_notes_fa", label: "نکته تکمیلی / ارزش افزوده", value: existing?.strengths_or_notes_fa || "", full: true },
      { name: "raw_quote_fa", label: "متن کامل یا نقل‌قول مستقیم مدل (اختیاری)", type: "textarea", value: existing?.raw_quote_fa || "", full: true }
    ], async (fd) => {
      const rec = {
        id: existing ? existing.id : uid("mo"),
        model_name: fd.model_name,
        provider_tag: fd.provider_tag,
        accent_color: fd.accent_color || "#0f766e",
        date_fa: fd.date_fa,
        stance_fa: fd.stance_fa,
        summary_fa: fd.summary_fa,
        top_hypotheses: splitL(fd.top_hypotheses),
        action_plan: splitL(fd.action_plan),
        cautions: splitL(fd.cautions),
        strengths_or_notes_fa: fd.strengths_or_notes_fa,
        raw_quote_fa: fd.raw_quote_fa
      };
      if (!D().model_opinions) D().model_opinions = { title_fa: "نظرات مدل‌ها", subtitle_fa: "", consensus_matrix: [], entries: [] };
      if (existing) Object.assign(existing, rec);
      else {
        D().model_opinions.entries.unshift(rec);
        state.openModelIds.add(rec.id);
      }
      await dbm.commitLocal(existing ? "model_opinion_updated" : "model_opinion_added");
      renderModelOpinions();
      updateHeaderSummary();
      toast(existing ? "نظر مدل به‌روزرسانی شد." : "نظر مدل جدید اضافه شد.");
    });
  }

  function openConsensusRowModal() {
    openFormModal("افزودن ردیف جدید به ماتریس مقایسه", [
      { name: "topic_fa", label: "موضوع بالینی", required: true, full: true },
      { name: "status", label: "وضعیت اجماع", type: "select", value: "consensus", options: [
        { value: "consensus", label: "✅ اجماع کامل" },
        { value: "refined", label: "🔧 تکمیل / اصلاح" },
        { value: "divergent", label: "⚖️ اختلاف نظر" }
      ]},
      { name: "status_label_fa", label: "برچسب وضعیت", value: "✅ اجماع کامل", required: true },
      { name: "carbon_view_fa", label: "نظر کربن (ممیزی کمّی/تناسبی — اختیاری)", type: "textarea", full: true },
      { name: "neon_view_fa", label: "نظر نئون / مدل اول", type: "textarea", full: true, required: true },
      { name: "claude_view_fa", label: "نظر کلاود / مدل دوم", type: "textarea", full: true, required: true },
      { name: "clinical_verdict_fa", label: "جمع‌بندی عملیاتی برای دامپزشک", type: "textarea", full: true, required: true }
    ], async (fd) => {
      if (!D().model_opinions.consensus_matrix) D().model_opinions.consensus_matrix = [];
      D().model_opinions.consensus_matrix.push({
        id: uid("cm"),
        topic_fa: fd.topic_fa,
        status: fd.status,
        status_label_fa: fd.status_label_fa,
        ...(fd.carbon_view_fa ? { carbon_view_fa: fd.carbon_view_fa } : {}),
        neon_view_fa: fd.neon_view_fa,
        claude_view_fa: fd.claude_view_fa,
        clinical_verdict_fa: fd.clinical_verdict_fa
      });
      await dbm.commitLocal("consensus_row_added");
      renderModelOpinions();
      toast("ردیف مقایسه اضافه شد.");
    });
  }

  function openRescueChecklistModal() {
    const nextPri = (D().rescue_plan?.vet_checklist || []).length + 1;
    openFormModal("افزودن مورد به چک‌لیست ویزیت", [
      { name: "priority", label: "اولویت (عدد)", type: "number", value: nextPri, required: true },
      { name: "item_fa", label: "شرح اقدام یا سؤال از دامپزشک", type: "textarea", full: true, required: true }
    ], async (fd) => {
      if (!D().rescue_plan.vet_checklist) D().rescue_plan.vet_checklist = [];
      D().rescue_plan.vet_checklist.push({
        id: uid("rc"),
        priority: Number(fd.priority) || nextPri,
        item_fa: fd.item_fa,
        done: false
      });
      await dbm.commitLocal("rescue_check_added");
      renderRescuePlan();
      renderReport();
      toast("مورد جدید به چک‌لیست اضافه شد.");
    });
  }

  function openRescueNoteModal() {
    openFormModal("افزودن یادداشت برنامه نجات", [
      { name: "date", label: "تاریخ", value: new Date().toLocaleDateString("fa-IR"), required: true },
      { name: "text", label: "یادداشت", type: "textarea", full: true, required: true }
    ], async (fd) => {
      if (!D().rescue_plan.notes) D().rescue_plan.notes = [];
      D().rescue_plan.notes.unshift({
        id: uid("rn"),
        date: fd.date,
        text: fd.text
      });
      await dbm.commitLocal("rescue_note_added");
      renderRescuePlan();
      toast("یادداشت ذخیره شد.");
    });
  }

  /* ==================== TAB 10: DEFINITIVE TREATMENT PROTOCOLS ==================== */
  function calcDoseRange(drug, kg) {
    const w = Number(kg);
    if (!w || w <= 0 || drug.dose_min_mg_kg == null || drug.dose_min_mg_kg === "") return "طبق برچسب / وزن";
    const mn = +(Number(drug.dose_min_mg_kg) * w).toFixed(1);
    const mx = (drug.dose_max_mg_kg != null && drug.dose_max_mg_kg !== "") ? +(Number(drug.dose_max_mg_kg) * w).toFixed(1) : mn;
    const unit = (drug.dose_unit || "mg/kg").split("/")[0] || "mg";
    return mn !== mx ? `${mn} – ${mx} ${unit}` : `${mn} ${unit}`;
  }

  function renderTreatmentProtocols() {
    const container = document.getElementById("tab-treatment");
    if (!container) return;
    const db = D();
    const tp = db.treatment_protocols;
    if (!tp) {
      container.innerHTML = `<div class="card"><p style="color:var(--text-soft);">بخش پروتکل درمان قطعی هنوز در دیتابیس ثبت نشده است.</p></div>`;
      return;
    }

    const protocols = (tp.protocols || []).slice().sort((a, b) => (Number(a.priority) || 99) - (Number(b.priority) || 99));
    const ar = tp.active_recommendation || {};
    const wKg = Number(tp.weight_kg) || Number(state.calcWeightKg) || 3.25;
    const totalDrugs = protocols.reduce((acc, p) => acc + (p.drugs || []).length, 0);
    const localDrugs = protocols.reduce((acc, p) => acc + (p.drugs || []).filter((d) => d.availability_level === "high_local").length, 0);
    const q = (state.tpSearch || "").trim().toLowerCase();
    const availFilter = state.tpAvailFilter || "all";

    const STATUS_LABELS = {
      active: "پیشنهاد فعال",
      standby: "آماده‌باش (خط دوم)",
      conditional: "مشروط به تست/یافته",
      started: "شروع‌شده",
      stopped: "متوقف‌شده"
    };

    const filteredProtocols = protocols.map((p) => {
      const pMatch = !q || `${p.diagnosis_fa} ${p.entry_gate_fa} ${p.evidence_fa} ${p.status_label_fa}`.toLowerCase().includes(q);
      const drugs = (p.drugs || []).filter((dr) => {
        if (availFilter !== "all" && dr.availability_level !== availFilter) return false;
        if (!q) return true;
        if (pMatch) return true;
        return `${dr.generic_name} ${dr.brands_fa} ${dr.role_fa} ${dr.sourcing_tip_fa} ${dr.caution_fa}`.toLowerCase().includes(q);
      });
      const show = (availFilter === "all" && (!q || pMatch || drugs.length > 0)) || drugs.length > 0;
      return { protocol: p, visibleDrugs: drugs, show };
    }).filter((x) => x.show);

    const activeProtObj = protocols.find((p) => p.id === ar.protocol_id);
    const sourcing = tp.sourcing_channels || [];

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">💊 ${esc(tp.title_fa)}</h2>
            <div class="card-sub">${esc(tp.subtitle_fa)} · لوکیشن هدف: <strong>${esc(tp.location_fa || "فومن / رشت / ایران")}</strong></div>
          </div>
          <div class="no-print" style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-sm" id="btn-tp-edit-active" type="button">✏️ ویرایش پیشنهاد فعال</button>
            <button class="btn btn-primary btn-sm" id="btn-tp-add-protocol" type="button">+ افزودن پروتکل جدید</button>
          </div>
        </div>
        <div class="kpi-grid" style="margin-top:8px;">
          <div class="kpi-card" style="border-top-color:var(--emerald);">
            <div class="kpi-label">تعداد پروتکل‌ها</div>
            <div class="kpi-value num">${protocols.length}</div>
            <div class="kpi-sub">مرتب‌شده بر اساس اولویت بیزی</div>
          </div>
          <div class="kpi-card" style="border-top-color:var(--blue);">
            <div class="kpi-label">داروهای ثبت‌شده</div>
            <div class="kpi-value num">${totalDrugs}</div>
            <div class="kpi-sub">با برندهای ایران و جهان</div>
          </div>
          <div class="kpi-card" style="border-top-color:var(--primary);">
            <div class="kpi-label">دسترسی فوری فومن/رشت</div>
            <div class="kpi-value num">${localDrugs}</div>
            <div class="kpi-sub">از ${totalDrugs} داروی لیست‌شده</div>
          </div>
          <div class="kpi-card" style="border-top-color:var(--amber);">
            <div class="kpi-label">وزن مبنای دوز</div>
            <div class="kpi-value num ltr">${wKg} kg</div>
            <div class="kpi-sub">قابل تغییر و ذخیره زنده</div>
          </div>
        </div>
        <div style="margin-top:10px;font-size:12.2px;color:var(--text-soft);">${esc(tp.disclaimer_fa || "")}</div>
      </div>

      <div class="tp-hero">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:10px;">
          <div style="min-width:0;flex:1;">
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:6px;">
              <span class="badge badge-emerald">⭐ پیشنهاد فعال</span>
              ${activeProtObj ? `<span class="badge badge-primary">اولویت ${esc(activeProtObj.priority)} · احتمال ${esc(activeProtObj.probability_pct)}%</span>` : ""}
            </div>
            <h3 style="margin:0 0 6px;font-size:16px;font-weight:800;color:var(--text);">${esc(ar.headline_fa || "پیشنهاد فعالی انتخاب نشده")}</h3>
            <p style="margin:0;font-size:13px;color:var(--text-muted);line-height:1.7;">${esc(ar.rationale_fa || "")}</p>
          </div>
        </div>
        <div class="grid-2" style="gap:12px;margin-top:12px;">
          <div class="report-box" style="background:var(--surface);">
            <strong style="display:block;margin-bottom:6px;">🧭 گام‌های اجرایی پیشنهاد فعال:</strong>
            <ol class="tp-hero-steps">
              ${(ar.immediate_steps_fa || []).map((st) => `<li>${esc(st)}</li>`).join("")}
            </ol>
          </div>
          <div class="tp-hero-blocks">
            <strong style="color:var(--rose);">🛑 خط قرمزهای قطعی ایمنی:</strong>
            <ul>
              ${(ar.hard_blocks_fa || []).map((hb) => `<li>${esc(hb)}</li>`).join("")}
            </ul>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="tp-weight-bar no-print">
          <div class="tp-weight-group">
            <label for="inp-tp-weight" style="font-size:12.8px;font-weight:800;color:var(--text);">⚖️ وزن قلی (kg) برای محاسبه دوز:</label>
            <input class="input tp-weight-inp ltr" id="inp-tp-weight" type="number" step="0.05" min="0.5" max="15" value="${esc(wKg)}">
            ${[3.0, 3.25, 3.5, 4.0].map((v) => `<button class="btn btn-xs ${Math.abs(wKg - v) < 0.01 ? "btn-primary" : ""}" type="button" data-tp-preset-w="${v}">${v}</button>`).join("")}
            <button class="btn btn-sm btn-soft" id="btn-tp-save-weight" type="button">💾 ذخیره وزن</button>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="btn btn-sm" id="btn-tp-expand-all" type="button">باز کردن همه</button>
            <button class="btn btn-sm" id="btn-tp-collapse-all" type="button">بستن همه</button>
          </div>
        </div>

        <div class="model-toolbar no-print">
          <div class="filter-row" style="margin:0;">
            <button class="filter-pill ${availFilter === "all" ? "active" : ""}" type="button" data-tp-avail="all">همه دسترسی‌ها (${totalDrugs})</button>
            <button class="filter-pill ${availFilter === "high_local" ? "active" : ""}" type="button" data-tp-avail="high_local">🟢 فومن / رشت</button>
            <button class="filter-pill ${availFilter === "rasht_online" ? "active" : ""}" type="button" data-tp-avail="rasht_online">🔵 رشت / آنلاین ایران</button>
            <button class="filter-pill ${availFilter === "limited_import" ? "active" : ""}" type="button" data-tp-avail="limited_import">🟠 وارداتی محدود</button>
            <button class="filter-pill ${availFilter === "tehran_special" ? "active" : ""}" type="button" data-tp-avail="tehran_special">🟣 تهران / تخصصی</button>
          </div>
          <input class="input case-search" id="inp-tp-search" type="search" placeholder="جستجو در نام دارو، برند ایرانی، تشخیص..." value="${esc(state.tpSearch)}">
        </div>

        <div>
          ${filteredProtocols.map(({ protocol: p, visibleDrugs }) => {
            const isOpen = state.openProtocolIds.has(p.id);
            const isActiveRec = ar.protocol_id === p.id;
            const badgeCls = isActiveRec || p.status === "active"
              ? "badge-emerald"
              : p.status === "standby"
                ? "badge-blue"
                : p.status === "started"
                  ? "badge-primary"
                  : p.status === "stopped"
                    ? "badge-rose"
                    : "badge-amber";
            return `
              <article class="tp-card status-${esc(p.status || "conditional")} ${isActiveRec ? "is-active" : ""} ${isOpen ? "open" : ""}" data-tp-card="${esc(p.id)}">
                <button class="tp-card-head" type="button" data-tp-toggle="${esc(p.id)}">
                  <div style="display:flex;align-items:flex-start;gap:10px;min-width:0;flex:1;">
                    <span class="tp-rank num">${esc(p.priority)}</span>
                    <div style="min-width:0;">
                      <div style="font-size:14.5px;font-weight:800;color:var(--text);">
                        ${isActiveRec ? "⭐ " : ""}${esc(p.diagnosis_fa)}
                      </div>
                      <div style="font-size:12px;color:var(--text-soft);margin-top:3px;">
                        ${esc(p.duration_fa || "")}
                      </div>
                    </div>
                  </div>
                  <div class="case-badges">
                    <span class="badge badge-primary num">احتمال ${esc(p.probability_pct)}%</span>
                    <span class="badge badge-emerald">${esc(p.cure_rate_fa || "")}</span>
                    <span class="badge ${badgeCls}">${esc(p.status_label_fa || STATUS_LABELS[p.status] || p.status)}</span>
                    <span class="tp-arrow" style="font-size:14px;color:var(--text-soft);">${isOpen ? "▴" : "▾"}</span>
                  </div>
                </button>
                <div class="tp-card-body">
                  <div class="tp-actions-bar no-print">
                    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                      ${!isActiveRec
                        ? `<button class="btn btn-xs btn-primary" type="button" data-tp-set-active="${esc(p.id)}">⭐ تنظیم به عنوان پیشنهاد فعال</button>`
                        : `<span class="badge badge-emerald">✓ این پروتکل هم‌اکنون پیشنهاد فعال است</span>`}
                      <select class="select" style="font-size:12px;padding:4px 8px;width:auto;" data-tp-status="${esc(p.id)}" aria-label="وضعیت پروتکل">
                        ${Object.entries(STATUS_LABELS).map(([val, lbl]) => `<option value="${val}" ${p.status === val ? "selected" : ""}>${esc(lbl)}</option>`).join("")}
                      </select>
                    </div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;">
                      <button class="btn btn-xs btn-soft" type="button" data-tp-add-drug="${esc(p.id)}">+ افزودن دارو</button>
                      <button class="btn btn-xs" type="button" data-tp-edit="${esc(p.id)}">✏️ ویرایش پروتکل</button>
                      <button class="btn btn-xs btn-danger" type="button" data-tp-del="${esc(p.id)}">🗑️ حذف</button>
                    </div>
                  </div>

                  <div class="tp-meta-grid">
                    <div class="tp-meta-box"><strong>🚪 گیت ورود / پیش‌نیاز تشخیصی</strong>${esc(p.entry_gate_fa || "—")}</div>
                    <div class="tp-meta-box"><strong>⏱️ مدت و برنامه پایش</strong>${esc(p.monitoring_fa || "—")}</div>
                    <div class="tp-meta-box"><strong>🔀 شرط تغییر مسیر درمانی</strong>${esc(p.switch_rule_fa || "—")}</div>
                  </div>

                  ${p.evidence_fa ? `<div style="margin-top:8px;font-size:11.8px;color:var(--text-soft);"><strong>📚 مبنای شواهد:</strong> ${esc(p.evidence_fa)}</div>` : ""}

                  <div class="tp-drug-grid">
                    ${visibleDrugs.map((dr) => `
                      <div class="tp-drug-card ${dr.is_primary ? "is-primary" : ""}">
                        <div class="tp-drug-head">
                          <div style="min-width:0;flex:1;">
                            <div class="tp-drug-name ltr" dir="ltr">${dr.is_primary ? "★ " : ""}${esc(dr.generic_name)}</div>
                            <div style="font-size:11.8px;color:var(--text-soft);margin-top:2px;">${esc(dr.role_fa || "")}</div>
                          </div>
                          <span class="tp-avail-badge tp-avail-${esc(dr.availability_level || "high_local")}">${esc(dr.availability_label_fa || dr.availability_level)}</span>
                        </div>
                        <div class="tp-dose-pill ltr" dir="ltr">💊 ${esc(calcDoseRange(dr, wKg))} @ ${esc(wKg)} kg</div>
                        <div style="font-size:12.3px;color:var(--text);"><strong>اسامی تجاری / ایران:</strong> ${esc(dr.brands_fa || "—")}</div>
                        <div style="font-size:12.2px;color:var(--text-muted);"><strong>دوز و ریتم:</strong> ${esc(dr.dose_schedule_fa || "—")}</div>
                        ${dr.practical_pack_fa ? `<div style="font-size:12px;color:var(--text-muted);"><strong>شکل عملی مصرف:</strong> ${esc(dr.practical_pack_fa)}</div>` : ""}
                        ${dr.sourcing_tip_fa ? `<div style="font-size:12px;color:var(--primary);font-weight:600;"><strong>📍 محل تأمین:</strong> ${esc(dr.sourcing_tip_fa)}</div>` : ""}
                        ${dr.caution_fa ? `<div class="tp-drug-caution">⚠️ ${esc(dr.caution_fa)}</div>` : ""}
                        <div class="no-print" style="display:flex;gap:6px;justify-content:flex-end;margin-top:auto;padding-top:4px;">
                          <button class="btn btn-xs" type="button" data-tp-edit-drug="${esc(p.id)}::${esc(dr.id)}">✏️ ویرایش</button>
                          <button class="btn btn-xs btn-danger" type="button" data-tp-del-drug="${esc(p.id)}::${esc(dr.id)}">حذف</button>
                        </div>
                      </div>
                    `).join("") || `<div class="report-box" style="grid-column:1/-1;">دارویی مطابق فیلتر فعلی در این پروتکل نیست.</div>`}
                  </div>
                </div>
              </article>
            `;
          }).join("") || `<div class="report-box" style="margin-top:10px;">پروتکلی با این فیلتر یافت نشد.</div>`}
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">📍 مسیر تأمین دارو و آزمایش در فومن، رشت و ایران (${sourcing.length})</h3>
            <div class="card-sub">می‌توانید شماره تلفن یا آدرس داروخانه‌ها و کلینیک‌های مورداعتماد خودتان را اینجا اضافه و ذخیره کنید.</div>
          </div>
          <button class="btn btn-sm btn-primary no-print" id="btn-tp-add-source" type="button">+ افزودن مرکز / داروخانه</button>
        </div>
        <div class="tp-sourcing-grid">
          ${sourcing.map((sc) => `
            <div class="tp-sourcing-card">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px;">
                <strong style="font-size:13.8px;color:var(--text);">${esc(sc.title_fa)}</strong>
                <span class="badge badge-blue">${esc(sc.city_fa || "")}</span>
              </div>
              <div style="font-size:12px;color:var(--text-soft);font-weight:700;">${esc(sc.scope_fa || "")}</div>
              <div style="font-size:12.4px;color:var(--text);line-height:1.65;">${esc(sc.items_fa || "")}</div>
              ${sc.contact_note_fa ? `<div style="font-size:12px;color:var(--text-muted);margin-top:auto;padding-top:4px;border-top:1px dashed var(--border);">💡 ${esc(sc.contact_note_fa)}</div>` : ""}
              <div class="no-print" style="display:flex;gap:6px;justify-content:flex-end;margin-top:6px;">
                <button class="btn btn-xs" type="button" data-tp-edit-src="${esc(sc.id)}">✏️ ویرایش</button>
                <button class="btn btn-xs btn-danger" type="button" data-tp-del-src="${esc(sc.id)}">حذف</button>
              </div>
            </div>
          `).join("") || `<div class="report-box">هنوز مرکزی ثبت نشده است.</div>`}
        </div>
      </div>
    `;

    // Bind events
    document.getElementById("btn-tp-edit-active").onclick = () => openActiveRecModal();
    document.getElementById("btn-tp-add-protocol").onclick = () => openProtocolModal(null);
    document.getElementById("btn-tp-add-source").onclick = () => openSourcingModal(null);

    const wInp = document.getElementById("inp-tp-weight");
    const applyLiveWeight = (val) => {
      const n = Number(val);
      if (!n || n <= 0) return;
      D().treatment_protocols.weight_kg = n;
      state.calcWeightKg = n;
      renderTreatmentProtocols();
    };
    if (wInp) {
      wInp.addEventListener("change", (e) => applyLiveWeight(e.target.value));
    }
    document.querySelectorAll("[data-tp-preset-w]").forEach((btn) => {
      btn.onclick = () => applyLiveWeight(btn.dataset.tpPresetW);
    });
    document.getElementById("btn-tp-save-weight").onclick = async () => {
      const n = Number(document.getElementById("inp-tp-weight")?.value) || wKg;
      D().treatment_protocols.weight_kg = n;
      state.calcWeightKg = n;
      await dbm.commitLocal("tp_weight_updated");
      renderTreatmentProtocols();
      renderReport();
      toast(`وزن مبنای دوز (${n} kg) ذخیره شد.`);
    };

    document.querySelectorAll("[data-tp-avail]").forEach((btn) => {
      btn.onclick = () => {
        state.tpAvailFilter = btn.dataset.tpAvail;
        renderTreatmentProtocols();
      };
    });
    const srch = document.getElementById("inp-tp-search");
    if (srch) {
      srch.oninput = (e) => {
        state.tpSearch = e.target.value;
        const pos = e.target.selectionStart;
        renderTreatmentProtocols();
        const r = document.getElementById("inp-tp-search");
        if (r) {
          r.focus();
          try { r.setSelectionRange(pos, pos); } catch (_) {}
        }
      };
    }

    document.getElementById("btn-tp-expand-all").onclick = () => {
      filteredProtocols.forEach(({ protocol }) => state.openProtocolIds.add(protocol.id));
      renderTreatmentProtocols();
    };
    document.getElementById("btn-tp-collapse-all").onclick = () => {
      state.openProtocolIds.clear();
      renderTreatmentProtocols();
    };

    document.querySelectorAll("[data-tp-toggle]").forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.tpToggle;
        if (state.openProtocolIds.has(id)) state.openProtocolIds.delete(id);
        else state.openProtocolIds.add(id);
        btn.closest(".tp-card").classList.toggle("open");
        const arr = btn.querySelector(".tp-arrow");
        if (arr) arr.textContent = state.openProtocolIds.has(id) ? "▴" : "▾";
      };
    });

    document.querySelectorAll("[data-tp-set-active]").forEach((btn) => {
      btn.onclick = async () => {
        const pid = btn.dataset.tpSetActive;
        const target = (D().treatment_protocols.protocols || []).find((x) => x.id === pid);
        if (!target) return;
        D().treatment_protocols.active_recommendation.protocol_id = pid;
        D().treatment_protocols.active_recommendation.headline_fa =
          `پیشنهاد فعال (اولویت ${target.priority}): ${target.diagnosis_fa}`;
        target.status = "active";
        target.status_label_fa = "پیشنهاد فعال";
        state.openProtocolIds.add(pid);
        await dbm.commitLocal("tp_active_changed");
        renderTreatmentProtocols();
        renderReport();
        toast("پیشنهاد فعال به‌روزرسانی شد.");
      };
    });

    document.querySelectorAll("[data-tp-status]").forEach((sel) => {
      sel.onchange = async (e) => {
        const target = (D().treatment_protocols.protocols || []).find((x) => x.id === sel.dataset.tpStatus);
        if (!target) return;
        target.status = e.target.value;
        target.status_label_fa = STATUS_LABELS[e.target.value] || e.target.value;
        await dbm.commitLocal("tp_status_changed");
        renderTreatmentProtocols();
        renderReport();
        toast("وضعیت پروتکل ذخیره شد.");
      };
    });

    document.querySelectorAll("[data-tp-edit]").forEach((btn) => {
      btn.onclick = () => {
        const p = (D().treatment_protocols.protocols || []).find((x) => x.id === btn.dataset.tpEdit);
        if (p) openProtocolModal(p);
      };
    });
    document.querySelectorAll("[data-tp-del]").forEach((btn) => {
      btn.onclick = async () => {
        if (!confirm("این پروتکل و داروهای داخلش حذف شود؟")) return;
        const pid = btn.dataset.tpDel;
        D().treatment_protocols.protocols = D().treatment_protocols.protocols.filter((x) => x.id !== pid);
        if (D().treatment_protocols.active_recommendation?.protocol_id === pid) {
          D().treatment_protocols.active_recommendation.protocol_id = D().treatment_protocols.protocols[0]?.id || "";
        }
        await dbm.commitLocal("tp_protocol_deleted");
        renderHeader();
        renderTreatmentProtocols();
        renderReport();
        toast("پروتکل حذف شد.");
      };
    });

    document.querySelectorAll("[data-tp-add-drug]").forEach((btn) => {
      btn.onclick = () => openProtocolDrugModal(btn.dataset.tpAddDrug, null);
    });
    document.querySelectorAll("[data-tp-edit-drug]").forEach((btn) => {
      btn.onclick = () => {
        const [pid, did] = btn.dataset.tpEditDrug.split("::");
        const p = (D().treatment_protocols.protocols || []).find((x) => x.id === pid);
        const dr = (p?.drugs || []).find((x) => x.id === did);
        if (p && dr) openProtocolDrugModal(pid, dr);
      };
    });
    document.querySelectorAll("[data-tp-del-drug]").forEach((btn) => {
      btn.onclick = async () => {
        if (!confirm("این دارو از پروتکل حذف شود؟")) return;
        const [pid, did] = btn.dataset.tpDelDrug.split("::");
        const p = (D().treatment_protocols.protocols || []).find((x) => x.id === pid);
        if (!p) return;
        p.drugs = (p.drugs || []).filter((x) => x.id !== did);
        await dbm.commitLocal("tp_drug_deleted");
        renderTreatmentProtocols();
        renderReport();
        toast("دارو حذف شد.");
      };
    });

    document.querySelectorAll("[data-tp-edit-src]").forEach((btn) => {
      btn.onclick = () => {
        const sc = (D().treatment_protocols.sourcing_channels || []).find((x) => x.id === btn.dataset.tpEditSrc);
        if (sc) openSourcingModal(sc);
      };
    });
    document.querySelectorAll("[data-tp-del-src]").forEach((btn) => {
      btn.onclick = async () => {
        if (!confirm("این مرکز تأمین حذف شود؟")) return;
        D().treatment_protocols.sourcing_channels = (D().treatment_protocols.sourcing_channels || []).filter((x) => x.id !== btn.dataset.tpDelSrc);
        await dbm.commitLocal("tp_source_deleted");
        renderTreatmentProtocols();
        toast("مرکز تأمین حذف شد.");
      };
    });
  }

  function openActiveRecModal() {
    const tp = D().treatment_protocols;
    const ar = tp.active_recommendation || {};
    const opts = (tp.protocols || []).map((p) => ({ value: p.id, label: `اولویت ${p.priority}: ${p.diagnosis_fa}` }));
    openFormModal("ویرایش پیشنهاد فعال درمانی", [
      { name: "protocol_id", label: "پروتکل انتخاب‌شده", type: "select", value: ar.protocol_id || opts[0]?.value || "", options: opts, full: true },
      { name: "headline_fa", label: "تیتر پیشنهاد فعال", value: ar.headline_fa || "", full: true, required: true },
      { name: "rationale_fa", label: "استدلال بالینی", type: "textarea", value: ar.rationale_fa || "", full: true, required: true },
      { name: "immediate_steps_fa", label: "گام‌های اجرایی (هر گام در یک خط)", type: "textarea", value: (ar.immediate_steps_fa || []).join("\n"), full: true },
      { name: "hard_blocks_fa", label: "خط قرمزهای ایمنی (هر مورد در یک خط)", type: "textarea", value: (ar.hard_blocks_fa || []).join("\n"), full: true }
    ], async (fd) => {
      const splitL = (s) => String(s || "").split("\n").map((x) => x.trim()).filter(Boolean);
      tp.active_recommendation = {
        protocol_id: fd.protocol_id,
        headline_fa: fd.headline_fa,
        rationale_fa: fd.rationale_fa,
        immediate_steps_fa: splitL(fd.immediate_steps_fa),
        hard_blocks_fa: splitL(fd.hard_blocks_fa)
      };
      await dbm.commitLocal("tp_active_rec_updated");
      renderTreatmentProtocols();
      renderReport();
      toast("پیشنهاد فعال ذخیره شد.");
    });
  }

  function openProtocolModal(existing) {
    const nextPri = (D().treatment_protocols?.protocols || []).length + 1;
    openFormModal(existing ? "ویرایش پروتکل درمانی" : "افزودن پروتکل درمانی جدید", [
      { name: "priority", label: "شماره اولویت", type: "number", value: existing?.priority ?? nextPri, required: true },
      { name: "probability_pct", label: "احتمال بیزی (%)", type: "number", value: existing?.probability_pct ?? 15, required: true },
      { name: "diagnosis_fa", label: "نام تشخیص / پروتکل", value: existing?.diagnosis_fa || "", full: true, required: true },
      { name: "cure_rate_fa", label: "نرخ بهبودی / پیش‌آگهی", value: existing?.cure_rate_fa || "" },
      { name: "status", label: "وضعیت", type: "select", value: existing?.status || "conditional", options: [
        { value: "active", label: "پیشنهاد فعال" },
        { value: "standby", label: "آماده‌باش (خط دوم)" },
        { value: "conditional", label: "مشروط به تست/یافته" },
        { value: "started", label: "شروع‌شده" },
        { value: "stopped", label: "متوقف‌شده" }
      ]},
      { name: "status_label_fa", label: "برچسب کوتاه وضعیت", value: existing?.status_label_fa || "مشروط به تست/یافته" },
      { name: "duration_fa", label: "خلاصه مدت درمان", value: existing?.duration_fa || "" },
      { name: "entry_gate_fa", label: "گیت ورود / پیش‌نیاز تشخیصی", type: "textarea", value: existing?.entry_gate_fa || "", full: true },
      { name: "monitoring_fa", label: "برنامه پایش", type: "textarea", value: existing?.monitoring_fa || "", full: true },
      { name: "switch_rule_fa", label: "شرط تغییر مسیر درمانی", type: "textarea", value: existing?.switch_rule_fa || "", full: true },
      { name: "evidence_fa", label: "مبنای شواهد علمی / رفرنس‌ها", value: existing?.evidence_fa || "", full: true }
    ], async (fd) => {
      const rec = {
        id: existing ? existing.id : uid("tp"),
        priority: Number(fd.priority) || nextPri,
        diagnosis_fa: fd.diagnosis_fa,
        probability_pct: Math.max(0, Math.min(100, Number(fd.probability_pct) || 0)),
        cure_rate_fa: fd.cure_rate_fa,
        status: fd.status,
        status_label_fa: fd.status_label_fa,
        entry_gate_fa: fd.entry_gate_fa,
        duration_fa: fd.duration_fa,
        monitoring_fa: fd.monitoring_fa,
        switch_rule_fa: fd.switch_rule_fa,
        evidence_fa: fd.evidence_fa,
        drugs: existing ? (existing.drugs || []) : []
      };
      if (existing) Object.assign(existing, rec);
      else {
        D().treatment_protocols.protocols.push(rec);
        state.openProtocolIds.add(rec.id);
      }
      await dbm.commitLocal(existing ? "tp_protocol_updated" : "tp_protocol_added");
      renderHeader();
      renderTreatmentProtocols();
      renderReport();
      toast(existing ? "پروتکل به‌روزرسانی شد." : "پروتکل جدید اضافه شد.");
    });
  }

  function openProtocolDrugModal(protocolId, existing) {
    const p = (D().treatment_protocols?.protocols || []).find((x) => x.id === protocolId);
    if (!p) return;
    openFormModal(existing ? "ویرایش دارو در پروتکل" : "افزودن دارو به پروتکل", [
      { name: "generic_name", label: "نام ژنریک دارو", value: existing?.generic_name || "", ltr: true, required: true },
      { name: "role_fa", label: "نقش دارو در پروتکل", value: existing?.role_fa || "" },
      { name: "brands_fa", label: "اسامی تجاری (ایران و جهان)", value: existing?.brands_fa || "", full: true, required: true },
      { name: "dose_min_mg_kg", label: "حداقل دوز (mg/kg)", type: "number", step: "0.01", value: existing?.dose_min_mg_kg ?? "" },
      { name: "dose_max_mg_kg", label: "حداکثر دوز (mg/kg)", type: "number", step: "0.01", value: existing?.dose_max_mg_kg ?? "" },
      { name: "availability_level", label: "سطح دسترسی در لوکیشن", type: "select", value: existing?.availability_level || "high_local", options: [
        { value: "high_local", label: "🟢 فراوان در فومن/رشت" },
        { value: "rasht_online", label: "🔵 رشت / آنلاین ایران" },
        { value: "limited_import", label: "🟠 وارداتی محدود" },
        { value: "tehran_special", label: "🟣 تهران / تأمین تخصصی" }
      ]},
      { name: "availability_label_fa", label: "برچسب دسترسی", value: existing?.availability_label_fa || "فراوان در فومن/رشت" },
      { name: "is_primary", label: "خط اول / اصلی؟", type: "select", value: existing?.is_primary ? "yes" : "no", options: [
        { value: "yes", label: "بله — داروی اصلی (★)" },
        { value: "no", label: "خیر — جایگزین / پشتیبان" }
      ]},
      { name: "dose_schedule_fa", label: "توضیح دوز و ریتم مصرف", type: "textarea", value: existing?.dose_schedule_fa || "", full: true, required: true },
      { name: "practical_pack_fa", label: "شکل عملی مصرف / پیپت / قرص", value: existing?.practical_pack_fa || "", full: true },
      { name: "sourcing_tip_fa", label: "راهنمای تهیه در فومن / رشت / ایران", type: "textarea", value: existing?.sourcing_tip_fa || "", full: true },
      { name: "caution_fa", label: "هشدار ایمنی و پایش", type: "textarea", value: existing?.caution_fa || "", full: true }
    ], async (fd) => {
      const rec = {
        id: existing ? existing.id : uid("dr"),
        generic_name: fd.generic_name,
        role_fa: fd.role_fa,
        brands_fa: fd.brands_fa,
        dose_min_mg_kg: fd.dose_min_mg_kg !== "" ? Number(fd.dose_min_mg_kg) : null,
        dose_max_mg_kg: fd.dose_max_mg_kg !== "" ? Number(fd.dose_max_mg_kg) : null,
        dose_unit: "mg/kg",
        dose_schedule_fa: fd.dose_schedule_fa,
        practical_pack_fa: fd.practical_pack_fa,
        availability_level: fd.availability_level,
        availability_label_fa: fd.availability_label_fa,
        sourcing_tip_fa: fd.sourcing_tip_fa,
        caution_fa: fd.caution_fa,
        is_primary: fd.is_primary === "yes"
      };
      if (!p.drugs) p.drugs = [];
      if (existing) Object.assign(existing, rec);
      else p.drugs.push(rec);
      state.openProtocolIds.add(protocolId);
      await dbm.commitLocal(existing ? "tp_drug_updated" : "tp_drug_added");
      renderTreatmentProtocols();
      renderReport();
      toast(existing ? "دارو به‌روزرسانی شد." : "داروی جدید اضافه شد.");
    });
  }

  function openSourcingModal(existing) {
    openFormModal(existing ? "ویرایش مرکز تأمین / داروخانه" : "افزودن مرکز تأمین / داروخانه جدید", [
      { name: "title_fa", label: "نام مرکز / کانال تأمین", value: existing?.title_fa || "", required: true },
      { name: "city_fa", label: "شهر / منطقه", value: existing?.city_fa || "فومن / رشت" },
      { name: "scope_fa", label: "حوزه فعالیت / نوع مرکز", value: existing?.scope_fa || "", full: true },
      { name: "items_fa", label: "داروها و خدمات قابل دریافت", type: "textarea", value: existing?.items_fa || "", full: true, required: true },
      { name: "contact_note_fa", label: "تلفن، آدرس یا یادداشت سفارش", type: "textarea", value: existing?.contact_note_fa || "", full: true }
    ], async (fd) => {
      const rec = {
        id: existing ? existing.id : uid("src"),
        title_fa: fd.title_fa,
        city_fa: fd.city_fa,
        scope_fa: fd.scope_fa,
        items_fa: fd.items_fa,
        contact_note_fa: fd.contact_note_fa
      };
      if (!D().treatment_protocols.sourcing_channels) D().treatment_protocols.sourcing_channels = [];
      if (existing) Object.assign(existing, rec);
      else D().treatment_protocols.sourcing_channels.push(rec);
      await dbm.commitLocal(existing ? "tp_source_updated" : "tp_source_added");
      renderTreatmentProtocols();
      toast(existing ? "مرکز تأمین به‌روزرسانی شد." : "مرکز تأمین جدید اضافه شد.");
    });
  }

  /* ==================== GLOBAL INIT ==================== */
  function renderAll() {
    const weights = D()?.weights || [];
    if (weights.length) {
      state.calcWeightKg = Number(weights[weights.length - 1].kg) || 3.25;
    }
    renderHeader();
    renderOverview();
    renderCertainty();
    renderSimilarCases();
    renderAnalysis();
    renderRescuePlan();
    renderTreatmentProtocols();
    renderTimeline();
    renderDataCloud();
    renderModelOpinions();
    renderReport();
    updateSyncUI();
  }

  function bindGlobalEvents() {
    const tabButtons = Array.from(document.querySelectorAll(".tab-btn"));
    tabButtons.forEach((b, idx) => {
      b.addEventListener("click", () => switchTab(b.dataset.tab, false));
      b.addEventListener("keydown", (e) => {
        // RTL tablist arrow navigation: ArrowLeft moves forward, ArrowRight moves backward
        let nextIdx = null;
        if (e.key === "ArrowLeft") nextIdx = (idx + 1) % tabButtons.length;
        else if (e.key === "ArrowRight") nextIdx = (idx - 1 + tabButtons.length) % tabButtons.length;
        else if (e.key === "Home") nextIdx = 0;
        else if (e.key === "End") nextIdx = tabButtons.length - 1;
        if (nextIdx !== null) {
          e.preventDefault();
          switchTab(tabButtons[nextIdx].dataset.tab, true);
        }
      });
    });

    const jumpCert = document.getElementById("btn-jump-certainty");
    if (jumpCert) jumpCert.onclick = () => switchTab("certainty");

    // Global Search
    const gsInp = document.getElementById("global-search-input");
    const gsWrap = document.getElementById("global-search-wrap");
    const gsRes = document.getElementById("global-search-results");
    if (gsInp) {
      gsInp.addEventListener("input", (e) => runGlobalSearch(e.target.value));
      gsInp.addEventListener("focus", () => {
        if (gsInp.value.trim().length >= 2) runGlobalSearch(gsInp.value);
      });
    }
    document.addEventListener("click", (e) => {
      if (gsWrap && gsRes && !gsWrap.contains(e.target)) {
        gsRes.hidden = true;
      }
    });

    document.getElementById("btn-quick-print").onclick = () => {
      switchTab("report");
      setTimeout(() => window.print(), 180);
    };
    document.getElementById("btn-sync-modal").onclick = openSyncModal;
    document.getElementById("btn-banner-sync").onclick = handleSyncPush;
    document.getElementById("btn-banner-backup").onclick = () => {
      dbm.exportFullBackup();
      toast("💾 بکاپ کامل JSON دانلود شد.");
    };

    // CRUD modal
    document.getElementById("crud-modal-close").onclick = closeFormModal;
    document.getElementById("crud-modal-cancel").onclick = closeFormModal;
    document.getElementById("crud-modal").onclick = (e) => {
      if (e.target.id === "crud-modal") closeFormModal();
    };
    document.getElementById("crud-modal-form").onsubmit = async (e) => {
      e.preventDefault();
      if (!modalSubmitFn) return;
      const fd = {};
      new FormData(e.target).forEach((v, k) => { fd[k] = typeof v === "string" ? v.trim() : v; });
      try {
        await modalSubmitFn(fd, e.target);
        closeFormModal();
      } catch (err) {
        toast("❌ خطا: " + err.message, 4500);
      }
    };

    // Sync modal
    document.getElementById("sync-modal-close").onclick = () => document.getElementById("sync-modal").classList.remove("open");
    document.getElementById("sync-modal").onclick = (e) => {
      if (e.target.id === "sync-modal") document.getElementById("sync-modal").classList.remove("open");
    };
    document.getElementById("btn-save-gh-cfg").onclick = () => {
      dbm.gh = window.QoliDBHelpers.saveGHConfig({
        owner: document.getElementById("gh-owner").value.trim(),
        repo: document.getElementById("gh-repo").value.trim(),
        branch: document.getElementById("gh-branch").value.trim() || "main",
        token: document.getElementById("gh-token").value.trim()
      });
      renderSyncModalStatus();
      updateSyncUI();
      toast("✅ تنظیمات گیت‌هاب روی این دستگاه ذخیره شد.");
    };
    document.getElementById("btn-push-gh").onclick = handleSyncPush;
    document.getElementById("btn-pull-gh").onclick = async () => {
      try {
        await dbm.pullFromGitHub(false);
        renderAll();
        renderSyncModalStatus();
        toast("✅ آخرین نسخه از گیت‌هاب دریافت شد.");
      } catch (err) {
        toast("⚠️ " + err.message, 4500);
      }
    };
    document.getElementById("btn-export-backup").onclick = () => {
      dbm.exportFullBackup();
      toast("💾 فایل بکاپ دانلود شد.");
    };
    document.getElementById("input-import-backup").onchange = async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        await dbm.importFullBackup(f);
        renderAll();
        renderSyncModalStatus();
        toast("✅ بکاپ با موفقیت بازیابی شد.");
      } catch (err) {
        toast("❌ " + err.message, 4500);
      }
      e.target.value = "";
    };
    document.getElementById("btn-reset-static").onclick = async () => {
      if (!confirm("تمام تغییرات محلی ذخیره‌نشده پاک و به نسخه اصلی مخزن برگردد؟")) return;
      await dbm.resetToRepoStatic();
      renderAll();
      renderSyncModalStatus();
      toast("↺ به نسخه مخزن بازنشانی شد.");
    };

    // Lightbox controls
    document.getElementById("lb-close-btn").onclick = closeLightbox;
    document.getElementById("lb-zoom-btn").onclick = () => {
      state.lb.zoomIdx = (state.lb.zoomIdx + 1) % ZOOM_LEVELS.length;
      renderLightbox();
    };
    document.getElementById("lb-invert-btn").onclick = () => {
      state.lb.invert = !state.lb.invert;
      renderLightbox();
    };
    document.getElementById("lb-contrast-btn").onclick = () => {
      state.lb.hiContrast = !state.lb.hiContrast;
      renderLightbox();
    };
    document.getElementById("lb-prev-btn").onclick = () => {
      state.lb.idx = (state.lb.idx - 1 + state.lb.items.length) % state.lb.items.length;
      renderLightbox();
    };
    document.getElementById("lb-next-btn").onclick = () => {
      state.lb.idx = (state.lb.idx + 1) % state.lb.items.length;
      renderLightbox();
    };

    document.addEventListener("keydown", (e) => {
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) {
        e.preventDefault();
        gsInp?.focus();
        return;
      }
      if (document.getElementById("lightbox").classList.contains("open")) {
        if (e.key === "Escape") closeLightbox();
        else if (e.key === "ArrowLeft") document.getElementById("lb-next-btn").click();
        else if (e.key === "ArrowRight") document.getElementById("lb-prev-btn").click();
      } else if (e.key === "Escape") {
        closeFormModal();
        document.getElementById("sync-modal").classList.remove("open");
        if (gsRes) gsRes.hidden = true;
      }
    });
  }

  async function boot() {
    initTheme();
    bindGlobalEvents();
    dbm.onStatusChange = () => updateSyncUI();
    try {
      const res = await dbm.init();
      renderAll();
      if (res.source === "indexeddb_dirty") {
        toast("تغییرات محلی بازیابی شد — آماده همگام‌سازی در گیت‌هاب.");
      }
    } catch (err) {
      document.getElementById("app-main").innerHTML = `<div class="card"><h2>خطا در بارگذاری پرونده</h2><p>${esc(err.message)}</p></div>`;
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
