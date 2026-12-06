-- Allow A1 (students) to select section-level CM sessions belonging to any group in their section.
drop policy if exists "seances_select_scoped" on public.seances;
create policy "seances_select_scoped" on public.seances
for select to authenticated
using (
  ((select private.app_role()) = 'N1' and departement = (select private.app_departement()))
  or (
    statut <> 'brouillon'
    and (
      (select private.app_role()) in ('N3', 'A3')
      or ((select private.app_role()) = 'N2' and faculte = (select private.app_faculte()))
      or ((select private.app_role()) = 'A2' and enseignant_id = (select auth.uid())::text)
      or (
        (select private.app_role()) = 'A1'
        and (
          (select private.app_group_ids()) ? groupe_id
          or (
            type = 'CM'
            and exists (
              select 1
              from public.groupes g_session
              join public.groupes g_student
                on g_student.departement = g_session.departement
               and g_student.specialite = g_session.specialite
               and g_student.niveau = g_session.niveau
               and g_student.section = g_session.section
              where g_session.id = groupe_id
                and (select private.app_group_ids()) ? g_student.id
            )
          )
        )
      )
    )
  )
  or (
    statut = 'brouillon'
    and replaces_seance_id is not null
    and (select private.app_role()) = 'A2'
    and enseignant_id = (select auth.uid())::text
  )
);
