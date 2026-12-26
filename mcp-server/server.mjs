#!/usr/bin/env node
/**
 * Qoli (Tileh) Medical Record — Zero-Dependency MCP Server (stdio JSON-RPC 2.0)
 *
 * Dual backend:
 *   - GitHub live mode: if GITHUB_TOKEN is set and QOLI_MODE !== "local",
 *     reads/commits directly to owner/repo/branch (default: vahidvl/qoli-medical-record@main).
 *   - Local disk mode: reads/writes ../data/db.json and ../data/uploads/* (or QOLI_REPO_DIR).
 */

import fs from "node:fs/promises";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const GH_OWNER = process.env.GITHUB_OWNER || "vahidvl";
const GH_REPO = process.env.GITHUB_REPO || "qoli-medical-record";
const GH_BRANCH = process.env.GITHUB_BRANCH || "main";
const GH_TOKEN = process.env.GITHUB_TOKEN || "";
const USE_GITHUB = Boolean(GH_TOKEN) && process.env.QOLI_MODE !== "local";
const REPO_DIR = process.env.QOLI_REPO_DIR || path.resolve(__dirname, "..");
const DB_REL_PATH = "data/db.json";
const UPLOADS_REL_DIR = "data/uploads";

const SERVER_INFO = {
  name: "qoli-dashboard-mcp",
  version: "3.0.0"
};

const PROTOCOL_VERSION = "2024-11-05";

function ghHeaders(extra = {}) {
  return {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    Authorization: `Bearer ${GH_TOKEN}`,
    "User-Agent": "qoli-dashboard-mcp/3.0",
    ...extra
  };
}

async function ghGetSha(repoPath) {
  const url = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/contents/${repoPath}?ref=${encodeURIComponent(GH_BRANCH)}&t=${Date.now()}`;
  const res = await fetch(url, { headers: ghHeaders() });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub SHA failed (${res.status}) for ${repoPath}`);
  const data = await res.json();
  return data.sha || null;
}

async function loadDB() {
  if (USE_GITHUB) {
    const url = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/contents/${DB_REL_PATH}?ref=${encodeURIComponent(GH_BRANCH)}&t=${Date.now()}`;
    const res = await fetch(url, { headers: ghHeaders() });
    if (!res.ok) throw new Error(`GitHub GET ${DB_REL_PATH} failed (${res.status})`);
    const json = await res.json();
    const raw = Buffer.from((json.content || "").replace(/\s+/g, ""), "base64").toString("utf8");
    return { db: JSON.parse(raw), sha: json.sha, mode: "github" };
  }
  const dbPath = path.join(REPO_DIR, DB_REL_PATH);
  const raw = await fs.readFile(dbPath, "utf8");
  return { db: JSON.parse(raw), sha: null, mode: "local" };
}

async function saveDB(db, commitMessage, existingSha = null) {
  db.updated_at = new Date().toISOString();
  const text = JSON.stringify(db, null, 2);
  if (USE_GITHUB) {
    const sha = existingSha || (await ghGetSha(DB_REL_PATH));
    const url = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/contents/${DB_REL_PATH}`;
    const body = {
      message: commitMessage || `MCP update: ${db.updated_at}`,
      content: Buffer.from(text, "utf8").toString("base64"),
      branch: GH_BRANCH,
      ...(sha ? { sha } : {})
    };
    const res = await fetch(url, {
      method: "PUT",
      headers: ghHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`GitHub PUT ${DB_REL_PATH} failed (${res.status}): ${errText.slice(0, 200)}`);
    }
    const out = await res.json();
    return { mode: "github", commitUrl: out?.commit?.html_url || null, updated_at: db.updated_at };
  }
  const dbPath = path.join(REPO_DIR, DB_REL_PATH);
  await fs.writeFile(dbPath, text, "utf8");
  return { mode: "local", path: dbPath, updated_at: db.updated_at };
}

function safeName(name) {
  return String(name || "upload")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64) || "file";
}

