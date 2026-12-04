"use strict";
/* GET /api/daily-export — informe diario a las 9:00 de Roma, sin fecha de fin, a REPORT_RECIPIENTS por Resend:
   descargas del eBook y leads del on demand (form), con los dos CSV adjuntos.
   Los crons de Vercel van en UTC: hay dos (07:00 y 08:00 UTC, vercel.json) y solo envía el que cae
   en la hora 9 de Roma, así se respeta el cambio de hora. En Hobby el cron llega dentro de esa hora (9:00–9:59).
   Vercel firma el cron con "Authorization: Bearer CRON_SECRET": sin eso no se envía nada (datos personales). */

const { buildLeadsCsv, buildDownloadsCsv, buildViewsCsv } = require("../lib/leads-csv.js");

const TZ = "Europe/Rome";
const SEND_HOUR = 9;
const DAY_MS = 24 * 60 * 60 * 1000;
// Solo cuenta lo que llegó después del webinar (mismo corte que middleware.js y api/ondemand.js).
const WEBINAR_END = Date.parse("2026-11-26T12:00:00+01:00");
// Aviso puntual: el informe del 3/12 es el primero sin las pruebas internas (borradas de Supabase).
const NOTES = { "2026-12-03": "Report aggiornato: rimossi i download e i lead di test interni." };
// Reenvíos puntuales (día de Roma → hora de Roma; el 4/12 se envió a las 15 y de nuevo a las 18 a mano con `vercel crons run`), además del de las 9:00; los dispara el cron de las 14:00 UTC.
const EXTRA = { "2026-12-04": 18 };

const romeHour = (d = new Date()) => Number(d.toLocaleString("en-GB", { timeZone: TZ, hour: "2-digit", hour12: false }));
const since = (rows, ms) => rows.filter((r) => Date.now() - new Date(r.created_at).getTime() < ms).length;
const list = (v) => (v || "").split(",").map((s) => s.trim()).filter(Boolean);
const attach = (filename, csv) => ({ filename, content: Buffer.from(csv).toString("base64") });

async function sendReport(today) {
  // Los inscritos al webinar solo se usan para cruzar (inscrito_webinar, asistio): no se adjuntan.
  const { leads } = await buildLeadsCsv();
  const [downloads, views] = await Promise.all([buildDownloadsCsv(leads, WEBINAR_END), buildViewsCsv(leads, WEBINAR_END)]);
  const lines = [
    `Download eBook Omdia (persone): <b>${downloads.rows.length}</b> (+${since(downloads.rows, DAY_MS)} nelle ultime 24 ore)`,
    `Lead dal webinar on demand: <b>${views.rows.length}</b> (+${since(views.rows, DAY_MS)} nelle ultime 24 ore)`,
  ];
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.REPORT_FROM,
      to: list(process.env.REPORT_RECIPIENTS),
      bcc: list(process.env.REPORT_BCC), // copia oculta interna: las destinatarias no la ven
      subject: `Report giornaliero eBook e webinar on demand — ${today}`,
      html: `${NOTES[today] ? `<p><b>${NOTES[today]}</b></p>` : ""}<p>${lines.join("<br>")}</p><p>In allegato i CSV completi.</p>`,
      attachments: [
        attach(`ebook_descargas_${today}.csv`, downloads.csv),
        attach(`ondemand_leads_${today}.csv`, views.csv),
      ],
    }),
  });
  if (!r.ok) throw new Error(`Resend ${r.status} ${await r.text().catch(() => "")}`);
  return { downloads: downloads.rows.length, views: views.rows.length };
}

module.exports = async function handler(req, res) {
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ ok: false });
  }
  // "sv-SE" da el formato YYYY-MM-DD
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: TZ });
  const hour = romeHour();
  if (hour !== SEND_HOUR && hour !== EXTRA[today]) return res.status(200).json({ ok: true, skipped: true });
  try {
    return res.status(200).json({ ok: true, ...(await sendReport(today)) });
  } catch (err) {
    console.error("[daily-export]", err.message);
    return res.status(502).json({ ok: false });
  }
};

