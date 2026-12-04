// Writinglab — une réponse = un mail reçu de l'adresse du contact (ou dans le fil de notre mail), dans la boîte qui lui a écrit, après notre envoi.
// 22/10/2026 : une notification de non-remise (rebond) n'est jamais une réponse : la fiche passe « rebond » (adresse à vérifier), sans pièces.
// 06/11/2026 : plus aucun mail perdu en silence (réponse de Minkyu Shin, 02/11, écartée car sa fiche était archivée) :
//  1. les fiches ouvertes passent d'abord (règles inchangées) ;
//  2. puis les fiches ARCHIVÉES : un mail du contact, ou dans le fil de notre mail, arrivé après l'envoi la ROUVRE (« a répondu ») ;
//  3. un mail qui reste sans fiche mais qui répond à un mail du lab (Message-ID <wl-…@posthumain.com>) ou vient d'un contact connu
//     part en alerte dans le lab (sortie __alerte, routée à part par « Relève — tri », jamais bloquante).
// 18/11/2026 : une réponse arrivée sur une fiche INSÉRÉE (ex. Ramaswamy qui répond au remerciement) partait en alerte « sans fiche » :
//  ces fiches n'étaient pas lues. Elles le sont désormais : le mail est rangé dans la fiche SANS changer son statut ni ses pièces
//  (pas de preuves, pas de reponse_le), et une alerte « réponse après insertion » prévient dans le lab (le chercheur peut contester une citation).
const J = (s, d) => { try { const v = JSON.parse(s); return v == null ? d : v; } catch (e) { return d; } };
const tous = $('Courrier — trier').all().map((i) => i.json).filter((m) => m && m.dest === 'fiche');
const mails = tous.filter((m) => !m.rebond), rebonds = tous.filter((m) => m.rebond);
// 04/12/2026 : réponse automatique (absence, congrès, vacances) : rangée dans la fiche (elle renvoie souvent vers un collègue) mais
// marquée « réponse automatique » (historique, notification), jamais une preuve pour les pièces ; la vraie réponse qui suit est rangée à son tour.
const AUTO_SUJET = /^(r[ée]ponse automatique|automatic reply|auto[- ]?reply|out of (the )?office|absen|abwesenheit|vacation)/i;
const AUTO_TEXTE = /\b(out of (the )?office|away from (the |my )?(office|desk)|on (annual |parental |sick )?(vacation|leave|holiday)|at a conference|limited access to (my )?e-?mail|(will be )?slow to respond|i am currently (away|traveling|travelling|out)|je suis (actuellement )?(absente?|en (cong[ée]s?|d[ée]placement|vacances))|absente? du bureau|de retour le|bin (derzeit )?(nicht im b[üu]ro|abwesend))\b/i;
for (const m of mails) m.auto = m.auto === true || AUTO_SUJET.test(String(m.sujet || '')) || (String(m.texte || '').length < 1500 && AUTO_TEXTE.test(String(m.texte || '').slice(0, 700)));
// 23/10/2026 : « Fiches — en attente » lit les fiches « envoyé », « a répondu » (auxquelles nous avons répondu dans le fil — « suite envoyée » —
// ou marquées traitées APRÈS la dernière réponse du contact : il peut répondre à nouveau) et, depuis le 06/11/2026, « archivé ».
const brut = $input.all().map((i) => i.json);
const lignes = [].concat(...brut.map((x) => (x && Array.isArray(x.results) ? [].concat(...x.results) : [x]))).filter((r) => r && r.fiche_id);
const derniereSuite = (f) => (Array.isArray(f.historique) ? f.historique : J(f.historique, [])).filter((e) => e && (e.e === 'suite envoyée' || e.e === 'réponse marquée traitée')).map((e) => String(e.t || '')).sort().pop() || '';
// 04/12/2026 : TOUTE fiche « a répondu » est lue (pas seulement celles auxquelles on a déjà répondu) : la vraie réponse de Rachel Franz,
// arrivée 3 min après sa réponse d'absence, partait en alerte « sans fiche ». Un nouveau mail s'ajoute à la réponse et la fiche reste verte.
const attend = (f) => f.statut === 'envoyé' || (f.statut === 'a répondu' && !!f.reponse_le);
const valide = (r) => r.contact_email && r.envoye_le;
const ouvertes = lignes.filter((r) => valide(r) && attend(r));
const archivees = lignes.filter((r) => valide(r) && r.statut === 'archivé');
const inserees = lignes.filter((r) => valide(r) && r.statut === 'inséré');
const pris = new Set(), vu = new Set(), out = [];
const dansLeFil = (f, m) => !!(f.message_id && String(m.refs || '').includes(String(f.message_id).trim()));

