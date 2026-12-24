/* Qoli (Tileh) Medical Record — Interactive Clinical Application (v2.0) */
(function () {
  "use strict";

  const state = {
    activeTab: "overview",
    selectedTimelineId: null,
    tlFilter: "all",
    cloudFilter: "all",
    selectedCloudId: null,
    refFilter: "all",
    cbcMode: "rbc",
    xrayLeft: "p1_lat_full",
    xrayRight: "p4_lat",
    xrayBrightness: 100,
    xrayContrast: 105,
    reportIncludeXrays: true,
    openLayers: new Set(["l1", "l2", "l3", "l4"]),
    caseCatFilter: "all",
    caseOutcomeFilter: "all",
    caseSearch: "",
    openCaseIds: new Set(["case_lw_1", "case_impa_1"]),
    modelFilter: "all",
    modelSearch: "",
    openModelIds: new Set(["mo_neon_v1", "mo_claude_v2"]),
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
  }

  /* ==================== GENERIC CRUD MODAL ==================== */
  let modalSubmitFn = null;

  function openFormModal(title, fields, onSubmit) {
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
  }

  function closeFormModal() {
    document.getElementById("crud-modal").classList.remove("open");
    modalSubmitFn = null;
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

  /* ==================== HEADER & TABS ==================== */
  function renderHeader() {
    const p = D().profile;
    const weights = D().weights || [];
    const lastW = weights.length ? weights[weights.length - 1] : null;
    const wText = lastW ? `${lastW.kg} kg` : "۳–۳٫۵ kg";
    document.getElementById("header-chips").innerHTML = `
      <span class="chip chip-primary">${esc(p.sex)}</span>
      <span class="chip">${esc(p.age)}</span>
      <span class="chip">${esc(p.location)}</span>
      <span class="chip chip-emerald">رشد: <span class="ltr">${esc(weights[0]?.kg || 1.8)} → ${esc(wText)}</span></span>
      <span class="chip chip-blue">${(D().media || []).length} فایل/تصویر · ${(D().references || []).length} منبع EBM</span>
    `;
  }

  function switchTab(tabId) {
    state.activeTab = tabId;
    document.querySelectorAll(".tab-btn").forEach((b) => {
      const on = b.dataset.tab === tabId;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    document.querySelectorAll(".tab-panel").forEach((p) => {
      p.classList.toggle("active", p.id === `tab-${tabId}`);
    });
    if (tabId === "report") renderReport();
  }

  /* ==================== SVG HELPERS ==================== */
  function buildWeightSVG() {
    const weights = [...(D().weights || [])].sort((a, b) => (a.date_iso || "").localeCompare(b.date_iso || ""));
    if (!weights.length) return `<div style="padding:16px;color:var(--text-soft);">داده‌ای ثبت نشده است.</div>`;
    const W = 680, H = 225, padL = 56, padR = 36, padT = 32, padB = 46;
    const minKg = Math.max(0.5, Math.floor(Math.min(...weights.map((w) => Number(w.kg) || 0)) * 2 - 1) / 2);
    const maxKg = Math.ceil(Math.max(...weights.map((w) => Number(w.kg) || 0)) * 2 + 1) / 2;
    const xStep = weights.length > 1 ? (W - padL - padR) / (weights.length - 1) : 0;
    const pts = weights.map((w, i) => {
      const x = weights.length > 1 ? padL + i * xStep : W / 2;
      const y = padT + (maxKg - Number(w.kg)) / Math.max(0.5, maxKg - minKg) * (H - padT - padB);
      return { ...w, x, y };
    });
    const gridLines = [];
    for (let v = minKg; v <= maxKg + 0.01; v += 0.5) {
      const y = padT + (maxKg - v) / Math.max(0.5, maxKg - minKg) * (H - padT - padB);
      gridLines.push(`<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border)" stroke-dasharray="4,4"/>
        <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="var(--text-soft)" font-size="11.5">${v.toFixed(1)}</text>`);
    }
    const linePath = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    const areaPath = pts.length > 1
      ? `${linePath} L${pts[pts.length - 1].x.toFixed(1)},${H - padB} L${pts[0].x.toFixed(1)},${H - padB} Z`
      : "";
    return `<svg viewBox="0 0 ${W} ${H}" style="direction:ltr;width:100%;max-width:680px;height:auto;" role="img" aria-label="نمودار رشد وزنی قلی">
      ${gridLines.join("")}
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="var(--border-strong)"/>
      ${areaPath ? `<path d="${areaPath}" fill="var(--emerald)" fill-opacity="0.12"/>` : ""}
      ${pts.length > 1 ? `<path d="${linePath}" fill="none" stroke="var(--emerald)" stroke-width="3" stroke-linecap="round"/>` : ""}
      ${pts.map((p) => `
        <circle cx="${p.x}" cy="${p.y}" r="6" fill="var(--surface)" stroke="var(--emerald)" stroke-width="3"/>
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
    const metrics = state.cbcMode === "rbc"
      ? [
          { k: "HCT", label: "HCT (%)", max: 60, hi: 45 },
          { k: "RBC", label: "RBC (×10⁶)", max: 14, hi: 10 },
          { k: "Hb", label: "Hb (g/dL)", max: 20, hi: 15 },
          { k: "MCV", label: "MCV (fL)", max: 65, hi: 55 }
        ]
      : [
          { k: "WBC", label: "WBC (×10³)", max: 22, hi: 19.5 },
          { k: "Seg", label: "Seg (%)", max: 90, hi: 80 },
          { k: "Band", label: "Band (%)", max: 10, hi: 3 },
          { k: "Eos", label: "Eos (%)", max: 15, hi: 12 },
          { k: "Lym", label: "Lym (%)", max: 65, hi: 56 }
        ];
    const W = 680, H = 225, padL = 42, padR = 24, padT = 26, padB = 46;
    const slotW = (W - padL - padR) / metrics.length;
    const barW = Math.min(34, slotW * 0.28);
    const chartH = H - padT - padB;

    const groups = metrics.map((m, i) => {
      const cx = padL + slotW * i + slotW / 2;
      const v1 = Number(l1.cbc?.[m.k]?.value ?? 0);
      const v2 = Number(l2.cbc?.[m.k]?.value ?? 0);
      const isHi2 = v2 > m.hi;
      const h1 = Math.max(2, (v1 / m.max) * chartH);
      const h2 = Math.max(2, (v2 / m.max) * chartH);
      const yRef = padT + chartH - (m.hi / m.max) * chartH;
      return `
        <line x1="${cx - barW - 10}" y1="${yRef}" x2="${cx + barW + 10}" y2="${yRef}" stroke="var(--amber)" stroke-dasharray="3,3" stroke-width="1.5"/>
        <rect x="${cx - barW - 3}" y="${padT + chartH - h1}" width="${barW}" height="${h1}" rx="4" fill="var(--blue)"/>
        <text x="${cx - barW / 2 - 3}" y="${padT + chartH - h1 - 5}" text-anchor="middle" fill="var(--text-muted)" font-size="11" font-weight="700">${v1}</text>
        <rect x="${cx + 3}" y="${padT + chartH - h2}" width="${barW}" height="${h2}" rx="4" fill="${isHi2 ? "var(--rose)" : "var(--primary)"}"/>
        <text x="${cx + barW / 2 + 3}" y="${padT + chartH - h2 - 5}" text-anchor="middle" fill="${isHi2 ? "var(--rose)" : "var(--text)"}" font-size="11" font-weight="800">${v2}</text>
        <text x="${cx}" y="${H - padB + 22}" text-anchor="middle" fill="var(--text)" font-size="11.5" font-weight="700">${esc(m.label)}</text>
      `;
    }).join("");

    return `<svg viewBox="0 0 ${W} ${H}" style="direction:ltr;width:100%;max-width:680px;height:auto;" role="img" aria-label="نمودار مقایسه CBC">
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
    return `<svg viewBox="0 0 164 164" style="direction:ltr;width:152px;height:152px;flex-shrink:0;">
      <circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="var(--surface-3)" stroke-width="24"/>
      ${arcs}
      <text x="${cx}" y="${cy + 5}" text-anchor="middle" fill="var(--text)" font-size="14" font-weight="800">${total}%</text>
    </svg>`;
  }

  function buildTimelineFlowSVG() {
    const nodes = [
      { id: "tl_1", x: 14, y: 72, w: 120, h: 52, t1: "اواسط تیر", t2: "پیدایش و ضدکک", c: "var(--primary)" },
      { id: "tl_2", x: 152, y: 72, w: 128, h: 52, t1: "۱۳ مرداد", t2: "سری ۱ + Rx1 کامل", c: "var(--blue)" },
      { id: "tl_3", x: 298, y: 72, w: 132, h: 52, t1: "۱۸ شهریور", t2: "CBC1 + عدم اجرا Rx2", c: "var(--amber)" },
      { id: "tl_4", x: 448, y: 72, w: 144, h: 52, t1: "شهریور–آبان", t2: "فنبندازول ۲ دوره", c: "var(--emerald)" },
      { id: "tl_5", x: 610, y: 72, w: 132, h: 52, t1: "۷ آذر (دلفین)", t2: "سری ۳ + داکسی", c: "var(--blue)" },
      { id: "tl_6", x: 760, y: 72, w: 152, h: 52, t1: "۲۴ آذر (انشعاب)", t2: "کوآموکسی‌کلاو LA", c: "var(--purple)" },
      { id: "tl_7", x: 938, y: 20, w: 170, h: 54, t1: "بحران حاد (۲۷–۲۸ آذر)", t2: "ورم دو دست + تب", c: "var(--rose)" },
      { id: "tl_8", x: 938, y: 124, w: 170, h: 54, t1: "لغو BAL (۲۹–۳۰ آذر)", t2: "توقف Rx4 + پایش", c: "var(--emerald)" }
    ];
    const arrows = [
      "M134,98 L152,98", "M280,98 L298,98", "M430,98 L448,98", "M592,98 L610,98", "M742,98 L760,98",
      "M912,88 L938,48", "M912,108 L938,150"
    ];
    return `<svg viewBox="0 0 1124 196" style="direction:ltr;width:100%;min-width:760px;height:auto;" role="img" aria-label="نمودار مسیر دو‌شاخه شدن پرونده">
      <defs><marker id="arr1" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,1 L9,5 L0,9 z" fill="var(--text-soft)"/></marker></defs>
      ${arrows.map((d) => `<path d="${d}" stroke="var(--text-soft)" stroke-width="2" fill="none" marker-end="url(#arr1)"/>`).join("")}
      ${nodes.map((n) => `
        <g data-jump-tl="${n.id}" style="cursor:pointer;">
          <rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="10" fill="var(--surface)" stroke="${n.c}" stroke-width="2.2"/>
          <text x="${n.x + n.w / 2}" y="${n.y + 21}" text-anchor="middle" direction="rtl" fill="var(--text)" font-size="11.5" font-weight="800">${esc(n.t1)}</text>
          <text x="${n.x + n.w / 2}" y="${n.y + 39}" text-anchor="middle" direction="rtl" fill="var(--text-muted)" font-size="10.8">${esc(n.t2)}</text>
        </g>`).join("")}
    </svg>`;
  }

  function buildRoadmapFlowSVG() {
    return `<svg viewBox="0 0 1110 202" style="direction:ltr;width:100%;min-width:760px;height:auto;" role="img" aria-label="فلوچارت تصمیم‌گیری خط درمانی">
      <defs><marker id="arr2" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,1 L9,5 L0,9 z" fill="var(--text-soft)"/></marker></defs>
      <rect x="14" y="66" width="180" height="70" rx="10" fill="var(--rose-soft)" stroke="var(--rose)" stroke-width="2"/>
      <text x="104" y="94" text-anchor="middle" direction="rtl" fill="var(--text)" font-size="12" font-weight="800">فاز ۰: تثبیت فعلی</text>
      <text x="104" y="114" text-anchor="middle" direction="rtl" fill="var(--text-muted)" font-size="11">لغو BAL + هیدراتاسیون</text>

      <path d="M194,101 L226,101" stroke="var(--text-soft)" stroke-width="2" marker-end="url(#arr2)"/>

      <rect x="228" y="56" width="218" height="90" rx="10" fill="var(--blue-soft)" stroke="var(--blue)" stroke-width="2"/>
      <text x="337" y="84" text-anchor="middle" direction="rtl" fill="var(--text)" font-size="12" font-weight="800">فاز ۱: ۵ اقدام بدون بیهوشی</text>
      <text x="337" y="106" text-anchor="middle" direction="rtl" fill="var(--text-muted)" font-size="11">عدد تب + SpO2 + عکس دست جلو</text>
      <text x="337" y="124" text-anchor="middle" direction="rtl" fill="var(--text-muted)" font-size="11">بائرمن ۳ روزه + کنترل CBC</text>

      <path d="M446,84 L490,38" stroke="var(--text-soft)" stroke-width="2" marker-end="url(#arr2)"/>
      <path d="M446,101 L490,101" stroke="var(--text-soft)" stroke-width="2" marker-end="url(#arr2)"/>
      <path d="M446,118 L490,164" stroke="var(--text-soft)" stroke-width="2" marker-end="url(#arr2)"/>

      <rect x="492" y="12" width="310" height="52" rx="9" fill="var(--emerald-soft)" stroke="var(--emerald)" stroke-width="2"/>
      <text x="647" y="34" text-anchor="middle" direction="rtl" fill="var(--text)" font-size="11.5" font-weight="800">شاخه A: بائرمن مثبت / مشکوک به کرم ریه</text>
      <text x="647" y="52" text-anchor="middle" direction="rtl" fill="var(--text-muted)" font-size="10.8">لاکتون ماکروسیکلیک موضعی (ESCCAP 2026)</text>

      <rect x="492" y="75" width="310" height="52" rx="9" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="2"/>
      <text x="647" y="97" text-anchor="middle" direction="rtl" fill="var(--text)" font-size="11.5" font-weight="800">شاخه B: عکس دست جلو نرمال + کاهش ورم</text>
      <text x="647" y="115" text-anchor="middle" direction="rtl" fill="var(--text-muted)" font-size="10.8">تایید حساسیت کوآموکسی‌کلاو LA و ثبت منع آن</text>

      <rect x="492" y="138" width="310" height="52" rx="9" fill="var(--amber-soft)" stroke="var(--amber)" stroke-width="2"/>
      <text x="647" y="160" text-anchor="middle" direction="rtl" fill="var(--text)" font-size="11.5" font-weight="800">شاخه C: ضایعه استخوانی یا تداوم تب</text>
      <text x="647" y="178" text-anchor="middle" direction="rtl" fill="var(--text-muted)" font-size="10.8">FNA ایمن پنجه / بررسی قارچ و مایکوباکتریا</text>

      <path d="M802,38 L848,88" stroke="var(--text-soft)" stroke-width="2" marker-end="url(#arr2)"/>
      <path d="M802,101 L848,101" stroke="var(--text-soft)" stroke-width="2" marker-end="url(#arr2)"/>
      <path d="M802,164 L848,114" stroke="var(--text-soft)" stroke-width="2" marker-end="url(#arr2)"/>

      <rect x="850" y="66" width="244" height="70" rx="10" fill="var(--purple-soft)" stroke="var(--purple)" stroke-width="2"/>
      <text x="972" y="94" text-anchor="middle" direction="rtl" fill="var(--text)" font-size="12" font-weight="800">فاز ۳ (مشروط)</text>
      <text x="972" y="114" text-anchor="middle" direction="rtl" fill="var(--text-muted)" font-size="10.8">FNA سونوگرافی یا BAL با فاصله از آنتی‌بیوتیک</text>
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
    const band1 = l1?.cbc?.Band?.value ?? 1;
    const band2 = l2?.cbc?.Band?.value ?? 6;

    const radiographs = (db.media || []).filter((m) => m.category === "radiograph" && (!m.mime || m.mime.startsWith("image/")));
    if (radiographs.length) {
      if (!radiographs.some((r) => r.id === state.xrayLeft)) state.xrayLeft = radiographs[0].id;
      if (!radiographs.some((r) => r.id === state.xrayRight)) state.xrayRight = radiographs[radiographs.length - 1].id;
    }
    const leftImg = radiographs.find((r) => r.id === state.xrayLeft);
    const rightImg = radiographs.find((r) => r.id === state.xrayRight);

    const kpiHtml = `
      <div class="kpi-grid">
        <div class="kpi-card danger">
          <div class="kpi-label">جهش هماتوکریت (HCT)</div>
          <div class="kpi-val num"><span class="ltr">${hct1}% → ${hct2}%</span></div>
          <div class="kpi-note">نیاز فوری به SpO2 + هیدراتاسیون</div>
        </div>
        <div class="kpi-card warn">
          <div class="kpi-label">شیفت به چپ (Band)</div>
          <div class="kpi-val num"><span class="ltr">${band1}% → ${band2}%</span></div>
          <div class="kpi-note">همراه تب تاییدشده در ۲۸ آذر</div>
        </div>
        <div class="kpi-card ok">
          <div class="kpi-label">رشد وزنی قلی</div>
          <div class="kpi-val num"><span class="ltr">1.8 → 3–3.5 kg</span></div>
          <div class="kpi-note">نشانه بسیار امیدوارکننده</div>
        </div>
        <div class="kpi-card blue">
          <div class="kpi-label">وضعیت قلب و افیوژن</div>
          <div class="kpi-val">طبیعی</div>
          <div class="kpi-note">در هر ۴ سری رادیوگرافی</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">سرفه فعلی و BAL</div>
          <div class="kpi-val">قطع / لغو</div>
          <div class="kpi-note">BAL قطعا لغو شده است</div>
        </div>
        <div class="kpi-card warn">
          <div class="kpi-label">قطره موضعی کرم ریه</div>
          <div class="kpi-val">۰ نوبت</div>
          <div class="kpi-note">فقط ۲ دوره فنبندازول خوراکی</div>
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
          <button class="btn btn-xs" data-edit-log="${esc(lg.id)}">ویرایش</button>
          <button class="btn btn-xs btn-danger" data-del-log="${esc(lg.id)}">حذف</button>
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
          <button class="btn btn-xs" data-edit-weight="${esc(w.id)}">ویرایش</button>
          <button class="btn btn-xs btn-danger" data-del-weight="${esc(w.id)}">حذف</button>
        </td>
      </tr>
    `).join("");

    const medRows = (db.medications || []).map((m) => `
      <tr>
        <td style="white-space:nowrap;"><strong>${esc(m.date)}</strong></td>
        <td>${esc(m.drug)}</td>
        <td><span class="chip">${esc(m.class)}</span></td>
        <td>${esc(m.actual_usage)}</td>
        <td>${esc(m.clinical_response)}</td>
        <td>${esc(m.xray_response)}</td>
        <td style="color:var(--text-soft);">${esc(m.risk_note || "")}</td>
        <td class="no-print" style="white-space:nowrap;">
          <button class="btn btn-xs" data-edit-med="${esc(m.id)}">ویرایش</button>
          <button class="btn btn-xs btn-danger" data-del-med="${esc(m.id)}">حذف</button>
        </td>
      </tr>
    `).join("");

    const cbcKeys = ["WBC", "RBC", "Hb", "HCT", "MCV", "MCH", "MCHC", "PLT", "Seg", "Band", "Lym", "Eos", "Mono", "Baso"];
    const cbcCompareRows = cbcKeys.map((k) => {
      const a = l1?.cbc?.[k];
      const b = l2?.cbc?.[k];
      const flagCls = b?.flag === "high" ? "flag-high" : b?.flag === "typo" ? "flag-typo" : b?.flag === "low" ? "flag-low" : "";
      const refTxt = b?.ref || a?.ref || "";
      const noteTxt = b?.note ? `<div style="font-size:11px;color:var(--amber);">${esc(b.note)}</div>` : "";
      return `<tr>
        <td><strong>${esc(k)}</strong></td>
        <td class="num">${a ? esc(a.value) : "—"}</td>
        <td class="num ${flagCls}">${b ? esc(b.value) : "—"} ${b?.flag === "high" ? "↑" : b?.flag === "typo" ? "⚠" : ""}${noteTxt}</td>
        <td class="num" style="color:var(--text-soft);">${esc(refTxt)} ${esc(b?.unit || a?.unit || "")}</td>
      </tr>`;
    }).join("");

    const biochemRows = Object.entries(l2?.biochem || {}).map(([k, v]) => `
      <tr>
        <td><strong>${esc(k)}</strong></td>
        <td class="num">${esc(v.value)}</td>
        <td class="num" style="color:var(--text-soft);">${esc(v.ref)} ${esc(v.unit)}</td>
      </tr>
    `).join("");

    document.getElementById("tab-overview").innerHTML = `
      <div class="status-banner">
        <div style="min-width:0;flex:1;">
          <div class="chip chip-emerald" style="margin-bottom:6px;">آخرین وضعیت ثبت‌شده (${esc(cs.date)})</div>
          <h3>${esc(cs.headline)}</h3>
          <p>${esc(cs.details)}</p>
        </div>
        <button class="btn btn-sm no-print" id="btn-edit-status">✏️ ویرایش وضعیت</button>
      </div>

      <div class="section-gap">${kpiHtml}</div>

      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h2 class="card-title">📈 پایش روزانه قلی (ثبت تب، تنفس، ضربان و ورم)</h2>
            <p class="card-sub">هر روز وضعیت قلی را اینجا ثبت کنید تا خودکار در گزارش فنی دامپزشک هم درج شود.</p>
          </div>
          <button class="btn btn-primary btn-sm no-print" id="btn-add-log">+ ثبت پایش جدید</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>تاریخ</th><th>دما / تب</th><th>تنفس خواب</th><th>ضربان قلب</th><th>شدت ورم (۰–۵)</th><th>اشتها</th><th>سرفه</th><th>توضیحات</th><th class="no-print">عملیات</th></tr></thead>
            <tbody>${dailyRows || `<tr><td colspan="9" style="text-align:center;color:var(--text-soft);">موردی ثبت نشده است.</td></tr>`}</tbody>
          </table>
        </div>
      </div>

      <div class="grid-2 section-gap">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">⚖️ نمودار رشد وزنی قلی</h2>
              <p class="card-sub">رشد عالی ۵ ماهه علیرغم درگیری منتشر ریه</p>
            </div>
            <button class="btn btn-soft btn-sm no-print" id="btn-add-weight">+ ثبت وزن</button>
          </div>
          <div class="chart-box">${buildWeightSVG()}</div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">🩸 مقایسه CBC (شهریور در برابر آذر)</h2>
              <p class="card-sub">خط‌چین زرد = سقف محدوده مرجع آزمایشگاه</p>
            </div>
            <div class="filter-row">
              <button class="filter-pill ${state.cbcMode === "rbc" ? "active" : ""}" data-cbc-mode="rbc">گلبول قرمز</button>
              <button class="filter-pill ${state.cbcMode === "wbc" ? "active" : ""}" data-cbc-mode="wbc">گلبول سفید</button>
            </div>
          </div>
          <div class="legend-row">
            <span class="legend-item"><span class="legend-swatch" style="background:var(--blue);"></span>۱۸ شهریور</span>
            <span class="legend-item"><span class="legend-swatch" style="background:var(--primary);"></span>۲۸ آذر (نرمال)</span>
            <span class="legend-item"><span class="legend-swatch" style="background:var(--rose);"></span>۲۸ آذر (بالای رفرنس)</span>
            <span class="legend-item"><span class="legend-swatch" style="background:var(--amber);"></span>سقف نرمال</span>
          </div>
          <div class="chart-box">${buildCbcSVG()}</div>
        </div>
      </div>

      <div class="section-gap">
        <div class="layer-card ${state.openLayers.has("l1") ? "open" : ""}" data-layer="l1">
          <button class="layer-toggle" type="button">
            <div class="layer-title-wrap">
              <div class="layer-title">لایه ۱: هویت، محیط زندگی و تاریخچه پایه (کاملاً خالص قلی)</div>
              <div class="layer-sub">${esc(p.official_name)} (${esc(p.nickname)}) · ${esc(p.sex)} · ${esc(p.location)}</div>
            </div>
            <span class="layer-chevron">▾</span>
          </button>
          <div class="layer-body">
            <div class="grid-3">
              <div class="report-box" style="background:var(--surface-2);border-color:var(--border);"><strong>شماره پرونده:</strong> ${esc(p.file_number)}</div>
              <div class="report-box" style="background:var(--surface-2);border-color:var(--border);"><strong>سبک زندگی:</strong> ${esc(p.lifestyle)}</div>
              <div class="report-box" style="background:var(--surface-2);border-color:var(--border);"><strong>اپیدمیولوژی خانه:</strong> ${esc(p.epidemiology_note)}</div>
            </div>
            <div style="margin-top:12px;" class="table-wrap">
              <table>
                <thead><tr><th>تاریخ</th><th>وزن</th><th>منبع ثبت</th><th>یادداشت</th><th class="no-print">عملیات</th></tr></thead>
                <tbody>${weightRows}</tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="layer-card l2 ${state.openLayers.has("l2") ? "open" : ""}" data-layer="l2">
          <button class="layer-toggle" type="button">
            <div class="layer-title-wrap">
              <div class="layer-title">لایه ۲: بیماری مزمن ۵ ماهه ریه (۴ سری رادیوگرافی + پاسخ درمانی)</div>
              <div class="layer-sub">الگوی منتشر ندولار/برونکواینتراستیشیال · مقاوم به ۶ خانواده آنتی‌بیوتیک · قلب سالم</div>
            </div>
            <span class="layer-chevron">▾</span>
          </button>
          <div class="layer-body">
            <ul style="margin:0;padding-right:18px;font-size:13px;color:var(--text-muted);">
              <li>در هر ۴ سری عکس (۱۳ مرداد، ۱۸ شهریور، ۷ آذر، ۲۴ آذر) الگوی منتشر ندولار/برونکواینتراستیشیال در هر دو ریه ثابت مانده و با هیچ آنتی‌بیوتیکی پاک نشده است.</li>
              <li><strong>مقایسه دیجیتال ۷ آذر و ۲۴ آذر (کلینیک دلفین):</strong> عملاً بدون تغییر رادیوگرافیک؛ قلب، نای و دیافراگم در تمام سری‌ها کاملاً طبیعی و بدون افیوژن.</li>
              <li><strong>تاییدشده از مصاحبه:</strong> ۲ دوره فنبندازول (۱۰ روز + ۱۴ روز) سرفه‌ها را قطع کرد؛ در نسخه دلفین فقط <strong>۱ بار نبولایزر</strong> انجام شد و قطع مجدد سرفه‌ها عمدتاً مربوط به داکسی‌سیکلین و Eurovet بود.</li>
              <li><strong>نکته مهم:</strong> قلی هیچ‌وقت قطره پشت‌گردنی مخصوص کرم ریه (Advocate/Broadline/Profender) دریافت نکرده است.</li>
              <li>حادثه سوختگی زبان با لوله‌بازکن «اتک» فقط لب و زبان را درگیر کرد و <strong>بی‌ارتباط با ریه</strong> بوده است.</li>
            </ul>
          </div>
        </div>

        <div class="layer-card l3 ${state.openLayers.has("l3") ? "open" : ""}" data-layer="l3">
          <button class="layer-toggle" type="button">
            <div class="layer-title-wrap">
              <div class="layer-title">لایه ۳: بحران حاد ۳ روزه پنجه‌ها، تب و علائم حیاتی (۲۷–۲۸ آذر)</div>
              <div class="layer-sub">ورم بافت نرم دو دست جلو · تب تاییدشده · بهبود پیش از دارو · سلامت پَدها و محل تزریق</div>
            </div>
            <span class="layer-chevron">▾</span>
          </button>
          <div class="layer-body">
            <div class="grid-2" style="font-size:13px;">
              <div class="tl-section ok" style="margin-top:0;">
                <h4>یافته‌های کلیدی تاییدشده (با مصاحبه)</h4>
                <ul>
                  <li><strong>مورفولوژی دقیق ورم:</strong> ${esc(cr.paw_morphology)}</li>
                  <li><strong>محل تزریق کوآموکسی‌کلاو LA:</strong> ${esc(cr.injection_site)}</li>
                  <li><strong>سیر ورم:</strong> ${esc(cr.swelling_course)}</li>
                  <li><strong>نشانه‌های منفی همراه:</strong> ${esc(cr.associated_negatives)}</li>
                </ul>
              </div>
              <div class="tl-section miss" style="margin-top:0;">
                <h4>علائم حیاتی بحران</h4>
                <ul>
                  <li><strong>تنفس استراحت (RR):</strong> <span class="ltr">${esc(cr.rr_rest)}</span></li>
                  <li><strong>ضربان قلب استراحت (HR):</strong> <span class="ltr">${esc(cr.hr_rest)}</span></li>
                  <li><strong>تب / دما:</strong> ${esc(cr.fever_status)}</li>
                  <li><strong>پالس‌اکسیمتر (SpO2):</strong> ${esc(cr.spo2_status)}</li>
                </ul>
              </div>
            </div>
          </div>
        </div>

        <div class="layer-card l4 ${state.openLayers.has("l4") ? "open" : ""}" data-layer="l4">
          <button class="layer-toggle" type="button">
            <div class="layer-title-wrap">
              <div class="layer-title">لایه ۴: پروفایل آزمایشگاهی کامل (CBC1 + CBC2 + بیوشیمی + کیت‌ها)</div>
              <div class="layer-sub">جهش HCT به 51.1% · Band 6% · MCHC=13.1 خطای تایپ (واقعی 30.7) · کبد و کلیه سالم</div>
            </div>
            <span class="layer-chevron">▾</span>
          </button>
          <div class="layer-body">
            <div class="grid-2">
              <div class="table-wrap">
                <table>
                  <thead><tr><th>پارامتر CBC</th><th>۱۸ شهریور</th><th>۲۸ آذر</th><th>مرجع</th></tr></thead>
                  <tbody>${cbcCompareRows}</tbody>
                </table>
              </div>
              <div>
                <div class="table-wrap">
                  <table>
                    <thead><tr><th>بیوشیمی (۲۸ آذر)</th><th>مقدار</th><th>مرجع</th></tr></thead>
                    <tbody>${biochemRows}</tbody>
                  </table>
                </div>
                <div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:6px;">
                  ${(l2?.kits || []).map((k) => `<span class="chip chip-emerald">${esc(k.name)}: ${esc(k.result)}</span>`).join("")}
                </div>
              </div>
            </div>
            <div class="no-print" style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;">
              <button class="btn btn-soft btn-sm" id="btn-add-lab">+ ثبت آزمایش جدید</button>
              <button class="btn btn-sm" data-view-media="lab_cbc1">🖼 مشاهده برگه CBC1</button>
              <button class="btn btn-sm" data-view-media="lab_cbc2_biochem">🖼 مشاهده برگه CBC2 و بیوشیمی</button>
              <button class="btn btn-sm" data-view-media="invoice_azar">🖼 مشاهده فیش کیت‌ها</button>
            </div>
          </div>
        </div>

        <div class="layer-card l5 ${state.openLayers.has("l5") ? "open" : ""}" data-layer="l5">
          <button class="layer-toggle" type="button">
            <div class="layer-title-wrap">
              <div class="layer-title">لایه ۵: کارنامه دقیق دارویی (${(db.medications || []).length} مورد ثبت‌شده)</div>
              <div class="layer-sub">شامل اجرای واقعی نسخه‌ها (عدم تزریق Rx2، ۲ دوره فنبندازول، ۱ بار نبولایزر، لغو BAL)</div>
            </div>
            <span class="layer-chevron">▾</span>
          </button>
          <div class="layer-body">
            <div style="margin-bottom:8px;display:flex;justify-content:flex-end;" class="no-print">
              <button class="btn btn-primary btn-sm" id="btn-add-med">+ افزودن دارو/درمان</button>
            </div>
            <div class="table-wrap">
              <table>
                <thead><tr><th>تاریخ</th><th>دارو</th><th>گروه</th><th>مصرف واقعی</th><th>پاسخ بالینی</th><th>پاسخ عکس</th><th>نکته/ریسک</th><th class="no-print">عملیات</th></tr></thead>
                <tbody>${medRows}</tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h2 class="card-title">🩻 مقایسه‌گر مستقیم رادیوگرافی (کلیک برای زوم کامل)</h2>
            <p class="card-sub">هر دو سری دلخواه را کنار هم بگذارید؛ تصاویر جدیدی که آپلود می‌کنید هم خودکار اینجا اضافه می‌شوند.</p>
          </div>
        </div>
        <div class="slider-row">
          <label>روشنایی: <input type="range" id="xray-bright" min="60" max="170" value="${state.xrayBrightness}"> <span class="num" id="xray-bright-val">${state.xrayBrightness}%</span></label>
          <label>کنتراست: <input type="range" id="xray-contrast" min="70" max="180" value="${state.xrayContrast}"> <span class="num" id="xray-contrast-val">${state.xrayContrast}%</span></label>
          <button class="btn btn-xs" id="btn-xray-reset" type="button">بازنشانی نور</button>
        </div>
        <div class="xray-grid">
          <div class="xray-pane">
            <select class="input" id="sel-xray-left">
              ${radiographs.map((r) => `<option value="${esc(r.id)}" ${r.id === state.xrayLeft ? "selected" : ""}>${esc(r.date)} — ${esc(r.title)}</option>`).join("")}
            </select>
            <div class="xray-frame" data-open-xray="left">
              ${leftImg ? `<img src="${esc(dbm.resolveMediaSrc(leftImg))}" alt="${esc(leftImg.title)}" style="filter:brightness(${state.xrayBrightness}%) contrast(${state.xrayContrast}%);">` : ""}
            </div>
            <div class="xray-meta">${leftImg ? `<strong>${esc(leftImg.clinic)}</strong> — ${esc(leftImg.caption)}` : ""}</div>
          </div>
          <div class="xray-pane">
            <select class="input" id="sel-xray-right">
              ${radiographs.map((r) => `<option value="${esc(r.id)}" ${r.id === state.xrayRight ? "selected" : ""}>${esc(r.date)} — ${esc(r.title)}</option>`).join("")}
            </select>
            <div class="xray-frame" data-open-xray="right">
              ${rightImg ? `<img src="${esc(dbm.resolveMediaSrc(rightImg))}" alt="${esc(rightImg.title)}" style="filter:brightness(${state.xrayBrightness}%) contrast(${state.xrayContrast}%);">` : ""}
            </div>
            <div class="xray-meta">${rightImg ? `<strong>${esc(rightImg.clinic)}</strong> — ${esc(rightImg.caption)}` : ""}</div>
          </div>
        </div>
      </div>
    `;

    // Bind events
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
        card.classList.toggle("open");
      };
    });

    document.querySelectorAll("[data-view-media]").forEach((btn) => {
      btn.onclick = () => {
        const m = (db.media || []).find((x) => x.id === btn.dataset.viewMedia);
        if (m) openLightbox([m], 0);
      };
    });

    const slLeft = document.getElementById("sel-xray-left");
    const slRight = document.getElementById("sel-xray-right");
    slLeft.onchange = () => { state.xrayLeft = slLeft.value; renderOverview(); };
    slRight.onchange = () => { state.xrayRight = slRight.value; renderOverview(); };

    const updateFilters = () => {
      const f = `brightness(${state.xrayBrightness}%) contrast(${state.xrayContrast}%)`;
      document.querySelectorAll(".xray-frame img").forEach((im) => { im.style.filter = f; });
      document.getElementById("xray-bright-val").textContent = `${state.xrayBrightness}%`;
      document.getElementById("xray-contrast-val").textContent = `${state.xrayContrast}%`;
    };
    document.getElementById("xray-bright").oninput = (e) => { state.xrayBrightness = +e.target.value; updateFilters(); };
    document.getElementById("xray-contrast").oninput = (e) => { state.xrayContrast = +e.target.value; updateFilters(); };
    document.getElementById("btn-xray-reset").onclick = () => {
      state.xrayBrightness = 100;
      state.xrayContrast = 105;
      document.getElementById("xray-bright").value = 100;
      document.getElementById("xray-contrast").value = 105;
      updateFilters();
    };
    document.querySelectorAll("[data-open-xray]").forEach((el) => {
      el.onclick = () => {
        const idx = radiographs.findIndex((r) => r.id === (el.dataset.openXray === "left" ? state.xrayLeft : state.xrayRight));
        openLightbox(radiographs, Math.max(0, idx));
      };
    });
  }

  function openDailyLogModal(existing) {
    openFormModal(existing ? "ویرایش پایش روزانه" : "ثبت پایش روزانه جدید", [
      { name: "date", label: "تاریخ", value: existing?.date || new Date().toLocaleDateString("fa-IR"), required: true },
      { name: "temp", label: "دما / تب (درجه یا توضیح)", value: existing?.temp || "", placeholder: "مثلاً ۳۸٫۷ یا طبیعی" },
      { name: "rr", label: "تنفس در خواب (عدد در دقیقه)", type: "number", value: existing?.rr ?? "" },
      { name: "hr", label: "ضربان قلب در استراحت (bpm)", type: "number", value: existing?.hr ?? "" },
      { name: "swelling_score", label: "شدت ورم پنجه‌ها (۰ تا ۵)", type: "number", value: existing?.swelling_score ?? 0 },
      { name: "appetite", label: "اشتها", type: "select", value: existing?.appetite || "خوب", options: [{ value: "عالی", label: "عالی" }, { value: "خوب", label: "خوب" }, { value: "متوسط", label: "متوسط" }, { value: "کم", label: "کم" }, { value: "امتناع کامل", label: "امتناع کامل" }] },
      { name: "cough", label: "سرفه", type: "select", value: existing?.cough || "خیر", options: [{ value: "خیر", label: "خیر" }, { value: "تک‌وتوک", label: "تک‌وتوک" }, { value: "زیاد", label: "زیاد" }] },
      { name: "twitch", label: "پرش دست در شروع خواب", value: existing?.twitch || "خیر" },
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
      await dbm.commitLocal("weight_saved");
      renderHeader();
      renderOverview();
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
      { name: "title", label: "عنوان آزمایش", placeholder: "مثلاً CBC کنترل آذر", required: true },
      { name: "date", label: "تاریخ (شمسی)", value: new Date().toLocaleDateString("fa-IR"), required: true },
      { name: "clinic", label: "کلینیک / آزمایشگاه", value: "" },
      { name: "HCT", label: "HCT (%)", type: "number", step: "0.1" },
      { name: "RBC", label: "RBC (×10⁶)", type: "number", step: "0.01" },
      { name: "Hb", label: "Hb (g/dL)", type: "number", step: "0.1" },
      { name: "WBC", label: "WBC (×10³)", type: "number", step: "0.1" },
      { name: "Seg", label: "Seg (%)", type: "number", step: "1" },
      { name: "Band", label: "Band (%)", type: "number", step: "1" },
      { name: "Eos", label: "Eos (%)", type: "number", step: "1" },
      { name: "PLT", label: "PLT (×10³)", type: "number", step: "1" },
      { name: "note", label: "توضیحات / سایر فاکتورها", type: "textarea", full: true }
    ], async (fd) => {
      const cbc = {};
      for (const k of ["HCT", "RBC", "Hb", "WBC", "Seg", "Band", "Eos", "PLT"]) {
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

  /* ==================== TAB 2: TIMELINE ==================== */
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
            <button class="btn btn-xs btn-danger no-print" data-del-media="${esc(m.id)}" title="حذف فایل">✕</button>
          </div>
        </div>
      </div>`;
    }).join("")}</div>` : `<div style="font-size:12.5px;color:var(--text-soft);margin-top:8px;">فایلی به این مقطع پیوست نشده است.</div>`;

    document.getElementById("tab-timeline").innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">🔀 مسیر دو‌شاخه‌شدن پرونده (قابل کلیک)</h2>
            <p class="card-sub">روی هر گره کلیک کنید تا به همان مقطع در تایم‌لاین پرش کند.</p>
          </div>
          <button class="btn btn-primary btn-sm no-print" id="btn-add-tl">+ افزودن رویداد جدید</button>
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
        ].map(([k, lbl]) => `<button class="filter-pill ${state.tlFilter === k ? "active" : ""}" data-tl-filter="${k}">${lbl}</button>`).join("")}
      </div>

      <div class="timeline-layout">
        <div class="tl-rail">
          ${filtered.map((t) => `
            <button class="tl-item cat-${esc(t.category)} ${t.id === state.selectedTimelineId ? "active" : ""}" data-tl-pick="${esc(t.id)}">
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
                <button class="btn btn-soft btn-sm" id="btn-tl-upload">📎 آپلود عکس / PDF / صوت</button>
                <button class="btn btn-sm" id="btn-edit-tl">✏️ ویرایش</button>
                <button class="btn btn-danger btn-sm" id="btn-del-tl">حذف</button>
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
      toast("✅ فایل با موفقیت در حافظه ذخیره شد. برای ثبت دائمی، همگام‌سازی گیت‌هاب را بزنید.");
    });
  }

  /* ==================== TAB 3: DATA CLOUD ==================== */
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
      risk: { label: "🟣 ریسک‌های دارویی و تناقض‌ها", cls: "chip-purple" }
    };

    const gapRows = (db.attention_gap || []).map((g) => `
      <div style="padding:8px 0;border-bottom:1px solid var(--border);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:5px;">
          <strong style="font-size:12.5px;">${esc(g.label)}</strong>
          <div style="display:flex;align-items:center;gap:8px;font-size:11.5px;">
            <span style="color:var(--amber);font-weight:700;">توجه کلینیک: ${esc(g.clinic_pct)}%</span>
            <span style="color:var(--primary);font-weight:700;">اهمیت واقعی: ${esc(g.true_pct)}%</span>
            <button class="btn btn-xs no-print" data-edit-gap="${esc(g.id)}">ویرایش</button>
            <button class="btn btn-xs btn-danger no-print" data-del-gap="${esc(g.id)}">×</button>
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
            <h2 class="card-title">☁️ ابر داده تعاملی (نقاط کور و وزن شواهد)</h2>
            <p class="card-sub">اندازه هر حباب متناسب با اهمیت واقعی آن است. روی هر حباب کلیک کنید.</p>
          </div>
          <button class="btn btn-primary btn-sm no-print" id="btn-add-cloud">+ افزودن گره جدید</button>
        </div>
        <div class="filter-row" style="margin-bottom:12px;">
          <button class="filter-pill ${state.cloudFilter === "all" ? "active" : ""}" data-cloud-filter="all">همه (${items.length})</button>
          ${Object.entries(catMeta).map(([k, v]) => `<button class="filter-pill ${state.cloudFilter === k ? "active" : ""}" data-cloud-filter="${k}">${v.label}</button>`).join("")}
        </div>
        <div class="cloud-wrap">
          ${filtered.map((c) => {
            const fs = Math.round(11.5 + ((+c.size || 70) - 55) * 0.14);
            return `<button class="cloud-bubble ${esc(c.cat)} ${c.id === state.selectedCloudId ? "selected" : ""}" style="font-size:${fs}px;" data-cloud-pick="${esc(c.id)}">${esc(c.label)}</button>`;
          }).join("")}
        </div>
        ${sel ? `
          <div class="tl-section think" style="margin-top:14px;">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
              <div>
                <span class="chip ${catMeta[sel.cat]?.cls || ""}">${catMeta[sel.cat]?.label || ""}</span>
                <h4 style="margin-top:6px;">${esc(sel.label)}</h4>
              </div>
              <div style="display:flex;gap:6px;" class="no-print">
                <button class="btn btn-xs" id="btn-edit-cloud">ویرایش</button>
                <button class="btn btn-xs btn-danger" id="btn-del-cloud">حذف</button>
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
            <h2 class="card-title">⚖️ نمودار شکاف توجه (توجه کلینیک در برابر اهمیت واقعی)</h2>
            <p class="card-sub">نوار نارنجی: میزان توجه کلینیک‌ها | نوار سبزآبی: اهمیت واقعی علمی</p>
          </div>
          <button class="btn btn-soft btn-sm no-print" id="btn-add-gap">+ افزودن شاخص</button>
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

  function openCloudModal(existing) {
    openFormModal(existing ? "ویرایش گره ابر داده" : "افزودن گره جدید", [
      { name: "label", label: "عنوان کوتاه", value: existing?.label || "", required: true },
      { name: "cat", label: "دسته‌بندی", type: "select", value: existing?.cat || "blind", options: [
        { value: "blind", label: "🔴 نقطه کور / کم‌توجهی" },
        { value: "over", label: "🟠 بیش‌ازحد تمرکزشده" },
        { value: "good", label: "🟢 شاهد مثبت" },
        { value: "risk", label: "🟣 ریسک دارویی / تناقض" }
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

  /* ==================== TAB 4: ANALYSIS & ROADMAP ==================== */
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
            <button class="btn btn-xs no-print" data-edit-diff="${listKey}:${esc(it.id)}" onclick="event.stopPropagation()">ویرایش</button>
          </div>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, +it.probability_pct || 0)}%;background:${palette[i % palette.length]};"></div></div>
        <div class="diff-body">
          <div><strong>شواهد موافق:</strong><ul>${(it.evidence_for_fa || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
          <div style="margin-top:6px;"><strong>شواهد مخالف:</strong><ul>${(it.evidence_against_fa || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
          <div style="margin-top:6px;"><strong>تست تاییدکننده:</strong> ${esc(it.confirming_test_fa || "")}</div>
          <div style="margin-top:4px;font-size:11.5px;color:var(--text-soft);">منبع: ${esc(it.source_ref || "")}</div>
          <button class="btn btn-xs btn-danger no-print" style="margin-top:8px;" data-del-diff="${listKey}:${esc(it.id)}">حذف این تشخیص</button>
        </div>
      </div>
    `).join("");

    return `<div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${title}</h2>
          <p class="card-sub">${sub}</p>
        </div>
        <button class="btn btn-soft btn-sm no-print" data-add-diff="${listKey}">+ افزودن</button>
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
    const pillars = [...new Set(refs.map((r) => r.pillar_id))];
    const filteredRefs = state.refFilter === "all" ? refs : refs.filter((r) => r.pillar_id === state.refFilter);

    document.getElementById("tab-analysis").innerHTML = `
      <div class="grid-2">
        ${renderDiffSection("🫁 احتمالات بیماری مزمن ۵ ماهه ریه", "به‌روزشده پس از مصاحبه (۲ دوره فنبندازول، ۱ بار نبولایزر، رشد عالی)", "lung_differentials", ["#0f766e", "#e11d48", "#2563eb", "#7c3aed", "#64748b"])}
        ${renderDiffSection("🐾 احتمالات بحران حاد پنجه‌ها و تب", "ورم صرفاً بافت نرم دو دست جلو با پَدها، ناخن‌ها و محل تزریق سالم", "paw_differentials", ["#e11d48", "#d97706", "#2563eb", "#64748b"])}
      </div>

      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h2 class="card-title">🚨 هشدارهای حیاتی ایمنی و داروشناسی (EBVM)</h2>
            <p class="card-sub">شامل منع اکید NSAID نزدیک دگزامتازون و پرهیز از مروپنم تجربی</p>
          </div>
          <button class="btn btn-soft btn-sm no-print" id="btn-add-warn">+ افزودن هشدار</button>
        </div>
        <div class="warn-grid">
          ${(db.safety_warnings || []).map((w) => `
            <div class="warn-card ${esc(w.severity || "high")}">
              <div style="display:flex;justify-content:space-between;gap:6px;">
                <h4>${esc(w.title)}</h4>
                <button class="btn btn-xs btn-danger no-print" data-del-warn="${esc(w.id)}">×</button>
              </div>
              <p>${esc(w.text)}</p>
            </div>
          `).join("")}
        </div>
      </div>

      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h2 class="card-title">🧭 خط درمانی تخصصی و چک‌لیست تعاملی (فاز ۰ تا ۳)</h2>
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
              <button class="btn btn-xs btn-soft no-print" data-add-step="${esc(ph.phase)}">+ افزودن اقدام</button>
            </div>
            ${(ph.steps || []).map((st) => `
              <div class="check-item ${st.done ? "done" : ""}">
                <input type="checkbox" data-toggle-step="${esc(ph.phase)}:${esc(st.id)}" ${st.done ? "checked" : ""}>
                <div style="flex:1;min-width:0;">
                  <div class="check-title">${esc(st.label_fa)}</div>
                  <div class="check-meta">${esc(st.rationale_fa || "")}</div>
                  ${st.safety_note_fa ? `<div class="check-safe">⚠️ ${esc(st.safety_note_fa)}</div>` : ""}
                </div>
                <button class="btn btn-xs btn-danger no-print" data-del-step="${esc(ph.phase)}:${esc(st.id)}">×</button>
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
          <button class="btn btn-primary btn-sm no-print" id="btn-add-note">+ افزودن یادداشت</button>
        </div>
        ${(db.clinical_notes || []).map((n) => `
          <div class="tl-section think" style="margin-top:8px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <strong>${esc(n.author)} · <span style="color:var(--text-soft);font-weight:500;">${esc(n.date)}</span></strong>
              <div style="display:flex;gap:6px;" class="no-print">
                <button class="btn btn-xs" data-edit-note="${esc(n.id)}">ویرایش</button>
                <button class="btn btn-xs btn-danger" data-del-note="${esc(n.id)}">حذف</button>
              </div>
            </div>
            <p style="margin:6px 0 0;font-size:13px;color:var(--text-muted);white-space:pre-wrap;">${esc(n.text)}</p>
          </div>
        `).join("")}
      </div>

      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h2 class="card-title">📚 کتابخانه منابع علمی تاییدشده (${refs.length} منبع)</h2>
            <p class="card-sub">ABCD، ESCCAP 2026، ISCAID/ACVIM، ISFM/AAFP 2024، Cornell eClinpath و مقالات PMC/PubMed</p>
          </div>
          <button class="btn btn-soft btn-sm no-print" id="btn-add-ref">+ افزودن منبع</button>
        </div>
        <div class="filter-row" style="margin-bottom:10px;">
          <button class="filter-pill ${state.refFilter === "all" ? "active" : ""}" data-ref-filter="all">همه (${refs.length})</button>
          ${pillars.map((pid) => `<button class="filter-pill ${state.refFilter === pid ? "active" : ""}" data-ref-filter="${esc(pid)}">${esc(pid)}</button>`).join("")}
        </div>
        <div class="ref-grid">
          ${filteredRefs.map((r) => `
            <div class="ref-card">
              <div style="display:flex;justify-content:space-between;gap:6px;">
                <a class="ref-title" href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener noreferrer">${esc(r.title)} ↗</a>
                <button class="btn btn-xs btn-danger no-print" data-del-ref="${esc(r.id)}">×</button>
              </div>
              <div class="ref-meta">${esc(r.publisher)} (${esc(r.year)}) · ${esc(r.ebm_grade)}</div>
            </div>
          `).join("")}
        </div>
      </div>
    `;

    // Bind events
    document.querySelectorAll(".diff-card .diff-head").forEach((h) => {
      h.onclick = () => h.closest(".diff-card").classList.toggle("open");
    });
    document.querySelectorAll("[data-add-diff]").forEach((b) => {
      b.onclick = () => openDiffModal(b.dataset.addDiff, null);
    });
    document.querySelectorAll("[data-edit-diff]").forEach((b) => {
      b.onclick = () => {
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

    document.querySelectorAll("[data-ref-filter]").forEach((b) => {
      b.onclick = () => { state.refFilter = b.dataset.refFilter; renderAnalysis(); };
    });
    document.getElementById("btn-add-ref").onclick = () => {
      openFormModal("افزودن منبع علمی", [
        { name: "title", label: "عنوان مقاله / گایدلاین", required: true, full: true },
        { name: "publisher", label: "ناشر / ژورنال", required: true },
        { name: "year", label: "سال", value: "2026" },
        { name: "pillar_id", label: "محور", type: "select", value: "lungworm", options: ["lungworm", "mycosis", "paw_impa", "hematology", "iscaid_bal", "other"].map((v) => ({ value: v, label: v })) },
        { name: "ebm_grade", label: "سطح شواهد", value: "Peer-Reviewed" },
        { name: "url", label: "لینک معتبر (https://...)", ltr: true, required: true, full: true }
      ], async (fd) => {
        db.references.push({ id: uid("ref"), ...fd });
        await dbm.commitLocal("ref_added");
        renderHeader();
        renderAnalysis();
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

  /* ==================== TAB 5: PRINTABLE VETERINARY REPORT ==================== */
  function buildPlainVetSummary() {
    const db = D();
    const p = db.profile;
    const cs = p.current_status;
    const cr = p.crisis_summary;
    const l1 = db.labs[0];
    const l2 = db.labs[db.labs.length - 1];
    return [
      `گزارش ارجاع دامپزشکی — ${p.official_name} (${p.nickname})`,
      `مشخصات: ${p.species} | ${p.sex} | ${p.age} | ${p.location} | رشد وزنی: 1.8 → 2.5 → 3–3.5 kg`,
      `وضعیت فعلی (${cs.date}): ${cs.headline}. ${cs.details}`,
      `بحران حاد (${cr.date}): ۳ روز پس از Co-amoxiclav LA، ورم صرفاً بافت نرم دو دست جلو (پَدها، ناخن‌ها و محل تزریق پشت گردن سالم)، تب تاییدشده، RR=${cr.rr_rest}، HR=${cr.hr_rest}. کاهش ورم پیش از داروهای بیمارستان آغاز شد.`,
      `آزمایش خون (${l1?.date} → ${l2?.date}): HCT ${l1?.cbc?.HCT?.value}% → ${l2?.cbc?.HCT?.value}% | RBC ${l1?.cbc?.RBC?.value} → ${l2?.cbc?.RBC?.value} | Hb ${l1?.cbc?.Hb?.value} → ${l2?.cbc?.Hb?.value} | Band ${l1?.cbc?.Band?.value}% → ${l2?.cbc?.Band?.value}% | WBC ${l2?.cbc?.WBC?.value} | MCHC چاپی 13.1 (واقعی ~30.7) | TP 7.8, Alb 3.5, Glob 4.3 (A:G=0.81), ALT 82, Scr 1.6 | FIV/FeLV/Toxo منفی.`,
      `داروهای مصرف‌شده: Rx1 کامل (کلیندامایسین+ماربوفلوکساسین ۶–۷ روز + اسپری فلوتیکازون/سالمترول ≥۱ هفته)، Rx2 تزریق نشد، فنبندازول ۲ دوره (۱۰ + ۱۴ روز → قطع سرفه)، فقط ۱ بار نبولایزر، داکسی‌سیکلین+امگا۳+Eurovet کامل (قطع مجدد سرفه)، هیچ قطره موضعی کرم ریه مصرف نشده، Rx4 فقط ۱ نوبت و BAL لغو شد.`,
      `۵ اقدام پیشنهادی بدون بیهوشی: ۱) ثبت عدد دقیق تب ۲) SpO2 + ارزیابی هیدراتاسیون ۳) رادیوگرافی ساده دو دست جلو ۴) آزمایش مدفوع بائرمن ۳ روزه + فلوتاسیون ۵) پایش و تنظیم ضددرد ایمن (منع NSAID نزدیک به دگزامتازون طبق ISFM/AAFP 2024).`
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
            <h2>گزارش فنی و بالینی ارجاع دامپزشکی — ${esc(p.official_name)} (${esc(p.nickname)})</h2>
            <div class="sub">${esc(p.species)} | ${esc(p.sex)} | ${esc(p.age)} | ${esc(p.location)} | شماره پرونده: ${esc(p.file_number)}</div>
          </div>
          <div style="text-align:left;font-size:12px;color:#475569;">
            <div><strong>تاریخ تولید گزارش:</strong> ${new Date().toLocaleDateString("fa-IR")}</div>
            <div><strong>مبتنی بر:</strong> ۴ سری رادیوگرافی + ۲ آزمایش + ۴ نسخه + مصاحبه کامل</div>
          </div>
        </div>

        <section class="report-sec">
          <h3>۱. چکیده بالینی و وضعیت فعلی</h3>
          <div class="report-box">
            <div><strong>وضعیت فعلی (${esc(cs.date)}):</strong> ${esc(cs.headline)}. ${esc(cs.details)}</div>
            <div style="margin-top:4px;"><strong>زمینه:</strong> ${esc(p.lifestyle)}. ${esc(p.epidemiology_note)} واکسن و عقیم‌سازی به تعویق افتاده است.</div>
            <div style="margin-top:4px;"><strong>رشد وزنی تاییدشده:</strong> ${(db.weights || []).map((w) => `${esc(w.date)}: ${esc(w.kg)} kg`).join(" ← ")}</div>
            <div style="margin-top:4px;"><strong>خلاصه بحران حاد (${esc(cr.date)}):</strong> ۳ روز پس از Co-amoxiclav LA زیرپوستی پشت گردن/کتف (محل تزریق کاملاً سالم)، ${esc(cr.paw_morphology)}. <strong>تب:</strong> ${esc(cr.fever_status)} | <strong>RR:</strong> <span class="ltr">${esc(cr.rr_rest)}</span> | <strong>HR:</strong> <span class="ltr">${esc(cr.hr_rest)}</span> | <strong>SpO2:</strong> ${esc(cr.spo2_status)}. سیر ورم: ${esc(cr.swelling_course)}.</div>
          </div>
        </section>

        <section class="report-sec">
          <h3>۲. جدول تطبیقی آزمایش خون (شهریور در برابر آذر) و بیوشیمی</h3>
          <div class="grid-2" style="gap:10px;">
            <table>
              <thead><tr><th>CBC</th><th>۱۸ شهریور</th><th>۲۸ آذر</th><th>مرجع</th></tr></thead>
              <tbody>
                ${cbcKeys.map((k) => {
                  const a = l1?.cbc?.[k], b = l2?.cbc?.[k];
                  return `<tr><td><strong>${esc(k)}</strong></td><td class="num">${a ? esc(a.value) : "—"}</td><td class="num"><strong>${b ? esc(b.value) : "—"}</strong>${b?.flag === "high" ? " ↑" : b?.flag === "typo" ? " (تایپ؛ ~30.7)" : ""}</td><td class="num">${esc(b?.ref || a?.ref || "")}</td></tr>`;
                }).join("")}
              </tbody>
            </table>
            <div>
              <table>
                <thead><tr><th>بیوشیمی (۲۸ آذر)</th><th>مقدار</th><th>مرجع</th></tr></thead>
                <tbody>
                  ${Object.entries(l2?.biochem || {}).map(([k, v]) => `<tr><td><strong>${esc(k)}</strong></td><td class="num">${esc(v.value)}</td><td class="num">${esc(v.ref)} ${esc(v.unit)}</td></tr>`).join("")}
                </tbody>
              </table>
              <div class="report-box" style="margin-top:8px;">
                ${(l2?.kits || []).map((k) => `<div>• <strong>${esc(k.name)}:</strong> ${esc(k.result)}</div>`).join("")}
              </div>
            </div>
          </div>
        </section>

        <section class="report-sec">
          <h3>۳. خلاصه ۴ سری رادیوگرافی قفسه سینه</h3>
          <div class="report-box">
            <div>• <strong>۱۳ مرداد (بیمارستان گیلان):</strong> الگوی منتشر برونکواینتراستیشیال + گره‌های ریز در کل هر دو ریه. قلب و دیافراگم طبیعی، بدون افیوژن.</div>
            <div>• <strong>۱۸ شهریور (بیمارستان گیلان):</strong> عدم پاکسازی پس از دوره کامل Rx1 (کلیندامایسین + ماربوفلوکساسین ۶–۷ روز + اسپری فلوتیکازون/سالمترول). الگوی دانه‌دانه پشتی–خلفی واضح‌تر.</div>
            <div>• <strong>۷ آذر (کلینیک دلفین — دیجیتال):</strong> الگوی ندولار/گره‌ای درشت و منتشر دوطرفه با ضخیم‌شدگی برونش‌ها. قلب، نای و دیافراگم طبیعی.</div>
            <div>• <strong>۲۴ آذر (کلینیک دلفین — دیجیتال):</strong> عملاً بدون تغییر رادیوگرافیک نسبت به ۷ آذر.</div>
          </div>
          ${state.reportIncludeXrays ? `<div class="report-xrays">${keyXrays.map((m) => `<div class="report-xray-card"><img src="${esc(dbm.resolveMediaSrc(m))}" alt="${esc(m.title)}"><div><strong>${esc(m.date)}</strong> — ${esc(m.clinic)}</div></div>`).join("")}</div>` : ""}
        </section>

        <section class="report-sec">
          <h3>۴. کارنامه دقیق مصرف واقعی داروها (تطبیق‌شده)</h3>
          <table>
            <thead><tr><th>تاریخ</th><th>دارو</th><th>مصرف واقعی</th><th>پاسخ بالینی / عکس</th></tr></thead>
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
              <strong>ب) بحران حاد دست‌های جلو و تب:</strong>
              <ol style="margin:6px 0 0;padding-right:18px;">
                ${(db.paw_differentials || []).map((d) => `<li><strong>${esc(d.probability_pct)}%</strong> — ${esc(d.name_fa)}</li>`).join("")}
              </ol>
            </div>
          </div>
        </section>

        <section class="report-sec">
          <h3>۶. درخواست‌های پیشنهادی برای ویزیت پیش‌رو (بدون بیهوشی) و هشدارها</h3>
          <div class="report-box">
            <ol style="margin:0;padding-right:18px;">
              ${(db.roadmap_phases || []).filter((ph) => ph.phase === "1").flatMap((ph) => ph.steps).map((s) => `<li><strong>${esc(s.label_fa)}:</strong> ${esc(s.rationale_fa)}</li>`).join("")}
            </ol>
            <div style="margin-top:8px;padding-top:8px;border-top:1px dashed #cbd5e1;color:#9f1239;">
              <strong>هشدار دارویی (ISFM/AAFP 2024):</strong> اکیداً از تجویز NSAID همزمان یا بلافاصله پس از دگزامتازون خودداری شود. مروپنم تجربی بدون کشت/آنتی‌بیوگرام MDR تکرار نشود.
            </div>
          </div>
        </section>

        <section class="report-sec">
          <h3>۷. آخرین ثبت‌های پایش روزانه و یادداشت‌ها</h3>
          <table>
            <thead><tr><th>تاریخ</th><th>تب</th><th>تنفس</th><th>ضربان</th><th>ورم (۰–۵)</th><th>توضیحات</th></tr></thead>
            <tbody>
              ${(db.daily_logs || []).map((l) => `<tr><td>${esc(l.date)}</td><td>${esc(l.temp || "—")}</td><td class="num">${l.rr ?? "—"}</td><td class="num">${l.hr ?? "—"}</td><td class="num">${l.swelling_score ?? 0}/5</td><td>${esc(l.note || "")}</td></tr>`).join("")}
            </tbody>
          </table>
          ${(db.clinical_notes || []).map((n) => `<div class="report-box" style="margin-top:8px;"><strong>${esc(n.author)} (${esc(n.date)}):</strong> ${esc(n.text)}</div>`).join("")}
        </section>

        ${db.rescue_plan ? `
        <section class="report-sec">
          <h3>۸. 🚑 برنامه نجات پیشنهادی (تلفیق شواهد نئون و کلاود برای ویزیت پیش‌رو)</h3>
          <div class="report-box">
            <div><strong>وضعیت فعلی:</strong> ${esc(db.rescue_plan.status_now_fa)}</div>
            <div style="margin-top:5px;color:#9f1239;"><strong>پرچم احتیاط دارویی:</strong> ${esc(db.rescue_plan.allergy_flag_fa)}</div>
            <div style="margin-top:8px;"><strong>چک‌لیست اولویت‌دار ویزیت:</strong></div>
            <ul style="margin:4px 0 0;padding-right:18px;list-style:none;">
              ${(db.rescue_plan.vet_checklist || []).slice().sort((a, b) => (a.priority || 99) - (b.priority || 99)).map((c) => `<li>${c.done ? "☑" : "☐"} <strong>(${esc(c.priority)})</strong> ${esc(c.item_fa)}</li>`).join("")}
            </ul>
            <div style="margin-top:8px;"><strong>ریتم پیشنهادی کرم ریه (Profender روز ۰ و ۱۴ پس از بائرمن ۳ روزه):</strong></div>
            <ol style="margin:4px 0 0;padding-right:18px;">
              ${(db.rescue_plan.lungworm_protocol?.steps || []).map((st) => `<li><strong>${esc(st.day_fa)}:</strong> ${esc(st.action_fa)}</li>`).join("")}
            </ol>
          </div>
        </section>` : ""}

        <div class="report-footer">
          <span>تهیه‌شده از سیستم پرونده پزشکی پویا — قلی (تیله)</span>
          <span>دارای ${(db.references || []).length} منبع معتبر EBVM (ABCD, ESCCAP 2026, ISCAID, ISFM/AAFP 2024, eClinpath)</span>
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
        toast("✅ خلاصه متنی برای ارسال به دامپزشک کپی شد.");
      } catch (_) {
        toast("کپی خودکار مجاز نبود؛ از پرینت یا انتخاب متن استفاده کنید.");
      }
    };
  }

  /* ==================== TAB 6: REAL SIMILAR PUBLISHED CASES ==================== */
  function buildCasesCompareSVG(categories) {
    if (!categories || !categories.length) return "";
    const W = 780;
    const rowH = 44;
    const padT = 14, padB = 18, labelX = 248, barStart = 266, barMax = 458;
    const H = padT + categories.length * rowH + padB;
    const rows = categories.map((cat, idx) => {
      const y = padT + idx * rowH;
      const mW = Math.round(((+cat.match_pct || 0) / 100) * barMax);
      const pW = Math.round(((+cat.prognosis_pct || 0) / 100) * barMax);
      return `
        <g data-svg-cat="${esc(cat.id)}" style="cursor:pointer;">
          <text x="${labelX}" y="${y + 21}" text-anchor="start" direction="rtl" fill="var(--text)" font-size="12" font-weight="700">${esc(cat.short_fa)}</text>
          <rect x="${barStart}" y="${y + 4}" width="${barMax}" height="12" rx="6" fill="var(--surface-3)"/>
          <rect x="${barStart}" y="${y + 4}" width="${mW}" height="12" rx="6" fill="${esc(cat.color || "var(--primary)")}"/>
          <text x="${barStart + mW + 6}" y="${y + 14}" text-anchor="start" fill="var(--text)" font-size="11" font-weight="800">${cat.match_pct}%</text>
          <rect x="${barStart}" y="${y + 21}" width="${barMax}" height="12" rx="6" fill="var(--surface-3)"/>
          <rect x="${barStart}" y="${y + 21}" width="${pW}" height="12" rx="6" fill="var(--emerald)"/>
          <text x="${barStart + pW + 6}" y="${y + 31}" text-anchor="start" fill="var(--emerald)" font-size="11" font-weight="800">${cat.prognosis_pct}%</text>
        </g>
      `;
    }).join("");
    return `<svg viewBox="0 0 ${W} ${H}" style="direction:ltr;width:100%;min-width:600px;height:auto;" role="img" aria-label="نمودار تطابق بالینی و نرخ بهبودی دسته‌بندی‌ها">${rows}</svg>`;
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
    const catMap = new Map(categories.map((c) => [c.id, c]));
    const triage = sc.triage_alert_fa || {};

    const totalCases = cases.length;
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

    const outcomeChip = (o, lbl) => {
      if (o === "cured") return `<span class="chip chip-emerald">✅ ${esc(lbl || "بهبود کامل")}</span>`;
      if (o === "controlled") return `<span class="chip chip-blue">🩺 ${esc(lbl || "قابل کنترل")}</span>`;
      return `<span class="chip chip-rose">⚠️ ${esc(lbl || "درس عبرت")}</span>`;
    };

    container.innerHTML = `
      <div class="triage-alert-card">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
          <div>
            <span class="chip chip-rose" style="margin-bottom:6px;">اولویت حیاتی — ۳ و ۴ دی ۱۴۰۵</span>
            <h2>🚨 ${esc(triage.title || "")}</h2>
          </div>
          <span class="chip chip-emerald num">${totalCases} کیس/کوهورت واقعی PMC/PubMed</span>
        </div>
        <p>${esc(triage.summary || "")}</p>
        <div class="grid-2">
          <div class="triage-box danger">
            <h4>🔴 علائم هشدار فوری امشب (تا فردا صبر نکنید!)</h4>
            <ul>${(triage.tonight_red_flags || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
          </div>
          <div class="triage-box action">
            <h4>🩺 ۵ اولویت کلیدی ویزیت فردا (۴ دی — بدون بیهوشی)</h4>
            <ul>${(triage.tomorrow_vet_top5 || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
          </div>
        </div>
      </div>

      <div class="kpi-grid section-gap">
        <div class="kpi-card">
          <div class="kpi-label">کیس‌ها و مطالعات واقعی</div>
          <div class="kpi-val num">${totalCases}</div>
          <div class="kpi-note">۱۰۰٪ دارای لینک PMC/PubMed</div>
        </div>
        <div class="kpi-card blue">
          <div class="kpi-label">دسته‌بندی تشخیصی</div>
          <div class="kpi-val num">${categories.length}</div>
          <div class="kpi-note">تفکیک‌شده بر اساس علت</div>
        </div>
        <div class="kpi-card ok">
          <div class="kpi-label">کیس‌های بهبود کامل</div>
          <div class="kpi-val num">${curedCount}</div>
          <div class="kpi-note">درمان قطعی با پروتکل صحیح</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">کیس‌های کنترل موفق</div>
          <div class="kpi-val num">${controlledCount}</div>
          <div class="kpi-note">پاسخ پایدار با پایش منظم</div>
        </div>
        <div class="kpi-card warn">
          <div class="kpi-label">میانگین تطابق با قلی</div>
          <div class="kpi-val num">${avgMatch}%</div>
          <div class="kpi-note">بر اساس الگوی چندارگانی</div>
        </div>
        <div class="kpi-card ok">
          <div class="kpi-label">بالاترین نرخ بهبودی</div>
          <div class="kpi-val num">۹۴–۹۶٪</div>
          <div class="kpi-note">کرم ریه، مایکوپلاسما و FIP+GS</div>
        </div>
      </div>

      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h2 class="card-title">📊 لایه ۱: ماتریس مقایسه ۶ دسته تشخیصی (کلیک برای فیلتر کیس‌ها)</h2>
            <p class="card-sub">نوار رنگی بالا: میزان تطابق با پرونده قلی | نوار سبز پایین: نرخ بهبودی/پیش‌آگهی واقعی در مقالات</p>
          </div>
          ${state.caseCatFilter !== "all" ? `<button class="btn btn-sm" id="btn-clear-cat-filter" type="button">نمایش همه دسته‌ها</button>` : ""}
        </div>
        <div class="legend-row">
          <span class="legend-item"><span class="legend-swatch" style="background:var(--primary);"></span>میزان تطابق با پرونده قلی (%)</span>
          <span class="legend-item"><span class="legend-swatch" style="background:var(--emerald);"></span>نرخ بهبودی / پیش‌آگهی منتشرشده (%)</span>
        </div>
        <div class="chart-box">${buildCasesCompareSVG(categories)}</div>
        <div class="cat-grid" style="margin-top:12px;">
          ${categories.map((cat) => {
            const cnt = cases.filter((c) => c.category_id === cat.id).length;
            const active = state.caseCatFilter === cat.id;
            return `<button class="cat-card ${active ? "active" : ""}" style="border-top-color:${esc(cat.color)};" data-pick-cat="${esc(cat.id)}" type="button">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <span class="cat-card-title">${esc(cat.short_fa)}</span>
                <span class="chip num">${cnt} کیس</span>
              </div>
              <div class="cat-meters">
                <div>
                  <div class="cat-meter-row"><span>تطابق با قلی</span><span class="num">${cat.match_pct}%</span></div>
                  <div class="progress-track" style="height:6px;margin-top:3px;"><div class="progress-fill" style="width:${cat.match_pct}%;background:${esc(cat.color)};"></div></div>
                </div>
                <div>
                  <div class="cat-meter-row"><span>پیش‌آگهی با درمان</span><span class="num" style="color:var(--emerald);">${cat.prognosis_pct}%</span></div>
                  <div class="progress-track" style="height:6px;margin-top:3px;"><div class="progress-fill" style="width:${cat.prognosis_pct}%;background:var(--emerald);"></div></div>
                </div>
              </div>
              <div class="cat-card-clue">${esc(cat.qoli_clue_fa)}</div>
              <div style="font-size:11.5px;color:var(--text-soft);"><strong>تشخیص طلایی:</strong> ${esc(cat.gold_diagnostic_fa)}</div>
            </button>`;
          }).join("")}
        </div>
      </div>

      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h2 class="card-title">🔬 لایه ۲: بانک کیس‌های واقعی منتشرشده (${filtered.length} از ${totalCases})</h2>
            <p class="card-sub">روی هر کیس کلیک کنید تا شباهت/تفاوت با قلی، روند تشخیصی، پروتکل دقیق دارویی (دوز و مدت)، سیر بهبودی و لینک اصل مقاله باز شود.</p>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;" class="no-print">
            <button class="btn btn-sm" id="btn-expand-all-cases" type="button">باز کردن همه</button>
            <button class="btn btn-sm" id="btn-collapse-all-cases" type="button">بستن همه</button>
            <button class="btn btn-primary btn-sm" id="btn-add-case" type="button">+ افزودن کیس مشابه</button>
          </div>
        </div>

        <div class="case-toolbar">
          <div class="filter-row">
            <button class="filter-pill ${state.caseCatFilter === "all" ? "active" : ""}" data-case-cat="all">همه دسته‌ها (${totalCases})</button>
            ${categories.map((cat) => {
              const cnt = cases.filter((c) => c.category_id === cat.id).length;
              return `<button class="filter-pill ${state.caseCatFilter === cat.id ? "active" : ""}" data-case-cat="${esc(cat.id)}">${esc(cat.short_fa)} (${cnt})</button>`;
            }).join("")}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <select class="input" id="sel-case-outcome" style="width:auto;min-width:155px;">
              <option value="all" ${state.caseOutcomeFilter === "all" ? "selected" : ""}>همه نتایج</option>
              <option value="cured" ${state.caseOutcomeFilter === "cured" ? "selected" : ""}>✅ بهبود کامل</option>
              <option value="controlled" ${state.caseOutcomeFilter === "controlled" ? "selected" : ""}>🩺 قابل کنترل</option>
              <option value="fatal_lesson" ${state.caseOutcomeFilter === "fatal_lesson" ? "selected" : ""}>⚠️ درس عبرت</option>
            </select>
            <input class="input case-search" id="inp-case-search" type="search" value="${esc(state.caseSearch)}" placeholder="جستجو در نام دارو، علائم، تشخیص...">
          </div>
        </div>

        ${filtered.length ? filtered.map((c) => {
          const cat = catMap.get(c.category_id);
          const isOpen = state.openCaseIds.has(c.id);
          return `<article class="case-card ${isOpen ? "open" : ""}" style="border-right-color:${esc(cat?.color || "var(--primary)")};" data-case-id="${esc(c.id)}">
            <button class="case-card-head" type="button" data-toggle-case="${esc(c.id)}">
              <div style="min-width:0;flex:1;">
                <div class="case-card-title">${esc(c.title_fa)}</div>
                <div class="case-card-cite">${esc(c.citation)} · ${esc(c.signalment)}</div>
              </div>
              <div class="case-badges">
                <span class="chip" style="border-color:${esc(cat?.color || "var(--border)")};">${esc(cat?.short_fa || c.category_id)}</span>
                <span class="chip chip-primary num">تطابق ${esc(c.match_pct)}%</span>
                ${outcomeChip(c.outcome, c.outcome_label_fa)}
                <span style="font-size:15px;color:var(--text-soft);">${isOpen ? "▴" : "▾"}</span>
              </div>
            </button>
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
                <h4>💊 پروتکل دقیق درمانی (مستند در مقاله — صرفاً جهت بررسی دامپزشک معالج)</h4>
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
                <h4>🎯 کاربرد مستقیم این کیس برای تصمیم‌گیری درباره قلی</h4>
                <div style="color:var(--text);font-weight:600;">${esc(c.takeaway_for_qoli_fa || "")}</div>
              </div>

              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:12px;">
                <a class="btn btn-soft btn-sm" href="${esc(safeUrl(c.url))}" target="_blank" rel="noopener noreferrer">🔗 مطالعه اصل مقاله در PubMed / PMC ↗</a>
                <button class="btn btn-xs btn-danger no-print" data-del-case="${esc(c.id)}" type="button">حذف کیس</button>
              </div>
            </div>
          </article>`;
        }).join("") : `<div style="padding:18px;text-align:center;color:var(--text-soft);">کیسی با این فیلتر پیدا نشد.</div>`}
      </div>

      <div class="card section-gap">
        <div class="card-header">
          <div>
            <h2 class="card-title">📋 لایه ۳: جدول مرجع مقایسه پروتکل‌های درمانی شواهد‌محور</h2>
            <p class="card-sub">جمع‌بندی خطوط اول درمانی در ۶ دسته تشخیصی (برای مرور سریع همراه با دامپزشک معالج در ویزیت فردا — تنظیم دوز نهایی صرفاً بر عهده دامپزشک است)</p>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>دسته تشخیصی</th>
                <th>پروتکل خط اول شواهد‌محور</th>
                <th>مدت درمان</th>
                <th>زمان انتظار پاسخ</th>
                <th>هشدار حیاتی اختصاصی قلی</th>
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
    document.querySelectorAll("[data-pick-cat], [data-case-cat], [data-svg-cat]").forEach((el) => {
      el.onclick = () => {
        const val = el.dataset.pickCat || el.dataset.caseCat || el.dataset.svgCat;
        state.caseCatFilter = (el.dataset.pickCat && state.caseCatFilter === val) ? "all" : val;
        renderSimilarCases();
      };
    });
    const clr = document.getElementById("btn-clear-cat-filter");
    if (clr) clr.onclick = () => { state.caseCatFilter = "all"; renderSimilarCases(); };

    document.getElementById("sel-case-outcome").onchange = (e) => {
      state.caseOutcomeFilter = e.target.value;
      renderSimilarCases();
    };
    const searchEl = document.getElementById("inp-case-search");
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

    document.querySelectorAll("[data-toggle-case]").forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.toggleCase;
        if (state.openCaseIds.has(id)) state.openCaseIds.delete(id);
        else state.openCaseIds.add(id);
        btn.closest(".case-card").classList.toggle("open");
        const arrow = btn.querySelector(".case-badges span:last-child");
        if (arrow) arrow.textContent = state.openCaseIds.has(id) ? "▴" : "▾";
      };
    });
    document.getElementById("btn-expand-all-cases").onclick = () => {
      filtered.forEach((c) => state.openCaseIds.add(c.id));
      renderSimilarCases();
    };
    document.getElementById("btn-collapse-all-cases").onclick = () => {
      state.openCaseIds.clear();
      renderSimilarCases();
    };
    document.getElementById("btn-add-case").onclick = () => openAddCaseModal();
    document.querySelectorAll("[data-del-case]").forEach((btn) => {
      btn.onclick = async () => {
        if (!confirm("این کیس از بانک کیس‌های مشابه حذف شود؟")) return;
        D().similar_cases.cases = D().similar_cases.cases.filter((c) => c.id !== btn.dataset.delCase);
        await dbm.commitLocal("case_deleted");
        renderSimilarCases();
        toast("کیس حذف شد.");
      };
    });
  }

  function openAddCaseModal() {
    const cats = (D().similar_cases?.categories || []).map((c) => ({ value: c.id, label: c.short_fa }));
    openFormModal("افزودن کیس مشابه واقعی جدید", [
      { name: "title_fa", label: "عنوان کیس", required: true, full: true },
      { name: "category_id", label: "دسته‌بندی", type: "select", value: cats[0]?.value || "lungworm", options: cats },
      { name: "match_pct", label: "درصد تطابق با قلی (%)", type: "number", value: 75, required: true },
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
        match_pct: Math.max(0, Math.min(100, +fd.match_pct || 70)),
        outcome: fd.outcome,
        outcome_label_fa: fd.outcome_label_fa,
        prognosis_fa: fd.prognosis_fa,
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
      renderSimilarCases();
      toast("کیس جدید اضافه شد.");
    });
  }

  /* ==================== TAB 7: AI MODEL OPINIONS (CUSTOMIZABLE) ==================== */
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
        <div class="kpi-grid" style="margin-top:8px;">
          <div class="kpi-card">
            <div class="kpi-label">مدل‌های ثبت‌شده</div>
            <div class="kpi-value">${modelNames.length}</div>
            <div class="kpi-sub">${esc(modelNames.join(" · ") || "—")}</div>
          </div>
          <div class="kpi-card" style="border-top-color:var(--blue);">
            <div class="kpi-label">تعداد گزارش‌ها / نوبت‌ها</div>
            <div class="kpi-value">${entries.length}</div>
            <div class="kpi-sub">قابل ویرایش و افزودن نامحدود</div>
          </div>
          <div class="kpi-card" style="border-top-color:var(--emerald);">
            <div class="kpi-label">محورهای اجماع</div>
            <div class="kpi-value">${consensusCount}</div>
            <div class="kpi-sub">اتفاق نظر شواهد‌محور</div>
          </div>
          <div class="kpi-card" style="border-top-color:var(--amber);">
            <div class="kpi-label">محورهای اصلاح / اختلاف</div>
            <div class="kpi-value">${refinedCount}</div>
            <div class="kpi-sub">نیازمند دقت در ویزیت</div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">⚖️ لایه ۱: ماتریس مقایسه، اجماع و اصلاحات (نئون در برابر کلاود)</h3>
            <div class="card-sub">نگاه یک‌صفحه‌ای روی نقاط توافق کامل و ۵ اصلاح بالینی کلیدی بر اساس داده‌های واقعی پرونده قلی</div>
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
              <div class="model-cm-cols">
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

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">🗂️ لایه ۲: آرشیو کامل نظرات مدل‌ها (${filtered.length} از ${entries.length})</h3>
            <div class="card-sub">روی هر کارت کلیک کنید تا فرضیه‌ها، برنامه اقدام، هشدارها و متن مرجع باز شود. می‌توانید نظر هر مدل جدیدی (GPT، Grok، Gemini، Claude یا دامپزشک) را اضافه یا ویرایش کنید.</div>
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
          <input class="input case-search" id="inp-model-search" type="search" placeholder="جستجو در متن نظرات مدل‌ها..." value="${esc(state.modelSearch)}">
        </div>

        <div>
          ${filtered.map((entry) => {
            const isOpen = state.openModelIds.has(entry.id);
            const color = entry.accent_color || "var(--primary)";
            return `
              <article class="model-entry-card ${isOpen ? "open" : ""}" style="border-right-color:${esc(color)};">
                <button class="model-entry-head" type="button" data-toggle-model="${esc(entry.id)}">
                  <div>
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                      <span class="model-badge" style="background:${esc(color)};">${esc(entry.model_name)}</span>
                      <strong style="font-size:14px;color:var(--text);">${esc(entry.provider_tag || "")}</strong>
                    </div>
                    <div style="font-size:12px;color:var(--text-soft);margin-top:4px;">${esc(entry.date_fa || "")} · ${esc(entry.stance_fa || "")}</div>
                  </div>
                  <div class="case-badges">
                    <span style="font-size:14px;color:var(--text-soft);">${isOpen ? "▴" : "▾"}</span>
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
        btn.closest(".model-entry-card").classList.toggle("open");
        const arrow = btn.querySelector(".case-badges span:last-child");
        if (arrow) arrow.textContent = state.openModelIds.has(id) ? "▴" : "▾";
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

  function openModelOpinionModal(existing) {
    const splitL = (s) => String(s || "").split("\n").map((x) => x.trim()).filter(Boolean);
    openFormModal(existing ? "ویرایش نظر مدل" : "افزودن نظر مدل جدید (قابل سفارشی‌سازی)", [
      { name: "model_name", label: "نام مدل (مثلاً نئون، کلاود، GPT-5، Grok، دامپزشک)", value: existing?.model_name || "", required: true },
      { name: "provider_tag", label: "عنوان نوبت / نقش", value: existing?.provider_tag || "مشاوره تخصصی جدید" },
      { name: "date_fa", label: "تاریخ ثبت", value: existing?.date_fa || new Date().toLocaleDateString("fa-IR"), required: true },
      { name: "accent_color", label: "رنگ شاخص کارت", type: "select", value: existing?.accent_color || "#2563eb", options: [
        { value: "#0f766e", label: "سبز فیروزه‌ای (نئون)" },
        { value: "#c26a2b", label: "نارنجی گرم (کلاود)" },
        { value: "#2563eb", label: "آبی (GPT / عمومی)" },
        { value: "#7c3aed", label: "بنفش (Grok / تخصصی)" },
        { value: "#059669", label: "سبز زمردی (دامپزشک)" },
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
        accent_color: fd.accent_color || "#2563eb",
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
      if (existing) {
        Object.assign(existing, rec);
      } else {
        D().model_opinions.entries.unshift(rec);
        state.openModelIds.add(rec.id);
      }
      await dbm.commitLocal(existing ? "model_opinion_updated" : "model_opinion_added");
      renderModelOpinions();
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
      { name: "neon_view_fa", label: "نظر نئون (یا مدل اول)", type: "textarea", full: true, required: true },
      { name: "claude_view_fa", label: "نظر کلاود (یا مدل دوم)", type: "textarea", full: true, required: true },
      { name: "clinical_verdict_fa", label: "جمع‌بندی عملیاتی برای دامپزشک", type: "textarea", full: true, required: true }
    ], async (fd) => {
      if (!D().model_opinions.consensus_matrix) D().model_opinions.consensus_matrix = [];
      D().model_opinions.consensus_matrix.push({
        id: uid("cm"),
        topic_fa: fd.topic_fa,
        status: fd.status,
        status_label_fa: fd.status_label_fa,
        neon_view_fa: fd.neon_view_fa,
        claude_view_fa: fd.claude_view_fa,
        clinical_verdict_fa: fd.clinical_verdict_fa
      });
      await dbm.commitLocal("consensus_row_added");
      renderModelOpinions();
      toast("ردیف مقایسه اضافه شد.");
    });
  }

  /* ==================== TAB 8: RESCUE PLAN ==================== */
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
            <strong>🔬 بازبینی و تکمیل شواهد‌محور نئون روی این برنامه:</strong> ${esc(rp.neon_review_fa)}
          </div>` : ""}
      </div>

      <div class="card rescue-red-card">
        <div class="card-header" style="margin-bottom:8px;">
          <h3 class="card-title" style="color:var(--rose);">🚨 علائم هشدار فوری (در صورت مشاهده، بدون معطلی اورژانس!)</h3>
        </div>
        <ul style="margin:0;padding-right:20px;font-size:13px;color:var(--text);line-height:1.75;">
          ${(rp.red_flags || []).map((rf) => `<li><strong>${esc(rf)}</strong></li>`).join("")}
        </ul>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">🔄 بازخوانی تایم‌لاین (اپیزود حاد دست‌ها در برابر ریه مزمن)</h3>
            <div class="card-sub">تلفیق بازبینی تایم‌لاین کلاود با داده‌های دقیق پرونده قلی (نئون)</div>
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

      <div class="card">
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
            <label class="check-item" style="cursor:pointer;">
              <input type="checkbox" data-rescue-chk="${esc(item.id)}" ${item.done ? "checked" : ""}>
              <div style="flex:1;min-width:0;">
                <div style="font-size:13px;font-weight:700;color:var(--text);${item.done ? "text-decoration:line-through;opacity:0.65;" : ""}">
                  <span class="badge badge-primary" style="margin-left:6px;">اولویت ${esc(item.priority)}</span>
                  ${esc(item.item_fa)}
                </div>
              </div>
              <button class="btn btn-xs btn-danger no-print" type="button" data-del-rescue-chk="${esc(item.id)}" title="حذف">✕</button>
            </label>
          `).join("")}
        </div>
      </div>

      <div class="card">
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

      <div class="card">
        <div class="warn-card info" style="margin:0;">
          <h4>💊 وضعیت درد و قانون ایمنی مسکن</h4>
          <p>${esc(rp.pain_note_fa || "")}</p>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">📝 یادداشت‌های برنامه نجات و ویزیت (${notes.length})</h3>
            <div class="card-sub">نتیجه ویزیت فردا، پاسخ دامپزشک یا مشاهدات شبانه را اینجا ثبت کنید.</div>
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

  /* ==================== GLOBAL INIT ==================== */
  function renderAll() {
    renderHeader();
    renderOverview();
    renderTimeline();
    renderDataCloud();
    renderAnalysis();
    renderSimilarCases();
    renderModelOpinions();
    renderRescuePlan();
    renderReport();
    updateSyncUI();
  }

  function bindGlobalEvents() {
    document.querySelectorAll(".tab-btn").forEach((b) => {
      b.addEventListener("click", () => switchTab(b.dataset.tab));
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
      if (document.getElementById("lightbox").classList.contains("open")) {
        if (e.key === "Escape") closeLightbox();
        else if (e.key === "ArrowLeft") document.getElementById("lb-next-btn").click();
        else if (e.key === "ArrowRight") document.getElementById("lb-prev-btn").click();
      } else if (e.key === "Escape") {
        closeFormModal();
        document.getElementById("sync-modal").classList.remove("open");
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
      document.getElementById("app-main").innerHTML = `<div class="card"><h3>خطا در بارگذاری پرونده</h3><p>${esc(err.message)}</p></div>`;
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
