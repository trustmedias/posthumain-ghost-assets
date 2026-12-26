-- Documentaire rendu jusqu'à une semaine avant sa sortie (26/12/2026, Jonathan : la journaliste doit avoir le temps de le réviser).
-- « sortie » = date prévue à l'envoi (publish_at est vidé quand la page est publiée tout de suite) : c'est elle qui dit à l'usine
-- « ce documentaire est déjà rendu » (fonction wl-longue, ?docu=AAAA-MM-JJ), donc jamais deux rendus ni deux pages.
alter table public.tv_videos add column if not exists sortie date;
create or replace function public.tv_videos_sortie() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.sortie is null then new.sortie := (coalesce(new.publish_at, now()) at time zone 'Europe/Zurich')::date; end if;
  return new;
end $$;
create or replace trigger tv_videos_sortie before insert on public.tv_videos for each row execute function public.tv_videos_sortie();

-- Bureau « Révision vidéo » : un documentaire montre aussi sa date limite, 12:30 la veille de sa sortie (l'atelier passe à 12:47).
-- Seulement affichée : ce qui ferme la révision d'un documentaire reste son accord / sa publication (close_le vide).
create or replace view public.wl_videos with (security_invoker = true) as
select ref, bunny_guid, bunny_library_id, title, status, duration, created_at, updated_at, published_at, youtube_id,
       sortie, ((sortie - 1) + time '12:30') at time zone 'Europe/Zurich' as limite, null::timestamptz as close_le
from public.tv_videos where ref like 'docu-%'
union all
select ref, bunny_guid, bunny_library_id, titre, status, duration, created_at, updated_at, null::timestamptz, youtube_id,
       sortie, limite, least(limite, prise_le)
from public.wl_longues;
revoke all on public.wl_videos from anon, authenticated;
