import assert from 'node:assert/strict';
import test from 'node:test';
import { translateText } from '../src/i18n.js';
import { NOTIFICATION_TITLES, translateNotificationMessage } from '../src/utils/notificationText.js';

test('chaque titre de notification du serveur est traduit en anglais et en arabe', () => {
  for (const title of NOTIFICATION_TITLES) {
    assert.notEqual(translateText(title, 'en'), title, `EN : ${title}`);
    assert.notEqual(translateText(title, 'ar'), title, `AR : ${title}`);
  }
});

test('les messages connus sont traduits en gardant les valeurs', () => {
  const moved = '« Algorithmique » (TD) du 2026-12-03 08:00 est déplacée au 2026-12-06 10:00–11:30, salle A12.';
  assert.equal(
    translateNotificationMessage(moved, 'en'),
    '“Algorithmique” (TD) on 2026-12-03 08:00 is moved to 2026-12-06 10:00–11:30, room A12.',
  );
  assert.match(translateNotificationMessage(moved, 'ar'), /نُقلت «Algorithmique» \(TD\)/);

  const refused = 'Votre justificatif pour Analyse a été refusé. Motif : Document illisible.';
  assert.equal(translateNotificationMessage(refused, 'en'), 'Your justification for Analyse was rejected. Reason: Document illisible.');

  const published = 'Votre séance « Réseaux » (CM) chaque semaine (08:00–09:30) est publiée.';
  assert.equal(translateNotificationMessage(published, 'en'), 'Your session “Réseaux” (CM) every week (08:00–09:30) is published.');
  assert.match(translateNotificationMessage(published, 'ar'), /كل أسبوع/);
});

test('le français et les messages inconnus restent inchangés', () => {
  const text = 'Votre justificatif pour Analyse a été accepté.';
  assert.equal(translateNotificationMessage(text, 'fr'), text);
  assert.equal(translateNotificationMessage('Message libre du serveur.', 'ar'), 'Message libre du serveur.');
});
