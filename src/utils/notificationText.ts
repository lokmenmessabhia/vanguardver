import type { Lang } from '../i18n';

/**
 * Traduction à l'affichage des notifications produites en français par le serveur.
 * Les titres sont fixes (dictionnaire i18n) ; les messages suivent des gabarits connus dont on garde
 * les valeurs (noms, modules, dates, salles). Un message inconnu reste tel quel.
 */

type Groups = string[];
interface Template {
  re: RegExp;
  en: (g: Groups) => string;
  ar: (g: Groups) => string;
}

/** Suffixe facultatif « Motif : … » commun à plusieurs messages. */
const MOTIF = '(?: Motif : (.*))?';
const motifEn = (m?: string) => (m ? ` Reason: ${m}` : '');
const motifAr = (m?: string) => (m ? ` السبب: ${m}` : '');

function when(value: string, lang: 'en' | 'ar'): string {
  const weekly = /^chaque semaine \((.+)\)$/.exec(value);
  if (weekly) return lang === 'en' ? `every week (${weekly[1]})` : `كل أسبوع (${weekly[1]})`;
  const single = /^du (\S+) \((.+)\)$/.exec(value);
  if (single) return lang === 'en' ? `on ${single[1]} (${single[2]})` : `يوم ${single[1]} (${single[2]})`;
  return value;
}

