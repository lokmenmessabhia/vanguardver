-- Stockage des fichiers pédagogiques dans Supabase Storage.
-- Les buckets sont privés : les fichiers ne sont accessibles que via l’API
-- Express, qui vérifie le RBAC puis génère une URL signée de courte durée.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'ressources',
    'ressources',
    false,
    26214400, -- 25 Mo
    array[
      'application/pdf',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'video/mp4',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/plain'
    ]
  ),
  (
    'justifications',
    'justifications',
    false,
    10485760, -- 10 Mo
    array['application/pdf', 'image/jpeg', 'image/png']
  )
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Aucune policy storage.objects n’est créée : les buckets restent privés.
-- Le serveur utilise la clé secrète Supabase (service role), qui contourne la
-- RLS, puis délivre des URLs signées après contrôle des droits métier.
