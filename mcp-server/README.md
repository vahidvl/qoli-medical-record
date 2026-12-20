# Qoli Dashboard MCP Server (`qoli-dashboard-mcp`)

سرور **MCP استاندارد (stdio / JSON-RPC 2.0)** و **بدون هیچ وابستگی خارجی (Zero-Dependency)** برای خواندن و به‌روزرسانی مستقیم داشبورد پروندهٔ پزشکی قلی (تیله) توسط ابزارهای هوش مصنوعی مانند **Antigravity**، **Claude Desktop** و **Cursor**.

## قابلیت‌ها

### Resources (۲ منبع خواندنی)
- `qoli://db/full` — کل دیتابیس ساختاریافتهٔ `data/db.json`
- `qoli://report/vet-summary` — خلاصهٔ زنده و فنی پروندهٔ قلی برای دامپزشک (فارسی)

### Tools (۹ ابزار اجرایی)
1. `get_qoli_summary` — دریافت چکیدهٔ زنده، تعداد رکوردها و اقدامات فاز ۱
2. `get_section` — خواندن هر بخش مشخص (`timeline`, `daily_logs`, `labs`, `medications`, `media`, `roadmap_phases`, `references`, ...)
3. `update_current_status` — به‌روزرسانی تیتر و جزئیات وضعیت فعلی
4. `add_daily_log` — ثبت پایش روزانه (دما/تب، تنفس، ضربان، شدت ورم ۰–۵، اشتها، سرفه)
5. `add_weight` — ثبت وزن جدید (به‌روزرسانی خودکار نمودار رشد)
6. `add_timeline_event` — افزودن رویداد جدید به تایم‌لاین
7. `add_clinical_note` — افزودن یادداشت بالینی یا نظر دامپزشک
8. `toggle_checklist_step` — تیک زدن / برداشتن تیک مراحل خط درمانی (فاز ۰ تا ۳)
9. `upload_media_file` — آپلود فایل/تصویر/PDF جدید به `data/uploads/` و اتصال اختیاری به یک رویداد تایم‌لاین

---

## دو حالت اجرا

1. **حالت زندهٔ گیت‌هاب (توصیه‌شده):** اگر `GITHUB_TOKEN` (یک Fine-Grained Token با دسترسی `Contents: Read and write` روی مخزن `vahidvl/qoli-medical-record`) تنظیم شود، هر تغییر مستقیماً در گیت‌هاب کامیت می‌شود و سایت زنده آپدیت می‌گردد.
2. **حالت محلی (Local):** بدون توکن، روی فایل `../data/db.json` و `../data/uploads/` (یا مسیر `QOLI_REPO_DIR`) خوانده و نوشته می‌شود.

## تنظیمات نمونه (`mcp_config.json` / `claude_desktop_config.json` / Cursor)

### حالت زندهٔ گیت‌هاب (GitHub Live Mode)
```json
{
  "mcpServers": {
    "qoli-dashboard": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/qoli-medical-record/mcp-server/server.mjs"],
      "env": {
        "GITHUB_OWNER": "vahidvl",
        "GITHUB_REPO": "qoli-medical-record",
        "GITHUB_BRANCH": "main",
        "GITHUB_TOKEN": "github_pat_YOUR_TOKEN_HERE"
      }
    }
  }
}
```

### حالت محلی (Local Disk Mode)
```json
{
  "mcpServers": {
    "qoli-dashboard": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/qoli-medical-record/mcp-server/server.mjs"],
      "env": {
        "QOLI_MODE": "local",
        "QOLI_REPO_DIR": "/ABSOLUTE/PATH/TO/qoli-medical-record"
      }
    }
  }
}
```

> **نیاز سیستمی:** فقط `Node.js >= 18` (هیچ `npm install` لازم نیست!).
