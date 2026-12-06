import type { DemoAccount } from '../shared/types';

export const SEMESTER = '2026-S1';
export const SEMESTER_LABEL = 'Semestre 1 — 2026/2027';

export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    email: 'etudiant.a@demo.local',
    password: 'Demo123!',
    label: 'Amine Benali',
    role: 'A1',
    description: 'Étudiant G1 — consulte l’EDT, dépose un justificatif',
  },
  {
    email: 'etudiant.b@demo.local',
    password: 'Demo123!',
    label: 'Sara Khelifi',
    role: 'A1',
    description: 'Étudiante G1 — au-dessus du seuil d’absence',
  },
  {
    email: 'etudiant.autre@demo.local',
    password: 'Demo123!',
    label: 'Yacine Boudiaf',
    role: 'A1',
    description: 'Étudiant G2 — accès ressource M1 refusé',
  },
  {
    email: 'enseignant@demo.local',
    password: 'Demo123!',
    label: 'Dr. Karim Haddad',
    role: 'A2',
    description: 'Enseignant — appel web, ressources',
  },
  {
    email: 'n1@demo.local',
    password: 'Demo123!',
    label: 'Samir Boukhalfa',
    role: 'N1',
    description: 'Chef de département — EDT, validation',
  },
  {
    email: 'n1.math@demo.local',
    password: 'Demo123!',
    label: 'Pr. Kamel Djebbar',
    role: 'N1',
    description: 'Chef du département Mathématiques — EMD en brouillon',
  },
  {
    email: 'n1.genie@demo.local',
    password: 'Demo123!',
    label: 'Dr. Nadia Rezig',
    role: 'N1',
    description: 'Chef du département Ingénieurs — affectation validée',
  },
  {
    email: 'doyen@demo.local',
    password: 'Demo123!',
    label: 'Doyenne Amina Cherif',
    role: 'N2',
    description: 'Doyenne — supervision faculté',
  },
  {
    email: 'ats@demo.local',
    password: 'Demo123!',
    label: 'Nadia ATS',
    role: 'A3',
    description: 'ATS — consultation logistique',
  },
  {
    email: 'rectorat@demo.local',
    password: 'Demo123!',
    label: 'Rectorat',
    role: 'N3',
    description: 'Rectorat — lecture globale',
  },
];
