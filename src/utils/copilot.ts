import type { Role } from '../../shared/types';

/**
 * Copilote pédagogique : analyse locale et déterministe d'une question (FR/EN), sans IA externe.
 * Le copilote est en lecture seule : une demande de modification renvoie vers la bonne page.
 */

export type CopilotIntentKind =
  | 'next_session'
  | 'today_sessions'
  | 'my_absences'
  | 'pending_justifications'
  | 'thresholds'
  | 'resources'
  | 'room_info'
  | 'sessions_to_close'
  | 'drafts'
  | 'exclusions'
  | 'indicators'
  | 'navigate'
  | 'write_request'
  | 'help';

export type NavTargetKey = 'accueil' | 'emploi-du-temps' | 'ressources' | 'justificatifs' | 'mes-absences' | 'parametres';

export interface NavTarget {
  key: NavTargetKey;
  path: string;
  label: string;
  roles: Role[];
}

const ALL: Role[] = ['A1', 'A2', 'A3', 'N1', 'N2', 'N3'];
const MANAGERS: Role[] = ['N1', 'N2', 'N3'];

export const NAV_TARGETS: Record<NavTargetKey, NavTarget> = {
  accueil: { key: 'accueil', path: '/', label: 'Aujourd’hui', roles: ALL },
  'emploi-du-temps': { key: 'emploi-du-temps', path: '/emploi-du-temps', label: 'Emploi du temps', roles: ALL },
  ressources: { key: 'ressources', path: '/ressources', label: 'Ressources', roles: ['A1', 'A2', 'N1', 'N2', 'N3'] },
  justificatifs: { key: 'justificatifs', path: '/justificatifs', label: 'Justificatifs', roles: MANAGERS },
  'mes-absences': { key: 'mes-absences', path: '/mes-absences', label: 'Mes absences', roles: ['A1'] },
  parametres: { key: 'parametres', path: '/parametres', label: 'Paramètres', roles: MANAGERS },
};

/** Rôles pour lesquels chaque intention a un sens (le serveur reste juge des droits). */
export const INTENT_ROLES: Record<CopilotIntentKind, Role[]> = {
  next_session: ALL,
  today_sessions: ALL,
  my_absences: ['A1'],
  pending_justifications: MANAGERS,
  thresholds: ['A1', 'N1', 'N2', 'N3'],
  resources: ['A1', 'A2', 'N1', 'N2', 'N3'],
  room_info: ALL,
  sessions_to_close: ['A2'],
  drafts: ['N1'],
  exclusions: MANAGERS,
  indicators: MANAGERS,
  navigate: ALL,
  write_request: ALL,
  help: ALL,
};

export interface CopilotIntent {
  kind: CopilotIntentKind;
  /** false : l'intention existe mais n'est pas disponible pour ce rôle. */
  allowed: boolean;
  /** Page cible (navigation ou redirection d'une demande d'écriture). */
  target?: NavTarget;
  /** Terme recherché (code de salle, mot-clé de ressource). */
  query?: string;
  /** Jour visé pour today_sessions. */
  day?: 'today' | 'tomorrow';
  /** true si rien n'a été reconnu. */
  unknown?: boolean;
}

