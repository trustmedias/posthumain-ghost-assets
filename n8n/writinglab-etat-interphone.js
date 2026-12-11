// Writinglab — Interphone dans l'état de secours (11/12/2026). Nœud « État — interphone » du workflow « Posthumain — Writinglab (la
// rédaction) », placé juste après « État — assembler » : il ajoute aux messages ce que wl-etat (etat.ts) envoie depuis le 11/12/2026
// (« maj », citation, réactions) et retire les messages retirés par leur auteur, pour que la branche n8n reste identique à wl-etat.
// Source ici, à recopier dans le nœud si elle change. Ne bloque jamais : en cas de doute, l'état passe tel quel.
const e = $json || {};
try {
  const brutes = {}; for (const i of $('Messages — récents').all()) { const m = i.json; if (m && m.id != null) brutes[String(m.id)] = m; }
  const reactionsDe = (v) => { let o = v; if (typeof o === 'string') { try { o = JSON.parse(o); } catch (x) { o = null; } } const r = {}; if (o && typeof o === 'object' && !Array.isArray(o)) for (const [k, em] of Object.entries(o)) if (typeof em === 'string' && em) r[k] = em; return r; };
  if (Array.isArray(e.messages)) e.messages = e.messages.filter((m) => !(brutes[String(m.id)] || {}).supprime_le).map((m) => {
    const b = brutes[String(m.id)] || {};
    return Object.assign({}, m, { maj: b.updatedAt || b.createdAt || m.le, cite: b.reply_to_id ? { id: b.reply_to_id, nom: b.reply_nom || '', extrait: b.reply_extrait || '' } : null, reactions: reactionsDe(b.reactions) });
  });
} catch (x) { /* état transmis tel quel */ }
return [{ json: e }];
