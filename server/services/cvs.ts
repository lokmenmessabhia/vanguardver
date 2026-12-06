import { randomUUID } from 'node:crypto';
import type { AuthUser } from '../auth.js';
import type { Cv, UserProfile } from '../../shared/types.js';
import { mapUserProfile, supabase } from '../supabase.js';
import { HttpError } from '../utils.js';
import { writeAudit } from './audit.js';

export interface CvRecord {
  id: string;
  userId: string;
  grade: string;
  formation: string;
  enseignement: string;
  recherche: string;
  encadrements: string;
  createdAt: string;
  updatedAt: string;
}

function mapCv(row: Record<string, unknown>): CvRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    grade: String(row.grade ?? ''),
    formation: String(row.formation ?? ''),
    enseignement: String(row.enseignement ?? ''),
    recherche: String(row.recherche ?? ''),
    encadrements: String(row.encadrements ?? ''),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

async function getCvByUserId(userId: string): Promise<CvRecord | null> {
  const { data, error } = await supabase
    .from('cvs')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new HttpError(500, error.message);
  if (!data) return null;
  return mapCv(data as Record<string, unknown>);
}

async function getTeacherById(teacherId: string): Promise<UserProfile | null> {
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('id', teacherId)
    .maybeSingle();
  if (error) throw new HttpError(500, error.message);
  if (!data) return null;
  return mapUserProfile(data);
}

async function listTeacherIds(user: AuthUser): Promise<string[]> {
  let query = supabase.from('users').select('id').eq('profil', 'A2');
  if (user.role === 'N1' && user.departement) {
    query = query.eq('departement', user.departement);
  }
  if (user.role === 'N2' && user.faculte) {
    query = query.eq('faculte', user.faculte);
  }
  const { data, error } = await query;
  if (error) throw new HttpError(500, error.message);
  return (data || []).map((row) => String((row as { id: string }).id));
}

export async function listCvs(user: AuthUser): Promise<CvRecord[]> {
  if (user.role === 'A2') {
    const cv = await getCvByUserId(user.uid);
    return cv ? [cv] : [];
  }
  const teacherIds = await listTeacherIds(user);
  if (!teacherIds.length) return [];
  const { data, error } = await supabase
    .from('cvs')
    .select('*')
    .in('user_id', teacherIds);
  if (error) throw new HttpError(500, error.message);
  return (data || []).map((row) => mapCv(row as Record<string, unknown>));
}

export async function upsertCv(
  input: {
    userId: string;
    actor: AuthUser;
    grade: string;
    formation: string;
    enseignement: string;
    recherche: string;
    encadrements: string;
  },
): Promise<CvRecord> {
  const teacher = await getTeacherById(input.userId);
  if (!teacher) throw new HttpError(404, 'Enseignant introuvable.');
  if (teacher.profil !== 'A2') throw new HttpError(422, 'CV réservé aux enseignants (A2).');

  if (input.actor.uid !== input.userId) {
    // Admins (N1/N2/N3) may author a CV for a teacher in their scope.
    const allowed =
      (input.actor.role === 'N3') ||
      (input.actor.role === 'N2' && teacher.departement === input.actor.departement) ||
      (input.actor.role === 'N1' && teacher.departement === input.actor.departement);
    if (!allowed) {
      throw new HttpError(403, 'CV hors de votre périmètre.');
    }
  }

  const id = input.userId;
  const { data, error } = await supabase
    .from('cvs')
    .upsert(
      {
        id,
        user_id: input.userId,
        grade: input.grade,
        formation: input.formation,
        enseignement: input.enseignement,
        recherche: input.recherche,
        encadrements: input.encadrements,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    )
    .select()
    .single();

  if (error) throw new HttpError(500, error.message);
  const cv = mapCv((data || {}) as Record<string, unknown>);
  await writeAudit({
    actor: input.actor,
    action: 'CV_UPDATED',
    entite: 'cv',
    entiteId: cv.id,
    metadata: { userId: input.userId, grade: input.grade, formation: input.formation },
  });
  return cv;
}
