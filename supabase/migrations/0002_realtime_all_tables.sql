alter table public.users replica identity full;
alter table public.groupes replica identity full;
alter table public.groupe_etudiants replica identity full;
alter table public.modules replica identity full;
alter table public.salles replica identity full;
alter table public.justificatifs replica identity full;
alter table public.ressources replica identity full;
alter table public.ressource_versions replica identity full;

alter publication supabase_realtime add table
  public.users,
  public.groupes,
  public.groupe_etudiants,
  public.modules,
  public.salles,
  public.justificatifs,
  public.ressources,
  public.ressource_versions;
