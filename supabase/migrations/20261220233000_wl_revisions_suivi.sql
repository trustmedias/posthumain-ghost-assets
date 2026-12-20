-- Writinglab — 🎬 Révision vidéo, audit du 20/12/2026 : la boucle de l'atelier ne peut plus rester bloquée.
-- 1. Une remarque qui demande un clip IA payant attend l'accord du rédacteur en chef (statut « attente_accord », coût estimé) ;
--    il accorde ou refuse dans le bureau du lab (wl-revision, action « accord ») ; l'atelier reprend au passage suivant.
-- 2. L'atelier note quand il prend une révision (prise_le) : une révision « en_traitement » dont le passage s'est arrêté en route
--    est reprise 3 heures plus tard, au lieu de rester bloquée pour toujours.
-- 3. La liste de ce que l'atelier doit traiter est une vue (wl_revisions_a_traiter) : la règle vit ici, pas dans une consigne.

alter table public.wl_revisions add column if not exists prise_le timestamptz;

alter table public.wl_remarques add column if not exists credits integer check (credits is null or credits >= 0);
alter table public.wl_remarques add column if not exists accord text check (accord is null or accord in ('oui', 'non'));
alter table public.wl_remarques add column if not exists accord_par text;
alter table public.wl_remarques add column if not exists accord_le timestamptz;

alter table public.wl_remarques drop constraint if exists wl_remarques_statut_check;
alter table public.wl_remarques add constraint wl_remarques_statut_check
  check (statut in ('a_traiter', 'attente_accord', 'corrigee', 'pas_retenue'));

-- Ce que l'atelier doit traiter : les révisions envoyées, et celles déjà prises où il reste une remarque à traiter
-- (accord donné depuis, ou passage arrêté en route il y a plus de 3 heures). Une révision qui n'attend plus que des accords
-- n'y figure pas. security_invoker : la vue suit les droits des tables (aucun accès public).
create or replace view public.wl_revisions_a_traiter with (security_invoker = true) as
select r.id, r.ref, r.job, r.kind, r.bunny_guid, r.titre, r.membre, r.statut, r.envoyee_le, r.prise_le,
       (select count(*) from public.wl_remarques m where m.revision_id = r.id and m.statut = 'a_traiter') as a_traiter,
       (select count(*) from public.wl_remarques m where m.revision_id = r.id and m.statut = 'attente_accord') as attente_accord
from public.wl_revisions r
where r.statut = 'envoyee'
   or (r.statut = 'en_traitement'
       and (r.prise_le is null or r.prise_le < now() - interval '3 hours')
       and exists (select 1 from public.wl_remarques m where m.revision_id = r.id and m.statut = 'a_traiter'))
order by r.envoyee_le;

revoke all on public.wl_revisions_a_traiter from anon, authenticated;
