# Object First — Webinar Italia (26/11/2026)

Sitio estático sin build + Vercel Functions. Proyecto Vercel `object-first`, repo `JulianR10/objectFirst`.

| Dominio | Página | Backend |
|---|---|---|
| www.objectfirst.online | `index.html`: landing + form de inscripción | `api/register.js` → Zoom + Supabase |
| ebook.objectfirst.online | `scarica/`: form → eBook Omdia por email (no hay descarga web) | `api/ebook.js` → PDF del bucket privado `ebook` adjunto vía Resend |
| webinar.objectfirst.online | `on-demand/`: form o enlace directo `?k=` → grabación. Botón eBook: con el email del form lo manda por email directo; sin email, al form de `scarica/` | `api/ondemand.js` (env `ONDEMAND_VIDEO_URL`, `ONDEMAND_KEY`) |

Corte automático el **26/11 a las 12:00 CET**: `middleware.js` redirige la portada al on demand y `api/ondemand.js` empieza a entregar el vídeo.

- `vercel.json` → crons y redirecciones por host · `risorse.css` → estilos de `scarica/` y `on-demand/`
- `api/daily-export.js` → informe diario a las 9:00 de Roma (eBook + on demand, sin fecha de fin) a `REPORT_RECIPIENTS` + `REPORT_BCC` · `api/keepalive.js` → evita la pausa de Supabase Free
- `lib/leads-csv.js` → CSV de inscritos, descargas y leads del on demand · `lib/form.js` → validación compartida
- `scripts/export-leads.mjs` → export manual: `node --env-file=.env.local scripts/export-leads.mjs` → `exports/`
- Docs internas solo en local (repo público): `INTEGRACION_ZOOM.md`

## Desarrollo y deploy

`vercel dev` (sitio + `/api` con `.env.local`). Push a `main` → producción; otra rama → preview (sin env de Supabase: las APIs fallan ahí).
