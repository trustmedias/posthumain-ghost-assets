-- Le Plateau : audit du 07/12/2026 (coûts exacts, compteur d'auditeurs, ménage).
-- 1. Coût d'une émission : addition atomique (deux répliques produites en même temps ne s'écrasent plus).
create or replace function public.pc_cout(p_emission bigint, p_usd numeric) returns void
language sql security invoker set search_path = public as $$
  update public.pc_emissions set cout_usd = round((coalesce(cout_usd, 0) + p_usd)::numeric, 5) where id = p_emission;
$$;
-- 2. Coût du mois : somme faite par la base (la lecture par l'API s'arrêtait à 1 000 lignes : plafond mensuel sous-estimé).
create or replace function public.pc_cout_mois() returns numeric
language sql stable security invoker set search_path = public as $$
  select coalesce(round((sum(cout_eur) / 0.92)::numeric, 2), 0) from public.wl_couts
  where usage = 'podcast' and created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc';
$$;
-- 3. Coût par modèle sur N jours (régie).
create or replace function public.pc_couts_modeles(p_jours int default 31) returns table (modele text, usd numeric, appels bigint)
language sql stable security invoker set search_path = public as $$
  select coalesce(modele, '?'), round((sum(cout_eur) / 0.92)::numeric, 2), count(*) from public.wl_couts
  where usage = 'podcast' and created_at >= now() - make_interval(days => p_jours) group by 1 order by 2 desc;
$$;
revoke all on function public.pc_cout(bigint, numeric) from public, anon, authenticated;
revoke all on function public.pc_cout_mois() from public, anon, authenticated;
revoke all on function public.pc_couts_modeles(int) from public, anon, authenticated;
grant execute on function public.pc_cout(bigint, numeric) to service_role;
grant execute on function public.pc_cout_mois() to service_role;
grant execute on function public.pc_couts_modeles(int) to service_role;

-- 4. Compteur d'auditeurs : la connexion (hachée) de chaque présence, pour qu'une seule machine ne gonfle pas le compteur.
alter table public.pc_presence add column if not exists ip text;
create or replace function public.pc_auditeurs(p_emission bigint, p_secondes int default 90, p_max_par_ip int default 8) returns int
language sql stable security invoker set search_path = public as $$
  select coalesce(sum(least(n, p_max_par_ip)), 0)::int from (
    select count(*) n from public.pc_presence where emission_id = p_emission and vu_at >= now() - make_interval(secs => p_secondes)
    group by coalesce(ip, pid)) t;
$$;
revoke all on function public.pc_auditeurs(bigint, int, int) from public, anon, authenticated;
grant execute on function public.pc_auditeurs(bigint, int, int) to service_role;

-- 5. Un seul compte Telegram par adresse : l'index sert aussi à retrouver le compte relié.
create index if not exists pc_telegram_email on public.pc_telegram (email);
create index if not exists wl_couts_usage_date on public.wl_couts (usage, created_at);

-- 6. Ménage quotidien, en SQL pur (aucune exécution de fonction) : compteurs de rythme, codes Telegram expirés, présences, vieux journal.
select cron.unschedule(jobid) from cron.job where jobname = 'posthumain-podcast-menage';
select cron.schedule('posthumain-podcast-menage', '41 3 * * *', $$
  delete from public.pc_limites where at < now() - interval '2 days';
  delete from public.pc_telegram_codes where expire < now();
  delete from public.pc_presence where vu_at < now() - interval '1 day';
  delete from public.pc_journal where created_at < now() - interval '120 days';
$$);
