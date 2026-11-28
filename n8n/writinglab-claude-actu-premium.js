// Writinglab — actu premium : où vont les réponses de la personne interviewée (28/11/2026, consigne de Jonathan).
// Nœud « Claude — actu premium » du workflow « Posthumain — Writinglab (la rédaction) », placé juste après « Claude — canal ».
// Dans une ACTU PREMIUM, ce que la personne a répondu fait partie de ce que l'abonnement débloque : tous les extraits s'insèrent APRÈS
// le paywall, dans « La stratégie Posthumain ». Avant le paywall : au plus UN rappel qu'elle a répondu, sans la citer (de préférence
// peu avant le paywall, là où le lecteur est le plus engagé), qui nomme souvent la section.
// La mention du début d'article (mode « chapo ») nomme elle aussi la section : dès les premières lignes, le lecteur apprend que les
// réponses de l'expert se lisent dans « La stratégie Posthumain ». On ne nomme la section que si l'article a bien ce titre.
// Enquêtes premium et articles gratuits : rien ne change. Jamais bloquant : au moindre doute, la demande part comme avant.
const it = $input.first().json;
try {
  if (!it || !it.ok || !['citation', 'chapo'].includes(it.mode) || !it.body || !Array.isArray(it.body.messages)) return [{ json: it }];
  let post = null; try { const g = $('Ghost — article').first().json; post = g && Array.isArray(g.posts) ? g.posts[0] : null; } catch (e) { post = null; }
  const actu = !!(post && Array.isArray(post.tags) && post.tags.some((t) => t && (t.slug === 'actu-premium' || t.name === 'actu-premium')));
  if (!actu) return [{ json: it }];
  let kids = []; try { const lx = JSON.parse(post.lexical || '{}'); kids = (lx.root && Array.isArray(lx.root.children)) ? lx.root.children : []; } catch (e) { kids = []; }
  const pur = (n) => n && n.type === 'paragraph' && (n.children || []).length && (n.children || []).every((c) => ['text', 'extended-text', 'link', 'linebreak'].includes(c.type));
  const txt = (n) => n ? (typeof n.text === 'string' ? n.text : '') + (Array.isArray(n.children) ? n.children.map(txt).join('') : '') : '';
  const paywall = kids.findIndex((n) => n && n.type === 'paywall');
  // Pas de paywall, ou aucun paragraphe simple après lui : la règle ne s'applique pas (on ne laisse jamais la journaliste sans proposition).
  if (paywall < 0 || !kids.some((n, k) => k > paywall && pur(n))) return [{ json: it }];
  // La section n'est nommée que si l'article a bien un titre « La stratégie Posthumain » (titre Lexical ou carte HTML) : on n'envoie
  // jamais le lecteur vers une section qui n'existe pas.
  const section = kids.some((n) => n && /strat[ée]gie\s+posthumain/i.test(/heading/.test(n.type || '') ? txt(n) : n.type === 'html' ? String(n.html || '') : ''));
  const msg = it.body.messages[0], u = String(msg.content || ''), k = u.lastIndexOf('JSON :');
  const poser = (regle) => { msg.content = k > 0 ? u.slice(0, k) + regle + u.slice(k) : u + regle; if (it.ctx && typeof it.ctx === 'object') it.ctx.actu_premium = true; };
  if (it.mode === 'chapo') {
    // Début d'article : la mention des experts dit aussi OÙ se lisent leurs réponses. C'est une information, pas une publicité.
    if (!section) return [{ json: it }];
    poser('\nACTU PREMIUM, METTRE EN AVANT « La stratégie Posthumain » : dans cet article, les réponses de ces experts ne se lisent qu’après le paywall, dans la section « La stratégie Posthumain », en fin d’article. '
      + 'Chaque proposition dit donc deux choses : que Posthumain les a interrogés, et que leurs réponses se lisent dans « La stratégie Posthumain » (nomme la section telle quelle, entre guillemets français). '
      + 'Le lecteur doit comprendre dès le début que cette section est l’endroit de l’article où se trouve ce qui a le plus de valeur. '
      + 'Reste sobre : une information sur l’article, pas une publicité (aucun appel à s’abonner, aucun superlatif), et rien qui cite ou résume leurs réponses.\n');
    return [{ json: it }];
  }
  // Le rappel nomme SOUVENT la section (2 articles sur 3, tirage stable par article) : à force de lire que les réponses des experts
  // sont dans « La stratégie Posthumain », le lecteur associe cette section à ce qui a le plus de valeur, même sans interview.
  // Pas à chaque fois, pour que la formule ne devienne pas mécanique.
  let h = 0; for (const c of String(post.id || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const ou = section && h % 3 !== 0 ? ', dans la section « La stratégie Posthumain » (nomme-la telle quelle, entre guillemets français)' : ' (cette fois sans nommer la section)';
  const regle = '\nACTU PREMIUM, CE QUE L’ABONNEMENT DÉBLOQUE (cette règle prime sur « répartis dans l’article ») : dans cet article, ce que la personne interviewée a répondu fait partie de ce qui est réservé aux abonnés. '
    + 'Le paywall est le bloc ' + paywall + '. TOUS les extraits (toute phrase qui cite ou rapporte sa réponse) s’insèrent donc APRÈS le paywall : après un bloc [Pn] dont n est supérieur à ' + paywall + (section ? ', dans la section « La stratégie Posthumain »' : '') + ', où ils doivent apporter une vraie valeur (éclairage, chiffre, nuance, conseil concret). Répartis-les dans cette partie. '
    + 'AVANT le paywall, tu peux proposer AU PLUS UN rappel : un court paragraphe (1 ou 2 phrases) qui dit que Posthumain a interrogé cette personne (nom et fonction en bref) et que sa réponse se lit plus bas' + ou + ', SANS la citer ni la résumer : ni guillemets, ni chiffre, ni conclusion tirés de sa réponse. '
    + 'Place ce rappel là où le lecteur est le plus engagé : de préférence après l’un des derniers paragraphes [Pn] qui précèdent le paywall (jamais juste avant lui), sinon vers le milieu de l’article. Le lecteur comprend ainsi, au moment où l’article se ferme, qu’une réponse l’attend derrière. '
    + 'Si l’article évoque déjà cette interview à deux endroits avant le paywall, ne propose pas de rappel. Pour le rappel : "encart": false et "note": "rappel avant le paywall". '
    + 'La présentation complète de la personne (nom, fonction, institution) et la mention du canal restent à sa première citation, après le paywall.\n';
  poser(regle);
} catch (e) { /* jamais bloquant */ }
return [{ json: it }];
