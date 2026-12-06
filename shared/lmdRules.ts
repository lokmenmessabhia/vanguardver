/**
 * Règles de progression LMD (Algérie) utilisées par le simulateur « Mes dettes ».
 *
 * Sources :
 * - Arrêté n° 171 du 9 février 2023 portant organisation de la pédagogie (MESRS), modifié et
 *   complété par l'arrêté n° 1023 du 25 juillet 2023, applicable dès 2023/2024 — résumé officiel
 *   de la Faculté de génie de la construction, UMMTO (vice-doyen) :
 *   https://ummto.dz/fgc/wp-content/uploads/2023/10/Avis-aux-etudiants-GM-cycles-Licences-Master-et-Ingenieurs-resume-de-la-reglementation.pdf
 * - Passage L1 → L2 (60 crédits, ou au moins 45 crédits capitalisés) : fiche « Points clés de
 *   l'arrêté 171 », Faculté des sciences, Université de Boumerdès.
 *
 * Ces règles ne portent que sur des crédits acquis / non acquis : le simulateur ne saisit ni ne
 * stocke aucune note (les résultats officiels restent dans PROGRES).
 */

export type Niveau = 'L1' | 'L2' | 'L3' | 'M1' | 'M2';

export interface SimModule {
  id: string;
  intitule: string;
  credits: number;
  acquis: boolean;
}

export interface SimUnit {
  id: string;
  /** Fondamentale, méthodologique, découverte, transversale. */
  type: 'UEF' | 'UEM' | 'UED' | 'UET';
  intitule: string;
  modules: SimModule[];
  /** Unité acquise par compensation des notes de ses matières (moyenne de l'UE ≥ 10). */
  acquiseParCompensation: boolean;
}

export interface SimSemester {
  id: string;
  label: string;
  niveau: Niveau;
  units: SimUnit[];
  /** Semestre acquis par compensation des notes de ses unités (moyenne du semestre ≥ 10). */
  acquisParCompensation: boolean;
}

export const LMD_RULES = {
  creditsParSemestre: 30,
  /** L1 → L2 : 60 crédits (passage de droit) ; au moins 45 crédits capitalisés (avec dettes). */
  l1VersL2: { droit: 60, avecDettes: 45 },
  /** L2 → L3 : de droit à partir de 90 crédits cumulés, compensation autorisée (arrêté 1023). */
  l2VersL3: { complet: 120, deDroit: 90 },
  licence: 180,
  /** M1 → M2 : au moins 45 crédits avec compensation ; M2 acquise sans compensation. */
  m1VersM2: 45,
  master: 120,
  /** 5e inscription en L2 refusée ; 6e inscription en L3 seulement avec 120 crédits capitalisés. */
  maxInscriptionsL2: 4,
  inscriptionExceptionnelleL3: { rang: 6, creditsMin: 120 },
  /** Master : 120 crédits en trois années au plus, sinon exclusion. */
  anneesMaxMaster: 3,
};

export function unitAcquired(u: SimUnit): boolean {
  return u.acquiseParCompensation || u.modules.every((m) => m.acquis);
}

export function unitCredits(u: SimUnit): number {
  const total = u.modules.reduce((n, m) => n + m.credits, 0);
  if (unitAcquired(u)) return total;
  return u.modules.filter((m) => m.acquis).reduce((n, m) => n + m.credits, 0);
}

/** M2 : acquisition sans compensation (arrêté 1023). */
export function compensationAllowed(s: SimSemester): boolean {
  return s.niveau !== 'M2';
}

export function semesterAcquired(s: SimSemester): boolean {
  if (compensationAllowed(s) && s.acquisParCompensation) return true;
  return s.units.every((u) => (compensationAllowed(s) ? unitAcquired(u) : u.modules.every((m) => m.acquis)));
}

export function semesterCredits(s: SimSemester): number {
  if (semesterAcquired(s)) return s.units.reduce((n, u) => n + u.modules.reduce((k, m) => k + m.credits, 0), 0);
  if (!compensationAllowed(s)) return s.units.flatMap((u) => u.modules).filter((m) => m.acquis).reduce((n, m) => n + m.credits, 0);
  return s.units.reduce((n, u) => n + unitCredits(u), 0);
}

