// Writinglab — actu premium : où vont les réponses de la personne interviewée (28/11/2026, consigne de Jonathan).
// Nœud « Claude — actu premium » du workflow « Posthumain — Writinglab (la rédaction) », placé juste après « Claude — canal ».
// Dans une ACTU PREMIUM, ce que la personne a répondu fait partie de ce que l'abonnement débloque : tous les extraits s'insèrent APRÈS
// le paywall, dans « La stratégie Posthumain ». Avant le paywall : au plus UN rappel qu'elle a répondu, sans la citer (de préférence
// peu avant le paywall, là où le lecteur est le plus engagé). La mention du début d'article (mode « chapo ») ne change pas.
// Enquêtes premium et articles gratuits : rien ne change. Jamais bloquant : au moindre doute, la demande part comme avant.
const it = $input.first().json;
try {
  if (!it || !it.ok || it.mode !== 'citation' || !it.body || !Array.isArray(it.body.messages)) return [{ json: it }];
  let post = null; try { const g = $('Ghost — article').first().json; post = g && Array.isArray(g.posts) ? g.posts[0] : null; } catch (e) { post = null; }
  const actu = !!(post && Array.isArray(post.tags) && post.tags.some((t) => t && (t.slug === 'actu-premium' || t.name === 'actu-premium')));
  if (!actu) return [{ json: it }];
  let kids = []; try { const lx = JSON.parse(post.lexical || '{}'); kids = (lx.root && Array.isArray(lx.root.children)) ? lx.root.children : []; } catch (e) { kids = []; }
  const pur = (n) => n && n.type === 'paragraph' && (n.children || []).length && (n.children || []).every((c) => ['text', 'extended-text', 'link', 'linebreak'].includes(c.type));
  const paywall = kids.findIndex((n) => n && n.type === 'paywall');
  // Pas de paywall, ou aucun paragraphe simple après lui : la règle ne s'applique pas (on ne laisse jamais la journaliste sans proposition).
  if (paywall < 0 || !kids.some((n, k) => k > paywall && pur(n))) return [{ json: it }];
  const msg = it.body.messages[0], u = String(msg.content || ''), k = u.lastIndexOf('JSON :');
  const regle = '\nACTU PREMIUM, CE QUE L’ABONNEMENT DÉBLOQUE (cette règle prime sur « répartis dans l’article ») : dans cet article, ce que la personne interviewée a répondu fait partie de ce qui est réservé aux abonnés. '
    + 'Le paywall est le bloc ' + paywall + '. TOUS les extraits (toute phrase qui cite ou rapporte sa réponse) s’insèrent donc APRÈS le paywall : après un bloc [Pn] dont n est supérieur à ' + paywall + ', dans la section « La stratégie Posthumain », où ils doivent apporter une vraie valeur (éclairage, chiffre, nuance, conseil concret). Répartis-les dans cette partie. '
    + 'AVANT le paywall, tu peux proposer AU PLUS UN rappel : un court paragraphe (1 ou 2 phrases) qui dit que Posthumain a interrogé cette personne (nom et fonction en bref) et que sa réponse se lit plus bas, SANS la citer ni la résumer : ni guillemets, ni chiffre, ni conclusion tirés de sa réponse. '
    + 'Place ce rappel là où le lecteur est le plus engagé : de préférence après l’un des derniers paragraphes [Pn] qui précèdent le paywall (jamais juste avant lui), sinon vers le milieu de l’article. Le lecteur comprend ainsi, au moment où l’article se ferme, qu’une réponse l’attend derrière. '
    + 'Si l’article évoque déjà cette interview à deux endroits avant le paywall, ne propose pas de rappel. Pour le rappel : "encart": false et "note": "rappel avant le paywall". '
    + 'La présentation complète de la personne (nom, fonction, institution) et la mention du canal restent à sa première citation, après le paywall.\n';
  msg.content = k > 0 ? u.slice(0, k) + regle + u.slice(k) : u + regle;
  if (it.ctx && typeof it.ctx === 'object') it.ctx.actu_premium = true;
} catch (e) { /* jamais bloquant */ }
return [{ json: it }];