// Range les mails « neufs » dans la fiche f (réponse cumulée, copies, preuves) ; rouverte = fiche archivée qui revient.
function ranger(f, neufs, rouverte) {
  const email = String(f.contact_email).toLowerCase().trim();
  const lus = new Set(String(f.messages_vus || '').split(',').filter(Boolean));
  const copiesF = J(f.copies, []) || [];
  const hist = J(f.historique, []);
  if (rouverte) hist.push({ t: neufs[0].recu_le, e: 'fiche rouverte : réponse arrivée alors qu’elle était archivée', par: 'courrier' });
  let rep = f.reponse || '';
  for (const m of neufs) { rep += (rep ? '\n\n— — —\n\n' : '') + (m.auto ? '[réponse automatique]\n' : '') + (m.de_email !== email ? '[' + (m.de_nom && m.de_nom !== m.de_email ? m.de_nom + ' · ' : '') + m.de_email + ']\n' : '') + m.texte; lus.add(m.mail_id); pris.add(m.mail_id); hist.push({ t: m.recu_le, e: m.auto ? 'réponse automatique reçue (absence) : « ' + String(m.texte || '').replace(/\s+/g, ' ').trim().slice(0, 200) + ' »' : 'réponse reçue', par: 'courrier' }); }
  const pj = [].concat(...neufs.map((m) => m.pieces || []));
  // personnes en copie : cumulées d'un mail à l'autre (sans le contact), la plus récente garde son nom ; l'expéditeur d'un mail
  // (l'assistante qui répond elle-même) entre aussi dans la liste s'il n'est pas le contact.
  const copies = Array.isArray(copiesF) ? copiesF.filter((c) => c && c.email).slice() : [];
  for (const m of neufs) for (const c of [...(m.copies || []), ...(m.de_email !== email ? [{ email: m.de_email, nom: m.de_nom === m.de_email ? '' : m.de_nom, champ: 'de' }] : [])]) {
    if (!c.email || c.email === email) continue;
    const k = copies.findIndex((x) => x.email === c.email), v = { email: c.email, nom: c.nom || (k >= 0 ? copies[k].nom : '') || '', champ: c.champ, vu_le: m.recu_le };
    if (k >= 0) copies[k] = v; else copies.push(v);
  }
  // une réponse arrivée : un brouillon de relance encore en attente n'a plus lieu d'être
  out.push({ json: { pieces_upload: pj, fiche_id: f.fiche_id, statut: 'a répondu', reponse: rep.slice(0, 40000), reponse_le: neufs[neufs.length - 1].recu_le,
    messages_vus: [...lus].slice(-40).join(','), historique: JSON.stringify(hist.slice(-60)), copies: JSON.stringify(copies.slice(-10)), relance_sujet: '', relance_corps: '', relance_prete_le: '',
    // preuves pour les pièces : en-têtes réels des mails reçus (vérifiés côté Supabase contre le Message-ID de notre envoi)
    // (une réponse automatique n'est jamais une preuve pour les pièces)
    __preuves: neufs.filter((m) => !m.auto).map((m) => ({ de_email: m.de_email, refs: m.refs || '', message_id: m.message_id || '', recu_le: m.recu_le })) } });
}

