-- Révision vidéo : les remarques du rédacteur en chef valent accord (Jonathan, 29/12/2026 00:04 : « il faut absolument que ça parte seul
-- quand ça vient de moi », « ce fonctionnement, c'est que dans le cas où je valide ce que mes journalistes demandent »).
-- L'accord n'est donc demandé que pour les remarques des journalistes. Garde-fou : au-delà de 750 crédits demandés dans une même
-- révision (le budget de clips d'un documentaire), la remarque attend une vraie décision.
create or replace function public.wl_est_chef(m text) returns boolean language sql stable set search_path = public as $$
  select exists (select 1 from wl_equipe where id = m and role = 'chef' and actif) $$;

create or replace function public.wl_remarque_accord_chef() returns trigger language plpgsql set search_path = public as $$
declare qui text; deja numeric;
begin
  if new.statut <> 'attente_accord' or new.accord is not null then return new; end if;
  select membre into qui from wl_revisions where id = new.revision_id;
  if not wl_est_chef(qui) then return new; end if;
  select coalesce(sum(credits), 0) into deja from wl_remarques where revision_id = new.revision_id and id is distinct from new.id;
  if deja + coalesce(new.credits, 0) > 750 then return new; end if;
  new.statut := 'a_traiter'; new.accord := 'oui'; new.accord_par := qui; new.accord_le := now();
  return new;
end $$;
drop trigger if exists wl_remarques_accord_chef on public.wl_remarques;
create trigger wl_remarques_accord_chef before insert or update on public.wl_remarques for each row execute function public.wl_remarque_accord_chef();

-- l'atelier le sait dès son premier passage : colonne `accord_auto` (le clip se refait tout de suite, sans rien demander)
create or replace view public.wl_revisions_a_traiter with (security_invoker = true) as
 select id, ref, job, kind, bunny_guid, titre, membre, statut, envoyee_le, prise_le,
    (select count(*) from wl_remarques m where m.revision_id = r.id and m.statut = 'a_traiter') as a_traiter,
    (select count(*) from wl_remarques m where m.revision_id = r.id and m.statut = 'attente_accord') as attente_accord,
    wl_est_chef(membre) as accord_auto
   from wl_revisions r
  where statut = 'envoyee' or (statut = 'en_traitement' and (prise_le is null or prise_le < now() - interval '3 hours')
    and exists (select 1 from wl_remarques m where m.revision_id = r.id and m.statut = 'a_traiter'))
  order by envoyee_le;
revoke execute on function public.wl_est_chef(text), public.wl_remarque_accord_chef() from public, anon, authenticated;
grant execute on function public.wl_est_chef(text), public.wl_remarque_accord_chef() to service_role;