export interface Debt {
  semestre: string;
  unite: string;
  module: string;
  credits: number;
}

/**
 * Matières en dette : matières non acquises d'unités non acquises d'un semestre non acquis.
 * Une matière d'une unité acquise par compensation n'est pas repassée (arrêté 1023 : « l'étudiant
 * n'est pas autorisé à passer les examens des matières non acquises appartenant à l'unité acquise
 * par compensation »).
 */
export function debtsOf(semesters: SimSemester[]): Debt[] {
  const debts: Debt[] = [];
  for (const s of semesters) {
    if (semesterAcquired(s)) continue;
    for (const u of s.units) {
      if (compensationAllowed(s) && unitAcquired(u)) continue;
      for (const m of u.modules) {
        if (!m.acquis) debts.push({ semestre: s.label, unite: u.intitule, module: m.intitule, credits: m.credits });
      }
    }
  }
  return debts;
}

export type Verdict = 'passage' | 'passage_dettes' | 'redoublement' | 'diplome' | 'exclusion';

export interface Decision {
  verdict: Verdict;
  titre: string;
  explication: string;
  creditsAnnee: number;
  creditsCumules: number;
  seuil: number;
  dettes: Debt[];
  consequences: string[];
}

/**
 * Décision de fin d'année pour le niveau `niveau`, à partir des semestres déjà renseignés
 * (cumul des années précédentes inclus) et du rang d'inscription dans l'année en cours.
 */
