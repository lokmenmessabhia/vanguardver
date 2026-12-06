import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Session } from '../shared/types';
import { buildEdtReminders } from '../server/reminderContent';
import { renderMailDetails } from '../server/mailFormat';

test('e-mail : les séances de la semaine partent en tableau, la séance annulée est barrée', () => {
  const base = {
    enseignantId: 'T1', enseignantNom: 'Dr A', moduleId: 'M1', moduleIntitule: 'Algorithmique avancée', groupeId: 'G1',
    groupeLibelle: 'L3 Informatique — Sec. A · G1', salleCode: 'A101', jour: '2026-12-06',
  };
  const [mail] = buildEdtReminders({
    sessions: [
      { ...base, id: 'S1', type: 'CM', statut: 'annulee', creneau: { debut: '08:30', fin: '10:00' } },
      { ...base, id: 'S2', type: 'TD', statut: 'publiee', jour: '2026-12-07', creneau: { debut: '10:15', fin: '11:45' } },
    ] as Session[],
    weekStart: '2026-12-06',
    names: new Map(),
    longDate: (iso) => iso,
  });
  const html = renderMailDetails(mail.details, mail.table);
  assert.match(html, /^<table/);
  assert.equal((html.match(/<tr>/g) || []).length, 3, 'en-tête + 2 séances');
  assert.match(html, /<th[^>]*>Salle<\/th>/);
  assert.match(html, /line-through[^>]*>Algorithmique avancée \(CM\)/);
  assert.match(html, /color:#B42318[^>]*>ANNULÉE</);
  assert.match(html, />Prévue</);
});

test('e-mail : le texte des données est échappé, les lignes simples restent séparées', () => {
  assert.equal(renderMailDetails(['Motif : <b>x</b> & y', 'ligne 2']), 'Motif : &lt;b&gt;x&lt;/b&gt; &amp; y<br>ligne 2');
  assert.equal(renderMailDetails([], { columns: ['A'], rows: [] }), '');
  const html = renderMailDetails([], { columns: ['Module'], rows: [{ cells: ['<script>'] }] });
  assert.ok(!html.includes('<script>'));
});
