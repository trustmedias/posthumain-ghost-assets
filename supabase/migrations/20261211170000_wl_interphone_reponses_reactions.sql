-- Writinglab, Interphone (11/12/2026, demande de Jonathan : « hyper lent, ça saute, on ne peut ni répondre ni réagir »).
-- Sur le modèle de la messagerie d'Unlinkit : citation, réactions et suppression sont SUR LA LIGNE du message (aucune table de plus).
--   reply_to_id / reply_nom / reply_extrait : message cité, auteur et extrait (140 caractères), recopiés par le serveur (wl-interphone)
--   reactions : { "<membre>": "<emoji>" }, une réaction par membre, écrite seulement par wl_message_reagir()
--   supprime_le : message retiré par son auteur (texte et fichier effacés, la ligne reste pour que les autres pages le retirent aussi)
-- Seule la fonction wl-interphone (clé service) écrit ces colonnes ; la table reste fermée au navigateur (RLS sans policy).
alter table public.wl_messages add column if not exists reply_to_id bigint;
alter table public.wl_messages add column if not exists reply_nom text;
alter table public.wl_messages add column if not exists reply_extrait text;
alter table public.wl_messages add column if not exists reactions jsonb not null default '{}'::jsonb;
alter table public.wl_messages add column if not exists supprime_le timestamptz;
create index if not exists wl_messages_updated_at_idx on public.wl_messages (updated_at);

-- Pose, change ou retire (emoji nul ou identique) la réaction d'un membre. Ligne verrouillée : deux réactions simultanées ne
-- s'écrasent pas. Rend les réactions du message.
create or replace function public.wl_message_reagir(p_id bigint, p_membre text, p_emoji text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare r jsonb;
begin
  if coalesce(p_membre, '') = '' then raise exception 'membre_requis'; end if;
  if p_emoji is not null and p_emoji not in ('👍', '❤️', '😂', '😮', '🙏', '✅') then raise exception 'emoji_refuse'; end if;
  select reactions into r from public.wl_messages where id = p_id and supprime_le is null for update;
  if not found then raise exception 'message_introuvable'; end if;
  r := coalesce(r, '{}'::jsonb);
  if p_emoji is null or r ->> p_membre = p_emoji then r := r - p_membre; else r := r || jsonb_build_object(p_membre, p_emoji); end if;
  update public.wl_messages set reactions = r where id = p_id;
  return r;
end $$;
revoke all on function public.wl_message_reagir(bigint, text, text) from public, anon, authenticated;