export function normalizeQuestion(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’'`]/g, ' ')
    .replace(/[^a-z0-9؀-ۿ\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const has = (text: string, pattern: RegExp) => pattern.test(text);

const WRITE_START =
  /^(?:(?:peux[ -]tu|pourrais[ -]tu|pouvez[ -]vous|merci de|stp|svp|can you|could you|please)\s+)?(?:accept|refus|rejet|valid|publi|supprim|effac|modifi|cree|creer|depos|ajout|annul|change|approve|reject|delete|remove|publish|create|upload|edit|cancel|add |mark|enregistr|envoi|send)/;

const NAV_VERB = /\b(ouvr|ouvre|aller|va |vas |allez|go to|goto|open|navigate|affiche la page|montre la page|page )/;

function detectTarget(text: string): NavTargetKey | undefined {
  if (has(text, /\b(emploi du temps|edt|timetable|schedule|planning|calendrier des cours)\b/)) return 'emploi-du-temps';
  if (has(text, /\b(ressource|resources?|cours en ligne|supports?|documents? de cours|bibliotheque)/)) return 'ressources';
  if (has(text, /\bjustif/)) return 'justificatifs';
  if (has(text, /\b(mes absences|my absences|absences?)\b/)) return 'mes-absences';
  if (has(text, /\b(parametre|reglage|settings?|configuration)/)) return 'parametres';
  if (has(text, /\b(accueil|tableau de bord|dashboard|home|aujourd hui page)\b/)) return 'accueil';
  return undefined;
}

function writeTarget(text: string, role: Role): NavTargetKey {
  if (has(text, /justif/)) return role === 'A1' ? 'mes-absences' : 'justificatifs';
  if (has(text, /seuil|threshold/)) return role === 'A1' ? 'mes-absences' : 'parametres';
  if (has(text, /ressource|resource|fichier|file|document|cours|upload|depos/)) return 'ressources';
  if (has(text, /absence/)) return role === 'A1' ? 'mes-absences' : 'justificatifs';
  return 'emploi-du-temps';
}

function resolveTarget(key: NavTargetKey, role: Role): NavTarget | undefined {
  const target = NAV_TARGETS[key];
  if (target.roles.includes(role)) return target;
  // « justificatifs » pour un étudiant = ses absences.
  if (key === 'justificatifs' && role === 'A1') return NAV_TARGETS['mes-absences'];
  return undefined;
}

function extractRoom(text: string): string | undefined {
  const match = /\b(?:salle|room|amphi(?:theatre)?|labo)\s+([a-z0-9-]{1,12})\b/.exec(text);
  if (!match) return undefined;
  const word = match[1];
  if (['de', 'du', 'la', 'le', 'des', 'of', 'the', 'my', 'ma', 'mon', 'pour', 'for', 'est', 'is'].includes(word)) return undefined;
  return word;
}

function extractResourceQuery(text: string): string | undefined {
  const match = /\b(?:ressources?|resources?|supports?|documents?)\s+(?:de |du |d |des |sur |pour |for |on |about |en )?(.+)$/.exec(text);
  const value = match?.[1]?.trim();
  return value && value.length > 1 ? value : undefined;
}

function make(kind: CopilotIntentKind, role: Role, extra: Partial<CopilotIntent> = {}): CopilotIntent {
  return { kind, allowed: INTENT_ROLES[kind].includes(role), ...extra };
}

export function parseCopilotIntent(text: string, role: Role): CopilotIntent {
  const q = normalizeQuestion(text);
  if (!q) return make('help', role, { unknown: true });

  if (has(q, /^(aide|help|\?|que peux[ -]tu|qu est ce que tu|what can you|comment ca marche|how does)/)) return make('help', role);

  // Demandes de modification : le copilote ne fait que lire.
  if (WRITE_START.test(q)) {
    const key = writeTarget(q, role);
    return { kind: 'write_request', allowed: true, target: resolveTarget(key, role) || NAV_TARGETS['emploi-du-temps'] };
  }

  // Navigation explicite (« ouvre l'emploi du temps », « go to resources »).
  if (NAV_VERB.test(`${q} `)) {
    const key = detectTarget(q);
    if (key) {
      const target = resolveTarget(key, role);
      return { kind: 'navigate', allowed: Boolean(target), target: target || NAV_TARGETS[key] };
    }
  }

  if (has(q, /clotur|a fermer|to close|not closed|non cloture|appels? en attente|appels? ouverts?/)) return make('sessions_to_close', role);
  if (has(q, /brouillon|draft/)) return make('drafts', role);
  if (has(q, /exclu/)) return make('exclusions', role);
  if (has(q, /indicateur|indicator|statisti|\bstats?\b|\bkpi|tableau de pilotage/)) return make('indicators', role);
  if (has(q, /justif/) && role !== 'A1') return make('pending_justifications', role);
  if (has(q, /seuil|threshold|alerte|alert|preavis|limite|avant l exclusion|before exclusion/)) return make('thresholds', role);
  if (has(q, /absence|absent|assiduite|attendance record|mes justif|my justif/)) return make('my_absences', role);

  const room = extractRoom(q);
  if (room || has(q, /\b(quelle salle|which room|ou est (le|mon) cours|where is my class|salle|room)\b/)) {
    return make('room_info', role, { query: room });
  }

  if (has(q, /prochain|prochaine|suivant|next|upcoming|a venir/)) return make('next_session', role);
  if (has(q, /demain|tomorrow/)) return make('today_sessions', role, { day: 'tomorrow' });
  if (has(q, /aujourd hui|today|ce jour|journee|du jour|cette journee|ce matin|cet apres midi|this morning|this afternoon/)) {
    return make('today_sessions', role, { day: 'today' });
  }
  if (has(q, /ressource|resource|support|document|polycop|fichier|annales|bibliograph|video/)) {
    return make('resources', role, { query: extractResourceQuery(q) });
  }
  if (has(q, /\b(cours|seance|session|class|lecture|td|tp)\b/)) return make('next_session', role);

  const key = detectTarget(q);
  if (key) {
    const target = resolveTarget(key, role);
    return { kind: 'navigate', allowed: Boolean(target), target: target || NAV_TARGETS[key] };
  }

  return make('help', role, { unknown: true });
}

/** Questions suggérées par rôle (texte français, traduit à l'affichage). */
export const SUGGESTED_PROMPTS: Record<Role, string[]> = {
  A1: ['Mon prochain cours', 'Mes absences', 'Mes seuils d’absence', 'Mes cours aujourd’hui'],
  A2: ['Mes séances à clôturer', 'Mon prochain cours', 'Mes cours aujourd’hui', 'Ouvrir les ressources'],
  A3: ['Séances aujourd’hui', 'Prochaine séance', 'Ouvrir l’emploi du temps'],
  N1: ['Justificatifs en attente', 'Brouillons à publier', 'Exclusions en attente', 'Indicateurs'],
  N2: ['Indicateurs', 'Exclusions en attente', 'Justificatifs en attente'],
  N3: ['Indicateurs', 'Exclusions en attente', 'Justificatifs en attente'],
};
