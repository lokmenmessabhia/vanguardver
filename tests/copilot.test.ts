import assert from 'node:assert/strict';
import test from 'node:test';
import type { Role } from '../shared/types.js';
import { SUGGESTED_PROMPTS, normalizeQuestion, parseCopilotIntent } from '../src/utils/copilot.js';
import { translateText } from '../src/i18n.js';

test('normalizeQuestion retire accents, apostrophes et ponctuation', () => {
  assert.equal(normalizeQuestion('  Mes séances à clôturer ?! '), 'mes seances a cloturer');
  assert.equal(normalizeQuestion('Aujourd’hui'), 'aujourd hui');
});

test('chaque question suggérée est comprise et autorisée pour son rôle', () => {
  for (const [role, prompts] of Object.entries(SUGGESTED_PROMPTS) as [Role, string[]][]) {
    for (const prompt of prompts) {
      const intent = parseCopilotIntent(prompt, role);
      assert.notEqual(intent.kind, 'help', `${role} « ${prompt} » non reconnu`);
      assert.equal(intent.allowed, true, `${role} « ${prompt} » refusé`);
    }
  }
});

test('les suggestions traduites en anglais restent comprises', () => {
  for (const [role, prompts] of Object.entries(SUGGESTED_PROMPTS) as [Role, string[]][]) {
    for (const prompt of prompts) {
      const english = translateText(prompt, 'en');
      assert.notEqual(english, prompt, `« ${prompt} » non traduit`);
      assert.equal(parseCopilotIntent(english, role).kind, parseCopilotIntent(prompt, role).kind, `${role} « ${english} »`);
    }
  }
});

test('intentions en français et en anglais', () => {
  assert.equal(parseCopilotIntent('Mon prochain cours', 'A1').kind, 'next_session');
  assert.equal(parseCopilotIntent('What is my next class?', 'A1').kind, 'next_session');
  assert.equal(parseCopilotIntent('Mes absences', 'A1').kind, 'my_absences');
  assert.equal(parseCopilotIntent('Show my absences', 'A1').kind, 'my_absences');
  assert.equal(parseCopilotIntent('Combien avant le seuil ?', 'A1').kind, 'thresholds');
  assert.equal(parseCopilotIntent('Mes séances à clôturer', 'A2').kind, 'sessions_to_close');
  assert.equal(parseCopilotIntent('sessions to close', 'A2').kind, 'sessions_to_close');
  assert.equal(parseCopilotIntent('Justificatifs en attente', 'N1').kind, 'pending_justifications');
  assert.equal(parseCopilotIntent('pending justifications', 'N1').kind, 'pending_justifications');
  assert.equal(parseCopilotIntent('Brouillons à publier', 'N1').kind, 'drafts');
  assert.equal(parseCopilotIntent('Exclusions en attente', 'N2').kind, 'exclusions');
  assert.equal(parseCopilotIntent('Indicateurs', 'N3').kind, 'indicators');
  assert.equal(parseCopilotIntent('Mes cours aujourd’hui', 'A2').kind, 'today_sessions');
  assert.deepEqual(
    { kind: parseCopilotIntent('Et demain ?', 'A1').kind, day: parseCopilotIntent('Et demain ?', 'A1').day },
    { kind: 'today_sessions', day: 'tomorrow' },
  );
  assert.equal(parseCopilotIntent('ressources de algorithmique', 'A1').query, 'algorithmique');
});

test('salle : code extrait, sinon salle de la prochaine séance', () => {
  const withCode = parseCopilotIntent('Qui occupe la salle A12 ?', 'A3');
  assert.equal(withCode.kind, 'room_info');
  assert.equal(withCode.query, 'a12');
  const without = parseCopilotIntent('Which room is my next class in?', 'A1');
  assert.equal(without.kind, 'room_info');
  assert.equal(without.query, undefined);
});

test('navigation selon le rôle', () => {
  const edt = parseCopilotIntent('Ouvre l’emploi du temps', 'A1');
  assert.equal(edt.kind, 'navigate');
  assert.equal(edt.target?.path, '/emploi-du-temps');
  assert.equal(parseCopilotIntent('go to resources', 'A2').target?.path, '/ressources');
  assert.equal(parseCopilotIntent('aller aux paramètres', 'N1').target?.path, '/parametres');
  // Un étudiant n'a pas accès aux paramètres.
  assert.equal(parseCopilotIntent('aller aux paramètres', 'A1').allowed, false);
  // « justificatifs » pour un étudiant = ses absences.
  assert.equal(parseCopilotIntent('ouvrir les justificatifs', 'A1').target?.path, '/mes-absences');
});

test('les demandes de modification sont redirigées, jamais exécutées', () => {
  const accept = parseCopilotIntent('Accepte le justificatif de Amine', 'N1');
  assert.equal(accept.kind, 'write_request');
  assert.equal(accept.target?.path, '/justificatifs');
  assert.equal(parseCopilotIntent('Publie l’emploi du temps', 'N1').target?.path, '/emploi-du-temps');
  assert.equal(parseCopilotIntent('please delete this resource', 'A2').target?.path, '/ressources');
  assert.equal(parseCopilotIntent('Peux-tu supprimer mon absence ?', 'A1').kind, 'write_request');
});

test('intentions hors rôle et texte inconnu', () => {
  assert.equal(parseCopilotIntent('Justificatifs en attente', 'A2').allowed, false);
  assert.equal(parseCopilotIntent('Brouillons à publier', 'N2').allowed, false);
  assert.equal(parseCopilotIntent('Mes séances à clôturer', 'A1').allowed, false);
  const unknown = parseCopilotIntent('quelle est la météo', 'A1');
  assert.equal(unknown.kind, 'help');
  assert.equal(unknown.unknown, true);
  assert.equal(parseCopilotIntent('', 'A1').kind, 'help');
  assert.equal(parseCopilotIntent('aide', 'N1').unknown, undefined);
});
