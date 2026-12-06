import { PageHeader } from '../components/PageHeader';
import { CalendrierPanel } from './SettingsPage';

/** C-01 / RG-19 : calendrier universitaire en lecture pour tous les profils. */
export function CalendarPage() {
  return (
    <>
      <PageHeader
        title="Calendrier universitaire"
        subtitle="Semestres, jours fériés, vacances, période du Ramadan et examens, saisis par le rectorat."
      />
      <CalendrierPanel onSaved={() => undefined} />
    </>
  );
}
