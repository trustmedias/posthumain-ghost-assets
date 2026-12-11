-- Writinglab, articles animés : deux niveaux (11/12/2026). leger = aperçu (premier jet), riche = après « Augmenter ».
alter table public.wl_motion add column if not exists niveau text not null default 'leger';
comment on column public.wl_motion.niveau is 'leger = aperçu (premier jet) ; riche = après « Augmenter » ; attente_riche = « Augmenter » en cours';
update public.wl_motion set niveau = 'riche' where sur_mesure;