// 1. Fiches ouvertes (règles inchangées)
for (const f of ouvertes) {
  if (vu.has(f.fiche_id)) continue; vu.add(f.fiche_id);
  const email = String(f.contact_email).toLowerCase().trim();
  const lus = new Set(String(f.messages_vus || '').split(',').filter(Boolean));
  const depuis = f.statut === 'a répondu' ? f.reponse_le : f.envoye_le;
  const apres = (m) => (!f.boite || m.boite === f.boite) && new Date(m.recu_le) > new Date(depuis) && !lus.has(m.mail_id);
  const rb = f.statut === 'envoyé' && rebonds.find((m) => apres(m) && ((m.rebond_dest || []).includes(email) || (f.message_id && (String(m.refs || '').includes(f.message_id) || (m.rebond_ids || []).includes(f.message_id)))));
  if (rb) {
    const hist = J(f.historique, []); lus.add(rb.mail_id); pris.add(rb.mail_id);
    hist.push({ t: rb.recu_le, e: 'mail non remis (rebond) : ' + String(rb.rebond_motif || '').slice(0, 120), par: 'courrier' });
    out.push({ json: { fiche_id: f.fiche_id, statut: 'rebond', rebond: true, rebond_motif: String(rb.rebond_motif || 'adresse refusée').slice(0, 300), rebond_le: rb.recu_le,
      messages_vus: [...lus].slice(-40).join(','), historique: JSON.stringify(hist.slice(-60)), __preuves: [] } });
    continue;
  }
  // 28/10/2026 : une personne que le contact a mise en copie (son assistante…) qui écrit à son tour compte aussi comme une réponse.
  const copiesF = J(f.copies, []) || [];
  const neufs = mails.filter((m) => (m.de_email === email || copiesF.some((c) => c && c.email === m.de_email) || dansLeFil(f, m)) && apres(m))
    .sort((x, y) => String(x.recu_le).localeCompare(String(y.recu_le)));
  if (neufs.length) ranger(f, neufs, false);
}

// 2. Fiches archivées : un mail qui leur revient (contact, copie ou fil de notre mail) les rouvre au lieu d'être perdu.
for (const f of archivees) {
  if (vu.has(f.fiche_id)) continue; vu.add(f.fiche_id);
  const email = String(f.contact_email).toLowerCase().trim();
  const lus = new Set(String(f.messages_vus || '').split(',').filter(Boolean));
  const t0 = Math.max(Date.parse(f.envoye_le) || 0, Date.parse(f.reponse_le) || 0);
  const copiesF = J(f.copies, []) || [];
  const neufs = mails.filter((m) => !pris.has(m.mail_id) && !lus.has(m.mail_id) && (!f.boite || m.boite === f.boite) && Date.parse(m.recu_le) > t0
    && (m.de_email === email || copiesF.some((c) => c && c.email === m.de_email) || dansLeFil(f, m)))
    .sort((x, y) => String(x.recu_le).localeCompare(String(y.recu_le)));
  if (neufs.length) ranger(f, neufs, true);
}