const TEMPLATES: Template[] = [
  {
    re: /^(.+) a déposé un justificatif pour (.+)\.$/,
    en: (g) => `${g[1]} submitted a justification for ${g[2]}.`,
    ar: (g) => `أودع ${g[1]} مبررًا لمقياس ${g[2]}.`,
  },
  {
    re: /^Votre justificatif pour (.+) a été accepté\.$/,
    en: (g) => `Your justification for ${g[1]} was accepted.`,
    ar: (g) => `تم قبول مبررك لمقياس ${g[1]}.`,
  },
  {
    re: new RegExp(`^Votre justificatif pour (.+) a été refusé\\.${MOTIF}$`),
    en: (g) => `Your justification for ${g[1]} was rejected.${motifEn(g[2])}`,
    ar: (g) => `تم رفض مبررك لمقياس ${g[1]}.${motifAr(g[2])}`,
  },
  {
    re: /^Vous avez atteint (\d+) absences injustifiées en (.+), le maximum autorisé\. À la prochaine absence non justifiée, le chef de département sera alerté\.$/,
    en: (g) => `You have reached ${g[1]} unjustified absences in ${g[2]}, the maximum allowed. At the next unjustified absence, the head of department will be alerted.`,
    ar: (g) => `بلغت ${g[1]} غيابات غير مبررة في ${g[2]}، وهو الحد الأقصى المسموح. عند الغياب غير المبرر القادم سيُنبَّه رئيس القسم.`,
  },
  {
    re: /^Vous avez (\d+) absences injustifiées en (.+) \(maximum autorisé : (\d+)\)\. Déposez un justificatif si vous en avez un\.$/,
    en: (g) => `You have ${g[1]} unjustified absences in ${g[2]} (maximum allowed: ${g[3]}). Submit a justification if you have one.`,
    ar: (g) => `لديك ${g[1]} غيابات غير مبررة في ${g[2]} (الحد الأقصى: ${g[3]}). أودِع مبررًا إن وُجد.`,
  },
  {
    re: /^(.+) dépasse le seuil en (.+) : (\d+) absences injustifiées \(maximum autorisé : (\d+)\)\.$/,
    en: (g) => `${g[1]} is above the threshold in ${g[2]}: ${g[3]} unjustified absences (maximum allowed: ${g[4]}).`,
    ar: (g) => `${g[1]} تجاوز العتبة في ${g[2]}: ${g[3]} غيابات غير مبررة (الحد الأقصى: ${g[4]}).`,
  },
  {
    re: /^Votre présence en (.+) \((\S+)\) a été validée\.$/,
    en: (g) => `Your attendance in ${g[1]} (${g[2]}) was validated.`,
    ar: (g) => `تمت المصادقة على حضورك في ${g[1]} (${g[2]}).`,
  },
  {
    re: /^Votre présence en (.+) \((\S+)\) n’a pas été validée\.$/,
    en: (g) => `Your attendance in ${g[1]} (${g[2]}) was not validated.`,
    ar: (g) => `لم تتم المصادقة على حضورك في ${g[1]} (${g[2]}).`,
  },
  {
    re: /^Séance « (.+) » \((CM|TD|TP)\) (.+) publiée\.$/,
    en: (g) => `Session “${g[1]}” (${g[2]}) ${when(g[3], 'en')} published.`,
    ar: (g) => `نُشرت حصة «${g[1]}» (${g[2]}) ${when(g[3], 'ar')}.`,
  },
  {
    re: /^Votre séance « (.+) » \((CM|TD|TP)\) (.+) est publiée\.$/,
    en: (g) => `Your session “${g[1]}” (${g[2]}) ${when(g[3], 'en')} is published.`,
    ar: (g) => `نُشرت حصتك «${g[1]}» (${g[2]}) ${when(g[3], 'ar')}.`,
  },
  {
    re: /^(.+) signale une absence pour « (.+) » le (\S+)\.$/,
    en: (g) => `${g[1]} reports an absence for “${g[2]}” on ${g[3]}.`,
    ar: (g) => `${g[1]} يُبلغ عن غياب في «${g[2]}» يوم ${g[3]}.`,
  },
  {
    re: /^(.+) propose un rattrapage pour « (.+) » le (\S+) \((.+)\)\.$/,
    en: (g) => `${g[1]} proposes a make-up session for “${g[2]}” on ${g[3]} (${g[4]}).`,
    ar: (g) => `${g[1]} يقترح حصة استدراك لـ«${g[2]}» يوم ${g[3]} (${g[4]}).`,
  },
  {
    re: /^Rattrapage « (.+) » programmé le (\S+) \((.+)\) en (.+)\.$/,
    en: (g) => `Make-up session “${g[1]}” scheduled on ${g[2]} (${g[3]}) in ${g[4]}.`,
    ar: (g) => `بُرمجت حصة استدراك «${g[1]}» يوم ${g[2]} (${g[3]}) في ${g[4]}.`,
  },
  {
    re: /^Votre rattrapage « (.+) » du (\S+) est confirmé et publié\.$/,
    en: (g) => `Your make-up session “${g[1]}” on ${g[2]} is confirmed and published.`,
    ar: (g) => `تم تأكيد ونشر حصة الاستدراك «${g[1]}» يوم ${g[2]}.`,
  },
  {
    re: new RegExp(`^Votre proposition de rattrapage pour « (.+) » a été refusée\\.${MOTIF}$`),
    en: (g) => `Your make-up proposal for “${g[1]}” was rejected.${motifEn(g[2])}`,
    ar: (g) => `تم رفض اقتراح الاستدراك لـ«${g[1]}».${motifAr(g[2])}`,
  },
  {
    re: new RegExp(`^« (.+) » \\((CM|TD|TP)\\) du (\\S+) (\\S+) est déplacée au (\\S+) (\\S+), salle (\\S+)\\.${MOTIF}$`),
    en: (g) => `“${g[1]}” (${g[2]}) on ${g[3]} ${g[4]} is moved to ${g[5]} ${g[6]}, room ${g[7]}.${motifEn(g[8])}`,
    ar: (g) => `نُقلت «${g[1]}» (${g[2]}) من ${g[3]} ${g[4]} إلى ${g[5]} ${g[6]}، القاعة ${g[7]}.${motifAr(g[8])}`,
  },
  {
    re: /^« (.+) » du (\S+) (\S+) sera assurée par (.+) \(remplacement de (.+)\)\.$/,
    en: (g) => `“${g[1]}” on ${g[2]} ${g[3]} will be taught by ${g[4]} (replacing ${g[5]}).`,
    ar: (g) => `سيؤمّن ${g[4]} حصة «${g[1]}» يوم ${g[2]} ${g[3]} (استخلافًا لـ${g[5]}).`,
  },
  {
    re: /^« (.+) » \((CM|TD|TP)\) du (\S+) à (\S+) est annulée : enseignant absent\.(.*) Un rattrapage ou un remplacement vous sera communiqué\.$/,
    en: (g) => `“${g[1]}” (${g[2]}) on ${g[3]} at ${g[4]} is cancelled: teacher absent.${g[5]} A make-up session or a replacement will be announced.`,
    ar: (g) => `أُلغيت «${g[1]}» (${g[2]}) يوم ${g[3]} على الساعة ${g[4]}: الأستاذ غائب.${g[5]} سيتم إعلامكم بحصة استدراك أو استخلاف.`,
  },
  {
    re: /^Aucun appel n’a été ouvert pour « (.+) » \((\S+)\)\. Confirmez votre présence ou régularisez votre absence\.$/,
    en: (g) => `No roll call was opened for “${g[1]}” (${g[2]}). Confirm your presence or regularise your absence.`,
    ar: (g) => `لم تُفتح أي مناداة لـ«${g[1]}» (${g[2]}). أكّد حضورك أو سوِّ غيابك.`,
  },
  {
    re: /^(.+) : aucun appel 15 min après le début de « (.+) » \((.+), (\S+), salle (\S+)\)\.$/,
    en: (g) => `${g[1]}: no roll call 15 min after the start of “${g[2]}” (${g[3]}, ${g[4]}, room ${g[5]}).`,
    ar: (g) => `${g[1]}: لا مناداة بعد 15 دقيقة من بداية «${g[2]}» (${g[3]}، ${g[4]}، القاعة ${g[5]}).`,
  },
  {
    re: new RegExp(`^(.+) déclare une absence du (\\S+) au (\\S+) \\((\\d+) séance\\(s\\) concernée\\(s\\)\\)\\.${MOTIF}$`),
    en: (g) => `${g[1]} declares an absence from ${g[2]} to ${g[3]} (${g[4]} session(s) affected).${motifEn(g[5])}`,
    ar: (g) => `${g[1]} يصرّح بغياب من ${g[2]} إلى ${g[3]} (${g[4]} حصة معنية).${motifAr(g[5])}`,
  },
  {
    re: /^Vous êtes inscrit\(e\) en dette en « (.+) »\. Choisissez un groupe compatible avec votre emploi du temps\.$/,
    en: (g) => `You are enrolled for the carried-over module “${g[1]}”. Choose a group compatible with your timetable.`,
    ar: (g) => `أنت مسجَّل في المقياس المدين «${g[1]}». اختر فوجًا يتوافق مع توقيتك.`,
  },
  {
    re: /^(.+) suivra « (.+) » avec (.+)\.$/,
    en: (g) => `${g[1]} will attend “${g[2]}” with ${g[3]}.`,
    ar: (g) => `سيتابع ${g[1]} «${g[2]}» مع ${g[3]}.`,
  },
  {
    re: /^(.+) \((.+), (\d+) %\) proposé\(e\) à l’exclusion par N1\.$/,
    en: (g) => `${g[1]} (${g[2]}, ${g[3]} %) proposed for exclusion by N1.`,
    ar: (g) => `${g[1]} (${g[2]}، ${g[3]} %) مقترح للإقصاء من طرف N1.`,
  },
  {
    re: /^Votre département a transmis un avis motivé d’exclusion en (.+) au Doyen \(N2\)\.$/,
    en: (g) => `Your department sent a reasoned exclusion opinion for ${g[1]} to the Dean (N2).`,
    ar: (g) => `أرسل قسمك رأيًا معللًا بالإقصاء في ${g[1]} إلى العميد (N2).`,
  },
  {
    re: /^Le doyen confirme votre exclusion de l’examen de (.+) pour absentéisme\. Référence de vérification : (.+)\.$/,
    en: (g) => `The dean confirms your exclusion from the ${g[1]} exam for absenteeism. Verification reference: ${g[2]}.`,
    ar: (g) => `يؤكد العميد إقصاءك من امتحان ${g[1]} بسبب الغياب. مرجع التحقق: ${g[2]}.`,
  },
  {
    re: /^L’EMD « (.+) » du (\S+) \((\S+)\) est annulé\.(?: Motif : (.*))?$/,
    en: (g) => `The exam “${g[1]}” on ${g[2]} (${g[3]}) is cancelled.${motifEn(g[4])}`,
    ar: (g) => `أُلغي امتحان «${g[1]}» يوم ${g[2]} (${g[3]}).${motifAr(g[4])}`,
  },
  {
    re: /^EMD « (.+) » le (\S+) de (\S+) à (\S+) — salle\(s\) (.+)\.$/,
    en: (g) => `Exam “${g[1]}” on ${g[2]} from ${g[3]} to ${g[4]} — room(s) ${g[5]}.`,
    ar: (g) => `امتحان «${g[1]}» يوم ${g[2]} من ${g[3]} إلى ${g[4]} — القاعة (القاعات) ${g[5]}.`,
  },
  {
    re: /^« (.+) » est ouverte(?: jusqu’au (\S+))?\. Remplissez votre fiche de vœux\.$/,
    en: (g) => `“${g[1]}” is open${g[2] ? ` until ${g[2]}` : ''}. Fill in your preference form.`,
    ar: (g) => `«${g[1]}» مفتوحة${g[2] ? ` إلى غاية ${g[2]}` : ''}. املأ بطاقة رغباتك.`,
  },
  {
    re: /^(.+) a soumis sa fiche \((\d+) choix\) pour « (.+) »\.$/,
    en: (g) => `${g[1]} submitted their form (${g[2]} choices) for “${g[3]}”.`,
    ar: (g) => `قدّم ${g[1]} بطاقته (${g[2]} اختيارات) لـ«${g[3]}».`,
  },
  {
    re: /^Votre fiche de vœux pour « (.+) » n’est pas encore remplie(?: \(date limite : (\S+)\))?\.$/,
    en: (g) => `Your preference form for “${g[1]}” is not filled in yet${g[2] ? ` (deadline: ${g[2]})` : ''}.`,
    ar: (g) => `بطاقة رغباتك لـ«${g[1]}» لم تُملأ بعد${g[2] ? ` (آخر أجل: ${g[2]})` : ''}.`,
  },
  {
    re: /^Semaine du (\S+) : (\d+) séance\(s\) prévue\(s\), (\d+) annulée\(s\)\.$/,
    en: (g) => `Week of ${g[1]}: ${g[2]} session(s) scheduled, ${g[3]} cancelled.`,
    ar: (g) => `أسبوع ${g[1]}: ${g[2]} حصة مبرمجة، ${g[3]} ملغاة.`,
  },
  {
    re: /^(\d+) surveillance\(s\) à venir\. Prochaine : (.+) le (\S+) à (\S+)\.$/,
    en: (g) => `${g[1]} upcoming supervision(s). Next: ${g[2]} on ${g[3]} at ${g[4]}.`,
    ar: (g) => `${g[1]} حراسة قادمة. الأقرب: ${g[2]} يوم ${g[3]} على الساعة ${g[4]}.`,
  },
  {
    re: /^Aucune ressource déposée pour : (.+)\.$/,
    en: (g) => `No resource uploaded for: ${g[1]}.`,
    ar: (g) => `لم يُرفع أي مورد لـ: ${g[1]}.`,
  },
  {
    re: /^Mois (\S+) : (\d+) absence\(s\) d’enseignants, (\d+) confirmée\(s\), (\d+) en attente, (\d+) remplacée\(s\)\.$/,
    en: (g) => `Month ${g[1]}: ${g[2]} teacher absence(s), ${g[3]} confirmed, ${g[4]} pending, ${g[5]} replaced.`,
    ar: (g) => `شهر ${g[1]}: ${g[2]} غياب للأساتذة، ${g[3]} مؤكد، ${g[4]} قيد الانتظار، ${g[5]} مُعوَّض.`,
  },
];

