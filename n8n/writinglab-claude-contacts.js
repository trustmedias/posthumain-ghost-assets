// Writinglab — vivier de chercheurs (11/12/2026, plainte de la journaliste : « le lab trouve peu de chercheurs », ex. l'enquête
// premium sur la télépathie et la puce de Musk). Nœud « Claude — contacts (vivier) » du workflow « Posthumain — Writinglab (la
// rédaction) », placé juste après « Claude — préparer » : source ici, à recopier dans le nœud si elle change.
// Avant : 2 à 5 noms, surtout les auteurs des travaux cités, 5 recherches web, et chaque relance redonnait les mêmes personnes
// (la page n'en gardait que 3). Maintenant : un vivier de 6 à 8 personnes en trois cercles, 8 recherches, et les personnes déjà
// proposées ou contactées pour l'article (liste « exclure » envoyée par la page) sont écartées : « 🔎 Chercher d'autres chercheurs »
// apporte du neuf.
// Même jour (la journaliste : « il propose trop souvent les mêmes personnes ; à force elles vont se dire qu'elles ne travaillent pas pour
// nous ») : la page envoie aussi « deja », les personnes déjà sollicitées pour d'AUTRES articles. Elles ne reviennent plus dans
// « contacts » ; seules celles qui travaillent précisément sur le sujet de l'article sont signalées à part (« deja_interroges », 2 au
// plus), et la page les montre sous « 💡 Déjà interrogés pour d'autres articles ». Ne bloque jamais : hors mode « contacts », ou si la demande n'a pas la forme attendue, rien ne change.
// 15/12/2026 (Jonathan) : le premier mail s'ouvre sur le travail de la personne : « pourquoi » donne donc d'abord ce travail précis.
const j = $json || {};
if (!j.ok || j.mode !== 'contacts' || !j.body || !Array.isArray(j.body.messages) || !j.body.messages[0]) return [{ json: j }];
const avant = String(j.body.messages[0].content || '');
const cut = avant.indexOf('\n\nTrouve 2 à 5 personnes');
if (cut < 0) return [{ json: j }];
let p = {}; try { p = $('Accès').first().json.p || {}; } catch (e) { p = {}; }
const clip = (s, n) => String(s == null ? '' : s).slice(0, n);
const m = avant.match(/N’invente ni ne devine jamais une adresse\. ([\s\S]*?)\nJSON :/);
const uneAdresse = m ? m[1] : '';
const exclure = (Array.isArray(p.exclure) ? p.exclure : []).map((x) => clip(x, 160).trim()).filter(Boolean).slice(0, 60);
const deja = (Array.isArray(p.deja) ? p.deja : []).map((x) => clip(x, 220).trim()).filter(Boolean).slice(0, 60);
const user = avant.slice(0, cut)
  + (exclure.length ? '\n\nDÉJÀ PROPOSÉES OU CONTACTÉES POUR CET ARTICLE (ne les redonne pas, même sous une autre adresse) :\n- ' + exclure.join('\n- ') : '')
  + (deja.length ? '\n\nDÉJÀ SOLLICITÉES PAR LA RÉDACTION POUR D’AUTRES ARTICLES :\n- ' + deja.join('\n- ')
    + '\nUn chercheur sollicité trop souvent par le même média finit par ne plus répondre : ne mets aucune de ces personnes dans « contacts », cherche d’autres spécialistes. '
    + 'Seule exception : si l’une d’elles travaille précisément sur le sujet de CET article (pas seulement dans le même grand domaine) et y apporterait ce que personne d’autre n’apporterait, signale-la à part dans « deja_interroges » (2 au plus), avec la raison. Dans le doute, ne la signale pas.' : '')
  + '\n\nConstitue un vivier de 6 à 8 personnes que la journaliste pourrait interroger pour cet article. Un sujet très couvert a forcément beaucoup de spécialistes : ne t’arrête pas aux noms cités dans l’article. Cherche dans trois cercles :\n'
  + '1. les auteurs des études ou travaux cités (auteur principal ou correspondant) ;\n'
  + '2. les chercheurs qui publient sur CE sujet précis sans être cités : autres équipes et laboratoires du domaine dans le monde, auteurs d’articles scientifiques récents (PubMed, Google Scholar, arXiv, revues), chercheurs interrogés par d’autres médias sur ce sujet, équipes concurrentes ou partenaires académiques des entreprises dont parle l’article ;\n'
  + '3. des voix indépendantes, francophones quand c’est possible (France, Suisse, Belgique, Québec) : universitaires, cliniciens, éthiciens ou spécialistes reconnus qui n’ont pas participé aux travaux.\n'
  + 'Préfère les chercheurs et universitaires, qui répondent aux journalistes, aux porte-parole d’entreprise, qui répondent rarement. Varie les institutions. '
  + 'Vérifie avec la recherche web qui ils sont et leur poste actuel. Classe-les du plus pertinent au moins pertinent ; dans « pourquoi », dis d’abord sur quoi elle ou il travaille PRÉCISÉMENT (étude, projet ou résultat que tu as vu pendant la recherche, jamais supposé), puis ce qu’elle ou il peut apporter à l’article, en 350 caractères au plus : le mail d’interview s’ouvrira sur ce travail.\n'
  + 'Adresse e-mail : seulement une adresse PROFESSIONNELLE publiée officiellement (page de l’université ou du labo, article scientifique « corresponding author »), avec l’URL où elle figure ; '
  + 'sinon laisse "" et indique dans "ou_trouver" comment la joindre (formulaire, service presse, page du labo…) : une personne pertinente sans adresse publiée reste dans la liste. N’invente ni ne devine jamais une adresse. ' + uneAdresse
  + '\nJSON : {"contacts":[{"nom":"…","role":"…","institution":"…","pourquoi":"son travail précis, puis ce qu’elle ou il peut apporter","email":"…","source_email":"url ou chaîne vide","profil_url":"page officielle de la personne ou chaîne vide","ou_trouver":"…","langue":"fr ou en"}]' + (deja.length ? ',"deja_interroges":[{"nom":"…","pourquoi":"ce qu’elle ou il apporterait à cet article précis"}]' : '') + '}'
  + '\n\nRéponds UNIQUEMENT avec le JSON demandé, sans texte autour.';
const body = Object.assign({}, j.body, { max_tokens: Math.max(Number(j.body.max_tokens) || 0, 6000), messages: [{ role: 'user', content: user }],
  tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 8 }] });
return [{ json: Object.assign({}, j, { body }) }];
