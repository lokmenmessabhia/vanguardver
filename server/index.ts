import 'dotenv/config';
import app from './app.js';
import { getLanIpv4Addresses } from './network.js';
import { startAbsenceDetectionLoop, startMonthlyReportLoop } from './services/teacherAbsences.js';
import { autoRemindCampaigns } from './services/voeuxDept.js';
import {
  JUSTIFICATIONS_BUCKET,
  RESOURCES_BUCKET,
  ensureStorageBuckets,
} from './storage.js';

const port = Number(process.env.PORT || 4000);

// RG-14 : détection automatique des absences enseignants (aucun appel 15 min après le début).
startAbsenceDetectionLoop();
// AE-08 : synthèse mensuelle des absences d'enseignants envoyée aux doyens (une fois par mois).
startMonthlyReportLoop();
// RG-17 : relance automatique des fiches de vœux deux jours avant la clôture (vérifiée toutes les heures).
const remind = () => void autoRemindCampaigns().catch(() => undefined);
setTimeout(remind, 10_000);
setInterval(remind, 60 * 60_000).unref();

ensureStorageBuckets().catch((error) => {
  console.warn(
    `[storage] Vérification des buckets Supabase impossible : ${
      error instanceof Error ? error.message : String(error)
    }`,
  );
});

app.listen(port, '0.0.0.0', () => {
  console.log(`API R2 Pédagogie : http://localhost:${port}`);
  const lanIps = getLanIpv4Addresses();
  if (lanIps.length) {
    console.log(`Accès réseau local (Vite) : ${lanIps.map((ip) => `http://${ip}:5173`).join(' | ')}`);
  }
  console.log(`Swagger : http://localhost:${port}/api/docs`);
  console.log(`Stockage : Supabase Storage (${RESOURCES_BUCKET}, ${JUSTIFICATIONS_BUCKET})`);
  if (
    process.env.SUPABASE_URL &&
    process.env.VITE_SUPABASE_URL &&
    process.env.SUPABASE_URL !== process.env.VITE_SUPABASE_URL
  ) {
    console.warn(
      `[ATTENTION] SUPABASE_URL (${process.env.SUPABASE_URL}) != VITE_SUPABASE_URL (${process.env.VITE_SUPABASE_URL})`,
    );
  }
});
