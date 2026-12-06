-- Fix teacher (A2) visibility on ressources with audience_groupe_id
-- and restrict unpublished draft seances to N1 department scope.

drop policy if exists "ressources_select_scoped" on public.ressources;
create policy "ressources_select_scoped" on public.ressources
for select to authenticated
using (
  (select private.app_role()) = 'N3'
  or ((select private.app_role()) = 'N1' and departement = (select private.app_departement()))
  or ((select private.app_role()) = 'N2' and faculte = (select private.app_faculte()))
  or (
    (select private.app_role()) = 'A2'
    and (
      auteur_id = (select auth.uid())::text
      or (select private.app_module_ids()) ? module_id
    )
  )
  or (
    (select private.app_role()) = 'A1'
    and (select private.app_module_ids()) ? module_id
    and (audience_groupe_id is null or (select private.app_group_ids()) ? audience_groupe_id)
  )
);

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
      or ((select private.app_role()) = 'A1' and (select private.app_group_ids()) ? groupe_id)
    )
  )
  or (
    statut = 'brouillon'
    and replaces_seance_id is not null
    and (select private.app_role()) = 'A2'
    and enseignant_id = (select auth.uid())::text
  )
);
