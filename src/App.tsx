import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthProvider';
import { AppShell } from './components/AppShell';
import { DashboardPage } from './pages/DashboardPage';
import { TimetablePage } from './pages/TimetablePage';
import { AttendancePage } from './pages/AttendancePage';
import { StudentAbsencesPage } from './pages/StudentAbsencesPage';
import { JustificationsPage } from './pages/JustificationsPage';
import { ResourcesPage } from './pages/ResourcesPage';
import { AuditPage } from './pages/AuditPage';
import { LoginPage } from './pages/LoginPage';
import { ScanPage } from './pages/ScanPage';
import { SettingsPage } from './pages/SettingsPage';
import { VoeuxPage } from './pages/VoeuxPage';
import { EmdPage } from './pages/EmdPage';
import { TeacherAbsencesPage } from './pages/TeacherAbsencesPage';
import { DettesPage } from './pages/DettesPage';
import { EditionsPage } from './pages/EditionsPage';
import { StatsPage } from './pages/StatsPage';
import { ChargesPage } from './pages/ChargesPage';
import { CalendarPage } from './pages/CalendarPage';
import { DelegationsPage } from './pages/DelegationsPage';
import { AcademicProfilePage } from './pages/AcademicProfilePage';

export default function App() {
  const { user, claims, loading, error } = useAuth();

  if (loading) {
    return (
      <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <CircularProgress aria-label="Chargement de la session / Loading" />
      </Box>
    );
  }

  if (!user || !claims) {
    return <LoginPage />;
  }

  if (error) {
    return <LoginPage />;
  }

  return (
    <Routes>
      <Route path="scan" element={<ScanPage />} />
      <Route element={<AppShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="emploi-du-temps" element={<TimetablePage />} />
        <Route path="seances/:id/appel" element={<AttendancePage />} />
        <Route path="mes-absences" element={<StudentAbsencesPage />} />
        <Route path="justificatifs" element={<JustificationsPage />} />
        <Route path="ressources" element={<ResourcesPage />} />
        <Route path="audit" element={<AuditPage />} />
        <Route path="parametres" element={<SettingsPage />} />
        <Route path="voeux" element={<VoeuxPage />} />
        <Route path="emd" element={<EmdPage />} />
        <Route path="absences-enseignants" element={<TeacherAbsencesPage />} />
        <Route path="dettes" element={<DettesPage />} />
        <Route path="editions" element={<EditionsPage />} />
        <Route path="statistiques" element={<StatsPage />} />
        <Route path="charges" element={<ChargesPage />} />
        <Route path="calendrier" element={<CalendarPage />} />
        <Route path="delegations" element={<DelegationsPage />} />
        <Route path="profil-academique" element={<AcademicProfilePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