function uid(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function computeBayesianFromDB(db, selections = {}) {
  const engine = db?.proportional_analytics?.bayesian_engine;
  if (!engine) throw new Error("bayesian_engine missing in proportional_analytics");
  const lungScores = (engine.lung_priors || []).map((p) => Number(p.prior) || 0);
  const acuteScores = (engine.acute_priors || []).map((p) => Number(p.prior) || 0);
  const appliedTests = [];

  for (const t of engine.tests || []) {
    const chosenVal = selections[t.id] || "pending";
    const opt = (t.options || []).find((o) => o.value === chosenVal) || t.options?.[0];
    if (!opt) continue;
    if (opt.value !== "pending") {
      appliedTests.push({ test_id: t.id, test_fa: t.label_fa, selected: opt.value, outcome_fa: opt.label_fa });
    }
    (opt.lung_lr || []).forEach((lr, idx) => {
      if (idx < lungScores.length) lungScores[idx] *= Number(lr) || 1;
    });
    (opt.acute_lr || []).forEach((lr, idx) => {
      if (idx < acuteScores.length) acuteScores[idx] *= Number(lr) || 1;
    });
  }

  const lungSum = lungScores.reduce((a, b) => a + b, 0) || 1;
  const acuteSum = acuteScores.reduce((a, b) => a + b, 0) || 1;

  const lungPosteriors = (engine.lung_priors || []).map((p, idx) => ({
    id: p.id,
    name_fa: p.short_fa,
    prior_pct: p.prior,
    posterior_pct: Number(((lungScores[idx] / lungSum) * 100).toFixed(1)),
    delta_pct_pts: Number((((lungScores[idx] / lungSum) * 100) - p.prior).toFixed(1))
  })).sort((a, b) => b.posterior_pct - a.posterior_pct);

  const acutePosteriors = (engine.acute_priors || []).map((p, idx) => ({
    id: p.id,
    name_fa: p.short_fa,
    prior_pct: p.prior,
    posterior_pct: Number(((acuteScores[idx] / acuteSum) * 100).toFixed(1)),
    delta_pct_pts: Number((((acuteScores[idx] / acuteSum) * 100) - p.prior).toFixed(1))
  })).sort((a, b) => b.posterior_pct - a.posterior_pct);

  return {
    applied_tests_count: appliedTests.length,
    applied_tests: appliedTests,
    lung_posteriors: lungPosteriors,
    acute_posteriors: acutePosteriors
  };
}

function buildVetSummary(db) {
  const p = db.profile || {};
  const cs = p.current_status || {};
  const cr = p.crisis_summary || {};
  const labs = db.labs || [];
  const l1 = labs[0];
  const l2 = labs[labs.length - 1];
  const weights = (db.weights || []).map((w) => `${w.date}: ${w.kg} kg`).join(" → ");
  const lungTop = (db.lung_differentials || []).map((d) => `${d.probability_pct}% ${d.name_fa}`).join(" | ");
  const pawTop = (db.paw_differentials || []).map((d) => `${d.probability_pct}% ${d.name_fa}`).join(" | ");
  const phase1 = (db.roadmap_phases || []).filter((x) => String(x.phase) === "1").flatMap((x) => x.steps || []);
  const pendingP1 = phase1.filter((s) => !s.done).map((s) => `- ${s.label_fa}`).join("\n");
  const casesList = db.similar_cases?.cases || [];
  const totalCohortCats = casesList.reduce((acc, c) => acc + (Number(c.sample_n) || 1), 0);

  return [
    `گزارش خلاصه دامپزشکی و ممیزی تناسبی (نسخه ${db.schema_version || "3.0"}) — ${p.official_name || "تیله"} (${p.nickname || "قلی"})`,
    `به‌روزرسانی: ${db.updated_at || "—"} | حالت: ${USE_GITHUB ? "GitHub Live" : "Local Disk"} | پایگاه شواهد: ${(db.references || []).length} منبع معتبر و ${casesList.length} مطالعه همتا (N=${totalCohortCats} گربه)`,
    `مشخصات: ${p.species || ""} | ${p.sex || ""} | ${p.age || ""} | ${p.location || ""}`,
    `رشد آلومتریک وزنی (+۸۰٫۶٪ روی صدک ۵۰٪ نر DSH): ${weights || "—"} | بیومتری قلب: VHS ≈ 7.6 v (نرمال <8.0)`,
    `وضعیت فعلی (${cs.date || "—"}): ${cs.headline || ""}`,
    `${cs.details || ""}`,
    `بحران حاد (${cr.date || "—"}): RR=${cr.rr_rest || "—"} | HR=${cr.hr_rest || "—"} | تب: ${cr.fever_status || "—"} | SpO2: ${cr.spo2_status || "—"}`,
    cr.urine_stool_30_azar ? `یافته ادراری جدید: ${cr.urine_stool_30_azar} (الزامی: تفکیک کاکسین ۰٫۸۷ g/L نر عقیم‌نشده با UPC کمی ۴ناحیه‌ای)` : "",
    l1 && l2
      ? `ممیزی هماتولوژی و حجم پلاسما: HCT ${l1.cbc?.HCT?.value}% → ${l2.cbc?.HCT?.value}% (PV₂/PV₁=0.482؛ رد کم‌آبی خالص با TP=${l2.biochem?.["Total Protein"]?.value ?? "7.8"}) | شمارش مطلق لکوسیت: Band 135 → 534/µL (+296%) در برابر افت Seg 8,100 → 4,094/µL (-49.5%) و Lymph=3,738/µL (نرمال) | Scr=${l2.biochem?.Scr?.value ?? "—"} | Alb=${l2.biochem?.Albumin?.value ?? "—"} (A:G=0.81)`
      : "",
    `تشخیص‌های افتراقی ریه (Prior): ${lungTop}`,
    `تشخیص‌های افتراقی حاد سیستمیک/پنجه/ادرار (Prior): ${pawTop}`,
    `اقدامات اولویت‌دار باقی‌مانده (فاز ۱ بدون بیهوشی):\n${pendingP1 || "همه تکمیل شده"}`
  ].filter(Boolean).join("\n\n");
}

const VALID_SECTIONS = new Set([
  "profile", "weights", "daily_logs", "labs", "medications",
  "media", "timeline", "data_cloud", "attention_gap",
  "lung_differentials", "paw_differentials", "roadmap_phases",
  "safety_warnings", "references", "clinical_notes", "similar_cases",
  "model_opinions", "rescue_plan", "proportional_analytics",
  "treatment_protocols"
]);

const RESOURCES = [
  {
    uri: "qoli://db/full",
    name: "Full Qoli Medical Database v3.0 (JSON)",
    description: "Complete structured JSON database powering Qoli's interactive dashboard (data/db.json).",
    mimeType: "application/json"
  },
  {
    uri: "qoli://report/vet-summary",
    name: "Live Veterinary Referral & Proportional Audit Summary (Persian)",
    description: "Concise, live-generated Persian clinical referral and quantitative proportional audit summary for Qoli.",
    mimeType: "text/plain"
  }
];

const TOOLS = [
  {
    name: "get_qoli_summary",
    description: "Returns Qoli's latest live clinical & proportional audit summary, stats, weights, differentials, and pending Phase 1 actions.",
    inputSchema: { type: "object", properties: {} }
  },
  {
    name: "get_section",
    description: "Reads a specific top-level section from Qoli's database (e.g., proportional_analytics, similar_cases, timeline, daily_logs, labs, medications, media, roadmap_phases, references).",
    inputSchema: {
      type: "object",
      properties: {
        section: { type: "string", description: "Top-level key in data/db.json" }
      },
      required: ["section"]
    }
  },
  {
    name: "compute_bayesian_posteriors",
    description: "Computes live multiclass Bayesian posterior probabilities (%) for Qoli's lung and acute systemic/limb/urine differentials given non-invasive Phase 1 test results.",
    inputSchema: {
      type: "object",
      properties: {
        baermann: { type: "string", enum: ["pending", "pos", "neg"] },
        limb_xray: { type: "string", enum: ["pending", "clean", "ho", "lysis"] },
        upc: { type: "string", enum: ["pending", "lt02", "b02_04", "m04_20", "ge20"] },
        spo2_hct: { type: "string", enum: ["pending", "norm_drop", "hypox_high"] },
        agp_pocus: { type: "string", enum: ["pending", "normal", "mod", "fip_like"] },
        temp_pulse: { type: "string", enum: ["pending", "afebrile_warm", "febrile_warm"] }
      }
    }
  },
  {
    name: "update_current_status",
    description: "Updates profile.current_status (date, headline, details, optional level) and saves to DB.",
    inputSchema: {
      type: "object",
      properties: {
        date: { type: "string" },
        headline: { type: "string" },
        details: { type: "string" },
        level: { type: "string" }
      },
      required: ["headline", "details"]
    }
  },
  {
    name: "add_daily_log",
    description: "Appends a new daily vitals log (date, temp, rr, hr, swelling_score, appetite, cough, twitch, note).",
    inputSchema: {
      type: "object",
      properties: {
        date: { type: "string" },
        temp: { type: "string" },
        rr: { type: ["number", "null"] },
        hr: { type: ["number", "null"] },
        swelling_score: { type: "number" },
        appetite: { type: "string" },
        cough: { type: "string" },
        twitch: { type: "string" },
        note: { type: "string" }
      },
      required: ["date", "note"]
    }
  },
  {
    name: "add_weight",
    description: "Records a new weight measurement (kg) in weights[] so the growth chart updates automatically.",
    inputSchema: {
      type: "object",
      properties: {
        date: { type: "string" },
        date_iso: { type: "string" },
        kg: { type: "number" },
        source: { type: "string" },
        note: { type: "string" }
      },
      required: ["date", "kg"]
    }
  },
  {
    name: "add_timeline_event",
    description: "Adds a new milestone to timeline[] with happened/missed arrays, analysis, category, and optional media_ids.",
    inputSchema: {
      type: "object",
      properties: {
        date: { type: "string" },
        title: { type: "string" },
        category: { type: "string", enum: ["care", "xray", "lab", "med", "crisis"] },
        badge: { type: "string" },
        happened: { type: "array", items: { type: "string" } },
        missed: { type: "array", items: { type: "string" } },
        analysis: { type: "string" },
        media_ids: { type: "array", items: { type: "string" } }
      },
      required: ["date", "title", "category"]
    }
  },
  {
    name: "add_clinical_note",
    description: "Appends a clinical note or vet opinion to clinical_notes[].",
    inputSchema: {
      type: "object",
      properties: {
        date: { type: "string" },
        author: { type: "string" },
        text: { type: "string" }
      },
      required: ["text"]
    }
  },
  {
    name: "toggle_checklist_step",
    description: "Sets done=true/false for a specific roadmap step by step_id.",
    inputSchema: {
      type: "object",
      properties: {
        step_id: { type: "string" },
        done: { type: "boolean" }
      },
      required: ["step_id", "done"]
    }
  },
  {
    name: "upload_media_file",
    description: "Uploads a base64-encoded image/PDF/audio/doc into data/uploads/, registers it in db.media[], and optionally attaches it to a timeline event.",
    inputSchema: {
      type: "object",
      properties: {
        filename: { type: "string" },
        content_base64: { type: "string", description: "Raw base64 content (or data URI)" },
        title: { type: "string" },
        date: { type: "string" },
        category: { type: "string", enum: ["radiograph", "lab", "rx", "doc"] },
        clinic: { type: "string" },
        caption: { type: "string" },
        mime: { type: "string" },
        timeline_id: { type: "string" }
      },
      required: ["filename", "content_base64", "title"]
    }
  }
];

async function handleToolCall(name, args = {}) {
  if (name === "get_qoli_summary") {
    const { db, mode } = await loadDB();
    return {
      mode,
      schema_version: db.schema_version || "3.0",
      updated_at: db.updated_at,
      counts: {
        media: (db.media || []).length,
        timeline: (db.timeline || []).length,
        daily_logs: (db.daily_logs || []).length,
        medications: (db.medications || []).length,
        references: (db.references || []).length,
        similar_cases: (db.similar_cases?.cases || []).length,
        audit_highlights: (db.proportional_analytics?.audit_highlights || []).length
      },
      summary: buildVetSummary(db)
    };
  }

  if (name === "get_section") {
    if (!VALID_SECTIONS.has(args.section)) {
      throw new Error(`Invalid section "${args.section}". Allowed: ${Array.from(VALID_SECTIONS).join(", ")}`);
    }
    const { db, mode } = await loadDB();
    return { mode, section: args.section, data: db[args.section] };
  }

  if (name === "compute_bayesian_posteriors") {
    const { db, mode } = await loadDB();
    return { mode, ...computeBayesianFromDB(db, args) };
  }

  if (name === "update_current_status") {
    const { db, sha } = await loadDB();
    db.profile.current_status = {
      ...db.profile.current_status,
      date: args.date || new Date().toLocaleDateString("fa-IR"),
      headline: args.headline,
      details: args.details,
      ...(args.level ? { level: args.level } : {})
    };
    const saved = await saveDB(db, `MCP: بروزرسانی وضعیت فعلی قلی`, sha);
    return { ok: true, saved, current_status: db.profile.current_status };
  }

  if (name === "add_daily_log") {
    const { db, sha } = await loadDB();
    const rec = {
      id: uid("log"),
      date: args.date,
      temp: args.temp ?? "چک نشده",
      rr: args.rr ?? null,
      hr: args.hr ?? null,
      swelling_score: typeof args.swelling_score === "number" ? args.swelling_score : 0,
      appetite: args.appetite || "خوب",
      cough: args.cough || "خیر",
      twitch: args.twitch || "نامشخص",
      note: args.note || ""
    };
    db.daily_logs = db.daily_logs || [];
    db.daily_logs.push(rec);
    const saved = await saveDB(db, `MCP: ثبت پایش روزانه (${args.date})`, sha);
    return { ok: true, saved, record: rec };
  }

  if (name === "add_weight") {
    const { db, sha } = await loadDB();
    const rec = {
      id: uid("w"),
      date: args.date,
      date_iso: args.date_iso || new Date().toISOString().slice(0, 10),
      kg: Number(args.kg),
      source: args.source || "MCP",
      note: args.note || ""
    };
    db.weights = db.weights || [];
    db.weights.push(rec);
    const saved = await saveDB(db, `MCP: ثبت وزن قلی (${args.kg} kg)`, sha);
    return { ok: true, saved, record: rec };
  }

  if (name === "add_timeline_event") {
    const { db, sha } = await loadDB();
    const rec = {
      id: uid("tl"),
      date: args.date,
      title: args.title,
      category: args.category,
      badge: args.badge || "به‌روزرسانی MCP",
      media_ids: Array.isArray(args.media_ids) ? args.media_ids : [],
      happened: Array.isArray(args.happened) ? args.happened : [],
      missed: Array.isArray(args.missed) ? args.missed : [],
      analysis: args.analysis || ""
    };
    db.timeline = db.timeline || [];
    db.timeline.push(rec);
    const saved = await saveDB(db, `MCP: افزودن رویداد تایم‌لاین (${args.title})`, sha);
    return { ok: true, saved, record: rec };
  }

  if (name === "add_clinical_note") {
    const { db, sha } = await loadDB();
    const rec = {
      id: uid("note"),
      date: args.date || new Date().toLocaleDateString("fa-IR"),
      author: args.author || "ثبت‌شده با MCP",
      text: args.text
    };
    db.clinical_notes = db.clinical_notes || [];
    db.clinical_notes.push(rec);
    const saved = await saveDB(db, `MCP: افزودن یادداشت بالینی`, sha);
    return { ok: true, saved, record: rec };
  }

  if (name === "toggle_checklist_step") {
    const { db, sha } = await loadDB();
    let found = null;
    for (const ph of db.roadmap_phases || []) {
      for (const st of ph.steps || []) {
        if (st.id === args.step_id) {
          st.done = Boolean(args.done);
          found = st;
          break;
        }
      }
      if (found) break;
    }
    if (!found) throw new Error(`Step ID "${args.step_id}" not found.`);
    const saved = await saveDB(db, `MCP: بروزرسانی چک‌لیست (${args.step_id} -> ${args.done})`, sha);
    return { ok: true, saved, step: found };
  }

  if (name === "upload_media_file") {
    const { db, sha } = await loadDB();
    const rawStr = String(args.content_base64 || "");
    const commaIdx = rawStr.indexOf(",");
    const base64Clean = rawStr.startsWith("data:") && commaIdx !== -1 ? rawStr.slice(commaIdx + 1) : rawStr;
    const id = uid("up");
    const outName = `${id}_${safeName(args.filename)}`;
    const repoPath = `${UPLOADS_REL_DIR}/${outName}`;

    if (USE_GITHUB) {
      const existingSha = await ghGetSha(repoPath);
      const url = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/contents/${repoPath}`;
      const res = await fetch(url, {
        method: "PUT",
        headers: ghHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          message: `MCP upload: ${outName}`,
          content: base64Clean,
          branch: GH_BRANCH,
          ...(existingSha ? { sha: existingSha } : {})
        })
      });
      if (!res.ok) {
        throw new Error(`GitHub upload failed (${res.status}): ${(await res.text()).slice(0, 180)}`);
      }
    } else {
      const targetDir = path.join(REPO_DIR, UPLOADS_REL_DIR);
      await fs.mkdir(targetDir, { recursive: true });
      await fs.writeFile(path.join(targetDir, outName), Buffer.from(base64Clean, "base64"));
    }

    const mediaItem = {
      id,
      title: args.title,
      date: args.date || new Date().toLocaleDateString("fa-IR"),
      category: args.category || "doc",
      clinic: args.clinic || "آپلود‌شده از طریق MCP",
      caption: args.caption || "",
      mime: args.mime || "application/octet-stream",
      path: repoPath,
      source: "upload"
    };
    db.media = db.media || [];
    db.media.push(mediaItem);

    if (args.timeline_id) {
      const tl = (db.timeline || []).find((t) => t.id === args.timeline_id);
      if (tl) {
        tl.media_ids = tl.media_ids || [];
        tl.media_ids.push(id);
      }
    }

    const saved = await saveDB(db, `MCP: ثبت فایل جدید (${outName})`, sha);
    return { ok: true, saved, media: mediaItem };
  }

  throw new Error(`Unknown tool: ${name}`);
}

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + "\n");
}

function sendResult(id, result) {
  send({ jsonrpc: "2.0", id, result });
}

function sendError(id, code, message) {
  send({ jsonrpc: "2.0", id, error: { code, message } });
}

async function handleMessage(msg) {
  if (!msg || typeof msg !== "object") return;
  const { id, method, params } = msg;

  try {
    if (method === "initialize") {
      return sendResult(id, {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {
          resources: {},
          tools: {}
        },
        serverInfo: SERVER_INFO
      });
    }
    if (method === "notifications/initialized" || method === "notifications/cancelled") {
      return;
    }
    if (method === "ping") {
      return sendResult(id, {});
    }
    if (method === "resources/list") {
      return sendResult(id, { resources: RESOURCES });
    }
    if (method === "resources/read") {
      const uri = params?.uri;
      const { db } = await loadDB();
      if (uri === "qoli://db/full") {
        return sendResult(id, {
          contents: [{ uri, mimeType: "application/json", text: JSON.stringify(db, null, 2) }]
        });
      }
      if (uri === "qoli://report/vet-summary") {
        return sendResult(id, {
          contents: [{ uri, mimeType: "text/plain", text: buildVetSummary(db) }]
        });
      }
      return sendError(id, -32002, `Resource not found: ${uri}`);
    }
    if (method === "tools/list") {
      return sendResult(id, { tools: TOOLS });
    }
    if (method === "tools/call") {
      const name = params?.name;
      const args = params?.arguments || {};
      const output = await handleToolCall(name, args);
      return sendResult(id, {
        content: [{ type: "text", text: JSON.stringify(output, null, 2) }]
      });
    }
    if (id !== undefined) {
      return sendError(id, -32601, `Method not found: ${method}`);
    }
  } catch (err) {
    if (id !== undefined) {
      return sendError(id, -32603, err?.message || String(err));
    }
  }
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const msg = JSON.parse(trimmed);
    handleMessage(msg);
  } catch (err) {
    sendError(null, -32700, `Parse error: ${err.message}`);
  }
});
