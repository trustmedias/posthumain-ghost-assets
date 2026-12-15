-- Writinglab (15/12/2026) : la personne a-t-elle vraiment répondu aux questions ? (supabase/functions/_shared/reponse.ts)
-- reponse_tri : repondu | a_verifier | pas_de_reponse (null = pas encore classée) ; reponse_tri_par : « regle » ou l'identifiant du membre qui a tranché.
alter table public.wl_fiches add column if not exists reponse_tri text;
alter table public.wl_fiches add column if not exists reponse_tri_par text;