// 2 bis. Fiches insérées : le mail est rangé dans la fiche (texte, copies, historique) sans toucher au statut ni aux pièces, + alerte dans le lab.
const QUI0 = { jonathan: 'Jonathan', valisoa: 'Valisoa' };
for (const f of inserees) {
  if (vu.has(f.fiche_id)) continue; vu.add(f.fiche_id);
  const email = String(f.contact_email).toLowerCase().trim();
  const lus = new Set(String(f.messages_vus || '').split(',').filter(Boolean));
  const t0 = Math.max(Date.parse(f.envoye_le) || 0, Date.parse(f.reponse_le) || 0);
  const copiesF = J(f.copies, []) || [];
  const neufs = mails.filter((m) => !pris.has(m.mail_id) && !lus.has(m.mail_id) && (!f.boite || m.boite === f.boite) && Date.parse(m.recu_le) > t0
    && (m.de_email === email || copiesF.some((c) => c && c.email === m.de_email) || dansLeFil(f, m)))
    .sort((x, y) => String(x.recu_le).localeCompare(String(y.recu_le)));
  if (!neufs.length) continue;
  const hist = J(f.historique, []);
  let rep = f.reponse || '';
  for (const m of neufs) { rep += (rep ? '\n\n— — —\n\n' : '') + '[après insertion · ' + m.recu_le + (m.de_email !== email ? ' · ' + m.de_email : '') + ']\n' + m.texte; lus.add(m.mail_id); pris.add(m.mail_id); hist.push({ t: m.recu_le, e: 'réponse reçue après insertion (statut inchangé)', par: 'courrier' }); }
  const copies = Array.isArray(copiesF) ? copiesF.filter((c) => c && c.email).slice() : [];
  for (const m of neufs) for (const c of [...(m.copies || []), ...(m.de_email !== email ? [{ email: m.de_email, nom: m.de_nom === m.de_email ? '' : m.de_nom, champ: 'de' }] : [])]) {
    if (!c.email || c.email === email) continue;
    const k = copies.findIndex((x) => x.email === c.email), v = { email: c.email, nom: c.nom || (k >= 0 ? copies[k].nom : '') || '', champ: c.champ, vu_le: m.recu_le };
    if (k >= 0) copies[k] = v; else copies.push(v);
  }
  out.push({ json: { pieces_upload: [].concat(...neufs.map((m) => m.pieces || [])), fiche_id: f.fiche_id, reponse: rep.slice(0, 40000),
    messages_vus: [...lus].slice(-40).join(','), historique: JSON.stringify(hist.slice(-60)), copies: JSON.stringify(copies.slice(-10)), __preuves: [] } });
  const m = neufs[neufs.length - 1];
  out.push({ json: { __alerte: true, cle: 'releve-apres-insertion:' + m.mail_id, titre: 'réponse après insertion',
    texte: 'Nouveau mail de ' + (m.de_nom && m.de_nom !== m.de_email ? m.de_nom + ' <' + m.de_email + '>' : m.de_email) + ' dans la boîte de ' + (QUI0[m.boite] || m.boite)
      + ', sur la fiche « ' + String(f.article_titre || '').slice(0, 100) + ' » déjà insérée — « ' + String(m.sujet || '').slice(0, 140) + ' » (' + m.recu_le + '). '
      + 'Rangé dans la fiche, statut inchangé. À lire : s’il conteste une citation, corriger l’article. Début : « ' + String(m.texte || '').split(/\n_{5,}|\nFrom: |\nDe : /)[0].replace(/\s+/g, ' ').trim().slice(0, 200) + ' »' } });
}

// 3. Mails restés sans fiche : alerte dans le lab s'ils ressemblent à une réponse d'interview (jamais d'écart silencieux).
const contacts = new Set(lignes.map((r) => String(r.contact_email || '').toLowerCase().trim()).filter(Boolean));
const QUI = { jonathan: 'Jonathan', valisoa: 'Valisoa' };
for (const m of mails) {
  if (pris.has(m.mail_id)) continue;
  const filLab = /<wl-[^>\s]+@posthumain\.com>/i.test(String(m.refs || ''));
  if (!filLab && !contacts.has(m.de_email)) continue;
  out.push({ json: { __alerte: true, cle: 'releve-sans-fiche:' + m.mail_id, titre: 'réponse sans fiche',
    texte: 'Mail reçu dans la boîte de ' + (QUI[m.boite] || m.boite) + ' sans fiche ouverte pour le ranger : ' + (m.de_nom && m.de_nom !== m.de_email ? m.de_nom + ' <' + m.de_email + '>' : m.de_email)
      + ' — « ' + String(m.sujet || '').slice(0, 140) + ' » (' + m.recu_le + '). '
      + (filLab ? 'Il répond à un mail envoyé par le lab : la fiche a peut-être été supprimée ou rédigée depuis une autre boîte.' : 'L’expéditeur est un contact connu, hors du fil de nos mails.')
      + ' Il est dans la boîte mail ; collez-le dans sa fiche (« Réponse reçue ailleurs »).' } });
}
return out;
