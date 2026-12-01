"use strict";
/* POST /api/ebook — form de ebook.objectfirst.online y botón eBook del on demand.
   Guarda la solicitud en Supabase y manda el PDF adjunto por Resend: no hay descarga desde la web
   (decisión del cliente, así el email queda validado). El PDF vive en el bucket privado "ebook"
   porque tiene licencia de TechTarget. */

const { isWorkEmail, UTM_FIELDS, clean, readBody, insertRow } = require("../lib/form.js");

const BUCKET_PATH = "ebook/Omdia-Ebook.pdf";
const FILE_NAME = "Omdia-eBook-Recovery-without-Compromise.pdf";
const FROM = "Object First Italia <ebook@objectfirst.online>"; // dominio verificado en Resend
const CONTACT_URL = "https://objectfirst.com/webinar-contact/";
const PRIVACY_URL = "https://objectfirst.com/it/legal/privacy-policy/";

let pdfBase64; // ~470 KB: se cachea mientras la instancia siga viva

async function loadPdf() {
  if (pdfBase64) return pdfBase64;
  const res = await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/${BUCKET_PATH}`, {
    headers: {
      apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
    },
  });
  if (!res.ok) throw new Error(`Supabase storage ${res.status}`);
  pdfBase64 = Buffer.from(await res.arrayBuffer()).toString("base64");
  return pdfBase64;
}

const HTML = `<!doctype html><html lang="it"><body style="margin:0;background:#f8f8f8">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8f8f8;padding:24px 0"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fff;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#161515">
<tr><td style="padding:28px 32px 8px"><img src="https://www.objectfirst.online/logo.png" alt="Object First" width="58" height="30" style="display:block;border:0"></td></tr>
<tr><td style="padding:16px 32px">
<p style="margin:0 0 16px">Ciao,</p>
<p style="margin:0 0 16px">grazie per il tuo interesse. In allegato trovi l'eBook <strong>"Ransomware e ripristino: cosa dicono i dati"</strong>, basato sulla ricerca Omdia 2026 condotta su 500 responsabili IT negli Stati Uniti e in Europa (PDF, in lingua inglese).</p>
<p style="margin:0 0 8px">All'interno scoprirai:</p>
<ul style="margin:0 0 16px;padding-left:20px">
<li>perché l'immutabilità "standard" non basta;</li>
<li>quanto dura davvero l'interruzione dopo un attacco;</li>
<li>quanti dati si riescono a recuperare.</li>
</ul>
<p style="margin:0 0 20px">Vuoi capire come proteggere i backup del tuo ambiente? Il nostro team è a tua disposizione.</p>
<p style="margin:0 0 24px"><a href="${CONTACT_URL}" style="display:inline-block;background:#ff6131;color:#fff;text-decoration:none;font-weight:bold;padding:14px 32px">Contattaci</a></p>
<p style="margin:0">Il team Object First<br><em>Simply Resilient</em></p>
</td></tr>
<tr><td style="padding:16px 32px 28px;font-size:12px;color:#666666;border-top:1px solid #e8e8e8">Ricevi questa email perché hai richiesto l'eBook su ebook.objectfirst.online. <a href="${PRIVACY_URL}" style="color:#666666">Informativa sulla privacy</a></td></tr>
</table></td></tr></table></body></html>`;

const TEXT = `Ciao,

grazie per il tuo interesse. In allegato trovi l'eBook "Ransomware e ripristino: cosa dicono i dati", basato sulla ricerca Omdia 2026 condotta su 500 responsabili IT negli Stati Uniti e in Europa (PDF, in lingua inglese).

All'interno scoprirai:
- perché l'immutabilità "standard" non basta;
- quanto dura davvero l'interruzione dopo un attacco;
- quanti dati si riescono a recuperare.

Vuoi capire come proteggere i backup del tuo ambiente? Il nostro team è a tua disposizione: ${CONTACT_URL}

Il team Object First
Simply Resilient

Ricevi questa email perché hai richiesto l'eBook su ebook.objectfirst.online. Informativa sulla privacy: ${PRIVACY_URL}`;

async function sendEbook(to) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: FROM,
      to: [to],
      subject: "Il tuo eBook Omdia: Ransomware e ripristino",
      html: HTML,
      text: TEXT,
      attachments: [{ filename: FILE_NAME, content: await loadPdf() }],
    }),
  });
  if (!r.ok) throw new Error(`Resend ${r.status} ${await r.text().catch(() => "")}`);
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "method_not_allowed" });
  }

  const b = readBody(req);
  // Honeypot: el bot ve "éxito" pero no se manda ni se guarda nada.
  if (b.sito_web) return res.status(200).json({ ok: true });

  const email = clean(b.email_aziendale);
  // Consenso obligatorio, igual que en el form del webinar (decisión del cliente).
  if (!email || !isWorkEmail(email) || b.consent_marketing !== true) {
    return res.status(400).json({ error: "invalid_fields" });
  }

  const row = { email_aziendale: email, consent_marketing: true };
  for (const f of UTM_FIELDS) row[f] = clean(b[f]);

  try {
    await insertRow("ebook_downloads", row);
    await sendEbook(email);
    return res.status(200).json({ ok: true, sent: true });
  } catch (err) {
    console.error("[ebook]", err.message);
    return res.status(500).json({ error: "send_failed" });
  }
};
