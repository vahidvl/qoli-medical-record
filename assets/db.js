/* Qoli Medical Record — 3-Layer Persistent Database Engine
 * 1) IndexedDB (instant local persistence for DB JSON + uploaded binary/dataURL files)
 * 2) GitHub Contents API Sync (commits data/db.json & data/uploads/* directly to repo)
 * 3) Full JSON Backup / Restore (complete portability with zero data loss)
 */
(function () {
  const DB_NAME = "QoliMedicalDB";
  const DB_VERSION = 1;
  const DEFAULT_GH = {
    owner: "vahidvl",
    repo: "qoli-medical-record",
    branch: "main",
    dbPath: "data/db.json",
    uploadsDir: "data/uploads"
  };
  const LS_GH_KEY = "qoli_gh_config_v1";

  function openIDB() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) {
        return reject(new Error("IndexedDB unavailable"));
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const idb = e.target.result;
        if (!idb.objectStoreNames.contains("state")) {
          idb.createObjectStore("state", { keyPath: "key" });
        }
        if (!idb.objectStoreNames.contains("uploads")) {
          idb.createObjectStore("uploads", { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function idbGet(idb, store, key) {
    return new Promise((resolve, reject) => {
      const tx = idb.transaction(store, "readonly");
      const req = tx.objectStore(store).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  function idbPut(idb, store, val) {
    return new Promise((resolve, reject) => {
      const tx = idb.transaction(store, "readwrite");
      const req = tx.objectStore(store).put(val);
      req.onsuccess = () => resolve(val);
      req.onerror = () => reject(req.error);
    });
  }

  function idbDelete(idb, store, key) {
    return new Promise((resolve, reject) => {
      const tx = idb.transaction(store, "readwrite");
      const req = tx.objectStore(store).delete(key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  function idbGetAll(idb, store) {
    return new Promise((resolve, reject) => {
      const tx = idb.transaction(store, "readonly");
      const req = tx.objectStore(store).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  function idbClear(idb, store) {
    return new Promise((resolve, reject) => {
      const tx = idb.transaction(store, "readwrite");
      const req = tx.objectStore(store).clear();
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function base64ToUtf8(b64) {
    const clean = (b64 || "").replace(/\s+/g, "");
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }

  function loadGHConfig() {
    try {
      const raw = localStorage.getItem(LS_GH_KEY);
      if (raw) {
        return { ...DEFAULT_GH, ...JSON.parse(raw) };
      }
    } catch (_) {}
    return { ...DEFAULT_GH, token: "" };
  }

  function saveGHConfig(cfg) {
    const merged = { ...DEFAULT_GH, ...cfg };
    try {
      localStorage.setItem(LS_GH_KEY, JSON.stringify(merged));
    } catch (_) {}
    return merged;
  }

  function clearGHConfig() {
    try {
      localStorage.removeItem(LS_GH_KEY);
    } catch (_) {}
    return { ...DEFAULT_GH, token: "" };
  }

  async function compressImageIfNeeded(file, maxDim = 1400, quality = 0.82) {
    if (!file.type.startsWith("image/") || file.type === "image/gif" || file.type === "image/svg+xml") {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve({ dataUrl: reader.result, mime: file.type || "application/octet-stream", width: 0, height: 0, ext: (file.name.split(".").pop() || "bin").toLowerCase() });
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(reader.error);
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => resolve({ dataUrl: reader.result, mime: file.type, width: 0, height: 0, ext: "jpg" });
        img.onload = () => {
          let w = img.naturalWidth;
          let h = img.naturalHeight;
          if (w > maxDim || h > maxDim) {
            const ratio = Math.min(maxDim / w, maxDim / h);
            w = Math.round(w * ratio);
            h = Math.round(h * ratio);
          }
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL("image/jpeg", quality);
          resolve({ dataUrl, mime: "image/jpeg", width: w, height: h, ext: "jpg" });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function safeFilename(name) {
    return (name || "file")
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 48) || "upload";
  }

  class QoliDBManager {
    constructor() {
      this.idb = null;
      this.data = null;
      this.uploads = new Map(); // id -> {id, filename, mime, dataUrl, syncedToGithub, repoPath}
      this.dirty = false;
      this.lastSavedAt = null;
      this.lastSyncedAt = null;
      this.remoteSha = null;
      this.gh = loadGHConfig();
    }

    async init() {
      try {
        this.idb = await openIDB();
        const saved = await idbGet(this.idb, "state", "main_db");
        const allUploads = await idbGetAll(this.idb, "uploads");
        for (const u of allUploads) {
          this.uploads.set(u.id, u);
        }
        if (saved && saved.data && saved.dirty) {
          // Local unsynced edits take priority so nothing is ever lost; non-destructively backfill v3.0 scientific modules
          this.data = saved.data;
          const warnDoxy = (this.data.safety_warnings || []).find((w) => w.id === "warn_doxy");
          const hasCarbonOpinion = (this.data.model_opinions?.entries || []).some((e) => e.id === "mo_carbon_v3");
          const needsV3Backfill =
            this.data.schema_version !== "3.1" ||
            !hasCarbonOpinion ||
            !this.data.proportional_analytics ||
            !this.data.similar_cases ||
            !(this.data.similar_cases.cases || []).length ||
            (this.data.similar_cases.cases || []).length < 20 ||
            !(this.data.similar_cases.fingerprint_dimensions || []).length ||
            (this.data.references || []).length < 68 ||
            !(this.data.references || [])[0]?.tier ||
            (warnDoxy && String(warnDoxy.text || "").includes("بیهوشی")) ||
            !this.data.model_opinions ||
            !(this.data.model_opinions.entries || []).length ||
            !this.data.rescue_plan ||
            !this.data.treatment_protocols ||
            !(this.data.treatment_protocols.protocols || []).length;

          if (needsV3Backfill) {
            try {
              const r = await fetch(`./${this.gh.dbPath}?t=${Date.now()}`, { cache: "no-store" });
              if (r.ok) {
                const fresh = await r.json();
                if (fresh) {
                  this.data.schema_version = fresh.schema_version || "3.1";
                  if (!this.data.proportional_analytics && fresh.proportional_analytics) {
                    this.data.proportional_analytics = fresh.proportional_analytics;
                  }
                  if (fresh.similar_cases) {
                    if (!this.data.similar_cases || !(this.data.similar_cases.cases || []).length) {
                      this.data.similar_cases = fresh.similar_cases;
                    } else {
                      this.data.similar_cases.fingerprint_dimensions =
                        fresh.similar_cases.fingerprint_dimensions || this.data.similar_cases.fingerprint_dimensions;
                      const freshCaseMap = new Map((fresh.similar_cases.cases || []).map((c) => [c.id, c]));
                      for (const existingCase of this.data.similar_cases.cases) {
                        const fc = freshCaseMap.get(existingCase.id);
                        if (fc) {
                          existingCase.sample_n = existingCase.sample_n ?? fc.sample_n;
                          existingCase.study_type_fa = existingCase.study_type_fa || fc.study_type_fa;
                          existingCase.recovery_days_clinical = existingCase.recovery_days_clinical ?? fc.recovery_days_clinical;
                          existingCase.recovery_weeks_xray = existingCase.recovery_weeks_xray ?? fc.recovery_weeks_xray;
                          existingCase.fingerprint = existingCase.fingerprint || fc.fingerprint;
                        }
                      }
                      const localIds = new Set(this.data.similar_cases.cases.map((c) => c.id));
                      for (const fc of fresh.similar_cases.cases || []) {
                        if (!localIds.has(fc.id)) this.data.similar_cases.cases.push(fc);
                      }
                    }
                  }
                  if (Array.isArray(fresh.references)) {
                    this.data.references = this.data.references || [];
                    const freshRefMap = new Map(fresh.references.map((ref) => [ref.id, ref]));
                    for (const existingRef of this.data.references) {
                      const fr = freshRefMap.get(existingRef.id);
                      if (fr) {
                        existingRef.tier = existingRef.tier || fr.tier;
                        existingRef.sample_fa = existingRef.sample_fa || fr.sample_fa;
                        existingRef.note_fa = existingRef.note_fa || fr.note_fa;
                        existingRef.pillar_short_fa = existingRef.pillar_short_fa || fr.pillar_short_fa;
                      }
                    }
                    const localRefIds = new Set(this.data.references.map((ref) => ref.id));
                    for (const fr of fresh.references) {
                      if (!localRefIds.has(fr.id)) this.data.references.push(fr);
                    }
                  }
                  if (Array.isArray(fresh.safety_warnings) && Array.isArray(this.data.safety_warnings)) {
                    for (const fixId of ["warn_doxy", "warn_zoonosis"]) {
                      const freshWarn = fresh.safety_warnings.find((w) => w.id === fixId);
                      const localWarn = this.data.safety_warnings.find((w) => w.id === fixId);
                      if (freshWarn && localWarn && (fixId === "warn_zoonosis" || String(localWarn.text || "").includes("بیهوشی"))) {
                        localWarn.severity = freshWarn.severity;
                        localWarn.title = freshWarn.title;
                        localWarn.text = freshWarn.text;
                      }
                    }
                  }
                  if (fresh.model_opinions) {
                    if (!this.data.model_opinions || !(this.data.model_opinions.entries || []).length) {
                      this.data.model_opinions = fresh.model_opinions;
                    } else {
                      this.data.model_opinions.title_fa = fresh.model_opinions.title_fa || this.data.model_opinions.title_fa;
                      this.data.model_opinions.subtitle_fa = fresh.model_opinions.subtitle_fa || this.data.model_opinions.subtitle_fa;
                      const localEntryIds = new Set((this.data.model_opinions.entries || []).map((e) => e.id));
                      for (const fe of (fresh.model_opinions.entries || []).slice().reverse()) {
                        if (!localEntryIds.has(fe.id)) {
                          this.data.model_opinions.entries.unshift(fe);
                        }
                      }
                      this.data.model_opinions.consensus_matrix = this.data.model_opinions.consensus_matrix || [];
                      const freshCmMap = new Map((fresh.model_opinions.consensus_matrix || []).map((m) => [m.id, m]));
                      for (const row of this.data.model_opinions.consensus_matrix) {
                        const fm = freshCmMap.get(row.id);
                        if (fm) {
                          row.carbon_view_fa = row.carbon_view_fa || fm.carbon_view_fa;
                          row.status_label_fa = fm.status_label_fa || row.status_label_fa;
                        }
                      }
                      const localCmIds = new Set(this.data.model_opinions.consensus_matrix.map((m) => m.id));
                      for (const fm of fresh.model_opinions.consensus_matrix || []) {
                        if (!localCmIds.has(fm.id)) this.data.model_opinions.consensus_matrix.push(fm);
                      }
                    }
                  }
                  if (!this.data.rescue_plan && fresh.rescue_plan) {
                    this.data.rescue_plan = fresh.rescue_plan;
                  }
                  if ((!this.data.treatment_protocols || !(this.data.treatment_protocols.protocols || []).length) && fresh.treatment_protocols) {
                    this.data.treatment_protocols = fresh.treatment_protocols;
                  }
                  await this.persistState();
                }
              }
            } catch (_) {}
          }
          this.dirty = true;
          this.lastSavedAt = saved.lastSavedAt || null;
          this.lastSyncedAt = saved.lastSyncedAt || null;
          this.remoteSha = saved.remoteSha || null;
          return { source: "indexeddb_dirty", data: this.data };
        }
        // Try GitHub API first if token configured (bypasses Pages CDN delay)
        if (this.gh.token) {
          try {
            const remote = await this.fetchRemoteDB();
            if (remote) {
              this.data = remote.data;
              this.remoteSha = remote.sha;
              this.dirty = false;
              this.lastSyncedAt = new Date().toISOString();
              await this.persistState();
              return { source: "github", data: this.data };
            }
          } catch (e) {
            console.warn("GitHub fetch fallback:", e);
          }
        }
        // Fetch static db.json served alongside index.html
        const resp = await fetch(`./${this.gh.dbPath}?t=${Date.now()}`, { cache: "no-store" });
        if (resp.ok) {
          this.data = await resp.json();
          this.dirty = false;
          this.lastSyncedAt = saved?.lastSyncedAt || null;
          await this.persistState();
          return { source: "static", data: this.data };
        }
        if (saved && saved.data) {
          this.data = saved.data;
          this.dirty = !!saved.dirty;
          return { source: "indexeddb_fallback", data: this.data };
        }
        throw new Error("Could not load database");
      } catch (err) {
        // Last-resort direct fetch if IndexedDB blocked
        const resp = await fetch(`./data/db.json?t=${Date.now()}`);
        this.data = await resp.json();
        return { source: "static_noidb", data: this.data };
      }
    }

    async persistState() {
      this.lastSavedAt = new Date().toISOString();
      if (!this.idb) return;
      await idbPut(this.idb, "state", {
        key: "main_db",
        data: this.data,
        dirty: this.dirty,
        lastSavedAt: this.lastSavedAt,
        lastSyncedAt: this.lastSyncedAt,
        remoteSha: this.remoteSha
      });
    }

    async commitLocal(note) {
      if (!this.data) return;
      this.data.updated_at = new Date().toISOString();
      this.dirty = true;
      await this.persistState();
      if (this.onStatusChange) this.onStatusChange({ status: "dirty", note });
    }

    async saveUpload(file, meta = {}) {
      const processed = await compressImageIfNeeded(file, 1400, 0.82);
      const id = "up_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
      const baseName = safeFilename(file.name.replace(/\.[^/.]+$/, ""));
      const filename = `${id}_${baseName}.${processed.ext}`;
      const repoPath = `${this.gh.uploadsDir}/${filename}`;

      const uploadRec = {
        id,
        filename,
        mime: processed.mime,
        dataUrl: processed.dataUrl,
        width: processed.width,
        height: processed.height,
        repoPath,
        syncedToGithub: false,
        createdAt: new Date().toISOString()
      };
      this.uploads.set(id, uploadRec);
      if (this.idb) {
        await idbPut(this.idb, "uploads", uploadRec);
      }

      const mediaItem = {
        id,
        title: meta.title || file.name,
        date: meta.date || new Date().toLocaleDateString("fa-IR"),
        category: meta.category || (processed.mime.startsWith("image/") ? "radiograph" : "doc"),
        clinic: meta.clinic || "آپلود‌شده توسط کاربر",
        caption: meta.caption || "",
        mime: processed.mime,
        path: repoPath,
        width: processed.width,
        height: processed.height,
        source: "upload"
      };
      this.data.media = this.data.media || [];
      this.data.media.push(mediaItem);
      await this.commitLocal("upload_added");
      return mediaItem;
    }

    resolveMediaSrc(mediaItem) {
      if (!mediaItem) return "";
      const u = this.uploads.get(mediaItem.id);
      if (u && u.dataUrl) return u.dataUrl;
      return mediaItem.path || "";
    }

    async deleteMedia(mediaId) {
      this.data.media = (this.data.media || []).filter((m) => m.id !== mediaId);
      for (const tl of (this.data.timeline || [])) {
        if (Array.isArray(tl.media_ids)) {
          tl.media_ids = tl.media_ids.filter((id) => id !== mediaId);
        }
      }
      this.uploads.delete(mediaId);
      if (this.idb) {
        await idbDelete(this.idb, "uploads", mediaId);
      }
      await this.commitLocal("media_deleted");
    }

    pendingUploadCount() {
      let c = 0;
      for (const u of this.uploads.values()) {
        if (!u.syncedToGithub) c++;
      }
      return c;
    }

    ghHeaders() {
      const h = {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28"
      };
      if (this.gh.token) {
        h.Authorization = `Bearer ${this.gh.token}`;
      }
      return h;
    }

    async fetchRemoteDB() {
      const url = `https://api.github.com/repos/${this.gh.owner}/${this.gh.repo}/contents/${this.gh.dbPath}?ref=${encodeURIComponent(this.gh.branch)}&t=${Date.now()}`;
      const res = await fetch(url, { headers: this.ghHeaders(), cache: "no-store" });
      if (!res.ok) throw new Error(`GitHub GET failed (${res.status})`);
      const json = await res.json();
      const text = base64ToUtf8(json.content);
      return { data: JSON.parse(text), sha: json.sha };
    }

    async putFileToGitHub(repoPath, base64Content, message, existingSha = null) {
      const url = `https://api.github.com/repos/${this.gh.owner}/${this.gh.repo}/contents/${repoPath}`;
      const body = {
        message,
        content: base64Content,
        branch: this.gh.branch
      };
      if (existingSha) body.sha = existingSha;
      const res = await fetch(url, {
        method: "PUT",
        headers: { ...this.ghHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`GitHub PUT ${repoPath} failed (${res.status}): ${errText.slice(0, 180)}`);
      }
      return res.json();
    }

    async getFileSha(repoPath) {
      const url = `https://api.github.com/repos/${this.gh.owner}/${this.gh.repo}/contents/${repoPath}?ref=${encodeURIComponent(this.gh.branch)}&t=${Date.now()}`;
      const res = await fetch(url, { headers: this.ghHeaders(), cache: "no-store" });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`GitHub SHA lookup failed (${res.status})`);
      const json = await res.json();
      return json.sha || null;
    }

    async syncToGitHub() {
      if (!this.gh.token) {
        throw new Error("برای ذخیره مستقیم در گیت‌هاب، ابتدا توکن دسترسی (Fine-Grained Token) را در تنظیمات وارد کنید.");
      }
      if (this.onStatusChange) this.onStatusChange({ status: "syncing" });
      try {
        // 1. Upload any unsynced user files to data/uploads/
        let uploadedCount = 0;
        for (const [id, u] of this.uploads.entries()) {
          if (!u.syncedToGithub) {
            const mediaExists = (this.data.media || []).some((m) => m.id === id);
            if (!mediaExists) {
              this.uploads.delete(id);
              if (this.idb) await idbDelete(this.idb, "uploads", id);
              continue;
            }
            const b64 = (u.dataUrl || "").split(",")[1] || "";
            const sha = await this.getFileSha(u.repoPath);
            await this.putFileToGitHub(u.repoPath, b64, `آپلود فایل پرونده قلی: ${u.filename}`, sha);
            u.syncedToGithub = true;
            if (this.idb) await idbPut(this.idb, "uploads", u);
            uploadedCount++;
          }
        }
        // 2. Commit updated data/db.json
        const dbSha = await this.getFileSha(this.gh.dbPath);
        const contentB64 = utf8ToBase64(JSON.stringify(this.data, null, 2));
        const commitMsg = `به‌روزرسانی پرونده پزشکی قلی (${new Date().toISOString().slice(0, 16).replace("T", " ")})`;
        const out = await this.putFileToGitHub(this.gh.dbPath, contentB64, commitMsg, dbSha);
        this.remoteSha = out?.content?.sha || null;
        this.dirty = false;
        this.lastSyncedAt = new Date().toISOString();
        await this.persistState();
        if (this.onStatusChange) this.onStatusChange({ status: "synced", uploadedCount });
        return { uploadedCount, commitUrl: out?.commit?.html_url || "" };
      } catch (err) {
        if (this.onStatusChange) this.onStatusChange({ status: "error", error: err.message });
        throw err;
      }
    }

    async pullFromGitHub(forceDiscardLocal = false) {
      if (this.dirty && !forceDiscardLocal) {
        throw new Error("تغییرات محلی ذخیره‌نشده دارید. ابتدا همگام‌سازی کنید یا بکاپ بگیرید.");
      }
      const remote = await this.fetchRemoteDB();
      this.data = remote.data;
      this.remoteSha = remote.sha;
      this.dirty = false;
      this.lastSyncedAt = new Date().toISOString();
      await this.persistState();
      if (this.onStatusChange) this.onStatusChange({ status: "synced" });
      return this.data;
    }

    async resetToRepoStatic() {
      const resp = await fetch(`./${this.gh.dbPath}?t=${Date.now()}`, { cache: "no-store" });
      if (!resp.ok) throw new Error("خطا در دریافت نسخه اصلی db.json");
      this.data = await resp.json();
      this.dirty = false;
      this.uploads.clear();
      if (this.idb) {
        await idbClear(this.idb, "uploads");
      }
      await this.persistState();
      if (this.onStatusChange) this.onStatusChange({ status: "synced" });
      return this.data;
    }

    exportFullBackup() {
      const bundle = {
        format: "qoli-medical-backup-v3",
        exported_at: new Date().toISOString(),
        db: this.data,
        uploads: Array.from(this.uploads.values()).filter((u) => !u.syncedToGithub)
      };
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `Qoli_Medical_Backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }

    async importFullBackup(file) {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const dbObj = parsed.db || parsed;
      if (!dbObj || !dbObj.profile || !dbObj.timeline) {
        throw new Error("فرمت فایل بکاپ معتبر نیست.");
      }
      this.data = dbObj;
      if (Array.isArray(parsed.uploads)) {
        for (const u of parsed.uploads) {
          this.uploads.set(u.id, u);
          if (this.idb) await idbPut(this.idb, "uploads", u);
        }
      }
      await this.commitLocal("backup_restored");
      return this.data;
    }
  }

  window.QoliDB = new QoliDBManager();
  window.QoliDBHelpers = { saveGHConfig, clearGHConfig, loadGHConfig, DEFAULT_GH };
})();