export function translateNotificationMessage(message: string, lang: Lang): string {
  if (lang === 'fr' || !message) return message;
  for (const template of TEMPLATES) {
    const match = template.re.exec(message);
    if (match) return template[lang]([...match]);
  }
  return message;
}

/** Titres fixes produits par le serveur (pour le dictionnaire i18n et les tests). */
export const NOTIFICATION_TITLES = [
  'Rappel : emploi du temps de la semaine',
  'Rappel : surveillances d’EMD',
  'Rappel : ressources à déposer',
  'Synthèse mensuelle des absences d’enseignants',
  'Nouveau justificatif',
  'Justificatif accepté',
  'Justificatif refusé',
  'Module en dette à planifier',
  'Choix de groupe d’un étudiant endetté',
  'Proposition d’exclusion pour absentéisme',
  'Procédure d’exclusion instruite',
  'Décision officielle : exclusion',
  'Proposition d’exclusion rejetée',
  'Exclusion confirmée par N2',
  'Exclusion rejetée par N2',
  'Présence QR validée',
  'Présence QR refusée',
  'Préavis d’absentéisme',
  'Seuil d’absentéisme dépassé',
  'Alerte absentéisme',
  'Emploi du temps publié',
  'Absence enseignant signalée',
  'Demande de rattrapage / remplacement',
  'Séance de rattrapage confirmée',
  'Rattrapage confirmé',
  'Rattrapage refusé',
  'Séance déplacée',
  'Enseignant remplacé',
  'Salles attribuées par le doyen',
  'Séance annulée',
  'Absence présumée',
  'Absence enseignant présumée',
  'Absence enseignant déclarée',
  'Présence confirmée par l’enseignant',
  'Absence régularisée',
  'Absence levée',
  'Absence justifiée',
  'Absence non justifiée',
  'Nouveau vœu enseignant',
  'Campagne de vœux ouverte',
  'Fiche de vœux soumise',
  'Relance : fiche de vœux',
  'Charge modifiée',
  'Affectation des enseignements validée',
  'Affectation validée',
  'Notifications activées',
  'EMD annulé',
  'Planning des EMD publié',
];