export function decide(niveau: Niveau, semesters: SimSemester[], inscription = 1, anneeMaster = 1): Decision {
  const ofLevel = semesters.filter((s) => s.niveau === niveau);
  const creditsAnnee = ofLevel.reduce((n, s) => n + semesterCredits(s), 0);
  const creditsCumules = semesters.reduce((n, s) => n + semesterCredits(s), 0);
  const dettes = debtsOf(semesters);
  const r = LMD_RULES;
  const commun = [
    'Les matières en dette sont suivies dans un autre groupe (inscription individuelle) : choisissez un groupe dont les séances ne chevauchent pas votre emploi du temps (RG-21).',
    'La présence en TD et TP des matières en dette est obligatoire et suivie comme pour votre groupe.',
  ];
  const redoublementNote =
    'En cas de redoublement, les notes inférieures à 10/20 des matières des unités non acquises d’un semestre non acquis sont remises à 00/20, travaux pratiques compris : ces matières sont à repasser entièrement.';
  const base = { creditsAnnee, creditsCumules, dettes };

  switch (niveau) {
    case 'L1': {
      if (creditsAnnee >= r.l1VersL2.droit) {
        return { ...base, verdict: 'passage', titre: 'Passage en L2', explication: `${creditsAnnee} crédits sur 60 : la première année est acquise.`, seuil: r.l1VersL2.droit, consequences: [] };
      }
      if (creditsAnnee >= r.l1VersL2.avecDettes) {
        return {
          ...base,
          verdict: 'passage_dettes',
          titre: 'Passage en L2 avec dettes',
          explication: `${creditsAnnee} crédits capitalisés (au moins ${r.l1VersL2.avecDettes}) : vous passez en L2 en portant ${dettes.length} matière(s) de L1.`,
          seuil: r.l1VersL2.avecDettes,
          consequences: commun,
        };
      }
      return { ...base, verdict: 'redoublement', titre: 'Redoublement de la L1', explication: `${creditsAnnee} crédits : il en faut au moins ${r.l1VersL2.avecDettes} pour passer avec dettes.`, seuil: r.l1VersL2.avecDettes, consequences: [redoublementNote] };
    }
    case 'L2': {
      if (creditsCumules >= r.l2VersL3.complet) {
        return { ...base, verdict: 'passage', titre: 'Passage en L3', explication: `${creditsCumules} crédits cumulés sur 120 : L1 et L2 sont acquises.`, seuil: r.l2VersL3.complet, consequences: [] };
      }
      if (creditsCumules >= r.l2VersL3.deDroit) {
        return {
          ...base,
          verdict: 'passage_dettes',
          titre: 'Passage en L3 avec dettes',
          explication: `${creditsCumules} crédits cumulés (au moins ${r.l2VersL3.deDroit}) : le passage est de droit, avec ${dettes.length} matière(s) en dette.`,
          seuil: r.l2VersL3.deDroit,
          consequences: [...commun, 'La licence ne sera délivrée qu’après acquisition des 180 crédits, dettes comprises.'],
        };
      }
      if (inscription >= r.maxInscriptionsL2) {
        return { ...base, verdict: 'exclusion', titre: 'Exclusion', explication: `${creditsCumules} crédits cumulés et ${inscription}e inscription en L2 : la 5e inscription en deuxième année n’est pas autorisée.`, seuil: r.l2VersL3.deDroit, consequences: [] };
      }
      return { ...base, verdict: 'redoublement', titre: 'Redoublement de la L2', explication: `${creditsCumules} crédits cumulés : il en faut au moins ${r.l2VersL3.deDroit}.`, seuil: r.l2VersL3.deDroit, consequences: [redoublementNote, `Attention : la 5e inscription en L2 n’est pas autorisée (vous êtes à la ${inscription}e).`] };
    }
    case 'L3': {
      if (creditsCumules >= r.licence) {
        return { ...base, verdict: 'diplome', titre: 'Licence obtenue', explication: `${creditsCumules} crédits sur 180.`, seuil: r.licence, consequences: [] };
      }
      const next = inscription + 1;
      if (next >= r.inscriptionExceptionnelleL3.rang && creditsCumules < r.inscriptionExceptionnelleL3.creditsMin) {
        return { ...base, verdict: 'exclusion', titre: 'Exclusion', explication: `La ${next}e inscription en L3 n’est autorisée qu’avec ${r.inscriptionExceptionnelleL3.creditsMin} crédits capitalisés (vous en avez ${creditsCumules}).`, seuil: r.licence, consequences: [] };
      }
      return { ...base, verdict: 'redoublement', titre: 'Réinscription en L3', explication: `${creditsCumules} crédits sur 180 : la licence n’est pas encore acquise.`, seuil: r.licence, consequences: [redoublementNote, ...commun] };
    }
    case 'M1': {
      if (creditsAnnee >= 60) {
        return { ...base, verdict: 'passage', titre: 'Passage en M2', explication: `${creditsAnnee} crédits sur 60.`, seuil: 60, consequences: [] };
      }
      if (creditsAnnee >= r.m1VersM2) {
        return { ...base, verdict: 'passage_dettes', titre: 'Passage en M2 avec dettes', explication: `${creditsAnnee} crédits (au moins ${r.m1VersM2}, compensation comprise).`, seuil: r.m1VersM2, consequences: [...commun, 'La deuxième année de master s’acquiert sans compensation.'] };
      }
      return { ...base, verdict: 'redoublement', titre: 'Redoublement du M1', explication: `${creditsAnnee} crédits : il en faut au moins ${r.m1VersM2}.`, seuil: r.m1VersM2, consequences: [redoublementNote] };
    }
    case 'M2': {
      if (creditsCumules >= r.master) {
        return { ...base, verdict: 'diplome', titre: 'Master obtenu', explication: `${creditsCumules} crédits sur 120.`, seuil: r.master, consequences: [] };
      }
      if (anneeMaster >= r.anneesMaxMaster) {
        return { ...base, verdict: 'exclusion', titre: 'Exclusion', explication: `${creditsCumules} crédits après ${anneeMaster} années de master : 120 crédits sont exigés en trois années au plus.`, seuil: r.master, consequences: [] };
      }
      return { ...base, verdict: 'redoublement', titre: 'Réinscription en M2', explication: `${creditsCumules} crédits sur 120 ; la M2 s’acquiert sans compensation.`, seuil: r.master, consequences: [`Il vous reste ${r.anneesMaxMaster - anneeMaster} année(s) pour obtenir les 120 crédits.`] };
    }
  }
}
