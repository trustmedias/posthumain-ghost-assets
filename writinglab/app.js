/* WRITINGLAB — la rédaction de Posthumain, vue de haut (20/10/2026, demande de Jonathan).
   Même principe que le Videolab (un bureau où chaque agent IA est un employé, ses fiches flottent au-dessus de sa tête),
   mais un outil à part : il ne touche à rien du Videolab.
   Servi par le webhook n8n « Posthumain — Writinglab (la rédaction) » après vérification du compte membre Ghost.
   Toutes les actions passent par ce seul webhook (champ « mode »). Aucun secret ici.
   Employés : la journaliste, l'Assistant (questions, contacts), la Secrétaire (mails relus et validés avant envoi),
   le Courrier (suivi des réponses), le Marbre (les brouillons Ghost) et le bureau du rédacteur en chef. */
(function () {
  'use strict';
  var TZ = 'Europe/Zurich';
  // Briques communes avec le Videolab (shared/lab-core.js, envoyé par le webhook avec cette application) : échappement, liens sûrs,
  // jeton Ghost, appels Supabase, boutons occupés, confirmations, toasts, mode clair/sombre, défilement, porte de couloir.
  var PHL = window.PHLab;
  if (!PHL || !PHL.core) { window.WRITINGLAB_START = function (o) { if (window.WL_LOADER) window.WL_LOADER.fin(); o.root.innerHTML = '<div class="wl-boot"><b>WRITINGLAB</b><div>⚠️ Module partagé introuvable. Rechargez la page dans un instant.</div></div>'; }; return; }

  // ---------- outils ----------
  var esc = PHL.esc;
  function nl(s) { return esc(s).replace(/\n/g, '<br>'); }
  // Liens venus de l'extérieur (sources trouvées par l'IA sur le web) : seulement http(s), jamais « javascript: ».
  var url = PHL.url;
  function pl(n) { return n > 1 ? 's' : ''; }
  var fTime = new Intl.DateTimeFormat('fr-CH', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
  var fDay = new Intl.DateTimeFormat('fr-CH', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' });
  function hm(d) { return fTime.format(new Date(d)); }
  function day(d) { return fDay.format(new Date(d)); }
  function when(d) {
    if (!d) return '';
    var t = new Date(d).getTime(), s = Math.round((Date.now() - t) / 1000);
    if (isNaN(t)) return '';
    if (s < 0) return day(d) + ' ' + hm(d);
    if (s < 60) return 'à l’instant';
    if (s < 3600) return 'il y a ' + Math.round(s / 60) + ' min';
    if (s < 86400) return 'il y a ' + Math.round(s / 3600) + ' h';
    if (s < 7 * 86400) return 'il y a ' + Math.round(s / 86400) + ' j';
    return day(d);
  }
  var LS = {
    get: function (k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { if (v == null) window.localStorage.removeItem(k); else window.localStorage.setItem(k, v); } catch (e) { /* stockage indisponible */ } }
  };
  function uid() { return Math.random().toString(36).slice(2, 9); }

  // ---------- état ----------
  var S = {
    data: null, call: null, root: null, portee: LS.get('wl-portee') || '', tab: LS.get('wl-tab') || 'bureau', art: LS.get('wl-article') || '',
    busy: {}, last: 0, panel: null,
    contact: null, contacts: null, qs: [], angle: '', echeance: '', consigneSec: '', reformule: null,
    libre: { nom: '', email: '', role: '', institution: '', langue: 'fr', consigne: '', echeance: '' },
    doc: null, cit: null, colle: false
  };

  function D() { return S.data || { me: {}, equipe: [], articles: [], fiches: [], messages: [], courrier: [], campagnes: [], prospects: [] }; }
  function prospect(id) { return (D().prospects || []).filter(function (x) { return x.prospect_id === id; })[0] || null; }
  function campagne(id) { return (D().campagnes || []).filter(function (x) { return x.campagne_id === id; })[0] || null; }
  function mails(boite, tous) { return (D().courrier || []).filter(function (m) { return m.boite === boite && (tous || m.statut !== 'répondu'); }); }
  function mail(id) { return (D().courrier || []).filter(function (m) { return m.mail_id === id; })[0] || null; }
  var JULIEN = { sc: { boite: 'subs', nom: 'Julien · Service client', adr: 'subs@posthumain.com', emoji: '🎧' }, mk: { boite: 'redaction', nom: 'Julien · Marketing', adr: 'redaction@posthumain.com', emoji: '📣' } };
  // Boîtes mail ajoutées depuis le lab (23/10/2026, table wl_boites) : leur courrier (boite « x-… ») va au bureau de leur rôle (mk / sc).
  function boitesLab() { return D().boites || []; }
  function boiteLab(id) { return boitesLab().filter(function (b) { return b.id === id; })[0] || null; }
  function bureauDe(boite) { if (boite === 'subs') return 'sc'; if (boite === 'redaction') return 'mk'; var b = boiteLab(boite); return b && (b.role === 'mk' || b.role === 'sc') ? b.role : null; }
  function mailsBureau(k, tous) { return (D().courrier || []).filter(function (m) { return bureauDe(m.boite) === k && (tous || m.statut !== 'répondu'); }); }
  function adressesBureau(k) { return [JULIEN[k].adr].concat(boitesLab().filter(function (b) { return b.role === k && b.actif !== false; }).map(function (b) { return b.adresse; })); }
  // Articles du plus récent (dernière modification dans Ghost) au plus ancien : en haut du Marbre, à gauche dans l'onglet Articles.
  function artsRecents() { return D().articles.slice().sort(function (x, y) { return String(y.maj || '').localeCompare(String(x.maj || '')); }); }
  // Enquêtes premium (brouillons payants) sans aucune fiche de contact : la rédaction doit lancer les interviews.
  function premium(a) { return ['paid', 'tiers', 'members'].indexOf(String(a.visibilite || '')) >= 0; }
  function aInterviewer() { return artsRecents().filter(function (a) { return premium(a) && !D().fiches.some(function (f) { return f.article_id === a.id; }); }); }
  function art(id) { return D().articles.filter(function (a) { return a.id === id; })[0] || null; }
  function fiche(id) { return D().fiches.filter(function (f) { return f.fiche_id === id; })[0] || null; }
  // Portée (rédacteur en chef) : « Mes fiches » ou « Toute la rédaction ». Valisoa ne reçoit de toute façon que les siennes.
  function portee() { return S.portee || (D().me.chef ? 'tous' : 'moi'); }
  function vues() { var me = D().me; return D().fiches.filter(function (f) { return portee() !== 'moi' || f.redacteur === me.id; }); }
  // Lecture pour tous, actions pour le propriétaire de la fiche (ou le rédacteur en chef) : le serveur applique la même règle.
  function peut(f) { var me = D().me; return !!(me.chef || (f && f.redacteur === me.id)); }
  function lectureSeule(qui) { return '<div class="box" style="margin:10px 0;border-color:rgba(120,170,255,.35)">👁️ Lecture seule' + (qui ? ' : ' + esc(qui) : '') + '. Vous pouvez tout consulter ; seules les actions vous sont réservées selon votre rôle.</div>'; }
  function by(st) { return vues().filter(function (f) { return f.statut === st; }); }
  // Origine d'une fiche : préparation express, Assistant (questions choisies) ou message direct à la Secrétaire.
  function origine(f) {
    if ((f.historique || []).some(function (e) { return /^préparé en express/.test(String(e.e || '')); })) return ['⚡', 'Express'];
    return f.questions && f.questions.length ? ['🧠', 'Assistant'] : ['✍️', 'Message direct'];
  }
  function qui(f) { return f.redacteur === D().me.id ? 'vous' : membre(f.redacteur).nom; }
  // Questions telles qu'elles partent dans le mail (lignes numérotées « 1. … ») : traduites si le chercheur ne parle pas français.
  function questionsEnvoyees(f) {
    var out = [], n = 1;
    String(f.mail_corps || '').split('\n').forEach(function (l) { var m = l.match(/^\s*(\d{1,2})[.)]\s+(.+)$/); if (m && Number(m[1]) === n) { out.push(m[2].trim()); n++; } });
    return out;
  }
  // Dossiers : les fiches regroupées par article, du plus récemment touché au plus ancien.
  function dossiers(list) {
    var m = {}, ordre = [];
    list.forEach(function (f) { var k = f.article_id || '—'; if (!m[k]) { m[k] = { id: f.article_id || '', titre: f.article_titre || 'Sans article', fiches: [], maj: '' }; ordre.push(k); } m[k].fiches.push(f); if (String(f.maj) > m[k].maj) m[k].maj = String(f.maj); });
    return ordre.map(function (k) { return m[k]; }).sort(function (a, b) { return b.maj.localeCompare(a.maj); });
  }
  function avancement(fs) {
    var c = function (st) { return fs.filter(function (f) { return f.statut === st; }).length; };
    return '<span class="av"><b class="' + (c('brouillon') ? 'a' : '') + '">🟠 ' + c('brouillon') + ' à valider</b><b>📨 ' + c('envoyé') + ' envoyé' + pl(c('envoyé')) + '</b><b class="' + (c('a répondu') ? 'g' : '') + '">📬 ' + c('a répondu') + ' réponse' + pl(c('a répondu')) + '</b><b>✅ ' + c('inséré') + ' cité' + pl(c('inséré')) + '</b>' + (c('rebond') ? '<b class="r">✉️ ' + c('rebond') + ' adresse' + pl(c('rebond')) + ' invalide' + pl(c('rebond')) + '</b>' : '') + '</span>';
  }
  function origines(fs) {
    var x = fs.filter(function (f) { return origine(f)[1] === 'Express'; }).length, a = fs.length - x;
    return [x ? x + ' ⚡ express' : '', a ? a + ' 🧠 assistant / direct' : ''].filter(Boolean).join(' · ');
  }
  function porteeHTML() {
    var moi = portee() === 'moi';
    return '<div class="row" style="gap:6px;margin:4px 0 10px"><span class="chip' + (moi ? ' art' : '') + '" data-act="portee" data-id="moi">👤 Mes fiches</span><span class="chip' + (moi ? '' : ' art') + '" data-act="portee" data-id="tous">👥 Toute la rédaction</span></div>';
  }
  function relancable(f) { var base = f.attente ? f.attente.le : f.envoye_le; return f.statut === 'envoyé' && !!base && Date.now() - new Date(base).getTime() > 3 * 864e5; }
  // Équipe (23/10/2026) : un membre désactivé garde son nom dans l'historique, suivi de « (inactif) ».
  function membre(id) { var w = (D().equipe || []).filter(function (x) { return x.id === id; })[0]; if (!w) return { nom: id || '?' }; return w.actif === false ? Object.assign({}, w, { nom: w.nom + ' (inactif)' }) : w; }
  var STATUTS = { 'brouillon': ['🟠', 'à valider', 'a'], 'envoyé': ['📨', 'envoyé', 'b'], 'a répondu': ['📬', 'a répondu', 'g'], 'inséré': ['✅', 'cité dans l’article', 'g'], 'rebond': ['✉️', 'adresse invalide', 'r'], 'envoi_en_cours': ['⏳', 'envoi en cours…', 'a'], 'en_file': ['⏳', 'en file d’envoi', 'a'], 'relance_en_cours': ['⏳', 'relance en cours…', 'b'], 'archivé': ['🗄️', 'archivé', ''] };
  // Relances : quand un chercheur ne répond pas, les coulisses préparent une relance (dans le même fil) à valider ici.
  // Rebond : le serveur du chercheur a refusé le mail (adresse invalide) → la fiche passe en « adresse invalide ».
  function estRebond(f) { return !!f && (f.statut === 'rebond' || !!f.rebond); }
  function relancePrete(f) {
    return !!(f && String(f.relance_corps || '').trim() && f.statut === 'envoyé' && !estRebond(f) && !f.reponse &&
      (!f.relance_envoyee_le || new Date(f.relance_prete_le || 0) > new Date(f.relance_envoyee_le)));
  }
  function relancesPretes() { return vues().filter(relancePrete); }
  function relanceInfo(f) { var n = Number(f.relances) || 0; return n ? 'relancé ' + n + ' fois' + (f.relance_envoyee_le ? ' · dernière relance ' + when(f.relance_envoyee_le) : '') : ''; }
  // Anti-doublon : les autres fiches (toute la rédaction) adressées au même e-mail.
  function dejaContacte(email, sauf) {
    var e = String(email || '').trim().toLowerCase(); if (!e) return [];
    return (D().fiches || []).filter(function (x) { return x.fiche_id !== sauf && String((x.contact && x.contact.email) || '').trim().toLowerCase() === e; });
  }
  function dejaHTML(list, panneau) {
    if (!list.length) return '';
    return '<div class="' + (panneau ? 'box warn' : 'warn') + '" style="margin:8px 0">⚠️ <b>Déjà contacté</b> par la rédaction :<br>' + list.slice(0, 4).map(function (x) {
      return (x.envoye_le ? 'le ' + esc(day(x.envoye_le)) : 'mail pas encore envoyé') + ' pour « ' + esc(x.article_titre || 'sans article') + ' » (' + esc((STATUTS[x.statut] || ['', x.statut])[1]) + ', ' + esc(qui(x)) + ')';
    }).join('<br>') + '<br><span style="opacity:.8">Vous pouvez continuer, mais évitez de le solliciter deux fois pour le même sujet.</span></div>';
  }
  // Recherche (Suivi, Courrier) : nom, e-mail, fonction, institution, article, objet du mail.
  function norm(x) { return String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function cherche(f, q) {
    q = norm(q).trim(); if (!q) return true;
    var c = f.contact || {}, hay = norm([c.nom, c.email, c.role, c.institution, f.article_titre, f.mail_sujet, f.relance_sujet].join(' '));
    return q.split(/\s+/).every(function (m) { return hay.indexOf(m) >= 0; });
  }
  // 23/10/2026 : l'affichage suit le DERNIER échange. Une fiche « a répondu » à laquelle nous avons répondu dans le fil (suite
  // envoyée) ou marquée traitée APRÈS la dernière réponse du contact s'affiche « 📨 en attente de réponse » (bleu) et se range
  // avec les envois en attente. Le statut réel (« a répondu », preuve, pièces) ne change pas : il reste dans f.statut_reel.
  // Si le contact répond encore, la relève met reponse_le à jour et la fiche repasse en vert d'elle-même.
  function attenteDe(f) {
    if (!f || f.statut !== 'a répondu' || !f.reponse_le) return null;
    var t = '', type = '';
    (f.historique || []).forEach(function (e) { if (e && (e.e === 'suite envoyée' || e.e === 'réponse marquée traitée') && String(e.t || '') > t) { t = String(e.t); type = e.e === 'suite envoyée' ? 'suite' : 'traitee'; } });
    return t && new Date(t) > new Date(f.reponse_le) ? { type: type, le: t } : null;
  }
  function normaliserFiches(d) { (d && d.fiches || []).forEach(function (f) { var a = attenteDe(f); if (a) { f.statut_reel = f.statut; f.statut = 'envoyé'; f.attente = a; } }); return d; }
  function heureTxt(d) { try { return new Date(d).toLocaleTimeString('fr-CH', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Zurich' }).replace(':', ' h '); } catch (e) { return ''; } }
  function stLib(f) { return f.attente ? ['📨', 'en attente de réponse', 'b'] : (STATUTS[f.statut] || ['·', f.statut, '']); }
  function envoiTxt(f) { return f.attente ? (f.attente.type === 'suite' ? 'suite envoyée ' : 'réponse traitée ') + when(f.attente.le) : 'envoyé ' + when(f.envoye_le); }
  function tagStatut(f) { var s = stLib(f); return '<span class="tag ' + s[2] + '">' + s[0] + ' ' + esc(s[1]) + '</span>'; }

  // brouillon de l'assistant, gardé par article dans ce navigateur ET sur le serveur (31/10/2026, fonction wl-citations) :
  // les questions proposées, gardées ou non, le contact et l'angle survivent à la fermeture de la page, au redémarrage de l'appareil
  // et au changement d'appareil. Le plus récent des deux gagne (horodatage _t).
  function draftObj() { return { contact: S.contact, contacts: S.contacts, qs: S.qs, angle: S.angle, echeance: S.echeance, consigneSec: S.consigneSec, _t: Date.now() }; }
  function draftApply(d) {
    S.contact = (d && d.contact) || null; S.contacts = (d && d.contacts) || null; S.qs = (d && d.qs) || []; S.angle = (d && d.angle) || '';
    S.echeance = (d && d.echeance) || ''; S.consigneSec = (d && d.consigneSec) || ''; S.reformule = null;
  }
  function saveDraft() {
    if (!S.art) return;
    var aid = S.art, d = draftObj(); LS.set('wl-brouillon-' + aid, JSON.stringify(d));
    clearTimeout(S.brT); S.brT = setTimeout(function () { citApi({ action: 'brouillon_ecrire', article_id: aid, data: d }).then(null, function () { /* réessayé à la prochaine modification */ }); }, 1200);
  }
  function loadDraft() {
    var d = null; try { d = JSON.parse(LS.get('wl-brouillon-' + S.art) || 'null'); } catch (e) { d = null; }
    draftApply(d);
    var aid = S.art, tLoc = (d && d._t) || 0; if (!aid) return;
    citApi({ action: 'brouillon_lire', article_id: aid }).then(function (r) {
      if (!r || !r.ok || S.art !== aid) return;
      var srv = r.data, tSrv = (srv && srv._t) || 0;
      if (srv && tSrv > tLoc) {
        var ae = document.activeElement; if (ae && S.root && S.root.contains(ae) && (ae.tagName === 'TEXTAREA' || ae.tagName === 'INPUT')) return; // jamais sous les doigts
        draftApply(srv); LS.set('wl-brouillon-' + aid, JSON.stringify(srv)); paintPanel(); paintFloor();
      } else if (d && tLoc > tSrv && ((d.qs || []).length || d.contact)) citApi({ action: 'brouillon_ecrire', article_id: aid, data: d }).then(null, function () {});
    }, function () { /* hors ligne : le brouillon local suffit */ });
  }

  // ---------- appels au webhook (un seul : le champ « mode » dit ce qu'on demande) ----------
  // chaque bouton cliqué montre qu'il travaille (roue + barre en haut) jusqu'à la réponse du webhook
  var OCC = PHL.occupe({ root: function () { return S.root; }, sel: '[data-act]', classe: 'wl-loading', desactiver: true,
    cle: function (b) { return b.getAttribute('data-act') + '|' + (b.getAttribute('data-id') || ''); } });
  function markBusy() { if (S.root) OCC.peindre(); }
  function api(mode, data) {
    var key = S.clicking || null, visible = !!key || mode !== 'etat';
    S.clicking = null;
    OCC.debut(key, visible);
    var done = function () { OCC.fin(key, visible); };
    return S.call({ mode: mode, data: JSON.stringify(data || {}) }).then(function (r) {
      done();
      if (!r || r.ok === false) throw new Error((r && r.why) || 'le Writinglab ne répond pas');
      return r;
    }, function (e) { done(); throw new Error((e && (e.why || e.message)) || 'connexion perdue, réessayez'); });
  }
  // un employé au travail : sa lampe s'allume et une bulle dit ce qu'il fait
  function work(who, label, p) {
    S.busy[who] = label; paintFloor(); paintPanel();
    return p.then(function (r) { delete S.busy[who]; paintFloor(); paintPanel(); return r; },
      function (e) { delete S.busy[who]; paintFloor(); paintPanel(); toast('⚠️ ' + e.message, true); throw e; });
  }
  // État du lab (27/11/2026) : lu directement dans Supabase (fonction wl-etat, copie fidèle de la branche « etat » du workflow n8n),
  // donc SANS exécution n8n : c'était le premier poste du forfait (une exécution à chaque retour sur l'onglet, à chaque mail ou message,
  // après chaque action, pour chaque page ouverte). Si Supabase ne répond pas, ou répond autre chose qu'un état complet, l'ancienne
  // lecture par n8n prend le relais : la page ne reste jamais sans état.
  var ETAT_FN = 'https://jfmzhndapfmvdhphuwfm.supabase.co/functions/v1/wl-etat';
  function lireEtat() {
    var key = S.clicking || null; S.clicking = null;
    if (key) OCC.debut(key, true);
    var fin = function () { if (key) OCC.fin(key, true); };
    return PHL.supa(ETAT_FN, {}).then(function (r) {
      if (r && r.ok === true && r.me && Array.isArray(r.fiches) && Array.isArray(r.articles) && Array.isArray(r.messages)) { fin(); return r; }
      return api('etat').then(function (d) { fin(); return d; }, function (e) { fin(); throw e; });
    });
  }
  function refresh(silent) {
    S.last = Date.now();
    return lireEtat().then(function (d) {
      // nouveaux mails arrivés sur subs@ / redaction@ depuis la dernière fois : le Courrier les porte au bureau de Julien
      if (S.data && S.data.courrier) {
        var vus = {}; S.data.courrier.forEach(function (m) { vus[m.mail_id] = 1; });
        var neufs = (d.courrier || []).filter(function (m) { return !vus[m.mail_id]; });
        if (neufs.length) { S.arrivees = neufs.map(function (m) { return m.boite; }); S.busy.courrier = 'trie ' + neufs.length + ' mail' + pl(neufs.length);
          setTimeout(function () { S.arrivees = null; delete S.busy.courrier; paintFloor(); }, 3600);
          toast('📬 ' + neufs.length + ' nouveau' + (neufs.length > 1 ? 'x' : '') + ' mail' + pl(neufs.length) + ' pour Julien'); }
      }
      var premier = !S.data;
      S.data = normaliserFiches(d); render(); chargerPieces();
      if (premier) chargerVu();
      if (premier) citApi({ action: 'citations_echeances' }).then(null, function () {}); // 31/10/2026 : relectures restées 7 jours sans réponse → auto-validées
      if (premier) consVerifier(); // engagement de confidentialité : écran bloquant tant que le serveur n'a pas confirmé la signature
      if (premier && window.WL_LOADER) setTimeout(window.WL_LOADER.fin, 250); // l'écran de chargement s'efface quand la rédaction est en place
    }, function (e) { if (window.WL_LOADER) window.WL_LOADER.fin(); if (!silent) toast('⚠️ ' + e.message, true); });
  }

  // ---------- styles ----------
  var PHL_CSS = PHL.cssParts('#wl', { prefixe: 'wl', acc: '#00ff77', accRgb: '0,255,119', txtRgb: '243,236,224', ldOpacite: '.85', ldPapier: '#1f6b45',
    voile: 'rgba(5,4,3,.62)', fondCarte: '#14110c', fondToast: '#16120d', txtToast: '#e8fff2', toastZ: 90 }); // 24/10/2026 : les messages passent aussi au-dessus des fenêtres (relecture, Qui fait quoi)
  var CSS = "" + PHL_CSS.occupe + "\
#wl{position:fixed;inset:0;z-index:2147483000;overflow:auto;-webkit-overflow-scrolling:touch;background:radial-gradient(1200px 700px at 25% -10%,#2a1d0f 0%,#0b0a08 55%) fixed,#0b0a08;color:#f3ece0;font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif;font-size:15px;line-height:1.45;-webkit-text-size-adjust:100%;text-size-adjust:100%}\
#wl *{box-sizing:border-box}#wl a{color:#3dffa0;text-decoration:none}#wl a:hover{text-decoration:underline}\
#wl .top{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:14px;padding:12px 18px;background:rgba(11,10,8,.85);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border-bottom:1px solid rgba(255,190,90,.14)}\
#wl .logo{font-family:'JetBrains Mono',ui-monospace,monospace;font-weight:800;letter-spacing:.22em;font-size:15px;color:#00ff77;text-shadow:0 0 18px rgba(0,255,119,.45);white-space:nowrap}\
#wl .logo small{display:block;letter-spacing:.06em;font-weight:500;color:rgba(243,236,224,.55);font-size:11px;font-family:Inter,sans-serif;text-shadow:none}\
#wl .clock{font-family:'JetBrains Mono',monospace;font-size:20px;font-weight:700}\
#wl .chips{display:flex;gap:8px;flex-wrap:wrap;flex:1;justify-content:flex-end}\
#wl .chip{cursor:pointer;display:inline-flex;align-items:center;gap:7px;padding:5px 10px;border-radius:999px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.09);font-size:12.5px;white-space:nowrap;color:#f3ece0}\
#wl .chip{flex:none}#wl .chip.art{display:inline-block;max-width:min(340px,70vw);overflow:hidden;text-overflow:ellipsis;border-color:rgba(255,190,90,.35);background:rgba(255,190,90,.08)}\
#wl .chip.hot{border-color:rgba(0,255,119,.5);background:rgba(0,255,119,.1);color:#c9ffe0}\
#wl .chip.warn{border-color:rgba(255,176,32,.5);background:rgba(255,176,32,.1);color:#ffe0a3}\
#wl .btn{cursor:pointer;border:1px solid rgba(61,255,160,.35);background:rgba(0,255,119,.08);color:#bfffdc;border-radius:10px;padding:8px 12px;font:inherit;font-size:14px;line-height:1.2}\
#wl .btn:hover{background:rgba(0,255,119,.16)}#wl .btn[disabled]{opacity:.45;cursor:not-allowed}\
#wl .btn.go{background:#00ff77;color:#05170d;border-color:#00ff77;font-weight:800}#wl .btn.go:hover{background:#3dffa0}\
#wl .btn.amber{border-color:rgba(255,176,32,.5);background:rgba(255,176,32,.12);color:#ffe0a3}\
#wl .btn.red{border-color:rgba(255,61,90,.45);background:rgba(255,61,90,.1);color:#ffb3c0}\
#wl .btn.small{padding:5px 9px;font-size:12.5px;border-radius:8px}\
#wl .led{width:9px;height:9px;border-radius:50%;background:#3a4440;flex:none;display:inline-block}\
#wl .led.on{background:#00ff77;box-shadow:0 0 10px #00ff77;animation:wlpulse 1.4s ease-in-out infinite}#wl .led.slot{background:#ffb020;box-shadow:0 0 8px rgba(255,176,32,.8)}#wl .led.err{background:#ff3d5a;box-shadow:0 0 10px #ff3d5a}\
@keyframes wlpulse{50%{opacity:.45}}\
#wl .top{transition:transform .22s ease}\
#wl .tabs{position:sticky;top:var(--wl-toph,0px);z-index:4;padding:8px 18px 6px;border-bottom:1px solid transparent;transition:top .22s ease,background-color .2s,border-color .2s,box-shadow .2s}\
#wl.wl-colle .tabs{background:rgba(11,10,8,.9);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border-bottom-color:rgba(255,190,90,.16);box-shadow:0 10px 24px rgba(0,0,0,.35)}\
#wl .tabs-in{display:inline-flex;gap:4px;max-width:100%;padding:3px;border-radius:12px;background:rgba(255,255,255,.035);border:1px solid rgba(255,190,90,.16);overflow-x:auto;scrollbar-width:none}#wl .tabs-in::-webkit-scrollbar{display:none}\
#wl .tab{cursor:pointer;display:inline-flex;align-items:center;gap:8px;padding:5px 15px;border-radius:9px;color:rgba(243,236,224,.62);font-weight:600;font-size:14px;white-space:nowrap;border:1px solid transparent;transition:background-color .15s,color .15s,border-color .15s;-webkit-tap-highlight-color:transparent}\
#wl .tab:hover{color:#f3ece0;background:rgba(255,255,255,.05)}\
#wl .tab .ti{font-size:15px;line-height:1}#wl .tab .tl{position:relative}\
#wl .tab.sel{color:#c9ffe0;background:rgba(0,255,119,.12);border-color:rgba(0,255,119,.42)}\
#wl .tab .n{display:inline-block;min-width:18px;padding:0 5px;margin-left:2px;border-radius:9px;background:#00ff77;color:#05170d;font-size:11px;font-weight:800;text-align:center;line-height:18px}\
#wl .wrap{padding:0 18px 60px}\
#wl .fonds{position:fixed;left:50%;bottom:76px;transform:translateX(-50%);z-index:95;display:flex;flex-direction:column;align-items:center;gap:8px;width:min(520px,calc(100vw - 20px));pointer-events:none}\
#wl .fond{pointer-events:auto;display:flex;align-items:center;gap:11px;max-width:100%;padding:10px 10px 10px 14px;border-radius:14px;background:rgba(16,13,9,.8);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border:1px solid rgba(61,255,160,.35);box-shadow:0 14px 40px rgba(0,0,0,.45);color:#f3ece0;font-size:14px;line-height:1.35;animation:wlfdin .25s ease;transition:opacity .3s,transform .3s}\
#wl .fond.ok{border-color:rgba(0,255,119,.65)}#wl .fond.ko{border-color:rgba(255,61,90,.6)}#wl .fond.out{opacity:0;transform:translateY(8px)}\
#wl .fond .fd-ic{flex:none;width:20px;height:20px;display:grid;place-items:center;font-size:16px}#wl .fond .fd-rd{width:17px;height:17px;border-radius:50%;border:2.5px solid rgba(0,255,119,.22);border-top-color:#00ff77;animation:wlfdrot .8s linear infinite}\
#wl .fond .fd-t{flex:1;min-width:0}#wl .fond .fd-s{display:block;font-size:12px;color:rgba(243,236,224,.6)}\
#wl .fond .fd-b{flex:none;cursor:pointer;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06);color:#f3ece0;border-radius:8px;padding:5px 9px;font:inherit;font-size:12.5px;line-height:1.2}#wl .fond .fd-b.x{border:none;background:none;opacity:.6;padding:5px 6px}\
@keyframes wlfdrot{to{transform:rotate(360deg)}}@keyframes wlfdin{from{opacity:0;transform:translateY(10px)}}\
#wl .paper h2.fs-h{display:flex;align-items:center;gap:10px;cursor:pointer;user-select:none;-webkit-user-select:none;margin-bottom:0;padding-bottom:6px}#wl .paper .fs.on h2.fs-h{margin-bottom:8px}\
#wl .paper .fs-h .fs-t{flex:1;min-width:0}#wl .paper .fs-h .fs-r{font-size:11px;letter-spacing:.04em;text-transform:none;font-weight:700;color:#6b5f48!important;-webkit-text-fill-color:#6b5f48!important;background:#ece4d2;border-radius:999px;padding:2px 9px}\
#wl .paper .fs-h .fs-c{font-size:14px;color:#0a7a45;width:16px;text-align:center}#wl .paper .fs-h:hover .fs-t{text-decoration:underline}#wl .paper .fs-d{margin:0 0 6px;font-size:13px;color:#6b5f48;font-family:Inter,sans-serif}\
#wl .paper h3.fs-sub{font-family:Inter,sans-serif!important;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#0a7a45!important;-webkit-text-fill-color:#0a7a45!important;margin:16px 0 6px;font-weight:800}\
#wl .fnav-b.ferme{opacity:.6}#wl .fnav{position:sticky;top:var(--dtoph,56px);z-index:2;padding:8px 10px;background:rgba(11,10,8,.88);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border-bottom:1px solid rgba(255,190,90,.14)}\
#wl .fnav-in{display:flex;gap:6px;max-width:820px;margin:0 auto;overflow-x:auto;scrollbar-width:none}#wl .fnav-in::-webkit-scrollbar{display:none}\
#wl .fnav-b{flex:none;cursor:pointer;padding:5px 11px;border-radius:999px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.04);color:rgba(243,236,224,.72);font:600 13px Inter,system-ui,sans-serif;white-space:nowrap}\
#wl .fnav-b:hover{color:#f3ece0;background:rgba(255,255,255,.08)}#wl .fnav-b.on{color:#c9ffe0;background:rgba(0,255,119,.12);border-color:rgba(0,255,119,.42)}\
#wl .cfm-nbq{display:flex;flex-direction:column;gap:6px;margin:14px 0 6px;text-align:left;font-size:13px;font-weight:600;color:rgba(243,236,224,.75)}#wl .cfm-nbq select{width:100%;font-size:16px;cursor:pointer}\
#wl .floor{position:relative;border:1px solid rgba(255,255,255,.09);border-radius:14px;background:rgba(255,255,255,.02);overflow-x:auto;overflow-y:hidden;-webkit-overflow-scrolling:touch}\
#wl .floor svg{display:block;width:100%;min-width:1180px;height:auto}#wl .case,#wl .tableau{cursor:pointer}#wl .case:hover rect:first-child{fill:rgba(255,190,90,.12)}" + (PHL_CSS.tip || "") + "\
#wl .hint{font-size:12.5px;color:rgba(243,236,224,.5);margin:8px 2px 0}\
#wl .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px;margin-top:14px}\
#wl .card{cursor:pointer;border:1px solid rgba(255,255,255,.09);background:linear-gradient(180deg,rgba(255,255,255,.04),rgba(255,255,255,.015));border-radius:14px;padding:12px 13px;transition:border-color .2s,transform .2s}\
#wl .card:hover{border-color:rgba(61,255,160,.45);transform:translateY(-1px)}\
#wl .card .h{display:flex;align-items:center;gap:9px;font-weight:700}\
#wl .card .em{font-size:22px;width:34px;height:34px;display:grid;place-items:center;border-radius:10px;background:rgba(255,255,255,.05)}\
#wl .card .s{font-size:12.5px;color:rgba(243,236,224,.62);margin-top:6px}\
#wl h3{font-size:12.5px;letter-spacing:.14em;text-transform:uppercase;color:rgba(243,236,224,.5);margin:22px 0 10px;font-weight:700}\
#wl .tag{display:inline-block;font-size:11.5px;padding:2px 7px;border-radius:6px;background:rgba(255,255,255,.07);color:rgba(243,236,224,.8);margin-right:5px;white-space:nowrap}\
#wl .tag.g{background:rgba(0,255,119,.13);color:#7dffb8}#wl .tag.a{background:rgba(255,176,32,.15);color:#ffd27a}#wl .tag.b{background:rgba(90,160,255,.16);color:#a9cdff}#wl .tag.r{background:rgba(255,61,90,.14);color:#ff8c9e}\
#wl .muted{color:rgba(243,236,224,.55);font-size:13px}\
#wl .box{border:1px solid rgba(255,255,255,.09);border-radius:12px;padding:12px;background:rgba(255,255,255,.025);margin-bottom:12px}\
#wl .box.warn{border-color:rgba(255,176,32,.4);background:rgba(255,176,32,.06)}\
#wl .row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}\
#wl .panelbg{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:8;opacity:0;pointer-events:none;transition:opacity .25s}#wl .panelbg.open{opacity:1;pointer-events:auto}\
#wl .panel{position:fixed;top:0;right:0;bottom:0;width:min(560px,100vw);z-index:9;background:#0f0d0a;border-left:1px solid rgba(255,190,90,.2);box-shadow:-30px 0 60px rgba(0,0,0,.5);transform:translateX(105%);transition:transform .3s cubic-bezier(.2,.8,.2,1);overflow-y:auto;-webkit-overflow-scrolling:touch}\
#wl .panel.open{transform:none}\
#wl button.clsr-h{position:fixed;right:0;top:42%;z-index:6;display:flex;flex-direction:column;align-items:center;gap:6px;padding:12px 7px;border:1px solid rgba(255,190,90,.35);border-right:none;border-radius:12px 0 0 12px;background:#17130e!important;color:#f3ece0!important;cursor:pointer;box-shadow:-8px 0 24px rgba(0,0,0,.4)!important;font-weight:500;text-transform:none}\
#wl .clsr-h .lb{writing-mode:vertical-rl;transform:rotate(180deg);font-size:12.5px;letter-spacing:.06em}#wl .clsr-h .ic{font-size:18px}\
#wl .clsr-h .n{min-width:20px;padding:1px 6px;border-radius:999px;background:rgba(255,190,90,.18);font-size:11.5px;text-align:center}\
#wl .clsr-h.open{opacity:0;pointer-events:none}\
#wl .clsr-bg{position:fixed;inset:0;z-index:6;background:rgba(0,0,0,.4);opacity:0;pointer-events:none;transition:opacity .25s}#wl .clsr-bg.open{opacity:1;pointer-events:auto}\
#wl .clsr{position:fixed;top:0;right:0;bottom:0;width:min(400px,92vw);z-index:7;background:#0f0d0a;border-left:1px solid rgba(255,190,90,.25);box-shadow:-30px 0 60px rgba(0,0,0,.5);transform:translateX(105%);transition:transform .3s cubic-bezier(.2,.8,.2,1);display:flex;flex-direction:column}\
#wl .clsr.open{transform:none}\
#wl textarea.wl-mef{opacity:.45;cursor:progress;background-image:linear-gradient(90deg,rgba(255,255,255,0) 0%,rgba(255,255,255,.07) 50%,rgba(255,255,255,0) 100%)!important;background-size:200% 100%!important;animation:wlmef 1.2s linear infinite}@keyframes wlmef{from{background-position:200% 0}to{background-position:-200% 0}}\
#wl .btn.mic.on{border-color:rgba(255,80,80,.7)!important;color:#ffd0d0!important;animation:wlmic 1.2s ease-in-out infinite}@keyframes wlmic{0%,100%{box-shadow:0 0 0 0 rgba(255,80,80,.5)}50%{box-shadow:0 0 0 6px rgba(255,80,80,0)}}\
#wl .clsr-top{display:flex;align-items:center;justify-content:space-between;padding:16px 18px;border-bottom:1px solid rgba(255,255,255,.08)}#wl .clsr-top .x{cursor:pointer;font-size:18px;padding:4px 8px}\
#wl .clsr-body{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:14px 18px 40px}\
#wl .clsr-cats{display:flex;flex-wrap:wrap;gap:6px}\
#wl .ph2{position:sticky;top:0;background:linear-gradient(180deg,#17120c 75%,rgba(23,18,12,0));padding:18px 18px 14px;display:flex;gap:12px;align-items:center;z-index:2}\
#wl .ph2 .em{font-size:30px;width:52px;height:52px;border-radius:14px;display:grid;place-items:center;background:rgba(255,190,90,.08);border:1px solid rgba(255,190,90,.25);flex:none}\
#wl .ph2 .nm{font-size:19px;font-weight:800;line-height:1.2}#wl .ph2 .st{font-size:12.5px;color:rgba(243,236,224,.65);display:flex;align-items:center;gap:7px;margin-top:4px}\
#wl .ph2 .x{margin-left:auto;cursor:pointer;font-size:22px;color:rgba(243,236,224,.6);padding:4px 8px}\
#wl .pb{padding:0 18px 60px}\
#wl label.f{display:block;font-size:12.5px;color:rgba(243,236,224,.6);margin:10px 0 4px}\
#wl input.in,#wl textarea.in,#wl select.in{width:100%;background:#16120d;color:#f3ece0;border:1px solid #3a3020;border-radius:10px;padding:10px 11px;font:16px Inter,system-ui,sans-serif}\
#wl textarea.in{min-height:72px;resize:vertical;line-height:1.45}#wl input.in:focus,#wl textarea.in:focus,#wl select.in:focus{outline:none;border-color:#00ff77;box-shadow:0 0 0 3px rgba(0,255,119,.15)}\
#wl .two{display:grid;grid-template-columns:1fr 1fr;gap:8px}\
#wl .q{border:1px solid rgba(255,255,255,.09);border-radius:12px;padding:10px;margin-bottom:8px;background:rgba(255,255,255,.02)}\
#wl .q.keep{border-color:rgba(0,255,119,.45);background:rgba(0,255,119,.05)}\
#wl .q .why{font-size:12.5px;color:rgba(243,236,224,.55);margin:6px 2px 8px;font-style:italic}\
#wl .q textarea.in{min-height:54px}\
#wl .ct{border:1px solid rgba(255,255,255,.09);border-radius:12px;padding:11px;margin-bottom:8px;background:rgba(255,255,255,.02)}\
#wl .ct b{font-size:15px}#wl .ct .w{font-size:12.5px;color:rgba(243,236,224,.6);margin-top:4px}\
#wl .dos{display:flex;flex-direction:column;gap:8px}\
#wl .dcard{cursor:pointer;border-radius:12px;padding:10px 12px;background:linear-gradient(180deg,#f7f1e3,#ebe2cc);color:#1f1a12;box-shadow:0 8px 22px rgba(0,0,0,.35);transition:transform .2s;position:relative}\
#wl .dcard:hover{transform:translateY(-2px) rotate(-.4deg)}\
#wl .dcard .k{font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#5a5243}\
#wl .dcard .ti{font-weight:800;font-size:14.5px;line-height:1.25;margin-top:4px;color:#1f1a12}\
#wl .dcard .su{font-size:12.5px;color:#5f5646;margin-top:3px}\
#wl .dcard.a{background:linear-gradient(180deg,#fff4dc,#f6e2b8)}#wl .dcard.b{background:linear-gradient(180deg,#eef4ff,#d9e5f6)}#wl .dcard.g{background:linear-gradient(180deg,#eafff2,#cdf1db);box-shadow:0 0 0 2px rgba(0,255,119,.5),0 8px 22px rgba(0,0,0,.35)}\
#wl .kan{display:grid;grid-template-columns:repeat(4,minmax(220px,1fr));gap:12px;overflow-x:auto;padding-bottom:10px}\
#wl .col{background:rgba(255,255,255,.025);border:1px solid rgba(255,255,255,.08);border-radius:14px;padding:10px;min-height:120px}\
#wl .col h4{margin:2px 2px 10px;font-size:13px;display:flex;gap:8px;align-items:center}\
#wl .arts{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px;margin-top:14px}\
#wl .ar{cursor:pointer;border-radius:14px;overflow:hidden;border:1px solid rgba(255,255,255,.09);background:#14110c;transition:border-color .2s}\
#wl .ar:hover,#wl .ar.sel{border-color:rgba(255,190,90,.6)}#wl .ar.sel{box-shadow:0 0 0 2px rgba(255,190,90,.45)}\
#wl .ar .ph{aspect-ratio:16/8;background:linear-gradient(135deg,#2a1d0f,#0e0b08);display:grid;place-items:center;font-size:30px;overflow:hidden}\
#wl .ar .ph img{width:100%;height:100%;object-fit:cover;display:block}\
#wl .ar .b{padding:10px 12px}#wl .ar .b .ti{font-weight:700;line-height:1.3}#wl .ar .b .me{font-size:12.5px;color:rgba(243,236,224,.55);margin-top:5px}\
#wl .chat{display:flex;flex-direction:column;gap:8px;max-width:760px}\
#wl .bub{max-width:82%;padding:9px 12px;border-radius:14px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.08);white-space:pre-wrap;word-wrap:break-word}\
#wl .bub.me{align-self:flex-end;background:rgba(0,255,119,.1);border-color:rgba(0,255,119,.3)}\
#wl .dossier{margin:10px 0 14px;padding:10px 12px;border:1px solid rgba(255,255,255,.08);border-radius:14px;background:rgba(255,255,255,.025);transition:box-shadow .4s}#wl .dossier.flash{box-shadow:0 0 0 2px rgba(0,255,119,.6)}#wl .panel .dossier .dh{cursor:pointer}#wl .dossier .dh{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:baseline;justify-content:space-between;margin-bottom:6px}#wl .av{display:inline-flex;flex-wrap:wrap;gap:6px}#wl .av b{font-weight:500;font-size:11.5px;padding:2px 8px;border-radius:999px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08);white-space:nowrap}#wl .av b.a{border-color:rgba(255,176,32,.5);color:#ffe0a3}#wl .av b.g{border-color:rgba(0,255,119,.5);color:#c9ffe0}\
#wl .lb{display:grid;gap:6px;margin:6px 0 14px}#wl .lb div{display:flex;justify-content:space-between;padding:10px 12px;border-radius:12px;background:#f3ead6;border:1px solid #d8cfbd}#wl .pc{padding:10px 0;border-top:1px solid #e3dac8}#wl .parc{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin:8px 0 12px}#wl .parc .pa{font-size:12.5px;padding:4px 9px;border-radius:999px;border:1px dashed #b9ae98;color:#8a806e}#wl .parc .pa.on{border-style:solid;border-color:#1f8a52;background:#e5f6ea;color:#14532d;font-weight:600}#wl .parc i{width:14px;height:1px;background:#b9ae98}\
#wl .fete{position:fixed;left:50%;top:38%;z-index:70;transform:translate(-50%,-50%);text-align:center;padding:24px 34px;border-radius:22px;background:#14110c;border:1px solid rgba(255,200,80,.6);box-shadow:0 0 0 6px rgba(255,200,80,.08),0 30px 80px rgba(0,0,0,.6);animation:wlfete .5s cubic-bezier(.2,1.4,.4,1)}#wl .fete.out{opacity:0;transition:opacity .5s}#wl .fete-c{font-size:54px;animation:wlspin2 1.2s ease-in-out}#wl .fete-t{font-weight:800;font-size:22px;color:#ffd77a;margin-top:6px}#wl .fete-s{font-size:13.5px;color:rgba(243,236,224,.7);margin-top:4px}@keyframes wlfete{from{transform:translate(-50%,-50%) scale(.6);opacity:0}}@keyframes wlspin2{0%{transform:rotateY(0)}100%{transform:rotateY(720deg)}}\
#wl .al-b{display:inline-block;min-width:18px;padding:0 5px;margin-left:4px;border-radius:9px;background:#ff6b5a;color:#fff;font-size:11.5px;font-weight:700;line-height:18px;text-align:center}#wl .al-c.al-lu{opacity:.62}#wl .al-pt{display:inline-block;width:8px;height:8px;border-radius:50%;background:#ff6b5a;margin-right:6px;vertical-align:middle}#wl .jr-l{white-space:pre-wrap;font-size:13.5px;line-height:1.5}#wl .mb-al{margin:8px 0;padding:10px 12px;border-radius:10px;background:rgba(255,107,90,.10);border:1px solid rgba(255,107,90,.45);font-size:13.5px;line-height:1.5}#wl .mb-ul{margin:4px 0 2px 18px;padding:0;font-size:13px;line-height:1.5}#wl .mb-ul li{margin:2px 0;word-break:break-word}#wl .mb-k{font-weight:700;font-size:13px;margin:10px 0 2px}#wl .mb-src{white-space:pre-wrap;font-size:12.5px;line-height:1.5;color:rgba(243,236,224,.8);word-break:break-word}#wl .mb-src a,#wl .mb-ul a{color:#9fffc8!important}#wl .pubwrap{display:inline-flex;align-items:center;flex-wrap:wrap;gap:6px 12px;max-width:100%}#wl label.pubchk{display:inline-flex!important;align-items:center;gap:6px;margin:0!important;padding:0!important;font:500 12.5px/1.2 Inter,system-ui,sans-serif!important;opacity:.85;cursor:pointer;user-select:none;white-space:nowrap;text-transform:none!important;letter-spacing:normal!important;color:inherit}#wl label.pubchk:hover{opacity:1}#wl label.pubchk input{width:16px;height:16px;margin:0!important;accent-color:#18b45f;cursor:pointer;flex:0 0 auto}#wl label.cfm-pub{display:flex!important;justify-content:center;margin:2px 0 14px!important;font-size:13.5px!important}#wl .ctabs{display:flex;margin:4px 0 14px}#wl .dcard.r{background:linear-gradient(180deg,#ffeef0,#f6d3d8)}#wl .av b.r{border-color:rgba(255,61,90,.55);color:#ffb3bf}#wl .qbox{position:relative;margin:12px 0 4px}#wl .qbox input{width:100%;box-sizing:border-box;padding-left:38px!important}#wl .qbox:before{content:'🔎';position:absolute;left:12px;top:50%;transform:translateY(-50%);font-size:15px;opacity:.7;pointer-events:none}#wl .relance{margin:16px 0;padding:14px 16px;border-radius:14px;background:#fff7e6;border:1px solid #f0d49a}#wl .relance h2{margin-top:0!important}#wl .rebond{margin:14px 0;padding:12px 14px;border-radius:12px;background:#fff0f2;border:1px solid #f2b8c1;color:#5a1622;font-size:15px;line-height:1.5}#wl .kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:10px 0}#wl .kpi{padding:12px 14px;border-radius:14px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.09)}#wl .kpi b{display:block;font-size:22px;color:#f3ece0;font-variant-numeric:tabular-nums}#wl .kpi span{font-size:12.5px;color:rgba(243,236,224,.6)}#wl .bars{display:flex;flex-direction:column;gap:6px;margin:8px 0}#wl .bar{display:grid;grid-template-columns:96px 1fr 70px;gap:8px;align-items:center;font-size:13px}#wl .bar i{display:block;height:10px;border-radius:5px;background:linear-gradient(90deg,#18b45f,#00ff77);min-width:2px}#wl .bar em{font-style:normal;text-align:right;color:rgba(243,236,224,.75);font-variant-numeric:tabular-nums}#wl .bar .lb{color:rgba(243,236,224,.75);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#wl .ctabs button{flex:1;padding:10px 14px!important;font-size:14.5px!important}#wl .rd-h{display:flex;gap:10px;align-items:flex-start}#wl .rd-n{flex:0 0 auto;width:26px;height:26px;border-radius:50%;background:rgba(0,255,119,.14);color:#9fffc8;font:700 13px/26px Inter,sans-serif;text-align:center}#wl .rd-t{font-weight:700;font-size:15px;line-height:1.35;color:#f3ece0}#wl .rd-a{margin-top:6px;font-size:13.5px;line-height:1.5;color:rgba(243,236,224,.72);white-space:pre-wrap}#wl .rd-vote{border-color:rgba(0,255,119,.55)!important;background:rgba(0,255,119,.06)!important}#wl .mb-img{width:100%;max-height:170px;object-fit:cover;border-radius:10px;margin-bottom:8px;display:block}#wl .mb-soc{width:100%;max-width:320px;border-radius:10px;margin:8px 0;display:block}#wl .cz-t{margin:20px 0 6px;font:700 15px Inter,system-ui,sans-serif!important;color:#f3ece0;letter-spacing:normal!important;text-transform:none!important}#wl .dot-off{display:inline-block;width:7px;height:7px;border-radius:50%;background:#ff6b5a;margin-left:4px;vertical-align:top}#wl .set{margin:14px 0;padding:14px 16px;border-radius:16px;background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.09)}#wl .set.hot{border-color:rgba(255,176,32,.55);background:rgba(255,176,32,.07)}#wl .set-h{display:flex;justify-content:space-between;align-items:center;gap:14px}#wl .set-s{font-size:13px;color:rgba(243,236,224,.6);margin-top:3px;line-height:1.5}#wl button.sw{flex:0 0 auto;width:46px;height:26px;border-radius:99px;background:#3a3328!important;border:1px solid rgba(255,255,255,.15)!important;position:relative;padding:0!important;cursor:pointer;transition:background .2s}#wl button.sw i{position:absolute;top:2px;left:2px;width:20px;height:20px;border-radius:50%;background:#d8cfbf;transition:left .2s}#wl button.sw.on{background:#18b45f!important}#wl button.sw.on i{left:22px;background:#fff}#wl .seg{display:inline-flex;margin:12px 0 8px;border:1px solid rgba(255,255,255,.14);border-radius:10px;overflow:hidden}#wl .seg button{background:transparent!important;color:rgba(243,236,224,.7)!important;border:0!important;padding:7px 14px!important;font-size:13.5px!important;cursor:pointer}#wl .seg button.on{background:rgba(0,255,119,.14)!important;color:#9fffc8!important;font-weight:600}#wl .tb{display:flex;gap:4px;margin-bottom:6px}#wl .tb button{background:rgba(255,255,255,.06)!important;color:#f3ece0!important;border:1px solid rgba(255,255,255,.12)!important;border-radius:7px;min-width:34px;height:30px;padding:0 8px!important;cursor:pointer;font-size:14px!important}#wl .sig-ed{min-height:96px;background:#fff;color:#1f1a12;border-radius:10px;padding:12px 14px;font:14.5px/1.55 Arial,Helvetica,sans-serif;outline:none;border:2px solid transparent}#wl .sig-ed:focus{border-color:#00ff77}#wl .sig-ed b,#wl .sig-ed i,#wl .sig-ed u,#wl .sigprev b,#wl .sigprev i,#wl .sigprev u,#wl .cit b{color:inherit!important;background:none!important}#wl .sig-ed a,#wl .sigprev a{color:#1a5fd0!important}#wl .tb button{min-width:38px!important;height:32px!important}#wl .sigprev{margin-top:8px;padding:10px 12px;border-left:3px solid #d4c8ad;background:#faf6ec;color:#444;font:14px/1.5 Arial,Helvetica,sans-serif;border-radius:0 8px 8px 0}#wl .sigprev .kd,#wl .cit .kd{display:inline-block;font:600 11px Inter,sans-serif;letter-spacing:.04em;text-transform:uppercase;color:#8a7d63;margin-bottom:4px}#wl .sigprev .kd{display:block}#wl .cit{margin:10px 0;border:1px solid #e0d5bd;border-radius:12px;background:#fffdf8;overflow:hidden}#wl .cit.done{border-color:#9fd9b4;background:#f3fbf5}#wl .cit.skip{opacity:.55}#wl .cit-h{display:flex;align-items:center;gap:10px;padding:11px 14px;cursor:pointer}#wl .cit-n{flex:0 0 auto;width:26px;height:26px;border-radius:50%;background:#1f1a12;color:#fff;font:700 13px/26px Inter,sans-serif;text-align:center}#wl .cit-t{flex:1;font-size:14.5px;line-height:1.4;color:#1f1a12}#wl .cit-t small{display:block;color:#8a7d63;font-size:12.5px;margin-top:2px}#wl .cit-c{color:#8a7d63}#wl .cit-b{padding:0 14px 14px}#wl .cit .ctx{color:#a59a84;font-size:14px;line-height:1.55;padding:6px 0}#wl .cit .neo{margin:6px 0;padding:10px 14px;border-left:4px solid #18b45f;background:#effaf3;border-radius:0 10px 10px 0;color:#1f1a12;font-size:15px;line-height:1.6}#wl .cit .neo p{margin:0 0 8px}#wl .cit .neo blockquote{margin:0;padding:0 0 0 12px;border-left:2px solid #c9bfa8;font-style:italic}#wl .cit .neo em{font-style:normal;color:#6b604c;font-size:14px}#wl .cit-meta{font-size:13px;color:#6b604c;margin:6px 0 4px;line-height:1.5}#wl .cv{margin:10px 0 14px;padding:12px 14px;border-radius:12px;background:#fff7e6;border:1px solid #f0d49a;color:#1f1a12;font-size:14.5px;line-height:1.5}#wl .cv p{margin:6px 0 0}#wl .cv .acts{margin-top:8px}#wl .chapo{margin:18px 0 6px;padding:14px 16px;border-radius:14px;background:linear-gradient(180deg,#fff7df,#fffdf6);border:1px solid #ecd8a2}#wl .ch-t{font-weight:700;font-size:15.5px;color:#1f1a12}#wl .ch-s{font-size:13.5px;color:#6b604c;margin-top:4px;line-height:1.5}#wl .chapo mark{background:#c9f2d7;color:#0f3d22;padding:1px 3px;border-radius:3px}#wl label.chk{display:flex;gap:8px;align-items:baseline;margin:7px 0;font-size:14px;cursor:pointer}#wl label.chk input{transform:translateY(2px)}#wl .cit-ed summary{cursor:pointer;font-size:13.5px;color:#6b604c;margin:6px 0}\
#wl .caisse{margin:12px 0;padding:14px 16px;border-radius:16px;background:radial-gradient(120% 140% at 0% 0%,rgba(255,200,80,.16),rgba(255,200,80,.03) 60%);border:1px solid rgba(255,200,80,.35)}#wl .cz-h{display:flex;justify-content:space-between;gap:8px;align-items:center;font-size:13.5px}#wl .cz-n{font-size:34px;font-weight:800;color:#ffd77a;margin-top:6px;display:flex;align-items:baseline;gap:10px}#wl .cz-n small{font-size:15px;font-weight:600;color:rgba(243,236,224,.75)}#wl .cz-s{font-size:12.5px;color:rgba(243,236,224,.58)}#wl .cz-l{padding:10px 12px;margin:8px 0;border-radius:12px;background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.08)}#wl .cz-d{margin-top:14px;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.025);border:1px solid rgba(255,255,255,.07);font-size:13.5px}#wl .fa-ed{margin-top:10px;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.04);border:1px dashed rgba(255,255,255,.18)}#wl .fa-ed label{display:block;font-size:12.5px;color:rgba(243,236,224,.6);margin:8px 0 4px}#wl .cz-d summary{cursor:pointer;font-weight:600}#wl .cz-d p{color:rgba(243,236,224,.75);line-height:1.6}\
" + PHL_CSS.confirmer + "\
#wl .bub.bot{background:rgba(255,190,90,.08);border-color:rgba(255,190,90,.35);border-left:3px solid rgba(255,190,90,.8)}#wl .bub.bot .who{color:#ffcf8a;font-weight:600}\
#wl .box.iv{margin:14px 0 4px;border-color:rgba(0,255,119,.35);background:rgba(0,255,119,.05)}#wl .ivl{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:10px;padding-top:10px;border-top:1px solid rgba(255,255,255,.07)}#wl .ivl span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\
#wl .bub .who{font-size:11.5px;color:rgba(243,236,224,.55);margin-bottom:3px;white-space:normal}\
#wl .composer{position:sticky;bottom:0;padding:12px 0;background:linear-gradient(0deg,#0b0a08 70%,rgba(11,10,8,0));max-width:760px}\
#wl .feed .it{display:flex;gap:10px;padding:8px 6px;border-bottom:1px solid rgba(255,255,255,.05);font-size:13.5px}\
#wl .feed .it .t{font-family:'JetBrains Mono',monospace;font-size:11.5px;color:rgba(243,236,224,.45);min-width:78px;padding-top:2px}\
#wl .doc{position:fixed;inset:0;z-index:12;background:rgba(5,4,3,.86);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);display:none;overflow-y:auto;-webkit-overflow-scrolling:touch}#wl .doc.open{display:block}\
#wl .prep{max-width:760px;margin:16px auto 80px;padding:20px 22px 22px;background:#14110c;border:1px solid rgba(0,255,119,.22);border-radius:18px;box-shadow:0 30px 80px rgba(0,0,0,.55),inset 0 1px 0 rgba(0,255,119,.08)}#wl .dtop .pp-x{margin-left:auto;flex:0 0 auto}#wl .pp-k{display:flex;align-items:center;gap:8px;font:700 11.5px 'JetBrains Mono',ui-monospace,monospace;letter-spacing:.18em;text-transform:uppercase;color:#00ff77}#wl .pp-dot{width:8px;height:8px;border-radius:50%;background:#00ff77;box-shadow:0 0 10px #00ff77;animation:wlPpPulse 1.1s ease-in-out infinite}#wl .pp-ti{margin:6px 0 14px;font-weight:800;font-size:19px;line-height:1.3;color:#f3ece0}#wl .pp-pg{margin:4px 0 12px}#wl .pp-bar{position:relative;height:8px;border-radius:99px;background:rgba(255,255,255,.07);overflow:hidden}#wl .pp-bar i{position:absolute;left:0;top:0;bottom:0;border-radius:99px;background:linear-gradient(90deg,#18b45f,#00ff77);transition:width 1s linear}#wl .pp-pg.on .pp-bar i:after{content:'';position:absolute;inset:0;background:linear-gradient(90deg,transparent,rgba(255,255,255,.55),transparent);animation:wlPpScan 1.6s linear infinite}#wl .pp-meta{display:flex;justify-content:space-between;margin-top:6px;font:12px 'JetBrains Mono',ui-monospace,monospace;color:rgba(243,236,224,.6)}#wl .pp-el{color:#9fffc8;font-weight:700}#wl .pp-log{list-style:none;margin:8px 0 6px;padding:0;display:flex;flex-direction:column;gap:2px}#wl .pp-log li{display:grid;grid-template-columns:46px 26px 1fr;align-items:baseline;gap:6px;padding:7px 10px;border-radius:10px;transition:background .3s,opacity .3s}#wl .pp-log li.wait{opacity:.38}#wl .pp-log li.run{background:rgba(0,255,119,.07);box-shadow:inset 2px 0 0 #00ff77}#wl .pp-log li.ok .pp-lt:after{content:' ✓';color:#3dffa0;font-weight:800}#wl .pp-log li.ko{background:rgba(255,61,90,.1);box-shadow:inset 2px 0 0 #ff3d5a}#wl .pp-log li.run .pp-lt:after{content:'';display:inline-block;width:7px;height:14px;margin-left:6px;vertical-align:-2px;background:#00ff77;animation:wlPpCaret 1s steps(2) infinite}#wl .pp-s{font:11.5px 'JetBrains Mono',ui-monospace,monospace;color:rgba(243,236,224,.45)}#wl .pp-ic{font-size:15px}#wl .pp-l{font-size:14.5px;line-height:1.4;color:#f3ece0}#wl .pp-l small{display:block;font-size:12.5px;color:rgba(243,236,224,.55)}#wl .pp-long{margin:6px 0;padding:9px 12px;border-radius:10px;background:rgba(255,176,32,.08);border:1px solid rgba(255,176,32,.35);font-size:13.5px;line-height:1.5;color:#ffe0a3}#wl .prep p.muted{font-size:13px!important;line-height:1.5!important}#wl .pp-n{font-size:13px;margin:8px 0 0}#wl .pp-det summary{cursor:pointer;font-size:13px;color:rgba(243,236,224,.6);margin:2px 0 4px}#wl .pp-fin{margin:10px 0 4px;padding:10px 12px;border-radius:12px;background:rgba(0,255,119,.08);border:1px solid rgba(0,255,119,.35);color:#c9ffe0;font-size:14.5px;line-height:1.5}#wl .pp-h{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin:18px 0 4px}#wl .pp-h>b{font-size:16px;color:#f3ece0}#wl .pp-c.in{animation:wlPpIn .55s cubic-bezier(.2,.8,.2,1) both}#wl .dcard:focus-visible{outline:2px solid #00ff77;outline-offset:2px}@keyframes wlPpIn{from{opacity:0;transform:translateY(14px) scale(.97);filter:blur(3px)}to{opacity:1;transform:none;filter:none}}@keyframes wlPpScan{from{transform:translateX(-100%)}to{transform:translateX(100%)}}@keyframes wlPpPulse{50%{opacity:.35}}@keyframes wlPpCaret{50%{opacity:0}}@media (max-width:720px){#wl .prep{margin:10px 8px 60px;padding:16px 14px 18px;border-radius:16px}#wl .pp-ti{font-size:17px}#wl .pp-log li{grid-template-columns:40px 22px 1fr;padding:7px 6px}}@media (prefers-reduced-motion:reduce){#wl .pp-c.in,#wl .pp-dot,#wl .pp-pg.on .pp-bar i:after,#wl .pp-log li.run .pp-lt:after{animation:none}}\
#wl .qbox input,#wl .qbox input.in{padding-left:40px!important}#wl .qbox:before{left:13px!important;line-height:1;z-index:1}#wl .nom-l{color:inherit!important;text-decoration:none;border-bottom:1px dotted currentColor;cursor:pointer}#wl .nom-l:hover{text-decoration:none;border-bottom-style:solid}#wl .nom-i{display:inline-block;margin-left:4px;font:700 10px/1 Inter,sans-serif;opacity:.6;vertical-align:2px;border-bottom:0}#wl .nom-i.li{padding:2px 3px;border-radius:3px;background:#0a66c2;color:#fff!important;opacity:.9}#wl .nom-l.nom-q .nom-i{font-size:10px}#wl .src-l{font-size:12.5px;color:#3dffa0!important;margin-left:6px;white-space:nowrap}#wl .paper .src-l,#wl .dcard .src-l{color:#0a7a45!important}#wl .src-w{margin:-6px 0 10px;font-family:Inter,sans-serif}#wl .pp-att{display:inline-block;animation:wlPpPulse 2.4s ease-in-out infinite}#wl .pp-log.r li{grid-template-columns:26px 1fr}#wl .pp-cts{display:flex;flex-direction:column;gap:8px;margin:8px 0 4px}#wl .pp-ct{padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.09);border-left:3px solid rgba(0,255,119,.5);animation:wlPpIn .45s cubic-bezier(.2,.8,.2,1) both}#wl .pp-ct.ok{border-left-color:#3dffa0}#wl .pp-ct.ko{border-left-color:#ff3d5a;background:rgba(255,61,90,.06)}#wl .pp-ct.deja{border-left-color:#7fb2ff;opacity:.8}#wl .pp-ct-h{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px}#wl .pp-ct-h b{font-size:15px;color:#f3ece0}#wl .pp-ct-h>span{font-size:13px;color:rgba(243,236,224,.62)}#wl .pp-ct-m{font-size:12.5px;color:rgba(243,236,224,.6);margin-top:3px;word-break:break-word}#wl .pp-ct-s{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}#wl .pp-ct-s span{font-size:12.5px;padding:3px 9px;border-radius:99px;border:1px solid rgba(255,255,255,.12);color:rgba(243,236,224,.5)}#wl .pp-ct-s span.run{border-color:rgba(0,255,119,.55);color:#9fffc8;background:rgba(0,255,119,.08);animation:wlPpPulse 1.6s ease-in-out infinite}#wl .pp-ct-s span.ok{border-color:rgba(61,255,160,.4);color:#c9ffe0}#wl .pp-ct-s span.ok:before{content:'✓ ';font-weight:800}#wl .pp-ct-s span.ko{border-color:rgba(255,61,90,.5);color:#ffb3c0}#wl .pp-ct-e{margin-top:8px;font-size:13px;color:#ffb3c0;display:flex;flex-wrap:wrap;align-items:center;gap:8px}#wl .enqs{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:10px;margin:8px 0}#wl .enq{padding:12px 14px;border-radius:14px;background:#14110c;border:1px solid rgba(255,255,255,.09);display:flex;flex-direction:column;gap:7px;min-width:0}#wl .enq.flash{border-color:rgba(0,255,119,.6)}#wl .enq-t{font-weight:700;font-size:15px;line-height:1.35;color:#f3ece0!important}#wl .enq-t:hover{text-decoration:underline}#wl .enq>.tag{align-self:flex-start}#wl .eb{display:flex;gap:3px;height:8px}#wl .eb i{flex:1;border-radius:3px;background:#d9e5f6}#wl .eb i.a{background:#f6c56b}#wl .eb i.b{background:#8fb3ea}#wl .eb i.g{background:#4fdc8e}#wl .eb i.c{background:#18b45f}#wl .eb i.r{background:#ff7f8f}#wl .enq-l{font-size:13px;color:rgba(243,236,224,.75)}#wl .enq-n{font-size:13px;color:rgba(243,236,224,.85);line-height:1.6}#wl .enq-n .sep{margin:0 6px;opacity:.4}#wl .enq-a{gap:6px;margin-top:2px}#wl .seg.arts-seg{display:flex;flex-wrap:wrap;margin:4px 0 2px}#wl .seg.arts-seg button{flex:1 1 auto;white-space:nowrap}#wl .seg .n{display:inline-block;min-width:20px;margin-left:4px;padding:0 6px;border-radius:99px;background:rgba(255,255,255,.08);font-size:12px}@media (max-width:720px){#wl .enqs{grid-template-columns:1fr}#wl .seg.arts-seg button{padding:7px 8px!important;font-size:12.5px!important}}\
#wl .mb-h{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 12px}#wl label.mb-chk{display:inline-flex!important;align-items:center;gap:6px;margin:0!important;font:500 12.5px Inter,system-ui,sans-serif!important;text-transform:none!important;letter-spacing:normal!important;color:rgba(243,236,224,.75);cursor:pointer}#wl label.mb-chk input{width:15px;height:15px;margin:0!important;accent-color:#18b45f}#wl .als{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:6px;margin:6px 0 10px}#wl .al{display:flex;align-items:center;gap:10px;padding:7px 9px;border-radius:10px;background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.08);cursor:pointer;min-width:0}#wl .al:hover{border-color:rgba(0,255,119,.35)}#wl .al.sel{border-color:rgba(255,190,90,.6);background:rgba(255,190,90,.07)}#wl .al-v{flex:0 0 auto;width:44px;height:44px;border-radius:7px;object-fit:cover;display:block}#wl .al-v0{display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,.05);font-size:18px}#wl .al-c{flex:1;min-width:0}#wl .al-t{font-weight:650;font-size:13.5px;line-height:1.3;color:#f3ece0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}#wl .al-m{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin-top:3px}#wl .al-m .tag{font-size:10.5px!important;padding:1px 6px!important}#wl .al-d{font-size:11.5px;color:rgba(243,236,224,.5);margin-left:2px}#wl .al-a{flex:0 0 auto;display:flex;align-items:center;gap:4px}#wl .al-i{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:8px;border:1px solid rgba(255,255,255,.12);text-decoration:none!important;font-size:14px}#wl .al-i:hover{border-color:rgba(0,255,119,.45)}#wl .btn.small.al-b{min-width:30px;height:30px;padding:0 7px!important;font-size:12.5px!important;white-space:nowrap}@media (max-width:720px){#wl .als{grid-template-columns:1fr}}\
#wl.wl-verrou>.top,#wl.wl-verrou>.tabs,#wl.wl-verrou>.wrap,#wl.wl-verrou>.panel,#wl.wl-verrou>.panelbg,#wl.wl-verrou>.doc{filter:blur(18px) saturate(.6);pointer-events:none;user-select:none}#wl .cs-bg{position:fixed;inset:0;z-index:90;overflow-y:auto;-webkit-overflow-scrolling:touch;background:rgba(5,4,3,.78);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);padding:16px}#wl .cs{max-width:720px;margin:12px auto 40px;padding:26px 26px 22px;border-radius:18px;background:#14110c;border:1px solid rgba(0,255,119,.25);box-shadow:0 30px 90px rgba(0,0,0,.6)}#wl .cs-k{font:700 11px 'JetBrains Mono',ui-monospace,monospace;letter-spacing:.16em;text-transform:uppercase;color:#00ff77}#wl .cs-t{margin:8px 0 2px!important;font:800 24px/1.2 Inter,system-ui,sans-serif!important;color:#f3ece0!important;letter-spacing:normal!important;text-transform:none!important}#wl .cs-v{font:12.5px 'JetBrains Mono',ui-monospace,monospace;color:rgba(243,236,224,.6)}#wl .cs-x{margin:16px 0;padding:16px 18px;border-radius:12px;background:#1b1711;border:1px solid rgba(243,236,224,.14);color:#efe6d6;max-height:46vh;overflow:auto;font:15px/1.6 Georgia,'Iowan Old Style',serif}#wl .cs-x p,#wl .cs-x li,#wl .cs-x ol{color:#efe6d6!important;text-shadow:none!important}#wl .cs-x p{margin:0 0 10px}#wl .cs-h{margin:14px 0 4px!important;font:700 13px Inter,sans-serif!important;letter-spacing:.06em!important;text-transform:uppercase!important;color:#9fe8b4!important;text-shadow:none!important}#wl .cs-ol{margin:0 0 6px;padding-left:26px}#wl .cs-ol li{margin:3px 0}#wl .cs-who{font-size:13.5px;color:rgba(243,236,224,.75);margin:6px 0 10px}#wl label.cs-chk{display:flex!important;gap:10px;align-items:flex-start;margin:10px 0!important;padding:12px 14px!important;border-radius:12px;border:1px solid rgba(0,255,119,.35);background:rgba(0,255,119,.06);font:600 15px/1.4 Inter,sans-serif!important;color:#f3ece0!important;text-transform:none!important;letter-spacing:normal!important;cursor:pointer}#wl label.cs-chk input{width:20px;height:20px;margin:0!important;flex:0 0 auto;accent-color:#18b45f}#wl .cs-l{display:block;margin:14px 0 6px!important;font:600 13px Inter,sans-serif!important;color:rgba(243,236,224,.85)!important;text-transform:none!important;letter-spacing:normal!important}#wl input.cs-in{width:100%!important;box-sizing:border-box;padding:12px 14px!important;border-radius:10px!important;border:1px solid #3a3020!important;background:#16120d!important;color:#f3ece0!important;-webkit-text-fill-color:#f3ece0!important;font:17px Inter,sans-serif!important}#wl input:-webkit-autofill,#wl input:-webkit-autofill:hover,#wl input:-webkit-autofill:focus,#wl textarea:-webkit-autofill{-webkit-box-shadow:0 0 0 1000px #16120d inset!important;box-shadow:0 0 0 1000px #16120d inset!important;-webkit-text-fill-color:#f3ece0!important;caret-color:#f3ece0!important;transition:background-color 9999s}#wl .cs-pad{position:relative;border-radius:12px;background:#fff;border:2px dashed #c9bfa8;overflow:hidden}#wl .cs-pad canvas{display:block;width:100%;height:180px;touch-action:none;cursor:crosshair}#wl .cs-ligne{position:absolute;left:18px;right:18px;bottom:42px;border-bottom:1px solid #d8cdb5;pointer-events:none}#wl .btn.cs-eff{position:absolute;right:8px;top:8px;background:#f3ece0!important;color:#1f1a12!important;-webkit-text-fill-color:#1f1a12!important;border-color:#d8cdb5!important}#wl .cs-err{min-height:20px;margin:10px 0 4px;color:#ff9aa8;font-size:13.5px}#wl .btn.cs-go{display:block;width:100%!important;box-sizing:border-box;padding:14px!important;font-size:16px!important;margin-top:6px}#wl .btn.cs-go[disabled]{opacity:.4}#wl .cs-pied{margin:12px 0 0;font-size:12px;line-height:1.5;color:rgba(243,236,224,.55)}#wl .cs-ap{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin:-8px -8px 16px;padding:10px 12px;border-radius:12px;background:rgba(255,176,32,.12);border:1px solid rgba(255,176,32,.5);color:#ffe0a3;font-size:13.5px}#wl .cs-fait{text-align:center}#wl .cs-ok-ic{font-size:44px;margin:14px 0 4px}#wl .cs-date{font-size:17px;color:#f3ece0;margin:10px 0 4px}#wl .cs-j{margin:12px 0 4px;padding-top:10px;border-top:1px solid rgba(255,255,255,.08)}#wl .cs-jn{font-weight:700;margin-bottom:6px}#wl .cs-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:6px 0;padding:8px;border-radius:10px;background:rgba(255,255,255,.035)}#wl .cs-sigmini{width:120px;height:40px;object-fit:contain;background:#fff;border-radius:6px;border:1px solid #d8cdb5}#wl .tag.eq-test{background:rgba(255,176,32,.18)!important;color:#ffc861!important;border-color:rgba(255,176,32,.55)!important;font-weight:800;letter-spacing:.06em}#wl .eq-m{margin:10px 0;padding:12px;border-radius:12px;background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.08)}#wl .eq-m.off{opacity:.62}#wl .eq-h{display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap}#wl .eq-b{gap:6px;flex-wrap:wrap;margin:0}#wl .eq-f{margin-top:12px;padding-top:12px;border-top:1px solid rgba(255,255,255,.08)}#wl .eq-ft{font-weight:800;margin-bottom:4px}#wl .eq-f label{display:block;margin:10px 0 4px;font-size:13px;font-weight:600}#wl .eq-f .in{width:100%;box-sizing:border-box}#wl .eq-f textarea.in{min-height:66px;font:14px/1.45 Inter,system-ui,sans-serif;resize:vertical}#wl .eq-2{display:grid;grid-template-columns:1fr 1fr;gap:10px}#wl .eq-f label.eq-chk{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:12px}#wl .eq-f label.eq-chk input{width:18px;height:18px;margin:0}#wl #wl-equipe>.eq-f{padding:12px;border-radius:12px;background:rgba(0,255,119,.05);border:1px solid rgba(0,255,119,.25)}#wl .bx-m{margin:10px 0;padding:12px;border-radius:12px;background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.08)}#wl .bx-m.off{opacity:.62}#wl .bx-m.sys{background:rgba(255,255,255,.02);border-style:dashed}#wl .bx-h{display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap}#wl .bx-i{min-width:0;flex:1 1 260px}#wl .tel{position:fixed;right:16px;bottom:16px;width:min(430px,calc(100vw - 32px));max-height:min(680px,calc(100vh - 90px));z-index:15;display:none;flex-direction:column;background:#120f0b;border:1px solid rgba(0,255,119,.35);border-radius:18px;box-shadow:0 24px 70px rgba(0,0,0,.6);overflow:hidden}#wl .tel.open{display:flex}#wl .tel-h{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid rgba(255,255,255,.08)}#wl .tel-h .em{font-size:22px}#wl .tel-h .nm{font-weight:700}#wl .tel-h .st{font-size:12px;color:rgba(243,236,224,.6)}#wl .tel-h .x{cursor:pointer;font-size:18px;padding:4px 8px}#wl .tel-fil{flex:1 1 auto;overflow-y:auto;padding:12px;max-width:none;min-height:120px}#wl .tel-fil .bub{max-width:94%}#wl .tel-c{padding:10px 12px 12px;border-top:1px solid rgba(255,255,255,.08)}#wl .tel-c textarea{width:100%;resize:vertical;min-height:52px}#wl .tel-a{margin-top:8px;padding:8px 10px;border-radius:10px;background:rgba(0,0,0,.22);border:1px solid rgba(255,255,255,.1);white-space:normal}#wl .tel-a ol,#wl .tel-a ul{margin:6px 0 4px 18px;padding:0}#wl .tel-a p{margin:6px 0}#wl .tel-ab{gap:6px;margin-top:6px;flex-wrap:wrap;align-items:center}#wl .bub.tel-tr{border-style:dashed}\
#wl .su-cible{margin:8px 0;padding:8px 10px;border-radius:10px;background:rgba(0,255,119,.07);border:1px solid rgba(0,255,119,.3);font-size:13.5px}#wl .su-res{margin-top:10px;padding:10px;border-radius:12px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.08)}#wl .su-note{padding:8px 10px;border-radius:8px;background:rgba(255,190,90,.08);border:1px solid rgba(255,190,90,.3)}\
#wl button.su-o{display:block;width:100%!important;text-align:left;margin:6px 0!important;padding:9px 12px!important;border-radius:10px!important;border:1px solid rgba(255,255,255,.16)!important;background:rgba(255,255,255,.04)!important;color:#f3ece0!important;-webkit-text-fill-color:#f3ece0!important;font:500 14px Inter,system-ui,sans-serif!important;text-transform:none!important;letter-spacing:normal!important;box-shadow:none!important;cursor:pointer;white-space:normal}\
#wl button.su-o:hover{border-color:rgba(255,255,255,.32)!important}#wl button.su-o.on{border:2px solid #00ff77!important;background:rgba(0,255,119,.12)!important}#wl button.su-o.on::before{content:'✓ ';color:#00ff77;font-weight:800}#wl button.su-ang b{display:block;margin-bottom:3px}#wl button.su-ang span{display:block;font-size:13.5px;opacity:.85}\
#wl .bub.attente{opacity:.65}#wl .bub.attente.ko{opacity:1;border-color:rgba(255,80,100,.55);background:rgba(255,80,100,.08)}\
#wl .ecrit{min-height:18px;margin:6px 2px 0;font-size:12.5px;color:rgba(0,255,119,.75);font-style:italic}#wl .tel-att{opacity:.75;font-style:italic}#wl .tel-vide{padding:6px 2px;line-height:1.5}#wl .tel-b{margin-left:auto;font-size:16px!important;padding:4px 9px!important}#wl .tel-svg{cursor:pointer}#wl .tel-svg:hover circle{stroke:#00ff77}#wl .info-svg{cursor:pointer;opacity:.45;transition:opacity .15s}#wl .info-svg:hover,#wl .info-svg:focus,#wl .ag:hover .info-svg{opacity:1}#wl .info-svg:focus{outline:none}#wl .info-svg:focus circle+circle{stroke:#00ff77;stroke-width:2}@media (hover:none){#wl .info-svg{opacity:.7}}#wl .if-bg{position:fixed;inset:0;z-index:80;display:flex;align-items:flex-start;justify-content:center;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:24px 16px;background:rgba(5,4,3,.72);opacity:0;transition:opacity .15s}#wl .if-bg.on{opacity:1}#wl .if{position:relative;width:min(640px,100%);margin:auto 0;padding:22px 22px 18px;border-radius:18px;background:#120f0b;border:1px solid rgba(0,255,119,.35);box-shadow:0 24px 70px rgba(0,0,0,.6);color:#f3ece0;outline:none;box-sizing:border-box}#wl .if-x{position:absolute;top:10px;right:10px;width:40px;height:40px;padding:0!important;border-radius:10px!important;border:1px solid rgba(255,255,255,.14)!important;background:transparent!important;color:#f3ece0!important;font-size:18px!important;line-height:1!important;cursor:pointer;box-shadow:none!important}#wl .if-h{display:flex;gap:12px;align-items:center;padding-right:44px}#wl .if-em{font-size:34px;line-height:1}#wl .if-k0{font:700 11px 'JetBrains Mono',ui-monospace,monospace;letter-spacing:.16em;text-transform:uppercase;color:#00ff77}#wl .if h2{margin:2px 0 0!important;font:800 22px/1.2 Inter,system-ui,sans-serif!important;color:#f3ece0!important;letter-spacing:normal!important;text-transform:none!important}#wl .if-s{font-size:13px;color:rgba(243,236,224,.6)}#wl .if-r{margin:14px 0 8px;font-size:16px;line-height:1.55}#wl .if-t2{margin:18px 0 8px!important;font:700 13px Inter,sans-serif!important;letter-spacing:.06em!important;text-transform:uppercase!important;color:rgba(243,236,224,.7)!important}#wl .if-k{margin:10px 0 3px;font-weight:700;font-size:12.5px;color:rgba(243,236,224,.7)}#wl .if-ex{margin:2px 0 6px 18px;padding:0;font-size:14.5px;line-height:1.5}#wl .if-ex li{margin:3px 0;font-style:italic}#wl .if-c{margin:8px 0;border:1px solid rgba(255,255,255,.1);border-radius:12px;background:rgba(255,255,255,.035)}#wl .if-c summary{cursor:pointer;padding:12px 14px;font-weight:700;font-size:15px;line-height:1.35}#wl .if-c[open] summary{border-bottom:1px solid rgba(255,255,255,.08)}#wl .if-cb{padding:4px 14px 12px;font-size:14.5px;line-height:1.5}#wl .if-cb p{margin:4px 0}#wl .if-tr{margin:4px 0 6px 18px;padding:0;font-size:14.5px;line-height:1.5}#wl .if-tr li{margin:4px 0}#wl .if-n{margin:8px 0;padding:9px 11px;border-radius:10px;background:rgba(255,176,32,.12);border:1px solid rgba(255,176,32,.38);font-size:14px;line-height:1.45}#wl .if-a{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}#wl .if-tabs{display:flex;gap:6px;overflow-x:auto;-webkit-overflow-scrolling:touch;margin:14px -4px 4px;padding:2px 4px 6px;scrollbar-width:thin}#wl .if-tab{flex:0 0 auto;min-height:40px;padding:8px 14px!important;border-radius:999px!important;border:1px solid rgba(255,255,255,.16)!important;background:rgba(255,255,255,.04)!important;color:#f3ece0!important;font:600 14px Inter,system-ui,sans-serif!important;cursor:pointer;white-space:nowrap;box-shadow:none!important;text-transform:none!important;letter-spacing:normal!important}#wl .if-tab.on{border-color:#00ff77!important;background:rgba(0,255,119,.12)!important;color:#c9ffe0!important}#wl .if-panel{margin-top:8px;padding-top:10px;border-top:1px solid rgba(255,255,255,.08)}#wl .if-h2{display:flex;gap:10px;align-items:center;font-size:17px}#wl .if-h2 .if-em{font-size:26px}@media (max-width:560px){#wl .if-bg{padding:0;align-items:flex-start}#wl .if{border-radius:18px 18px 0 0;margin:auto 0 0;padding:18px 16px 22px;min-height:60vh}#wl .if-x{position:sticky;top:8px;float:right;margin:-8px -6px 0 8px;z-index:2;background:#120f0b!important}#wl .if-a .btn{flex:1 1 100%}}#wl .ap{margin:16px 0;padding:14px 16px;border-radius:14px;border:1px solid rgba(10,122,69,.35);background:rgba(10,122,69,.06)}#wl .ap-h{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px}#wl .ap-h .x{cursor:pointer;padding:2px 8px}#wl .ap-aide{margin:8px 0;padding:9px 11px;border-radius:10px;background:rgba(255,176,32,.12);border:1px solid rgba(255,176,32,.38);font-size:14px;line-height:1.45}#wl .ap-aide ul{margin:6px 0 0 18px;padding:0}#wl .ap-s{font-size:12.5px;opacity:.75;line-height:1.45}#wl .ap-ok{display:flex;gap:10px;align-items:flex-start;margin:10px 0;cursor:pointer}#wl .ap-ok input{margin-top:4px;width:18px;height:18px;flex:0 0 auto}#wl .ap-live-h{display:flex;align-items:center;gap:6px;margin-bottom:6px}#wl .ap-rec{width:10px;height:10px;border-radius:50%;background:#ff3d5a;animation:wlmic 1.2s ease-in-out infinite}#wl .ap-live{min-height:120px;max-height:300px;overflow-y:auto;white-space:pre-wrap;padding:10px 12px;border-radius:10px;background:rgba(0,0,0,.05);border:1px solid rgba(0,0,0,.14);font-size:15px;line-height:1.5}#wl .ap-int{opacity:.55}#wl .autres-postes{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;margin:10px 0 0}#wl .canal-l{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;margin:6px 0 10px;font-size:14px}#wl .canal-l select{padding:4px 8px;border-radius:8px;border:1px solid rgba(0,0,0,.25);background:#fffdf7;color:#1f1a12;font:14px Inter,system-ui,sans-serif}#wl .ap-lang{display:flex;gap:8px;align-items:center;margin-top:6px;opacity:1}#wl .ap-audio{margin:8px 0;padding:8px 11px;border-radius:10px;background:rgba(10,122,69,.08);border:1px solid rgba(10,122,69,.28);font-size:13.5px;line-height:1.45}#wl .ap-coupe{margin:8px 0;padding:9px 11px;border-radius:10px;background:rgba(255,61,90,.1);border:1px solid rgba(255,61,90,.4);font-size:14px;line-height:1.45}#wl .ap-tr{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;margin:4px 0;font-size:13px}#wl .ap-tr audio{height:30px;max-width:100%}#wl .ap-liste{margin:12px 0;font-size:14px}#wl .ap-liste li{margin:4px 0}#wl .ap-lang select{padding:4px 8px;border-radius:8px;border:1px solid rgba(0,0,0,.25);background:#fffdf7;color:#1f1a12;font:14px Inter,system-ui,sans-serif}@media (max-width:720px){#wl .tel{right:0;left:0;bottom:0;width:100vw;max-height:88vh;border-radius:18px 18px 0 0}}#wl .bx-b{gap:6px;flex-wrap:wrap;margin:0}#wl .bx-err{margin-top:6px;padding:8px 10px;border-radius:8px;background:rgba(255,80,100,.1);border:1px solid rgba(255,80,100,.35);font-size:13px;color:#ffb3bf}#wl .tag.bx-sys{background:rgba(127,178,255,.14)!important;color:#a9c8ff!important;border-color:rgba(127,178,255,.45)!important}#wl .bx-t{margin:16px 0 4px;font-weight:800;font-size:13px;letter-spacing:.06em;text-transform:uppercase;opacity:.75}#wl .bx-f{margin-top:10px;padding-top:10px;border-top:1px solid rgba(255,255,255,.08)}#wl .bx-f label,#wl .bx-w label{display:block;margin:10px 0 4px;font-size:13px;font-weight:600}#wl .bx-f .in,#wl .bx-w .in{width:100%;box-sizing:border-box}#wl .bx-w{margin:10px 0;padding:14px;border-radius:14px;background:rgba(0,255,119,.05);border:1px solid rgba(0,255,119,.28)}#wl .bx-steps{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px}#wl .bx-steps span{font-size:12px;font-weight:700;padding:4px 10px;border-radius:999px;border:1px solid rgba(255,255,255,.14);opacity:.6}#wl .bx-steps span.on{opacity:1;border-color:#00ff77;color:#00ff77}#wl .bx-steps span.ok{opacity:.9;color:#7fe0a8}#wl .bx-choix{display:flex;gap:8px;flex-wrap:wrap}#wl .bx-c{padding:9px 14px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.04);color:inherit;font:600 14px Inter,system-ui,sans-serif;cursor:pointer}#wl .bx-c.on{border-color:#00ff77;background:rgba(0,255,119,.12);color:#c9ffe0}#wl .bx-note{margin-top:6px;padding:8px 10px;border-radius:8px;background:rgba(255,176,32,.1);border:1px solid rgba(255,176,32,.35)}#wl .bx-av{margin-top:12px}#wl .bx-av summary{cursor:pointer;font-weight:600;font-size:13px}#wl .bx-2{display:grid;grid-template-columns:1fr 110px;gap:10px}#wl .bx-nav{gap:8px;justify-content:space-between;margin-top:14px;flex-wrap:wrap}#wl .bx-adr{font-size:13px;opacity:.75;margin:6px 0 10px;word-break:break-all}#wl .bx-r{margin:8px 0;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.12);font-size:14px}#wl .bx-r div{margin-top:4px;font-size:13.5px;opacity:.9}#wl .bx-r.ok{border-color:rgba(0,255,119,.4);background:rgba(0,255,119,.07)}#wl .bx-r.ko{border-color:rgba(255,80,100,.45);background:rgba(255,80,100,.08)}#wl .bx-r.enc{opacity:.75}#wl .bx-roles{display:grid;grid-template-columns:1fr 1fr;gap:8px}#wl .bx-role{text-align:left;padding:10px 12px;border-radius:12px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.04);color:inherit;font:14px Inter,system-ui,sans-serif;cursor:pointer}#wl .bx-role>span:not(.tag){display:block;margin-top:4px;font-size:12.5px;opacity:.75}#wl .bx-role>.tag{margin-left:6px;font-size:11px;vertical-align:1px}#wl .bx-role.on{border-color:#00ff77;background:rgba(0,255,119,.12)}#wl .bx-role.bientot{opacity:.45;cursor:not-allowed}\
#wl button.bx-c,#wl button.bx-role{background:rgba(255,255,255,.04)!important;color:#f3ece0!important;-webkit-text-fill-color:#f3ece0!important;border:1px solid rgba(255,255,255,.18)!important;border-radius:10px!important;box-shadow:none!important;font-family:Inter,system-ui,sans-serif!important;text-transform:none!important;letter-spacing:normal!important;transition:background .15s,border-color .15s,transform .08s}\
#wl button.bx-c{padding:9px 14px!important;font-weight:600!important;font-size:14px!important}\
#wl button.bx-role{padding:10px 12px!important;font-weight:500!important;font-size:14px!important;border-radius:12px!important}\
#wl button.bx-c:hover,#wl button.bx-role:not(.bientot):hover{background:rgba(255,255,255,.09)!important;border-color:rgba(255,255,255,.32)!important}\
#wl button.bx-c:active,#wl button.bx-role:not(.bientot):active{transform:scale(.97)}\
#wl button.bx-c.on,#wl button.bx-role.on{background:rgba(0,255,119,.16)!important;border:2px solid #00ff77!important;color:#c9ffe0!important;-webkit-text-fill-color:#c9ffe0!important}\
#wl button.bx-c.on::before,#wl button.bx-role.on::before{content:'✓ ';font-weight:800;color:#00ff77}\
#wl button.bx-role.bientot{opacity:.45!important;cursor:not-allowed!important}#wl table.bx-recap{width:100%;border-collapse:collapse;margin:6px 0 10px;font-size:14px}#wl table.bx-recap td{padding:7px 8px;border-top:1px solid rgba(255,255,255,.08);vertical-align:top;word-break:break-word}#wl table.bx-recap td:first-child{width:34%;opacity:.7}@media (max-width:560px){#wl .bx-roles{grid-template-columns:1fr}#wl .bx-h>div:first-child{flex:1 1 100%!important}#wl .eq-2{grid-template-columns:1fr}#wl .eq-h>div:first-child{flex:1 1 100%!important}}@media (max-width:720px){#wl .cs-bg{padding:8px}#wl .cs{padding:18px 16px 16px;margin:6px auto 30px;border-radius:16px}#wl .cs-t{font-size:20px!important}#wl .cs-x{max-height:42vh;font-size:14.5px;padding:12px 14px}}\
#wl .rl-bg{z-index:60;padding-bottom:0}#wl .rl-bg .rl{width:min(820px,100%);padding:20px 20px 0;margin-bottom:0}#wl .rl-ti{margin:4px 0 2px!important;font:800 21px/1.25 Inter,system-ui,sans-serif!important;color:#f3ece0!important;padding-right:40px;letter-spacing:normal!important;text-transform:none!important}#wl .rl-res{margin:12px 0 8px;font-size:15.5px;line-height:1.55}#wl .rl-chips{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 4px}#wl .rl-ok{margin:10px 0;padding:10px 12px;border-radius:10px;background:rgba(0,255,119,.08);border:1px solid rgba(0,255,119,.35);font-size:14px;line-height:1.5}\
#wl .rl-i{margin:8px 0;padding:10px 12px;border-radius:12px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.035);transition:opacity .15s}#wl .rl-i.off{opacity:.5}#wl .rl-c{display:flex;gap:10px;align-items:flex-start;cursor:pointer;font-size:14.5px;line-height:1.4}#wl .rl-c input{width:20px;height:20px;flex:0 0 auto;margin:0;accent-color:#00ff77}#wl .rl-tags{display:flex;flex-wrap:wrap;gap:5px;margin:6px 0 0 30px}#wl .rl-d{margin:8px 0 2px;padding:9px 11px;border-radius:9px;background:rgba(0,0,0,.25);font-size:14.5px;line-height:1.6;white-space:normal;word-break:break-word}\
#wl .rl-d del{background:rgba(255,80,100,.22);color:#ffc2cb;text-decoration:line-through;text-decoration-color:rgba(255,120,140,.8);border-radius:3px;padding:0 1px}#wl .rl-d ins{background:rgba(0,255,119,.18);color:#c9ffe0;text-decoration:none;border-radius:3px;padding:0 1px}#wl .rl-det summary{cursor:pointer;font-size:12.5px;opacity:.75;margin-top:4px}#wl .rl-src{margin-top:6px;font-size:12.5px;word-break:break-all}#wl .rl-src a{color:#7fe0a8}\
#wl .rl-g{margin:10px 0;padding:10px 12px;border-radius:12px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.035)}#wl .rl-gn{margin:6px 0;font-size:14px;line-height:1.5}#wl .rl-gi{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin:8px 0}#wl .rl-gi figure{margin:0}#wl .rl-gi img{width:100%;border-radius:8px;background:#fff;display:block}#wl .rl-gi figcaption{font-size:12px;opacity:.7;text-align:center;margin-top:3px}#wl .rl-s{padding:7px 0;border-bottom:1px solid rgba(255,255,255,.06);font-size:13.5px;word-break:break-word}#wl .rl-s a{color:#7fe0a8}\
#wl .rl-f{position:sticky;bottom:0;margin:16px -20px 0;padding:12px 20px 14px;background:linear-gradient(0deg,#120f0b 80%,rgba(18,15,11,.9));border-top:1px solid rgba(255,255,255,.08);border-radius:0 0 18px 18px}#wl .rl-f .btn[disabled]{opacity:.45;cursor:not-allowed}#wl button.rl-o[disabled]{cursor:default;opacity:.8}#wl .rl-bulk{margin:6px 0 10px;padding:10px 12px;border-radius:12px;background:rgba(0,255,119,.06);border:1px solid rgba(0,255,119,.3)}#wl .rl-auto{padding:10px 12px;border-radius:12px;border:1px solid rgba(255,255,255,.12)}#wl .rl-jours{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}#wl .rl-jours .bx-c{min-width:52px;text-align:center}#wl label.rl-h{display:flex;gap:8px;align-items:center;font-size:14px}#wl label.rl-h .in{width:auto}\
@media (max-width:560px){#wl .rl-bg .rl{padding:16px 14px 0}#wl .rl-f{margin:14px -14px 0;padding:10px 14px 14px;border-radius:0}#wl .rl-f .btn.go{flex:1 1 100%}}\
#wl .dtop{position:sticky;top:0;z-index:3;display:flex;align-items:center;gap:10px;padding:10px 14px;background:rgba(11,10,8,.92);border-bottom:1px solid rgba(255,190,90,.18)}\
#wl .dtop .em{font-size:24px}#wl .dtop .nm{font-weight:800;font-size:15px;line-height:1.2}#wl .dtop .st{font-size:12px;color:rgba(243,236,224,.6)}\
#wl .dtop .x{margin-left:auto;cursor:pointer;font-size:24px;color:rgba(243,236,224,.75);padding:2px 10px}\
#wl .paper{max-width:820px;margin:14px auto 80px;background:#f8f4ea;color:#1f1a12;border-radius:6px;box-shadow:0 30px 80px rgba(0,0,0,.6);padding:34px 42px 40px;font-family:Georgia,'Iowan Old Style','Times New Roman',serif;font-size:17px;line-height:1.6}\
#wl .paper *{text-shadow:none!important;letter-spacing:normal}\
#wl .paper .kick{font-family:Inter,sans-serif;font-size:11.5px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:#7a6e58}\
#wl .paper h1{font-size:26px;line-height:1.2;margin:8px 0 6px;font-weight:700;color:#1f1a12!important;-webkit-text-fill-color:#1f1a12!important;font-family:Georgia,serif!important;text-transform:none!important;background:none!important}\
#wl .paper h1::before,#wl .paper h1::after,#wl .paper h2::before,#wl .paper h2::after{content:none!important}\
#wl .paper h2{font-family:Inter,sans-serif!important;font-size:12.5px;letter-spacing:.14em!important;text-transform:uppercase;color:#0a7a45!important;-webkit-text-fill-color:#0a7a45!important;margin:26px 0 8px;padding-top:14px;border-top:1px solid #ddd3bd;font-weight:800}\
#wl .paper p,#wl .paper li,#wl .paper .txt{color:#1f1a12!important;-webkit-text-fill-color:#1f1a12!important}\
#wl .paper .meta{font-family:Inter,sans-serif;font-size:13.5px;color:#5e5544;margin-bottom:16px}\
#wl .paper .txt{white-space:pre-wrap;word-wrap:break-word;font-size:16.5px}\
#wl .paper .lead{font-family:Inter,sans-serif;font-size:14px;background:#efe6d0;border-radius:8px;padding:10px 12px;margin:10px 0 14px;color:#3c3426}\
#wl .paper .warn{font-family:Inter,sans-serif;font-size:14px;background:#fff1d6;border-left:4px solid #e0a020;border-radius:0 8px 8px 0;padding:10px 12px;margin:10px 0;color:#4a3c1c}\
#wl .paper input.pin,#wl .paper textarea.pin{width:100%;background:#fff;color:#1f1a12;border:1px solid #d4c8ad;border-radius:8px;padding:10px 11px;font:16px Inter,system-ui,sans-serif;-webkit-text-fill-color:#1f1a12}\
#wl .paper textarea.pin{min-height:120px;resize:vertical;line-height:1.5}#wl .paper textarea.pin.big{min-height:380px;font:16px Georgia,'Iowan Old Style',serif}\
#wl .paper input.pin.sub{font-weight:700;font-size:18px}\
#wl .paper label{display:block;font-family:Inter,sans-serif;font-size:12.5px;color:#6b604b;margin:12px 0 4px;font-weight:700}\
#wl .paper .acts{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0 6px}\
#wl .paper .acts button,#wl .paper button.pb2{cursor:pointer;font:700 14px Inter,system-ui,sans-serif!important;text-transform:none!important;letter-spacing:normal!important;box-shadow:none!important;padding:10px 14px!important;border-radius:10px!important;border:1px solid #cbbf9f!important;background:#fff!important;color:#1f1a12!important;-webkit-text-fill-color:#1f1a12!important}\
#wl .paper .acts button.go{background:#0a7a45!important;border-color:#0a7a45!important;color:#fff!important;-webkit-text-fill-color:#fff!important}\
#wl .paper .acts button.red{color:#a3122a!important;-webkit-text-fill-color:#a3122a!important;border-color:#e6b8c0!important}\
#wl .paper .acts button[disabled]{opacity:.45;cursor:not-allowed}\
#wl .paper .cc-bar{font-family:Inter,sans-serif;font-size:13.5px;color:#5e5544;margin:2px 0 12px;display:flex;flex-wrap:wrap;align-items:center;gap:6px}\
#wl .paper button.cc-p{cursor:pointer;font:600 13px Inter,system-ui,sans-serif!important;text-transform:none!important;letter-spacing:normal!important;box-shadow:none!important;padding:5px 11px!important;border-radius:999px!important;border:1px solid #cbbf9f!important;background:#fff!important;color:#1f1a12!important;-webkit-text-fill-color:#1f1a12!important}\
#wl .paper button.cc-p.on{background:#1f1a12!important;border-color:#1f1a12!important;color:#fff!important;-webkit-text-fill-color:#fff!important}\
#wl .paper .cc-pop{flex-basis:100%;background:#fbf8f1;border:1px solid #d4c8ad;border-radius:10px;padding:10px 12px;margin-top:2px;color:#3c3426}#wl .paper .cc-pop .acts{margin:8px 0 4px}#wl .paper .cc-pop small{display:block;color:#6b604b;font-size:12.5px}\
#wl .paper .cc-dest{font-family:Inter,sans-serif;font-size:13.5px;background:#efe6d0;border-radius:8px;padding:8px 12px;margin:6px 0 10px;color:#3c3426}#wl .paper .cc-dest .acts{margin:6px 0 0}\
#wl .paper .wl-tr-bar{white-space:normal;display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;font:600 12.5px/1.35 Inter,system-ui,sans-serif;color:#5e5544!important;-webkit-text-fill-color:#5e5544!important;background:#efe6d0;border-radius:8px;padding:6px 8px 6px 10px;margin:0 0 10px}\
#wl .paper button.wl-tr-b{padding:5px 10px!important;font-size:12.5px!important;border-radius:8px!important}#wl .paper button.wl-tr-b[disabled]{opacity:.6;cursor:wait}\
#wl .paper .wl-trb-l{margin:8px 0 2px}#wl .paper .wl-trb-box{border:1px dashed #b9ab8a;border-radius:8px;background:#fbf8f1;padding:10px 12px;margin:8px 0}#wl .paper .wl-trb-box.vieux .wl-trb-t{opacity:.6}\
#wl .paper .wl-trb-t{white-space:pre-wrap;word-wrap:break-word;font-size:15.5px;line-height:1.5;color:#1f1a12!important;-webkit-text-fill-color:#1f1a12!important}\
#wl .paper .tl{font-family:Inter,sans-serif;font-size:13px;color:#5e5544;margin:0;padding:0;list-style:none}\
#wl .paper .tl li{padding:4px 0;border-bottom:1px dashed #e2d8c2;color:#5e5544!important;-webkit-text-fill-color:#5e5544!important}\
#wl .paper .prop{border:1px solid #d9ccb0;border-radius:10px;padding:12px;margin:10px 0;background:#fffdf7}\
#wl .paper .prop.sel{border-color:#0a7a45;box-shadow:0 0 0 2px rgba(10,122,69,.25)}\
#wl .paper .prop .ou{font-family:Inter,sans-serif;font-size:12.5px;color:#6b604b;margin-top:6px}\
#wl .paper .blk{cursor:pointer;font-family:Inter,sans-serif;font-size:13.5px;padding:8px 10px;border-radius:8px;border:1px solid transparent;color:#2c2618;display:flex;gap:10px}\
#wl .paper .blk:hover{background:#efe6d0}#wl .paper .blk.sel{border-color:#0a7a45;background:#e6f5ec}\
#wl .paper .blk .kd{flex:none;min-width:86px;font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:#8a7d62;padding-top:2px}\
#wl .paper .blk.h .tx{font-weight:800}#wl .paper .blk .tx{color:#2c2618!important;-webkit-text-fill-color:#2c2618!important}\
#wl .paper .ins{font-family:Inter,sans-serif;font-size:13px;color:#0a7a45;font-weight:800;padding:4px 10px}\
#wl .paper details summary{cursor:pointer;font-family:Inter,sans-serif;font-weight:700;font-size:14px;color:#0a7a45;padding:6px 0}\
#wl .paper a{color:#0a7a45!important;-webkit-text-fill-color:#0a7a45!important;text-decoration:underline}\
#wl .paper .tag{background:#efe6d0;color:#4a4130}#wl .paper .tag.g{background:#d9f3e3;color:#0a6a3c}#wl .paper .tag.a{background:#ffefcc;color:#8a5a00}#wl .paper .tag.b{background:#dde9fb;color:#1f4f8a}\
" + PHL_CSS.toast + "\
#wl .ag{cursor:pointer}#wl .ag:hover .deskTop{stroke:#ffbe5a;stroke-width:2.5}\
#wl .ag.on .bob{animation:wlbob 1.1s ease-in-out infinite}@keyframes wlbob{50%{transform:translateY(-2px)}}\
#wl .ag.on .scr{animation:wlscr 2.2s linear infinite}@keyframes wlscr{50%{opacity:.7}}\
#wl .ag .ledsvg.on{animation:wlpulse 1.2s ease-in-out infinite}\
#wl .cable{fill:none;stroke-linecap:round;stroke-linejoin:round}\
#wl .cable.live{stroke-dasharray:10 14;animation:wlflow 1.1s linear infinite}@keyframes wlflow{to{stroke-dashoffset:-24}}\
#wl .lbl{font-family:Inter,sans-serif;font-size:17px;font-weight:700;fill:#f3ece0}\
#wl .lbl2{font-family:Inter,sans-serif;font-size:13.5px;fill:rgba(243,236,224,.66)}\
#wl .roomname{font-family:'JetBrains Mono',monospace;font-size:13px;letter-spacing:.18em;fill:rgba(243,236,224,.32);text-transform:uppercase}\
#wl .pile{cursor:pointer}#wl .pile .fl{animation:wlfloat 3.2s ease-in-out infinite}@keyframes wlfloat{50%{transform:translateY(-4px)}}\
#wl .pile:hover .paperS{stroke:#00ff77;stroke-width:2}\
#wl .bulle{animation:wlfloat 2.4s ease-in-out infinite}\
#wl .here{animation:wlpulse 1.8s ease-in-out infinite}\
#wl input,#wl textarea,#wl select,#wl button{font-family:Inter,system-ui,-apple-system,sans-serif!important;letter-spacing:normal!important;text-transform:none!important;text-shadow:none!important;box-shadow:none;outline:none}\
#wl input.in,#wl textarea.in,#wl select.in{background:#16120d!important;color:#f3ece0!important;-webkit-text-fill-color:#f3ece0!important;border:1px solid #3a3020!important;border-radius:10px!important;padding:10px 11px!important;font-size:16px!important;line-height:1.45!important;width:100%!important;height:auto!important;min-height:0;margin:0!important}\
#wl textarea.in{min-height:72px!important}#wl .q textarea.in{min-height:54px!important}\
#wl input.in:focus,#wl textarea.in:focus,#wl select.in:focus{border-color:#00ff77!important;box-shadow:0 0 0 3px rgba(0,255,119,.15)!important}\
#wl .paper input.pin,#wl .paper textarea.pin{background:#fff!important;color:#1f1a12!important;-webkit-text-fill-color:#1f1a12!important;border:1px solid #d4c8ad!important;border-radius:8px!important;padding:10px 11px!important;font-size:16px!important;line-height:1.5!important;width:100%!important;height:auto!important;margin:0!important;box-shadow:none!important}\
#wl .paper textarea.pin{min-height:120px!important}#wl .paper textarea.pin.big{min-height:380px!important;font-family:Georgia,'Iowan Old Style',serif!important}\
#wl .paper input.pin.sub{font-weight:700!important;font-size:18px!important}\
#wl .paper input.pin:focus,#wl .paper textarea.pin:focus{border-color:#0a7a45!important;box-shadow:0 0 0 3px rgba(10,122,69,.18)!important}\
#wl .paper b,#wl .paper strong,#wl .paper .meta,#wl .paper label,#wl .paper .lead,#wl .paper .warn{-webkit-text-fill-color:currentColor!important;text-shadow:none!important}\
#wl .paper b,#wl .paper strong{color:inherit!important}#wl .paper .meta{color:#5e5544!important}#wl .paper label{color:#6b604b!important}\
#wl .paper .lead{color:#3c3426!important}#wl .paper .warn{color:#4a3c1c!important}#wl .paper .kick{color:#7a6e58!important;-webkit-text-fill-color:#7a6e58!important}\
#wl b,#wl strong{text-shadow:none}#wl .btn{font-family:Inter,system-ui,sans-serif!important;text-transform:none!important;letter-spacing:normal!important}\
#wl input[type=checkbox]{-webkit-appearance:checkbox!important;appearance:auto!important;width:18px!important;height:18px!important;min-height:0!important;padding:0!important;margin:0!important;background:none!important;border:none!important;accent-color:#00ff77;flex:none}\
#wl .btn{background:rgba(0,255,119,.08)!important;color:#bfffdc!important;-webkit-text-fill-color:#bfffdc!important;border:1px solid rgba(61,255,160,.35)!important;border-radius:10px!important;padding:8px 12px!important;font-size:14px!important;font-weight:600!important;line-height:1.2!important;width:auto!important;height:auto!important;min-height:0!important;margin:0!important;box-shadow:none!important}\
#wl .btn:hover{background:rgba(0,255,119,.16)!important}\
#wl .btn.go{background:#00ff77!important;color:#05170d!important;-webkit-text-fill-color:#05170d!important;border-color:#00ff77!important;font-weight:800!important}\
#wl .btn.amber{background:rgba(255,176,32,.12)!important;color:#ffe0a3!important;-webkit-text-fill-color:#ffe0a3!important;border-color:rgba(255,176,32,.5)!important}\
#wl .btn.red{background:rgba(255,61,90,.1)!important;color:#ffb3c0!important;-webkit-text-fill-color:#ffb3c0!important;border-color:rgba(255,61,90,.45)!important}\
#wl .btn.small{padding:5px 9px!important;font-size:12.5px!important;border-radius:8px!important}\
@media (max-width:720px){#wl{font-size:14.5px}#wl .top{flex-wrap:wrap;gap:8px;padding:10px 12px}#wl .chips{order:3;justify-content:flex-start;flex-basis:100%;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}#wl .chips::-webkit-scrollbar{display:none}#wl .clock{order:2;font-size:17px;margin-left:auto}#wl .wrap{padding:0 10px 60px}#wl .tabs{padding:5px 10px}#wl .tabs-in{display:flex;width:100%;gap:2px;padding:3px}#wl .tab{flex:1 1 0;min-width:0;flex-direction:column;gap:1px;padding:4px 4px 3px;font-size:11px;line-height:1.25}#wl .tab .ti{font-size:16px}#wl .tab{position:relative}#wl .tab .tl{position:static}#wl .tab .n{position:absolute;top:2px;left:calc(50% + 7px);margin:0;font-size:10px;min-width:16px;line-height:16px;padding:0 4px}#wl.wl-cache .top{transform:translateY(-100%)}#wl.wl-cache .tabs{top:0}#wl .panel{width:100vw;top:6vh;border-radius:18px 18px 0 0;border-left:none;border-top:1px solid rgba(255,190,90,.3);transform:translateY(105%)}#wl .panel.open{transform:none}#wl .floor svg{min-width:1100px}#wl .paper{margin:10px 8px 60px;padding:22px 16px 28px;font-size:16.5px}#wl .paper h1{font-size:22px}#wl .two{grid-template-columns:1fr}#wl .kan{grid-template-columns:repeat(4,82vw)}#wl button.clsr-h{top:auto;bottom:150px;padding:10px 6px}#wl .clsr-h .lb{display:none}#wl .clsr{width:100vw;top:8vh;border-left:none;border-top:1px solid rgba(255,190,90,.3);border-radius:18px 18px 0 0;transform:translateY(105%)}#wl .clsr.open{transform:none}}\
#wl .panel,#wl .doc,#wl .clsr,#wl .cs-bg,#wl .wrap,#wl .tel{overflow-wrap:anywhere;word-break:break-word}#wl .panel,#wl .doc,#wl .clsr,#wl .cs-bg{overflow-x:hidden;max-width:100%}#wl .panel pre,#wl .doc pre,#wl .clsr pre{white-space:pre-wrap}#wl .dtop>div,#wl .ph2>div,#wl .tl li,#wl .feed .it>span,#wl .dcard,#wl .pp-ct-h>*{min-width:0}#wl a.src-l.h-l{white-space:nowrap}\
";
  CSS += "#wl .kb-tabs{display:flex;gap:6px;margin:12px 0 10px;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:thin;padding-bottom:2px}#wl button.kb-tab{flex:0 0 auto;padding:8px 14px!important;border-radius:10px!important;border:1px solid rgba(255,255,255,.14)!important;background:transparent!important;color:rgba(243,236,224,.75)!important;-webkit-text-fill-color:currentColor!important;font:600 13.5px Inter,system-ui,sans-serif!important;cursor:pointer;text-transform:none!important;letter-spacing:normal!important;box-shadow:none!important;margin:0!important;width:auto!important;height:auto!important}#wl button.kb-tab.on{background:rgba(0,255,119,.14)!important;color:#9fffc8!important;border-color:rgba(0,255,119,.45)!important}#wl .kb-aide{margin:0 0 10px}#wl .kb-ps{display:block;margin-top:2px}#wl .kb-budget{display:flex;flex-wrap:wrap;gap:4px 16px;font-size:12.5px;color:rgba(243,236,224,.75);margin:0 0 6px}#wl .kb-budget i{font-style:normal;color:rgba(243,236,224,.5)}#wl .kb-jauge{height:6px;border-radius:99px;background:rgba(255,255,255,.08);overflow:hidden;margin:2px 0 10px}#wl .kb-jauge i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#18b45f,#00ff77)}#wl .kb-jauge.plein i{background:linear-gradient(90deg,#ffb020,#ff8a3d)}#wl .kb-bloc{margin:12px 0;padding:12px 14px;border-radius:12px;background:rgba(255,255,255,.025);border:1px solid rgba(255,255,255,.08)}#wl .kb-t{font-weight:700;font-size:14.5px;color:#f3ece0}#wl textarea.kb-ta{display:block;width:100%;box-sizing:border-box;min-height:200px;height:340px;max-height:85vh;resize:vertical;margin:8px 0 0;padding:12px 13px;background:#16120d;color:#f3ece0;-webkit-text-fill-color:#f3ece0;border:1px solid #3a3020;border-radius:10px;font:14px/1.55 'JetBrains Mono',ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;tab-size:2}#wl textarea.kb-ta:focus{outline:none;border-color:#00ff77;box-shadow:0 0 0 3px rgba(0,255,119,.15)}#wl textarea.kb-ta.wl-mef{opacity:.55}#wl .kb-ar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px}#wl .kb-mod{color:#ffd27a}#wl button.kb-tg{display:flex;align-items:center;gap:8px;width:100%!important;text-align:left;background:transparent!important;border:0!important;padding:2px 0!important;margin:0!important;color:#f3ece0!important;-webkit-text-fill-color:currentColor!important;font:700 14.5px Inter,system-ui,sans-serif!important;cursor:pointer;text-transform:none!important;letter-spacing:normal!important;box-shadow:none!important;flex-wrap:wrap;height:auto!important}#wl button.kb-tg .set-s{font-weight:400;margin:0}#wl .kb-ch{display:inline-block;width:14px;color:rgba(243,236,224,.6)}#wl .kb-src{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 10px;align-items:center;padding:10px 0;border-top:1px solid rgba(255,255,255,.07)}#wl .kb-src .kb-n{min-width:0}#wl .kb-src .kb-n b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13.5px;color:#f3ece0}#wl .kb-src .kb-n .set-s{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:1px}#wl .kb-src .kb-b{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}#wl .kb-src .kb-e{grid-column:1/-1}#wl .kb-src .tag{white-space:normal}#wl .kb-file{position:relative;overflow:hidden;cursor:pointer;display:inline-block}#wl .kb-file input{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%;height:100%;font-size:0}#wl .kb-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:10px 0 6px}#wl .kb-row .in{flex:1 1 220px;min-width:0;width:auto!important}#wl .kb-glob{margin-top:4px}#wl .kb-prog{margin:8px 0;padding:8px 12px;border-radius:10px;background:rgba(0,255,119,.07);border:1px solid rgba(0,255,119,.25);font-size:13px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;color:#f3ece0}#wl .kb-envois{margin:6px 0}#wl .kb-mem{margin:10px 0;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.08)}#wl .kb-mh{display:flex;gap:6px 10px;align-items:center;flex-wrap:wrap}#wl .kb-mh b{color:#f3ece0;font-size:13.5px}#wl .kb-sec{margin-top:8px;padding-top:8px;border-top:1px dashed rgba(255,255,255,.1)}#wl .kb-sec b{font-size:13.5px;color:#f3ece0}#wl .kb-sec .in{margin:4px 0!important}#wl .kb-sc{font-size:13px;line-height:1.5;color:rgba(243,236,224,.82);white-space:pre-wrap;margin:4px 0 6px;word-break:break-word}#wl .kb-pre{white-space:pre-wrap;font:12.5px/1.5 'JetBrains Mono',ui-monospace,monospace;max-height:340px;overflow:auto;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1);color:rgba(243,236,224,.88);margin:8px 0 0;word-break:break-word}#wl .kb-pre:empty{display:none}#wl .kb-pages{margin:4px 0 0 18px;padding:0;font-size:12px;color:rgba(243,236,224,.6)}#wl .kb-pages li{margin:2px 0;word-break:break-word}@media (max-width:640px){#wl textarea.kb-ta{height:260px;font-size:13.5px}#wl .kb-src{grid-template-columns:1fr}#wl .kb-src .kb-b{justify-content:flex-start}#wl .kb-bloc{padding:10px 11px}}"; // 📚 base de connaissances (Paramètres), bloc kb- : voir kbMonterRacine
  CSS += "#wl .pt-carte{display:flex;gap:14px;align-items:flex-start;background:#0f0f0f!important;border:1px solid #00f170;padding:14px;margin:10px 0;font-family:'Fira Mono',ui-monospace,Menlo,monospace}#wl .pt-carte img,#wl .pt-carte .pt-vide{flex:0 0 88px;width:88px;height:88px;display:block;background:#1a1a1a!important;object-fit:cover}#wl .pt-carte div{min-width:0;background:transparent!important}#wl .pt-carte i{display:block;font-style:normal;font-size:11px;font-weight:700;color:#00f170!important;-webkit-text-fill-color:#00f170!important;background:transparent!important}#wl .pt-carte b{display:block;font-size:16px;line-height:1.3;color:#fff!important;-webkit-text-fill-color:#fff!important;margin-top:3px;overflow-wrap:anywhere;background:transparent!important}#wl .pt-carte span{display:block;font-size:13px;line-height:1.45;color:#a3a3a3!important;-webkit-text-fill-color:#a3a3a3!important;margin-top:3px;background:transparent!important}#wl .pt-carte q{display:block;quotes:none;font-size:14px;line-height:1.5;color:#ebebeb!important;-webkit-text-fill-color:#ebebeb!important;margin-top:9px;padding-left:10px;border-left:3px solid #00f170;background:transparent!important}#wl .pt-carte em{display:block;font-style:normal;font-size:14px;line-height:1.45;font-weight:700;color:#fff!important;-webkit-text-fill-color:#fff!important;margin-top:9px;background:transparent!important}#wl .pt-carte em:before{content:'> NOTRE QUESTION';display:block;font-size:11px;color:#00f170!important;-webkit-text-fill-color:#00f170!important;margin-bottom:2px}#wl .pt-carte q.pt-manque{color:#8a8a8a!important;-webkit-text-fill-color:#8a8a8a!important;border-left-color:#444;font-style:italic}";
  CSS += "#wl .pt-bg{position:fixed;inset:0;z-index:3999300;background:rgba(5,4,3,.82);display:flex;align-items:stretch;justify-content:center}#wl .pt{display:flex;flex-direction:column;width:100%;max-width:680px;background:#171310;color:#f3ece0;border-left:1px solid #3a3026;border-right:1px solid #3a3026}#wl .pt-h{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 16px;border-bottom:1px solid #3a3026}#wl .pt-h b{font-size:16px;overflow-wrap:anywhere}#wl .pt-b{flex:1 1 auto;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:4px 16px 20px}#wl .pt-b section{padding:14px 0;border-bottom:1px solid #2a231c}#wl .pt-b section:last-child{border-bottom:0}#wl .pt .pt-b h3{margin:0 0 6px!important;font-family:Inter,system-ui,sans-serif!important;font-size:13px!important;font-weight:800!important;letter-spacing:.08em!important;text-transform:uppercase;color:#00ff77!important;-webkit-text-fill-color:#00ff77!important}#wl .pt-l{margin:0 0 10px;font-size:14px;line-height:1.5;color:#cfc6b6}#wl .pt-row{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0;align-items:center}#wl .pt-row .pin{flex:1 1 200px;min-width:0;margin:0}#wl .pt .pin{width:100%;font-size:16px;box-sizing:border-box}#wl .pt .btn{min-height:44px}#wl .pt-file{display:inline-flex;align-items:center;cursor:pointer}#wl .pt-cands{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:10px;margin-top:10px}#wl .pt-cands figure{margin:0}#wl .pt-cands p{grid-column:1/-1}#wl .pt button.pt-c{display:block;width:100%;aspect-ratio:1;padding:0!important;border:2px solid #3a3026!important;border-radius:0!important;background:#0f0d0b!important;cursor:pointer;overflow:hidden;box-shadow:none!important}#wl .pt button.pt-c:hover,#wl .pt button.pt-c:focus-visible{border-color:#00ff77!important}#wl button.pt-c img{width:100%;height:100%;object-fit:cover;display:block}#wl .pt-cands figcaption{font-size:12px;margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#wl .pt-cands figcaption a{color:#9fd8b8}#wl .pt-cv{width:min(100%,320px);margin:0 auto}#wl .pt-cv canvas{display:block;width:100%;height:auto;touch-action:none;cursor:grab;border:1px solid #3a3026}#wl .pt-zoom{display:flex;align-items:center;gap:10px;margin:12px auto 0;max-width:320px;font-size:14px}#wl .pt-zoom input{flex:1 1 auto;min-height:32px;accent-color:#00ff77}#wl .pt-ok{display:flex;gap:10px;align-items:flex-start;margin-top:12px;padding:12px;border:1px solid #00ff77;font-size:15px;line-height:1.4;cursor:pointer}#wl .pt-ok input{flex:0 0 auto;width:22px;height:22px;margin:0;accent-color:#00ff77}#wl .pt-ex{display:flex;flex-direction:column;gap:6px;margin-bottom:10px}#wl .pt button.pt-x{display:block;width:100%;text-align:left;padding:10px 12px!important;border:1px solid #3a3026!important;border-radius:0!important;background:#0f0d0b!important;color:#f3ece0!important;-webkit-text-fill-color:#f3ece0!important;font:inherit;font-size:14px!important;font-weight:400!important;line-height:1.45;cursor:pointer;box-shadow:none!important}#wl .pt button.pt-x:hover,#wl .pt button.pt-x:focus-visible{border-color:#00ff77!important}#wl .pt-n{font-size:12.5px;color:#a89f90;text-align:right;margin-top:4px}#wl .pt-row .pt-n{margin-left:auto;margin-top:0}#wl .pt small.pt-xq{display:block;font-size:12px;line-height:1.4;color:#00ff77!important;-webkit-text-fill-color:#00ff77!important;margin-bottom:4px}#wl .pt-qr{display:flex;flex-direction:column;gap:12px;margin-bottom:12px}#wl .pt-g{display:flex;flex-direction:column;gap:6px;padding:0 0 0 10px;border-left:3px solid #00ff77}#wl .pt-gm{border-left-color:#5a5045}#wl .pt small.pt-qe{display:block;font-size:12.5px;line-height:1.4;color:#a89f90!important;-webkit-text-fill-color:#a89f90!important;margin:-2px 0 4px}#wl .pt-gq{display:block;font-size:15px;line-height:1.4;color:#fff!important;-webkit-text-fill-color:#fff!important;margin:2px 0}#wl .pt button.pt-x.pt-on{border:2px solid #00ff77!important;background:#0d2017!important}#wl .pt-choix{display:flex;flex-direction:column;gap:6px;padding:12px;border:1px solid #3a3026;background:#0f0d0b}#wl .pt-lab{font-size:13px;font-weight:700;color:#cfc6b6;margin-top:4px}#wl .pt-lab span{font-weight:400;color:#a89f90}#wl .pt-cp{display:flex;flex-direction:column;gap:6px}#wl .pt-tt{display:block;font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#a89f90;margin:6px 0 2px}#wl .pt button.pt-xc{border-color:#00ff77!important}#wl .pt-att{font-style:italic}#wl .pt-n.bad{color:#ff6b5a;font-weight:700}#wl .pt-f{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:flex-end;padding:10px 16px calc(10px + env(safe-area-inset-bottom));border-top:1px solid #3a3026;background:#171310}#wl .pt-msg{flex:1 1 100%;font-size:13.5px;line-height:1.4;color:#cfc6b6;min-height:1.4em}#wl .pt-msg.bad{color:#ff8a7a}";
CSS += "#wl .pt-ry{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 4px}#wl .pt button.pt-r{padding:9px 12px!important;border:1px solid #3a3026!important;border-radius:999px!important;background:#0f0d0b!important;color:#f3ece0!important;-webkit-text-fill-color:#f3ece0!important;font:inherit;font-size:14px!important;font-weight:500!important;line-height:1.2;box-shadow:none!important;cursor:pointer}#wl .pt button.pt-r.pt-on{border:2px solid #00ff77!important;background:#0d2017!important;padding:8px 11px!important}#wl .pt button.pt-r:focus-visible{border-color:#00ff77!important}"; // rayon de l'interview (studio photo)
  CSS += PHL_CSS.porte; // porte de couloir vers l'autre lab (shared/lab-core.js)
  CSS += "#wl .ob-voile{position:fixed;inset:0;z-index:3998900;background:transparent;cursor:default}#wl .ob-voile.plein{background:rgba(5,4,3,.72)}#wl .ob-trou{position:fixed;z-index:3998910;left:50%;top:50%;width:0;height:0;border-radius:14px;pointer-events:none;opacity:0;box-shadow:0 0 0 200vmax rgba(5,4,3,.72);transition:left .35s cubic-bezier(.2,.8,.2,1),top .35s cubic-bezier(.2,.8,.2,1),width .35s cubic-bezier(.2,.8,.2,1),height .35s cubic-bezier(.2,.8,.2,1),opacity .2s}#wl .ob-trou.on{opacity:1;outline:2px solid #00ff77;outline-offset:2px;animation:wlObHalo 1.6s ease-in-out infinite}@keyframes wlObHalo{0%,100%{outline-color:rgba(0,255,119,.95);filter:drop-shadow(0 0 0 rgba(0,255,119,0))}50%{outline-color:rgba(0,255,119,.45);filter:drop-shadow(0 0 14px rgba(0,255,119,.45))}}#wl .ob-carte{position:fixed;z-index:3998950;right:20px;bottom:20px;width:min(400px,calc(100vw - 32px));max-height:min(72vh,620px);overflow-y:auto;-webkit-overflow-scrolling:touch;padding:16px 18px 14px;border-radius:18px;background:#14110c;border:1px solid rgba(0,255,119,.4);box-shadow:0 24px 70px rgba(0,0,0,.65),0 0 0 6px rgba(0,255,119,.06);color:#f3ece0;outline:none;box-sizing:border-box;animation:wlObIn .35s cubic-bezier(.2,.8,.2,1)}#wl .ob-carte.haut{bottom:auto;top:20px}@keyframes wlObIn{from{opacity:0;transform:translateY(16px) scale(.98)}}#wl .ob-tete{display:flex;align-items:center;gap:10px}#wl .ob-em{font-size:30px;line-height:1}#wl .ob-n{font:700 12px 'JetBrains Mono',ui-monospace,monospace;letter-spacing:.12em;color:#00ff77}#wl .ob-ap{font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:rgba(255,176,32,.16);color:#ffc861;border:1px solid rgba(255,176,32,.45)}#wl button.ob-x{margin-left:auto;width:34px;height:34px;padding:0!important;border-radius:10px!important;border:1px solid rgba(255,255,255,.14)!important;background:transparent!important;color:#f3ece0!important;font-size:16px!important;line-height:1!important;cursor:pointer;box-shadow:none!important}#wl .ob-barre{position:relative;height:5px;margin:10px 0 12px;border-radius:99px;background:rgba(255,255,255,.08);overflow:hidden}#wl .ob-barre i{position:absolute;left:0;top:0;bottom:0;border-radius:99px;background:linear-gradient(90deg,#18b45f,#00ff77);transition:width .35s ease}#wl h2.ob-t{margin:0 0 6px!important;font:800 19px/1.25 Inter,system-ui,sans-serif!important;color:#f3ece0!important;letter-spacing:normal!important;text-transform:none!important;text-shadow:none!important}#wl .ob-c{font-size:15px;line-height:1.55}#wl .ob-c p{margin:0 0 8px!important;color:#e9e1d2!important;font-size:15px!important;line-height:1.55!important;text-shadow:none!important}#wl ul.ob-ul{margin:4px 0 8px 18px!important;padding:0!important}#wl ul.ob-ul li{margin:3px 0!important;color:#e9e1d2!important;font-size:14.5px!important;line-height:1.45!important}#wl ul.ob-ul li b{color:#f3ece0!important}#wl .ob-c p.ob-ex{padding:8px 10px;border-radius:10px;background:rgba(0,255,119,.07);border:1px solid rgba(0,255,119,.25);font-size:14px!important;font-style:italic}#wl .ob-c p.ob-note{padding:8px 10px;border-radius:10px;background:rgba(255,176,32,.1);border:1px solid rgba(255,176,32,.35);font-size:14px!important}#wl .ob-b{display:flex;align-items:center;gap:8px;margin-top:12px;flex-wrap:wrap}#wl .ob-sp{flex:1}#wl button.ob-btn{min-height:40px;padding:8px 14px!important;border-radius:12px!important;border:1px solid rgba(255,255,255,.18)!important;background:rgba(255,255,255,.05)!important;color:#f3ece0!important;font:700 14px Inter,system-ui,sans-serif!important;cursor:pointer;box-shadow:none!important;text-transform:none!important;letter-spacing:normal!important}#wl button.ob-btn.ob-go{background:#00ff77!important;border-color:#00ff77!important;color:#05170d!important}#wl button.ob-lien{padding:6px 4px!important;border:none!important;background:transparent!important;color:rgba(243,236,224,.6)!important;font:600 13.5px Inter,system-ui,sans-serif!important;text-decoration:underline;cursor:pointer;box-shadow:none!important}#wl .ob-conf{margin-top:12px;padding:10px 12px;border-radius:12px;background:rgba(255,176,32,.1);border:1px solid rgba(255,176,32,.38);font-size:14px;line-height:1.45}#wl .ob-carte .ob-b{position:sticky;bottom:-14px;margin-bottom:-14px;padding:10px 0 14px;background:inherit}@media (max-width:640px){#wl .ob-carte{left:10px;right:10px;bottom:10px;width:auto;max-height:56vh;padding:14px 14px 12px}#wl .ob-d{display:none}#wl h2.ob-t{font-size:17px!important}#wl .ob-c p,#wl ul.ob-ul li{font-size:14px!important}}@media (prefers-reduced-motion:reduce){#wl .ob-trou,#wl .ob-trou.on,#wl .ob-carte,#wl .ob-barre i{transition:none;animation:none}}"; // visite guidée (onboarding), bloc ob- : voir obDemarrer
  CSS += "#wl:not(#phx) .wrap:has(> .ip){padding-bottom:0!important}#wl:not(#phx) .ip{display:flex;flex-direction:column;max-width:880px;min-height:340px;margin:2px auto 0;border:1px solid var(--x-l1,rgba(255,255,255,.08));border-radius:20px;background:var(--x-bg1,#0f0d0a);box-shadow:var(--x-sh2,0 18px 40px -16px rgba(0,0,0,.7));overflow:hidden}#wl:not(#phx) .ip-top{display:flex;align-items:center;justify-content:space-between;gap:8px 12px;flex-wrap:wrap;padding:11px 14px 11px 18px;border-bottom:1px solid var(--x-l1,rgba(255,255,255,.08));background:var(--x-bg2,#14110c)}#wl:not(#phx) .ip-ti{min-width:0}#wl:not(#phx) .ip-ti b{display:block;font-size:15px;font-weight:700;letter-spacing:-.012em;color:var(--x-tx,#f3ece0)}#wl:not(#phx) .ip-ti span{display:block;font-size:12px;color:var(--x-tx3,rgba(243,236,224,.5))}#wl:not(#phx) .seg.ip-f{margin:0!important}#wl:not(#phx) .seg.ip-f button{padding:6px 12px!important;font-size:12.5px!important}#wl:not(#phx) .ip-fw{position:relative;flex:1 1 auto;min-height:0;display:flex}#wl:not(#phx) .ip .chat{flex:1 1 auto;min-height:0;max-width:none!important;display:flex;flex-direction:column;gap:0!important;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:4px 16px 16px}#wl:not(#phx) .ip .chat>:first-child{margin-top:auto}#wl:not(#phx) .ip-p{display:flex;flex-direction:column}#wl:not(#phx) button.ip-g{display:flex!important;align-items:center;gap:10px;width:100%!important;height:auto!important;margin:8px 0 0!important;padding:9px 12px!important;border-radius:12px!important;border:1px solid var(--x-l1,rgba(255,255,255,.08))!important;background:var(--x-s1,rgba(255,255,255,.03))!important;color:var(--x-tx2,rgba(243,236,224,.7))!important;-webkit-text-fill-color:currentColor!important;font:500 12.5px var(--x-font,Inter,system-ui,sans-serif)!important;text-align:left;text-transform:none!important;letter-spacing:normal!important;box-shadow:none!important;cursor:pointer;transition:background .15s,border-color .15s,color .15s!important}#wl:not(#phx) button.ip-g:hover{background:var(--x-s2,rgba(255,255,255,.05))!important;border-color:var(--x-l2,rgba(255,255,255,.12))!important;color:var(--x-tx,#f3ece0)!important}#wl:not(#phx) button.ip-g.on{position:sticky;top:4px;z-index:3;background:var(--x-glass,rgba(16,13,9,.85))!important;backdrop-filter:saturate(1.6) blur(14px);-webkit-backdrop-filter:saturate(1.6) blur(14px);border-color:var(--x-l2,rgba(255,255,255,.12))!important}#wl:not(#phx) .ip-g b{flex:0 0 auto;font-size:13.5px;font-weight:650;color:var(--x-tx,#f3ece0)}#wl:not(#phx) .ip-c{flex:0 0 auto;display:inline-block;width:12px;text-align:center;font-size:17px;line-height:1;color:var(--x-tx3,rgba(243,236,224,.5));transition:transform .2s}#wl:not(#phx) .ip-g.on .ip-c{transform:rotate(90deg)}#wl:not(#phx) .ip-m{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--x-tx3,rgba(243,236,224,.5))}#wl:not(#phx) .ip-e{flex:0 0 auto;margin-left:auto;font-size:12px;white-space:nowrap;color:var(--x-tx3,rgba(243,236,224,.5));font-variant-numeric:tabular-nums}#wl:not(#phx) .ip-nl{flex:0 0 auto;padding:1px 8px;border-radius:99px;background:var(--x-acc,#00ff77);color:var(--x-accon,#04140b);font-size:11px;font-weight:800}#wl:not(#phx) .ip-b{display:flex;flex-direction:column;padding:2px 0 4px}#wl:not(#phx) .ip-j{display:flex;justify-content:center;margin:14px 0 4px}#wl:not(#phx) .ip-j span{padding:3px 11px;border-radius:99px;background:var(--x-s2,rgba(255,255,255,.05));border:1px solid var(--x-l1,rgba(255,255,255,.08));font-size:11.5px;font-weight:600;color:var(--x-tx3,rgba(243,236,224,.5))}#wl:not(#phx) .ip-new{display:flex;align-items:center;gap:10px;margin:12px 0 2px}#wl:not(#phx) .ip-new::before,#wl:not(#phx) .ip-new::after{content:'';flex:1;height:1px;background:rgba(255,95,115,.55)}#wl:not(#phx) .ip-new span{font-size:11.5px;font-weight:700;color:#ff8d9b}#wl:not(#phx) .ip .bub{max-width:min(80%,640px)!important;margin-top:10px;padding:8px 12px!important;font-size:14.5px;line-height:1.5}#wl:not(#phx) .ip .bub.suite{margin-top:3px}#wl:not(#phx) .ip .bub.me.suite{border-top-right-radius:6px!important}#wl:not(#phx) .ip .bub:not(.me).suite{border-top-left-radius:6px!important}#wl:not(#phx) .ip .bub .who{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 8px;margin-bottom:2px;font-size:12px;color:var(--x-tx3,rgba(243,236,224,.5))}#wl:not(#phx) .ip .bub .who b{font-weight:650;color:var(--x-tx,#f3ece0)}#wl:not(#phx) .ip .bub.bot .who b{color:var(--x-ambt,#ffcf8a)}#wl:not(#phx) .ip-h{font-variant-numeric:tabular-nums}#wl:not(#phx) .ip-art{min-width:0;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#wl:not(#phx) .ip-vide{margin:auto;padding:40px 0;text-align:center;color:var(--x-tx3,rgba(243,236,224,.5))}#wl:not(#phx) button.ip-bas{position:absolute;right:18px;bottom:14px;z-index:4;display:grid!important;place-items:center;width:40px!important;height:40px!important;padding:0!important;border-radius:50%!important;border:1px solid var(--x-l2,rgba(255,255,255,.14))!important;background:var(--x-bg3,#1b1712)!important;color:var(--x-tx,#f3ece0)!important;-webkit-text-fill-color:currentColor!important;font-size:17px!important;line-height:1!important;box-shadow:var(--x-sh2,0 10px 30px rgba(0,0,0,.5))!important;cursor:pointer;opacity:0;transform:translateY(8px) scale(.9);pointer-events:none;transition:opacity .2s,transform .2s!important}#wl:not(#phx) button.ip-bas.on{opacity:1;transform:none;pointer-events:auto}#wl:not(#phx) button.ip-bas span{position:absolute;top:-6px;right:-6px;min-width:18px;height:18px;padding:0 5px;border-radius:99px;background:var(--x-acc,#00ff77);color:var(--x-accon,#04140b);-webkit-text-fill-color:currentColor;font-size:11px;font-weight:800;line-height:18px}#wl:not(#phx) .ip .ecrit{margin:0;padding:2px 18px 4px;min-height:0;font-size:12px}#wl:not(#phx) .ip .ecrit:empty{display:none}#wl:not(#phx) .ip .composer{position:static!important;max-width:none!important;padding:10px 12px 12px!important;background:var(--x-bg2,#14110c)!important;border-top:1px solid var(--x-l1,rgba(255,255,255,.08))}#wl:not(#phx) .ip .composer textarea.in{min-height:48px!important;max-height:30vh;resize:none!important}#wl:not(#phx) .ip-ac{gap:6px!important;margin-top:8px;flex-wrap:wrap}#wl:not(#phx) .ip-lie{display:flex;align-items:center;gap:6px;font-size:12.5px!important}#wl:not(#phx) .ip-k{font-size:11.5px;color:var(--x-tx3,rgba(243,236,224,.5))}@media (max-width:640px){#wl:not(#phx) .ip{border-radius:16px}#wl:not(#phx) .ip-top{padding:9px 10px 9px 14px}#wl:not(#phx) .ip-ti span,#wl:not(#phx) .ip-k{display:none}#wl:not(#phx) .ip .chat{padding:2px 10px 14px}#wl:not(#phx) .ip .bub{max-width:88%!important}#wl:not(#phx) .ip-e{display:none}}"; // 📞 Interphone : fil de messagerie rangé par périodes (04/12/2026), bloc ip- : voir chatListe / ipBrancher
  CSS += "#wl:not(#phx) .chip.art .ec-k{display:inline-block;margin-right:2px;padding:1px 6px;border-radius:6px;background:rgba(255,190,92,.16);font-size:10.5px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;vertical-align:1px}#wl:not(#phx) .ec-a{display:flex;gap:14px;align-items:flex-start;padding:12px;border-radius:16px;border:1px solid var(--x-l1,rgba(255,255,255,.08));background:var(--x-s1,rgba(255,255,255,.03))}#wl:not(#phx) .ec-a img,#wl:not(#phx) .ec-ph{flex:0 0 auto;width:104px;height:70px;border-radius:10px;object-fit:cover;background:var(--x-s2,rgba(255,255,255,.05));display:grid;place-items:center;font-size:26px}#wl:not(#phx) .ec-b{min-width:0}#wl:not(#phx) .ec-b>b{display:block;font-size:15.5px;line-height:1.3;letter-spacing:-.012em;color:var(--x-tx,#f3ece0)}#wl:not(#phx) .ec-t{margin:6px 0 4px}#wl:not(#phx) .ec-s{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:10px 0 0}#wl:not(#phx) .ec-s>div{padding:10px 12px;border-radius:12px;border:1px solid var(--x-l1,rgba(255,255,255,.08));background:var(--x-s1,rgba(255,255,255,.03))}#wl:not(#phx) .ec-s b{display:block;font-size:20px;line-height:1.1;color:var(--x-tx,#f3ece0)}#wl:not(#phx) .ec-s span{font-size:12px;color:var(--x-tx3,rgba(243,236,224,.5))}#wl:not(#phx) .ec-av{margin-top:10px}#wl:not(#phx) .ec-act{display:flex;flex-wrap:wrap;gap:8px}#wl:not(#phx) ul.ec-u{list-style:none;margin:0!important;padding:0!important;display:flex;flex-direction:column;gap:8px}#wl:not(#phx) ul.ec-u li{display:flex;gap:12px;align-items:flex-start;margin:0!important;padding:10px 12px;border-radius:12px;background:var(--x-s1,rgba(255,255,255,.03));border:1px solid var(--x-l1,rgba(255,255,255,.08));font-size:13.5px;line-height:1.5;color:var(--x-tx2,rgba(243,236,224,.7))}#wl:not(#phx) ul.ec-u li>span{flex:0 0 auto;font-size:18px;line-height:1.3}#wl:not(#phx) ul.ec-u li b{display:block;font-size:13.5px;color:var(--x-tx,#f3ece0)}"; // 📰 carte « Article en cours » (04/12/2026), bloc ec- : voir panelEnCours
  CSS += "#wl:not(#phx) .rl-fix{margin:8px 0 6px;padding:9px 12px;border-radius:10px;border-left:3px solid #ff9f1a;background:rgba(255,159,26,.12);color:#ffd08a;font-size:14.5px;line-height:1.5}#wl:not(#phx) .rl-fix b{color:#ffb44d}#wl:not(#phx) mark.rl-mk{background:rgba(255,159,26,.2);color:inherit;border-bottom:2px solid #ff9f1a;border-radius:3px;padding:0 2px}#wl:not(#phx) .rl-leg{margin-top:10px;padding:10px 12px;border-radius:12px;border:1px dashed rgba(255,159,26,.45);background:rgba(255,159,26,.05)}#wl:not(#phx) .rl-leg-h{font-weight:700;font-size:13.5px;margin-bottom:4px}#wl:not(#phx) textarea.rl-leg-t{min-height:64px!important;margin-top:6px!important;font-size:15px!important}"; // ✏️ Correcteur : « À corriger » en orange et légende des graphiques (04/12/2026)
  CSS += "#wl:not(#phx) .rl-leg-l{font-size:12px;font-weight:700;letter-spacing:.02em;opacity:.7;margin-top:4px}#wl:not(#phx) .rl-leg-a{font-size:14px;line-height:1.5;margin-top:2px}#wl:not(#phx) button.rl-lien{background:none!important;border:0!important;padding:4px 2px!important;color:inherit!important;-webkit-text-fill-color:currentColor!important;opacity:.7;text-decoration:underline;font:500 13px Inter,system-ui,sans-serif!important;cursor:pointer;box-shadow:none!important}";
  // Mode clair (22/10/2026) : la feuille claire est DÉRIVÉE de la feuille sombre ci-dessus par PHTheme.deriverClair
  // (shared/theme-mode.js) et ne s'applique que sous « #wl.wl-clair » : le mode sombre reste identique.
  // Ici, les seuls compléments écrits à la main : sols du plan (attributs SVG) et textes forcés par le thème du site.
  CSS += "#wl .ml{scroll-margin-top:12px}#wl .ml .kb-row label.ml-l{flex:0 0 auto;margin:0}#wl .ml label.ml-l{display:block;margin:10px 0 4px;font-weight:600;font-size:13.5px;color:#f3ece0}#wl .ml .ml-aide{margin:6px 0 4px}#wl .ml .ml-r{padding:8px 0;border-top:1px solid rgba(255,255,255,.07);flex-wrap:wrap}#wl .ml .ml-r>div{flex:1 1 220px;min-width:0}#wl .ml .ml-r:first-of-type{border-top:0}#wl .ml .ml-num{display:inline-flex;align-items:center;gap:6px;flex:0 0 auto;white-space:nowrap;font-size:13px}#wl .ml .ml-num input{width:76px!important}#wl .ml select.ml-sel{width:auto!important;flex:0 0 auto;max-width:60%}#wl .ml textarea.ml-ta{display:block;width:100%;box-sizing:border-box;resize:vertical;margin:6px 0 0;font:14px/1.5 Inter,system-ui,sans-serif}#wl .ml .ml-b{margin:10px 0;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.02)}#wl .ml .ml-bh{display:flex;justify-content:space-between;align-items:center;gap:8px}#wl .ml .ml-bx{display:inline-flex;gap:4px}#wl .ml .ml-hr{border-top:1px solid rgba(255,255,255,.25);margin:10px 0 4px}#wl .ml .ml-mep{margin-top:12px}#wl .ml .ml-mep .seg{display:flex;flex-wrap:wrap}#wl .ml .ml-futur{margin:12px 0 0;padding:10px 12px;border-radius:10px;border:1px dashed rgba(255,176,32,.5);background:rgba(255,176,32,.05)}#wl .ml .ml-cmp{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:10px 0}#wl .ml .ml-col{min-width:0;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.1);font-size:13.5px;line-height:1.5}#wl .ml .ml-new{border-color:rgba(0,255,119,.45);background:rgba(0,255,119,.05)}#wl .ml .ml-ri{margin:4px 0;white-space:pre-wrap;word-break:break-word}#wl .ml .ml-rh{font-weight:700}#wl .ml iframe.ml-if{display:block;width:100%;height:640px;max-height:80vh;border:1px solid rgba(255,255,255,.15);border-radius:10px;background:#fff;margin-top:10px}#wl .ml .ml-save{position:sticky;bottom:0;z-index:2;padding:10px 0;background:linear-gradient(180deg,transparent,rgba(16,13,9,.96) 30%)}#wl .ml .ml-save .in{flex:1 1 200px;width:auto!important}#wl .ml details summary{cursor:pointer}#wl .ml .ml-av{margin-top:10px}@media (max-width:640px){#wl .ml .ml-cmp{grid-template-columns:1fr}#wl .ml iframe.ml-if{height:520px}#wl .ml select.ml-sel{max-width:100%;width:100%!important}#wl .ml .ml-save{position:static;background:none}}"; // ✉️ Mails marketing (bureau Marketing), bloc ml- : voir mlMonter
  CSS += "#wl .enc-tot{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:4px 0 18px;font-family:Inter,system-ui,sans-serif}#wl .enc-tot>div{padding:10px 12px;border-radius:12px;background:#f3ead6;border:1px solid #d8cfbd;display:flex;flex-direction:column;gap:2px}#wl .enc-tot b{font-size:22px;line-height:1.1;color:#1f1a12}#wl .enc-tot span{font-size:12.5px;color:#6b6152}#wl .enc-i{display:flex;gap:12px;align-items:flex-start;padding:12px 0;border-top:1px solid #e3dac8;font-family:Inter,system-ui,sans-serif}#wl .enc-i img{flex:0 0 auto;width:48px;height:48px;border-radius:8px;object-fit:cover;background:#000}#wl .enc-c{flex:1 1 auto;min-width:0}#wl .enc-n{font-size:15.5px;color:#1f1a12}#wl .enc-abo{display:inline-block;margin-left:6px;padding:1px 8px;border-radius:999px;background:#d9f5e3;color:#14532d;font-size:12px;font-weight:700}#wl a.enc-a{display:block;font-size:13px;line-height:1.35;color:#5b5244;text-decoration:none;margin:2px 0 4px}#wl a.enc-a:hover{text-decoration:underline}#wl .enc-s{font-size:13px;color:#4a4236;line-height:1.45}#wl .enc-b{height:6px;border-radius:999px;background:#e6dcc8;margin:7px 0 3px;overflow:hidden}#wl .enc-b i{display:block;height:100%;border-radius:999px;background:#1f8a52}#wl .enc-ab{font-family:Inter,system-ui,sans-serif;font-size:14px;padding:7px 0;border-top:1px solid #e3dac8;color:#1f1a12}#wl .enc-ab span{color:#6b6152;font-size:12.5px}@media (min-width:640px){#wl .enc-tot{grid-template-columns:repeat(4,minmax(0,1fr))}}"; // 📈 Bilan des encarts interview (01/12/2026) : voir docEncarts
  CSS += "#wl .mlc-l{display:flex;flex-direction:column;gap:8px;margin-top:10px}#wl button.mlc{display:flex!important;align-items:center;gap:12px;width:100%;text-align:left;padding:12px 14px!important;border-radius:14px!important;border:1px solid rgba(255,255,255,.12)!important;background:rgba(255,255,255,.035)!important;color:#f3ece0!important;-webkit-text-fill-color:#f3ece0!important;cursor:pointer;font:inherit!important;text-transform:none!important;letter-spacing:normal!important;box-shadow:none!important}#wl button.mlc:hover{border-color:rgba(0,255,119,.45)!important;background:rgba(0,255,119,.06)!important}#wl .mlc-e{font-size:24px;flex:0 0 auto}#wl .mlc-t{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:2px}#wl .mlc-t b{font-size:15px}#wl .mlc-s{font-size:12.5px;color:rgba(243,236,224,.65)}#wl .mlc-on{color:#7fe0a8}#wl .mlc-off{color:#ffc46b}#wl .mlc-ns{color:#ffc46b;font-weight:700}#wl .mlc-go{flex:0 0 auto;font-size:13px;font-weight:700;color:#9fffc8;padding:6px 10px;border-radius:9px;background:rgba(0,255,119,.1)}#wl .mls-bg{position:fixed;inset:0;z-index:70;display:flex;background:rgba(5,4,3,.8);opacity:0;transition:opacity .15s}#wl .mls-bg.on{opacity:1}#wl .mls{display:flex;flex-direction:column;width:100%;height:100%;background:#120f0b;color:#f3ece0;font-family:Inter,system-ui,sans-serif}#wl .mls-top{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;padding:10px 14px;border-bottom:1px solid rgba(255,255,255,.09);background:#16120d}#wl button.mls-x{width:40px;height:40px;padding:0!important;border-radius:10px!important;border:1px solid rgba(255,255,255,.16)!important;background:transparent!important;color:#f3ece0!important;-webkit-text-fill-color:#f3ece0!important;font-size:18px!important;cursor:pointer;box-shadow:none!important;flex:0 0 auto}#wl select.mls-type{flex:0 1 auto;min-width:0;max-width:min(360px,60vw);font:700 15.5px Inter,system-ui,sans-serif;color:#f3ece0;background:#1d1812;border:1px solid rgba(255,255,255,.16);border-radius:10px;padding:9px 10px}#wl .mls-st{font-size:12.5px;font-weight:700;color:#7fe0a8;white-space:nowrap}#wl .mls-st.sale{color:#ffc46b}#wl .mls-act{margin-left:auto;display:flex;flex-wrap:wrap;gap:6px;align-items:center}#wl .mls-act .btn[disabled]{opacity:.45;cursor:not-allowed}#wl .mls-test{flex-basis:100%;display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:8px 0 2px}#wl .mls-test label{font-size:13px;font-weight:700}#wl .mls-test .in{flex:1 1 220px;width:auto!important;min-width:0}#wl .mls-test .mls-m{flex-basis:100%;margin:0}#wl .mls-tabs{display:flex;gap:4px;padding:6px 10px;overflow-x:auto;scrollbar-width:none;border-bottom:1px solid rgba(255,255,255,.08);flex:0 0 auto}#wl .mls-tabs::-webkit-scrollbar{display:none}#wl button.mls-tab{flex:0 0 auto;padding:8px 12px!important;border-radius:9px!important;border:0!important;background:transparent!important;color:rgba(243,236,224,.7)!important;-webkit-text-fill-color:rgba(243,236,224,.7)!important;font:600 14px Inter,system-ui,sans-serif!important;text-transform:none!important;letter-spacing:normal!important;cursor:pointer;box-shadow:none!important;position:relative}#wl button.mls-tab.on{background:rgba(0,255,119,.13)!important;color:#c9ffe0!important;-webkit-text-fill-color:#c9ffe0!important}#wl .mls-pt{display:inline-block;width:8px;height:8px;border-radius:50%;background:#00ff77;margin-left:4px;vertical-align:middle}#wl .mls-main{flex:1 1 auto;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr)}#wl .mls-g{overflow-y:auto;-webkit-overflow-scrolling:touch;padding:14px 18px 90px;min-width:0}#wl .mls-d{overflow-y:auto;-webkit-overflow-scrolling:touch;padding:12px 16px 40px;border-left:1px solid rgba(255,255,255,.08);background:#0c0a07;min-width:0}#wl .mls-mob{display:none!important}#wl .mls-m{font-size:13px;line-height:1.45;color:rgba(243,236,224,.66);margin:8px 0}#wl .mls-l{display:flex;justify-content:space-between;gap:8px;font-size:13px;font-weight:700;margin:12px 0 5px;color:#f3ece0}#wl .mls-c{font-weight:500;color:rgba(243,236,224,.5)}#wl .mls-al{margin:8px 0 12px;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,176,32,.45);background:rgba(255,176,32,.07);font-size:13.5px;line-height:1.5}#wl .mls-al.mls-info{border-color:rgba(255,255,255,.14);background:rgba(255,255,255,.035)}#wl .mls-sg{margin:0 0 12px;padding:10px 12px;border-radius:10px;border:1px solid rgba(0,255,119,.45);background:rgba(0,255,119,.07);font-size:13.5px;display:flex;flex-wrap:wrap;gap:8px;align-items:center}#wl .mls-row{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}#wl .mls textarea.mls-ta{display:block;width:100%;box-sizing:border-box;resize:vertical;font:14.5px/1.5 Inter,system-ui,sans-serif}#wl input.mls-sujet{display:block;width:100%;box-sizing:border-box;font:700 18px/1.3 Inter,system-ui,sans-serif;padding:12px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.18);background:#1d1812;color:#fff;-webkit-text-fill-color:#fff}#wl input.mls-sujet:focus{outline:2px solid rgba(0,255,119,.6);outline-offset:1px}#wl .mls-boite{display:flex;gap:10px;align-items:center;margin:8px 0 14px;padding:9px 12px;border-radius:12px;background:#fff;color:#202124;font:13.5px/1.35 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}#wl .mls-boite b{color:#202124!important;-webkit-text-fill-color:#202124!important}#wl .mls-boite .mls-bs{color:#5f6368}#wl .mls-av{flex:0 0 auto;width:30px;height:30px;border-radius:50%;background:#00be59;color:#fff;font-weight:800;display:flex;align-items:center;justify-content:center}#wl .mls-bar{position:sticky;top:-14px;z-index:3;display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px;margin:0 -4px;border-radius:12px;background:#1d1812;border:1px solid rgba(255,255,255,.1)}#wl .mls-bar button{padding:7px 11px!important;border-radius:8px!important;border:1px solid rgba(255,255,255,.14)!important;background:rgba(255,255,255,.04)!important;color:#f3ece0!important;-webkit-text-fill-color:#f3ece0!important;font:600 14px Inter,system-ui,sans-serif!important;text-transform:none!important;letter-spacing:normal!important;cursor:pointer;box-shadow:none!important}#wl .mls-bar button:hover{border-color:rgba(0,255,119,.5)!important}#wl .mls-bar select{font:600 13.5px Inter,system-ui,sans-serif;color:#f3ece0;background:#120f0b;border:1px solid rgba(255,255,255,.14);border-radius:8px;padding:7px 8px}#wl .mls-bar select:disabled{opacity:.4}#wl .mls-sep{flex:1 1 auto}#wl .mls-lien,#wl .mls-menu{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:8px 0;padding:8px;border-radius:10px;background:rgba(0,255,119,.06);border:1px solid rgba(0,255,119,.3)}#wl .mls-lien label{font-size:13px;font-weight:700;flex-basis:100%}#wl .mls-lien .in{flex:1 1 220px;width:auto!important;min-width:0}#wl .mls-feuille{background:#fff;color:#15171a;border-radius:12px;padding:26px 24px 16px;margin:12px 0;box-shadow:0 10px 40px rgba(0,0,0,.45);font:17px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif}#wl .mls-feuille.carte{font-size:17.5px}#wl .mls-b{position:relative;margin:2px -10px;padding:6px 10px;border-radius:8px;border:1px dashed transparent}#wl .mls-b:hover{border-color:#e3e3e3}#wl .mls-b.focus{border-color:#9fd9b6;background:#f6fbf8}#wl .mls-ctl{position:absolute;top:-15px;right:6px;z-index:2;display:none;gap:3px}#wl .mls-b:hover .mls-ctl,#wl .mls-b.focus .mls-ctl{display:flex}#wl .mls-ctl button{width:30px;height:28px;padding:0!important;border-radius:7px!important;border:1px solid #d6d6d6!important;background:#fff!important;color:#333!important;-webkit-text-fill-color:#333!important;font-size:13px!important;line-height:1!important;cursor:pointer;box-shadow:0 2px 6px rgba(0,0,0,.12)!important}#wl .mls-ed{outline:none;min-height:1.6em;white-space:pre-wrap;word-wrap:break-word;color:#15171a!important;-webkit-text-fill-color:#15171a!important;caret-color:#00a04a}#wl .mls-ed:empty:before{content:attr(data-ph);color:#a3a3a3;-webkit-text-fill-color:#a3a3a3}#wl .mls-feuille b,#wl .mls-feuille strong,#wl .mls-feuille i,#wl .mls-feuille em,#wl .mls-feuille li,#wl .mls-ed span{color:#15171a!important;-webkit-text-fill-color:#15171a!important;background:none!important;text-shadow:none!important}#wl .mls-feuille b,#wl .mls-feuille strong{font-weight:700}#wl .mls-feuille a{color:#e5322d!important;-webkit-text-fill-color:#e5322d!important;text-decoration:underline!important}#wl .mls-feuille a *{color:inherit!important;-webkit-text-fill-color:inherit!important}#wl .mls-ed.mls-h2{font-size:25px;line-height:1.25;font-weight:800}#wl .mls-ed.mls-h3{font-size:20px;line-height:1.3;font-weight:700}#wl .mls-ed.mls-li{margin:0;padding-left:24px;white-space:normal}#wl .mls-ed.mls-li li{margin:2px 0}#wl .mls-btn-w{text-align:center;padding:6px 0}#wl .mls-btn{display:inline-block;background:#00be59;color:#fff!important;-webkit-text-fill-color:#fff!important;font-weight:700;border-radius:999px;padding:13px 26px;font-size:16px}#wl .mls-btn-f{display:none;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px;font:12.5px Inter,system-ui,sans-serif;color:#555}#wl .mls-btn-f label{display:flex;flex-direction:column;gap:3px;color:#555!important;-webkit-text-fill-color:#555!important}#wl .mls-btn-f .in{background:#fff!important;color:#15171a!important;-webkit-text-fill-color:#15171a!important;border:1px solid #ccc!important}#wl .mls-b.focus .mls-btn-f{display:grid}#wl hr.mls-hr{border:0;border-top:1px solid #e1e1e1;margin:12px 0}#wl .mls-raw{padding:10px 12px;border-radius:8px;background:#f3f3f3;border:1px dashed #bdbdbd;font-size:14px;color:#444!important;-webkit-text-fill-color:#444!important}#wl .mls-raw .mls-m{color:#777!important;-webkit-text-fill-color:#777!important}#wl button.mls-plus{display:block;width:100%;margin:10px 0 4px;padding:10px!important;border-radius:10px!important;border:1px dashed #c8c8c8!important;background:#fafafa!important;color:#666!important;-webkit-text-fill-color:#666!important;font:600 14px Inter,system-ui,sans-serif!important;text-transform:none!important;cursor:pointer;box-shadow:none!important}#wl button.mls-plus:hover{border-color:#00be59!important;color:#00873f!important;-webkit-text-fill-color:#00873f!important}#wl .mls-mep{margin:14px 0}#wl .mls-mep .seg{display:flex;flex-wrap:wrap;margin:8px 0 4px}#wl .mls-champ{margin:0 0 14px}#wl button.mls-def{display:block;margin:5px 0 0;padding:0!important;border:0!important;background:none!important;color:#9fffc8!important;-webkit-text-fill-color:#9fffc8!important;font:12.5px Inter,system-ui,sans-serif!important;text-transform:none!important;cursor:pointer;text-align:left;box-shadow:none!important}#wl .mls-prop{margin:14px 0;padding:12px 14px;border-radius:12px;border:1px solid rgba(0,255,119,.45);background:rgba(0,255,119,.05)}#wl .mls-prop-h{font-weight:800;font-size:15px}#wl .mls-prop .seg{display:flex;flex-wrap:wrap}#wl .mls-cmp{margin:10px 0}#wl .mls-avant{padding:8px 10px;border-radius:8px;background:rgba(255,80,100,.1);text-decoration:line-through;text-decoration-color:rgba(255,120,140,.6);font-size:14px;white-space:pre-wrap}#wl .mls-apres{margin-top:4px;padding:8px 10px;border-radius:8px;background:rgba(0,255,119,.12);font-size:14px;white-space:pre-wrap}#wl .mls-reg{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;padding:12px 0;border-top:1px solid rgba(255,255,255,.08)}#wl .mls-reg>div{flex:1 1 220px;min-width:0}#wl .mls-reg select.in{width:auto!important;max-width:100%}#wl .mls-num{display:inline-flex;align-items:center;gap:6px;white-space:nowrap;font-size:13.5px}#wl .mls-num input{width:64px!important;text-align:center}#wl .mls-vs{display:flex;flex-direction:column;gap:6px;margin-top:8px}#wl .mls-v{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.1);font-size:13.5px}#wl .mls-dh{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-bottom:8px;font-size:14px}#wl .mls-ap-st{font-size:12.5px;color:#ffc46b}#wl .mls-ecr{margin:0!important}#wl .mls-sujet-ap{font-size:13.5px;margin:0 0 8px;padding:8px 10px;border-radius:8px;background:rgba(255,255,255,.04)}#wl .mls-cadre{margin:0 auto;transition:width .2s}#wl .mls-cadre.mobile{width:390px;max-width:100%}#wl .mls-cadre.pc{width:100%}#wl iframe.mls-if{display:block;width:100%;height:calc(100vh - 230px);min-height:480px;border:1px solid rgba(255,255,255,.14);border-radius:12px;background:#fff}@media (max-width:999px){#wl .mls-main{grid-template-columns:minmax(0,1fr)}#wl .mls-d{display:none;border-left:0}#wl .mls-mob{display:inline-flex!important}#wl .mls-bg.vue-apercu .mls-g{display:none}#wl .mls-bg.vue-apercu .mls-d{display:block}#wl .mls-g{padding:12px 12px 90px}#wl .mls-feuille{padding:20px 16px 12px;margin:10px -4px}#wl .mls-top{padding:8px 10px}#wl .mls-act{margin-left:0;flex-basis:100%}#wl .mls-act .btn.go{flex:1 1 auto}#wl iframe.mls-if{height:calc(100vh - 250px)}#wl .mls-btn-f{grid-template-columns:1fr}#wl .mls-ctl{top:-17px}}"; // ✉️ Studio des mails marketing (27/10/2026) : voir mlStudio
  // 27/10/2026 : l'injection de code du site impose ses couleurs de mode sombre aux balises elles-mêmes (p, li, strong/b, h1-h4, a,
  // figcaption, code/pre, souvent en !important : p = #f7f7f7). En mode clair, toutes ces balises héritent donc de l'encre du lab,
  // avec ou sans classe : :where() garde une spécificité basse, si bien que toute règle du lab qui fixe sa propre couleur
  // en !important (p.muted, .ob-c p, titres .rl-ti…) passe toujours devant. Avant, seules les balises SANS classe étaient
  // neutralisées : le résumé et les notes du Correcteur (p.rl-res, p.rl-gn) restaient blanc cassé sur le papier.
  // 🎙️ Aile Studio (06/12/2026) : plan, panneaux de la régie (feuille claire, lisible aussi en mode clair), porte gauche du couloir
  CSS += "#wl .phl-porte.wl-pg .phl-porte-fl{animation-name:wlpousseg}@keyframes wlpousseg{0%,100%{transform:translateX(0)}50%{transform:translateX(-5px)}}#wl .st-el{cursor:pointer}#wl .st-el:hover{filter:brightness(1.25)}" +
    "#wl .st-sub{font:14px/1.4 Inter,system-ui,sans-serif;color:#f3ece0;background:rgba(0,0,0,.55);border-radius:10px;padding:8px 12px;max-height:58px;overflow:hidden}#wl.wl-clair .st-sub{background:rgba(255,255,255,.85);color:#1f1a12}" +
    // Onglets du Studio (07/12/2026) : ils vont à la ligne (la barre de défilement horizontale était invisible et la molette ne défile pas
    // de côté) ; couleurs en !important, sinon la règle du thème « .gh-btn, button { background-color:#00ff77 !important } » les peint tous
    // en vert et l'onglet actif ne se voit plus. Même protection pour le bouton du micro. Sélecteurs sous « .paper » : la feuille claire
    // dérivée les recopie alors tels quels (sinon elle éclaircit le vert de l'onglet actif et le rouge du micro).
    "#wl .st-p{font-family:Inter,system-ui,sans-serif}#wl .st-p h2{margin-top:22px}#wl .st-nav{display:flex;flex-wrap:wrap;gap:6px;margin:-6px 0 16px;padding-bottom:4px}#wl .paper .st-nav button{flex:0 0 auto;border:1px solid #d8cfbd!important;background:#fff!important;color:#3c3426!important;-webkit-text-fill-color:#3c3426!important;border-radius:999px!important;padding:7px 12px!important;font:600 13.5px Inter,sans-serif!important;text-transform:none!important;letter-spacing:normal!important;box-shadow:none!important;cursor:pointer}#wl .paper .st-nav button:hover{border-color:#0a7a45!important}#wl .paper .st-nav button.on{background:#0a7a45!important;border-color:#0a7a45!important;color:#fff!important;-webkit-text-fill-color:#fff!important}" +
    "#wl .st-tag{display:inline-block;margin:0 4px 2px 0;padding:1px 8px;border-radius:999px;background:#ece4d2;color:#4a4236;font:700 12px Inter,sans-serif;vertical-align:middle}#wl .st-tag.g{background:#d9f5e3;color:#14532d}#wl .st-tag.a{background:#fff1d6;color:#7a4b00}#wl .st-tag.r{background:#ffe1e6;color:#9b1c33}#wl .st-tag.b{background:#e3eeff;color:#1d4a8a}" +
    "#wl .st-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0}#wl .st-l{font-size:13.5px;color:#5e5544}#wl .st-small{font-size:13px;color:#6b6152;line-height:1.45}#wl .st-form{display:flex;flex-direction:column;gap:6px}" +
    "#wl .st-grid{display:grid;grid-template-columns:1fr;gap:10px;margin:8px 0 12px}#wl .st-grid label{display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600;color:#4a4236}@media (min-width:640px){#wl .st-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}" +
    "#wl .st-p .in{font-size:16px!important;background:#fff!important;color:#1f1a12!important;border:1px solid #d8cfbd!important;border-radius:8px!important;min-height:42px}#wl .st-sw{display:flex;gap:8px;align-items:center;font-size:14.5px;margin:6px 0;color:#1f1a12}#wl .st-sw.big{font-size:16px;font-weight:700}#wl .st-sw input,#wl .st-jours input{width:20px;height:20px;accent-color:#0a7a45}" +
    "#wl .st-jours{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 10px}#wl .st-jours label{display:flex;gap:5px;align-items:center;padding:6px 10px;border:1px solid #d8cfbd;border-radius:999px;background:#fff;font-size:14px;color:#1f1a12}" +
    "#wl .st-save{position:sticky;bottom:0;background:linear-gradient(transparent,#f8f4ea 30%);padding:18px 0 4px;margin-top:10px}" +
    "#wl .st-tl{display:flex;flex-direction:column;gap:6px}#wl .st-bloc{font:800 11.5px Inter,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#7a6e58;margin:12px 0 2px}#wl .st-seg{border-left:4px solid var(--c);background:#fff;border-radius:0 8px 8px 0;padding:8px 10px}#wl .st-seg.cur{box-shadow:0 0 0 2px var(--c);background:#fffbe8}#wl .st-seg.passe{opacity:.62}#wl .st-seg.off{opacity:.45}#wl .st-seg.off .st-tx{text-decoration:line-through}" +
    "#wl .st-sh{display:flex;flex-wrap:wrap;gap:4px;align-items:center;font-size:14px}#wl .st-sh b{margin-right:4px}#wl .st-sh .btn{padding:2px 9px!important;min-height:28px}#wl .st-d{font:12px ui-monospace,monospace;color:#6b6152;margin-left:auto}#wl .st-tx{font-size:14.5px;line-height:1.45;color:#1f1a12;margin-top:4px}#wl .st-tx.cons{color:#7a6e58;font-style:italic}" +
    "#wl .st-chat{max-height:55vh;overflow:auto;overscroll-behavior:contain}" +
    "#wl .st-em{display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between;align-items:center;padding:10px 0;border-top:1px solid #e3dac8}#wl .st-em audio{width:100%;max-width:320px}#wl .st-q{padding:10px 0;border-top:1px solid #e3dac8;font-size:14.5px}#wl .st-qh{margin-bottom:4px}#wl .st-q.biffee .st-qt{text-decoration:line-through;text-decoration-color:#d42a44;text-decoration-thickness:2px;color:#7a6e58}" +
    "#wl .st-perso{border:1px solid #e3dac8;border-left:5px solid var(--c);border-radius:10px;background:#fff;padding:12px;margin:10px 0}#wl .st-ph{display:flex;gap:10px;align-items:flex-start}#wl .st-ph>div{flex:1;min-width:0}#wl .st-av{font-size:28px;line-height:1}" +
    "#wl .st-tot{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:4px 0 10px}#wl .st-tot>div{padding:10px 12px;border-radius:12px;background:#f3ead6;border:1px solid #d8cfbd;display:flex;flex-direction:column;gap:2px}#wl .st-tot b{font-size:22px;color:#1f1a12}#wl .st-tot span{font-size:12.5px;color:#6b6152}" +
    "#wl .st-bar{position:relative;display:flex;justify-content:space-between;padding:7px 10px;margin:4px 0;border-radius:8px;background:#efe6d0;overflow:hidden;font-size:14px}#wl .st-bar i{position:absolute;left:0;top:0;bottom:0;background:rgba(10,122,69,.18)}#wl .st-bar span,#wl .st-bar b{position:relative}" +
    "#wl .st-j>div{font:13px/1.45 ui-monospace,monospace;padding:6px 0;border-top:1px solid #e3dac8;color:#1f1a12}#wl .st-j>div span{display:block;color:#7a6e58;font-size:11.5px}#wl .st-j .alerte{color:#7a4b00}#wl .st-j .erreur{color:#9b1c33}" +
    "#wl .st-int{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:12px 14px;border-radius:12px;margin:0 0 14px;font-size:15px;color:#1f1a12}#wl .st-int.test{background:#fff6e0;border:1px dashed #e0a020}#wl .st-int.public{background:#e6f6ec;border:1px solid #7cc79a}#wl .st-int>div{flex:1 1 220px}" +
    "#wl .st-mic{display:flex;flex-direction:column;align-items:center;gap:10px;padding:18px 0}#wl .st-mic-test,#wl .st-mic{width:100%}#wl .st-mic-tete{display:flex;align-items:center;gap:10px;flex-wrap:wrap;width:100%}#wl .st-mic-tete b{font:800 12px Inter,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:#1f1a12}#wl .st-mic-etat{margin-left:auto;font:600 13.5px Inter,sans-serif;color:#6b6152}#wl .st-mic-etat.ok{color:#0a7a45}#wl .st-mic-etat.moyen{color:#9a6400}#wl .st-mic-etat.ko{color:#a3122a}#wl .st-onde{display:block;width:100%;height:64px;background:#fff;border:1px solid #d8cfbd;border-radius:8px}#wl .st-mic-sel{display:flex;align-items:center;gap:8px;width:100%;font:600 13px Inter,sans-serif;color:#4a4236}#wl .st-mic-sel select{flex:1;min-width:0}#wl .paper .st-micb{width:220px;max-width:100%;min-height:64px;border-radius:999px!important;border:0!important;background:#1f1a12!important;color:#fff!important;-webkit-text-fill-color:#fff!important;font:700 17px Inter,sans-serif!important;text-transform:none!important;letter-spacing:normal!important;box-shadow:none!important;cursor:pointer}#wl .paper .st-micb.on{background:#d42a44!important;animation:stmic 1.2s ease-in-out infinite}@keyframes stmic{50%{box-shadow:0 0 0 10px rgba(212,42,68,.18)}}#wl .st-micb.ld{opacity:.6}";
  var CSS_CLAIR_MAIN = "#wl.wl-clair .floor svg rect[fill=\"#0a0806\"]{fill:#ddd5c6}\n#wl.wl-clair .floor svg rect[fill=\"#100d09\"]{fill:#e9e2d5}\n#wl.wl-clair .floor svg rect[fill=\"#16110b\"]{fill:#f7f0e4}\n#wl.wl-clair .floor svg rect[fill=\"#0b1216\"]{fill:#ebf2f6}\n#wl.wl-clair .floor svg rect[fill=\"#120e19\"]{fill:#f1ecf7}\n#wl.wl-clair .floor svg rect[fill=\"#0c1414\"]{fill:#e9f4f3}\n#wl.wl-clair .floor svg rect[fill=\"#0f140c\"]{fill:#eff5e9}\n#wl.wl-clair .floor svg rect[fill=\"#0c0f16\"]{fill:#ebeef7}\n#wl.wl-clair .floor svg rect[fill=\"#0a0d0b\"]{fill:#eef2ef}\n#wl.wl-clair .floor svg rect[fill=\"#16100c\"]{fill:#f8efe7}\n#wl.wl-clair .floor svg rect[fill=\"#110d07\"]{fill:#f5efe3}\n#wl.wl-clair .floor svg rect[fill=\"#08120f\"]{fill:#e7f4ef}\n#wl.wl-clair .floor svg rect[stroke=\"rgba(243,236,224,.16)\"]{stroke:rgba(31,26,18,.2)}\n#wl.wl-clair .floor svg path[stroke=\"rgba(0,0,0,.6)\"]{stroke:rgba(60,45,20,.1)}\n#wl.wl-clair .floor svg path[stroke=\"rgba(255,190,90,.18)\"]{stroke:rgba(150,100,30,.38)}\n#wl.wl-clair .floor svg pattern path[stroke=\"rgba(255,255,255,.035)\"]{stroke:rgba(31,26,18,.06)}\n#wl.wl-clair .floor svg pattern path[stroke=\"rgba(255,190,90,.05)\"]{stroke:rgba(150,100,30,.12)}\n#wl.wl-clair .tip,#wl.wl-clair .paper{box-shadow:0 12px 40px rgba(60,45,20,.22)}\n#wl.wl-clair :where(p,li,b,strong,em,i,figcaption,code,pre){color:inherit!important;-webkit-text-fill-color:currentColor!important;text-shadow:none!important}\n#wl.wl-clair :where(h1,h2,h3,h4,h5,h6){color:rgba(31,26,18,.82)!important;-webkit-text-fill-color:currentColor!important;text-shadow:none!important}\n#wl.wl-clair a:not(.btn):not(.chip){color:#0a7a45!important;-webkit-text-fill-color:currentColor!important;text-shadow:none!important}\n#wl.wl-clair p.muted,#wl.wl-clair p.hint,#wl.wl-clair p.cz-s{color:rgba(31,26,18,.68)!important;-webkit-text-fill-color:currentColor!important}\n#wl.wl-clair .mls-btn,#wl.wl-clair .mls-av{color:#fff!important;-webkit-text-fill-color:#fff!important}";
  CSS_CLAIR_MAIN += "\n#wl.wl-clair .ml .ml-save{background:linear-gradient(180deg,transparent,rgba(247,240,228,.96) 30%)}\n#wl.wl-clair .ml label.ml-l{color:rgba(31,26,18,.85)}\n#wl.wl-clair .ml .ml-b,#wl.wl-clair .ml .ml-col{border-color:rgba(31,26,18,.15)}"; // ✉️ Mails marketing en mode clair
  CSS_CLAIR_MAIN += "\n#wl.wl-clair .rl-d del{background:rgba(200,30,60,.12)!important;color:#9b1c33!important;-webkit-text-fill-color:currentColor!important;text-decoration-color:rgba(155,28,51,.7)!important}#wl.wl-clair .rl-d ins{background:rgba(10,122,69,.14)!important;color:#08552f!important;-webkit-text-fill-color:currentColor!important}"; // 🖍️ Correcteur : barré/ajouté lisibles sur le papier
  CSS_CLAIR_MAIN += "\n#wl.wl-clair .ob-trou{box-shadow:0 0 0 200vmax rgba(24,18,10,.58)!important;outline-color:#0a7a45!important}#wl.wl-clair .ob-voile.plein{background:rgba(24,18,10,.58)!important}#wl.wl-clair .ob-carte{box-shadow:0 24px 70px rgba(40,30,15,.35),0 0 0 6px rgba(10,122,69,.08)!important}"; // visite guidée : le projecteur reste sombre en mode clair

  // ---------- le plan de la rédaction (SVG, 1600 × 1000) ----------
  // Plan en largeur (21/10/2026) : 4 pièces par rangée, 2 rangées → beaucoup moins haut, tout le monde voit tous les bureaux.
  // Plan sur TROIS rangées (23/10/2026) : sur deux rangées de 3200 de large, tout devenait minuscule sur un portable.
  // Rangée 1 = l'écriture (rédaction, secrétariat, bibliothèque) ; rangée 2 = ce qui en sort (courrier, marbre, décisions) ;
  // rangée 3 = l'arrière (chef, service client, marketing, comptabilité). Deux couloirs : y 390 et y 760 (CORR).
  // v2 (23/10) : rangées resserrées à ce dont elles ont besoin (étagère à 80 %) et toile moins large -> plan moins haut, tout plus grand.
  var PLAN_W = 1700, PLAN_H = 1150, CORR = [390, 760];
  var ROOMS = [
    { key: 'redac', name: 'Salle de rédaction', x: 30, y: 30, w: 560, h: 330, floor: '#16110b' },
    { key: 'secr', name: 'Secrétariat', x: 610, y: 30, w: 620, h: 330, floor: '#0b1216' },
    { key: 'biblio', name: 'Bibliothèque', x: 1250, y: 30, w: 420, h: 330, floor: '#120e19' },
    { key: 'courrier', name: 'Salle du courrier', x: 30, y: 420, w: 440, h: 310, floor: '#0c0f16' },
    { key: 'marbre', name: 'Le marbre · Ghost', x: 490, y: 420, w: 440, h: 310, floor: '#0a0d0b' },
    { key: 'decisions', name: 'Salle des décisions · Usine', x: 950, y: 420, w: 720, h: 310, floor: '#08120f' },
    { key: 'chef', name: 'Bureau du rédacteur en chef', x: 30, y: 790, w: 440, h: 330, floor: '#0f140c' },
    { key: 'sc', name: 'Service client · subs@', x: 490, y: 790, w: 280, h: 330, floor: '#0c1414' },
    { key: 'mk', name: 'Marketing · redaction@', x: 790, y: 790, w: 280, h: 330, floor: '#16100c' },
    { key: 'compta', name: 'Arrière-salle · comptabilité', x: 1090, y: 790, w: 580, h: 330, floor: '#110d07' }
  ];
  function rooms() { return ROOMS; }
  function people() {
    var eq = D().equipe || [];
    // 23/10/2026 : un bureau par journaliste ACTIVE (3 postes au plus) ; inactive = plus de bureau ; aucune = « poste à attribuer ».
    var js = eq.filter(function (w) { return w.role !== 'chef' && w.actif !== false; }).slice(0, 3);
    var chef = eq.filter(function (w) { return w.role === 'chef' && w.actif !== false; })[0] || { id: 'chef', nom: 'Le rédacteur en chef', titre: 'Rédacteur en chef' };
    var xs = js.length === 3 ? [110, 250, 390] : js.length === 2 ? [150, 330] : [240]; // 25/10/2026 : la droite de la salle est au Correcteur
    var list = [];
    if (!js.length) list.push({ key: 'j:vide', kind: 'journaliste', vide: true, nom: 'Poste de la journaliste', titre: 'à attribuer', emoji: '✍️', hue: 330, x: 240, y: 215 });
    js.forEach(function (w, i) { list.push({ key: 'j:' + w.id, id: w.id, kind: 'journaliste', nom: w.nom, titre: w.titre, test: !!w.test, emoji: '✍️', hue: [330, 300, 15][i], x: xs[i], y: 215 }); });
    list.push({ key: 'chef', id: chef.id, kind: 'chef', nom: chef.nom, titre: chef.titre || 'Rédacteur en chef', emoji: '🧐', hue: 40, x: 250, y: 950 });
    list.push({ key: 'courrier', kind: 'courrier', nom: 'Le Courrier', titre: 'Suit les réponses', emoji: '📬', x: 330, y: 590, device: true });
    list.push({ key: 'marbre', kind: 'marbre', nom: 'Le Marbre', titre: 'Les brouillons Ghost', emoji: '📰', x: 770, y: 590, device: true });
    // Postes du catalogue (shared/wl-catalogue.json) qui ont un emplacement : leur bureau, automatiquement.
    (CAT.postes || []).forEach(function (P) { if (P.plan) list.push({ key: P.id, kind: P.id, nom: P.nom, titre: P.titre || '', emoji: P.emoji, hue: P.plan.teinte == null ? 210 : P.plan.teinte, x: P.plan.x, y: P.plan.y, catalogue: true }); });
    // Salle des décisions (22/10/2026) : ce que Telegram montrait et permettait de commander, en propre. Chaque poste = une entrée
    // de DECISIONS (plus bas) ; la future « Décisions vidéo » s'ajoute ici avec sa propre clé, sans toucher au reste.
    list.push({ key: 'radar', kind: 'radar', nom: 'Le Radar', titre: 'Les sujets du jour', emoji: '📡', x: 1130, y: 590, device: true });
    list.push({ key: 'votes', kind: 'votes', nom: 'Votes du public', titre: 'posthumain.com/vote', emoji: '🗳️', x: 1470, y: 590, device: true });
    return list;
  }
  function P(key) { return people().filter(function (p) { return p.key === key; })[0]; }
  function isMe(p) { return !!p.id && p.id === D().me.id; }
  function stOf(p) {
    var b = S.busy[p.kind];
    if (b) return { s: 'on', why: b };
    if (p.kind === 'secretaire') { var n = by('brouillon').length, nr = relancesPretes().length; return n || nr ? { s: 'slot', why: [n ? n + ' mail' + pl(n) + ' à valider' : '', nr ? nr + ' relance' + pl(nr) + ' prête' + pl(nr) : ''].filter(Boolean).join(' · ') } : { s: 'off', why: 'prête à écrire' }; }
    if (p.kind === 'assistant') { var k = S.qs.filter(function (q) { return q.garde; }).length; return S.art ? (k ? { s: 'slot', why: k + ' question' + pl(k) + ' retenue' + pl(k) } : { s: 'off', why: 'prêt à aider' }) : { s: 'off', why: 'choisissez un article' }; }
    if (p.kind === 'courrier') { var r = by('a répondu').length, e = by('envoyé').length; return r ? { s: 'on', why: r + ' réponse' + pl(r) + ' à traiter' } : e ? { s: 'slot', why: e + ' en attente de réponse' } : { s: 'off', why: 'aucun courrier en cours' }; }
    if (p.kind === 'sc' || p.kind === 'mk') {
      var ms = mailsBureau(p.kind), nd = ms.filter(function (m) { return m.categorie === 'demande' && !m.brouillon_corps; }).length, nb = ms.filter(function (m) { return m.brouillon_corps; }).length, nv = ms.filter(function (m) { return m.categorie === 'verifier'; }).length;
      return nd ? { s: 'on', why: nd + ' demande' + pl(nd) + ' à traiter' } : nb ? { s: 'slot', why: nb + ' réponse' + pl(nb) + ' à valider' } : nv ? { s: 'slot', why: nv + ' mail' + pl(nv) + ' à vérifier' } : { s: 'off', why: 'boîte à jour' };
    }
    if (p.kind === 'compta') {
      var R = S.pieces || {}, me0 = D().me, af = (R.conversions || []).filter(function (c) { return c.statut === 'a_facturer' && (me0.chef || c.membre === me0.id); }).length;
      var av = me0.chef ? (R.pieces || []).filter(function (x) { return x.statut === 'a_verifier'; }).length : 0;
      var dm = me0.chef ? Object.keys(R.demandes || {}).filter(function (k) { return R.demandes[k] === R.mois && ((R.soldes || {})[k] || 0) > 0; }).length : 0;
      return dm ? { s: 'on', why: dm + ' demande' + pl(dm) + ' de paiement' } : af ? { s: 'slot', why: af + ' montant' + pl(af) + ' à facturer' } : av ? { s: 'slot', why: av + ' à vérifier' } : { s: 'off', why: 'compte les pièces' };
    }
    if (p.kind === 'radar') {
      var RD = S.radar;
      if (D().me.chef) { if (!S.alertes && !S.alTente) { S.alTente = 1; setTimeout(chargerAlertes, 0); } var na = S.alertes ? S.alertes.non_lues || 0 : 0; if (na) return { s: 'slot', why: '⚠️ ' + na + ' alerte' + pl(na) + ' de l’Usine' }; }
      if (!RD) return { s: 'off', why: 'ouvrir pour voir les sujets' };
      if (!RD.ok) return { s: 'err', why: 'à configurer' };
      var nv = (RD.votes || []).filter(function (v) { return v.statut === 'new'; }).length, nf = (RD.file || []).length;
      return nv ? { s: 'on', why: '🗳️ sujet voté en tête' } : nf ? { s: 'slot', why: nf + ' sujet' + pl(nf) + ' en file' } : { s: 'off', why: (RD.sujets || []).length + ' sujet' + pl((RD.sujets || []).length) + ' notés' };
    }
    if (p.kind === 'votes') return { s: 'off', why: 'la salle des votes' };
    if (p.kind === 'marbre') { var a = D().articles.filter(function (x) { return x.statut !== 'published'; }).length, au = S.marbre && S.marbre.ok ? (S.marbre.brouillons || []).filter(function (x) { return x.statut === 'drafted' && !mbEnCours(x); }).length : 0, af = S.marbre && S.marbre.ok ? mbFinisHorsUsine().length : 0;
      if (au || af) return { s: 'on', why: (au + af) + ' brouillon' + pl(au + af) + ' à relire et approuver' }; return { s: a ? 'slot' : 'off', why: a + ' brouillon' + pl(a) + ' sur le marbre' }; }
    if (p.vide) return { s: 'off', why: 'poste à attribuer' };
    if (isMe(p)) return { s: 'on', why: 'vous êtes ici' };
    return { s: 'off', why: p.titre || '' };
  }
  function personSVG(p, st) {
    var hair = 'hsl(' + p.hue + ',55%,' + (st === 'off' ? 30 : 44) + '%)';
    var shirt = 'hsl(' + p.hue + ',35%,' + (st === 'off' ? 19 : 27) + '%)';
    return '<g class="bob">' +
      '<ellipse cx="0" cy="50" rx="27" ry="14" fill="' + shirt + '" stroke="rgba(0,0,0,.5)"/>' +
      '<circle cx="-12" cy="42" r="2.6" fill="#c9a286"/><circle cx="12" cy="42" r="2.6" fill="#c9a286"/>' +
      '<ellipse cx="0" cy="33" rx="6.5" ry="3.6" fill="#d9b49a"/>' +
      '<circle cx="0" cy="43" r="12.5" fill="' + hair + '"/>' +
      '<path d="M-8 35.5 q8 -3.5 16 0" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="1.5"/>' +
      '<ellipse cx="-20" cy="36" rx="5" ry="7" fill="' + shirt + '" transform="rotate(-25 -20 36)"/>' +
      '<ellipse cx="20" cy="36" rx="5" ry="7" fill="' + shirt + '" transform="rotate(25 20 36)"/></g>';
  }
  // ⓘ « Qui fait quoi » (23/10/2026) : UN bouton par salle, dans le coin supérieur droit de la pièce (aligné sur la plaque du nom),
  // calculé depuis la géométrie des salles (ROOMS) et les bureaux qu'elles contiennent (catalogue, stations) : rien n'est placé au pixel.
  // Décor fixe dessiné sur le plan (mêmes coordonnées que tableauSVG / étagères / coffre / table des caisses) : à éviter pour le ⓘ.
  var DECOR_OBST = [[60, 62, 200, 80], [1270, 66, 342, 14], [1590, 808, 64, 70], [1350, 915, 300, 150]];
  // Obstacles du plan pour le ⓘ : bureaux (avec emoji, ☎️, voyant), appareils, piles de documents, décor fixe.
  function obstaclesPlan() {
    var o = DECOR_OBST.slice();
    people().forEach(function (p) {
      if (p.device) o.push([p.x - 125, p.y - 90, 250, 150]);
      else { var w = p.kind === 'chef' ? 170 : 132; o.push([p.x - w / 2 - 20, p.y - 66, w + 52, 196]); }
      if (p.kind !== 'secretaire') o.push([p.x - 80, (p.device ? p.y - 118 : p.y - 82) - 40, 160, 72]);
    });
    return o;
  }
  // Coin supérieur droit de la salle, sur la ligne de la plaque ; si la place est prise (plaque trop longue, décor, bureau),
  // on glisse vers la gauche sur la même ligne, puis sur la ligne juste en dessous. Calculé, jamais placé au pixel par salle.
  function infoPos(r) {
    var R = 27, ob = obstaclesPlan(), fin = r.x + 10 + plaqueL(r) + 6;
    var libre = function (x, y) { return ob.every(function (b) { var nx = Math.max(b[0], Math.min(x, b[0] + b[2])), ny = Math.max(b[1], Math.min(y, b[1] + b[3])); return (nx - x) * (nx - x) + (ny - y) * (ny - y) >= R * R; }); };
    var lignes = [r.y + 22, r.y + 60];
    for (var l = 0; l < lignes.length; l++) for (var x = r.x + r.w - 30; x - 25 >= r.x + 10; x -= 18) {
      if (l === 0 && x - 25 < fin) break;
      if (libre(x, lignes[l])) return { x: x, y: lignes[l] };
    }
    return { x: r.x + r.w - 30, y: r.y + 22 };
  }
  function plaqueL(r) { return Math.round(r.name.length * 10.2 + 12); }
  function salleDe(p) { return ROOMS.filter(function (r) { return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h; })[0] || null; }
  function membresSalle(r) { return people().filter(function (p) { return salleDe(p) === r && infoSujet(p.key); }); }
  function infoSallesSVG() {
    return ROOMS.map(function (r) {
      var m = membresSalle(r); if (!m.length) return '';
      // même ligne que la plaque du nom ; si la plaque est trop longue pour la salle (salle étroite), juste en dessous, au bord droit
      var ip = infoPos(r), cx = ip.x, cy = ip.y;
      return '<g class="info-svg" data-act="info" data-id="' + esc('salle:' + r.key) + '" transform="translate(' + cx + ',' + cy + ')" role="button" tabindex="0" aria-label="' + esc('Qui fait quoi : ' + r.name) + '" data-tip="' + esc('ⓘ Qui fait quoi|' + r.name + ' : ' + m.map(function (p) { return p.nom; }).join(', ') + '|') + '">' +
        '<circle class="info-hit" r="25" fill="transparent"/><circle r="11" fill="#15110c" stroke="rgba(243,236,224,.5)"/><text x="0" y="4.5" text-anchor="middle" font-size="13" font-weight="700" font-style="italic" font-family="Georgia,serif" fill="#f3ece0">i</text></g>';
    }).join('');
  }
  function colOf(st) { return st === 'on' ? '#00ff77' : st === 'slot' ? '#ffb020' : st === 'err' ? '#ff3d5a' : '#1f2a24'; }
  function deskSVG(p) {
    var o = stOf(p), st = o.s, scr = colOf(st), glow = st !== 'off';
    var big = p.kind === 'chef';
    var w = big ? 170 : 132, h = big ? 64 : 54;
    var deco = '';
    if (p.kind === 'secretaire') deco = '<rect x="30" y="-20" width="26" height="18" rx="2" fill="#5a4a2e" stroke="rgba(255,255,255,.2)"/><rect x="33" y="-17" width="20" height="3" fill="#f3e6c6"/><rect x="33" y="-12" width="20" height="3" fill="#f3e6c6"/>';
    else if (p.kind === 'compta') deco = '<rect x="-60" y="-22" width="22" height="28" rx="3" fill="#2d2a24" stroke="rgba(255,255,255,.25)"/><rect x="-57" y="-19" width="16" height="6" fill="#9fe8b4"/><rect x="-57" y="-10" width="4" height="4" fill="#ccc"/><rect x="-51" y="-10" width="4" height="4" fill="#ccc"/><rect x="-45" y="-10" width="4" height="4" fill="#ffb020"/><rect x="34" y="-20" width="24" height="18" rx="2" fill="#5b1f1f"/><rect x="37" y="-17" width="18" height="2" fill="#e8c27a"/>';
    else if (p.kind === 'assistant') deco = '<rect x="-58" y="-20" width="8" height="26" fill="#7a3b2a"/><rect x="-49" y="-20" width="7" height="26" fill="#2a5a7a"/><rect x="-41" y="-20" width="8" height="26" fill="#3b7a2a"/>';
    else if (p.kind === 'chef') deco = '<rect x="-70" y="-24" width="40" height="14" rx="3" fill="#b8913e"/><text x="-50" y="-13.5" text-anchor="middle" font-size="8.5" font-weight="800" fill="#1f1a12">CHEF</text><circle cx="62" cy="-8" r="7" fill="#4a3426"/><circle cx="62" cy="-8" r="4" fill="#2a1a10"/>';
    else deco = '<circle cx="46" cy="-6" r="6" fill="#4a3426"/><circle cx="46" cy="-6" r="3.5" fill="#2a1a10"/>' + (p.test ? '<g class="testtag"><rect x="-62" y="-24" width="40" height="14" rx="3" fill="#ffb020"/><text x="-42" y="-13.5" text-anchor="middle" font-size="8.5" font-weight="800" fill="#1f1a12">TEST</text></g>' : '');
    return '<g class="ag ' + st + '" data-ag="' + esc(p.key) + '" transform="translate(' + p.x + ',' + p.y + ')">' +
      '<rect x="-100" y="-70" width="200" height="200" rx="14" fill="transparent"/>' +
      (glow ? '<ellipse cx="0" cy="0" rx="' + (big ? 100 : 80) + '" ry="60" fill="url(#halo-' + st + ')"/>' : '') +
      (p.vide ? '' : '<circle cx="0" cy="52" r="23" fill="#221c15" stroke="rgba(255,255,255,.08)"/>') +
      '<rect class="deskTop" x="' + (-w / 2) + '" y="-30" width="' + w + '" height="' + h + '" rx="7" fill="' + (big ? 'url(#wood)' : '#2c261d') + '" stroke="rgba(255,255,255,.14)"/>' +
      '<rect x="' + (-w / 2 + 6) + '" y="-24" width="' + (w - 12) + '" height="' + (h - 12) + '" rx="5" fill="' + (big ? 'rgba(0,0,0,.18)' : '#221d16') + '"/>' +
      '<rect class="scr" x="-36" y="-26" width="72" height="9" rx="2.5" fill="' + scr + '" ' + (glow ? 'filter="url(#glow)"' : '') + '/>' +
      (glow ? '<path d="M-34 -17 L34 -17 L52 22 L-52 22 Z" fill="' + scr + '" opacity=".07"/>' : '') +
      '<rect x="-24" y="2" width="48" height="10" rx="2" fill="#3e372b"/>' + deco +
      // 23/10/2026 : la personne est dessinée APRÈS le bureau (au-dessus) : avec son léger flottement, elle passait sous le plateau
      (p.vide ? '' : personSVG(p, st)) +
      '<circle class="ledsvg ' + st + '" cx="' + (w / 2 - 8) + '" cy="-24" r="5" fill="' + (st === 'off' ? '#3a4440' : scr) + '" ' + (st !== 'off' ? 'filter="url(#glow)"' : '') + '/>' +
      '<g transform="translate(' + (-w / 2 + 2) + ',-46)"><circle r="17" fill="#15110c" stroke="rgba(255,190,90,.4)"/><text x="0" y="6" text-anchor="middle" font-size="18">' + p.emoji + '</text></g>' +
      (TEL_POSTES[p.kind] && telPeut(p.kind) ? '<g class="tel-svg" data-act="tel" data-id="' + p.kind + '" transform="translate(' + (w / 2 - 2) + ',-46)" data-tip="' + esc('☎️ Appeler ' + TEL_POSTES[p.kind].nom + '|une requête libre, écrite ou dictée|') + '"><circle r="15" fill="#15110c" stroke="rgba(0,255,119,.55)"/><text x="0" y="5.5" text-anchor="middle" font-size="15">☎️</text></g>' : '') +
      '<text class="lbl" x="0" y="96" text-anchor="middle">' + esc(p.nom) + '</text>' +
      '<text class="lbl2" x="0" y="116" text-anchor="middle">' + esc(o.why) + '</text>' +
      (isMe(p) ? '<g class="here" transform="translate(0,140)"><rect x="-46" y="-12" width="92" height="22" rx="11" fill="#00ff77"/><text y="4" text-anchor="middle" font-size="11.5" font-weight="800" fill="#05170d">VOUS ÊTES ICI</text></g>' : '') +
      '</g>';
  }
  function deviceSVG(p) {
    var o = stOf(p), st = o.s, col = colOf(st), s = '';
    if (p.kind === 'courrier') {
      s += '<rect x="-110" y="-60" width="220" height="110" rx="8" fill="url(#wood)" stroke="rgba(255,255,255,.14)"/>';
      var rep = by('a répondu').length, att = by('envoyé').length, k = 0;
      for (var r = 0; r < 3; r++) for (var c = 0; c < 6; c++) {
        var x = -100 + c * 34, y = -52 + r * 33, fill = '#1b150f';
        var env = k < rep ? '#7dffb8' : k < rep + att ? '#a9cdff' : '';
        s += '<rect x="' + x + '" y="' + y + '" width="30" height="28" rx="2" fill="' + fill + '" stroke="rgba(0,0,0,.6)"/>';
        if (env) s += '<rect x="' + (x + 4) + '" y="' + (y + 7) + '" width="22" height="14" rx="1.5" fill="' + env + '"' + (k < rep ? ' filter="url(#glow)"' : '') + '/><path d="M' + (x + 4) + ' ' + (y + 7) + ' l11 8 l11 -8" stroke="rgba(0,0,0,.45)" fill="none"/>';
        k++;
      }
    } else if (p.kind === 'radar') {
      s += '<rect x="-110" y="-60" width="220" height="110" rx="10" fill="#101a16" stroke="rgba(0,255,119,.25)"/>' +
        '<circle cx="0" cy="-5" r="46" fill="#06100c" stroke="rgba(0,255,119,.35)"/><circle cx="0" cy="-5" r="30" fill="none" stroke="rgba(0,255,119,.18)"/><circle cx="0" cy="-5" r="14" fill="none" stroke="rgba(0,255,119,.18)"/>' +
        '<path d="M0 -5 L0 -51 A46 46 0 0 1 40 -28 Z" fill="rgba(0,255,119,.18)"><animateTransform attributeName="transform" type="rotate" from="0 0 -5" to="360 0 -5" dur="6s" repeatCount="indefinite"/></path>';
      var pts = Math.min(((S.radar || {}).sujets || []).length, 7);
      for (var j = 0; j < pts; j++) { var an = j * 2.3, rr = 12 + (j * 9) % 32; s += '<circle cx="' + (Math.cos(an) * rr).toFixed(1) + '" cy="' + (-5 + Math.sin(an) * rr).toFixed(1) + '" r="3" fill="#7dffb8" filter="url(#glow)"/>'; }
    } else if (p.kind === 'votes') {
      s += '<rect x="-70" y="-30" width="140" height="80" rx="8" fill="#1d2a24" stroke="rgba(0,255,119,.3)"/><rect x="-40" y="-36" width="80" height="8" rx="3" fill="#0a0f0c" stroke="rgba(0,255,119,.4)"/>' +
        '<rect x="-14" y="-62" width="28" height="34" rx="2" fill="#f3ead6" transform="rotate(-6 0 -45)"/><text x="0" y="22" text-anchor="middle" font-size="12" font-weight="800" fill="#00ff77" font-family="monospace">VOTE</text>';
    } else {
      s += '<rect x="-110" y="-55" width="220" height="100" rx="8" fill="#2b2b2b" stroke="rgba(255,255,255,.16)"/><rect x="-100" y="-45" width="200" height="80" rx="4" fill="#3a3a3a"/>';
      var n = Math.min(D().articles.length, 6);
      for (var i = 0; i < n; i++) s += '<rect x="' + (-92 + i * 31) + '" y="-38" width="26" height="34" rx="2" fill="#f3ead6" transform="rotate(' + ((i % 3) - 1) * 4 + ' ' + (-79 + i * 31) + ' -21)"/><rect x="' + (-88 + i * 31) + '" y="-32" width="18" height="3" fill="#9a8f78"/><rect x="' + (-88 + i * 31) + '" y="-26" width="14" height="3" fill="#bdb29a"/>';
      s += '<rect x="-60" y="10" width="120" height="16" rx="3" fill="#1d1d1d"/><text x="0" y="22" text-anchor="middle" font-size="10" font-weight="800" fill="#00ff77" font-family="monospace">GHOST</text>';
    }
    return '<g class="ag ' + st + '" data-ag="' + p.key + '" transform="translate(' + p.x + ',' + p.y + ')">' +
      '<rect x="-120" y="-80" width="240" height="210" fill="transparent"/>' +
      (st !== 'off' ? '<ellipse cx="0" cy="0" rx="130" ry="80" fill="url(#halo-' + st + ')"/>' : '') + s +
      '<circle class="ledsvg ' + st + '" cx="104" cy="-66" r="5" fill="' + (st === 'off' ? '#3a4440' : col) + '" ' + (st !== 'off' ? 'filter="url(#glow)"' : '') + '/>' +
      '<g transform="translate(-112,-72)"><circle r="17" fill="#15110c" stroke="rgba(255,190,90,.4)"/><text x="0" y="6" text-anchor="middle" font-size="18">' + p.emoji + '</text></g>' +
      '<text class="lbl" x="0" y="80" text-anchor="middle">' + esc(p.nom) + '</text><text class="lbl2" x="0" y="100" text-anchor="middle">' + esc(o.why) + '</text></g>';
  }
  // fiches qui flottent au-dessus de chaque employé : ce qui l'attend (cliquer ouvre son bureau)
  function pileOf(p) {
    var me = D().me;
    if (p.kind === 'secretaire') return by('brouillon').concat(relancesPretes()).map(function () { return 'a'; });
    if (p.kind === 'courrier') return by('a répondu').map(function () { return 'g'; }).concat(by('envoyé').map(function () { return 'b'; }));
    if (p.kind === 'assistant') return S.qs.filter(function (q) { return q.garde; }).map(function () { return 'n'; });
    if (p.kind === 'journaliste' && !p.vide) return D().fiches.filter(function (f) { return f.redacteur === p.id && f.statut === 'a répondu'; }).map(function () { return 'g'; });
    if (p.kind === 'chef' && me.chef) return by('inséré').map(function () { return 'w'; });
    if (p.kind === 'sc' || p.kind === 'mk') return mailsBureau(p.kind).map(function (m) { return m.brouillon_corps ? 'a' : m.categorie === 'demande' ? 'g' : 'n'; });
    if (p.kind === 'marbre') return D().articles.filter(function (a) { return a.id === S.art; }).map(function () { return 'w'; });
    return [];
  }
  // Étagère du Secrétariat : une case par enquête (dossier), 4 cases par rayon. Survol = infobulle (titre + avancement), clic = le dossier.
  // Arrière-salle : sur la table du Comptable, une caisse par journaliste avec son solde de pièces ; animation quand il en distribue.
  // Qui gagne des pièces : les rédactrices, plus le rédacteur en chef s'il a activé le « mode récompense (test) » dans ses Paramètres.
  function testRec() { return !!(S.pieces && S.pieces.recompense_test); }
  function gagnants() { var so = (S.pieces && S.pieces.soldes) || {}; return (D().equipe || []).filter(function (w) { return (w.role !== 'chef' || testRec()) && (w.actif !== false || (so[w.id] || 0) > 0); }); }
  function estTestM(id) { return !!membre(id).test; }
  function tagTest(id) { return estTestM(id) ? ' <span class="tag eq-test">TEST</span>' : ''; }
  function caissesSVG() {
    var js = gagnants().slice(0, 3);
    var so = (S.pieces && S.pieces.soldes) || {}, X0 = 1500, Y0 = 965, cp = P('compta') || { x: 1230, y: 950 };
    var s = '<g class="compta-deco"><rect x="1590" y="808" width="64" height="70" rx="6" fill="#262626" stroke="rgba(255,255,255,.18)" stroke-width="2"/><circle cx="1622" cy="843" r="13" fill="none" stroke="#9a8a6a" stroke-width="3"/><rect x="1619.5" y="830" width="5" height="10" fill="#9a8a6a"/><text class="lbl2" x="1622" y="894" text-anchor="middle">coffre</text></g>';
    s += '<rect x="' + (X0 - 150) + '" y="' + (Y0 - 50) + '" width="300" height="150" rx="10" fill="url(#wood)" stroke="rgba(255,255,255,.14)"/><text class="lbl2" x="' + X0 + '" y="' + (Y0 + 125) + '" text-anchor="middle">table des caisses</text>';
    var xs = js.length === 3 ? [-95, 0, 95] : js.length === 2 ? [-60, 60] : [0];
    js.forEach(function (w, i) {
      var n = so[w.id] || 0, x = X0 + xs[i], anim = S.caisseAnim && S.caisseAnim[w.id];
      var tas = '';
      for (var k = 0; k < Math.min(6, Math.ceil(n / 5)); k++) tas += '<ellipse cx="' + (x - 14 + (k % 3) * 14) + '" cy="' + (Y0 + 2 - Math.floor(k / 3) * 7) + '" rx="8" ry="4" fill="#ffd25a" stroke="#a87a14"/>';
      s += '<g class="case" data-act="pieces" data-tip="' + esc('Caisse de ' + w.nom + '|🪙 ' + n + ' pièces à convertir|' + (n ? '≈ ' + eurTxt(n * Number((S.pieces || {}).taux || 0)) : 'vide pour l’instant')) + '" data-tip-act="Cliquer pour voir le Comptable">' +
        '<rect x="' + (x - 34) + '" y="' + (Y0 - 18) + '" width="68" height="44" rx="5" fill="#3d2b17" stroke="#c99a3a" stroke-width="2"/>' + tas +
        '<rect x="' + (x - 34) + '" y="' + (Y0 + 8) + '" width="68" height="18" rx="3" fill="#2a1d10"/><text x="' + x + '" y="' + (Y0 + 21) + '" text-anchor="middle" font-size="12" font-weight="800" fill="#ffd77a">🪙 ' + n + '</text>' +
        '<text class="lbl2" x="' + x + '" y="' + (Y0 + 44) + '" text-anchor="middle" style="fill:#f3e6c6">' + esc(w.nom.split(' ')[0]) + '</text>';
      if (anim) for (var c = 0; c < 5; c++) s += '<g><ellipse cx="0" cy="0" rx="8" ry="4" fill="#ffd25a" stroke="#a87a14"><animateMotion dur="' + (0.9 + c * 0.15) + 's" begin="' + (c * 0.18) + 's" fill="freeze" path="M' + cp.x + ' ' + (cp.y + 70) + ' Q' + ((cp.x + x) / 2) + ' ' + (cp.y + 130) + ' ' + x + ' ' + (Y0 - 6) + '"/></ellipse></g>';
      s += '</g>';
    });
    return s;
  }
  function eurTxt(n) { return (Math.round(n * 100) / 100).toFixed(2).replace('.', ',') + ' €'; }
  function etagereSVG() {
    var actifs = vues().filter(function (f) { return f.statut !== 'inséré'; });
    var ivs = aInterviewer().map(function (a) { return { iv: a }; });
    var ds = ivs.concat(dossiers(actifs)), X = 720, Y = 64, CW = 62, CH = 78, cols = 4, rows = 4, max = cols * rows;
    var K = 0.8; // étagère à 80 % (23/10) : cases, montants et zones cliquables réduits ensemble ; le libellé reste à taille normale
    var s = '<g class="etagere" transform="translate(' + X + ' ' + Y + ') scale(' + K + ') translate(' + (-X) + ' ' + (-Y) + ')"><rect x="' + (X - 8) + '" y="' + (Y - 8) + '" width="' + (cols * CW + 16) + '" height="' + (rows * CH + 16) + '" rx="6" fill="#2b2015" stroke="rgba(255,190,90,.25)" stroke-width="2"/>';
    for (var r = 0; r < rows; r++) s += '<rect x="' + (X - 8) + '" y="' + (Y + r * CH + CH - 6) + '" width="' + (cols * CW + 16) + '" height="6" fill="#4a3624"/>';
    var lbl = '<text class="lbl2" x="' + (X + cols * CW * K / 2) + '" y="' + (Y + rows * CH * K + 24) + '" text-anchor="middle">étagère des dossiers' + (ds.length ? ' · ' + ds.length + ' enquête' + pl(ds.length) : ' · vide') + (ivs.length ? ' · 🎙️ ' + ivs.length + ' à interviewer' : '') + '</text>';
    ds.slice(0, max).forEach(function (d, i) {
      var cx = X + (i % cols) * CW, cy = Y + Math.floor(i / cols) * CH;
      if (d.iv) { // enquête premium sans demande d'interview : case au micro, clic = préparer les interviews
        var pv = prepEtat(d.iv.id), prepVa = enCours(pv);
        s += '<g class="case" data-act="' + (prepVa ? 'voir-mails' : 'express') + '" data-id="' + esc(d.iv.id) + '" data-tip="' + esc(d.iv.titre + (prepVa ? '|⏳ préparation des interviews en cours|les mails arrivent dans 1 à 2 minutes' : '|🎙️ interviews pas encore préparées|aucune demande pour l’instant')) + '" data-tip-act="' + (prepVa ? 'Cliquer pour suivre la préparation' : 'Cliquer pour préparer les interviews') + '" transform="translate(' + cx + ',' + cy + ')"><rect x="2" y="4" width="' + (CW - 4) + '" height="' + (CH - 12) + '" rx="4" fill="rgba(255,176,32,.08)" stroke="rgba(255,176,32,.55)" stroke-dasharray="4 3"/>' +
          '<g transform="translate(' + (CW / 2) + ',' + (CH / 2 - 4) + ')"><rect x="-7" y="-18" width="14" height="22" rx="7" fill="#d9d2c3" stroke="#6b5f4a"/><path d="M-11 -2 a11 11 0 0 0 22 0" fill="none" stroke="#d9d2c3" stroke-width="2.5"/><rect x="-1.5" y="9" width="3" height="7" fill="#d9d2c3"/><rect x="-7" y="15" width="14" height="3" rx="1.5" fill="#d9d2c3"/></g>' +
          '<g transform="translate(' + (CW - 14) + ',14)"><circle r="10" fill="#ffb020" filter="url(#glow)"/><text y="4" text-anchor="middle" font-size="11" font-weight="800" fill="#2a1a00">!</text></g></g>';
        return;
      }
      var c = function (st) { return d.fiches.filter(function (f) { return f.statut === st; }).length; };
      var nrel = d.fiches.filter(relancePrete).length, nreb = d.fiches.filter(estRebond).length;
      var col = c('a répondu') ? '#3fd88a' : c('brouillon') || nrel ? '#ffb020' : nreb ? '#ff6b7f' : '#7fb2ff';
      var tip = d.titre + '|' + [c('brouillon') ? c('brouillon') + ' à valider' : '', nrel ? '⏰ ' + nrel + ' relance' + pl(nrel) + ' prête' + pl(nrel) : '', c('envoyé') ? c('envoyé') + ' envoyé' + pl(c('envoyé')) : '', c('a répondu') ? c('a répondu') + ' réponse' + pl(c('a répondu')) : '', nreb ? '✉️ ' + nreb + ' adresse' + pl(nreb) + ' invalide' + pl(nreb) : ''].filter(Boolean).join(' · ') + '|' + d.fiches.map(function (f) { return f.contact.nom; }).join(', ');
      if (i === max - 1 && ds.length > max) { s += '<g class="case" data-act="open-ag" data-ag="secretaire" data-tip="' + esc('+' + (ds.length - max + 1) + ' autres dossiers|ouvrir la Secrétaire|') + '" transform="translate(' + cx + ',' + cy + ')"><rect x="4" y="8" width="' + (CW - 8) + '" height="' + (CH - 18) + '" rx="4" fill="#3a2c1d"/><text x="' + (CW / 2) + '" y="' + (CH / 2 + 4) + '" text-anchor="middle" font-size="16" font-weight="800" fill="#ffcf8a">+' + (ds.length - max + 1) + '</text></g>'; return; }
      s += '<g class="case" data-act="dossier-sec" data-id="' + esc(d.id || 'sans') + '" data-tip="' + esc(tip) + '" transform="translate(' + cx + ',' + cy + ')"><rect x="2" y="4" width="' + (CW - 4) + '" height="' + (CH - 12) + '" rx="4" fill="transparent"/>';
      var n = Math.min(d.fiches.length, 4);
      for (var k = 0; k < n; k++) s += '<rect x="' + (10 + k * 9) + '" y="' + (16 + (k % 2) * 3) + '" width="16" height="' + (CH - 34) + '" rx="2" fill="' + ['#e8d9b8', '#d9c8a2', '#efe3c8', '#cdbb94'][k] + '" stroke="rgba(0,0,0,.35)"/>';
      s += '<g transform="translate(' + (CW - 14) + ',14)"><circle r="10" fill="' + col + '" filter="url(#glow)"/><text y="4" text-anchor="middle" font-size="11.5" font-weight="800" fill="#05170d">' + d.fiches.length + '</text></g>' +
        (nrel ? '<text x="12" y="' + (CH - 12) + '" font-size="15">⏰</text>' : '') + '</g>';
    });
    return s + '</g>' + lbl;
  }
  function pilesSVG() {
    var s = '';
    people().forEach(function (p) {
      var cs = pileOf(p); if (!cs.length) return;
      var n = Math.min(cs.length, 3), y = p.device ? p.y - 118 : p.y - 82, vert = p.kind === 'secretaire';
      var g = '<g class="pile" data-ag="' + esc(p.key) + '" transform="translate(' + (vert ? p.x - 100 : p.x) + ',' + (vert ? p.y - 10 : y) + ') scale(' + (vert ? 1.05 : 1.25) + ')"><g class="fl"><rect x="-62" y="-30" width="124" height="52" fill="transparent"/>';
      for (var k = 0; k < n; k++) {
        var c = cs[k], off = vert ? 0 : (k - (n - 1) / 2) * 30, rot = vert ? (k - (n - 1) / 2) * 4 : (k - (n - 1) / 2) * 11;
        if (vert) off = 'V' + ((k - (n - 1) / 2) * 34);
        var col = c === 'a' ? '#fff0cc' : c === 'b' ? '#e3edff' : c === 'g' ? '#e2ffef' : c === 'n' ? '#fff7b0' : '#f6f2e7';
        g += '<g transform="translate(' + (String(off).charAt(0) === 'V' ? '0,' + String(off).slice(1) : off + ',0') + ') rotate(' + rot + ')"><rect class="paperS" x="-19" y="-24" width="38" height="46" rx="3" fill="' + col + '" stroke="rgba(0,0,0,.35)" filter="url(#glow)"/>';
        if (c === 'b' || c === 'g') g += '<rect x="-14" y="-12" width="28" height="18" rx="2" fill="' + (c === 'g' ? '#3fd88a' : '#6f9fe0') + '"/><path d="M-14 -12 l14 10 l14 -10" stroke="rgba(0,0,0,.4)" fill="none"/>';
        else g += '<rect x="-13" y="-17" width="26" height="3" fill="#9aa39d"/><rect x="-13" y="-10" width="22" height="3" fill="#b9c0bb"/><rect x="-13" y="-3" width="24" height="3" fill="#b9c0bb"/><rect x="-13" y="4" width="16" height="3" fill="' + (c === 'a' ? '#e0a020' : '#b9c0bb') + '"/>';
        g += '</g>';
      }
      var badge = cs[0] === 'g' ? '#00ff77' : cs[0] === 'a' ? '#ffb020' : cs[0] === 'b' ? '#7fb2ff' : '#00ff77';
      // 24/10/2026 : sur le Marbre, la feuille est l'article en cours, pas une tâche : pas de pastille chiffrée (lue comme une notification).
      if (p.kind === 'marbre') { s += g + '</g></g>'; return; }
      g += '</g><g transform="translate(' + (vert ? 26 : n * 15 + 14) + ',' + (vert ? -(n * 17 + 14) : -24) + ')"><circle r="11" fill="' + badge + '" filter="url(#glow)"/><text y="4.5" text-anchor="middle" font-size="13" font-weight="800" fill="#05170d">' + cs.length + '</text></g></g>';
      s += g;
    });
    return s;
  }
  function bullesSVG() {
    var s = '';
    people().forEach(function (p) {
      var b = S.busy[p.kind]; if (!b) return;
      var y = p.device ? p.y - 120 : p.y - 120, w = Math.min(260, 24 + b.length * 7.2), bx = p.x;
      // la bulle ne passe jamais sous le ⓘ de la salle (coin supérieur droit) : décalée vers la gauche si besoin
      var r = salleDe(p), ip = r && infoPos(r);
      if (ip && ip.y + 27 > y - 18 && ip.y - 27 < y + 21 && bx + w / 2 > ip.x - 27) bx = Math.max(r.x + w / 2 + 6, ip.x - 27 - w / 2);
      s += '<g class="bulle" transform="translate(' + bx + ',' + y + ')"><rect x="' + (-w / 2) + '" y="-18" width="' + w + '" height="30" rx="15" fill="#f8f4ea" stroke="#00ff77" stroke-width="2"/><path d="M-6 12 l6 9 l6 -9z" fill="#f8f4ea"/><text y="2" text-anchor="middle" font-size="13" font-weight="700" fill="#1f1a12">' + esc(b) + ' …</text></g>';
    });
    return s;
  }
  function rangee(p) { return p.y < CORR[0] ? 0 : p.y < CORR[1] ? 1 : 2; }
  function sortie(p, C) { return C > p.y ? p.y + 120 : p.y - 80; } // bord du poste côté couloir
  function cheminCable(a, b, voie) {
    // trois rangées : même rangée = par le couloir voisin (sous la rangée 1, au-dessus des rangées 2 et 3) ; sinon par le couloir entre les deux
    var ra = rangee(a), rb = rangee(b), C = (ra === rb ? CORR[Math.max(0, ra - 1)] : CORR[Math.min(ra, rb)]) + (voie || 0); // voie : décalage dans le couloir, pour que deux fils ne se confondent pas
    var sx = a.x, sy = sortie(a, C), ex = b.x, ey = sortie(b, C);
    if (ra === rb) { var dn = C > a.y, yy = dn ? C - 2 : C + 2; return 'M' + sx + ' ' + sy + ' V' + (yy + (dn ? -10 : 10)) + ' Q' + sx + ' ' + yy + ' ' + (sx + (ex > sx ? 10 : -10)) + ' ' + yy + ' H' + (ex + (ex > sx ? -10 : 10)) + ' Q' + ex + ' ' + yy + ' ' + ex + ' ' + (yy + (dn ? -10 : 10)) + ' V' + ey; }
    return 'M' + sx + ' ' + sy + ' V' + C + ' H' + ex + ' V' + ey;
  }
  function cable(a, b, live, voie) { return a && b ? trace(cheminCable(a, b, voie), live) : ''; }
  // Transmission au téléphone (23/10/2026) : quand un poste passe une requête à un autre, le chemin entre LES DEUX bureaux
  // s'allume (bleu) et une impulsion va de la source vers la destination pendant quelques secondes. Générique : n'importe quelle
  // paire de bureaux du plan (postes du catalogue compris), même routage par couloirs que les autres câbles.
  var TRANSIT_MS = 9000;
  function transmettreAnim(de, vers) {
    if (!de || !vers || de === vers) return;
    S.transits = (S.transits || []).filter(function (t) { return !(t.de === de && t.vers === vers); }).concat([{ de: de, vers: vers, fin: Date.now() + TRANSIT_MS }]);
    paintFloor(); clearTimeout(S.transitT); S.transitT = setTimeout(paintFloor, TRANSIT_MS + 200);
  }
  function transitsSVG() {
    var now = Date.now(), s = '';
    S.transits = (S.transits || []).filter(function (t) { return t.fin > now; });
    S.transits.forEach(function (t) {
      var a = P(t.de), b = P(t.vers); if (!a || !b) return;
      var d = cheminCable(a, b, 8);
      s += '<g class="transit" data-de="' + esc(t.de) + '" data-vers="' + esc(t.vers) + '"><path class="cable" d="' + d + '" stroke="rgba(0,0,0,.6)" stroke-width="8"/>' +
        '<path class="cable live" d="' + d + '" stroke="#3fd0ff" stroke-width="4" stroke-dasharray="10 8" filter="url(#glow)"><animate attributeName="stroke-dashoffset" from="36" to="0" dur=".7s" repeatCount="indefinite"/></path>' +
        '<g filter="url(#glow)"><circle r="9" fill="#e6f9ff" stroke="#3fd0ff" stroke-width="2.5"/><text y="4" text-anchor="middle" font-size="10">☎️</text><animateMotion dur="1.8s" repeatCount="indefinite" path="' + d + '"/></g></g>';
    });
    return s;
  }
  function trace(d, live) {
    var s = '<path class="cable" d="' + d + '" stroke="rgba(0,0,0,.6)" stroke-width="7"/>';
    s += '<path class="cable' + (live ? ' live' : '') + '" d="' + d + '" stroke="' + (live ? '#00ff77' : 'rgba(255,190,90,.18)') + '" stroke-width="' + (live ? 3 : 2) + '"' + (live ? ' filter="url(#glow)"' : '') + '/>';
    if (live) s += '<circle r="5" fill="#d8ffe9" filter="url(#glow)"><animateMotion dur="2.6s" repeatCount="indefinite" path="' + d + '"/></circle>';
    return s;
  }
  function officeSVG() {
    var defs = '<defs><filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
      '<radialGradient id="halo-on"><stop offset="0" stop-color="#00ff77" stop-opacity=".22"/><stop offset="1" stop-color="#00ff77" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="halo-slot"><stop offset="0" stop-color="#ffb020" stop-opacity=".16"/><stop offset="1" stop-color="#ffb020" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="halo-err"><stop offset="0" stop-color="#ff3d5a" stop-opacity=".2"/><stop offset="1" stop-color="#ff3d5a" stop-opacity="0"/></radialGradient>' +
      '<pattern id="tiles" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="rgba(255,255,255,.035)"/></pattern>' +
      '<pattern id="parquet" width="60" height="20" patternUnits="userSpaceOnUse"><path d="M0 20H60M30 0V20" fill="none" stroke="rgba(255,190,90,.05)"/></pattern>' +
      '<linearGradient id="wood" x1="0" x2="1"><stop offset="0" stop-color="#3a2c1d"/><stop offset="1" stop-color="#2a2016"/></linearGradient></defs>';
    var HH = PLAN_H, WW = PLAN_W;
    var s = '<svg viewBox="0 0 ' + WW + ' ' + HH + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="La rédaction de Posthumain vue de haut">' + defs + '<rect width="' + WW + '" height="' + HH + '" fill="#0a0806"/>';
    [[CORR[0], 'couloir · le chemin du courrier'], [CORR[1], 'couloir · arrière-salle']].forEach(function (c) {
      s += '<rect x="20" y="' + (c[0] - 22) + '" width="' + (WW - 40) + '" height="44" fill="#100d09"/><rect x="20" y="' + (c[0] - 22) + '" width="' + (WW - 40) + '" height="44" fill="url(#tiles)"/><text class="roomname" x="' + (c[0] === CORR[1] && D().me.chef ? 300 : 40) + '" y="' + (c[0] - 9) + '" style="font-size:11px">' + esc(c[1]) + '</text>';
    });
    var plaques = '';
    rooms().forEach(function (r) {
      s += '<rect x="' + r.x + '" y="' + r.y + '" width="' + r.w + '" height="' + r.h + '" rx="10" fill="' + r.floor + '"/>';
      s += '<rect x="' + r.x + '" y="' + r.y + '" width="' + r.w + '" height="' + r.h + '" rx="10" fill="url(#' + (r.key === 'redac' || r.key === 'chef' ? 'parquet' : 'tiles') + ')"/>';
      s += '<rect x="' + r.x + '" y="' + r.y + '" width="' + r.w + '" height="' + r.h + '" rx="10" fill="none" stroke="rgba(243,236,224,.16)" stroke-width="5"/>';
      // nom de la salle sur une plaque de la couleur du sol, posée APRÈS les fils : un fil qui entre dans la salle passe dessous
      plaques += '<rect x="' + (r.x + 10) + '" y="' + (r.y + 12) + '" width="' + plaqueL(r) + '" height="19" rx="4" fill="' + r.floor + '"/><text class="roomname" x="' + (r.x + 16) + '" y="' + (r.y + 26) + '">' + esc(r.name) + '</text>';
    });
    [[310, 360], [920, 360], [1460, 360], [330, 420], [770, 420], [1130, 420], [1470, 420], [330, 730], [770, 730], [1300, 730], [250, 790], [630, 790], [930, 790], [1230, 790]].forEach(function (p) { s += '<rect x="' + (p[0] - 34) + '" y="' + (p[1] - 4) + '" width="68" height="8" fill="#0a0806"/>'; });
    // décor : étagères de la bibliothèque, tableau de liège de la rédaction, fauteuils du chef
    s += '<g transform="translate(1270,66)">';
    for (var i = 0; i < 9; i++) s += '<rect x="' + (i * 38) + '" y="0" width="34" height="14" rx="2" fill="hsl(' + (i * 37) + ',35%,32%)"/>';
    s += '</g><g class="tableau" data-act="articles" transform="translate(60,62)"><title>Tableau des sujets : les brouillons Ghost (touchez pour choisir l’article en cours)</title><rect width="200" height="60" rx="6" fill="#5a4426" stroke="rgba(0,0,0,.4)"/>';
    var arts = artsRecents().slice(0, 5);
    arts.forEach(function (a, j) { s += '<rect x="' + (8 + j * 38) + '" y="' + (8 + (j % 2) * 6) + '" width="32" height="38" fill="' + (a.id === S.art ? '#fff7b0' : '#f3ead6') + '" transform="rotate(' + ((j % 3) - 1) * 4 + ' ' + (24 + j * 38) + ' 27)"/><circle cx="' + (24 + j * 38) + '" cy="' + (11 + (j % 2) * 6) + '" r="2.5" fill="#d42a44"/>'; });
    s += '<text x="100" y="76" text-anchor="middle" class="lbl2">tableau des sujets</text></g>';
    s += '<g transform="translate(70,1040)"><rect width="70" height="56" rx="18" fill="#3a2a1c"/><rect x="300" width="70" height="56" rx="18" fill="#3a2a1c"/><text x="335" y="28" text-anchor="middle" dominant-baseline="central" font-size="26">🪴</text></g>';
    var pp = people(), J = pp.filter(function (p) { return p.kind === 'journaliste'; });
    var sec = P('secretaire'), asst = P('assistant'), cour = P('courrier'), mar = P('marbre'), chef = P('chef');
    // Câbles verts clignotants (23/10/2026) : seulement quand quelque chose se passe MAINTENANT (rédaction ou envoi en cours,
    // mail parti ou réponse arrivée il y a moins de 60 s). Une simple attente de réponse, ou une réponse pas encore traitée,
    // ne clignote plus : les compteurs sont déjà sur les bureaux. Repeint programmé à l'expiration pour éteindre le câble.
    var FRAIS = 60000, maintenant = Date.now(), prochain = 0;
    var frais = function (f, champ) { var t = f[champ] ? new Date(f[champ]).getTime() : 0, reste = t ? t + FRAIS - maintenant : -1; if (reste > 0 && (!prochain || reste < prochain)) prochain = reste; return reste > 0; };
    var envoisFrais = D().fiches.filter(function (f) { return frais(f, 'envoye_le') || frais(f, 'relance_envoyee_le'); }).length;
    var repsFraiches = D().fiches.filter(function (f) { return frais(f, 'reponse_le'); });
    clearTimeout(S.cableT); S.cableT = prochain ? setTimeout(paintFloor, prochain + 250) : null;
    J.forEach(function (j) {
      s += cable(j, asst, !!S.busy.assistant);
      s += cable(asst, sec, !!S.busy.secretaire);
      s += cable(j, mar, false);
    });
    s += cable(sec, cour, envoisFrais > 0 || !!S.busy.secretaire);
    var courActif = !!S.busy.courrier || !!(S.arrivees && S.arrivees.length);
    J.forEach(function (j) { s += cable(cour, j, courActif || repsFraiches.some(function (f) { return !j.id || f.redacteur === j.id; })); });
    // Salle des décisions, comptabilité (23/10/2026) : ces postes n'étaient reliés à rien. Même règle : vert = action EN COURS
    // (S.actif, posé par radarApi / factApi / pushApi le temps de l'appel), discret au repos. Voies décalées dans les couloirs.
    var A = S.actif || {}, rad = P('radar'), vot = P('votes'), cpt = P('compta');
    s += cable(chef, mar, !!A.usine);            // le chef approuve ou écarte un brouillon de l'Usine
    s += cable(vot, rad, !!A.vote, 14);          // le sujet gagnant du vote entre en tête du Radar (écarter / remettre)
    s += cable(rad, mar, !!A.usine, 14);         // approuver / écarter un brouillon met à jour son sujet du Radar
    s += cable(rad, chef, !!A.radar, -14);       // choisir, imposer, ordonner, retirer, relancer le Radar
    s += cable(cpt, chef, !!A.compta, 16);       // valider des pièces, générer / payer une facture, tarifs
    if (cpt) J.forEach(function (j) {            // la caisse et les factures de chaque journaliste : par le bord gauche du plan
      if (j.vide) return;
      s += trace('M' + cpt.x + ' ' + sortie(cpt, 760) + ' V734 H14 V410 H' + j.x + ' V' + sortie(j, 390), !!A.paie && j.id === D().me.id);
    });
    var jsc = P('sc'), jmk = P('mk'), arr = S.arrivees || [];
    if (jsc && jmk) {
      // deux voies côte à côte dans le couloir (subs@ un peu au-dessus, redaction@ un peu en dessous) pour que les fils ne se confondent pas
      var pth = function (to, voie) { var C = CORR[Math.min(rangee(cour), rangee(to))]; return 'M' + cour.x + ' ' + sortie(cour, C) + ' V' + (C + voie) + ' H' + to.x + ' V' + sortie(to, C); };
      [[jsc, 'subs', -6], [jmk, 'redaction', 6]].forEach(function (d) {
        var live = arr.some(function (b) { return bureauDe(b) === (d[1] === 'subs' ? 'sc' : 'mk'); }), path = pth(d[0], d[2]);
        s += '<path class="cable" d="' + path + '" stroke="rgba(0,0,0,.6)" stroke-width="7" fill="none"/><path class="cable' + (live ? ' live' : '') + '" d="' + path + '" fill="none" stroke="' + (live ? '#00ff77' : 'rgba(255,190,90,.18)') + '" stroke-width="' + (live ? 3 : 2) + '"' + (live ? ' filter="url(#glow)"' : '') + '/>';
        if (live) s += '<g filter="url(#glow)"><rect x="-16" y="-11" width="32" height="22" rx="3" fill="#e2ffef" stroke="#00ff77" stroke-width="2"/><path d="M-16 -11 l16 12 l16 -12" stroke="#1d6b45" stroke-width="2" fill="none"/><animateMotion dur="2.8s" fill="freeze" path="' + path + '"/></g>';
      });
    }
    s += transitsSVG();
    s += plaques + etagereSVG() + caissesSVG();
    pp.forEach(function (p) { s += p.device ? deviceSVG(p) : deskSVG(p); });
    // bout du couloir : la porte vers le Videolab (navigation d'un lab à l'autre, façon RPG)
    s += PHL.porteSVG({ x: WW - 30, y: CORR[1], dir: 'droite', taille: 1.25, href: '/videolab/', titre: 'Aller au Videolab' });
    // autre bout du couloir : l'aile Studio, la régie de l'émission IA (06/12/2026, rédacteur en chef seulement)
    if (D().me.chef) s += porteAile({ x: 30, y: CORR[1], dir: 'gauche', vers: 'studio', titre: 'Studio', sous: 'l’émission IA' });
    s += pilesSVG() + bullesSVG() + infoSallesSVG() + '</svg>';
    return s;
  }

  // ---------- haut de page ----------
  var fClock = new Intl.DateTimeFormat('fr-CH', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
  // Interphone (24/10/2026) : « vu » gardé côté serveur par membre (wl-push, action « vu », numéro du dernier message lu),
  // plus ce navigateur. Avant : seulement localStorage, perdu en changeant de navigateur ou en se reconnectant (le chiffre revenait).
  function vuId() { return Math.max(S.vuSrv || 0, Number(LS.get('wl-vu-id')) || 0); }
  function dernierMsgId() { return D().messages.reduce(function (a, m) { return Math.max(a, Number(m.id) || 0); }, 0); }
  function marquerVu() {
    var n = dernierMsgId(); if (!n || n <= vuId()) return;
    LS.set('wl-vu-id', String(n)); S.vuSrv = n;
    pushApi({ action: 'vu', id: n }).then(function (r) { if (r && r.ok && r.vu > (S.vuSrv || 0)) S.vuSrv = r.vu; }, function () { /* le navigateur garde la trace */ });
  }
  function chargerVu() {
    pushApi({ action: 'vu' }).then(function (r) {
      S.vuPret = true; if (r && r.ok) S.vuSrv = Math.max(S.vuSrv || 0, Number(r.vu) || 0);
      var t = S.root && S.root.querySelector('.tabs'); if (t) t.innerHTML = tabs();
    }, function () { S.vuPret = true; });
  }
  function unread() {
    if (!S.vuPret) return 0; // rien n'est compté tant que le serveur n'a pas dit ce qui a déjà été lu
    var me = D().me.id, vu = vuId();
    return D().messages.filter(function (m) { return m.auteur !== me && (Number(m.id) || 0) > vu; }).length;
  }
  function pieceChip() {
    var me = D().me, av = ((S.pieces && S.pieces.pieces) || []).filter(function (p) { return p.statut === 'a_verifier'; }).length;
    if (!S.pieces) return '';
    var af = ((S.pieces && S.pieces.conversions) || []).filter(function (c) { return c.statut === 'a_facturer' && (me.chef || c.membre === me.id); }).length;
    var so = ((S.pieces && S.pieces.soldes) || {})[me.id] || 0;
    return '<span class="chip' + ((av && me.chef) || (af && !me.chef) ? ' warn' : '') + '" data-act="pieces" title="Les pièces de la rédaction">🪙 ' + (me.chef ? (av ? av + ' à vérifier' : af ? af + ' à facturer' : 'pièces') : so + (af ? ' · 💶 à facturer' : '')) + '</span>';
  }
  function header() {
    var a = art(S.art), v = by('brouillon').length, r = by('a répondu').length, e = by('envoyé').length;
    return '<div class="logo">WRITINGLAB<small>La rédaction de Posthumain</small></div>' +
      '<div class="chips">' +
      '<span class="chip art" data-act="encours" title="Article en cours : à quoi il sert, et ce que vous pouvez en faire"><span class="ec-k">En cours</span> ' + (a ? esc(a.titre) : 'aucun article') + '</span>' +
      pieceChip() +
      (aInterviewer().length ? '<span class="chip hot" data-act="a-interviewer">🎙️ ' + aInterviewer().length + ' à interviewer</span>' : '') +
      (v ? '<span class="chip warn" data-act="open-ag" data-ag="secretaire">🟠 ' + v + ' à valider</span>' : '') +
      (relancesPretes().length ? '<span class="chip warn" data-act="open-ag" data-ag="secretaire">⏰ ' + relancesPretes().length + ' relance' + pl(relancesPretes().length) + '</span>' : '') +
      (by('rebond').length ? '<span class="chip warn" data-act="open-ag" data-ag="courrier">✉️ ' + by('rebond').length + ' adresse' + pl(by('rebond').length) + ' invalide' + pl(by('rebond').length) + '</span>' : '') +
      (r ? '<span class="chip hot" data-act="open-ag" data-ag="courrier">📬 ' + r + ' réponse' + pl(r) + '</span>' : '') +
      (e ? '<span class="chip" data-act="open-ag" data-ag="courrier">⏳ ' + e + ' en attente</span>' : '') +
      (document.getElementById('wl-clair-css') ? '<span class="chip" data-act="theme" title="' + (modeClair() ? 'Passer en mode sombre' : 'Passer en mode clair') + '">' + (modeClair() ? '🌙' : '☀️') + '</span>' : '') +
      '<span class="chip" data-act="parametres" title="Paramètres (notifications, signature, dictée)">⚙️' + (S.pushOk ? '' : '<span class="dot-off"></span>') + '</span>' +
      '<span class="chip" data-act="refresh" title="Recharger">↻</span>' +
      '<span class="chip" data-act="open-aide" title="Configurer son adresse @posthumain.com dans Outlook" style="opacity:.6">✉︎ ?</span></div>' +
      '<div class="clock">' + fClock.format(new Date()) + '</div>';
  }
  function tabs() {
    var u = unread();
    // 01/12/2026 : vraie barre de menu (icône + libellé), collée sous l'en-tête quand on descend (menuColle).
    return '<nav class="tabs-in" aria-label="Menu du lab">' + [['bureau', '🏢', 'Rédaction'], ['articles', '📰', 'Articles'], ['suivi', '✉️', 'Suivi'], ['interphone', '📞', 'Interphone', u]]
      .map(function (t) { return '<div class="tab' + (S.tab === t[0] ? ' sel' : '') + '" data-tab="' + t[0] + '" role="link"' + (S.tab === t[0] ? ' aria-current="page"' : '') + '><span class="ti" aria-hidden="true">' + t[1] + '</span><span class="tl">' + t[2] + (t[3] ? '<span class="n">' + t[3] + '</span>' : '') + '</span></div>'; }).join('') + '</nav>';
  }

  // ---------- onglets ----------
  function viewBureau() {
    if (enStudio()) return viewStudio();
    var cards = people().map(function (p) {
      var o = stOf(p), n = pileOf(p).length;
      return '<div class="card" data-act="open-ag" data-ag="' + esc(p.key) + '"><div class="h"><span class="em">' + p.emoji + '</span><span style="flex:1">' + esc(p.nom) + (n ? ' <span class="tag ' + (o.s === 'on' ? 'g' : 'a') + '">' + n + '</span>' : '') + '</span><span class="led ' + o.s + '"></span></div><div class="s">' + esc(o.why) + '</div></div>';
    }).join('');
    return '<div class="floor">' + officeSVG() + '</div>' + autresPostesHTML() + '<div class="hint">Touchez un employé ou les fiches au-dessus de sa tête. Vert : au travail ou réponse arrivée · orange : quelque chose vous attend.</div><div class="grid">' + cards + '</div>';
  }
  function bandeauInterviews() {
    var l = aInterviewer(); if (!l.length) return '';
    return '<div class="box iv"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><b>🎙️ ' + l.length + ' enquête' + pl(l.length) + ' attend' + (l.length > 1 ? 'ent' : '') + ' ses interviews</b><button class="btn small" data-act="a-interviewer">Voir la file</button></div>' +
      l.slice(0, 3).map(function (a) { return '<div class="ivl"><span>' + esc(a.titre) + '</span>' + btnMails(a.id) + '</div>'; }).join('') + '</div>';
  }
  // 02/11/2026 : l'onglet Articles affiche l'état des relectures et des conversions ; elles se chargent à la première carte (avant, les
  // boutons « Relire » / « Convertir » s'affichaient même quand une relecture ou une conversion était déjà faite ou en cours).
  function rlChargerPourArticles() {
    if (S.rl || S.rlLd) return;
    var ld = chargerRelectures();
    if (ld && ld.then) ld.then(function () { var f = document.activeElement; if (S.tab === 'articles' && S.rl && !(f && /INPUT|TEXTAREA/.test(f.tagName))) render(); });
  }
  function artCard(a) {
    rlChargerPourArticles();
    var n = D().fiches.filter(function (f) { return f.article_id === a.id; }).length;
    return '<div class="ar' + (a.id === S.art ? ' sel' : '') + '" data-act="pick-art" data-id="' + esc(a.id) + '"><div class="ph">' + (a.image ? '<img loading="lazy" alt="" src="' + esc(a.image) + '">' : '📰') + '</div><div class="b"><div class="ti">' + esc(a.titre) + '</div><div class="me">' +
      (a.statut === 'published' ? '<span class="tag g">publié ' + esc(when(a.publie_le)) + '</span>' : '<span class="tag ' + (a.statut === 'scheduled' ? 'b' : 'a') + '">' + (a.statut === 'scheduled' ? 'programmé' : 'brouillon') + '</span>') + (premium(a) ? '<span class="tag">premium</span>' : '') + (premium(a) && !n ? '<span class="tag g">🎙️ interviews à lancer</span>' : '') + (a.mien ? '<span class="tag g">le vôtre</span>' : '') + finiTag(a) + (n ? '<span class="tag">' + n + ' contact' + pl(n) + '</span>' : '') +
      '<br>' + esc((a.auteurs || []).join(', ')) + ' · modifié ' + esc(when(a.maj)) + ' · <a href="' + esc(a.editeur) + '" target="_blank" rel="noopener" data-stop="1">ouvrir dans Ghost</a>' + (premium(a) || n || prepEtat(a.id) ? '<div style="margin-top:8px">' + btnMails(a.id) + '</div>' : '') +
      (a.mien && !D().me.chef && a.statut !== 'published' && S.marbre && S.marbre.ok ? '<div style="margin-top:8px">' + finiBtn(a.id, finiDe(a.id)) + '</div>' : '') +
      (D().me.chef ? '<div style="margin-top:8px">' + rlBouton(a.id) + ' ' + cvBouton(a.id, a.statut, a.visibilite) + ' ' + cmpBouton(a.id, a.statut) + '</div>' : (rlBouton(a.id) ? '<div style="margin-top:8px">' + rlBouton(a.id) + '</div>' : '')) + '</div></div></div>';
  }
  // Onglet Articles (23/10/2026) : « Tous les brouillons » listait aussi les publiés. Trois onglets compacts (brouillons, programmés,
  // publiés) et une recherche qui filtre les trois (titre, auteur).
  var ART_ST = [['draft', '📝 Brouillons'], ['scheduled', '🗓️ Programmés'], ['published', '✅ Publiés']];
  function artsFiltres() {
    var q = norm(S.qArt || '').trim();
    return artsRecents().filter(function (a) { return !q || q.split(/\s+/).every(function (m) { return norm(a.titre + ' ' + (a.auteurs || []).join(' ')).indexOf(m) >= 0; }); });
  }
  function artsRes() {
    var l = artsFiltres(), grp = function (st) { return l.filter(function (a) { return (st === 'draft' ? ['scheduled', 'published'].indexOf(a.statut) < 0 : a.statut === st); }); };
    var onglets = ART_ST.filter(function (x) { return x[0] !== 'scheduled' || grp('scheduled').length; });
    var plein = onglets.filter(function (x) { return grp(x[0]).length; })[0];
    var cur = onglets.some(function (x) { return x[0] === S.artTab; }) ? S.artTab : (grp('draft').length || !plein ? 'draft' : plein[0]), liste = grp(cur);
    return '<div class="seg arts-seg" role="tablist">' + onglets.map(function (x) { return '<button type="button" role="tab" aria-selected="' + (x[0] === cur) + '" class="' + (x[0] === cur ? 'on' : '') + '" data-act="art-tab" data-id="' + x[0] + '">' + x[1] + ' <span class="n">' + grp(x[0]).length + '</span></button>'; }).join('') + '</div>' +
      (String(S.qArt || '').trim() ? '<p class="muted" style="margin:2px 0 0">' + l.length + ' article' + pl(l.length) + ' trouvé' + pl(l.length) + ' pour « ' + esc(S.qArt) + ' »</p>' : '') +
      '<div class="arts">' + (liste.map(artCard).join('') || '<div class="muted">' + (String(S.qArt || '').trim() ? 'Aucun article ne correspond.' : cur === 'draft' ? 'Aucun brouillon dans Ghost.' : cur === 'scheduled' ? 'Rien de programmé.' : 'Aucun article publié récemment.') + '</div>') + '</div>';
  }
  function viewArticles() {
    if (!S.marbre && !S.marbreLd) setTimeout(chargerMarbre, 0); // #fini des brouillons (bouton « J'ai fini »)
    if (D().ghost && D().ghost !== 'ok') return '<div class="box warn" style="margin-top:14px">⚠️ ' + esc(D().ghost) + '</div>';
    var iv = aInterviewer();
    return (iv.length ? '<h3 id="a-interviewer" style="margin-top:16px">🎙️ À interviewer (' + iv.length + ')</h3><p class="muted">Enquêtes premium sans aucune demande d’interview. « Préparer les interviews » : l’Assistant trouve 2 ou 3 chercheurs (adresses publiées uniquement), écrit les questions, et la Secrétaire prépare les mails. Vous n’avez plus qu’à les relire et les valider. Tout se suit en direct dans la fenêtre « Interviews ».</p><div class="arts">' + iv.map(artCard).join('') + '</div><h3 style="margin-top:22px">📰 Les articles de Ghost</h3>' : '<h3 style="margin-top:16px">📰 Les articles de Ghost</h3>') +
      '<p class="muted" style="margin-top:6px">L’article en cours guide l’Assistant (questions, chercheurs à contacter) et reçoit les citations.</p>' +
      '<div class="qbox"><input class="in" id="wl-qa" type="search" value="' + esc(S.qArt || '') + '" placeholder="Chercher un article (titre, auteur)…" autocomplete="off" enterkeyhint="search" aria-label="Chercher un article"></div><div id="wl-art-res">' + artsRes() + '</div>';
  }

  // ================= Fenêtre « Interviews » : préparation express suivie en direct (23/10/2026) =================
  // La page enchaîne les actions qui existent déjà, et montre chaque étape RÉELLE dès qu'elle aboutit :
  //   1. api('contacts') : l'Assistant cherche les chercheurs (recherche web) → leurs lignes apparaissent (nom, institution, adresse) ;
  //   2. pour chacun, api('questions') → « questions prêtes » ; 3. api('rediger', express) → la fiche « à valider » est créée, sa carte apparaît.
  // Les contacts avancent en parallèle (3 au plus) ; un échec n'arrête pas les autres (« Réessayer ce contact »).
  // Mêmes règles que l'ancienne express en un appel : 3 personnes au plus, d'abord celles dont l'adresse est publiée, adresse vérifiée,
  // case « Article publié », réponse sous 48 h, trace « préparé en express » (n8n : « Mail — statut de l'article », « Fiche — case publié »).
  // L'état est gardé dans ce navigateur : après un rechargement, ce qui était fini reste fini, ce qui était en route côté serveur
  // (un mail en rédaction) est attendu, le reste se reprend d'un clic, sans refaire les fiches déjà créées.
  var PREP_LS = 'wl-prep-v2', PREP_MAX = 3, PREP_GARDE = 1800000;
  var okMail = function (s) { return /^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/i.test(String(s || '').trim()); };
  function prepFiches(id) {
    var rang = function (f) { return f.statut === 'brouillon' ? 0 : relancePrete(f) ? 1 : f.statut === 'a répondu' ? 2 : estRebond(f) ? 3 : f.statut === 'envoyé' ? 4 : 5; };
    return D().fiches.filter(function (f) { return f.article_id === id && f.statut !== 'archivé'; }).sort(function (a, b) { return rang(a) - rang(b); });
  }
  function prepSauver() {
    var o = {}; Object.keys(S.preps || {}).forEach(function (k) { var p = S.preps[k]; o[k] = { t0: p.t0, publie: p.publie, etat: p.etat, why: p.why || '', fin: p.fin || 0, trouves: p.trouves || 0,
      contacts: (p.contacts || []).map(function (c) { return { nom: c.nom, profil_url: c.profil_url || '', role: c.role, institution: c.institution, email: c.email, source_email: c.source_email, ou_trouver: c.ou_trouver, langue: c.langue, pourquoi: c.pourquoi, deja: c.deja || '', etat: c.etat, why: c.why || '', questions: c.questions || null, fiche_id: c.fiche_id || '', t: c.t || 0 }; }) }; });
    LS.set(PREP_LS, Object.keys(o).length ? JSON.stringify(o) : null);
  }
  // Après un rechargement : rien ne tourne plus dans la page. Une recherche ou des questions en cours sont perdues (à reprendre) ;
  // un mail en rédaction continue côté n8n : on l'attend 3 minutes (sa fiche arrive par le temps réel), puis on propose de le refaire.
  function prepRelire() {
    if (S.preps) return; S.preps = {};
    var o = null; try { o = JSON.parse(LS.get(PREP_LS) || 'null'); } catch (e) { o = null; }
    Object.keys(o || {}).forEach(function (k) {
      var p = o[k]; if (!p || Date.now() - Number(p.t0) > PREP_GARDE) return;
      if (p.etat === 'contacts') { p.etat = 'ko'; p.why = 'la page a été rechargée pendant la recherche des chercheurs'; p.fin = Date.now(); }
      (p.contacts || []).forEach(function (c) { if (c.etat === 'questions' || c.etat === 'attente') { c.etat = 'ko'; c.why = 'interrompu par le rechargement de la page'; } else if (c.etat === 'mail') c.serveur = true; });
      S.preps[k] = p;
    });
    prepSauver();
  }
  function enCours(p) { return !!p && (p.etat === 'contacts' || p.etat === 'cours'); }
  // Rapproche les contacts de leurs fiches (temps réel), clôt la préparation quand chaque contact est fini.
  function prepEtat(id) {
    prepRelire();
    var p = S.preps[id]; if (!p) return null;
    var fs = S.data ? D().fiches.filter(function (f) { return f.article_id === id; }) : [];
    (p.contacts || []).forEach(function (c) {
      var f = fs.filter(function (x) { return (c.fiche_id && x.fiche_id === c.fiche_id) || (!c.fiche_id && c.etat === 'mail' && ((c.email && String(x.contact.email || '').toLowerCase() === c.email) || norm(x.contact.nom) === norm(c.nom))); })[0];
      if (f) { c.fiche_id = f.fiche_id; if (c.etat === 'mail' || c.etat === 'cree') c.etat = 'ok'; }
      if (c.etat === 'mail' && c.serveur && Date.now() - (c.t || 0) > 180000) { c.etat = 'ko'; c.serveur = false; c.why = 'le mail n’est pas arrivé après le rechargement de la page'; }
    });
    if (p.etat === 'cours' && !S.prepVif && (p.contacts || []).every(function (c) { return ['ok', 'ko', 'deja'].indexOf(c.etat) >= 0; })) { p.etat = 'ok'; p.fin = p.fin || Date.now(); prepSauver(); }
    return p;
  }
  function prepOcc() {
    // Lampes du plan : l'Assistant cherche / écrit les questions, la Secrétaire rédige.
    var cherche = 0, qs = 0, ml = 0;
    Object.keys(S.preps || {}).forEach(function (k) { var p = S.preps[k]; if (p.etat === 'contacts') cherche++; (p.contacts || []).forEach(function (c) { if (c.etat === 'questions') qs++; if (c.etat === 'mail' && !c.serveur) ml++; }); });
    S.prepOcc = S.prepOcc || {};
    var poser = function (k, v) { if (v) { S.busy[k] = v; S.prepOcc[k] = 1; } else if (S.prepOcc[k]) { delete S.busy[k]; delete S.prepOcc[k]; } };
    poser('assistant', cherche ? 'cherche les chercheurs' : qs ? 'écrit les questions (' + qs + ')' : '');
    poser('secretaire', ml ? 'rédige ' + ml + ' mail' + pl(ml) : '');
  }
  function prepMaj() { prepSauver(); prepOcc(); paintFloor(); if (S.doc && S.doc.kind === 'prep') paintDoc(); if (!S.doc || S.doc.kind !== 'prep') render(); }
  // Bouton des listes (Articles, file « à interviewer », Interphone) : préparer, suivre la préparation ou voir les mails.
  function btnMails(id) {
    var p = prepEtat(id), n = prepFiches(id).length;
    if (enCours(p)) return '<button class="btn small amber" data-act="voir-mails" data-id="' + esc(id) + '">⏳ Préparation en cours · voir</button>';
    if (n) return '<button class="btn small" data-act="voir-mails" data-id="' + esc(id) + '">📬 Voir les mails (' + n + ')</button>';
    if (p && p.etat === 'ko') return '<button class="btn small red" data-act="voir-mails" data-id="' + esc(id) + '">⚠️ Préparation interrompue · voir</button>';
    return '<button class="btn small go" data-act="express" data-id="' + esc(id) + '"' + (S.busy.assistant ? ' disabled' : '') + '>⚡ Préparer les interviews</button>';
  }
  // Même bouton en version icône pour les lignes compactes du Marbre.
  function btnMailsCourt(id) {
    var p = prepEtat(id), n = prepFiches(id).length, b = function (act, cls, ic, lib) { return '<button class="btn small al-b ' + cls + '" data-act="' + act + '" data-id="' + esc(id) + '" title="' + esc(lib) + '" aria-label="' + esc(lib) + '"' + (act === 'express' && S.busy.assistant ? ' disabled' : '') + '>' + ic + '</button>'; };
    if (enCours(p)) return b('voir-mails', 'amber', '⏳', 'Préparation des interviews en cours : voir');
    if (n) return b('voir-mails', '', '📬 ' + n, 'Voir les mails (' + n + ')');
    if (p && p.etat === 'ko') return b('voir-mails', 'red', '⚠️', 'Préparation interrompue : voir');
    return b('express', 'go', '⚡', 'Préparer les interviews');
  }
  function mmss(ms) { var s = Math.max(0, Math.floor(ms / 1000)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }
  // Barre : 40 % pour la recherche (qui avance doucement pendant l'attente), puis questions et mail de chaque contact.
  function prepPct(p) {
    if (p.etat === 'ok') return 100;
    if (p.etat === 'contacts' || !(p.contacts || []).length) return Math.min(38, Math.round(38 * (1 - Math.exp(-(Date.now() - p.t0) / 40000))));
    var cs = p.contacts, part = 60 / cs.length, v = 40;
    cs.forEach(function (c) { v += ['ok', 'ko', 'deja'].indexOf(c.etat) >= 0 ? part : c.etat === 'mail' ? part * 0.5 : c.etat === 'questions' ? part * 0.15 : 0; });
    return Math.min(99, Math.round(v));
  }
  var PREP_ATTENTE = ['lit l’article', 'repère les études citées', 'cherche leurs auteurs', 'vérifie les pages des labos et des universités', 'cherche les adresses publiées'];
  function prepEtape(cls, ic, txt, sous, extra) { return '<li class="' + cls + '"><span class="pp-ic">' + ic + '</span><span class="pp-l"><span class="pp-lt">' + txt + '</span>' + (sous ? '<small>' + sous + '</small>' : '') + (extra || '') + '</span></li>'; }
  function prepLigneContact(id, c, k) {
    var st = function (e) { return c.etat === 'ko' ? (e === c.koA ? 'ko' : (e === 'q' && c.questions) ? 'ok' : 'wait') : e === 'q' ? (c.etat === 'questions' ? 'run' : c.etat === 'attente' ? 'wait' : 'ok') : (c.etat === 'mail' ? 'run' : ['ok', 'cree'].indexOf(c.etat) >= 0 ? 'ok' : 'wait'); };
    var adr = (c.email ? '✉️ ' + esc(c.email) : '🔍 adresse à trouver' + (c.ou_trouver ? ' : ' + esc(String(c.ou_trouver).slice(0, 120)) : '')) + (c.email ? sourceAdresse(c.source_email) : '');
    var h = '<div class="pp-ct ' + (c.etat === 'ok' ? 'ok' : c.etat === 'ko' ? 'ko' : c.etat === 'deja' ? 'deja' : 'run') + '"><div class="pp-ct-h"><b>' + nomLien(c.nom, c.profil_url, c.institution) + '</b><span>' + esc([c.role, c.institution].filter(Boolean).join(', ')) + '</span></div>' +
      '<div class="pp-ct-m">' + adr + (c.deja ? ' · <span class="tag a">déjà contacté : ' + esc(c.deja) + '</span>' : '') + '</div>';
    if (c.etat === 'deja') return h + '<div class="pp-ct-s"><span class="ok">✓ une fiche existe déjà pour cet article : pas de doublon</span></div></div>';
    h += '<div class="pp-ct-s"><span class="' + st('q') + '">❓ questions' + (c.questions ? ' (' + c.questions.length + ')' : '') + '</span><span class="' + st('m') + '">✍️ mail' + (c.serveur && c.etat === 'mail' ? ' (en route côté serveur)' : '') + '</span>' +
      (c.etat === 'ok' ? '<span class="ok">📮 à valider</span>' : '') + '</div>';
    if (c.etat === 'ko') h += '<div class="pp-ct-e">⚠️ ' + esc(c.why || 'erreur') + ' <button class="btn small" data-act="prep-retry" data-id="' + esc(id + '|' + k) + '">↻ Réessayer ce contact</button></div>';
    return h + '</div>';
  }
  function docPrep(id) {
    var a = art(id), p = prepEtat(id), fs = prepFiches(id), titre = (a && a.titre) || (fs[0] && fs[0].article_titre) || 'Enquête';
    var nb = fs.filter(function (f) { return f.statut === 'brouillon'; }).length, vivant = p && (enCours(p) || Date.now() - (p.fin || 0) < 900000 || p.etat === 'ko');
    var st = enCours(p) ? 'préparation express en cours' : fs.length ? fs.length + ' demande' + pl(fs.length) + ' d’interview' + (nb ? ' · ' + nb + ' à valider' : '') : p && p.etat === 'ko' ? 'préparation interrompue' : 'aucune demande pour l’instant';
    var h = '<div class="dtop"><span class="em">📬</span><div style="min-width:0"><div class="nm">Interviews</div><div class="st">' + esc(st) + '</div></div><span style="flex:1"></span><button type="button" class="btn small pp-x" data-act="close-doc" aria-label="Fermer la fenêtre">✕ Fermer</button></div>';
    h += '<div class="prep" role="dialog" aria-modal="true" aria-label="Interviews de l’article"><div class="pp-k">' + (enCours(p) ? '<i class="pp-dot"></i>' : '') + (vivant ? 'préparation des interviews' : 'interviews de l’article') + '</div><div class="pp-ti">' + esc(titre) + '</div>';
    if (vivant) {
      var fin = p.etat === 'ok' || p.etat === 'ko', cs = p.contacts || [], nOk = cs.filter(function (c) { return c.etat === 'ok'; }).length, nKo = cs.filter(function (c) { return c.etat === 'ko'; }).length;
      h += '<div class="pp-pg' + (enCours(p) ? ' on' : '') + '"><div class="pp-bar"><i style="width:' + prepPct(p) + '%"></i></div><div class="pp-meta"><span class="pp-el">' + mmss((fin ? (p.fin || Date.now()) : Date.now()) - p.t0) + '</span><span>' +
        (p.etat === 'ok' ? (nKo ? '✓ terminé · ' + nKo + ' à reprendre' : '✓ terminé') : p.etat === 'ko' ? '✕ interrompu' : p.etat === 'contacts' ? 'recherche : souvent 40 s à 1 min 30' : nOk + ' / ' + cs.length + ' mails prêts') + '</span></div></div><ol class="pp-log r">';
      var att = PREP_ATTENTE[Math.floor((Date.now() - p.t0) / 7000) % PREP_ATTENTE.length];
      h += prepEtape(p.etat === 'contacts' ? 'run' : cs.length ? 'ok' : 'ko', '🔎', 'Recherche des chercheurs', p.etat === 'contacts' ? '<span class="pp-att">L’Assistant ' + esc(att) + '…</span>' : cs.length ? esc(cs.length + ' retenu' + pl(cs.length) + (p.trouves > cs.length ? ' sur ' + p.trouves + ' trouvés' : '') + ' · d’abord les adresses publiées') : esc(p.why || 'personne de sûr trouvé'));
      h += '</ol>';
      if (cs.length) h += '<div class="pp-cts">' + cs.map(function (c, k) { return prepLigneContact(id, c, k); }).join('') + '</div>';
      if (p.etat === 'ko' && !cs.length) h += '<div class="box warn" style="margin:12px 0">⚠️ ' + esc(p.why || 'La recherche n’a pas abouti') + '.<div class="row" style="margin-top:10px"><button class="btn small go" data-act="express" data-id="' + esc(id) + '"' + (S.busy.assistant ? ' disabled' : '') + '>↻ Relancer la recherche</button></div></div>';
      if (nKo > 1 && !enCours(p)) h += '<div class="row" style="margin:8px 0"><button class="btn small" data-act="prep-retry" data-id="' + esc(id + '|*') + '">↻ Reprendre les ' + nKo + ' contacts interrompus</button></div>';
      if (enCours(p)) h += '<p class="muted pp-n">Vous pouvez fermer cette fenêtre : la préparation continue tant que cette page reste ouverte. « ⏳ Préparation en cours · voir », dans la liste des articles, la rouvre.</p>';
    }
    if (fs.length) {
      S.prepVu = S.prepVu || {}; var neuves = 0;
      h += '<div class="pp-h"><b>Les mails</b>' + avancement(fs) + '</div><p class="muted" style="margin:2px 0 10px">Touchez une carte pour relire, corriger et envoyer le mail. Une carte bleue est partie ; verte, le chercheur a répondu.</p><div class="dos pp-cards">' +
        fs.map(function (f) {
          var x = f.statut === 'brouillon' ? '<div class="su">✉️ ' + esc(f.mail_sujet) + '</div>' : f.statut === 'en_file' ? '<div class="su">⏳ part ' + (f.envoi_prevu_le ? 'vers ' + esc(heureTxt(f.envoi_prevu_le)) : 'bientôt') + '</div>' : f.statut === 'envoyé' ? '<div class="su">' + esc(envoiTxt(f)) + '</div>' : f.statut === 'a répondu' ? '<div class="su">réponse reçue ' + esc(when(f.reponse_le)) + '</div>' : '';
          var neuf = vivant && !S.prepVu[f.fiche_id]; if (neuf) neuves++;
          return '<div class="pp-c' + (neuf ? ' in' : '') + '" style="animation-delay:' + (neuf ? (neuves - 1) * 0.18 : 0).toFixed(2) + 's">' + dcard(f, x) + '</div>';
        }).join('') + '</div><div class="row" style="margin-top:12px;gap:8px"><button class="btn small" data-act="dossier-sec" data-id="' + esc(id) + '">📮 Ouvrir le dossier chez la Secrétaire</button></div>';
      setTimeout(function () { fs.forEach(function (f) { S.prepVu[f.fiche_id] = 1; }); }, 50);
    } else if (!p) {
      h += '<p class="muted" style="margin-top:14px">Aucune demande d’interview pour cet article.</p>' + (a ? '<div class="row"><button class="btn small go" data-act="express" data-id="' + esc(id) + '"' + (S.busy.assistant ? ' disabled' : '') + '>⚡ Préparer les interviews</button></div>' : '');
    }
    return h + '</div>';
  }
  // Chaque seconde pendant la recherche : chrono, barre et phrase d'attente mis à jour en place (rien ne saute à l'écran).
  function majPrep() {
    prepRelire();
    if (!Object.keys(S.preps).some(function (k) { return enCours(S.preps[k]); })) { clearInterval(S.prepTick); S.prepTick = null; }
    Object.keys(S.preps).forEach(function (k) { var p = S.preps[k]; if (p.etat === 'cours' && (p.contacts || []).some(function (c) { return c.serveur; })) { var av = JSON.stringify(p.contacts.map(function (c) { return c.etat; })); prepEtat(k); if (JSON.stringify(p.contacts.map(function (c) { return c.etat; })) !== av) prepMaj(); } });
    if (!S.doc || S.doc.kind !== 'prep' || document.hidden) return;
    var p = S.preps[S.doc.id], el = S.root.querySelector('.doc .prep'); if (!p || !el || !enCours(p)) return;
    var b = el.querySelector('.pp-bar i'), e = el.querySelector('.pp-el'), at = el.querySelector('.pp-att');
    if (b) b.style.width = prepPct(p) + '%'; if (e) e.textContent = mmss(Date.now() - p.t0);
    if (at) { var t = 'L’Assistant ' + PREP_ATTENTE[Math.floor((Date.now() - p.t0) / 7000) % PREP_ATTENTE.length] + '…'; if (at.textContent !== t) at.textContent = t; }
  }
  function prepTicker() { if (!S.prepTick) S.prepTick = setInterval(majPrep, 1000); }
  function voirMails(id) {
    if (!S.doc) S.prepOpener = document.activeElement;
    openDoc('prep', id);
    if (enCours(prepEtat(id))) prepTicker();
    setTimeout(function () { var x = S.root.querySelector('.doc .pp-x'); if (x) x.focus({ preventScroll: true }); }, 30);
  }
  // Un contact : questions (si pas déjà faites), puis le mail. Erreurs gardées sur la ligne du contact.
  function prepContact(id, p, c) {
    var contact = { nom: c.nom, email: c.email, role: c.role, institution: c.institution, langue: c.langue, pourquoi: c.pourquoi, source_email: c.source_email, ou_trouver: c.ou_trouver, profil_url: c.profil_url };
    var etape = function (q) {
      c.etat = 'mail'; c.t = Date.now(); c.serveur = false; prepMaj();
      return api('rediger', { article_id: id, contact: contact, questions: q, type: 'interview', publie: p.publie, express: true }).then(function (r) {
        c.fiche_id = r.fiche_id || ''; c.etat = 'ok'; prepMaj(); if (!S.rtOk) refresh(true);
      }, function (e) { c.etat = 'ko'; c.koA = 'm'; c.why = e.message; prepMaj(); });
    };
    if (c.questions && c.questions.length) return etape(c.questions);
    c.etat = 'questions'; c.why = ''; prepMaj();
    var nbq = p.nb === 3 ? 3 : 5; // 01/12/2026 : 3 ou 5 questions, choisi à « ⚡ Préparer les interviews » (anciennes préparations : 5)
    return api('questions', { article_id: id, contact: contact, nb: nbq }).then(function (r) {
      var q = (r.questions || []).map(function (x) { return String((x && x.q) || x || '').trim(); }).filter(Boolean).slice(0, nbq);
      if (!q.length) throw new Error('aucune question proposée');
      c.questions = q; return etape(q);
    }, function (e) { c.etat = 'ko'; c.koA = 'q'; c.why = e.message; prepMaj(); });
  }
  function prepFile(id, p, liste) {
    var file = liste.slice(), actifs = 0;
    return new Promise(function (fini) {
      var suivant = function () {
        if (!file.length && !actifs) return fini();
        while (actifs < PREP_MAX && file.length) { actifs++; prepContact(id, p, file.shift()).then(function () { actifs--; suivant(); }); }
      };
      suivant();
    });
  }
  function prepConclure(id, p) {
    p.etat = 'ok'; p.fin = Date.now(); prepMaj();
    var ok = (p.contacts || []).filter(function (c) { return c.etat === 'ok'; }).length, ko = (p.contacts || []).filter(function (c) { return c.etat === 'ko'; }).length;
    if (!(S.doc && S.doc.kind === 'prep' && S.doc.id === id)) toast('⚡ ' + ok + ' mail' + pl(ok) + ' prêt' + pl(ok) + (ko ? ', ' + ko + ' à reprendre' : '') + ' : touchez « 📬 Voir les mails ».', !!ko && !ok);
  }
  function lancerPrep(id, publie, nb) {
    prepRelire();
    var p = S.preps[id] = { t0: Date.now(), publie: publie !== false, nb: nb === 5 ? 5 : 3, etat: 'contacts', contacts: [] }; S.prepVif = (S.prepVif || 0) + 1;
    S.art = id; LS.set('wl-article', id); pubOubli('x:' + id);
    prepMaj(); voirMails(id); prepTicker();
    api('contacts', { article_id: id }).then(function (r) {
      var l = (r.contacts || []).filter(function (c) { return c && c.nom; });
      var avec = l.filter(function (c) { return okMail(c.email); }), sans = l.filter(function (c) { return !okMail(c.email); });
      var pick = (avec.length ? avec : sans).slice(0, 3), dejaIci = D().fiches.filter(function (f) { return f.article_id === id && f.statut !== 'archivé'; });
      p.trouves = l.length;
      p.contacts = pick.map(function (c) {
        var em = okMail(c.email) ? String(c.email).trim().toLowerCase() : '';
        var ici = dejaIci.filter(function (f) { return (em && String(f.contact.email || '').toLowerCase() === em) || norm(f.contact.nom) === norm(c.nom); })[0];
        var ail = em ? dejaContacte(em).filter(function (f) { return f.article_id !== id; })[0] : null;
        return { nom: String(c.nom).slice(0, 160), profil_url: /^https?:\/\//i.test(String(c.profil_url || '').trim()) ? String(c.profil_url).trim().slice(0, 500) : '', role: String(c.role || '').slice(0, 200), institution: String(c.institution || '').slice(0, 200), email: em, source_email: String(c.source_email || '').slice(0, 300),
          ou_trouver: String(c.ou_trouver || '').slice(0, 300), langue: c.langue === 'en' ? 'en' : 'fr', pourquoi: String(c.pourquoi || '').slice(0, 400),
          deja: ail ? (ail.envoye_le ? 'le ' + day(ail.envoye_le) + ' pour « ' + (ail.article_titre || 'un autre article') + ' »' : 'pour « ' + (ail.article_titre || 'un autre article') + ' »') : '',
          etat: ici ? 'deja' : 'attente', fiche_id: ici ? ici.fiche_id : '' };
      });
      if (!p.contacts.length) { p.etat = 'ko'; p.fin = Date.now(); p.why = 'personne de sûr trouvé pour cet article : passez par l’Assistant'; prepMaj(); return; }
      p.etat = 'cours'; prepMaj();
      return prepFile(id, p, p.contacts.filter(function (c) { return c.etat === 'attente'; })).then(function () { prepConclure(id, p); });
    }, function (e) { p.etat = 'ko'; p.fin = Date.now(); p.why = e.message; prepMaj(); }).then(function () { S.prepVif = Math.max(0, (S.prepVif || 1) - 1); prepMaj(); });
  }
  // « Réessayer ce contact » (ou « Reprendre » : tous ceux qui sont en échec). Les fiches déjà créées ne sont jamais refaites.
  function reprendrePrep(cle) {
    var x = String(cle).split('|'), id = x[0], p = prepEtat(id); if (!p) return;
    var liste = (p.contacts || []).filter(function (c, k) { return c.etat === 'ko' && (x[1] === '*' || String(k) === x[1]); });
    if (!liste.length) return;
    liste.forEach(function (c) { c.etat = 'attente'; c.why = ''; });
    p.etat = 'cours'; p.fin = 0; S.prepVif = (S.prepVif || 0) + 1; prepMaj(); prepTicker();
    prepFile(id, p, liste).then(function () { S.prepVif = Math.max(0, S.prepVif - 1); if ((p.contacts || []).every(function (c) { return c.etat !== 'attente' && c.etat !== 'questions' && c.etat !== 'mail'; })) prepConclure(id, p); });
  }
  // Nom du chercheur cliquable (23/10/2026) : la page de profil trouvée par la recherche (LinkedIn, labo, université…), gardée dans
  // l'historique de la fiche par n8n. Sans page enregistrée (fiches anciennes) : une recherche Google ciblée, marquée comme telle (🔎).
  // Le clic sur le nom n'ouvre pas la fiche (data-stop) ; liens http(s) seulement (PHL.url).
  function liensFiche(f) {
    var h = (f && f.historique) || [], pr = '', src = '';
    for (var i = h.length - 1; i >= 0; i--) { var e = h[i] || {}; if (!pr && e.profil) pr = e.profil; if (!src && e.source) src = e.source;
      if (!src) { var m = String(e.e || '').match(/\(adresse : (https?:\/\/[^\s)]+)\)/); if (m) src = m[1]; } }
    return { profil: pr, source: src };
  }
  function hote(u) { var m = String(u || '').match(/^https?:\/\/([^\/?#]+)/i); return m ? m[1].replace(/^www\./, '') : ''; }
  // Ligne d'historique (23/10/2026) : jamais d'URL brute (elle débordait sur iPhone). Chaque adresse web devient un lien court au nom
  // du site (« adresse trouvée sur researchgate.net ↗ ») ; conversion à l'affichage, rien ne change en base.
  function histTxt(s) {
    s = String(s || ''); var re = /(\(adresse : )?(https?:\/\/[^\s)<>"]+)(\))?/g, out = '', i = 0, m;
    while ((m = re.exec(s))) {
      out += esc(s.slice(i, m.index));
      var u = m[2].replace(/[.,;:!?]+$/, ''), reste = m[2].slice(u.length), h = hote(u) || 'lien';
      var a = '<a class="src-l h-l" href="' + url(u) + '" target="_blank" rel="noopener" data-stop="1" title="' + esc(h) + '">' + esc(h) + ' ↗</a>';
      out += m[1] ? '(adresse trouvée sur ' + a + esc(reste) + (m[3] ? ')' : '') : a + esc(reste) + (m[3] ? ')' : '');
      i = m.index + m[0].length;
    }
    return out + esc(s.slice(i));
  }
  function nomLien(nom, profil, institution) {
    if (!nom) return esc('(sans nom)');
    if (/^https?:\/\//i.test(String(profil || '').trim())) {
      var li = /linkedin\.com/i.test(profil);
      return '<a class="nom-l" href="' + url(profil) + '" target="_blank" rel="noopener" data-stop="1" data-tip="' + esc((li ? 'Profil LinkedIn' : 'Page trouvée par la recherche') + '|' + hote(profil) + '|') + '" data-tip-act="Ouvre dans un nouvel onglet">' + esc(nom) + '<span class="nom-i' + (li ? ' li' : '') + '">' + (li ? 'in' : '↗') + '</span></a>';
    }
    var q = 'https://www.google.com/search?q=' + encodeURIComponent('"' + nom + '"' + (institution ? ' ' + institution : ''));
    return '<a class="nom-l nom-q" href="' + url(q) + '" target="_blank" rel="noopener" data-stop="1" data-tip="' + esc('Recherche Google|« ' + nom + (institution ? ' » · ' + institution : ' »') + '|aucune page de profil enregistrée pour ce contact') + '" data-tip-act="Ouvre la recherche dans un nouvel onglet">' + esc(nom) + '<span class="nom-i">🔎</span></a>';
  }
  function nomFiche(f) { return nomLien(f.contact.nom, liensFiche(f).profil, f.contact.institution); }
  function sourceAdresse(src) { return /^https?:\/\//i.test(String(src || '')) ? ' <a class="src-l" href="' + url(src) + '" target="_blank" rel="noopener" data-stop="1">📧 adresse trouvée sur ' + esc(hote(src)) + '</a>' : ''; }
  // Dernière réponse rangée = réponse automatique (absence, congrès…), repérée par la relève (n8n « Relève — rapprocher », 04/12/2026).
  function repAuto(f) { var h = (f && f.historique) || [], d = null; for (var k = h.length - 1; k >= 0; k--) { if (h[k] && /^réponse (automatique )?reçue/.test(String(h[k].e || ''))) { d = h[k]; break; } } return !!(d && /^réponse automatique/.test(d.e)) && (f.statut_reel || f.statut) === 'a répondu'; }
  function dcard(f, extra) {
    var s = stLib(f);
    var og = origine(f);
    return '<div class="dcard ' + s[2] + '" tabindex="0" role="button" data-act="' + (f.statut === 'brouillon' ? 'open-valid' : 'open-fiche') + '" data-id="' + esc(f.fiche_id) + '"><div class="k">' + s[0] + ' ' + esc(s[1]) + ' · ' + og[0] + ' ' + og[1] + (D().me.chef ? ' · ' + esc(qui(f)) : '') + '</div>' +
      '<div class="ti">' + nomFiche(f) + '</div><div class="su">' + esc([f.contact.role, f.contact.institution].filter(Boolean).join(', ')) + '</div>' +
      '<div class="su">📰 ' + esc(f.article_titre || 'sans article') + '</div>' + (extra || '') +
      (repAuto(f) ? '<div class="su">🤖 <b>réponse automatique</b> (absence) : sa vraie réponse sera rangée ici quand elle arrivera</div>' : '') + // 04/12/2026 : relève
      (f.attente && f.reponse_le ? '<div class="su">💬 <b>a répondu ' + esc(when(f.reponse_le)) + '</b> · ' + (f.attente.type === 'suite' ? 'suite envoyée ' : 'réponse traitée ') + esc(when(f.attente.le)) + ', on attend la suite</div>' : '') + // 04/12/2026 : on voit qu'il y a eu une réponse (Jonathan ne la retrouvait pas)
      (relancePrete(f) ? '<div class="su">⏰ <b>relance prête à valider</b></div>' : '') + (relanceInfo(f) ? '<div class="su">🔁 ' + esc(relanceInfo(f)) + '</div>' : '') +
      (estRebond(f) && f.statut !== 'rebond' ? '<div class="su"><b>✉️ adresse invalide</b></div>' : '') + '</div>';
  }
  function vuesQ() { return vues().filter(function (f) { return cherche(f, S.qSuivi); }); }
  function viewSuivi() {
    var vide = !vues().length;
    var intro = '<p class="muted" style="margin-top:14px">Le parcours des demandes d’interview' + (D().me.chef ? ' de toute la rédaction' : '') + ' : mail rédigé par la Secrétaire → envoyé → réponse reçue → citation insérée dans l’article. Les fiches archivées n’apparaissent plus ici.</p>' +
      (vide ? '<div class="box" style="margin-top:6px">Aucune demande en cours pour l’instant. Pour en lancer une : choisissez un article, puis demandez à l’Assistant qui interroger.<div class="row" style="margin-top:10px"><button class="btn" data-act="open-ag" data-ag="assistant">🧠 Préparer une interview</button><button class="btn small" data-act="open-ag" data-ag="secretaire">📮 Écrire à quelqu’un</button></div></div>' : '');
    var q = vide ? '' : '<div class="qbox"><input class="in" id="wl-q" type="search" value="' + esc(S.qSuivi || '') + '" placeholder="Chercher un chercheur, une institution, un article, un objet de mail…" autocomplete="off" enterkeyhint="search"></div>';
    return intro + porteeHTML() + q + '<div id="wl-suivi-res">' + suiviRes() + '</div>';
  }
  // Suivi « par enquête » (23/10/2026) : une carte compacte par article (titre → Ghost, barre segmentée aux couleurs des cartes de la
  // Secrétaire, ligne de progression, prochaine action). Triées par urgence (mails à valider, réponses à citer, relances, adresses
  // invalides), puis par date.
  function urgence(fs) {
    var c = function (st) { return fs.filter(function (f) { return f.statut === st; }).length; };
    return c('brouillon') * 100 + c('a répondu') * 60 + fs.filter(relancePrete).length * 40 + fs.filter(estRebond).length * 30 + c('envoyé');
  }
  function enquetes(ds) { return ds.slice().sort(function (a, b) { return (urgence(b.fiches) - urgence(a.fiches)) || b.maj.localeCompare(a.maj); }); }
  function carteEnquete(d) {
    var fs = d.fiches, c = function (st) { return fs.filter(function (f) { return f.statut === st; }).length; }, a = d.id && art(d.id);
    var ordre = ['inséré', 'a répondu', 'envoyé', 'brouillon', 'rebond'], tri = fs.slice().sort(function (x, y) { return ordre.indexOf(estRebond(x) ? 'rebond' : x.statut) - ordre.indexOf(estRebond(y) ? 'rebond' : y.statut); });
    var barre = '<div class="eb" aria-hidden="true">' + tri.map(function (f) { var k = estRebond(f) ? 'r' : (STATUTS[f.statut] || [, , ''])[2]; return '<i class="' + (f.statut === 'inséré' ? 'c' : k) + '"></i>'; }).join('') + '</div>';
    var parties = fs.filter(function (f) { return ['envoyé', 'a répondu', 'inséré'].indexOf(f.statut) >= 0; }).length;
    var ligne = [fs.length + ' contact' + pl(fs.length), parties ? parties + ' mail' + pl(parties) + ' parti' + pl(parties) : '', c('a répondu') + c('inséré') ? (c('a répondu') + c('inséré')) + ' réponse' + pl(c('a répondu') + c('inséré')) : '', c('inséré') ? c('inséré') + ' cité' + pl(c('inséré')) : ''].filter(Boolean).join(' · ');
    var nrel = fs.filter(relancePrete), nreb = fs.filter(estRebond), rep1 = fs.filter(function (f) { return f.statut === 'a répondu'; });
    var act = c('brouillon') ? '<button class="btn small go" data-act="voir-mails" data-id="' + esc(d.id) + '">🟠 Valider ' + c('brouillon') + ' mail' + pl(c('brouillon')) + '</button>'
      : rep1.length ? '<button class="btn small go" data-act="open-fiche" data-id="' + esc(rep1[0].fiche_id) + '">📬 Insérer la citation de ' + esc(rep1[0].contact.nom) + '</button>'
      : nrel.length ? '<button class="btn small amber" data-act="open-fiche" data-id="' + esc(nrel[0].fiche_id) + '">⏰ Relance prête : ' + esc(nrel[0].contact.nom) + '</button>'
      : nreb.length ? '<button class="btn small red" data-act="open-fiche" data-id="' + esc(nreb[0].fiche_id) + '">✉️ Adresse invalide : ' + esc(nreb[0].contact.nom) + '</button>' : '';
    var titre = a ? '<a class="enq-t" href="' + url(a.editeur) + '" target="_blank" rel="noopener" data-stop="1" data-tip="' + esc(a.titre + '|' + (a.statut === 'published' ? 'publié' : a.statut === 'scheduled' ? 'programmé' : 'brouillon') + ' · ouvrir dans Ghost|') + '">' + esc(a.titre) + ' <span class="nom-i">↗</span></a>' : '<span class="enq-t">' + esc(d.titre) + '</span>';
    return '<div class="enq" id="dossier-' + esc(d.id || 'sans') + '">' + titre + (a ? '<span class="tag ' + (a.statut === 'published' ? 'g' : a.statut === 'scheduled' ? 'b' : 'a') + '">' + (a.statut === 'published' ? 'publié' : a.statut === 'scheduled' ? 'programmé' : 'brouillon') + '</span>' : '') +
      barre + '<div class="enq-l">' + esc(ligne) + '</div><div class="enq-n">' + fs.map(function (f) { return nomFiche(f); }).join('<span class="sep">·</span>') + '</div>' +
      '<div class="row enq-a">' + act + (d.id ? '<button class="btn small" data-act="voir-mails" data-id="' + esc(d.id) + '">📬 Voir les mails</button>' : '') + '</div></div>';
  }
  function suiviRes() {
    var cols = [['brouillon', '🟠 À valider'], ['envoyé', '📨 Envoyés'], ['a répondu', '📬 Réponses'], ['inséré', '✅ Cités']];
    var list = vuesQ(), qq = String(S.qSuivi || '').trim();
    if (list.some(estRebond)) cols.push(['rebond', '✉️ Adresses invalides']);
    var bySt = function (st) { return list.filter(function (f) { return f.statut === st; }); };
    var ds = dossiers(list);
    var dosHTML = (qq ? '<p class="muted">' + list.length + ' fiche' + pl(list.length) + ' trouvée' + pl(list.length) + ' pour « ' + esc(qq) + ' »</p>' : '') +
      (ds.length ? '<h3 style="margin-top:14px">📰 Par enquête</h3><p class="muted" style="margin-top:0">Une carte par article : où en sont les demandes, et la prochaine chose à faire.</p><div class="enqs">' + enquetes(ds).map(carteEnquete).join('') + '</div><h3 style="margin-top:18px">Par étape</h3>' : '');
    return dosHTML + '<div class="kan" style="margin-top:14px">' + cols.map(function (c) {
      var fs = bySt(c[0]);
      return '<div class="col"><h4>' + c[1] + ' <span class="tag">' + fs.length + '</span></h4><div class="dos">' + (fs.map(function (f) {
        var x = c[0] === 'envoyé' ? '<div class="su">' + esc(envoiTxt(f)) + (relancable(f) && !relancePrete(f) ? ' · <b>relance possible</b>' : '') + '</div>' : c[0] === 'a répondu' ? '<div class="su">réponse ' + esc(when(f.reponse_le)) + '</div>' : c[0] === 'rebond' ? '<div class="su">' + esc(f.rebond_motif || 'le serveur du destinataire a refusé le mail') + '</div>' : '';
        return dcard(f, x);
      }).join('') || '<div class="muted">Rien ici.</div>') + '</div></div>';
    }).join('') + '</div>';
  }
  var CATS = [['factures', '🧾 Factures'], ['documents', '📄 Documents'], ['images', '🖼️ Images'], ['contrats', '✍️ Contrats'], ['articles', '📰 Articles'], ['autres', '📦 Autres']];
  function catNom(c) { var x = CATS.filter(function (k) { return k[0] === c; })[0]; return x ? x[1] : '📦 Autres'; }
  function taille(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' Mo' : Math.max(1, Math.round(n / 1024)) + ' Ko'; }
  function fichierHTML(f) {
    var img = /^image\//.test(f.type) && f.url;
    return '<a class="pj" href="' + esc(f.url || '#') + '" target="_blank" rel="noopener" data-stop="1" style="display:flex;gap:10px;align-items:center;margin-top:6px;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.06);border:1px solid rgba(255,190,90,.2);text-decoration:none">' +
      (img ? '<img src="' + esc(f.url) + '" alt="" style="width:46px;height:46px;object-fit:cover;border-radius:6px">' : '<span style="font-size:24px">📎</span>') +
      '<span style="min-width:0"><b style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#f3ece0">' + esc(f.nom) + '</b><span class="muted">' + esc(catNom(f.categorie)) + (f.taille ? ' · ' + taille(f.taille) : '') + (f.url ? '' : ' · lien expiré, ↻') + '</span></span></a>';
  }
  function piecesHTML(list) {
    if (!list || !list.length) return '';
    return '<div style="margin:8px 0 14px">' + list.map(function (f) {
      return '<a href="' + esc(f.url || '#') + '" target="_blank" rel="noopener" data-stop="1" style="display:inline-flex;gap:6px;align-items:center;margin:4px 6px 4px 0;padding:6px 10px;border-radius:999px;border:1px solid #cfc4ad;background:#f6f1e4;color:#1f1a12;text-decoration:none;font-size:15px">📎 ' + esc(f.nom) + ' <span style="opacity:.6">' + taille(f.taille || 0) + '</span></a>';
    }).join('') + '</div>';
  }
  // pièces à joindre à un mail qui part (gardées par mail dans S.pjs, envoyées en base64 avec « Valider et envoyer »)
  function pjWidget(key) {
    var l = (S.pjs && S.pjs[key]) || [];
    return '<div class="pjw" data-pjw="' + esc(key) + '" style="margin:6px 0 2px"><label>Pièces jointes</label>' +
      l.map(function (f, k) { return '<span style="display:inline-flex;gap:6px;align-items:center;margin:4px 6px 4px 0;padding:6px 10px;border-radius:999px;border:1px solid #cfc4ad;background:#f6f1e4;font-size:15px">📎 ' + esc(f.nom) + ' <span style="opacity:.6">' + taille(f.taille) + '</span> <a href="#" data-act="pjs-del" data-id="' + esc(key) + '" data-i="' + k + '" style="color:#b0342b">✕</a></span>'; }).join('') +
      '<button type="button" data-act="pjs-add" data-id="' + esc(key) + '">📎 Joindre un fichier</button></div>';
  }
  function pjsData(key) { return ((S.pjs && S.pjs[key]) || []).map(function (f) { return { nom: f.nom, type: f.type, data: f.data }; }); }
  function ecritTxt() {
    var me = D().me.id, now = Date.now(), qui = Object.keys(S.ecrit || {}).filter(function (k) { return k !== me && now - S.ecrit[k].at < 4500; }).map(function (k) { return S.ecrit[k].nom; });
    return qui.length ? '✍️ ' + qui.join(', ') + (qui.length > 1 ? ' écrivent…' : ' écrit…') : '';
  }
  function majEcrit() { var e = S.root && S.root.querySelector('#wl-ecrit'); if (e) e.textContent = ecritTxt(); }
  // Chat instantané (24/10/2026) : la liste se redessine seule (même pendant qu'on écrit), le message envoyé s'affiche tout de suite
  // (« envoi… » puis confirmé), et on voit quand quelqu'un d'autre écrit (diffusion temps réel sans contenu, voir sonnette()).
  // Fil de messagerie (04/12/2026, demande de Jonathan : « il faut descendre tout en bas à chaque fois », « trop de messages qui
  // s'accumulent », « rangé par semaine, les 4 dernières semaines, puis par mois, puis par année, compact, ça se déroule ») :
  // - le fil a son propre défilement, la zone d'écriture reste en bas, et il s'ouvre sur le dernier message (ou sur « Nouveaux messages ») ;
  // - les messages sont rangés en périodes repliables : cette semaine, la semaine dernière, il y a 2 et 3 semaines, puis un mois par
  //   ligne (12 derniers mois), puis une année par ligne. Seules les périodes ouvertes sont dessinées (une période fermée = une ligne) ;
  // - ouvertes d'office : cette semaine (ou la période la plus récente si la semaine est vide) et toute période avec un message non lu ;
  // - dans une période : séparateurs de jour, messages successifs d'une même personne regroupés, heure seule (le jour est au-dessus) ;
  // - filtre Tout / Équipe / Le lab (messages des employés virtuels : votes, Secrétaire, Comptable…), bouton ↓ quand on est remonté.
  var fZ = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
  var fJourLong = new Intl.DateTimeFormat('fr-CH', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
  var fJourCourt = new Intl.DateTimeFormat('fr-CH', { timeZone: TZ, day: 'numeric', month: 'short' });
  var MOIS_IP = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  function ipJour(d) { // jour civil à Zurich : { n: numéro de jour, y, m }
    var p = fZ.format(new Date(d)).split('-'), y = +p[0], m = +p[1], j = +p[2];
    return { n: Math.round(Date.UTC(y, m - 1, j) / 864e5), y: y, m: m };
  }
  function ipLundi(n) { var wd = new Date(n * 864e5).getUTCDay(); return n - ((wd + 6) % 7); }
  function ipPeriode(d, auj) {
    var j = ipJour(d), sem = Math.round((ipLundi(auj.n) - ipLundi(j.n)) / 7);
    if (sem <= 0) return { k: 'w0', t: 'Cette semaine', o: 0 };
    if (sem === 1) return { k: 'w1', t: 'La semaine dernière', o: 1 };
    if (sem <= 3) return { k: 'w' + sem, t: 'Il y a ' + sem + ' semaines', o: sem };
    var mois = (auj.y - j.y) * 12 + (auj.m - j.m);
    if (mois < 12) return { k: 'm' + j.y + '-' + j.m, t: MOIS_IP[j.m - 1].charAt(0).toUpperCase() + MOIS_IP[j.m - 1].slice(1) + (j.y !== auj.y ? ' ' + j.y : ''), o: 10 + mois };
    return { k: 'a' + j.y, t: String(j.y), o: 100 + (auj.y - j.y) };
  }
  function ipEstBot(m) { return !D().equipe.some(function (w) { return w.id === m.auteur; }); }
  function ipBulle(m, suite) {
    var me = D().me.id, bot = ipEstBot(m);
    var recap = m.auteur === 'secretaire' && /^⏰ Relances prêtes/.test(m.texte || ''); // récapitulatif quotidien des relances (04/12/2026)
    var btns = recap ? '<div class="row" style="margin-top:8px"><button class="btn small" data-act="open-ag" data-ag="secretaire">📮 Voir les relances</button></div>' : m.auteur === 'compta' ? '<div class="row" style="margin-top:8px">' + (/^\s*(🧾|💸)/.test(m.texte || '') || /facture/i.test((m.texte || '').slice(0, 40)) ? '<button class="btn small" data-act="voir-facture">🧾 Voir la facture</button>' : '<button class="btn small" data-act="pieces">🪙 Ouvrir les pièces</button>') + '</div>' : bot && m.article_id ? '<div class="row" style="margin-top:8px;gap:6px;flex-wrap:wrap">' + (art(m.article_id) ? '<button class="btn small" data-act="pick-art" data-id="' + esc(m.article_id) + '">📰 Ouvrir l’enquête</button>' : '') +
      (art(m.article_id) || D().fiches.some(function (f) { return f.article_id === m.article_id; }) ? btnMails(m.article_id) : '') + '</div>' : '';
    var who = suite ? '' : '<div class="who"><b>' + esc(m.nom) + '</b><span class="ip-h">' + esc(m.le ? hm(m.le) : '') + '</span>' + (m.article_titre && !bot ? '<span class="ip-art">📰 ' + esc(m.article_titre) + '</span>' : '') + '</div>';
    return '<div class="bub' + (m.auteur === me ? ' me' : '') + (bot ? ' bot' : '') + (suite ? ' suite' : '') + '"' + (suite && m.le ? ' title="' + esc(hm(m.le)) + '"' : '') + '>' + who + (m.texte ? esc(m.texte).replace(/\n/g, '<br>') : '') + (m.fichier ? fichierHTML(m.fichier) : '') + btns + '</div>';
  }
  function chatListe() {
    var me = D().me.id, auj = ipJour(Date.now()), filtre = S.ipFiltre || 'tout';
    var vu = S.ipVuEntree != null ? S.ipVuEntree : vuId();
    var ms = D().messages.filter(function (m) { return filtre === 'tout' || (filtre === 'lab' ? ipEstBot(m) : !ipEstBot(m)); });
    var per = {}, ordre = [];
    ms.forEach(function (m) {
      var p = ipPeriode(m.le || Date.now(), auj);
      if (!per[p.k]) { per[p.k] = { p: p, ms: [], nonlus: 0 }; ordre.push(p.k); }
      per[p.k].ms.push(m);
      if (m.auteur !== me && (Number(m.id) || 0) > vu) per[p.k].nonlus++;
    });
    ordre.sort(function (a, b) { return per[b].p.o - per[a].p.o; }); // du plus ancien au plus récent, de haut en bas
    S.ipOuv = S.ipOuv || {};
    var recent = ordre[ordre.length - 1], sepFait = false;
    var h = ordre.map(function (k) {
      var g = per[k], ouv = S.ipOuv[k] != null ? S.ipOuv[k] : (k === 'w0' || k === recent || g.nonlus > 0);
      var gens = []; g.ms.forEach(function (m) { var n = String(m.nom || '').replace(/^[^A-Za-zÀ-ÿ]+/, ''); n = ipEstBot(m) ? n.replace(/^(Les?|La|L’|L')\s*/i, '') : n.split(' ')[0]; n = n.charAt(0).toUpperCase() + n.slice(1); if (n && gens.indexOf(n) < 0) gens.push(n); });
      var d0 = g.ms[0].le, d1 = g.ms[g.ms.length - 1].le;
      var etendue = d0 && d1 ? (ipJour(d0).n === ipJour(d1).n ? fJourCourt.format(new Date(d1)) : fJourCourt.format(new Date(d0)) + ' – ' + fJourCourt.format(new Date(d1))) : '';
      var tete = '<button type="button" class="ip-g' + (ouv ? ' on' : '') + '" data-act="ip-grp" data-id="' + esc(k) + '" aria-expanded="' + (ouv ? 'true' : 'false') + '"><span class="ip-c" aria-hidden="true">›</span><b>' + esc(g.p.t) + '</b>' +
        '<span class="ip-m">' + g.ms.length + ' message' + pl(g.ms.length) + (ouv ? '' : ' · ' + esc(gens.slice(0, 3).join(', ') + (gens.length > 3 ? '…' : ''))) + '</span>' +
        (g.nonlus ? '<span class="ip-nl">' + g.nonlus + ' nouveau' + (g.nonlus > 1 ? 'x' : '') + '</span>' : '') + '<span class="ip-e">' + esc(etendue) + '</span></button>';
      if (!ouv) return '<section class="ip-p" data-k="' + esc(k) + '">' + tete + '</section>';
      var corps = '', jour = null, prec = null;
      g.ms.forEach(function (m) {
        var j = m.le ? ipJour(m.le).n : null;
        if (j !== jour) {
          jour = j; prec = null;
          var lib = j === auj.n ? 'Aujourd’hui' : j === auj.n - 1 ? 'Hier' : m.le ? fJourLong.format(new Date(m.le)) : '';
          corps += '<div class="ip-j"><span>' + esc(lib.charAt(0).toUpperCase() + lib.slice(1)) + '</span></div>';
        }
        if (!sepFait && m.auteur !== me && (Number(m.id) || 0) > vu) { sepFait = true; prec = null; corps += '<div class="ip-new" id="wl-ip-new"><span>Nouveaux messages</span></div>'; }
        var suite = prec && prec.auteur === m.auteur && !m.fichier && Date.parse(m.le) - Date.parse(prec.le) < 10 * 60000;
        corps += ipBulle(m, suite); prec = m;
      });
      return '<section class="ip-p on" data-k="' + esc(k) + '">' + tete + '<div class="ip-b">' + corps + '</div></section>';
    }).join('');
    h += (S.enAttente || []).map(function (p) {
      return '<div class="bub me attente' + (p.ko ? ' ko' : '') + '"><div class="who"><b>' + esc(D().me.nom || '') + '</b><span class="ip-h">' + (p.ko ? '⚠️ pas envoyé' : '⏳ envoi…') + '</span></div>' + (p.texte ? esc(p.texte).replace(/\n/g, '<br>') : '') + (p.fichier ? '<div>📎 ' + esc(p.fichier) + '</div>' : '') + '</div>';
    }).join('');
    return h || '<div class="ip-vide">' + (filtre === 'tout' ? 'Pas encore de message.' : 'Aucun message dans ce filtre.') + '</div>';
  }
  function ipFil() { return S.root && S.root.querySelector('.ip .chat'); }
  function ipEnBas(c) { return c.scrollTop + c.clientHeight >= c.scrollHeight - 80; }
  function ipAllerEnBas(doux) { var c = ipFil(); if (!c) return; if (doux && c.scrollTo) c.scrollTo({ top: c.scrollHeight, behavior: 'smooth' }); else c.scrollTop = c.scrollHeight; S.ipNouv = 0; ipMajBas(); }
  function ipMajBas() {
    var c = ipFil(), b = S.root && S.root.querySelector('.ip-bas'); if (!c || !b) return;
    var loin = !ipEnBas(c); b.classList.toggle('on', loin);
    b.innerHTML = '↓' + (S.ipNouv && loin ? '<span>' + S.ipNouv + '</span>' : '');
    if (!loin) S.ipNouv = 0;
  }
  // hauteur du fil : tout l'écran sous le menu, la zone d'écriture comprise (clavier du téléphone pris en compte)
  function ipTaille() {
    var ip = S.root && S.root.querySelector('.ip'); if (!ip) return;
    var vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    var haut = ip.getBoundingClientRect().top;
    ip.style.height = Math.max(340, Math.floor(vh - haut - 12)) + 'px';
  }
  function ipBrancher(premier) {
    var c = ipFil(); if (!c) return;
    ipTaille();
    if (!c.dataset.br) {
      c.dataset.br = '1'; var att = false;
      c.addEventListener('scroll', function () { if (att) return; att = true; requestAnimationFrame(function () { att = false; ipMajBas(); }); }, { passive: true });
    }
    if (!S.ipTailleBr) {
      S.ipTailleBr = true;
      window.addEventListener('resize', ipTaille);
      if (window.visualViewport) window.visualViewport.addEventListener('resize', ipTaille);
    }
    if (premier) {
      var sep = S.root.querySelector('#wl-ip-new');
      if (sep && sep.offsetTop - c.offsetTop > c.clientHeight * 0.4) c.scrollTop = Math.max(0, sep.offsetTop - c.offsetTop - 60);
      else c.scrollTop = c.scrollHeight;
    }
    ipMajBas();
  }
  function majChat(forcerBas) {
    var c = ipFil(); if (!c) return;
    var bas = ipEnBas(c), avant = c.scrollHeight, haut = c.scrollTop, nAvant = c.querySelectorAll('.bub').length;
    c.innerHTML = chatListe(); majEcrit();
    var nApres = c.querySelectorAll('.bub').length;
    if (forcerBas || bas) c.scrollTop = c.scrollHeight;
    else { c.scrollTop = haut; if (nApres > nAvant && c.scrollHeight > avant) S.ipNouv = (S.ipNouv || 0) + (nApres - nAvant); }
    ipMajBas();
  }
  // ouvrir / fermer une période sans faire sauter le fil : on garde la ligne cliquée au même endroit à l'écran
  function ipBasculer(k) {
    var c = ipFil(); if (!c) return;
    var g = c.querySelector('.ip-p[data-k="' + k + '"]'), ouvert = !!(g && g.classList.contains('on'));
    var avant = g ? g.getBoundingClientRect().top : 0;
    S.ipOuv = S.ipOuv || {}; S.ipOuv[k] = !ouvert;
    c.innerHTML = chatListe(); majEcrit();
    var g2 = c.querySelector('.ip-p[data-k="' + k + '"]');
    if (g2) c.scrollTop += g2.getBoundingClientRect().top - avant;
    ipMajBas();
  }
  function viewInterphone() {
    var fichiers = classeurFichiers();
    if (!S.factures) chargerFactures();
    var a = art(S.art), f = S.ipFiltre || 'tout';
    return classeurHTML(fichiers) + '<div class="ip">' +
      '<div class="ip-top"><div class="ip-ti"><b>📞 Interphone</b><span>La rédaction et le rédacteur en chef</span></div>' +
      '<div class="seg ip-f" role="tablist">' + [['tout', 'Tout'], ['equipe', 'Équipe'], ['lab', 'Le lab']].map(function (x) { return '<button type="button" role="tab" class="' + (f === x[0] ? 'on' : '') + '" data-act="ip-filtre" data-id="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="ip-fw"><div class="chat" role="log" aria-live="polite">' + chatListe() + '</div><button type="button" class="ip-bas" data-act="ip-bas" aria-label="Aller au dernier message">↓</button></div>' +
      '<div id="wl-ecrit" class="ecrit">' + esc(ecritTxt()) + '</div>' +
      '<div class="composer"><textarea class="in' + (S.miseEnForme ? ' wl-mef" disabled' : '"') + ' id="wl-msg" placeholder="' + (S.dicte ? '🎙️ Je vous écoute…' : 'Votre message…') + '" rows="2">' + esc(S.msgDraft || '') + '</textarea>' +
      '<div id="wl-pj-zone">' + pjZone() + '</div>' +
      '<div class="row ip-ac"><input type="file" id="wl-pj" style="display:none"><button class="btn small" data-act="pj-choisir" type="button" title="Joindre un fichier">📎 Fichier</button>' +
      (SR ? '<button class="btn small mic' + (S.dicte ? ' on' : '') + '" data-act="dicter" type="button" title="Dicter le message (le texte s’écrit dans le champ, vous relisez puis envoyez)">' + (S.dicte ? '⏹️ Arrêter' : '🎙️ Dicter') + '</button>' : '') +
      (a ? '<label class="muted ip-lie"><input type="checkbox" id="wl-msg-art"' + (S.ipLier ? ' checked' : '') + '> lié à « ' + esc(a.titre.slice(0, 60)) + ' »</label>' : '') +
      '<span class="ip-k">Entrée pour envoyer · Maj + Entrée pour aller à la ligne</span><span style="flex:1"></span><button class="btn go" data-act="send-msg">Envoyer</button></div></div></div>';
  }
  // Classeur : tiroir replié sur le bord droit (poignée), ouvert par-dessus le fil sans rien pousser ; plein écran sur mobile.
  // 02/11/2026 : le classeur range aussi les factures émises (PDF du Comptable, wl-facture « liste » : chacun ne voit que les siennes,
  // le rédacteur en chef les voit toutes). Avant, il ne montrait que les pièces jointes de l'interphone : une facture émise n'y figurait pas.
  function classeurFichiers() {
    var l = D().messages.filter(function (m) { return m.fichier; }).map(function (m) { return { nom: m.nom, le: m.le, fichier: m.fichier }; });
    ((S.factures || {}).factures || []).filter(function (f) { return f.pdf_path; }).forEach(function (f) {
      l.push({ nom: '🧮 Le Comptable', le: f.emise_le || f.created_at, fichier: { nom: 'Facture ' + moisTxt(f.mois) + (D().me.chef ? ' · ' + (f.nom || membre(f.membre).nom) : '') + ' · N° ' + f.numero + '.pdf', categorie: 'factures', type: 'application/pdf', url: f.url || '' } });
    });
    return l.sort(function (a, b) { return Date.parse(a.le || 0) - Date.parse(b.le || 0); });
  }
  function classeurBody(fichiers) {
    fichiers = fichiers || classeurFichiers();
    var fc = S.filtreCat || '';
    if (!fichiers.length) return '<p class="muted">' + (S.factures ? 'Aucun fichier pour l’instant. Les pièces jointes envoyées dans l’interphone (documents, images…) et les factures émises par le Comptable se rangent ici par catégorie.' : 'Chargement…') + '</p>';
    var l = fichiers.filter(function (m) { return !fc || m.fichier.categorie === fc; }).slice().reverse();
    return '<div class="clsr-cats"><span class="chip' + (fc ? '' : ' art') + '" data-act="filtre-cat" data-id="">Tout (' + fichiers.length + ')</span>' +
      CATS.map(function (c) { var n = fichiers.filter(function (m) { return m.fichier.categorie === c[0]; }).length; return n ? '<span class="chip' + (fc === c[0] ? ' art' : '') + '" data-act="filtre-cat" data-id="' + c[0] + '">' + c[1] + ' (' + n + ')</span>' : ''; }).join('') + '</div>' +
      (l.map(function (m) { return '<div style="margin-top:12px"><span class="muted">' + esc(m.nom) + ' · ' + esc(when(m.le)) + '</span>' + fichierHTML(m.fichier) + '</div>'; }).join('') || '<p class="muted">Rien dans cette catégorie.</p>');
  }
  function classeurHTML(fichiers) {
    var o = S.clsr ? ' open' : '';
    return '<button type="button" class="clsr-h' + o + '" data-act="clsr" aria-label="Ouvrir le classeur"><span class="ic">🗂️</span><span class="lb">Classeur</span>' + (fichiers.length ? '<span class="n">' + fichiers.length + '</span>' : '') + '</button>' +
      '<div class="clsr-bg' + o + '" data-act="clsr"></div><aside class="clsr' + o + '" aria-label="Classeur"><div class="clsr-top"><b>🗂️ Classeur</b><span class="x" data-act="clsr" role="button" aria-label="Fermer">✕</span></div><div class="clsr-body">' + classeurBody(fichiers) + '</div></aside>';
  }
  function majClasseurCompte() {
    var h = S.root && S.root.querySelector('.clsr-h'); if (!h) return;
    var n = classeurFichiers().length, e = h.querySelector('.n');
    if (!n) { if (e) e.remove(); return; }
    if (!e) { e = document.createElement('span'); e.className = 'n'; h.appendChild(e); }
    e.textContent = n;
  }
  function majClasseur() {
    var r = S.root; if (!r) return;
    ['.clsr', '.clsr-bg', '.clsr-h'].forEach(function (q) { var e = r.querySelector(q); if (e) e.classList.toggle('open', !!S.clsr); });
    var b = r.querySelector('.clsr-body'); if (b) b.innerHTML = classeurBody();
  }
  // Dictée (Interphone) : reconnaissance vocale du navigateur (Chrome, Edge, Safari macOS/iOS), en français.
  // Le texte s'écrit dans le champ au fil de la voix ; on relit, puis Entrée ou « Envoyer ». Rien ne part tout seul.
  S.miseEnForme = false;
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  function majMic() {
    var b = S.root && S.root.querySelector('[data-act="dicter"]'); if (b) { b.classList.toggle('on', !!S.dicte); b.textContent = S.dicte ? '⏹️ Arrêter' : '🎙️ Dicter'; }
    var ta = S.root && S.root.querySelector('#wl-msg'); if (ta) ta.placeholder = S.dicte ? '🎙️ Je vous écoute…' : 'Votre message…';
  }
  // Pendant la mise en forme (Claude Haiku : ponctuation, majuscules, mots mal reconnus), le champ est grisé et verrouillé ;
  // en cas d'échec, le texte brut reste tel quel. Moteur de dictée commun aux deux labs : shared/lab-core.js (PHLab.dictee).
  function verrou(on) {
    S.miseEnForme = on;
    var el = S.root && S.root.querySelector('#wl-msg'), b = S.root && S.root.querySelector('[data-act="send-msg"]'), m = S.root && S.root.querySelector('[data-act="dicter"]');
    if (el) { el.disabled = on; el.classList.toggle('wl-mef', on); }
    if (b) b.disabled = on; if (m) m.disabled = on;
  }
  // (repli si un ancien lab-core.js est encore en cache quelques minutes : pas de dictée plutôt qu'une page cassée)
  var DICTEE = !PHL.dictee ? { dispo: false, demarrer: function () {}, arreter: function () {}, actif: function () { return false; } } : PHL.dictee({
    champ: function () { return S.root && S.root.querySelector('#wl-msg'); },
    lang: function () { return LS.get('wl-dictee-lang') || 'fr-FR'; },
    brouillon: function (t) { S.msgDraft = t; },
    etat: function (on) { S.dicte = on; majMic(); },
    verrou: verrou,
    toast: function (t, bad) { toast(t, bad); },
    formaterActif: function () { return LS.get('wl-mef') !== '0'; },
    miseEnForme: function (dit) { return pushApi({ action: 'dictee', texte: dit }).then(function (r) { return r && r.ok ? r.texte : ''; }); }
  });
  function startDictee() { DICTEE.demarrer(); }
  function stopDictee() { DICTEE.arreter(); }
  function pjZone() {
    if (!S.pj) return '';
    return '<div class="box" style="margin-top:8px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span>📎 <b>' + esc(S.pj.nom) + '</b> <span class="muted">' + taille(S.pj.taille) + '</span></span>' +
      '<select class="in" id="wl-pj-cat" style="width:auto;flex:0 0 auto">' + CATS.map(function (c) { return '<option value="' + c[0] + '"' + (S.pj.categorie === c[0] ? ' selected' : '') + '>' + c[1] + '</option>'; }).join('') + '</select>' +
      '<button class="btn small" data-act="pj-retirer" type="button">✕ Retirer</button></div>';
  }
  function devinerCat(f) {
    var n = (f.name || '').toLowerCase();
    if (/factur|invoice|re[cç]u|receipt|note.?de.?frais/.test(n)) return 'factures';
    if (/contrat|contract|devis/.test(n)) return 'contrats';
    if (/^image\//.test(f.type)) return 'images';
    if (/pdf|word|document|text/.test(f.type)) return 'documents';
    return 'autres';
  }
  function majPj() { var z = S.root.querySelector('#wl-pj-zone'); if (z) z.innerHTML = pjZone(); }


  // ---------- panneaux (le bureau de chaque employé) ----------
  function openPanel(key) { masquerTip(); S.panel = key; if (DECISIONS[key] && DECISIONS[key].ouvrir) DECISIONS[key].ouvrir(); if (key === 'marbre') { chargerMarbre(); chargerJournal(); } if (key === 'marbre' || key === 'correcteur') chargerRelectures(); paintPanel(); var r = S.root; r.querySelector('.panel').classList.add('open'); r.querySelector('.panelbg').classList.add('open'); r.querySelector('.panel').scrollTop = 0; }
  function closePanel() { kbDemonterTout(); mlDemonter(); S.dosFocus = null; S.panel = null; S.reformule = null; S.root.querySelector('.panel').classList.remove('open'); S.root.querySelector('.panelbg').classList.remove('open'); }
  function head(emoji, nom, st) { return '<div class="ph2"><span class="em">' + emoji + '</span><div><div class="nm">' + esc(nom) + '</div><div class="st">' + (st || '') + '</div></div><span class="x" data-act="close-panel">✕</span></div>'; }
  function paintPanel() {
    if (!S.panel || !S.root) return;
    var el = S.root.querySelector('.panel');
    var keep = el.scrollTop, ae = document.activeElement;
    if (ae && el.contains(ae) && (ae.tagName === 'TEXTAREA' || ae.tagName === 'INPUT' || ae.isContentEditable)) return; // on ne repeint pas sous les doigts de la journaliste
    var k = S.panel, h = '';
    if (k === 'secretaire') h = panelSecretaire();
    else if (k === 'assistant') h = panelAssistant();
    else if (k === 'courrier') h = panelCourrier();
    else if (k === 'marbre') h = panelMarbre();
    else if (k === 'articles') h = panelArticles();
    else if (k === 'encours') h = panelEnCours();
    else if (DECISIONS[k]) h = DECISIONS[k].panel();
    else if (k === 'chef') h = panelChef();
    else if (k === 'sc' || k === 'mk') h = panelJulien(k);
    else if (k === 'compta') h = panelCompta();
    else if (k === 'correcteur') h = panelCorrecteur();
    else if (k === 'parametres') h = panelParams();
    else if (k.indexOf('j:') === 0) h = panelJournaliste(k.slice(2));
    else if (catPoste(k)) h = panelPosteCatalogue(k);
    if (TEL_POSTES[k] && telPeut(k)) h = h.replace('<span class="x" data-act="close-panel">', telBouton(k) + '<span class="x" data-act="close-panel">'); // ☎️ du poste
    el.innerHTML = h; kbRattacher(); mlRattacher(); el.scrollTop = keep; markBusy();
  }
  function mcard(m) {
    var t = m.statut === 'répondu' ? ['✅', 'répondu', 'g'] : m.brouillon_corps ? ['🟠', 'réponse à valider', 'a'] : m.categorie === 'demande' ? ['📩', 'demande', 'g'] : ['❔', 'à vérifier', ''];
    var bxc = boiteLab(m.boite);
    return '<div class="dcard ' + t[2] + '" data-act="open-mail" data-id="' + esc(m.mail_id) + '"><div class="k">' + t[0] + ' ' + t[1] + (m.abonne === 'oui' ? ' · abonné' : m.abonne === 'gratuit' ? ' · membre gratuit' : '') + (bxc ? ' · ✉️ ' + esc(bxc.adresse) : '') + '</div>' +
      '<div class="ti">' + esc(m.sujet || '(sans objet)') + '</div><div class="su">' + esc(m.de_nom) + ' · ' + esc(when(m.recu_le)) + '</div></div>';
  }
  function panelJulien(k) {
    var J = JULIEN[k], ms = mailsBureau(k), faits = mailsBureau(k, true).filter(function (m) { return m.statut === 'répondu'; }).slice(0, 8);
    var dem = ms.filter(function (m) { return m.categorie === 'demande'; }), ver = ms.filter(function (m) { return m.categorie !== 'demande'; });
    var h = head(J.emoji, J.nom, esc(adressesBureau(k).join(' · ')) + (S.busy[k] ? ' · ' + esc(S.busy[k]) + '…' : ''));
    h += '<div class="pb">' + (D().me.chef ? '' : lectureSeule('les bureaux de Julien sont pilotés par le rédacteur en chef')) + '<p class="muted">Le Courrier trie seul les mails qui arrivent (sans IA) : notifications, newsletters et réponses automatiques sont écartées. Julien ne rédige une réponse que quand vous le lui demandez, et rien ne part sans votre validation.</p>';
    h += '<h4>📩 Demandes (' + dem.length + ')</h4><div class="dos">' + (dem.map(mcard).join('') || '<div class="muted">Aucune demande en attente.</div>') + '</div>';
    h += '<h4 style="margin-top:16px">❔ À vérifier (' + ver.length + ')</h4><div class="dos">' + (ver.map(mcard).join('') || '<div class="muted">Rien à vérifier.</div>') + '</div>';
    if (faits.length) h += '<h4 style="margin-top:16px">✅ Répondu récemment</h4><div class="dos">' + faits.map(mcard).join('') + '</div>';
    if (k === 'mk' && D().me.chef) h += mlSection(); // ✉️ Mails marketing : cartes ; le studio s'ouvre par-dessus (mlStudio)
    if (k === 'mk') h += prospection();
    return h + '</div>';
  }
  // ---------- Prospection (bureau Marketing) ----------
  var OFFRES = [['article', '📰 Article de partenariat'], ['newsletter', '✉️ Encart newsletter'], ['video', '🎬 Vidéo'], ['pack', '📦 Pack visibilité'], ['abonnements', '👥 Abonnements équipes'], ['tv', '📺 Posthumain TV']];
  var PST = { a_contacter: ['🔎', 'à contacter', ''], brouillon: ['🟠', 'mail à valider', 'a'], contacte: ['📨', 'contacté', ''], relance: ['🔁', 'relancé', ''], repondu: ['💬', 'a répondu', 'g'], client: ['🤝', 'client', 'g'], refus: ['⛔', 'ne plus contacter', ''] };
  function offreNom(o) { var f = OFFRES.filter(function (x) { return x[0] === o; })[0]; return f ? f[1] : o; }
  function pcard(x) {
    var t = PST[x.statut] || ['•', x.statut, ''];
    return '<div class="dcard ' + t[2] + '" data-act="open-prospect" data-id="' + esc(x.prospect_id) + '"><div class="k">' + t[0] + ' ' + esc(t[1]) + (x.email ? '' : ' · adresse à trouver') + '</div>' +
      '<div class="ti">' + esc(x.entreprise) + '</div><div class="su">' + esc([x.contact_nom, x.secteur, x.pays].filter(Boolean).join(' · ')) + '</div></div>';
  }
  function prospection() {
    var cs = D().campagnes || [], ps = D().prospects || [], busy = !!S.busy.mk;
    var h = '<h3 style="margin-top:22px">🎯 Prospection</h3><p class="muted">Julien cherche des entreprises qui ont une vraie raison d’acheter l’une de nos offres, trouve la bonne personne et une adresse publiée officiellement (jamais devinée), puis rédige un mail court et personnalisé. Rien ne part sans votre « Valider et envoyer » ; une seule relance au plus, et un STOP retire l’adresse pour toujours.</p>';
    if (!D().me.chef) {}
    else if (S.newCamp) {
      var nc = S.newCamp;
      h += '<div class="box"><label class="f">Nom de la campagne</label><input class="in" data-nc="nom" value="' + esc(nc.nom) + '" placeholder="ex. Start-up IA romandes — automne">' +
        '<label class="f">Offres à vendre</label><div style="display:flex;flex-wrap:wrap;gap:6px 14px;margin:4px 0 6px">' + OFFRES.map(function (o) {
          return '<label class="muted" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-nco="' + o[0] + '"' + (nc.offres.indexOf(o[0]) >= 0 ? ' checked' : '') + '> ' + o[1] + '</label>'; }).join('') + '</div>' +
        '<label class="f">Cible</label><textarea class="in" data-nc="cible" rows="3" placeholder="ex. start-up et PME tech qui lancent un produit IA grand public, écoles d’ingénieurs, agences de communication…">' + esc(nc.cible) + '</textarea>' +
        '<label class="f">Zone</label><input class="in" data-nc="zone" value="' + esc(nc.zone) + '" placeholder="Suisse romande, France, Belgique">' +
        '<div class="row" style="margin-top:10px"><button class="btn go" data-act="camp-create">✅ Créer la campagne</button><button class="btn small" data-act="camp-cancel">Annuler</button></div></div>';
    } else h += '<div class="row"><button class="btn" data-act="camp-new">＋ Nouvelle campagne</button></div>';
    if (!cs.length && !S.newCamp) h += '<p class="muted">Aucune campagne pour l’instant.</p>';
    cs.forEach(function (c) {
      var l = ps.filter(function (x) { return x.campagne_id === c.campagne_id; });
      var n = function (st) { return l.filter(function (x) { return x.statut === st; }).length; };
      var open = S.campOpen === c.campagne_id || cs.length === 1;
      h += '<div class="box" style="margin-top:12px"><div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start;cursor:pointer" data-act="camp-toggle" data-id="' + esc(c.campagne_id) + '"><div><b>' + esc(c.nom) + '</b><div class="muted">' + c.offres.map(offreNom).map(esc).join(' · ') + (c.zone ? ' — ' + esc(c.zone) : '') + '</div></div>' +
        '<div class="muted" style="white-space:nowrap">' + l.length + ' prospect' + pl(l.length) + (n('repondu') ? ' · 💬 ' + n('repondu') : '') + (n('client') ? ' · 🤝 ' + n('client') : '') + '</div></div>';
      if (open) {
        if (c.cible) h += '<div class="muted" style="margin-top:6px">Cible : ' + esc(c.cible) + '</div>';
        if (D().me.chef) h += '<div class="row" style="margin-top:10px"><button class="btn" data-act="p-chercher" data-id="' + esc(c.campagne_id) + '"' + (busy ? ' disabled' : '') + '>🔎 Chercher des prospects</button></div><p class="muted">La recherche prend une à deux minutes : Julien vérifie chaque entreprise sur le web.</p>';
        ['repondu', 'brouillon', 'a_contacter', 'contacte', 'relance', 'client', 'refus'].forEach(function (st) {
          var g = l.filter(function (x) { return x.statut === st; }); if (!g.length) return;
          h += '<h4 style="margin-top:12px">' + PST[st][0] + ' ' + esc(PST[st][1]) + ' (' + g.length + ')</h4><div class="dos">' + g.map(pcard).join('') + '</div>';
        });
      }
      h += '</div>';
    });
    return h;
  }
  // ---------- 🇫🇷 Traductions pour l'équipe (27/10/2026) ----------
  // Demande de Jonathan : comprendre les mails qui ne sont pas en français — ceux qu'on reçoit, et ceux que l'IA rédige dans la langue
  // du contact (allemand…). Traduction par Sonnet (wl-push « traduire »), gardée dans Supabase (table wl_traductions, clé = empreinte du
  // texte) : dès qu'un texte a été traduit une fois, sa traduction s'affiche d'office à chaque ouverture, avec « Voir l'original ».
  // Réservé aux humains : aucune IA du lab ne lit ces traductions (elles travaillent sur l'original), et ce qui part reste toujours
  // le texte du champ, jamais remplacé (pour un brouillon, la traduction s'affiche à part, sous le champ).
  var TR_FN = 'https://jfmzhndapfmvdhphuwfm.supabase.co/functions/v1/wl-traduire';
  var TR_LANGUES = { en: 'anglais', de: 'allemand', es: 'espagnol', it: 'italien', pt: 'portugais', nl: 'néerlandais' };
  var TR_MOTS = (function () {
    var m = {
      fr: 'le la les des du une est et pour que qui dans pas vous nous avec sur ce cette mais très merci bonjour je suis être avez votre vos notre sont aussi bien cordialement madame monsieur',
      en: 'the and is are you we with for that this not have be thank thanks your our of to in would could will it can please regards dear best which from',
      de: 'der die das und ist nicht ich sie wir mit für auf ein eine zu den dem bitte danke vielen ihre ihr haben sehr gerne grüße freundlichen sind auch wie können',
      es: 'el los las y es que de en por para con una un no gracias usted su muy pero como saludos estimado está',
      it: 'il lo gli e è che di per con una un non grazie lei suo molto ma come sono della cordiali saluti',
      pt: 'o os as e é que de em por para com uma um não obrigado você seu muito mas como atenciosamente',
      nl: 'de het een en is niet ik wij met voor op van dank u uw zijn graag groeten vriendelijke'
    }, o = {};
    Object.keys(m).forEach(function (k) { o[k] = {}; m[k].split(' ').forEach(function (w) { o[k][w] = 1; }); });
    return o;
  })();
  function trNorm(t) { return String(t == null ? '' : t).replace(/\r\n?/g, '\n').trim(); }
  // Même empreinte que wl-traduire (trCle) : ne pas changer l'une sans l'autre.
  function trCle(t) {
    var s = trNorm(t), h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    var x = function (n) { return ('00000000' + (n >>> 0).toString(16)).slice(-8); };
    return x(h2) + x(h1) + '-' + s.length;
  }
  // Langue probable (sans appel à l'IA) : mots outils les plus fréquents, en ignorant le fil cité (souvent notre propre mail en français).
  // '' = trop court ou indécis : pas de bouton. 'fr' = français.
  function trLangue(t) {
    var s = trNorm(t);
    var haut = s.split(/\n\s*(?:>|-{2,}\s*(?:original|message|mensaje|messaggio|nachricht)|_{5,}|(?:le|on|am|el|il|op)\s[^\n]{4,120}(?:a écrit|wrote|schrieb|escribió|ha scritto|escreveu|schreef)\s*:|(?:de|from|von|da|van)\s*:\s)/i)[0];
    if (haut.length < 40) haut = s;
    var mots = haut.toLowerCase().match(/[a-zà-ÿœß']+/g) || [], n = {}, tot = 0, best = '', bn = 0;
    mots.forEach(function (w) { w = w.replace(/^[a-z]'/, ''); Object.keys(TR_MOTS).forEach(function (l) { if (TR_MOTS[l][w]) { n[l] = (n[l] || 0) + 1; tot++; } }); });
    Object.keys(n).forEach(function (l) { if (l !== 'fr' && n[l] > bn) { bn = n[l]; best = l; } });
    if (tot < 3) return '';
    if ((n.fr || 0) >= bn) return 'fr';
    return best;
  }
  function trDe(src) { src = String(src || '').trim(); return !src ? '' : /^[aeiouyhéèêâîô]/i.test(src) ? 'de l’' + src : 'du ' + src; }
  function TR() { return S.trs || (S.trs = { e: {}, txt: {}, vue: {}, busy: {}, ask: {}, last: {} }); }
  function trBtn(act, k, label, off) { return '<button type="button" class="pb2 wl-tr-b" data-act="' + act + '" data-id="' + esc(k) + '"' + (off ? ' disabled' : '') + '>' + label + '</button>'; }
  function trBar(txt, btn) { return '<div class="wl-tr-bar"><span>' + txt + '</span>' + btn + '</div>'; }
  // Texte lu (mail reçu, ou mail déjà envoyé) : le conteneur garde les attributs de l'appelant (classe, style).
  function trLu(texte, attrs) {
    var t = trNorm(texte), k = trCle(t); TR().txt[k] = t;
    return '<div ' + (attrs || '') + ' data-trk="' + esc(k) + '">' + trInnerLu(k) + '</div>';
  }
  function trInnerLu(k) {
    var R = TR(), t = R.txt[k] || '', e = R.e[k], busy = !!R.busy[k];
    if (e && e.t) {
      if (R.vue[k] === 'orig') return trBar('📄 Texte original' + (e.src ? ' (' + esc(e.src) + ')' : ''), trBtn('tr-fr', k, '🇫🇷 Voir la traduction')) + esc(t);
      return trBar('🇫🇷 Traduit ' + esc(trDe(e.src) || 'en français') + ' pour vous', trBtn('tr-orig', k, 'Voir l’original')) + esc(e.t);
    }
    var lg = trLangue(t);
    if ((e && e.fr) || lg === 'fr' || !lg) return esc(t);
    return trBar('🌐 ' + (TR_LANGUES[lg] ? 'Écrit en ' + TR_LANGUES[lg] : 'Écrit dans une autre langue'), trBtn('tr-go', k, busy ? '⏳ Traduction…' : '🇫🇷 Traduire en français', busy)) + esc(t);
  }
  // Brouillon modifiable : la traduction s'affiche SOUS le champ, à part (le champ, lui, part tel quel).
  function trBrTexte(sujet, corps) { return trNorm(corps) ? (trNorm(sujet) ? 'Objet : ' + trNorm(sujet) + '\n\n' : '') + trNorm(corps) : ''; }
  function trBr(sujetId, corpsId, sujet, corps) {
    return '<div class="wl-trb" data-trb="' + esc(corpsId) + '" data-trs="' + esc(sujetId) + '">' + trInnerBr(corpsId, sujet, corps) + '</div>';
  }
  function trInnerBr(id, sujet, corps) {
    var R = TR(), t = trBrTexte(sujet, corps); if (!t) return '';
    var k = trCle(t), e = R.e[k], busy = !!R.busy[k], lieu = id + '|' + (S.doc ? S.doc.id : ''), last = R.last[lieu];
    R.txt[k] = t;
    if (e && e.t) {
      R.last[lieu] = k;
      if (R.vue[k] === 'cache') return '<div class="wl-trb-l">' + trBtn('tr-montre', k, '🇫🇷 Afficher la traduction pour moi') + '</div>';
      return '<div class="wl-trb-box">' + trBar('🇫🇷 Traduction ' + esc(trDe(e.src)) + ', pour vous seulement : le mail part tel qu’écrit ci-dessus', trBtn('tr-cache', k, 'Masquer')) + '<div class="wl-trb-t">' + esc(e.t) + '</div></div>';
    }
    var old = last && R.e[last] && R.e[last].t ? R.e[last] : null;
    if (old) return '<div class="wl-trb-box vieux">' + trBar('🇫🇷 Traduction de la version précédente : le texte a changé depuis', trBtn('tr-go', k, busy ? '⏳ Traduction…' : '🔁 Retraduire', busy)) + '<div class="wl-trb-t">' + esc(old.t) + '</div></div>';
    var lg = trLangue(corps);
    if ((e && e.fr) || lg === 'fr' || !lg) return '';
    return '<div class="wl-trb-l">' + trBtn('tr-go', k, busy ? '⏳ Traduction…' : '🇫🇷 Traduire pour moi' + (TR_LANGUES[lg] ? ' (mail en ' + TR_LANGUES[lg] + ')' : '') + ' · rien n’est envoyé', busy) + '</div>';
  }
  function trValeur(id) { var el = S.root && S.root.querySelector('#' + id); return el ? el.value : null; }
  function trRepeindre() {
    if (!S.root) return;
    Array.prototype.forEach.call(S.root.querySelectorAll('[data-trk]'), function (el) { el.innerHTML = trInnerLu(el.getAttribute('data-trk')); });
    Array.prototype.forEach.call(S.root.querySelectorAll('[data-trb]'), function (el) {
      var c = trValeur(el.getAttribute('data-trb')), s = trValeur(el.getAttribute('data-trs'));
      if (c !== null) el.innerHTML = trInnerBr(el.getAttribute('data-trb'), s || '', c);
    });
  }
  // Après chaque affichage d'un document : va chercher en une fois les traductions déjà faites des textes visibles.
  function trCharger() {
    if (!S.root) return;
    var R = TR(), cles = [];
    Array.prototype.forEach.call(S.root.querySelectorAll('[data-trk]'), function (el) { cles.push(el.getAttribute('data-trk')); });
    Array.prototype.forEach.call(S.root.querySelectorAll('[data-trb]'), function (el) {
      var c = trValeur(el.getAttribute('data-trb')), s = trValeur(el.getAttribute('data-trs')), t = trBrTexte(s || '', c || '');
      if (t) { var k = trCle(t); R.txt[k] = t; cles.push(k); }
    });
    cles = cles.filter(function (k, i) { return cles.indexOf(k) === i && !R.ask[k] && !(k in R.e) && trLangue(R.txt[k] || '') !== 'fr'; });
    if (!cles.length) return;
    cles.forEach(function (k) { R.ask[k] = 1; });
    PHL.supa(TR_FN, { action: 'traductions', cles: cles.slice(0, 80) }).then(function (r) {
      if (!r || !r.ok) { cles.forEach(function (k) { delete R.ask[k]; }); return; }
      var vu = false; Object.keys(r.traductions || {}).forEach(function (k) { R.e[k] = r.traductions[k]; vu = true; });
      if (vu) trRepeindre();
    });
  }
  function trTraduire(k) {
    var R = TR(), t = R.txt[k]; if (!t || R.busy[k]) return;
    R.busy[k] = 1; trRepeindre();
    PHL.supa(TR_FN, { action: 'traduire', texte: t }).then(function (r) {
      delete R.busy[k];
      if (!r || !r.ok) { toast('⚠️ Traduction impossible : ' + ((r && r.why) || 'réessayez'), true); trRepeindre(); return; }
      R.e[k] = { t: r.t, src: r.src, fr: r.fr }; delete R.vue[k];
      if (r.fr) toast('Ce texte est déjà en français.');
      trRepeindre();
    });
  }
  var trMinuterie = null;
  function trSaisie(t) {
    if (!t || !t.id || !S.root || !S.root.querySelector('[data-trb="' + t.id + '"],[data-trs="' + t.id + '"]')) return;
    clearTimeout(trMinuterie); trMinuterie = setTimeout(trRepeindre, 350);
  }
  function docProspect(x) {
    var c = campagne(x.campagne_id), busy = !!S.busy.mk, t = PST[x.statut] || ['•', x.statut];
    var ed = (S.pEdit && S.pEdit[x.prospect_id]) || { sujet: x.mail_sujet || '', corps: x.mail_corps || '', email: x.email || '' };
    var h = '<div class="dtop"><span class="em">🎯</span><div><div class="nm">' + esc(x.entreprise) + '</div><div class="st">' + t[0] + ' ' + esc(t[1]) + (c ? ' · ' + esc(c.nom) : '') + '</div></div><span class="x" data-act="close-doc">✕</span></div>';
    h += '<div class="paper"><div class="kick">Prospect · ' + esc([x.secteur, x.pays].filter(Boolean).join(' · ')) + '</div>' +
      '<div class="meta">' + (x.site ? '🌐 <a href="' + esc(/^https?:/.test(x.site) ? x.site : 'https://' + x.site) + '" target="_blank" rel="noopener" data-stop="1">' + esc(x.site) + '</a><br>' : '') +
      '👤 ' + esc([x.contact_nom, x.contact_role].filter(Boolean).join(', ') || 'contact à préciser') + '<br>' +
      '✉️ ' + (x.email ? esc(x.email) + (x.source_email ? ' · <a href="' + url(x.source_email) + '" target="_blank" rel="noopener" data-stop="1">où elle est publiée</a>' : '') : 'aucune adresse publiée trouvée : saisissez-en une si vous la connaissez') + '</div>' +
      (x.pourquoi ? '<div style="border-left:3px solid #d8cfbd;padding:6px 12px;margin:10px 0 14px"><b>Pourquoi maintenant :</b> ' + esc(x.pourquoi) + '</div>' : '');
    if (x.envoye_le) h += '<p class="muted">Premier mail envoyé ' + esc(when(x.envoye_le)) + (x.relance_le ? ' · relancé ' + esc(when(x.relance_le)) : '') + '.</p>';
    if (x.statut === 'refus') return h + '<div class="lead">⛔ Ce prospect ne sera plus contacté.</div></div>';
    if (!D().me.chef) return h + (x.mail_corps ? '<label>Mail</label><div><b>' + esc(x.mail_sujet) + '</b></div>' + trLu(x.mail_corps, 'style="white-space:pre-wrap"') : '') + lectureSeule('') + '</div>';
    var fini = x.statut === 'client' || x.statut === 'relance' || x.statut === 'repondu';
    var relance = x.statut === 'contacte';
    if (!fini) {
      h += '<label>Consigne pour Julien (facultatif)</label><input class="pin" id="wl-p-consigne" placeholder="ex. insister sur la vidéo, mentionner leur levée de fonds, ton plus formel…">' +
        '<div class="acts"><button data-act="p-rediger" data-id="' + esc(x.prospect_id) + '"' + (busy ? ' disabled' : '') + '>🤖 ' + (relance ? 'Rédiger la relance' : ed.corps ? 'Autre proposition' : 'Rédiger le mail') + '</button></div>' +
        '<label>Adresse</label><input class="pin" id="wl-p-email" value="' + esc(ed.email) + '" inputmode="email" autocomplete="off">' +
        '<label>Objet</label><input class="pin sub" id="wl-p-sujet" value="' + esc(ed.sujet) + '">' +
        '<label>Message</label><textarea class="pin big" id="wl-p-corps" placeholder="Demandez une proposition à Julien ou écrivez le mail.">' + esc(ed.corps) + '</textarea>' + trBr('wl-p-sujet', 'wl-p-corps', ed.sujet, ed.corps) +
        '<div class="acts"><button class="go" data-act="p-envoyer" data-id="' + esc(x.prospect_id) + '"' + (busy ? ' disabled' : '') + '>✅ Valider et envoyer' + (relance ? ' la relance' : '') + '</button>' +
        '<button data-act="p-garder" data-id="' + esc(x.prospect_id) + '">💾 Garder</button></div>';
    } else if (x.mail_corps) h += '<label>Dernier mail</label><div><b>' + esc(x.mail_sujet) + '</b></div>' + trLu(x.mail_corps, 'style="white-space:pre-wrap"');
    h += '<div class="acts">' + (x.statut !== 'client' ? '<button data-act="p-statut" data-st="client" data-id="' + esc(x.prospect_id) + '">🤝 Devenu client</button>' : '') +
      (x.statut === 'contacte' || x.statut === 'relance' ? '<button data-act="p-statut" data-st="repondu" data-id="' + esc(x.prospect_id) + '">💬 A répondu</button>' : '') +
      '<button class="red" data-act="p-stop" data-id="' + esc(x.prospect_id) + '">⛔ Ne plus contacter</button></div>' +
      '<p class="lead">Le mail part de redaction@posthumain.com, signé Julien, avec la ligne « répondez STOP ». Les réponses arrivent dans ce bureau et ce prospect passe tout seul en « a répondu ».</p>';
    var hi = (x.historique || []).slice().reverse().slice(0, 8);
    if (hi.length) h += '<label>Historique</label><div class="muted">' + hi.map(function (e) { return esc(when(e.t)) + ' — ' + histTxt(e.e); }).join('<br>') + '</div>';
    return h + '</div>';
  }
  // Consigne ajoutée pour Julien quand on répond à une personne en copie (28/10/2026).
  function mDestConsigne(m) {
    var a = m && S.mDest && S.mDest[m.mail_id], c = a ? ccListe(m.copies).filter(function (x) { return x.email === a; })[0] : null;
    return c ? 'Réponds à ' + ccNom(c) + ' (' + c.email + '), que ' + (m.de_nom || m.de_email) + ' a mis(e) en copie de son mail ; ' + (m.de_nom || m.de_email) + ' restera en copie. ' : '';
  }
  function docMail(m) {
    var bk = bureauDe(m.boite) || 'mk', J = JULIEN[bk], bxm = boiteLab(m.boite), adrM = bxm ? bxm.adresse : J.adr;
    var ed = (S.mEdit && S.mEdit[m.mail_id]) || { sujet: m.brouillon_sujet || ('Re: ' + (m.sujet || '')), corps: m.brouillon_corps || '' };
    var fait = m.statut === 'répondu', busy = !!S.busy[bk];
    var h = '<div class="dtop"><span class="em">' + J.emoji + '</span><div><div class="nm">' + esc(m.sujet || '(sans objet)') + '</div><div class="st">' + esc(J.nom) + ' · ' + esc(adrM) + ' · reçu ' + esc(when(m.recu_le)) + '</div></div><span class="x" data-act="close-doc">✕</span></div>';
    h += '<div class="paper"><div class="kick">' + (m.categorie === 'demande' ? 'Demande' : 'À vérifier') + ' · ' + esc(m.motif || '') + '</div>' +
      '<div class="meta">De : <b>' + esc(m.de_nom) + '</b> &lt;' + esc(m.de_email) + '&gt;' + (m.abonne === 'oui' ? ' <span class="tag g">abonné payant</span>' : m.abonne === 'gratuit' ? ' <span class="tag">membre gratuit</span>' : '') + '</div>' +
      ccBarre(m.copies, 'm:' + m.mail_id, 'mcc-choisir', 'mcc-repondre', m.de_nom || m.de_email, !fait && D().me.chef) +
      (m.texte ? trLu(m.texte, 'style="white-space:pre-wrap;border-left:3px solid #d8cfbd;padding:6px 12px;margin:10px 0 18px;max-height:340px;overflow:auto"') : '<div style="border-left:3px solid #d8cfbd;padding:6px 12px;margin:10px 0 18px">(message vide)</div>') + piecesHTML(m.pieces) +
      (m.membre_id ? '<div class="acts" style="margin-top:0"><a class="btn" href="https://the-last-journal.ghost.io/ghost/#/members/' + esc(m.membre_id) + '" target="_blank" rel="noopener" data-stop="1" style="text-decoration:none">👤 Ouvrir le membre dans Ghost</a></div>' : '<p class="muted" style="margin:0 0 12px">Aucun compte Posthumain à cette adresse.</p>');
    if (fait) return h + '<div class="lead">✅ Réponse envoyée ' + esc(when(m.envoye_le)) + '.</div><label>Objet</label><div>' + esc(m.brouillon_sujet) + '</div><label>Message</label>' + trLu(m.brouillon_corps, 'style="white-space:pre-wrap"') + '</div>';
    if (!D().me.chef) return h + lectureSeule('') + '</div>';
    var mDa = S.mDest && S.mDest[m.mail_id], mCc = mDa ? ccListe(m.copies).filter(function (c) { return c.email === mDa; })[0] : null;
    if (mCc) h += '<div class="cc-dest">Réponse à : <b>' + esc(ccNom(mCc)) + '</b> &lt;' + esc(mCc.email) + '&gt; · en copie : <b>' + esc(m.de_nom || m.de_email) + '</b><div class="acts"><button type="button" data-act="mcc-annuler" data-id="' + esc(m.mail_id) + '">Répondre plutôt à ' + esc(m.de_nom || m.de_email) + '</button></div></div>';
    h += '<label>Consigne pour Julien (facultatif)</label><input class="pin" id="wl-m-consigne" placeholder="ex. proposer de résilier pour lui, ton plus chaleureux…">' +
      '<div class="acts"><button data-act="m-propose" data-id="' + esc(m.mail_id) + '"' + (busy ? ' disabled' : '') + '>🤖 ' + (ed.corps ? 'Autre proposition' : 'Proposer une réponse') + '</button></div>' +
      '<label>Objet</label><input class="pin sub" id="wl-m-sujet" value="' + esc(ed.sujet) + '">' +
      '<label>Réponse</label><textarea class="pin big" id="wl-m-corps" placeholder="Écrivez la réponse ou demandez une proposition à Julien.">' + esc(ed.corps) + '</textarea>' + trBr('wl-m-sujet', 'wl-m-corps', ed.sujet, ed.corps) + pjWidget('m:' + m.mail_id) +
      '<div class="acts"><button class="go" data-act="m-send" data-id="' + esc(m.mail_id) + '"' + (busy ? ' disabled' : '') + '>✅ Valider et envoyer</button>' +
      '<button data-act="m-save" data-id="' + esc(m.mail_id) + '">💾 Garder</button>' +
      (m.categorie !== 'demande' ? '<button data-act="m-demande" data-id="' + esc(m.mail_id) + '">📩 C’est une vraie demande</button>' : '') +
      '<button class="red" data-act="m-archive" data-id="' + esc(m.mail_id) + '">🗄️ Archiver</button></div>' +
      '<p class="lead">La réponse part de ' + esc(bxm && bxm.nom_affiche ? bxm.nom_affiche + ' <' + adrM + '>' : adrM) + ', seulement quand vous cliquez sur « Valider et envoyer ».</p></div>';
    return h;
  }
  function artBox() {
    var a = art(S.art);
    return a ? '<div class="box"><div class="muted">Article en cours</div><b>' + esc(a.titre) + '</b><div class="row" style="margin-top:8px"><button class="btn small" data-act="articles">Changer</button><a class="btn small" href="' + esc(a.editeur) + '" target="_blank" rel="noopener">Ouvrir dans Ghost</a></div></div>'
      : '<div class="box warn">Choisissez d’abord l’article sur lequel vous travaillez.<div style="margin-top:8px"><button class="btn amber" data-act="articles">📰 Choisir un article</button></div></div>';
  }
  function contactForm(prefix, c) {
    c = c || {};
    return '<div class="two"><div><label class="f">Nom</label><input class="in" data-' + prefix + '="nom" value="' + esc(c.nom) + '" autocomplete="off"></div>' +
      '<div><label class="f">Adresse e-mail</label><input class="in" type="email" data-' + prefix + '="email" value="' + esc(c.email) + '" autocomplete="off" inputmode="email"></div></div>' +
      '<div class="two"><div><label class="f">Fonction</label><input class="in" data-' + prefix + '="role" value="' + esc(c.role) + '"></div>' +
      '<div><label class="f">Institution</label><input class="in" data-' + prefix + '="institution" value="' + esc(c.institution) + '"></div></div>' +
      '<label class="f">Langue du mail</label><select class="in" data-' + prefix + '="langue"><option value="fr"' + (c.langue !== 'en' ? ' selected' : '') + '>Français</option><option value="en"' + (c.langue === 'en' ? ' selected' : '') + '>Anglais</option></select>';
  }
  function panelAssistant() {
    var p = P('assistant'), o = stOf(p), h = head('🧠', 'L’Assistant', '<span class="led ' + o.s + '"></span>' + esc(o.why));
    h += '<div class="pb"><p class="muted">Il lit l’article en cours, vous propose qui interroger et quelles questions poser. Vous gardez, faites reformuler ou retirez chaque question, puis il passe le tout à la Secrétaire.</p>' + artBox();
    if (!S.art) return h + '</div>';
    var busy = !!S.busy.assistant;
    var deja = D().fiches.filter(function (f) { return f.article_id === S.art; });
    if (deja.length) h += '<div class="box" style="border-color:rgba(255,190,90,.45)"><b>Déjà lancé pour cet article : ' + deja.length + ' demande' + pl(deja.length) + '</b> (' + origines(deja) + ')<div style="margin:6px 0">' + avancement(deja) + '</div><div class="muted">' + esc(deja.map(function (f) { return f.contact.nom + ' (' + qui(f) + ')'; }).join(' · ')) + '</div>' +
      '<div class="row" style="margin-top:8px"><button class="btn small" data-act="dossier" data-id="' + esc(S.art) + '">🗂️ Voir le dossier</button></div><p class="muted" style="margin:8px 0 0">Vous pouvez quand même ajouter une personne ci-dessous.</p></div>';
    h += '<h3>1 · Qui interroger ?</h3>';
    if (S.contact) h += dejaHTML(dejaContacte(S.contact.email), true) + '<div class="box">' + contactForm('c', S.contact) + '<div class="row" style="margin-top:10px"><button class="btn small" data-act="contact-clear">Changer de personne</button></div></div>';
    else h += '<div class="row"><button class="btn" data-act="find-contacts"' + (busy ? ' disabled' : '') + '>🔎 Trouver les chercheurs de l’article</button><button class="btn small" data-act="contact-new">＋ Saisir un contact</button></div><p class="muted">La recherche prend une trentaine de secondes : l’Assistant vérifie sur le web qui a mené les travaux cités, et ne donne une adresse que si elle est publiée officiellement.</p>';
    if (S.contacts && S.contacts.length && !S.contact) {
      h += S.contacts.map(function (c, i) {
        return '<div class="ct"><b>' + nomLien(c.nom, c.profil_url, c.institution) + '</b> <span class="tag">' + esc(c.langue === 'en' ? 'anglais' : 'français') + '</span><div class="w">' + esc([c.role, c.institution].filter(Boolean).join(', ')) + '</div>' +
          '<div class="w">' + esc(c.pourquoi || '') + '</div>' +
          '<div class="w">' + (c.email ? '✉️ ' + esc(c.email) + sourceAdresse(c.source_email) : '✉️ adresse non publiée · ' + esc(c.ou_trouver || '')) + '</div>' +
          (function (dj) { return dj.length ? '<div class="w" style="color:#ffd27a">⚠️ Déjà contacté ' + (dj[0].envoye_le ? 'le ' + esc(day(dj[0].envoye_le)) : '(mail non envoyé)') + ' pour « ' + esc(dj[0].article_titre || 'sans article') + ' »' + (dj.length > 1 ? ' et ' + (dj.length - 1) + ' autre' + pl(dj.length - 1) : '') + '</div>' : ''; })(dejaContacte(c.email)) +
          '<div class="row" style="margin-top:8px"><button class="btn small go" data-act="contact-pick" data-i="' + i + '">Choisir</button></div></div>';
      }).join('');
    }
    h += '<h3>2 · Les questions</h3><label class="f">Angle ou ce que vous voulez obtenir (facultatif)</label><input class="in" data-s="angle" value="' + esc(S.angle) + '" placeholder="ex. ce que ça change concrètement pour les patients">' +
      '<div class="row" style="margin-top:10px"><button class="btn" data-act="propose-q"' + (busy ? ' disabled' : '') + '>💡 Proposer des questions</button><button class="btn small" data-act="q-add">＋ Ma question</button></div>';
    h += '<div style="margin-top:10px">' + S.qs.map(function (q, i) {
      var r = S.reformule === i;
      return '<div class="q' + (q.garde ? ' keep' : '') + '"><textarea class="in" data-qi="' + i + '" rows="2">' + esc(q.q) + '</textarea>' + (q.pourquoi ? '<div class="why">' + esc(q.pourquoi) + '</div>' : '') +
        '<div class="row"><button class="btn small ' + (q.garde ? 'go' : '') + '" data-act="q-keep" data-i="' + i + '">' + (q.garde ? '✓ Gardée' : 'Garder') + '</button>' +
        '<button class="btn small" data-act="q-ref" data-i="' + i + '"' + (busy ? ' disabled' : '') + '>↻ Reformuler</button><button class="btn small red" data-act="q-del" data-i="' + i + '">✕</button></div>' +
        (r ? '<div style="margin-top:8px"><input class="in" id="wl-ref" placeholder="Comment ? (ex. plus simple, plus concret, en anglais…)"><div class="row" style="margin-top:6px"><button class="btn small go" data-act="q-ref-go" data-i="' + i + '">Reformuler</button><button class="btn small" data-act="q-ref-x">Annuler</button></div></div>' : '') + '</div>';
    }).join('') + '</div>';
    var kept = S.qs.filter(function (q) { return q.garde && String(q.q).trim(); }).length;
    var ok = S.contact && String(S.contact.nom || '').trim() && kept;
    h += '<h3>3 · Passer à la Secrétaire</h3><label class="f">Échéance à indiquer (facultatif)</label><input class="in" data-s="echeance" value="' + esc(S.echeance) + '" placeholder="ex. avant jeudi 18 h">' +
      '<label class="f">Un mot pour la Secrétaire (facultatif)</label><input class="in" data-s="consigneSec" value="' + esc(S.consigneSec) + '" placeholder="ex. rappeler qu’on a déjà cité son étude">' +
      '<div style="margin-top:12px">' + pubWrap('sec', '<button class="btn go" data-act="to-secretaire"' + (ok && !S.busy.secretaire ? '' : ' disabled') + '>📮 Envoyer à la Secrétaire (' + kept + ' question' + pl(kept) + ')</button>') + '</div>' +
      (ok ? '' : '<p class="muted">Il faut un contact (au moins son nom) et au moins une question gardée.</p>') + '<p class="muted">La Secrétaire rédige le mail ; il ne partira qu’après votre relecture et votre clic sur « Valider et envoyer ».</p></div>';
    return h;
  }
  function panelSecretaire() {
    var p = P('secretaire'), o = stOf(p), me = D().me;
    var h = head('📮', 'La Secrétaire', '<span class="led ' + o.s + '"></span>' + esc(o.why));
    h += '<div class="pb"><p class="muted">Elle rédige vos mails, vous les fait relire, puis les envoie depuis votre adresse Posthumain. Rien ne part sans votre validation.</p>';
    if (!me.branchee) h += '<div class="box warn">Votre boîte mail n’est pas encore branchée au Writinglab : vous pouvez préparer et relire vos mails, l’envoi sera possible dès qu’elle le sera.</div>';
    var v = by('brouillon'), actifs = vues().filter(function (f) { return f.statut !== 'inséré'; }), ds = dossiers(actifs), rp = relancesPretes();
    if (rp.length) h += '<h3>⏰ Relances prêtes (' + rp.length + ')</h3><p class="muted">Ces chercheurs n’ont pas répondu : une relance est prête, dans le même fil que le premier mail. Ouvrez la fiche pour la relire et l’envoyer.</p><div class="dos">' + rp.map(function (f) { return dcard(f, '<div class="su">envoyé ' + esc(when(f.envoye_le)) + '</div>'); }).join('') + '</div>';
    S.dosOuvert = S.dosOuvert || {};
    h += '<h3>Dossiers en cours (' + ds.length + ') · ' + v.length + ' mail' + pl(v.length) + ' à valider</h3>' + porteeHTML() +
      (ds.length > 1 ? '<div class="row" style="gap:6px;margin:-4px 0 8px"><span class="chip" data-act="dos-tout" data-id="1">▾ Tout déplier</span><span class="chip" data-act="dos-tout" data-id="0">▸ Tout replier</span></div>' : '') +
      (ds.map(function (d) {
        var k = d.id || 'sans', nb = d.fiches.filter(function (f) { return f.statut === 'brouillon'; }).length;
        var ouvert = S.dosFocus ? S.dosFocus === k : (k in S.dosOuvert ? S.dosOuvert[k] : nb > 0);
        var tri = d.fiches.slice().sort(function (a, b) { return (a.statut === 'brouillon' ? 0 : 1) - (b.statut === 'brouillon' ? 0 : 1); });
        return '<div class="dossier' + (ouvert ? ' open' : '') + (S.dosFocus === k ? ' flash' : '') + '" id="sdos-' + esc(k) + '"><div class="dh" data-act="dos-toggle" data-id="' + esc(k) + '"><b>' + (ouvert ? '▾' : '▸') + ' 📰 ' + esc(d.titre) + '</b>' + avancement(d.fiches) + '</div>' +
          (ouvert ? '<div class="dos">' + tri.map(function (f) { return dcard(f, f.statut === 'brouillon' ? '<div class="su">✉️ ' + esc(f.mail_sujet) + '</div>' : ''); }).join('') + '</div>' + (d.id && art(d.id) ? '<div class="row" style="margin-top:6px"><button class="btn small" data-act="pick-art" data-id="' + esc(d.id) + '">📰 En faire l’article en cours</button></div>' : '') : '') + '</div>';
      }).join('') || '<div class="muted">Aucun dossier en cours.</div>');
    h += '<h3>Écrire à quelqu’un</h3><p class="muted">Pour une demande directe (sans passer par l’Assistant) : dites ce que vous voulez, elle rédige.</p>' + contactForm('l', S.libre) + '<div id="wl-deja-l">' + dejaHTML(dejaContacte(S.libre && S.libre.email), true) + '</div>' +
      '<label class="f">Ce que vous voulez lui dire ou lui demander</label><textarea class="in" data-l="consigne" rows="4" placeholder="ex. lui demander s’il accepterait un appel de 15 minutes cette semaine sur son étude">' + esc(S.libre.consigne) + '</textarea>' +
      '<label class="f">Échéance (facultatif)</label><input class="in" data-l="echeance" value="' + esc(S.libre.echeance) + '">' +
      '<label class="muted" style="display:flex;gap:6px;align-items:center;margin-top:10px"><input type="checkbox" id="wl-libre-art"' + (S.art ? ' checked' : ' disabled') + '> lier à l’article en cours</label>' +
      '<div style="margin-top:12px">' + pubWrap('libre', '<button class="btn go" data-act="libre"' + (S.busy.secretaire ? ' disabled' : '') + '>✍️ Rédiger le mail</button>') + '</div></div>';
    return h;
  }
  function panelCourrier() {
    var p = P('courrier'), o = stOf(p);
    var h = head('📬', 'Le Courrier', '<span class="led ' + o.s + '"></span>' + esc(o.why));
    h += '<div class="pb"><p class="muted">Il surveille les quatre boîtes en continu et range chaque réponse dans la bonne fiche dès qu’elle arrive. Il repère aussi les adresses refusées.</p><button class="btn" data-act="relever">↻ Actualiser</button>' +
      '<div class="qbox"><input class="in" id="wl-qc" type="search" value="' + esc(S.qCour || '') + '" placeholder="Chercher un chercheur, une institution, un article…" autocomplete="off" enterkeyhint="search"></div>';
    return h + '<div id="wl-cour-res">' + courrierRes() + '</div></div>';
  }
  function courrierRes() {
    var l = vues().filter(function (f) { return cherche(f, S.qCour); }), st = function (x) { return l.filter(function (f) { return f.statut === x; }); };
    var r = st('a répondu'), e = st('envoyé'), c = st('inséré'), rb = l.filter(estRebond), h = '';
    if (String(S.qCour || '').trim()) h += '<p class="muted">' + l.length + ' fiche' + pl(l.length) + ' trouvée' + pl(l.length) + '</p>';
    h += '<h3>Réponses à traiter (' + r.length + ')</h3><div class="dos">' + (r.map(function (f) { return dcard(f, '<div class="su">reçue ' + esc(when(f.reponse_le)) + '</div>'); }).join('') || '<div class="muted">Pas de nouvelle réponse.</div>') + '</div>';
    if (rb.length) h += '<h3>✉️ Adresses invalides (' + rb.length + ')</h3><div class="dos">' + rb.map(function (f) { return dcard(f, '<div class="su">' + esc(f.rebond_motif || 'mail refusé par le serveur du destinataire') + (f.rebond_le ? ' · ' + esc(when(f.rebond_le)) : '') + '</div>'); }).join('') + '</div>';
    h += '<h3>En attente de réponse (' + e.length + ')</h3><div class="dos">' + (e.map(function (f) { return dcard(f, '<div class="su">' + esc(envoiTxt(f)) + (relancable(f) && !relancePrete(f) ? ' · <b>relance possible</b>' : '') + '</div>'); }).join('') || '<div class="muted">Rien en attente.</div>') + '</div>';
    if (c.length) h += '<h3>Déjà cités (' + c.length + ')</h3><div class="dos">' + c.slice(0, 8).map(function (f) { return dcard(f); }).join('') + '</div>';
    return h;
  }
  // ================= Salle des décisions (Radar, Marbre de l'Usine, Votes) — fonction Supabase wl-radar, zéro exécution n8n =================
  var RADAR_FN = 'https://jfmzhndapfmvdhphuwfm.supabase.co/functions/v1/wl-radar';
  function radarApi(body) {
    var a = body && body.action, k = ['approuver', 'ecarter_brouillon', 'lancer_usine', 'publier_maintenant', 'fini', 'reprendre'].indexOf(a) >= 0 ? ['usine'] : ['ecarter', 'remettre'].indexOf(a) >= 0 ? ['radar', 'vote'] : ['choisir', 'decocher', 'ordre', 'imposer', 'relancer_radar'].indexOf(a) >= 0 ? ['radar'] : [];
    return actif(k, supa(RADAR_FN, body));
  }
  // Câbles du plan : une action en cours (le temps de l'appel) allume le fil correspondant, puis il s'éteint.
  function actif(cles, p) {
    if (!cles.length) return p;
    S.actif = S.actif || {}; cles.forEach(function (k) { S.actif[k] = (S.actif[k] || 0) + 1; }); paintFloor();
    var fin = function () { cles.forEach(function (k) { S.actif[k] = Math.max(0, (S.actif[k] || 0) - 1); }); paintFloor(); };
    return p.then(function (r) { fin(); return r; }, function (e) { fin(); throw e; });
  }
  var RD_TYPES = [['', 'type noté'], ['actu', 'Actu'], ['actu-premium', 'Actu-premium'], ['premium', 'Enquête premium']];
  function rdType(x) { return x.type === 'premium' ? ['💎', 'Enquête premium', 'b'] : x.actu_premium ? ['🔐', 'Actu-premium', 'a'] : ['📰', 'Actu', 'g']; }
  function chargerRadar() {
    if (S.radarLd) return S.radarLd;
    S.radarLd = radarApi({ action: 'radar' }).then(function (r) { S.radarLd = null; S.radar = r || { ok: false, why: 'réponse vide' }; if (S.panel === 'radar') paintPanel(); paintFloor(); }, function () { S.radarLd = null; });
    return S.radarLd;
  }
  function chargerMarbre() {
    if (S.marbreLd) return S.marbreLd;
    S.marbreLd = radarApi({ action: 'marbre' }).then(function (r) { S.marbreLd = null; S.marbre = r || { ok: false, why: 'réponse vide' }; if (S.panel === 'marbre') paintPanel(); paintFloor(); if (S.tab === 'articles') render(); }, function () { S.marbreLd = null; });
    return S.marbreLd;
  }
  // ---- 23/10/2026 : ce que l'Usine disait seulement sur Telegram, recopié dans le lab (wl-radar, table usine_evenements). Telegram reste. ----
  function chargerAlertes() {
    if (!D().me.chef) return null;
    if (S.alLd) return S.alLd;
    S.alLd = radarApi({ action: 'alertes' }).then(function (r) { S.alLd = null; if (r && r.ok) S.alertes = r; if (S.panel === 'radar' || S.panel === 'parametres') paintPanel(); paintFloor(); }, function () { S.alLd = null; });
    return S.alLd;
  }
  // Journal du soir et envois spéciaux (Best-of, Grand Format) : lus à l'ouverture du Marbre.
  function chargerJournal() {
    if (S.jrLd) return S.jrLd;
    S.jrLd = Promise.all([radarApi({ action: 'journal' }), radarApi({ action: 'speciaux' })]).then(function (r) {
      S.jrLd = null; S.journal = r[0] && r[0].ok ? r[0].journal || [] : (S.journal || []); S.speciaux = r[1] && r[1].ok ? r[1].speciaux || [] : (S.speciaux || []); if (S.panel === 'marbre') paintPanel(); else if (S.panel === 'mk') mlCartes();
    }, function () { S.jrLd = null; });
    return S.jrLd;
  }
  function alDate(iso) { try { return new Date(iso).toLocaleString('fr-FR', { timeZone: 'Europe/Zurich', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return String(iso || ''); } }
  // Tag interne « #fini » (prêt à relire) : la liste vient du Marbre (wl-radar) ; une journaliste auteure sans #fini = « en cours chez elle ».
  function finiDe(id) { return ((S.marbre || {}).finis || []).some(function (x) { return x.id === id; }); }
  function chezDe(a) { var eq = (D().equipe || []).filter(function (w) { return w.role !== 'chef' && w.actif !== false && (a.auteurs || []).indexOf(w.nom) >= 0; }); return eq.length ? eq[0].nom : ''; }
  function mbEnCours(x) { var p = x.post || {}; return !!p.chez && !p.fini; }
  function mbFinisHorsUsine() { var M = S.marbre || {}, us = {}; (M.brouillons || []).forEach(function (x) { if (x.ghost_id) us[x.ghost_id] = 1; }); return (M.finis || []).filter(function (x) { return !us[x.id]; }); }
  function finiBtn(id, fini) { return fini ? '<button class="btn small" data-act="fini-reprendre" data-id="' + esc(id) + '" title="Retirer « #fini » : vous continuez à travailler dessus">↩️ Reprendre</button>' : '<button class="btn small go" data-act="fini" data-id="' + esc(id) + '" title="Pose le tag interne #fini dans Ghost : le rédacteur en chef est prévenu">✅ J’ai fini — prêt à relire</button>'; }
  function finiTag(a) {
    if (a.statut === 'published') return '';
    if (finiDe(a.id)) return '<span class="tag a">✅ prêt à relire</span>';
    var c = chezDe(a); return c ? '<span class="tag">✏️ en cours chez ' + esc(c.split(' ')[0]) + '</span>' : '';
  }
  // Onglet ⚠️ Alertes du Radar (rédacteur en chef ; le serveur refuse les autres).
  function alertesHTML() {
    var A = S.alertes;
    if (!A) { chargerAlertes(); return '<p class="muted">Lecture des alertes de l’Usine…</p>'; }
    var l = (A.alertes || []).map(function (x) { return { id: String(x.id), at: x.at, titre: x.titre, texte: x.texte, lu: x.lu, test: x.test, genre: x.genre }; })
      .concat((A.pannes || []).map(function (x) { return { id: 'p', at: x.at, titre: 'Panne d’un workflow : ' + x.cle + (x.nombre > 1 ? ' (×' + x.nombre + ')' : ''), texte: x.texte, lu: x.lu, genre: 'panne' }; }))
      .sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
    var nl = A.non_lues || 0;
    var h = '<div class="row" style="gap:8px;flex-wrap:wrap;margin:2px 0 6px"><button class="btn small" data-act="al-refresh">🔄 Actualiser</button>' + (nl ? '<button class="btn small" data-act="al-tout">✓ Tout marquer lu</button>' : '') + '<span class="cz-s" style="align-self:center">' + (nl ? nl + ' non lue' + pl(nl) : 'tout est lu') + '</span></div>' +
      '<p class="cz-s">Ce que l’Usine signalait seulement sur Telegram : aucun candidat, aucun sujet de fond valide, sujets écartés par l’anti-doublon, rédaction échouée, graphiques indisponibles, crédits OpenAI épuisés, brief non envoyé, pannes de workflow. Telegram continue de les recevoir.</p>';
    if (!l.length) return h + '<p class="muted">Aucune alerte.</p>';
    return h + l.map(function (x) {
      var ic = x.genre === 'echec' ? '⚠️' : x.genre === 'panne' ? '🛑' : '🚨';
      return '<div class="cz-l al-c' + (x.lu ? ' al-lu' : '') + '"><div class="rd-h"><div style="flex:1"><div class="rd-t">' + (x.lu ? '' : '<span class="al-pt" aria-label="non lue"></span>') + ic + ' ' + esc(x.titre || 'Alerte') + '</div>' +
        '<div class="cz-s">' + esc(alDate(x.at)) + (x.test ? ' · <span class="tag">essai</span>' : '') + (x.lu ? ' · lu' : ' · <b>non lu</b>') + '</div></div>' +
        (x.lu ? '' : '<button class="btn small" data-act="al-lu" data-id="' + esc(x.id) + '"' + (x.id === 'p' ? ' title="Marque lues toutes les pannes signalées jusqu’ici"' : '') + '>✓ Marquer lu</button>') + '</div>' +
        (x.texte && x.texte !== x.titre ? '<div class="rd-a" style="white-space:pre-wrap">' + esc(x.texte) + '</div>' : '') + '</div>';
    }).join('');
  }
  // Marbre : journal du soir (miroir du résumé Telegram du batch) et envois spéciaux.
  function journalHTML() {
    var J = S.journal;
    if (!J) return '';
    var h = '<div class="cz-t">🌙 Journal du soir</div>';
    if (!J.length) return h + '<p class="muted">Rien depuis hier : le batch publie vers 18 h 30 (verrou à 21 h).</p>';
    return h + '<div class="cz-l">' + J.map(function (x) { return '<div class="jr-l"><span class="cz-s">' + esc(alDate(x.at)) + '</span>\n' + esc(x.texte || x.titre) + '</div>'; }).join('<hr style="border:0;border-top:1px solid rgba(255,255,255,.08);margin:8px 0">') + '</div>';
  }
  function specHTML(chef) {
    var L = S.speciaux;
    if (!L || !L.length) return '';
    return '<div class="cz-t">📬 Envois spéciaux</div>' + L.map(function (x) { return specCarte(x, chef); }).join('');
  }
  // Une carte d'envoi spécial (Marbre, et Best-of dans ✉️ Mails marketing). Best-of (02/11/2026) : état lu dans Ghost
  // (à valider / programmé / envoyé), Relire · Valider · Annuler ; validable aussi depuis le bouton Telegram.
  function specEtat(x) {
    var bo = x.type === 'bestof', gf = x.type === 'grandformat';
    if (bo && x.statut_ghost) {
      if (x.envoye) return '<span class="tag g">📨 envoyé ' + esc(alDate(x.envoye)) + '</span>';
      if (x.statut_ghost === 'scheduled') return '<span class="tag g">✅ validé · part ' + esc(alDate(x.programme)) + '</span>';
      if (x.statut_ghost === 'introuvable') return '<span class="tag r">post introuvable dans Ghost</span>';
      return x.annule ? '<span class="tag r">annulé · à revalider</span>' : '<span class="tag a">à valider</span>';
    }
    return x.annule ? '<span class="tag r">annulé · repassé en brouillon</span>' : x.valide ? '<span class="tag g">✅ validé · envoi programmé</span>' : bo ? '<span class="tag a">à valider</span>' : gf && x.programme ? '<span class="tag b">programmé ' + esc(alDate(x.programme)) + '</span>' : '';
  }
  function specCarte(x, chef) {
    var bo = x.type === 'bestof', gf = x.type === 'grandformat';
    var annulable = bo ? !!x.peut_annuler : gf && x.programme && !x.annule;
    return '<div class="cz-l"><div class="rd-t">' + (bo ? '📬 Best-of mensuel' : gf ? '📺 Grand Format du samedi' : '📬 Envoi spécial') + '</div><div class="cz-s">' + esc(alDate(x.at)) + ' ' + specEtat(x) + '</div>' +
      '<div class="rd-a" style="white-space:pre-wrap">' + esc(x.texte || x.titre) + '</div><div class="row" style="gap:6px;margin-top:8px;flex-wrap:wrap">' +
      (x.editeur ? '<a class="btn small" href="' + esc(x.editeur) + '" target="_blank" rel="noopener">✏️ Relire dans Ghost</a>' : '') +
      (chef && bo && x.peut_valider ? '<button class="btn small go" data-act="sp-valider" data-id="' + esc(String(x.id)) + '">✅ Valider</button>' : '') +
      (chef && annulable ? '<button class="btn small red" data-act="sp-annuler" data-id="' + esc(String(x.id)) + '">✖️ Annuler l’envoi</button>' : '') + '</div></div>';
  }
  // Tableau de bord : bilan des inscriptions newsletter (Meta + popup), envoyé chaque soir par le workflow des inscrits.
  function inscriptionsHTML() {
    var I = S.inscr;
    if (!I) { if (!S.inscrLd) { S.inscrLd = 1; radarApi({ action: 'inscriptions' }).then(function (r) { S.inscrLd = 0; S.inscr = r && r.ok ? r : { ok: false, why: (r && r.why) || 'indisponible' }; paintPanel(); }, function () { S.inscrLd = 0; }); } return '<div class="cz-t">📈 Inscriptions newsletter</div><p class="muted">Lecture du bilan…</p>'; }
    var l = I.inscriptions || [], h = '<div class="cz-t">📈 Inscriptions newsletter (Meta + popup)</div>';
    if (!I.ok) return h + '<p class="muted">' + esc(I.why || 'indisponible') + '</p>';
    if (!l.length) return h + '<p class="muted">Pas encore de bilan : il arrive chaque soir (aussi sur Telegram).</p>';
    return h + '<div class="cz-l"><div class="cz-s">' + esc(alDate(l[0].at)) + '</div><div class="jr-l">' + esc(l[0].texte || l[0].titre) + '</div></div>' +
      (l.length > 1 ? '<details class="cz-d"><summary>Bilans précédents (' + (l.length - 1) + ')</summary>' + l.slice(1).map(function (x) { return '<div class="jr-l" style="margin:8px 0"><span class="cz-s">' + esc(alDate(x.at)) + '</span>\n' + esc(x.texte || x.titre) + '</div>'; }).join('') + '</details>' : '');
  }
  function rdSecret(why) {
    var w = String(why || '');
    if (/Airtable/i.test(w) && /absent/i.test(w)) return '<div class="cz-l" style="border-color:rgba(255,176,32,.5)">🔑 <b>Il manque le jeton Airtable dans Supabase.</b><div class="cz-s">Ajoutez le secret <b>AIRTABLE_TOKEN</b> (jeton personnel Airtable avec accès à la base Radar de l’Usine) dans Supabase PosthumanOS → Edge Functions → Secrets. La Salle du Radar et le bouton Approuver marchent dès qu’il est enregistré.</div></div>';
    if (/Ghost/i.test(w) && /absent/i.test(w)) return '<div class="cz-l" style="border-color:rgba(255,176,32,.5)">🔑 <b>Il manque la clé Admin Ghost dans Supabase</b> (secret GHOST_ADMIN_API_KEY).</div>';
    return '<p class="muted">⚠️ ' + esc(w || 'Impossible de joindre le Radar.') + '</p>';
  }
  function rdCarte(x, n, chef, enFile) {
    var t = rdType(x), lien = x.url && /^https?:\/\//i.test(x.url) && !x.vote ? '<a href="' + esc(x.url) + '" target="_blank" rel="noopener">source</a>' : '';
    var h = '<div class="cz-l rd-c' + (x.vote ? ' rd-vote' : '') + '"><div class="rd-h">' + (n ? '<span class="rd-n">' + n + '</span>' : '') + '<div style="flex:1"><div class="rd-t">' + esc(x.titre || '(sans titre)') + '</div>' +
      '<div class="cz-s">' + (x.vote ? '<span class="tag g">🗳️ Choisi par le public</span> <span class="tag b">enquête supplémentaire</span> ' : '') + '<span class="tag ' + t[2] + '">' + t[0] + ' ' + t[1] + '</span>' + (x.format && x.format !== 'actu' ? ' <span class="tag">' + esc(String(x.format).toUpperCase()) + '</span>' : '') +
      (x.score ? ' · score <b>' + x.score + '</b>' : '') + (x.source === 'EVERGREEN' ? ' · 💎 sujet de fond' : '') + (x.manuel ? ' · 🔒 hors IA' : '') + (lien ? ' · ' + lien : '') + (x.choisir && !enFile && !x.vote ? ' · <span class="tag g">✓ en file</span>' : '') + '</div></div></div>';
    if (x.angle) h += '<div class="rd-a">' + esc(x.angle) + '</div>';
    if (chef) {
      if (x.vote) h += '<div class="row" style="gap:6px;margin-top:8px">' + (x.statut === 'skipped' ? '<span class="cz-s">Écarté : il ne sera pas écrit.</span><button class="btn small" data-act="rd-remettre" data-id="' + esc(x.id) + '">↩️ Le remettre</button>' : '<span class="cz-s">Sans action de votre part, l’Usine l’écrit en plus du sujet du jour.</span><button class="btn small" data-act="su-cible" data-id="' + esc(x.id) + '">🧠 Préparer titre et angle</button><button class="btn small red" data-act="rd-ecarter" data-id="' + esc(x.id) + '">✖️ Ne pas l’écrire</button>') + '</div>';
      else if (enFile) h += '<div class="row" style="gap:6px;margin-top:8px"><button class="btn small" data-act="rd-up" data-id="' + esc(x.id) + '" aria-label="Monter">▲</button><button class="btn small" data-act="rd-down" data-id="' + esc(x.id) + '" aria-label="Descendre">▼</button><button class="btn small" data-act="rd-retirer" data-id="' + esc(x.id) + '">Retirer de la file</button></div>';
      else if (!x.choisir) h += '<div class="row" style="gap:6px;margin-top:8px;flex-wrap:wrap"><select class="in" id="rd-t-' + esc(x.id) + '" style="width:auto;flex:0 0 auto">' + RD_TYPES.map(function (o) { return '<option value="' + o[0] + '">' + o[1] + '</option>'; }).join('') + '</select><button class="btn small go" data-act="rd-choisir" data-id="' + esc(x.id) + '">✍️ Écrire celui-ci</button><button class="btn small" data-act="su-cible" data-id="' + esc(x.id) + '">🧠 Retravailler avec l’assistant</button></div>';
    }
    return h + '</div>';
  }
  function panelRadar() {
    var R = S.radar, me = D().me, chef = !!me.chef;
    var h = head('📡', 'Le Radar', 'Sujets notés du jour · file de rédaction de l’Usine') + '<div class="pb">';
    h += '<div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:6px"><button class="btn small" data-act="rd-refresh">🔄 Actualiser</button>' + (chef ? '<button class="btn small" data-act="rd-relancer">📡 Relancer le Radar</button><button class="btn small go" data-act="rd-usine">🏭 Lancer l’Usine maintenant</button>' : '') + (R && R.at ? '<span class="cz-s" style="align-self:center">lu ' + esc(when(R.at)) + '</span>' : '') + '</div>';
    if (chef) {
      var nal = S.alertes ? S.alertes.non_lues || 0 : 0, tal = S.rdTab === 'alertes';
      h += '<div class="seg" style="margin:4px 0 8px"><button data-act="rd-tab" data-id="sujets" class="' + (tal ? '' : 'on') + '">📡 Sujets</button><button data-act="rd-tab" data-id="alertes" class="' + (tal ? 'on' : '') + '">⚠️ Alertes' + (nal ? '<span class="al-b">' + nal + '</span>' : '') + '</button></div>';
      if (tal) return h + alertesHTML() + '</div>';
    }
    if (!chef) h += '<p class="cz-s">Lecture seule : seul le rédacteur en chef choisit les sujets.</p>';
    if (!R) return h + '<p class="muted">Le Radar se met en route…</p></div>';
    if (!R.ok) return h + rdSecret(R.why) + '</div>';
    var vs = R.votes || [], fl = (R.file || []).filter(function (x) { return !x.vote; }), sj = R.sujets || [];
    if (vs.length) h += '<div class="cz-t">🗳️ Le sujet choisi par le public</div>' + vs.map(function (x) { return rdCarte(x, 0, chef, false); }).join('');
    h += '<div class="cz-t">📋 File de rédaction (' + fl.length + ')</div>' + (fl.length ? '<p class="cz-s">Le n°1 part au prochain passage de l’Usine (8 h 30 ou 12 h), le n°2 au suivant.</p>' + fl.map(function (x, i) { return rdCarte(x, i + 1, chef, true); }).join('') : '<p class="muted">File vide : sans choix, l’Usine prend le sujet le mieux noté du jour.</p>');
    var libres = sj.filter(function (x) { return !x.choisir; });
    h += '<div class="cz-t">📰 Sujets notés du jour (' + sj.length + ')</div>' + (libres.length ? libres.map(function (x, i) { return rdCarte(x, i + 1, chef, false); }).join('') : '<p class="muted">Aucun autre sujet en attente aujourd’hui.</p>');
    if (chef) h += suHTML();
    return h + '</div>';
  }

  // ================= 🧠 Proposer un sujet à l'Usine (24/10/2026) =================
  // Titre (+ angle, + lien) ; l'assistant propose jusqu'à 3 titres et 3 angles, avec une recherche web facultative (wl-radar « proposer ») ;
  // on choisit ou on corrige, puis « Mettre en file » (prochain passage) ou « Envoyer à l'Usine maintenant » (file + /usine).
  // Même formulaire pour un sujet déjà dans le Radar (sujet voté par le public, sujet du jour) : S.su.cible, enregistré par « preciser ».
  // Aussi ouvert depuis le ☎️ de l'Assistant (capacité sujet_usine → PAGE_EXEC.sujetUsine).
  var SU_TYPES = [['actu', 'Actu'], ['actu-premium', 'Actu-premium'], ['premium', 'Enquête premium']];
  function suEtat() { if (!S.su) S.su = { cible: null, titre: '', url: '', angle: '', type: 'actu', web: false, consigne: '', res: null, charge: false }; return S.su; }
  function suHTML() {
    var U = suEtat(), R = U.res, sel = function (id, v) { return '<select class="in" id="' + id + '" style="width:auto;flex:0 0 auto">' + SU_TYPES.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === v ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>'; };
    var h = '<details class="cz-d su-f" id="wl-su"' + (S.suOuvert || U.cible || U.res || U.charge ? ' open' : '') + '><summary>🧠 Proposer un sujet à l’Usine</summary>';
    if (U.cible) h += '<div class="su-cible">' + (U.cible.vote ? '🗳️ Sujet choisi par le public' : '📰 Sujet du Radar') + ' : « ' + esc(U.cible.titre) + ' ». Préparez son titre et son angle, puis envoyez-le à l’Usine. <button class="btn small" data-act="su-reset" type="button">✖ Nouveau sujet à la place</button></div>';
    h += '<label class="cz-s" for="su-t">Titre ou idée de sujet</label><input class="in" id="su-t" maxlength="300" value="' + esc(U.titre) + '" placeholder="Ex. Neuralink : le premier implant visuel testé sur l’humain">' +
      '<label class="cz-s" for="su-u">Lien source (facultatif)</label><input class="in" id="su-u" inputmode="url" value="' + esc(U.url) + '" placeholder="https://…">' +
      '<label class="cz-s" for="su-a">Angle (conseillé)</label><textarea class="in" id="su-a" rows="3" placeholder="Ce que l’article doit absolument traiter… ou demandez des angles à l’assistant">' + esc(U.angle) + '</textarea>' +
      '<div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap;align-items:center">' + sel('su-ty', U.type) +
      '<label class="chk" style="margin:0"><input type="checkbox" id="su-web"' + (U.web ? ' checked' : '') + '> 🔎 Avec une recherche web</label></div>' +
      '<input class="in" id="su-c" style="margin-top:8px" maxlength="1500" value="' + esc(U.consigne) + '" placeholder="Consigne pour l’assistant (facultatif) : ex. plus pratique, pour les parents…">' +
      '<div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap"><button class="btn" data-act="su-proposer" type="button"' + (U.charge ? ' disabled' : '') + '>' + (U.charge ? '⏳ L’assistant réfléchit…' : '🧠 Demander titres et angles à l’assistant') + '</button></div>';
    if (U.charge) h += '<p class="cz-s">' + (U.web ? 'Recherche web en cours : 30 secondes à une minute.' : 'Quelques secondes.') + '</p>';
    if (R) {
      var it = { fort: ['g', '👍 intérêt fort'], moyen: ['', '🤔 intérêt moyen'], faible: ['r', '👎 intérêt faible'] }[R.interet];
      h += '<div class="su-res">' + (R.web_indisponible ? '<p class="cz-s">⚠️ Recherche web indisponible : propositions faites sans recherche.</p>' : R.web ? '<p class="cz-s">🔎 ' + (R.recherches || 0) + ' recherche' + pl(R.recherches || 0) + ' web.</p>' : '') +
        (it || R.pourquoi ? '<p>' + (it ? '<span class="tag ' + it[0] + '">' + it[1] + '</span> ' : '') + esc(R.pourquoi || '') + '</p>' : '') +
        (R.note ? '<p class="su-note">💡 ' + esc(R.note) + '</p>' : '') +
        (R.titres && R.titres.length ? '<div class="cz-t">Titres proposés <span class="cz-s">(cliquez pour le reprendre, puis corrigez si besoin)</span></div>' + R.titres.map(function (t, i) { return '<button type="button" class="su-o' + (t === U.titre ? ' on' : '') + '" data-act="su-titre" data-id="' + i + '">' + esc(t) + '</button>'; }).join('') : '') +
        (R.angles && R.angles.length ? '<div class="cz-t">Angles proposés</div>' + R.angles.map(function (a, i) { return '<button type="button" class="su-o su-ang' + (a.texte === U.angle ? ' on' : '') + '" data-act="su-angle" data-id="' + i + '"><b>' + esc(a.nom || ('Angle ' + (i + 1))) + '</b><span>' + esc(a.texte) + '</span></button>'; }).join('') : '') +
        (R.sources && R.sources.length ? '<div class="cz-s" style="margin-top:6px">Sources : ' + R.sources.map(function (x) { return '<a href="' + esc(x.url) + '" target="_blank" rel="noopener">' + esc(x.titre) + '</a>'; }).join(' · ') + '</div>' : '') + '</div>';
    }
    h += '<div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn go" data-act="su-file" type="button">📋 Mettre en file (prochain passage)</button><button class="btn" data-act="su-maintenant" type="button">🏭 Envoyer à l’Usine maintenant</button></div>' +
      '<p class="cz-s">Le n°1 de la file part au prochain passage (8 h 30 ou 12 h). « Maintenant » le met en tête et lance l’Usine (brouillon sur le Marbre en 8 à 10 minutes). Sans angle c’est possible, mais déconseillé.</p></details>';
    return h;
  }
  function suLire() {
    var U = suEtat(), g = function (id) { var e = S.root && S.root.querySelector('#' + id); return e ? e : null; };
    if (g('su-t')) U.titre = g('su-t').value; if (g('su-u')) U.url = g('su-u').value.trim(); if (g('su-a')) U.angle = g('su-a').value;
    if (g('su-ty')) U.type = g('su-ty').value; if (g('su-web')) U.web = g('su-web').checked; if (g('su-c')) U.consigne = g('su-c').value;
    return U;
  }
  function suPeindre(defiler) {
    paintPanel();
    if (defiler) setTimeout(function () { var f = S.root && S.root.querySelector('#wl-su'); if (f && f.scrollIntoView) f.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 60);
  }
  function suProposer() {
    var U = suLire(); if (U.charge) return Promise.resolve(null);
    if (U.titre.trim().length < 4) { toast('⚠️ Donnez au moins une idée de sujet ou un titre.', true); return Promise.resolve(null); }
    U.charge = true; U.res = null; suPeindre(false);
    return actif(['radar'], supa(RADAR_FN, { action: 'proposer', titre: U.titre.trim(), url: U.url, angle: U.angle.trim(), type: U.type, web: U.web, consigne: U.consigne.trim() })).then(function (r) {
      U.charge = false;
      if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'l’assistant ne répond pas'), true); suPeindre(false); return r; }
      U.res = r; if (!U.angle.trim() && r.angles && r.angles[0]) U.angle = r.angles[0].texte; // premier angle proposé, modifiable
      suPeindre(true); return r;
    }, function (e) { U.charge = false; toast('⚠️ ' + (e && e.message || 'connexion perdue'), true); suPeindre(false); });
  }
  function suEnvoyer(maintenant) {
    var U = suLire(), ti = U.titre.trim(), an = U.angle.trim();
    if (ti.length < 6) { toast('⚠️ Donnez un titre un peu plus précis.', true); return; }
    if (U.url && !/^https?:\/\//i.test(U.url)) { toast('⚠️ Le lien doit commencer par http:// ou https://', true); return; }
    var go = function () {
      var body = U.cible ? { action: 'preciser', id: U.cible.id, titre: ti, angle: an, url: U.url, type: U.type } : { action: 'imposer', titre: ti, url: U.url, angle: an, type: U.type, enquete: U.type === 'premium' };
      rdAction(body, maintenant ? '' : '📋 En file : il part au prochain passage de l’Usine.').then(function (r) {
        if (!r || !r.ok) return;
        var id = (r.sujet && r.sujet.id) || (U.cible && U.cible.id);
        S.su = null; S.suOuvert = false;
        if (!maintenant) { paintPanel(); return; }
        // en tête de file, puis /usine
        var fl = ((r.file || []).filter(function (x) { return !x.vote; })).map(function (x) { return x.id; });
        var tete = id && fl.indexOf(id) > 0 ? rdAction({ action: 'ordre', ids: [id].concat(fl.filter(function (x) { return x !== id; })) }) : Promise.resolve({ ok: true });
        tete.then(function () { return rdAction({ action: 'lancer_usine' }, '🏭 Usine lancée : le brouillon arrive sur le Marbre d’ici 8 à 10 minutes.'); });
      });
    };
    if (an) go();
    else confirmer('Envoyer sans angle ?\n\nC’est possible, mais l’article est en général moins bon : l’assistant peut vous proposer des angles en quelques secondes.').then(function (ok) { if (ok) go(); });
  }
  function suDepuisTel(p) {
    if (!D().me.chef) return Promise.resolve({ ok: false, why: 'réservé au rédacteur en chef' });
    var t = String(p.titre || p.sujet || '').trim();
    S.su = { cible: null, titre: t, url: String(p.lien || '').trim(), angle: String(p.angle || '').trim(), type: SU_TYPES.some(function (o) { return o[0] === p.format; }) ? p.format : 'actu', web: p.recherche === 'oui', consigne: String(p.consigne || '').trim(), res: null, charge: false };
    S.suOuvert = true;
    if (S.panel !== 'radar') openPanel('radar'); else paintPanel();
    setTimeout(function () { suPeindre(true); if (p.aide !== 'non' && t.length >= 4) suProposer(); }, 120);
    return Promise.resolve({});
  }
  function suCible(id) {
    var R = S.radar || {}, x = [].concat(R.votes || [], R.file || [], R.sujets || []).filter(function (y) { return y.id === id; })[0];
    if (!x) { toast('⚠️ Sujet introuvable : actualisez le Radar.', true); return; }
    S.su = { cible: { id: x.id, titre: x.titre, vote: !!x.vote }, titre: x.titre || '', url: x.vote ? '' : (x.url || ''), angle: x.angle || '', type: x.actu_premium ? 'actu-premium' : (x.type === 'premium' ? 'premium' : 'actu'), web: false, consigne: '', res: null, charge: false };
    S.suOuvert = true; suPeindre(true);
  }
  // Validation tardive (10/11/2026) : après le batch de 18:30, un article approuvé est publié par le passage de 21 h (wl-radar ne fait
  // qu'écrire « approved » ; le verrou de 21 h de l'Usine publie). « 🚀 Publier maintenant » (wl-radar publier_maintenant) relance le
  // batch tout de suite, comme une relance à la main dans n8n : utile pour qu'une enquête premium parte sans attendre 21 h, ou pour
  // un article approuvé après 21 h (sinon il attend le batch du lendemain). Le verrou de 21 h empêche tout doublon.
  function mbSoir() {
    var pz = {}; new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Zurich', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).forEach(function (x) { pz[x.type] = x.value; });
    var hm = parseInt(pz.hour, 10) * 60 + parseInt(pz.minute, 10);
    return hm < 18 * 60 + 32 ? 'avant' : hm < 21 * 60 ? 'attente' : hm < 21 * 60 + 5 ? 'verrou' : 'tard';
  }
  function mbQuand() { var p = mbSoir(); return p === 'avant' ? 'publié au batch de 18 h 30' : p === 'attente' ? 'publication automatique à 21 h' : p === 'verrou' ? 'publication de 21 h en cours' : 'publié au prochain batch de 18 h 30'; }
  function mbBandeau(bs) {
    var ap = bs.filter(function (x) { return x.statut === 'approved' && x.post && x.post.statut !== 'published'; }), p = mbSoir();
    if (!ap.length || p === 'avant') return '';
    var n = ap.length, prem = ap.some(function (x) { return x.type === 'premium'; }), lance = S.mbPubLe && Date.now() - S.mbPubLe < 3 * 60e3;
    var t = n + ' article' + pl(n) + ' approuvé' + pl(n) + (prem ? ' (dont l’enquête premium)' : '');
    var txt = lance ? '🚀 Publication lancée à ' + new Date(S.mbPubLe).toLocaleTimeString('fr-CH', { hour: '2-digit', minute: '2-digit' }) + (prem ? ' : l’email premium part dans la minute.' : '.') + ' Le Marbre s’actualise tout seul.'
      : p === 'attente' ? '⏰ ' + t + ' après le batch de 18 h 30. <b>Ils seront publiés automatiquement à 21 h</b>' + (prem ? ', email premium compris' : '') + ' : rien à faire dans n8n.' + (prem ? ' Pour que l’enquête parte tout de suite :' : '')
      : p === 'verrou' ? '⏳ ' + t + ' : le passage de 21 h est en train de les publier. Actualisez dans 2 minutes.'
      : '🕘 ' + t + ' après 21 h : <b>ils attendront le prochain batch de 18 h 30</b>, sauf si vous les publiez maintenant (pas de brief ce soir : les actus iront dans le prochain).';
    var btn = !lance && p !== 'verrou' ? '<button class="btn small go" data-act="mb-publier" title="Relance le batch du soir tout de suite, comme dans n8n : aucun doublon possible">🚀 Publier maintenant</button>' : '';
    return '<div class="cz-l" style="border-left:3px solid #e0a83a;margin-bottom:10px"><div class="cz-s" style="white-space:normal">' + txt + '</div>' + (btn ? '<div class="row" style="margin-top:8px">' + btn + '</div>' : '') + '</div>';
  }
  function panelMarbre() {
    var M = S.marbre, me = D().me, chef = !!me.chef;
    var h = head('📰', 'Le Marbre', 'Brouillons de l’Usine à approuver, puis tous les brouillons Ghost') + '<div class="pb">';
    h += '<div class="row" style="gap:8px;margin-bottom:6px"><button class="btn small" data-act="mb-refresh">🔄 Actualiser</button>' + (M && M.at ? '<span class="cz-s" style="align-self:center">lu ' + esc(when(M.at)) + '</span>' : '') + '</div>';
    if (!M) h += '<p class="muted">Lecture des brouillons de l’Usine…</p>';
    else if (!M.ok) h += rdSecret(M.why);
    else {
      if (M.airtable_absent) h += rdSecret('jeton Airtable absent') ;
      if (M.erreur_ghost) h += '<p class="muted">⚠️ Ghost : ' + esc(M.erreur_ghost) + '</p>';
      var bs = M.brouillons || [];
      if (chef) h += mbBandeau(bs);
      h += '<div class="cz-t">🏭 Brouillons de l’Usine (' + bs.length + ')</div>' + (bs.length ? bs.map(function (x) {
        var p = x.post || {}, t = x.type ? rdType(x) : null, ap = x.statut === 'approved', ec = mbEnCours(x), mien = !!p.chez && p.chez === me.nom;
        return '<div class="cz-l mb-c">' + (p.image ? '<img class="mb-img" loading="lazy" alt="" src="' + esc(p.image) + '">' : '') + '<div class="rd-t">' + esc(p.titre || x.titre) + '</div>' +
          '<div class="cz-s">' + (t ? '<span class="tag ' + t[2] + '">' + t[0] + ' ' + t[1] + '</span> ' : '') + (ap ? '<span class="tag g">✅ approuvé · ' + esc(mbQuand()) + '</span>' : x.statut === 'drafted' ? (ec ? '<span class="tag">✏️ en cours chez ' + esc(p.chez.split(' ')[0]) + '</span>' : '<span class="tag a">' + (p.fini ? '✅ fini · ' : '') + 'à relire et approuver</span>') : '') + (x.ghost_supprime ? ' <span class="tag r">🗑️ post Ghost supprimé</span>' : '') +
          (p.statut === 'scheduled' ? ' <span class="tag b">programmé</span>' : '') + (p.visibilite && p.visibilite !== 'public' ? ' · ' + esc(p.visibilite) : '') + (p.lecture ? ' · ' + p.lecture + ' min' : '') + (p.maj ? ' · modifié ' + esc(when(p.maj)) : '') + '</div>' +
          (p.extrait ? '<div class="rd-a">' + esc(p.extrait) + '</div>' : '') +
          (x.couverture_ref && !(x.rapport && x.rapport.reference && x.rapport.reference.length) ? '<div class="cz-s">🖼️ Couverture faite d’après une photo de référence</div>' : '') +
          mbRapport(x.rapport) +
          (x.social && x.social.image ? '<details class="cz-d"' + (x.visuel && x.visuel.statut === 'en_cours' ? ' open' : '') + '><summary>📱 Visuel réseaux sociaux (' + esc(x.social.statut || '') + ')' + (x.visuel && x.visuel.statut === 'en_cours' ? ' · ⏳ refait en cours' : '') + '</summary><img class="mb-soc" loading="lazy" alt="" src="' + esc(x.social.image) + '">' + mbVisuel(x, chef) + '<div class="cz-s" style="white-space:pre-wrap">' + esc(x.social.legende || '') + (x.social.hashtags ? '\n' + esc(x.social.hashtags) : '') + '</div></details>' : '') +
          '<div class="row" style="gap:6px;margin-top:8px;flex-wrap:wrap">' + (p.editeur ? '<a class="btn small" href="' + esc(p.editeur) + '" target="_blank" rel="noopener">✏️ Relire dans Ghost</a>' : '') + (p.apercu ? '<a class="btn small" href="' + esc(p.apercu) + '" target="_blank" rel="noopener">👁️ Aperçu</a>' : '') +
          (chef && x.id && x.statut === 'drafted' && !x.ghost_supprime ? '<button class="btn small' + (ec ? '' : ' go') + '" data-act="mb-approuver" data-id="' + esc(x.id) + '">' + (ec ? '✅ Approuver quand même' : '✅ Approuver') + '</button>' : '') +
          (chef && p.id ? rlBouton(p.id) + cvBouton(p.id, p.statut, p.visibilite) : (p.id ? rlBouton(p.id) : '')) +
          (mien && p.id && (p.statut === 'draft' || p.statut === 'scheduled') ? finiBtn(p.id, p.fini) : '') +
          (chef && x.id && x.statut === 'drafted' ? '<button class="btn small" data-act="mb-ecarter" data-id="' + esc(x.id) + '" title="Ne pas publier ce brouillon (le post Ghost n’est pas supprimé)">🗑️ Écarter</button>' : '') + '</div></div>';
      }).join('') + (bs.some(function (x) { return !x.rapport; }) ? '<p class="cz-s">Les brouillons créés avant le 22/10/2026 n’ont pas de rapport détaillé : il est resté dans le message Telegram « Brouillon prêt ».</p>' : '') : '<p class="muted">Aucun brouillon de l’Usine en attente.</p>');
    }
    if (M && M.ok) {
      var fh = mbFinisHorsUsine();
      if (fh.length) h += '<div class="cz-t">✅ Prêts à relire (' + fh.length + ')</div>' + fh.map(function (f) {
        return '<div class="cz-l"><div class="rd-t">' + esc(f.titre) + '</div><div class="cz-s">' + (f.auteurs && f.auteurs.length ? esc(f.auteurs.join(', ')) + ' · ' : '') + 'marqué #fini' + (f.maj ? ' · modifié ' + esc(when(f.maj)) : '') + '</div>' +
          '<div class="row" style="gap:6px;margin-top:8px;flex-wrap:wrap">' + (f.editeur ? '<a class="btn small" href="' + esc(f.editeur) + '" target="_blank" rel="noopener">✏️ Relire dans Ghost</a>' : '') +
          (chef ? '<button class="btn small go" data-act="mb-approuver-fini" data-id="' + esc(f.id) + '" title="Le publier au batch du soir comme un brouillon de l’Usine">✅ Approuver</button>' : '') + rlBouton(f.id) + finiBtn(f.id, true) + '</div></div>';
      }).join('');
    }
    h += journalHTML() + specHTML(chef);
    h += '<div id="wl-mb-listes">' + mbListes() + '</div>';
    return h + '</div>';
  }
  // Listes du Marbre (23/10/2026) : « 📝 Brouillons » (case « Inclure les brouillons de l'Usine », cochée par défaut ; décochée, on retire
  // SEULEMENT les posts écrits par l'Usine, quel que soit l'auteur des autres), « ✅ Publiés aujourd'hui », puis « 📚 Tous les articles »
  // avec recherche. Lignes compactes (vignette, titre sur 2 lignes, badges, date courte, actions en icônes).
  // Origine Usine : GhostPostId des sujets du Radar (wl-radar, usine_ids + brouillons en attente) ; c'est le seul signal fiable.
  function mbUsine() { var M = S.marbre || {}, o = {}; (M.usine_ids || []).forEach(function (x) { o[x] = 1; }); (M.brouillons || []).forEach(function (x) { if (x.ghost_id) o[x.ghost_id] = 1; }); return o; }
  function mbInclureUsine() { try { return localStorage.getItem('wl-mb-usine') !== '0'; } catch (e) { return true; } }
  function dateCourte(d) { if (!d) return ''; var t = new Date(d), j = new Date(); return t.toDateString() === j.toDateString() ? t.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : t.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }); }
  function artLigne(a, us) {
    var n = D().fiches.filter(function (f) { return f.article_id === a.id; }).length, st = a.statut === 'published' ? ['g', 'publié'] : a.statut === 'scheduled' ? ['b', 'programmé'] : ['a', 'brouillon'];
    var prim = premium(a) || n || prepEtat(a.id) ? btnMailsCourt(a.id) : '';
    return '<div class="al' + (a.id === S.art ? ' sel' : '') + '" data-act="pick-art" data-id="' + esc(a.id) + '" data-tip="' + esc(a.titre + '|touchez pour en faire l’article en cours|') + '">' +
      (a.image ? '<img class="al-v" loading="lazy" alt="" src="' + esc(a.image) + '">' : '<span class="al-v al-v0">📰</span>') +
      '<div class="al-c"><div class="al-t">' + esc(a.titre) + '</div><div class="al-m"><span class="tag ' + st[0] + '">' + st[1] + '</span>' + (us[a.id] ? '<span class="tag">🏭 Usine</span>' : '') + finiTag(a) + (premium(a) ? '<span class="tag">💎</span>' : '') +
      (n ? '<span class="tag">' + n + ' contact' + pl(n) + '</span>' : '') + '<span class="al-d">' + esc(dateCourte(a.statut === 'published' ? a.publie_le : a.maj)) + '</span></div></div>' +
      '<div class="al-a">' + prim + '<a class="al-i" href="' + url(a.editeur) + '" target="_blank" rel="noopener" data-stop="1" title="Ouvrir dans Ghost" aria-label="Ouvrir dans Ghost">✏️</a></div></div>';
  }
  function mbListes() {
    var M = S.marbre || {}, us = mbUsine(), inc = mbInclureUsine(), as = artsRecents();
    var brs = as.filter(function (a) { return a.statut !== 'published'; }), visibles = inc ? brs : brs.filter(function (a) { return !us[a.id]; });
    var nU = brs.filter(function (a) { return us[a.id]; }).length;
    var debut = new Date(); debut.setHours(0, 0, 0, 0);
    var pubs = as.filter(function (a) { return a.statut === 'published' && a.publie_le && new Date(a.publie_le) >= debut; });
    (M.publies || []).forEach(function (p) { if (!pubs.some(function (a) { return a.id === p.id; })) pubs.push({ id: p.id, titre: p.titre, statut: 'published', publie_le: p.publie_le, image: p.image, visibilite: p.visibilite, editeur: p.editeur || p.url, auteurs: [] }); });
    var q = norm(S.qMb || '').trim(), tous = as.filter(function (a) { return !q || q.split(/\s+/).every(function (m) { return norm(a.titre + ' ' + (a.auteurs || []).join(' ')).indexOf(m) >= 0; }); });
    return '<div class="cz-t mb-h"><span>📝 Brouillons (' + visibles.length + ')</span><label class="mb-chk" data-stop="1"><input type="checkbox" id="wl-mb-usine"' + (inc ? ' checked' : '') + '> Inclure les brouillons de l’Usine' + (nU ? ' (' + nU + ')' : '') + '</label></div>' +
      '<div class="als">' + (visibles.map(function (a) { return artLigne(a, us); }).join('') || '<div class="muted">' + (inc ? 'Aucun brouillon.' : 'Aucun brouillon hors Usine.') + '</div>') + '</div>' +
      '<div class="cz-t">✅ Publiés aujourd’hui (' + pubs.length + ')</div><div class="als">' + (pubs.map(function (a) { return artLigne(a, us); }).join('') || '<div class="muted">Rien de publié depuis minuit.</div>') + '</div>' +
      '<div class="cz-t">📚 Tous les articles (' + as.length + ')</div><div class="qbox"><input class="in" id="wl-qmb" type="search" value="' + esc(S.qMb || '') + '" placeholder="Chercher un article (titre, auteur)…" autocomplete="off" enterkeyhint="search" aria-label="Chercher un article"></div>' +
      '<div class="als" id="wl-mb-tous">' + (tous.map(function (a) { return artLigne(a, us); }).join('') || '<div class="muted">Aucun article ne correspond.</div>') + '</div>';
  }
  // Rapport détaillé du brouillon (enregistré par l'Usine depuis le 22/10/2026) : alertes en évidence, puis le reste replié.
  function mbLiens(t) { return esc(t).replace(/https?:\/\/[^\s<>"')]+/g, function (u) { return '<a href="' + u + '" target="_blank" rel="noopener">' + u + '</a>'; }); }
  // 🔁 Refaire le visuel réseaux (03/12/2026) : sur demande seulement (chaque visuel coûte), quand le titre a changé depuis l'Usine.
  // wl-radar refait titre d'image, sous-titre et image à partir du titre ACTUEL du post Ghost (≈ 3 min) et remplace l'image de la
  // ligne Social ; les légendes ne changent pas. Suivi : la tâche (x.visuel) revient avec le Marbre, rafraîchi seul tant qu'elle tourne.
  function mbVisuel(x, chef) {
    var v = x.visuel, h = '', recent = v && v.le && Date.now() - Date.parse(v.le) < 6 * 3600e3;
    if (v && v.statut === 'en_cours') h += '<div class="cz-s">⏳ Nouveau visuel en préparation (' + esc({ textes: 'titre et sous-titre', image: 'image', compose: 'mise en page' }[v.etape] || v.etape) + ') : environ 3 minutes. L’image actuelle reste en place d’ici là.</div>';
    else if (v && v.statut === 'erreur' && recent) h += '<div class="cz-s" style="color:#ffb3a8">⚠️ Visuel non refait : ' + esc(v.erreur || 'erreur') + '. L’ancien visuel est resté.</div>';
    else if (v && v.statut === 'fait' && recent) h += '<div class="cz-s">✅ Visuel refait ' + esc(when(v.le)) + (v.titre ? ' : « ' + esc(String(v.titre).replace(/\[\[|\]\]/g, '')) + ' »' : '') + '</div>';
    if (chef && x.ghost_id && !(v && v.statut === 'en_cours')) h += '<div class="row" style="margin:6px 0 4px"><button class="btn small" data-act="mb-visuel" data-id="' + esc(x.ghost_id) + '" title="Nouveau titre d’image, sous-titre et image, à partir du titre actuel de l’article">🔁 Refaire le visuel</button></div>';
    return h;
  }
  function mbSuiviVisuel(n) {
    clearTimeout(S.mbVisT);
    S.mbVisT = setTimeout(function () {
      chargerMarbre();
      var enc = ((S.marbre || {}).brouillons || []).some(function (x) { return x.visuel && x.visuel.statut === 'en_cours'; });
      if ((enc || n < 2) && n < 24) mbSuiviVisuel(n + 1);
    }, 25000);
  }
  function mbRapport(r) {
    if (!r) return '';
    var L = function (a) { return (a || []).filter(Boolean); }, li = function (a) { return '<ul class="mb-ul">' + a.map(function (x) { return '<li>' + mbLiens(x) + '</li>'; }).join('') + '</ul>'; };
    var al = L(r.alertes), gr = L(r.graphiques_non_places), cov = r.couverture && r.couverture.ok === false;
    var h = '';
    if (al.length || gr.length || cov) {
      h += '<div class="mb-al"><b>🚨 À vérifier avant d’approuver</b>' + li(al.concat(gr.map(function (g) { return 'Graphique non placé : ' + g; })).concat(cov ? ['Couverture manquante' + (r.couverture.cause ? ' (' + r.couverture.cause + ')' : '') + ' : à ajouter dans l’éditeur'] : [])) + '</div>';
    } else h += '<div class="cz-s">✅ Aucune alerte de rédaction</div>';
    var det = [];
    if (L(r.reference).length) det.push('<div class="mb-k">🖼️ Couverture</div>' + li(L(r.reference)));
    if (L(r.photos).length) det.push('<div class="mb-k">📷 Photos</div>' + li(L(r.photos)));
    if (L(r.video).length) det.push('<div class="mb-k">🎬 Encart vidéo</div>' + li(L(r.video)));
    if (L(r.mise_en_forme).length) det.push('<div class="mb-k">🧾 Mise en forme</div>' + li(L(r.mise_en_forme)));
    if (r.sources) det.push('<div class="mb-k">🔗 Contrôle des sources</div><div class="mb-src">' + mbLiens(r.sources) + '</div>');
    if (det.length) h += '<details class="cz-d"><summary>📋 Rapport de l’Usine</summary>' + det.join('') + '</details>';
    return h;
  }
  function panelVotes() {
    return head('🗳️', 'Votes du public', 'Le prochain sujet premium choisi par les abonnés') + '<div class="pb"><p>La salle des votes vit sur <b>posthumain.com/vote</b> : propositions, sujets fusionnés par l’IA, votes en direct et, pour la rédaction, qui a proposé quoi.</p>' +
      '<div class="row" style="margin-top:10px"><a class="btn go" href="https://posthumain.com/vote/#redaction" target="_blank" rel="noopener">Ouvrir la vue rédaction</a><a class="btn" href="https://posthumain.com/vote/" target="_blank" rel="noopener">Voir la page publique</a></div>' +
      '<p class="cz-s" style="margin-top:10px">Le sujet gagnant arrive en tête du Radar le lendemain de la clôture : vous pouvez l’y écarter.</p></div>';
  }
  // Registre des postes de décision : clé du plan → panneau (+ chargement à l'ouverture). « Décisions vidéo » viendra s'ajouter ici.
  var DECISIONS = {
    radar: { panel: panelRadar, ouvrir: function () { chargerRadar(); } },
    votes: { panel: panelVotes }
  };
  function rdAction(body, okMsg) {
    return radarApi(body).then(function (r) {
      if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return r; }
      if (okMsg) toast(okMsg);
      if (r.file && S.radar && S.radar.ok) S.radar.file = r.file;
      chargerRadar();
      return r;
    });
  }
  // « Article en cours » (04/12/2026, Jonathan : « on comprend pas à quoi ça sert, on peut rien en faire ») : la puce du haut ouvre
  // cette carte, qui dit ce que l'article en cours change réellement dans le lab et donne les actions sur cet article. Rien de neuf
  // côté serveur : ce sont les usages qui existaient déjà (Assistant, Interphone, ☎️, mail libre de la Secrétaire), rendus visibles.
  function panelEnCours() {
    var a = art(S.art), h = head('📰', 'Article en cours', a ? 'celui sur lequel vous travaillez' : 'aucun pour l’instant');
    var usages = '<ul class="ec-u">' +
      '<li><span>🧠</span><div><b>Interviews</b>L’Assistant cherche les chercheurs et prépare les questions pour cet article ; les citations reçues y sont insérées.</div></li>' +
      '<li><span>📞</span><div><b>Interphone</b>Un message peut y être lié (case « lié à… ») : tout le monde voit de quel article on parle.</div></li>' +
      '<li><span>☎️</span><div><b>Appels aux employés</b>Quand vous appelez un poste, il sait de quel article vous parlez sans que vous le précisiez.</div></li>' +
      '<li><span>✉️</span><div><b>Mail libre</b>Un mail de la Secrétaire peut être rattaché à cet article, il est alors rangé dans son dossier.</div></li></ul>';
    if (!a) {
      var as = artsRecents().slice(0, 6);
      return h + '<div class="pb"><p class="muted">Choisissez l’article sur lequel vous travaillez : le lab s’en sert à quatre endroits.</p>' + usages +
        '<h3>Choisir un article</h3><div class="arts" style="grid-template-columns:1fr">' + (as.map(artCard).join('') || '<div class="muted">Aucun brouillon.</div>') + '</div>' +
        '<div class="row" style="margin-top:10px"><button class="btn" data-act="articles">Voir tous les articles</button></div></div>';
    }
    var fs = D().fiches.filter(function (f) { return f.article_id === a.id; });
    var msgs = D().messages.filter(function (m) { return m.article_id === a.id; }).length;
    h += '<div class="pb"><div class="ec-a">' + (a.image ? '<img alt="" src="' + esc(a.image) + '">' : '<div class="ec-ph">📰</div>') +
      '<div class="ec-b"><b>' + esc(a.titre) + '</b><div class="ec-t">' + (a.statut === 'published' ? '<span class="tag g">publié</span>' : '<span class="tag ' + (a.statut === 'scheduled' ? 'b' : 'a') + '">' + (a.statut === 'scheduled' ? 'programmé' : 'brouillon') + '</span>') + (premium(a) ? '<span class="tag">premium</span>' : '') + finiTag(a) + '</div>' +
      '<div class="muted">' + esc((a.auteurs || []).join(', ')) + ' · modifié ' + esc(when(a.maj)) + '</div></div></div>' +
      '<div class="ec-s"><div><b>' + fs.length + '</b><span>demande' + pl(fs.length) + ' d’interview</span></div><div><b>' + fs.filter(function (f) { return f.statut === 'a répondu' || f.statut === 'inséré'; }).length + '</b><span>réponse' + pl(fs.filter(function (f) { return f.statut === 'a répondu' || f.statut === 'inséré'; }).length) + '</span></div><div><b>' + msgs + '</b><span>message' + pl(msgs) + ' liés</span></div></div>' +
      (fs.length ? '<div class="ec-av">' + avancement(fs) + '</div>' : '') +
      '<h3>Que faire</h3><div class="ec-act">' + btnMails(a.id) +
      (fs.length ? '<button class="btn small" data-act="dossier" data-id="' + esc(a.id) + '">🗂️ Dossier des interviews</button>' : '') +
      '<button class="btn small" data-act="open-ag" data-ag="assistant">🧠 Interview au cas par cas</button>' +
      '<button class="btn small" data-act="encours-ip">📞 En parler à l’interphone</button>' +
      (rlBouton(a.id) || '') +
      '<a class="btn small" href="' + esc(a.editeur) + '" target="_blank" rel="noopener">✏️ Ouvrir dans Ghost</a></div>' +
      '<h3>À quoi il sert</h3>' + usages +
      '<div class="row" style="margin-top:12px"><button class="btn small" data-act="articles">🔁 Changer d’article</button><button class="btn small" data-act="encours-aucun">Ne plus suivre d’article</button></div></div>';
    return h;
  }
  function panelArticles() {
    var h = head('📰', 'Le Marbre', 'Les brouillons et articles programmés de Ghost');
    var as = artsRecents();
    return h + '<div class="pb"><p class="muted">Choisissez l’article sur lequel vous travaillez : l’Assistant s’en sert et les citations y seront insérées.</p><div class="arts" style="grid-template-columns:1fr">' + (as.map(artCard).join('') || '<div class="muted">Aucun brouillon.</div>') + '</div></div>';
  }
  function events() {
    var out = [];
    D().fiches.forEach(function (f) { (f.historique || []).forEach(function (e) { out.push({ t: e.t, e: e.e, par: e.par, f: f }); }); });
    return out.sort(function (a, b) { return String(b.t).localeCompare(String(a.t)); });
  }
  function panelJournaliste(id) {
    var w = membre(id), mine = id === D().me.id;
    var fs = D().fiches.filter(function (f) { return f.redacteur === id; });
    var h = head('✍️', mine ? 'Votre bureau' : w.nom, esc(w.titre || 'Journaliste'));
    h += '<div class="pb">' + (mine ? artBox() + '<div class="row"><button class="btn" data-act="open-ag" data-ag="assistant">🧠 Préparer une interview</button><button class="btn" data-act="open-ag" data-ag="secretaire">📮 Écrire à quelqu’un</button></div>' : '');
    ['a répondu', 'brouillon', 'en_file', 'envoyé', 'inséré'].forEach(function (st) {
      var l = fs.filter(function (f) { return f.statut === st; }); if (!l.length) return;
      h += '<h3>' + STATUTS[st][0] + ' ' + esc(STATUTS[st][1]) + ' (' + l.length + ')</h3><div class="dos">' + l.map(function (f) { return dcard(f); }).join('') + '</div>';
    });
    if (!fs.length) h += '<p class="muted" style="margin-top:14px">Aucune fiche de contact pour l’instant.</p>';
    return h + '</div>';
  }
  function panelChef() {
    var me = D().me, h = head('🧐', 'Bureau du rédacteur en chef', me.chef ? 'Votre bureau' : esc(P('chef').nom));
    if (!me.chef) return h + '<div class="pb"><p class="muted">Pour lui écrire, passez par l’interphone.</p><button class="btn" data-act="tab" data-tab="interphone">📞 Interphone</button></div>';
    h += '<div class="pb"><p class="muted">Toute la rédaction d’un coup d’œil : qui a écrit à qui, ce qui attend une validation, ce qui a été cité.</p><div class="row" style="margin:0 0 6px;gap:6px;flex-wrap:wrap"><button class="btn go" data-act="bord">📊 Tableau de bord</button><button class="btn" data-act="enc-bilan">📈 Encarts interview</button></div>';
    var eq = (D().equipe || []).filter(function (w) { return w.role !== 'chef' && w.actif !== false; });
    h += '<h3>L’équipe</h3>' + ((eq.length ? eq : []).map(function (w) {
      var fs = D().fiches.filter(function (f) { return f.redacteur === w.id; });
      var c = function (st) { return fs.filter(function (f) { return f.statut === st; }).length; };
      return '<div class="card" data-act="open-ag" data-ag="j:' + esc(w.id) + '"><div class="h"><span class="em">✍️</span><span style="flex:1">' + esc(w.nom) + tagTest(w.id) + '</span>' + (w.test ? '<span class="tag a">aucun envoi</span>' : w.branchee ? '<span class="tag g">boîte branchée</span>' : '<span class="tag a">boîte à brancher</span>') + '</div><div class="s">🟠 ' + c('brouillon') + ' à valider · 📨 ' + c('envoyé') + ' envoyés · 📬 ' + c('a répondu') + ' réponses · ✅ ' + c('inséré') + ' cités</div></div>';
    }).join('') || '<div class="box warn">Aucune journaliste n’a encore accès au lab : ajoutez-la dans ⚙️ Paramètres → 👥 Équipe.</div>');
    var mf = D().fiches.filter(function (f) { return f.redacteur === me.id; });
    if (mf.length) h += '<h3>Vos propres fiches (' + mf.length + ')</h3><div class="dos">' + mf.slice(0, 10).map(function (f) { return dcard(f); }).join('') + '</div>';
    var ev = events().slice(0, 25);
    h += '<h3>Ce qui s’est passé</h3><div class="feed">' + (ev.map(function (e) { return '<div class="it" data-act="open-fiche" data-id="' + esc(e.f.fiche_id) + '" style="cursor:pointer"><span class="t">' + esc(when(e.t)) + '</span><span>' + histTxt(e.e) + ' · <b>' + esc(e.f.contact.nom) + '</b> · ' + esc(e.par === 'courrier' ? 'courrier' : membre(e.par).nom) + '</span></div>'; }).join('') || '<div class="muted">Rien pour l’instant.</div>') + '</div>';
    h += '<div style="margin-top:14px"><button class="btn" data-act="tab" data-tab="interphone">📞 Interphone</button></div>';
    return h + '</div>';
  }

  // ---------- documents (feuille de papier plein écran) ----------
  function openDoc(kind, id) { masquerTip(); S.docRetour = S.doc && S.doc.kind === 'prep' && kind !== 'prep' ? { kind: 'prep', id: S.doc.id } : kind === 'prep' ? null : S.docRetour; S.doc = { kind: kind, id: id }; paintDoc(); S.root.querySelector('.doc').classList.add('open'); S.root.querySelector('.doc').scrollTop = 0; }
  function closeDoc() { if (S.appel) { S.appel.actif = false; clearInterval(S.appel.timer); try { if (S.appel.rec) S.appel.rec.stop(); } catch (e) {} S.appel = null; } S.doc = null; S.docRetour = null; S.cit = null; S.colle = false; if (S.trs) S.trs.vue = {}; S.root.querySelector('.doc').classList.remove('open'); }
  // Fermer (✕, Échap, après un envoi ou un archivage) : un mail ouvert depuis la fenêtre des interviews y revient.
  function fermerDoc() {
    var r = S.docRetour;
    if (r && S.doc && S.doc.kind !== 'prep') { S.cit = null; S.colle = false; openDoc(r.kind, r.id); setTimeout(function () { var x = S.root.querySelector('.doc .pp-x'); if (x) x.focus({ preventScroll: true }); }, 30); return; }
    var prep = S.doc && S.doc.kind === 'prep', o = S.prepOpener; closeDoc(); S.prepOpener = null;
    if (prep && o && o.isConnected && o.focus) o.focus({ preventScroll: true });
  }
  function paintDoc() {
    if (!S.doc) return;
    setTimeout(markBusy, 0); setTimeout(trCharger, 0);
    var el = S.root.querySelector('.doc'), keep = el.scrollTop, ae = document.activeElement;
    if (ae && el.contains(ae) && (ae.tagName === 'TEXTAREA' || ae.tagName === 'INPUT')) return; // jamais sous les doigts
    if (S.doc.kind === 'aide') { el.innerHTML = docAide(); el.scrollTop = keep; return; }
    if (S.doc.kind === 'prep') { el.innerHTML = docPrep(S.doc.id); el.scrollTop = keep; markBusy(); return; }
    if (S.doc.kind === 'pieces') { el.innerHTML = docPieces(); el.scrollTop = keep; markBusy(); return; }
    if (S.doc.kind === 'encarts') { el.innerHTML = docEncarts(); el.scrollTop = keep; return; }
    if (S.doc.kind === 'studio') { el.innerHTML = docStudio(S.doc.id); el.scrollTop = keep; markBusy(); return; }
    if (S.doc.kind === 'prospect') { var px = prospect(S.doc.id); el.innerHTML = px ? docProspect(px) : '<div class="dtop"><span class="nm">Prospect introuvable</span><span class="x" data-act="close-doc">✕</span></div>'; el.scrollTop = keep; markBusy(); return; }
    if (S.doc.kind === 'mail') { var mm = mail(S.doc.id); el.innerHTML = mm ? docMail(mm) : '<div class="dtop"><span class="nm">Mail introuvable</span><span class="x" data-act="close-doc">✕</span></div>'; el.scrollTop = keep; return; }
    var f = fiche(S.doc.id);
    if (!f) { el.innerHTML = '<div class="dtop"><span class="nm">Fiche introuvable</span><span class="x" data-act="close-doc">✕</span></div>'; return; }
    el.innerHTML = S.doc.kind === 'valid' && f.statut === 'brouillon' ? docValidation(f) : docFiche(f);
    docNav(el);
    el.scrollTop = keep;
    if (el._fsecs) fnavActif(el);
  }
  function docAide() {
    var row = function (a, b) { return '<tr><td style="padding:4px 12px 4px 0;opacity:.7">' + a + '</td><td style="padding:4px 0"><b>' + b + '</b></td></tr>'; };
    return '<div class="dtop"><span class="em">✉︎</span><div><div class="nm">Votre adresse Posthumain dans Outlook</div><div class="st">notice · Infomaniak</div></div><span class="x" data-act="close-doc">✕</span></div>' +
      '<div class="paper"><div class="kick">À faire une seule fois par appareil</div>' +
      '<p>Votre adresse <b>prenom.nom@posthumain.com</b> est hébergée chez Infomaniak. Jonathan vous donne le mot de passe. Vous pouvez aussi lire vos mails sans rien installer sur <b>mail.infomaniak.com</b>.</p>' +
      '<label>Réglages à saisir si Outlook les demande</label><table style="font-size:16px;border-collapse:collapse;margin:6px 0 14px">' +
      row('Type de compte', 'IMAP') + row('Adresse e-mail et nom d’utilisateur', 'votre adresse complète') + row('Mot de passe', 'celui donné par Jonathan') +
      row('Serveur entrant (IMAP)', 'mail.infomaniak.com · port 993 · SSL/TLS') + row('Serveur sortant (SMTP)', 'mail.infomaniak.com · port 465 · SSL/TLS') + row('Authentification SMTP', 'oui, mêmes identifiants') + '</table>' +
      '<label>Outlook sur ordinateur (Windows ou Mac)</label><ol style="margin:6px 0 14px 20px;line-height:1.6"><li>Ouvrez Outlook, puis <b>Paramètres → Comptes → Ajouter un compte</b> (Mac : <b>Outlook → Paramètres → Comptes → +</b>).</li><li>Tapez votre adresse @posthumain.com, puis <b>Continuer</b>.</li><li>Si Outlook propose un fournisseur, choisissez <b>IMAP</b> (ou « Configuration avancée »).</li><li>Saisissez le mot de passe et les serveurs du tableau ci-dessus, puis <b>Continuer</b>.</li></ol>' +
      '<label>Outlook sur iPhone ou Android</label><ol style="margin:6px 0 14px 20px;line-height:1.6"><li>Ouvrez l’app Outlook, touchez votre photo en haut à gauche, puis la roue <b>Paramètres → Ajouter un compte mail</b>.</li><li>Tapez votre adresse @posthumain.com.</li><li>Choisissez <b>IMAP</b>, activez <b>Paramètres avancés</b>, puis remplissez avec le tableau.</li><li>Touchez la coche ✓ en haut à droite.</li></ol>' +
      '<label>Si ça ne marche pas</label><ul style="margin:6px 0 14px 20px;line-height:1.6"><li>« Mot de passe incorrect » : vérifiez les majuscules ; demandez-en un nouveau à Jonathan.</li><li>Les mails ne partent pas : vérifiez le port <b>465</b> et que l’authentification SMTP est activée.</li><li>Outlook.com (navigateur) ne gère pas bien ces adresses : utilisez mail.infomaniak.com ou l’app.</li></ul>' +
      '<p class="lead">Le Writinglab envoie et relève vos mails de son côté : configurer Outlook sert seulement à lire et écrire vous-même hors du lab.</p></div>';
  }
  function docValidation(f) {
    if (!peut(f)) return docFiche(f);
    var w = membre(f.redacteur), branchee = !!w.branchee;
    var okMail = /^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/i.test(f.contact.email || '');
    var ed = (S.vEdit && S.vEdit[f.fiche_id]) || { sujet: f.mail_sujet, corps: f.mail_corps };
    var og = origine(f);
    var h = '<div class="dtop"><span class="em">📮</span><div><div class="nm">Mail à valider</div><div class="st">' + og[0] + ' ' + (og[1] === 'Express' ? 'préparé en express' : og[1] === 'Assistant' ? 'questions de l’Assistant, mail de la Secrétaire' : 'rédigé par la Secrétaire') + ' · lancé par ' + esc(qui(f)) + ' · ' + esc(when(f.maj)) + '</div></div><span class="x" data-act="close-doc">✕</span></div>';
    h += '<div class="paper"><div class="kick">Relisez, corrigez si besoin, puis validez</div>' +
      '<div class="meta">À : <b>' + nomFiche(f) + '</b> ' + (okMail ? '&lt;' + esc(f.contact.email) + '&gt;' + sourceAdresse(liensFiche(f).source) : '<span class="tag a">adresse manquante</span>') + '<br>📰 ' + esc(f.article_titre || 'sans article') + ' · ' + (f.langue === 'en' ? 'en anglais' : 'en français') + '</div>';
    h += dejaHTML(dejaContacte(f.contact.email, f.fiche_id));
    if (!okMail) h += '<div class="warn">Il manque l’adresse e-mail du contact.<label>Adresse e-mail</label><input class="pin" id="wl-v-email" type="email" inputmode="email" placeholder="prenom.nom@universite.edu"><div class="acts"><button data-act="v-email" data-id="' + esc(f.fiche_id) + '">Enregistrer l’adresse</button></div></div>';
    h += '<label>Objet</label><input class="pin sub" id="wl-v-sujet" value="' + esc(ed.sujet) + '">' +
      '<label>Message</label><textarea class="pin big" id="wl-v-corps">' + esc(ed.corps) + '</textarea>' + trBr('wl-v-sujet', 'wl-v-corps', ed.sujet, ed.corps) + sigApercu(f) +
      pjWidget('v:' + f.fiche_id) +
      (branchee ? '' : '<div class="warn">La boîte mail de ' + esc(w.nom || 'cette personne') + ' n’est pas encore branchée : vous pouvez enregistrer, l’envoi viendra plus tard.</div>') +
      '<div class="acts"><button class="go" data-act="v-send" data-id="' + esc(f.fiche_id) + '"' + (okMail && branchee && !S.busy.secretaire ? '' : ' disabled') + '>✅ Valider et envoyer</button>' +
      '<button data-act="v-save" data-id="' + esc(f.fiche_id) + '">💾 Garder mes corrections</button>' +
      '<button data-act="v-redo" data-id="' + esc(f.fiche_id) + '"' + (S.busy.secretaire ? ' disabled' : '') + '>✏️ Autre version</button>' +
      '<button class="red" data-act="archive" data-id="' + esc(f.fiche_id) + '">🗄️ Abandonner</button></div>' +
      '<div id="wl-v-redo" style="display:none"><label>Que faut-il changer ?</label><input class="pin" id="wl-v-consigne" placeholder="ex. plus court, plus chaleureux, ajouter que…"><div class="acts">' + pubWrap('v:' + f.fiche_id, '<button class="go" data-act="v-redo-go" data-id="' + esc(f.fiche_id) + '">Demander la nouvelle version</button>', pubFiche(f)) + '</div></div>' +
      '<p class="lead">Le mail part de l’adresse Posthumain de ' + esc(w.nom || 'la rédaction') + ', seulement quand vous cliquez sur « Valider et envoyer ». Les réponses arriveront dans le Courrier.</p></div>';
    return h;
  }
  // Canal de la réponse (23/10/2026) : déduit par n8n (fil du mail, marqueur « reçue par téléphone ») ou choisi ici ; sans indication,
  // « non précisé » et l'article n'en dira rien. Sert aux citations (le canal est précisé une fois, à la première citation de la personne).
  var CANAL_OPT = [['', 'non précisé'], ['email', '✉️ e-mail'], ['telephone', '📞 téléphone'], ['email+telephone', '✉️ e-mail et 📞 téléphone'], ['personne', '🤝 en personne']];
  function canalNom(c) { var o = CANAL_OPT.filter(function (x) { return x[0] === (c === 'non_precise' ? '' : c); })[0]; return o ? o[1] : 'non précisé'; }
  function canalHTML(f, rw) {
    var c = f.canal && f.canal !== 'non_precise' ? f.canal : '';
    if (!rw) return '<p class="canal-l">Reçue par : ' + esc(canalNom(c)) + '</p>';
    return '<label class="canal-l">Reçue par <select id="wl-canal" data-id="' + esc(f.fiche_id) + '">' + CANAL_OPT.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === c ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
      '<span class="ap-s">' + (f.canal_choisi ? 'choisi à la main' : c ? 'déduit automatiquement' : 'à préciser : sinon, l’article ne dira pas comment la réponse a été obtenue') + '</span></label>';
  }
  function canalChoisir(fid, c) {
    telApi({ action: 'canal', fiche_id: fid, canal: c }).then(function (r) {
      if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'canal non enregistré'), true); return; }
      refresh(true).then(function () { paintDoc(); toast('Canal de la réponse : ' + canalNom(c) + '.'); });
    });
  }
  function docFiche(f) {
    var w = membre(f.redacteur);
    var h = '<div class="dtop"><span class="em">🗂️</span><div><div class="nm">' + esc(f.contact.nom) + '</div><div class="st">' + esc(stLib(f)[1]) + ' · fiche de ' + esc(w.nom) + '</div></div><span class="x" data-act="close-doc">✕</span></div>';
    var rw = peut(f);
    h += '<div class="paper"><div class="kick">Fiche contact ' + tagStatut(f) + ' · ' + origine(f).join(' ') + ' · lancée par ' + esc(qui(f)) + '</div><h1>' + nomFiche(f) + '</h1>' + (liensFiche(f).source ? '<div class="src-w">' + sourceAdresse(liensFiche(f).source) + '</div>' : '') + parcoursHTML(f) + (rw ? '' : lectureSeule('fiche de ' + membre(f.redacteur).nom)) +
      '<div class="meta">' + esc([f.contact.role, f.contact.institution].filter(Boolean).join(', ')) + (f.contact.email ? '<br>✉️ ' + esc(f.contact.email) : '') + '<br>📰 ' + esc(f.article_titre || 'sans article') + (relanceInfo(f) ? '<br>🔁 ' + esc(relanceInfo(f)) : '') + '</div>';
    if (estRebond(f)) h += '<div class="rebond">✉️ <b>Adresse invalide</b> : le mail n’a pas été distribué' + (f.rebond_le ? ' (' + esc(when(f.rebond_le)) + ')' : '') + '.' + (f.rebond_motif ? '<br><span style="opacity:.85">Motif : ' + esc(f.rebond_motif) + '</span>' : '') +
      '<br>Vérifiez l’adresse (page de l’institution, dernière publication), puis écrivez-lui à nouveau depuis la Secrétaire (« Écrire à quelqu’un ») avec la bonne adresse.</div>';
    h += dejaHTML(dejaContacte(f.contact.email, f.fiche_id));
    if (relancePrete(f) && rw) h += relanceBlock(f);
    if (f.statut === 'brouillon' && rw) h += '<div class="acts"><button class="go" data-act="open-valid" data-id="' + esc(f.fiche_id) + '">📮 Relire le mail à valider</button></div>';
    // File d'envoi (02/11/2026) : mail validé qui attend sa place (3 min entre deux premiers mails d'une même boîte, 10 par heure).
    if (f.statut === 'en_file') h += '<div class="lead">⏳ Mail validé, en file d’envoi : il partira tout seul ' + (f.envoi_prevu_le ? 'vers ' + esc(heureTxt(f.envoi_prevu_le)) : 'dans quelques minutes') + ', même si vous fermez le lab (les envois d’une même boîte sont espacés pour ne pas être pris pour du spam).</div>' +
      (rw ? '<div class="acts"><button data-act="file-annuler" data-id="' + esc(f.fiche_id) + '">↩️ Annuler l’envoi (retour en brouillon)</button></div>' : '');
    // 01/12/2026 (Jonathan) : la fiche est rangée en sections repliables, ouvertes ou fermées d'office selon l'avancement (fsOuverte) ;
    // une section fermée n'est pas construite (ni ses chargements : appels enregistrés, traductions…) tant qu'on ne l'ouvre pas.
    var fid = f.fiche_id, apIci = !!(S.appel && S.appel.fiche_id === fid);
    // 💬 Réponse : la réponse reçue (ou l'attente), le téléphone, la réponse collée
    var corpsRep = function () {
      var b = '';
      if (f.reponse) {
        var capS0 = capSuite(), suiteOk = !!(capS0 && rw && catDroit(capS0) && ((((capS0.params || {}).fiche_id || {}).statuts || []).indexOf(f.statut) >= 0));
        b += (f.reponse_le ? '<p class="fs-d">Reçue ' + esc(when(f.reponse_le)) + '</p>' : '') + ccBarre(f.copies, fid, 'cc-choisir', 'cc-repondre', f.contact.nom, suiteOk) + canalHTML(f, rw) + trLu(f.reponse, 'class="txt"') + piecesHTML(f.pieces);
        if (f.statut === 'inséré') b += '<div class="lead">✅ Cité dans l’article :<br>' + nl(f.citation) + '</div>';
      } else if (f.statut === 'envoyé' && rw) {
        b += '<p class="lead">Pas encore de réponse (mail envoyé ' + esc(when(f.envoye_le)) + '). Le Courrier la rangera ici dès qu’elle arrive.</p>' +
          '<div class="acts">' + (relancable(f) && !relancePrete(f) ? '<button data-act="relance" data-id="' + esc(fid) + '"' + (S.busy.secretaire ? ' disabled' : '') + '>🔁 Faire préparer une relance</button>' : '') +
          '<button data-act="ap-ouvrir" data-id="' + esc(fid) + '">📞 Réponse par téléphone</button>' +
          '<button data-act="colle" data-id="' + esc(fid) + '">📝 Réponse reçue ailleurs (autre adresse)</button></div>';
      }
      if (f.reponse && (f.statut === 'a répondu' || f.attente) && rw && !apIci) b += '<div class="acts"><button data-act="ap-ouvrir" data-id="' + esc(fid) + '">📞 Compléter par une réponse au téléphone</button>' +
        (f.statut === 'a répondu' && capTraiter() ? '<button data-act="fiche-traitee" data-id="' + esc(fid) + '" title="Réponse purement logistique, sans contenu à citer : la fiche passe « en attente de réponse »">✓ Marquer comme traitée</button>' : '') + '</div>';
      if (f.attente) b += '<p class="lead">📨 ' + esc(envoiTxt(f)) + ' : en attente de la réponse de ' + esc(f.contact.nom) + '. Sa réponse précédente reste ci-dessus (citations toujours possibles).</p>';
      b += apListeHTML(f, rw) + appelHTML(f);
      if (S.colle) b += '<label>Collez ou résumez la réponse</label><textarea class="pin" id="wl-colle"></textarea><label class="canal-l">Reçue par <select id="wl-colle-canal">' + CANAL_OPT.map(function (o) { return '<option value="' + o[0] + '">' + o[1] + '</option>'; }).join('') + '</select></label><div class="acts"><button class="go" data-act="colle-go" data-id="' + esc(fid) + '">Enregistrer la réponse</button></div>';
      return b;
    };
    if (f.reponse || (f.statut === 'envoyé' && rw) || apIci || S.colle) h += fsSection(f, 'reponse', f.reponse ? 'Sa réponse' : 'Réponse', f.statut === 'inséré' ? '✅ citée' : '', corpsRep);
    if (f.reponse) {
      // ✅ Citations : toujours ouvertes
      h += fsSection(f, 'citations', 'Dans l’article', f.statut === 'inséré' ? '✅ insérée' : '', function () { return f.article_id && rw ? citationBlock(f) : '<p class="lead">Cette fiche n’est liée à aucun article : rattachez-la depuis l’Assistant pour pouvoir insérer la réponse.</p>'; });
      // 🖼️ Encart : ouvert tant que la photo n'est pas validée
      ptCharger(fid);
      h += fsSection(f, 'encart', 'Encart interview', fsEncartFait(f) ? '✅ fait' : '', function () { return portraitBlock(f, rw); });
    }
    // ✉️ Fil : réponses envoyées dans le fil et réponse à rédiger ou à valider
    if (!S.suites) suitesCharger();
    var fil = suitesEnvoyeesHTML(f) + suiteHTML(f, rw), nEnv = fsEnvoyees(f).length;
    if (fil) h += fsSection(f, 'fil', 'Fil de la conversation', fsFilAttente(f) ? '⏳ à valider' : nEnv ? nEnv + ' envoyée' + pl(nEnv) : '', function () { return fil; });
    // ❓ Questions (et le mail envoyé) : toujours ouvertes
    var qe = questionsEnvoyees(f), qo = f.questions || [];
    var traduites = qe.length && qo.length && qe.join('|') !== qo.join('|');
    if (qe.length || qo.length || (f.mail_corps && f.statut !== 'brouillon')) h += fsSection(f, 'questions', 'Questions ' + (f.statut === 'brouillon' ? 'prévues' : 'posées'), (qe.length || qo.length) ? String((qe.length ? qe : qo).length) : '', function () {
      var b = '';
      if (qe.length || qo.length) b += (traduites ? '<p class="fs-d">' + (f.langue === 'en' ? 'En anglais, telles qu’envoyées' : 'Telles qu’envoyées') + '</p>' : '') + '<ol>' + (qe.length ? qe : qo).map(function (q) { return '<li>' + esc(q) + '</li>'; }).join('') + '</ol>' +
        (traduites ? '<details><summary>Version choisie dans le lab</summary><ol>' + qo.map(function (q) { return '<li>' + esc(q) + '</li>'; }).join('') + '</ol></details>' : '');
      if (f.mail_corps && f.statut !== 'brouillon') b += '<details><summary>Le mail envoyé · ' + esc(f.mail_sujet) + '</summary>' + trLu(f.mail_corps, 'class="txt" style="font-size:15px"') + '</details>';
      return b;
    });
    // 🕓 Historique : toujours fermé
    var hist = f.historique || [];
    h += fsSection(f, 'historique', 'Historique', hist.length + ' événement' + pl(hist.length), function () {
      return '<ul class="tl">' + hist.slice().reverse().map(function (e) { return '<li>' + esc(day(e.t) + ' ' + hm(e.t)) + ' — ' + histTxt(e.e) + (e.par && e.par !== 'courrier' ? ' (' + esc(membre(e.par).nom) + ')' : '') + '</li>'; }).join('') + '</ul>';
    });
    if (rw) h += '<div class="acts"><button class="red" data-act="archive" data-id="' + esc(fid) + '">🗄️ Archiver la fiche</button></div>';
    h += '</div>';
    return h;
  }
  // ---------- Sections repliables de la fiche (01/12/2026, règles de Jonathan) ----------
  // Contact : toujours visible (pas une section). Réponse : ouverte, fermée une fois la personne citée. Citations : toujours ouvertes.
  // Encart : ouvert tant que la photo n'est pas validée. Fil : fermé une fois fait (rien à valider ni à rédiger), ouvert sinon.
  // Questions : toujours ouvertes. Historique : toujours fermé. Un clic sur le titre ouvre ou ferme ; ce choix est gardé pour la fiche
  // pendant la session. Ce qu'on est en train de faire (appel, réponse collée, réponse dans le fil) garde sa section ouverte.
  var FS_LIB = { reponse: '💬 Réponse', citations: '✅ Citations', encart: '🖼️ Encart', fil: '✉️ Fil', questions: '❓ Questions', historique: '🕓 Historique' };
  function fsEnvoyees(f) { return ((S.suites && S.suites.l[f.fiche_id]) || {}).envoyees || []; }
  function fsFilAttente(f) { var x = (S.suites && S.suites.l[f.fiche_id]) || {}; return !!x.corps; }
  function fsEncartFait(f) { var r = ptEtat(f.fiche_id); return !!(r && r.portrait && r.portrait.statut === 'validee'); }
  function fsDefaut(f, k) {
    if (k === 'reponse') return f.statut !== 'inséré' || !!(S.appel && S.appel.fiche_id === f.fiche_id) || !!S.colle;
    if (k === 'encart') return !fsEncartFait(f);
    if (k === 'fil') return fsFilAttente(f) || S.suOuvert === f.fiche_id || (f.statut !== 'inséré' && !fsEnvoyees(f).length);
    if (k === 'historique') return false;
    return true; // citations, questions
  }
  function fsOuverte(f, k) {
    if (k === 'fil' && (S.suOuvert === f.fiche_id || fsFilAttente(f))) return true;           // en cours d'écriture ou à valider
    if (k === 'reponse' && ((S.appel && S.appel.fiche_id === f.fiche_id) || S.colle)) return true;
    var m = (S.fsec || {})[f.fiche_id] || {};
    return m[k] !== undefined ? m[k] : fsDefaut(f, k);
  }
  function fsSection(f, k, titre, resume, corps) {
    var o = fsOuverte(f, k), b = o ? String(corps() || '') : '';
    if (o) b = b.replace(/^\s*<h2[^>]*>[\s\S]*?<\/h2>/, '').replace(/<h2(\s|>)/g, '<h3 class="fs-sub"$1').replace(/<\/h2>/g, '</h3>'); // les titres internes deviennent des sous-titres
    return '<section class="fs' + (o ? ' on' : '') + '" data-fs="' + k + '"><h2 class="fs-h" data-act="fs-tog" data-id="' + esc(f.fiche_id) + '|' + k + '" role="button" tabindex="0" aria-expanded="' + o + '">' +
      '<span class="fs-t">' + esc(titre) + '</span>' + (resume ? '<span class="fs-r">' + esc(resume) + '</span>' : '') + '<span class="fs-c" aria-hidden="true">' + (o ? '▾' : '▸') + '</span></h2>' + (o ? '<div class="fs-b">' + b + '</div>' : '') + '</section>';
  }
  function fsBasculer(fid, k, ouvrir) {
    var f = fiche(fid); if (!f) return;
    S.fsec = S.fsec || {}; S.fsec[fid] = S.fsec[fid] || {};
    S.fsec[fid][k] = ouvrir === undefined ? !fsOuverte(f, k) : !!ouvrir;
    paintDoc();
  }
  // Citations (21/10/2026) : l'Assistant (Opus) propose 1 à 5 extraits, chacun à sa place dans l'article (après un paragraphe simple,
  // jamais dans une carte, un encart HTML, une vidéo ou le paywall). Chaque proposition se montre en contexte : paragraphe d'avant (pâle),
  // le bloc tel qu'il apparaîtra, paragraphe d'après (pâle). On insère une à une, ou tout d'un coup.
  // Relance préparée par les coulisses : relue, corrigée si besoin, puis envoyée dans le fil du premier mail.
  function relanceBlock(f) {
    var w = membre(f.redacteur), ed = (S.rEdit && S.rEdit[f.fiche_id]) || { sujet: f.relance_sujet || (/^re\s*:/i.test(f.mail_sujet || '') ? f.mail_sujet : 'Re: ' + (f.mail_sujet || '')), corps: f.relance_corps || '' };
    return '<div class="relance"><h2>⏰ Relance prête</h2><p class="lead" style="margin-top:0">Pas de réponse depuis l’envoi (' + esc(when(f.envoye_le)) + '). La Secrétaire a préparé une relance courte, qui partira <b>dans le même fil</b> que le premier mail. Relisez, corrigez si besoin.</p>' +
      '<label>Objet</label><input class="pin sub" id="wl-r-sujet" value="' + esc(ed.sujet) + '"><label>Message</label><textarea class="pin big" id="wl-r-corps">' + esc(ed.corps) + '</textarea>' + trBr('wl-r-sujet', 'wl-r-corps', ed.sujet, ed.corps) + sigApercu(f) +
      (w.branchee ? '' : '<div class="warn">La boîte mail de ' + esc(w.nom || 'cette personne') + ' n’est pas encore branchée : l’envoi n’est pas possible pour l’instant.</div>') +
      '<div class="acts"><button class="go" data-act="r-send" data-id="' + esc(f.fiche_id) + '"' + (w.branchee && !S.busy.secretaire ? '' : ' disabled') + '>📨 Envoyer la relance</button><button data-act="r-skip" data-id="' + esc(f.fiche_id) + '">Pas maintenant</button></div></div>';
  }
  // ✉️ Réponse dans le fil d'une fiche d'interview (capacité du catalogue dont l'exécuteur wl-tel est « suite_rediger ») :
  // la Secrétaire rédige un brouillon d'après la consigne du membre (écrite ou dictée) ; il s'affiche ici, partira dans le même fil
  // que les échanges après « Valider et envoyer ». Les noms des actions (rédiger, envoyer, écarter, lister) viennent du catalogue.
  function capTraiter() { return (CAT.interne_tel || {}).fiche_traitee ? 'fiche_traitee' : ''; }
  var SU_RELANCE = 'Relance courte et cordiale : rappeler notre dernier message, sans insister, et demander s’il a pu y donner suite.';
  function capSuite() { return (CAT.capacites || []).filter(function (c) { return c.executeur && c.executeur.type === 'tel' && c.executeur.envoi; })[0]; }
  function suitesCharger(force) {
    var c = capSuite(); if (!c || S.suitesLd || (!force && S.suites && Date.now() - S.suites.at < 20000)) return;
    S.suitesLd = true;
    telApi({ action: c.executeur.lister }).then(function (r) {
      S.suitesLd = false; S.suites = { at: Date.now(), l: (r && r.ok && r.suites) || {}, tel: (r && r.telephone) || '' };
      var ae = document.activeElement; if (ae && (ae.tagName === 'TEXTAREA' || ae.tagName === 'INPUT') && /^wl-su-/.test(ae.id || '')) return;
      if (S.doc && S.doc.kind === 'fiche') paintDoc();
    }, function () { S.suitesLd = false; });
  }
  // 👥 Personnes en copie (28/10/2026, demande de Jonathan) : un contact met souvent quelqu'un en copie de sa réponse (« passez par mon
  // assistante »). Elles s'affichent en pastilles sous sa réponse ; un clic propose « Répondre à … » : la réponse dans le fil lui est
  // adressée et le contact passe en copie. Même chose pour le courrier de Julien (l'expéditeur passe en copie).
  // Fiches dont la réponse est arrivée avant la relève des copies (copies === null) : relues une seule fois dans la boîte (wl-tel).
  function ccListe(l) { return (Array.isArray(l) ? l : []).filter(function (c) { return c && c.email; }); }
  function ccNom(c) { return (c && (c.nom || c.email)) || ''; }
  function ccRattraper(f) {
    if (!f || f.copies !== null || !f.reponse) return;
    S.ccRat = S.ccRat || {}; if (S.ccRat[f.fiche_id]) return; S.ccRat[f.fiche_id] = 1;
    var ck = S.clicking; S.clicking = null; // appel de fond : n'occupe pas le bouton qui vient d'être cliqué
    var pr = telApi({ action: 'copies_rattraper', fiche_id: f.fiche_id }); S.clicking = ck;
    pr.then(function (r) {
      if (!r || !r.ok) return; f.copies = r.copies || [];
      if (f.copies.length && S.doc && S.doc.kind === 'fiche' && S.doc.id === f.fiche_id) paintDoc();
    });
  }
  function ccBarre(l, cle, actChoisir, actRepondre, principal, peutRepondre) {
    l = ccListe(l); if (!l.length) return '';
    var h = '<div class="cc-bar"><span>👥 En copie :</span>' + l.map(function (c) {
      return '<button type="button" class="cc-p' + (S.ccOuvert === cle + '|' + c.email ? ' on' : '') + '" data-act="' + actChoisir + '" data-id="' + esc(cle) + '" data-em="' + esc(c.email) + '" title="' + esc(c.email) + '">' + esc(ccNom(c)) + '</button>';
    }).join('');
    var o = l.filter(function (c) { return S.ccOuvert === cle + '|' + c.email; })[0];
    if (o) h += '<div class="cc-pop"><b>' + esc(o.nom || o.email) + '</b>' + (o.nom ? ' &lt;' + esc(o.email) + '&gt;' : '') + (o.champ === 'de' ? '<small>A écrit dans cet échange.</small>' : '') +
      (peutRepondre ? '<div class="acts"><button class="go" data-act="' + actRepondre + '" data-id="' + esc(cle) + '" data-em="' + esc(o.email) + '">↩️ Répondre à ' + esc(o.nom || o.email) + '</button></div><small>La réponse lui sera adressée, et ' + esc(principal) + ' passera en copie, dans le même fil.</small>' : '<small>Lecture seule.</small>') + '</div>';
    return h + '</div>';
  }
  // Destinataire de la réponse dans le fil : choisi par « Répondre à … », sinon celui du dernier échange s'il était adressé à une personne en copie.
  function suDest(f, x) {
    if (S.suDest && S.suDest[f.fiche_id] !== undefined) return S.suDest[f.fiche_id];
    var env = (x && x.envoyees) || [], d = env[env.length - 1];
    return d && d.cc && d.cc.length ? String(d.a || '') : '';
  }
  function ccQui(f, em) { var c = ccListe(f.copies).filter(function (x) { return x.email === em; })[0]; return c ? ccNom(c) : em === String(f.contact.email || '').toLowerCase() ? f.contact.nom : em; }
  // ✉️ Réponses envoyées dans le fil (28/10/2026) : texte complet, destinataire, copies et auteur, visibles par toute l'équipe qui voit
  // la fiche. Les réponses parties avant la conservation du texte sont relues une fois dans les « Éléments envoyés » de la boîte (wl-tel).
  function suiteTexteRattraper(f, e) {
    if (typeof e.corps === 'string' || !e.message_id) return;
    S.suTxt = S.suTxt || {}; var k = f.fiche_id + '|' + e.message_id; if (S.suTxt[k]) return; S.suTxt[k] = 1;
    var ck = S.clicking; S.clicking = null; var pr = telApi({ action: 'suite_texte_rattraper', fiche_id: f.fiche_id, message_id: e.message_id }); S.clicking = ck;
    pr.then(function (r) {
      if (r && r.ok) e.corps = String(r.corps || ''); else e.corpsErr = true;
      if (S.doc && S.doc.kind === 'fiche' && S.doc.id === f.fiche_id) paintDoc();
    });
  }
  function suitesEnvoyeesHTML(f) {
    if (!S.suites) { suitesCharger(); return ''; }
    var env = ((S.suites.l[f.fiche_id] || {}).envoyees) || []; if (!env.length) return '';
    return '<h2>Réponse' + pl(env.length) + ' envoyée' + pl(env.length) + ' dans le fil</h2>' + env.map(function (e) {
      suiteTexteRattraper(f, e);
      var tete = '<div class="meta" style="margin:12px 0 4px">✉️ ' + esc(when(e.le)) + ' · à <b>' + esc(e.a ? ccQui(f, e.a) : f.contact.nom) + '</b>' + (e.a ? ' &lt;' + esc(e.a) + '&gt;' : '') +
        (e.cc && e.cc.length ? ' · en copie : ' + esc(e.cc.map(function (c) { return ccQui(f, c); }).join(', ')) : '') + (e.par ? ' · par ' + esc(membre(e.par).nom) : '') +
        (e.sujet ? '<br>« ' + esc(e.sujet) + ' »' : '') + '</div>';
      var corps = typeof e.corps === 'string' ? (e.corps ? trLu(e.corps, 'class="txt" style="font-size:15px"') : '<p class="lead">Texte introuvable dans les Éléments envoyés de la boîte.</p>')
        : e.corpsErr ? '<p class="lead">Texte indisponible pour l’instant (boîte mail injoignable) : rouvrez la fiche un peu plus tard.</p>' : '<p class="lead">⏳ Récupération du texte dans les Éléments envoyés…</p>';
      return tete + corps;
    }).join('');
  }
  function suiteHTML(f, rw) {
    var c = capSuite(); if (!c || !rw || !catDroit(c)) return '';
    if ((((c.params || {}).fiche_id || {}).statuts || []).indexOf(f.statut) < 0) return '';
    if (!S.suites) { suitesCharger(); return ''; }
    suitesCharger();
    var x = S.suites.l[f.fiche_id] || {}, env = x.envoyees || [], id = esc(f.fiche_id), w = membre(f.redacteur), busy = S.suiteBusy === f.fiche_id, h = '';
    // les réponses déjà envoyées s'affichent en entier dans la fiche (suitesEnvoyeesHTML), plus ici
    if (x.corps && S.suOuvert !== f.fiche_id) {
      var ed = (S.suEdit || {})[f.fiche_id] || { sujet: x.sujet, corps: x.corps };
      return h + '<div class="relance suite"><h2>✉️ Réponse dans le fil, à valider</h2><p class="lead" style="margin-top:0">La Secrétaire a préparé cette réponse' + (x.prete_le ? ' (' + esc(when(x.prete_le)) + ')' : '') + '. Elle partira à <b>' + esc(x.a ? ccQui(f, x.a) + ' <' + x.a + '>' : f.contact.email || '') + '</b>' + (x.cc && x.cc.length ? ' (en copie : ' + esc(x.cc.map(function (e) { return ccQui(f, e); }).join(', ')) + ')' : '') + ', <b>dans le même fil</b> que vos échanges. Relisez, corrigez si besoin.</p>' +
        '<label>Objet</label><input class="pin sub" id="wl-su-sujet" value="' + esc(ed.sujet) + '"><label>Message</label><textarea class="pin big" id="wl-su-corps">' + esc(ed.corps) + '</textarea>' + trBr('wl-su-sujet', 'wl-su-corps', ed.sujet, ed.corps) + sigApercu(f) +
        (w.branchee ? '' : '<div class="warn">La boîte mail de ' + esc(w.nom || 'cette personne') + ' n’est pas encore branchée : l’envoi n’est pas possible pour l’instant.</div>') +
        '<div class="acts"><button class="go" data-act="su-send" data-id="' + id + '"' + (w.branchee && !busy ? '' : ' disabled') + '>' + (busy ? '⏳ Envoi…' : '✅ Valider et envoyer') + '</button>' + (/^Demande de relecture des citations/.test(x.consigne || '') ? '' : '<button data-act="su-refaire" data-id="' + id + '"' + (busy ? ' disabled' : '') + '>✍️ Refaire</button>') + '<button data-act="su-skip" data-id="' + id + '"' + (busy ? ' disabled' : '') + '>🗑️ Écarter</button></div></div>';
    }
    if (S.suOuvert !== f.fiche_id) return h + '<div class="acts"><button data-act="su-ouvrir" data-id="' + id + '">✉️ Répondre dans le fil</button>' +
      (f.attente && relancable(f) ? '<button data-act="su-relance" data-id="' + id + '" title="Plus de 3 jours depuis notre dernier message : relance courte, dans le même fil">🔁 Relancer dans le fil</button>' : '') + '</div>';
    var d = (S.suDraft || {})[f.fiche_id] || { consigne: x.consigne || '', tel: '' };
    var da = suDest(f, x), autre = da && da !== String(f.contact.email || '').toLowerCase(), aQui = autre ? ccQui(f, da) : f.contact.nom;
    return h + '<div class="relance suite"><h2>✉️ Répondre dans le fil</h2>' +
      (autre ? '<div class="cc-dest">À : <b>' + esc(aQui) + '</b> &lt;' + esc(da) + '&gt; · en copie : <b>' + esc(f.contact.nom) + '</b><div class="acts"><button type="button" data-act="su-dest-contact" data-id="' + id + '">Répondre plutôt à ' + esc(f.contact.nom) + '</button></div></div>' : '') +
      '<p class="lead" style="margin-top:0">Dites à la Secrétaire ce qu’il faut répondre à ' + esc(aQui) + ' : remercier, proposer un appel ou une autre formule, fixer un rendez-vous, demander une précision, donner votre numéro… Elle rédige un brouillon : rien ne part sans votre validation.</p>' +
      '<label for="wl-su-consigne">Ce qu’il faut lui dire</label><textarea class="pin" id="wl-su-consigne" rows="3" placeholder="' + (SU_DICTEE.actif() ? '🎙️ Je vous écoute…' : 'Ex. : le remercier, proposer un appel demain à 10 h, ou ses réponses par e-mail sous 48 h') + '">' + esc(d.consigne || '') + '</textarea>' +
      (SU_DICTEE.dispo ? '<div class="acts" style="margin-top:6px"><button type="button" data-act="su-dicter" class="' + (SU_DICTEE.actif() ? 'on' : '') + '">' + (SU_DICTEE.actif() ? '⏹️ Arrêter la dictée' : '🎙️ Dicter') + '</button></div>' : '') +
      '<label for="wl-su-tel">Numéro de téléphone à donner (facultatif)</label><input class="pin" id="wl-su-tel" inputmode="tel" autocomplete="off" value="' + esc(d.tel || '') + '" placeholder="' + (S.suites.tel ? 'votre numéro : ' + esc(S.suites.tel) : 'à renseigner dans Paramètres → Équipe, ou ici') + '">' +
      (S.suites.tel && !d.tel ? '<div class="acts" style="margin-top:6px"><button type="button" data-act="su-montel" data-id="' + id + '">📞 Insérer mon numéro</button></div>' : '') +
      '<div class="acts"><button class="go" data-act="su-rediger" data-id="' + id + '"' + (busy ? ' disabled' : '') + '>' + (busy ? '⏳ La Secrétaire rédige…' : '✍️ Faire rédiger la réponse') + '</button><button data-act="su-fermer" data-id="' + id + '">Annuler</button></div></div>';
  }
  function suiteRediger(fid) {
    var c = capSuite(), f = fiche(fid); if (!c || !f || S.suiteBusy) return;
    if (SU_DICTEE.actif()) SU_DICTEE.arreter();
    var consigne = val('wl-su-consigne').trim(), tel = val('wl-su-tel').trim();
    if (consigne.length < 3) { toast('Dites ce qu’il faut lui répondre (écrit ou dicté).', true); return; }
    S.suDraft = S.suDraft || {}; S.suDraft[fid] = { consigne: consigne, tel: tel }; S.suiteBusy = fid; paintDoc();
    var E = c.executeur;
    work(E.bureau || 'secretaire', E.libelle || 'rédige', telApi({ action: E.action, fiche_id: fid, consigne: consigne, telephone: tel, a: suDest(f, S.suites && S.suites.l[fid]) || '' }).then(function (r) { if (!r || !r.ok) throw new Error((r && r.why) || 'rédaction impossible'); return r; })).then(function (r) {
      S.suiteBusy = null; S.suOuvert = null; delete S.suDraft[fid]; if (S.suEdit) delete S.suEdit[fid];
      var x = S.suites.l[fid] = S.suites.l[fid] || { envoyees: [] }; x.sujet = r.sujet; x.corps = r.corps; x.a = r.a; x.cc = r.cc || []; x.consigne = consigne; x.prete_le = new Date().toISOString();
      paintDoc(); toast('✉️ Réponse prête : relisez-la avant de l’envoyer.'); refresh(true);
    }).catch(function () { S.suiteBusy = null; paintDoc(); });
  }
  function suiteEnvoyer(fid) {
    var c = capSuite(), f = fiche(fid), x = S.suites && S.suites.l[fid]; if (!c || !f || !x || S.suiteBusy) return;
    if (testBloque()) return;
    var su = val('wl-su-sujet').trim(), co = val('wl-su-corps').trim();
    if (!su || !co) { toast('Objet ou message vide.', true); return; }
    confirmer('Envoyer la réponse à ' + (x.a ? ccQui(f, x.a) : f.contact.nom) + ' (' + (x.a || f.contact.email) + ')' + (x.cc && x.cc.length ? ', avec ' + x.cc.map(function (e) { return ccQui(f, e); }).join(', ') + ' en copie' : '') + ' ?\nElle part dans le même fil que vos échanges.').then(function (ok) {
      if (!ok) return;
      S.suEdit = S.suEdit || {}; S.suEdit[fid] = { sujet: su, corps: co }; S.suiteBusy = fid; var aS = x.a ? ccQui(f, x.a) : f.contact.nom; fermerDoc();
      fond({ qui: c.executeur.bureau || 'secretaire', bulle: 'envoie la réponse', texte: '📨 Envoi de la réponse à ' + aS + '…', echec: '⚠️ Réponse pas envoyée à ' + aS,
        rouvrir: function () { openDoc('fiche', fid); },
        p: function () { return telApi({ action: c.executeur.envoi, fiche_id: fid, sujet: su, corps: co, valide: true }).then(function (r) { if (!r || !r.ok) throw new Error((r && r.why) || 'envoi impossible'); return r; }); },
        fait: function (r) {
          S.suiteBusy = null; if (S.suEdit) delete S.suEdit[fid]; S.suites = null; if (S.suDest) delete S.suDest[fid]; if (S.citS[fid]) citCharger(fid, true);
          refresh(true).then(function () { if (S.doc && S.doc.id === fid) paintDoc(); });
          return 'Réponse envoyée à ' + (r.a ? ccQui(f, r.a) : f.contact.nom) + (r.cc && r.cc.length ? ' (copie : ' + r.cc.map(function (e) { return ccQui(f, e); }).join(', ') + ')' : '') + ', dans le fil.';
        } }).catch(function () { S.suiteBusy = null; if (S.doc && S.doc.id === fid) paintDoc(); });
    });
  }
  function sigApercu(f) {
    var sg = S.sigs && S.sigs[f.redacteur]; if (!sg) return '';
    var lg = f.langue === 'en' ? 'en' : 'fr';
    return '<div class="sigprev"><div class="kd">Signature ajoutée à l’envoi · ' + (lg === 'en' ? 'English' : 'français') + '</div>' + (sg[lg] || '') + '</div>';
  }
  // 31/10/2026 (Jonathan, Valisoa) : les propositions sont gardées par fiche sur le serveur (fonction wl-citations) : on les retrouve
  // après une fermeture, un redémarrage ou sur un autre appareil. Chaque passage est un paragraphe normal (citation entre « » dans
  // la phrase, personne présentée une seule fois) ; un exergue au plus dans l'article. Relecture par le contact : mail au texte fixe
  // préparé dans le fil, puis validée par le contact, ou validée automatiquement 7 jours après l'envoi sans réponse (tracé dans la fiche).
  // Insérer sans attendre reste possible : c'est noté dans la fiche.
  S.citS = {};
  function citDepuis(fid, cit) {
    var l = (cit && cit.props) || []; if (!l.length) return null;
    var o = { fid: fid, ins: l.map(function (x) { var y = {}; for (var k in x) y[k] = x[k]; if (!y.texte) y.texte = [y.intro, y.citation].filter(Boolean).join(' '); return y; }), open: {}, fait: {}, skip: {}, done: '' };
    o.ins.forEach(function (x, k) { if (x.fait) o.fait[k] = true; if (x.skip) o.skip[k] = true; });
    var k0 = o.ins.findIndex(function (x, k) { return !o.fait[k] && !o.skip[k]; }); if (k0 >= 0) o.open[k0] = true;
    return o;
  }
  function citCharger(fid, force) {
    var e = S.citS[fid]; if (e && (e.ld || (!force && Date.now() - e.at < 60000))) return;
    S.citS[fid] = { cit: e ? e.cit : null, peut: e ? e.peut : false, at: Date.now(), ld: true };
    citApi({ action: 'citations_lire', fiche_id: fid }).then(function (r) {
      S.citS[fid] = { cit: (r && r.ok && r.cit) || null, peut: !!(r && r.peut), at: Date.now(), ld: false };
      if (!(S.cit && S.cit.fid === fid && S.cit.ins)) { var o = citDepuis(fid, S.citS[fid].cit); if (o) S.cit = o; }
      if (S.doc && S.doc.kind === 'fiche' && S.doc.id === fid) paintDoc();
    }, function () { S.citS[fid] = { cit: e ? e.cit : null, peut: false, at: Date.now(), ld: false }; });
  }
  function citProps(C) { return C.ins.map(function (x, k) { var y = {}; for (var j in x) y[j] = x[j]; y.fait = !!C.fait[k]; y.skip = !!C.skip[k]; return y; }); }
  function citSauver(fid, nouvelles, C0) {
    var C = C0 || S.cit; if (!C || C.fid !== fid || !C.ins) return Promise.resolve();
    clearTimeout(S.citT);
    return citApi({ action: 'citations_enregistrer', fiche_id: fid, props: citProps(C), nouvelles: !!nouvelles }).then(function (r) {
      if (r && r.ok) { S.citS[fid] = { cit: r.cit, peut: r.peut, at: Date.now(), ld: false }; if (nouvelles) paintDoc(); }
      else toast('⚠️ Propositions non enregistrées : ' + ((r && r.why) || 'erreur'), true);
    }, function (e) { toast('⚠️ Propositions non enregistrées : ' + e.message, true); });
  }
  function citSauverPlusTard(fid) { var C = S.cit; clearTimeout(S.citT); S.citT = setTimeout(function () { citSauver(fid, false, C); }, 1200); }
  function citEtat(fid) { var e = S.citS[fid]; return (e && e.cit) || null; }
  function citAutoLe(c) { if (!c || !c.envoyee_le) return null; return new Date(Math.max(new Date(c.envoyee_le).getTime() + 7 * 864e5, c.echeance ? new Date(c.echeance).getTime() : 0)); }
  // Texte gardé dans l'historique à l'insertion (et dans la confirmation) : d'où vient l'accord du contact.
  function citValTxt(f) {
    var c = citEtat(f.fiche_id), nom = f.contact.nom;
    if (!c || c.etat === 'proposees') return 'sans relecture de ' + nom;
    if (c.etat === 'validees') return 'validées par ' + nom + ' le ' + day(c.validee_le);
    if (c.etat === 'auto_validees') return 'auto-validées par non-réponse le ' + day(c.validee_le) + ' (relecture demandée à ' + nom + ' le ' + day(c.envoyee_le) + ')';
    return c.envoyee_le ? 'insérées sans attendre la relecture demandée à ' + nom + ' le ' + day(c.envoyee_le) : 'insérées avant l’envoi de la demande de relecture à ' + nom;
  }
  function citValide(f) { var c = citEtat(f.fiche_id); return !!c && (c.etat === 'validees' || c.etat === 'auto_validees'); }
  function citValHTML(f) {
    var c = citEtat(f.fiche_id), nom = esc(f.contact.nom), id = esc(f.fiche_id), b = !!S.busy.secretaire;
    if (!c) return '';
    var h = '<div class="cv">';
    if (c.etat === 'proposees') {
      h += '<b>📝 Relecture par ' + nom + '</b><p>Faites relire ces passages avant de les insérer : la Secrétaire prépare dans le fil un mail qui les reprend mot pour mot, avec une date limite à 7 jours. Sans réponse à cette date, ils seront validés automatiquement (noté dans la fiche).</p>' +
        '<div class="acts"><button class="go" data-act="cv-demander" data-id="' + id + '"' + (b ? ' disabled' : '') + '>📮 Demander la relecture à ' + nom + '</button><button data-act="cv-deja" data-id="' + id + '">📨 Je les lui ai déjà envoyés</button></div>';
    } else if (c.etat === 'a_valider') {
      var x = S.suites && S.suites.l[f.fiche_id], attend = !c.envoyee_le && x && x.corps, auto = citAutoLe(c);
      var repondu = c.envoyee_le && f.reponse_le && new Date(f.reponse_le) > new Date(c.envoyee_le);
      if (!c.envoyee_le) h += attend ? '<b>📮 Mail de relecture prêt</b><p>Il attend votre « Valider et envoyer » plus bas, dans le fil. Le délai de 7 jours démarre à l’envoi.</p>'
        : '<b>📮 Relecture demandée, mail pas encore parti</b><p>Le mail de relecture a été écarté ou n’est pas encore prêt.</p><div class="acts"><button data-act="cv-demander" data-id="' + id + '"' + (b ? ' disabled' : '') + '>📮 Le préparer à nouveau</button></div>';
      else if (repondu) h += '<b>📬 ' + nom + ' a répondu le ' + esc(day(f.reponse_le)) + '</b><p>Lisez sa réponse ci-dessus : s’il valide, cliquez « ' + nom + ' a validé » ; s’il demande des changements, corrigez les passages concernés avant d’insérer.</p>';
      else h += '<b>⏳ Relecture demandée le ' + esc(day(c.envoyee_le)) + '</b><p>Sans réponse de ' + nom + ', les passages seront validés automatiquement le <b>' + esc(day(auto)) + '</b> (noté dans la fiche). Vous pouvez aussi insérer sans attendre.</p>';
      h += '<div class="acts"><button class="go" data-act="cv-validee" data-id="' + id + '">✅ ' + nom + ' a validé</button><button data-act="cv-annuler" data-id="' + id + '">↺ Annuler la demande</button></div>';
    } else if (c.etat === 'validees') h += '<b>✅ Validés par ' + nom + '</b> le ' + esc(day(c.validee_le)) + '.';
    else h += '<b>✅ Validés automatiquement</b> le ' + esc(day(c.validee_le)) + ' : pas de réponse de ' + nom + ' 7 jours après l’envoi de la relecture (' + esc(day(c.envoyee_le)) + '). C’est noté dans la fiche ; s’il se manifeste après, on corrigera.';
    return h + '</div>';
  }
  function citationBlock(f) {
    citCharger(f.fiche_id);
    if (!(S.cit && S.cit.fid === f.fiche_id && S.cit.ins)) { var o = citDepuis(f.fiche_id, citEtat(f.fiche_id)); if (o && !(S.cit && S.cit.fid === f.fiche_id)) S.cit = o; }
    var c = S.cit && S.cit.fid === f.fiche_id ? S.cit : null, busy = !!S.busy.assistant, ok = citValide(f);
    var h = '<h2>Dans l’article</h2>';
    if (!c || !c.ins) return h + '<p class="lead">L’Assistant lit l’article, choisit les passages les plus forts de la réponse et les rédige comme dans un article de presse : la citation entre « » dans la phrase, la personne présentée une seule fois. Il corrige l’orthographe et la ponctuation sans toucher aux propos (et traduit si besoin), puis propose l’endroit idéal pour chacun.</p>' +
      '<div class="acts"><button class="go" data-act="cit" data-id="' + esc(f.fiche_id) + '"' + (busy || (c && !c.ins) ? ' disabled' : '') + '>✨ Proposer les emplacements dans l’article</button></div>' + chapoBlock(f);
    var reste = c.ins.filter(function (x, k) { return !c.fait[k] && !c.skip[k]; }).length;
    h += '<p class="lead">' + c.ins.length + ' passage' + pl(c.ins.length) + ' proposé' + pl(c.ins.length) + ', chacun à sa place. Ils restent ici même si vous fermez la fiche. Dépliez pour voir le passage tel qu’il apparaîtra, ajustez si besoin.</p>';
    if (reste) h += citValHTML(f);
    var cut = function (t, n, fin) { t = String(t || ''); return t.length <= n ? t : fin ? '… ' + t.slice(-n) : t.slice(0, n) + ' …'; };
    var lib1 = ok ? '✅ Insérer celle-ci' : '⏩ Insérer sans attendre';
    h += c.ins.map(function (x, k) {
      var ouvert = !!c.open[k], fait = !!c.fait[k], skip = !!c.skip[k];
      var hd = '<div class="cit-h" data-act="cit-tog" data-i="' + k + '"><span class="cit-n">' + (k + 1) + '</span><span class="cit-t">' + esc(cut(x.texte, 70)) + '<small>après « ' + esc(cut(x.avant, 60)) + ' »</small></span>' +
        (fait ? '<span class="tag g">✅ insérée</span>' : skip ? '<span class="tag">écartée</span>' : '') + '<span class="cit-c">' + (ouvert ? '▾' : '▸') + '</span></div>';
      if (!ouvert) return '<div class="cit' + (fait ? ' done' : '') + (skip ? ' skip' : '') + '">' + hd + '</div>';
      var corps = '<div class="ctx">' + esc(cut(x.avant, 260, true)) + '</div>' +
        '<div class="neo"><p>' + esc(x.texte) + '</p>' + (x.encart && x.encart_citation ? '<blockquote>' + esc(x.encart_citation) + '</blockquote>' : '') + '</div>' +
        (x.ensuite ? '<div class="ctx">' + (x.ensuite_type && x.ensuite_type !== 'paragraphe' ? '<span class="kd">' + esc(x.ensuite_type) + '</span> ' : '') + esc(cut(x.ensuite, 220)) + '</div>' : '<div class="ctx">— fin de l’article —</div>') +
        '<div class="cit-meta">' + (x.note ? '✍️ ' + esc(x.note) : '✍️ texte repris tel quel') + (x.encart ? '<br>🔖 Exergue : la phrase est reprise en encart (un seul par article)' : '') + (x.pourquoi ? '<br>📍 ' + esc(x.pourquoi) : '') +
        (x.attribution && !x.fait ? '<br>🪪 Ancienne proposition : signature d’origine « ' + esc(x.attribution) + ' ». Si la personne n’est pas encore présentée dans l’article, intégrez son nom et sa fonction à la phrase (une seule fois).' : '') + '</div>';
      if (!fait) corps += '<details class="cit-ed"' + (x.attribution ? ' open' : '') + '><summary>Modifier le texte</summary><label>Paragraphe inséré</label><textarea class="pin" style="min-height:120px" data-cp="' + k + ':texte">' + esc(x.texte || '') + '</textarea>' +
        (x.encart_citation ? '<label>Phrase en exergue</label><input class="pin" data-cp="' + k + ':encart_citation" value="' + esc(x.encart_citation || '') + '"><label class="muted" style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" data-cpx="' + k + '"' + (x.encart ? ' checked' : '') + '> la reprendre en exergue (un seul par article)</label>' : '') +
        '<div class="acts"><button data-act="cit-maj" data-i="' + k + '">Voir le résultat</button></div></details>' +
        '<div class="acts"><button class="go" data-act="cit-one" data-id="' + esc(f.fiche_id) + '" data-i="' + k + '"' + (S.busy.marbre ? ' disabled' : '') + '>' + lib1 + '</button><button data-act="cit-skip" data-i="' + k + '">' + (skip ? '↺ Reprendre' : 'Écarter') + '</button></div>';
      return '<div class="cit open' + (fait ? ' done' : '') + (skip ? ' skip' : '') + '">' + hd + '<div class="cit-b">' + corps + '</div></div>';
    }).join('');
    h += '<div class="acts">' + (reste ? '<button class="go" data-act="cit-all" data-id="' + esc(f.fiche_id) + '"' + (S.busy.marbre ? ' disabled' : '') + '>' + (ok ? '✅ Tout insérer (' + reste + ')' : '⏩ Tout insérer sans attendre (' + reste + ')') + '</button>' : '') +
      '<button data-act="cit" data-id="' + esc(f.fiche_id) + '"' + (busy ? ' disabled' : '') + '>↻ Autres propositions</button></div>';
    if (c.done) h += '<p class="lead">✅ Inséré. <a href="' + esc(c.done) + '" target="_blank" rel="noopener">Ouvrir l’article dans Ghost</a></p>';
    return h + chapoBlock(f);
  }
  // Une fois au moins une citation insérée : proposer d'évoquer les experts interviewés dès le début de l'article (partie gratuite),
  // pour montrer le sérieux de l'enquête et donner envie de lire (et de s'abonner). On ajoute une phrase, on ne réécrit rien.
  function expertsCites(aid) {
    return D().fiches.filter(function (x) { return x.article_id === aid && x.statut === 'inséré'; }).map(function (x) { return { nom: x.contact.nom, role: x.contact.role, institution: x.contact.institution }; });
  }
  // 04/11/2026 (Jonathan) : la mention en début d'article n'est plus un bouton facultatif. Dès qu'un article a une citation insérée et
  // aucune mention, l'Assistant la PROPOSE de lui-même (une fois par article et par session) ; la journaliste n'a plus qu'à la valider.
  // Avant : ajoutée sur 2 articles sur 4 (« 22 000 qubits » : l'interview n'apparaissait qu'au 15e paragraphe).
  function chapoFaite(aid) {
    return D().fiches.some(function (x) { return x.article_id === aid && (x.historique || []).some(function (e) { return /^experts évoqués en début/.test(String((e && e.e) || '')); }); });
  }
  function chapoProposer(fc) {
    if (!fc) return;
    S.chapo = { aid: fc.article_id, props: null, fait: {} }; paintDoc();
    work('assistant', 'cherche où évoquer les experts', api('chapo', { article_id: fc.article_id, experts: expertsCites(fc.article_id) })).then(function (r) {
      if (S.chapo && S.chapo.aid === fc.article_id) S.chapo.props = r.propositions || []; paintDoc();
    }, function () { S.chapo = null; paintDoc(); });
  }
  function chapoBlock(f) {
    var ex = expertsCites(f.article_id), ch = S.chapo && S.chapo.aid === f.article_id ? S.chapo : null;
    if (!ex.length) return '';
    var faite = chapoFaite(f.article_id);
    S.chapoAuto = S.chapoAuto || {};
    if (!ch && !faite && !S.chapoAuto[f.article_id] && !S.busy.assistant) { S.chapoAuto[f.article_id] = 1; setTimeout(function () { chapoProposer(f); }, 0); }
    var h = '<div class="chapo"><div class="ch-t">💡 Mettre en avant les interviews dès le début</div><div class="ch-s">' + esc(ex.map(function (x) { return x.nom; }).join(', ')) + ' ' + (ex.length > 1 ? 'sont cités' : 'est cité') + ' dans l’article. Le dire dans les premiers paragraphes (partie gratuite) montre le sérieux de l’enquête et donne envie de lire la suite.</div>';
    if (!ch && faite) return h + '<div class="acts"><span class="tag g">✅ déjà évoqué' + (ex.length > 1 ? 's' : '') + ' en début d’article</span> <button data-act="chapo" data-id="' + esc(f.fiche_id) + '"' + (S.busy.assistant ? ' disabled' : '') + '>✨ Proposer une autre mention</button></div></div>';
    if (ch && !ch.props) return h + '<div class="ch-s">⏳ L’Assistant prépare une mention à valider…</div></div>';
    if (!ch) return h + '<div class="acts"><button class="go" data-act="chapo" data-id="' + esc(f.fiche_id) + '"' + (S.busy.assistant ? ' disabled' : '') + '>✨ Proposer une mention</button></div></div>';
    h += ch.props.map(function (x, k) {
      var fait = ch.fait[k];
      var bloc = x.mode === 'apres' ? '<div class="ctx">' + esc(x.avant) + '</div><div class="neo"><p>' + esc(x.texte) + '</p></div>' : '<div class="neo"><p>' + esc(x.avant) + ' <mark>' + esc(x.texte) + '</mark></p></div>';
      return '<div class="cit open' + (fait ? ' done' : '') + '"><div class="cit-b" style="padding-top:12px">' + bloc + (x.ensuite ? '<div class="ctx">' + esc(String(x.ensuite).slice(0, 200)) + ' …</div>' : '') +
        '<div class="cit-meta">' + (x.mode === 'apres' ? '➕ nouveau court paragraphe' : '➕ phrase ajoutée à la fin du paragraphe') + (x.pourquoi ? ' · ' + esc(x.pourquoi) : '') + '</div>' +
        '<details class="cit-ed"><summary>Modifier la phrase</summary><textarea class="pin" style="min-height:70px" data-ch="' + k + '">' + esc(x.texte) + '</textarea><div class="acts"><button data-act="cit-maj">Voir le résultat</button></div></details>' +
        '<div class="acts">' + (fait ? '<span class="tag g">✅ ajoutée à l’article</span>' : '<button class="go" data-act="chapo-ok" data-id="' + esc(f.fiche_id) + '" data-i="' + k + '"' + (S.busy.marbre ? ' disabled' : '') + '>✅ Ajouter à l’article</button>') + '</div></div></div>';
    }).join('');
    return h + '<div class="acts"><button data-act="chapo" data-id="' + esc(f.fiche_id) + '"' + (S.busy.assistant ? ' disabled' : '') + '>↻ Autre proposition</button></div></div>';
  }

  // ---------- actions ----------
  function toast(t, bad) { PHL.toast(S.root, t, bad); }
  // ---------- Travaux en arrière-plan (01/12/2026, demande de Jonathan) ----------
  // On ne savait jamais si on pouvait fermer une fenêtre pendant un envoi. Pour les actions dont on attend seulement la confirmation
  // (envoyer un mail, une relance, une réponse dans le fil, pousser une relecture dans Ghost, archiver…), la fenêtre se ferme tout de suite
  // et une pastille translucide suit le travail : roue qui tourne, puis ✓, ou ⚠️ avec « Rouvrir » (rien n'est perdu : les textes corrigés
  // restent en mémoire tant que l'envoi n'a pas réussi). Tant qu'un travail tourne, quitter la page demande confirmation.
  // Pas pour ce qu'on veut regarder se faire (préparation des interviews, propositions de l'IA) : là, on reste dans la fenêtre.
  // fond({ texte, fait(r) → texte, echec, qui?, bulle?, rouvrir?: function, p: function (t) → promesse })
  S.fonds = [];
  function fond(o) {
    var t = { id: uid(), txt: o.texte, etat: 'cours', rouvrir: o.rouvrir || null };
    t.maj = function (x) { t.txt = x; fondPeindre(); };
    S.fonds.push(t); if (o.qui) { S.busy[o.qui] = o.bulle || o.texte; paintFloor(); }
    fondPeindre();
    var fin = function () { if (o.qui) { delete S.busy[o.qui]; paintFloor(); paintPanel(); if (S.doc) paintDoc(); } };
    return Promise.resolve().then(function () { return o.p(t); }).then(function (r) {
      if (r && r.ok === false) throw new Error(r.why || 'le Writinglab ne répond pas');
      fin(); t.etat = 'ok'; t.txt = o.fait(r); fondPeindre(); setTimeout(function () { fondRetirer(t.id); }, 5000); return r;
    }, function (e) {
      fin(); t.etat = 'ko'; t.txt = String(o.echec || 'Échec').replace(/^⚠️\s*/, '') + ' : ' + ((e && e.message) || 'connexion perdue'); fondPeindre(); throw e;
    });
  }
  function fondsEnCours() { return S.fonds.some(function (t) { return t.etat === 'cours'; }); }
  function fondPeindre() {
    var c = S.root && S.root.querySelector('.fonds'); if (!c) return;
    c.innerHTML = S.fonds.map(function (t) {
      return '<div class="fond ' + t.etat + '" data-fd="' + t.id + '" role="status"><span class="fd-ic">' + (t.etat === 'cours' ? '<span class="fd-rd"></span>' : t.etat === 'ok' ? '✅' : '⚠️') + '</span>' +
        '<span class="fd-t">' + esc(t.txt) + (t.etat === 'cours' ? '<span class="fd-s">Vous pouvez continuer : gardez juste le lab ouvert.</span>' : '') + '</span>' +
        (t.etat === 'ko' && t.rouvrir ? '<button type="button" class="fd-b" data-act="fond-rouvrir" data-id="' + t.id + '">Rouvrir</button>' : '') +
        (t.etat !== 'cours' ? '<button type="button" class="fd-b x" data-act="fond-x" data-id="' + t.id + '" aria-label="Fermer">✕</button>' : '') + '</div>';
    }).join('');
  }
  function fondRetirer(id) {
    var e = S.root && S.root.querySelector('.fond[data-fd="' + id + '"]'); if (e) e.classList.add('out');
    setTimeout(function () { S.fonds = S.fonds.filter(function (t) { return t.id !== id; }); fondPeindre(); }, e ? 300 : 0);
  }
  function rien() { /* l'échec est affiché dans la pastille */ }
  window.addEventListener('beforeunload', function (e) {
    if (fondsEnCours() || S.prepVif > 0) { e.preventDefault(); e.returnValue = 'Un envoi ou une préparation est encore en cours dans le lab.'; return e.returnValue; }
  });
  // ---------- Menu des sections d'une fiche (01/12/2026, demande de Jonathan) ----------
  // Une fiche contient beaucoup de choses (réponse, citations, encart, fil, questions, historique) : un menu collé sous l'en-tête de la
  // fenêtre amène à chaque section d'un clic (défilement doux) et montre où l'on est. Construit depuis les titres présents : une section
  // qui n'apparaît pas encore dans la fiche n'a pas de bouton. Sans au moins 3 sections, pas de menu.
  var FNAV = [[/^(sa )?réponse(\s|$|·)/i, '💬 Réponse'], [/^dans l.article/i, '✅ Citations'], [/^encart interview/i, '🖼️ Encart'], [/relance prête/i, '⏰ Relance'],
    [/dans le fil/i, '✉️ Fil'], [/^questions/i, '❓ Questions'], [/^historique/i, '🕓 Historique']];
  function docNav(el) {
    var top = el.querySelector('.dtop'), p = el.querySelector('.paper'); if (!top || !p) return;
    var secs = [{ el: p, lib: '📇 Contact' }], vus = { '📇 Contact': 1 }, fss = p.querySelectorAll('[data-fs]');
    if (fss.length) Array.prototype.forEach.call(fss, function (x) { var k = x.getAttribute('data-fs'); secs.push({ el: x, lib: FS_LIB[k] || k, fs: k, ferme: !x.classList.contains('on') }); });
    else Array.prototype.forEach.call(p.querySelectorAll('h2, #wl-appel'), function (h) {
      var txt = (h.textContent || '').trim(), lib = h.id === 'wl-appel' ? '📞 Appel' : '';
      if (!lib) FNAV.some(function (x) { if (x[0].test(txt)) { lib = x[1]; return true; } return false; });
      if (!lib) lib = txt.length > 20 ? txt.slice(0, 19) + '…' : txt;
      if (!lib || vus[lib]) return; vus[lib] = 1; secs.push({ el: h, lib: lib });
    });
    el._fsecs = null;
    if (secs.length < 3) return;
    top.insertAdjacentHTML('afterend', '<nav class="fnav" aria-label="Sections de la fiche"><div class="fnav-in">' + secs.map(function (x, k) { return '<button type="button" class="fnav-b' + (x.ferme ? ' ferme' : '') + '" data-act="fsec" data-id="' + k + '">' + esc(x.lib) + '</button>'; }).join('') + '</div></nav>');
    el.style.setProperty('--dtoph', top.offsetHeight + 'px');
    el._fsecs = secs; fnavActif(el);
    if (!el._fnavEc) { el._fnavEc = true; el.addEventListener('scroll', function () { if (el._fnavRaf) return; el._fnavRaf = requestAnimationFrame(function () { el._fnavRaf = 0; fnavActif(el); }); }, { passive: true }); }
  }
  function fnavDecalage(el) { var t = el.querySelector('.dtop'), n = el.querySelector('.fnav'); return (t ? t.offsetHeight : 0) + (n ? n.offsetHeight : 0) + 12; }
  function fnavActif(el) {
    var secs = el._fsecs, n = el.querySelector('.fnav'); if (!secs || !n) return;
    var base = el.getBoundingClientRect().top + fnavDecalage(el) + 4, k = 0;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 4) k = secs.length - 1; // tout en bas : la dernière section
    else secs.forEach(function (x, i) { if (i && x.el.isConnected && x.el.getBoundingClientRect().top <= base) k = i; });
    Array.prototype.forEach.call(n.querySelectorAll('.fnav-b'), function (b, i) {
      var on = i === k; if (b.classList.contains('on') !== on) { b.classList.toggle('on', on); if (on && b.scrollIntoView) { var r = b.parentNode; r.scrollLeft = b.offsetLeft - (r.clientWidth - b.offsetWidth) / 2; } }
    });
  }
  function fnavAller(k) {
    var el = S.root.querySelector('.doc'), x = el && el._fsecs && el._fsecs[k]; if (!x) return;
    if (x.fs && x.ferme && S.doc) { fsBasculer(S.doc.id, x.fs, true); var nx = el.querySelector('[data-fs="' + x.fs + '"]'); if (nx) { el._fsecs[k] = x = { el: nx, lib: x.lib, fs: x.fs }; } }
    if (!x.el.isConnected) return;
    var y = k ? x.el.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - fnavDecalage(el) : 0;
    try { el.scrollTo({ top: Math.max(0, y), behavior: 'smooth' }); } catch (e) { el.scrollTop = Math.max(0, y); }
  }
  function pickArt(id) {
    S.art = id; LS.set('wl-article', id); loadDraft();
    var a = art(id); toast('📰 Article en cours : ' + (a ? a.titre : ''));
    render();
    if (S.panel === 'encours') paintPanel();
    else if (S.panel === 'articles' || S.panel === 'marbre') openPanel('assistant');
  }
  // ---------- Pièces (récompenses des rédactrices, calculées côté Supabase sur preuves) ----------
  function chargerPieces() {
    if (typeof pushApi !== 'function') return;
    pushApi({ action: 'pieces' }).then(function (r) {
      if (!r || !r.ok) return;
      var avant = S.pieces, me = D().me.id;
      S.pieces = r;
      var vus = (LS.get('wl-pieces-vues') || '').split(',');
      var neuves = (r.pieces || []).filter(function (p) { return p.membre === me && p.statut === 'acquis' && vus.indexOf(String(p.id)) < 0; });
      if (avant && neuves.length) neuves.forEach(function (p) { fete(p); });
      var anc = {}; ((avant && avant.pieces) || []).forEach(function (p) { anc[p.id] = 1; });
      var nv = avant ? (r.pieces || []).filter(function (p) { return !anc[p.id] && p.statut === 'acquis'; }) : [];
      if (nv.length) { S.caisseAnim = {}; nv.forEach(function (p) { S.caisseAnim[p.membre] = 1; }); setTimeout(function () { S.caisseAnim = null; paintFloor(); }, 2600); }
      paintFloor(); if (S.panel === 'compta') paintPanel();
      LS.set('wl-pieces-vues', (r.pieces || []).filter(function (p) { return p.membre === me; }).map(function (p) { return p.id; }).join(','));
      var tp = S.root && S.root.querySelector('.top'); if (tp) tp.innerHTML = header();
      if (S.doc && (S.doc.kind === 'pieces' || S.doc.kind === 'fiche')) paintDoc();
    }).catch(function () {});
  }
  function totalPieces(id) { return ((S.pieces && S.pieces.totaux) || {})[id] || 0; }
  function pieceDe(fid) { return ((S.pieces && S.pieces.pieces) || []).filter(function (p) { return p.fiche_id === fid; })[0] || null; }
  function verifiee(fid) { return ((S.pieces && S.pieces.verifiees) || []).indexOf(fid) >= 0; }
  function fete(p) {
    var el = document.createElement('div'); el.className = 'fete';
    el.innerHTML = '<div class="fete-c">🪙</div><div class="fete-t">+' + p.montant + ' pièces</div><div class="fete-s">Parcours complet avec ' + esc(p.contact || 'votre contact') + '</div>';
    S.root.appendChild(el); setTimeout(function () { el.classList.add('out'); }, 2600); setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 3200);
  }
  var PST2 = { acquis: ['🪙', 'acquises', 'g'], a_verifier: ['🔍', 'à vérifier par le rédacteur en chef', 'a'], annule: ['✖️', 'annulées', ''], manque: ['⏳', 'créneau manqué', ''] };
  // ---------- Paramètres (21/10/2026) : notifications, signature des mails FR/EN (gras, italique, liens), dictée, mode récompense (chef) ----------
  var WEBMAILS = [['Gmail', ['gmail.com', 'googlemail.com']], ['Outlook / Hotmail / Live', ['outlook.com', 'hotmail.com', 'hotmail.fr', 'live.com', 'live.fr', 'msn.com']], ['Yahoo', ['yahoo.com', 'yahoo.fr']], ['iCloud', ['icloud.com', 'me.com']],
    ['Proton', ['proton.me', 'protonmail.com']], ['GMX / Web.de', ['gmx.com', 'gmx.fr', 'gmx.ch', 'gmx.de', 'web.de']], ['Fournisseurs français (Orange, Free, SFR, La Poste, Wanadoo)', ['orange.fr', 'free.fr', 'sfr.fr', 'laposte.net', 'wanadoo.fr']],
    ['Bluewin (Suisse)', ['bluewin.ch']], ['Autres (AOL, Mail.com, Yandex, Tutanota, Zoho)', ['aol.com', 'mail.com', 'yandex.com', 'tutanota.com', 'zoho.com']]];
  function majTop() { var tp = S.root && S.root.querySelector('.top'); if (tp) tp.innerHTML = header(); }
  // Mode clair / sombre : le même réglage que tout posthumain.com (cookie tlj_theme, piloté par shared/theme-mode.js).
  var THEME = PHL.theme({ root: function () { return S.root; }, classe: 'wl-clair', feuille: 'wl-clair-css', change: function () { try { if (S.data) majTop(); } catch (e) { /* rien */ } } });
  function modeClair() { return THEME.clair(); }
  function appliquerTheme() { THEME.appliquer(); }
  function basculerTheme() { THEME.basculer(); }
  function chargerParams() {
    if (S.paramP) return S.paramP;
    S.paramP = pushApi({ action: 'parametres' }).then(function (r) {
      S.paramP = null;
      if (!r || !r.ok) return;
      S.params = r; S.sigDraft = S.sigDraft || { fr: r.signature.fr, en: r.signature.en };
      return pushApi({ action: 'signatures' }).then(function (x) { if (x && x.ok) S.sigs = x.signatures; if (S.panel === 'parametres') paintPanel(); if (S.doc) paintDoc(); });
    }).catch(function () { S.paramP = null; });
    return S.paramP;
  }
  function sw(act, on, off) { return '<button type="button" class="sw' + (on ? ' on' : '') + '" data-act="' + act + '"' + (off ? ' disabled' : '') + ' aria-pressed="' + (on ? 'true' : 'false') + '"><i></i></button>'; }
  function sigLire() { var e = S.root.querySelector('#wl-sig'); if (e && S.sigDraft) S.sigDraft[S.sigLang || 'fr'] = e.innerHTML; }
  // ================= Engagement de confidentialité (23/10/2026) =================
  // À la première connexion de chaque journaliste : écran plein écran BLOQUANT (pas de fermeture, pas d'Échap, lab flou et inerte
  // derrière). Le serveur (fonction Supabase wl-consent, jeton du membre Ghost) fait foi : il dit si la personne doit signer, donne le
  // texte exact (version + SHA-256), revérifie tout à la signature et horodate avec SON horloge. Aucun drapeau dans le navigateur.
  // Le rédacteur en chef n'est pas concerné ; il consulte les engagements dans Paramètres et peut voir l'écran en aperçu (signature
  // d'essai « test-… », supprimable).
  var CONS_FN = 'https://jfmzhndapfmvdhphuwfm.supabase.co/functions/v1/wl-consent';
  function consApi(b) { return supa(CONS_FN, b); }
  // Horodatage du SERVEUR (signe_le) affiché à l'heure de Zurich : « 23/10/2026 à 03:52:14 ».
  function consDate(iso) {
    try { var f = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Zurich', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(iso)), g = function (t) { return (f.filter(function (x) { return x.type === t; })[0] || {}).value || ''; };
      return g('day') + '/' + g('month') + '/' + g('year') + ' à ' + g('hour') + ':' + g('minute') + ':' + g('second'); } catch (e) { return String(iso || ''); }
  }
  function consNorm(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[-‐‑’']/g, ' ').replace(/\s+/g, ' ').trim(); }
  // Texte de l'engagement → HTML (titres de parties, points numérotés, paragraphes). La 1re ligne (titre + version) est affichée à part.
  function consTexteHTML(texte) {
    var l = String(texte || '').split('\n').slice(1), h = '', ol = false;
    l.forEach(function (x) {
      var m = x.match(/^(\d{1,2})\.\s+(.*)$/);
      if (m) { if (!ol) { h += '<ol class="cs-ol">'; ol = true; } h += '<li value="' + m[1] + '">' + esc(m[2]) + '</li>'; return; }
      if (ol) { h += '</ol>'; ol = false; }
      if (!x.trim()) return;
      h += x.length < 40 && !/[.:]$/.test(x) ? '<h3 class="cs-h">' + esc(x) + '</h3>' : '<p>' + esc(x) + '</p>';
    });
    return h + (ol ? '</ol>' : '');
  }
  function consVerrou(on) {
    var r = S.root; if (!r) return;
    S.consBloque = !!on; r.classList.toggle('wl-verrou', !!on);
    Array.prototype.forEach.call(r.children, function (c) { if (!c.classList.contains('cs-bg')) { if (on) c.setAttribute('inert', ''); else c.removeAttribute('inert'); } });
    var bg = r.querySelector('.cs-bg');
    if (on && !bg) { bg = document.createElement('div'); bg.className = 'cs-bg'; bg.setAttribute('role', 'dialog'); bg.setAttribute('aria-modal', 'true'); bg.setAttribute('aria-label', 'Engagement de confidentialité'); r.appendChild(bg); }
    if (!on && bg) bg.parentNode.removeChild(bg);
    return bg;
  }
  function consPeindre(html) { var bg = consVerrou(true); bg.innerHTML = html; bg.scrollTop = 0; return bg; }
  // Au chargement : seulement pour les journalistes (le serveur confirme le rôle). Échec réseau = l'écran reste fermé (« Réessayer »).
  function consVerifier(essai) {
    if (D().me.chef) return;
    consPeindre('<div class="cs"><div class="cs-k">🔏 Posthumain · Writinglab</div><p class="muted" style="margin-top:14px">Vérification de votre engagement de confidentialité…</p></div>');
    consApi({ action: 'etat' }).then(function (e) {
      // jeton Ghost expiré ou réseau coupé : un nouvel essai automatique avec un jeton neuf avant d'afficher « Accès en attente »
      if ((!e || !e.ok) && !essai) { setTimeout(function () { consVerifier(true); }, 1200); return; }
      if (!e || !e.ok) { consPeindre('<div class="cs"><div class="cs-k">🔏 Posthumain · Writinglab</div><h1 class="cs-t">Accès en attente</h1><p class="cs-err">⚠️ ' + esc((e && e.why) || 'le serveur ne répond pas') + '.</p><p class="muted">Le Writinglab s’ouvrira dès que votre engagement de confidentialité aura pu être vérifié. Si cela persiste, prévenez Jonathan Paiano.</p><div class="row" style="margin-top:14px"><button type="button" class="btn go" data-cs="reessayer">↻ Réessayer</button></div></div>'); return; }
      if (!e.requis || e.signe) { consVerrou(false); obAuto(e); return; }
      S.consEtat = e; consFormulaire(false);
    });
  }
  function consFormulaire(apercu) {
    var e = S.consEtat; S.consApercu = !!apercu;
    var h = '<div class="cs">' + (apercu ? '<div class="cs-ap"><span>👁️ Aperçu, réservé au rédacteur en chef : la signature sera enregistrée comme <b>test</b>.</span><button type="button" class="btn small" data-cs="quitter">Quitter l’aperçu</button></div>' : '') +
      '<div class="cs-k">🔏 Posthumain · Writinglab · document interne</div><h1 class="cs-t">Engagement de confidentialité</h1><div class="cs-v">' + esc(e.titre) + '</div>' +
      '<div class="cs-x" tabindex="0" aria-label="Texte de l’engagement">' + consTexteHTML(e.texte) + '</div>' +
      '<div class="cs-who">Signataire : <b>' + esc(e.nom) + '</b>' + (e.email ? ' · ' + esc(e.email) : '') + '</div>' +
      '<label class="cs-chk"><input type="checkbox" id="cs-ok"> <span>J’ai lu et j’accepte sans réserve cet engagement de confidentialité</span></label>' +
      '<label class="cs-l" for="cs-nom">Vos prénom et nom</label><input class="cs-in" id="cs-nom" type="text" autocomplete="name" placeholder="Prénom Nom" spellcheck="false">' +
      '<div class="cs-l">Votre signature <span class="muted">(au doigt ou à la souris)</span></div><div class="cs-pad"><canvas id="cs-sig" aria-label="Zone de signature"></canvas><span class="cs-ligne"></span><button type="button" class="btn small cs-eff" data-cs="effacer">Effacer</button></div>' +
      '<p class="cs-err" id="cs-err" role="alert"></p><button type="button" class="btn go cs-go" id="cs-go" data-cs="signer" disabled>✍️ Signer et accéder au lab</button>' +
      '<p class="cs-pied">La date et l’heure de signature sont enregistrées par le serveur de Posthumain, avec votre nom, votre signature, l’empreinte du texte (' + esc(String(e.hash).slice(0, 12)) + '…), l’adresse IP et le navigateur.</p></div>';
    var bg = consPeindre(h);
    consPad(bg.querySelector('#cs-sig'));
    var maj = function () { consValide(); };
    S.consNomVu = false;
    bg.querySelector('#cs-ok').addEventListener('change', maj); bg.querySelector('#cs-nom').addEventListener('input', maj);
    bg.querySelector('#cs-nom').addEventListener('change', function () { S.consNomVu = true; maj(); });
  }
  // Pavé de signature : pointer events (doigt, stylet, souris), trait lissé, épaisseur ~2,6 px ; refus d'un pavé vide ou d'un point.
  function consPad(cv) {
    var dpr = Math.max(1, Math.min(2.5, window.devicePixelRatio || 1)), w = cv.clientWidth || 600, h = cv.clientHeight || 180;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    var c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = 2.6; c.strokeStyle = '#14110c';
    S.consSig = { pts: 0, len: 0, cv: cv };
    var bas = false, last = null, pos = function (ev) { var r = cv.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
    cv.addEventListener('pointerdown', function (ev) { ev.preventDefault(); bas = true; try { cv.setPointerCapture(ev.pointerId); } catch (x) {} last = pos(ev); c.beginPath(); c.arc(last.x, last.y, 1.2, 0, Math.PI * 2); c.fillStyle = '#14110c'; c.fill(); S.consSig.pts++; });
    cv.addEventListener('pointermove', function (ev) {
      if (!bas) return; ev.preventDefault();
      var lot = ev.getCoalescedEvents ? ev.getCoalescedEvents() : []; if (!lot || !lot.length) lot = [ev]; // certains navigateurs renvoient une liste vide
      lot.forEach(function (pe) {
        var p = pos(pe), mx = (last.x + p.x) / 2, my = (last.y + p.y) / 2;
        c.beginPath(); c.moveTo(last.x, last.y); c.quadraticCurveTo(last.x, last.y, mx, my); c.lineTo(p.x, p.y); c.stroke();
        S.consSig.len += Math.hypot(p.x - last.x, p.y - last.y); S.consSig.pts++; last = p;
      });
    });
    var fin = function () { if (bas) { bas = false; consValide(); } };
    cv.addEventListener('pointerup', fin); cv.addEventListener('pointercancel', fin); cv.addEventListener('pointerleave', fin);
  }
  function consValide() {
    var bg = S.root.querySelector('.cs-bg'); if (!bg) return false;
    var e = S.consEtat, ok = bg.querySelector('#cs-ok'), nom = bg.querySelector('#cs-nom'), go = bg.querySelector('#cs-go'), err = bg.querySelector('#cs-err');
    if (!ok || !go) return false;
    var sig = S.consSig || { pts: 0, len: 0 }, nomOk = consNorm(nom.value) === consNorm(e.nom), sigOk = sig.pts >= 20 && sig.len >= 120;
    var v = ok.checked && nomOk && sigOk;
    go.disabled = !v;
    err.textContent = nom.value.trim().length > 3 && !nomOk && (S.consNomVu || consNorm(nom.value).length >= consNorm(e.nom).length) ? 'Le nom tapé ne correspond pas à celui de votre compte.' : (sig.pts && !sigOk ? 'Signature trop courte : signez avec votre signature habituelle.' : '');
    return v;
  }
  function consSigner() {
    if (!consValide()) return;
    var bg = S.root.querySelector('.cs-bg'), e = S.consEtat, go = bg.querySelector('#cs-go'), err = bg.querySelector('#cs-err');
    go.disabled = true; go.textContent = '⏳ Enregistrement de la signature…';
    var tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (x) {}
    consApi({ action: S.consApercu ? 'signer_test' : 'signer', version: e.version, hash: e.hash, accepte: bg.querySelector('#cs-ok').checked === true, nom: bg.querySelector('#cs-nom').value,
      signature: S.consSig.cv.toDataURL('image/png'), fuseau: tz, heure_locale: new Date().toString() }).then(function (r) {
      if (!r || !r.ok) { go.disabled = false; go.textContent = '✍️ Signer et accéder au lab'; err.textContent = '⚠️ ' + ((r && r.why) || 'le serveur ne répond pas, réessayez'); return; }
      var ap = S.consApercu;
      consPeindre('<div class="cs cs-fait">' + (ap ? '<div class="cs-ap"><span>👁️ Aperçu : signature de test enregistrée au nom « ' + esc(r.consentement.journaliste_id) + ' ».</span></div>' : '') +
        '<div class="cs-k">🔏 Posthumain · Writinglab</div><div class="cs-ok-ic">✅</div><h1 class="cs-t">Engagement signé</h1>' +
        '<p class="cs-date">Signé le <b>' + esc(consDate(r.consentement.signe_le)) + '</b> (heure de Zurich)</p>' +
        '<p class="muted">Horodatage enregistré par le serveur de Posthumain · ' + esc(r.consentement.texte_version) + ' · empreinte ' + esc(String(r.consentement.texte_hash).slice(0, 16)) + '…</p>' +
        (ap ? '<div class="row" style="justify-content:center;gap:8px;margin-top:16px"><button type="button" class="btn red" data-cs="suppr-test">🗑️ Supprimer la signature de test</button><button type="button" class="btn" data-cs="quitter">Quitter l’aperçu</button></div>'
          : '<button type="button" class="btn go cs-go" data-cs="entrer">Accéder au lab</button>') + '</div>');
      if (ap) S.consListe = null;
    });
  }
  function consApercu() {
    toast('👁️ Ouverture de l’aperçu…');
    consApi({ action: 'etat' }).then(function (e) { if (!e || !e.ok) { toast('⚠️ ' + ((e && e.why) || 'serveur injoignable'), true); return; } S.consEtat = e; closePanel(); consFormulaire(true); });
  }
  // ---------- Visite guidée (onboarding) des journalistes, 23/10/2026 ----------
  // Bloc autonome (préfixe ob-). Démarre après la signature de l'engagement (ou au chargement si elle a signé mais jamais vu la visite).
  // Étapes GÉNÉRÉES depuis le catalogue (CAT.onboarding.ordre + postes + stations + navigation) : un futur poste y apparaît seul.
  // Lecture seule : aucune action réelle. « Vue » enregistrée côté serveur (wl-consent, réglage onboarding_<membre>) + repli local.
  var OB = null;
  function obCat() { return (CAT && CAT.onboarding) || { version: 'v1', ordre: [], navigation: [] }; }
  function obCle() { return 'wl-onb-' + (D().me.id || ''); }
  function obAuto(e) {
    if (OB || !e || !e.requis || D().me.chef) return;
    var v = obCat().version || 'v1';
    if (e.onboarding === v || LS.get(obCle()) === v) return;
    setTimeout(function () { if (!OB && !S.consBloque) obDemarrer(false); }, 700);
  }
  function obMarquerVue() {
    var v = obCat().version || 'v1';
    LS.set(obCle(), v);
    try { var p = consApi({ action: 'onboarding', valeur: v }); if (p && p.catch) p.catch(function () {}); } catch (e) { /* repli local suffit */ }
  }
  function obListe(items) { return items.length ? '<ul class="ob-ul">' + items.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>' : ''; }
  function obEtapes(commeJ) {
    var me = D().me, chef = !!me.chef && !commeJ, oc = obCat(), E = [];
    var prenom = String(me.nom || '').split(' ')[0];
    var st = {}, po = {}, ca = {};
    (CAT.stations || []).forEach(function (s) { st[s.id] = s; });
    (CAT.postes || []).forEach(function (p) { po[p.id] = p; });
    (CAT.capacites || []).forEach(function (c) { ca[c.id] = c; });
    var sel = function (k) { return '.floor g.ag[data-ag="' + k + '"]'; };
    E.push({ emoji: '👋', titre: 'Bienvenue au Writinglab' + (prenom && !commeJ ? ', ' + esc(prenom) : ''), cible: null,
      html: '<p>La rédaction virtuelle de Posthumain : des employés IA vous aident à trouver des chercheurs, à leur écrire, à suivre leurs réponses et à placer leurs citations dans vos articles.</p><p>Cette visite dure environ 5 minutes. Vous pouvez la passer et la refaire quand vous voulez depuis ⚙️ Paramètres.</p>' });
    E.push({ emoji: '🏢', titre: 'La rédaction vue de haut', cible: '.floor',
      html: '<p>Chaque pièce est un bureau. Touchez un employé pour ouvrir son panneau. Les fils lumineux montrent le travail en cours : ils s’allument en vert quand quelque chose se passe.</p><p>Vert : au travail ou réponse arrivée · orange : quelque chose vous attend.</p>' });
    var sj = chef ? (st.chef || {}) : (st.journaliste || {});
    var mien = chef ? 'chef' : (commeJ ? ((people().filter(function (p) { return p.kind === 'journaliste' && !p.vide; })[0] || {}).key || '') : 'j:' + me.id);
    E.push({ emoji: chef ? '🧐' : '✍️', titre: 'Votre bureau', cible: mien ? sel(mien) : null,
      html: '<p>' + esc(sj.aide || '') + '</p>' + obListe((sj.actions || []).slice(0, 4).map(esc)) });
    var ordre = (oc.ordre || []).slice(), reserves = [];
    (CAT.postes || []).forEach(function (p) { if (ordre.indexOf(p.id) < 0) ordre.push(p.id); }); // futurs postes : ajoutés tout seuls
    ordre.forEach(function (id) {
      var p = po[id], s = st[id];
      if (p) {
        if (p.acces === 'chef' && !chef) { reserves.push(p); return; }
        var cs = (p.capacites || []).map(function (c) { return ca[c]; }).filter(function (c) { return c && c.id !== 'ouvrir' && (chef || c.droits !== 'chef'); });
        E.push({ emoji: p.emoji, titre: p.nom, cible: sel(id),
          html: '<p>' + esc(p.aide || '') + '</p>' + obListe(cs.map(function (c) { return '<b>' + esc(c.nom) + '</b><span class="ob-d"> : ' + esc(c.aide || '') + '</span>'; })) +
            (p.exemples && p.exemples[0] ? '<p class="ob-ex">☎️ Au téléphone, par exemple : « ' + esc(p.exemples[0]) + ' »</p>' : '') });
      } else if (s) {
        var lect = !chef && (id === 'radar' || id === 'marbre');
        E.push({ emoji: s.emoji, titre: s.nom, cible: sel(id),
          html: '<p>' + esc(s.aide || '') + '</p>' + obListe((s.actions || []).slice(0, 4).map(esc)) +
            (lect ? '<p class="ob-note">👀 Pour vous, en lecture : les décisions sont prises par le rédacteur en chef.</p>' : '') });
      }
    });
    if (reserves.length) E.push({ emoji: '🧐', titre: 'Les postes du rédacteur en chef', cible: sel('chef'),
      html: '<p>' + reserves.map(function (p) { return p.emoji + ' ' + esc(p.nom); }).join(', ') + ' et le bureau du rédacteur en chef : vous les voyez sur le plan, mais ils sont réservés au rédacteur en chef.</p>' });
    (oc.navigation || []).forEach(function (n) { if (n.acces === 'chef' && !chef) return; E.push({ emoji: n.emoji, titre: n.titre, cible: n.cible, html: '<p>' + esc(n.texte) + '</p>' }); });
    E.push({ emoji: '🚀', titre: 'À vous de jouer !', cible: null,
      html: '<p>Pour commencer : onglet 📰 Articles, choisissez votre article et touchez « ⚡ Préparer les interviews ». Vous validez chaque mail avant l’envoi.</p><p>Une question ? Le ⓘ de chaque salle, ou l’Interphone.</p>' });
    return E;
  }
  function obEl(cls) { var d = document.createElement('div'); d.className = cls; return d; }
  function obDemarrer(commeJ) {
    obFermer();
    var r = S.root; if (!r || !D().me) return;
    try { if (S.tab !== 'bureau') { S.tab = 'bureau'; render(); } closePanel(); closeDoc(); if (S.clsr) { S.clsr = false; majClasseur(); } } catch (e) { /* rien */ }
    masquerTip();
    var etapes = obEtapes(commeJ).filter(function (s) { return !s.cible || r.querySelector(s.cible); });
    var voile = obEl('ob-voile'), trou = obEl('ob-trou'), carte = obEl('ob-carte');
    carte.setAttribute('role', 'dialog'); carte.setAttribute('aria-modal', 'true'); carte.setAttribute('aria-label', 'Visite guidée du Writinglab'); carte.tabIndex = -1;
    var inertes = [];
    Array.prototype.forEach.call(r.children, function (c) { if (!c.hasAttribute('inert')) { c.setAttribute('inert', ''); inertes.push(c); } });
    r.appendChild(voile); r.appendChild(trou); r.appendChild(carte);
    OB = { i: 0, e: etapes, voile: voile, trou: trou, carte: carte, inertes: inertes, commeJ: !!commeJ, raf: 0, t: 0, passer: false, el: null };
    OB.pos = function () { if (!OB) return; cancelAnimationFrame(OB.raf); OB.raf = requestAnimationFrame(obPlacer); };
    OB.key = function (e) {
      if (!OB) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (OB.passer) obFin(true); else { OB.passer = true; obCarte(); } }
      else if (e.key === 'ArrowRight' && !OB.passer) { e.preventDefault(); obAller(OB.i + 1); }
      else if (e.key === 'ArrowLeft' && !OB.passer) { e.preventDefault(); obAller(OB.i - 1); }
    };
    window.addEventListener('resize', OB.pos); window.addEventListener('scroll', OB.pos, true); document.addEventListener('keydown', OB.key, true);
    carte.addEventListener('click', obClic);
    voile.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); });
    obAller(0);
  }
  function obAller(i) {
    if (!OB) return;
    if (i >= OB.e.length) { obFin(false); return; }
    OB.i = Math.max(0, i); OB.passer = false;
    var s = OB.e[OB.i], el = s.cible ? S.root.querySelector(s.cible) : null;
    OB.el = el;
    var doux = !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (el) { try { el.scrollIntoView({ block: 'center', inline: 'center', behavior: doux ? 'smooth' : 'auto' }); } catch (e) { try { el.scrollIntoView(); } catch (x) {} } }
    obCarte(); obPlacer();
    clearTimeout(OB.t); OB.t = setTimeout(obPlacer, doux ? 450 : 60);
  }
  function obCarte() {
    if (!OB) return;
    var n = OB.e.length, s = OB.e[OB.i], c = OB.carte, dern = OB.i === n - 1;
    c.innerHTML = '<div class="ob-tete"><span class="ob-em">' + s.emoji + '</span><span class="ob-n">' + (OB.i + 1) + ' / ' + n + '</span>' +
      (OB.commeJ ? '<span class="ob-ap">apercu journaliste</span>' : '') + '<button type="button" class="ob-x" data-ob="passer" aria-label="Passer la visite">✕</button></div>' +
      '<div class="ob-barre"><i style="width:' + Math.round((OB.i + 1) / n * 100) + '%"></i></div>' +
      '<h2 class="ob-t">' + s.titre + '</h2><div class="ob-c">' + s.html + '</div>' +
      (OB.passer
        ? '<div class="ob-conf">Passer la visite ? Vous pourrez la refaire depuis ⚙️ Paramètres.<div class="ob-b"><button type="button" class="ob-btn" data-ob="rester">Continuer la visite</button><button type="button" class="ob-btn ob-go" data-ob="fin">Passer</button></div></div>'
        : '<div class="ob-b"><button type="button" class="ob-lien" data-ob="passer">Passer</button><span class="ob-sp"></span>' +
          (OB.i ? '<button type="button" class="ob-btn" data-ob="prec">← Précédent</button>' : '') +
          '<button type="button" class="ob-btn ob-go" data-ob="suiv">' + (dern ? 'Terminer ✓' : 'Suivant →') + '</button></div>');
    c.scrollTop = 0;
    var go = c.querySelector(OB.passer ? '[data-ob="rester"]' : '[data-ob="suiv"]'); if (go) try { go.focus({ preventScroll: true }); } catch (e) { go.focus(); }
  }
  function obClic(e) {
    var b = e.target.closest && e.target.closest('[data-ob]'); e.stopPropagation(); if (!b || !OB) return;
    var a = b.getAttribute('data-ob');
    if (a === 'suiv') obAller(OB.i + 1); else if (a === 'prec') obAller(OB.i - 1);
    else if (a === 'passer') { OB.passer = true; obCarte(); obPlacer(); } else if (a === 'rester') { OB.passer = false; obCarte(); obPlacer(); }
    else if (a === 'fin') obFin(true);
  }
  function obPlacer() {
    if (!OB) return;
    var el = OB.el, t = OB.trou, c = OB.carte, W = window.innerWidth, H = window.innerHeight;
    var r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null;
    if (r && r.width > 0 && r.height > 0) {
      var p = 8, x = Math.max(4, r.left - p), y = Math.max(4, r.top - p), x2 = Math.min(W - 4, r.right + p), y2 = Math.min(H - 4, r.bottom + p);
      t.style.left = x + 'px'; t.style.top = y + 'px'; t.style.width = Math.max(0, x2 - x) + 'px'; t.style.height = Math.max(0, y2 - y) + 'px';
      t.classList.add('on'); OB.voile.classList.remove('plein');
      var cw = c.offsetWidth || 380, ch = c.offsetHeight || 260, bas = H - ch - 16;
      c.classList.toggle('haut', W > 640 && r.bottom > bas && r.right > W - cw - 24 && r.top > ch + 24);
    } else { t.classList.remove('on'); OB.voile.classList.add('plein'); c.classList.remove('haut'); }
  }
  function obFin(passe) {
    if (!OB) return;
    var apercu = OB.commeJ, chef = !!D().me.chef;
    obFermer();
    if (!apercu && !chef) obMarquerVue();
    if (!passe) toast(apercu ? '🎓 Fin de l’apercu de la visite.' : '🎓 Visite terminée : bon travail !');
  }
  function obFermer() {
    if (!OB) return;
    var o = OB; OB = null;
    cancelAnimationFrame(o.raf); clearTimeout(o.t);
    window.removeEventListener('resize', o.pos); window.removeEventListener('scroll', o.pos, true); document.removeEventListener('keydown', o.key, true);
    o.carte.removeEventListener('click', obClic);
    [o.voile, o.trou, o.carte].forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
    o.inertes.forEach(function (c) { c.removeAttribute('inert'); });
  }
  function consClic(t) {
    var a = t.getAttribute('data-cs');
    if (a === 'effacer') { var cv = S.consSig && S.consSig.cv; if (cv) { cv.getContext('2d').clearRect(0, 0, cv.width, cv.height); S.consSig.pts = 0; S.consSig.len = 0; consValide(); } }
    else if (a === 'signer') consSigner();
    else if (a === 'reessayer') consVerifier();
    else if (a === 'entrer') { consVerrou(false); obAuto(S.consEtat || { requis: true }); }
    else if (a === 'quitter' && S.consApercu) { S.consApercu = false; consVerrou(false); if (D().me.chef) { S.setTab = 'equipe'; openPanel('parametres'); } }
    else if (a === 'suppr-test') consApi({ action: 'supprimer_test' }).then(function (r) { toast(r && r.ok ? '🗑️ ' + r.supprimes + ' signature' + pl(r.supprimes) + ' de test supprimée' + pl(r.supprimes) + '.' : '⚠️ ' + ((r && r.why) || 'impossible'), !(r && r.ok)); S.consListe = null; });
  }
  // ---------- Boîtes mail de la rédaction (23/10/2026) ----------
  // Rédacteur en chef : ajouter une adresse gérée par le système (Infomaniak, OVHcloud), la tester, l'assigner à un bureau.
  // Fonction wl-boites : le mot de passe part UNE fois vers le serveur (test, puis enregistrement), est rangé dans Supabase Vault
  // et n'est jamais renvoyé ; il ne reste ici qu'en mémoire le temps de l'assistant (jamais dans le stockage du navigateur).
  // Les 4 boîtes @posthumain.com historiques restent configurées comme avant (lecture seule ici, badge « système »).
  var BX_FN = 'https://jfmzhndapfmvdhphuwfm.supabase.co/functions/v1/wl-boites';
  function bxApi(b) { return supa(BX_FN, b); }
  function chargerBoites() {
    if (S.bxLd) return; S.bxLd = true;
    bxApi({ action: 'liste' }).then(function (r) { S.bxLd = false; S.bxListe = r || { ok: false, why: 'réponse vide' }; if (S.panel === 'parametres') paintPanel(); });
  }
  function bxFourn() { return (S.bxListe && S.bxListe.fournisseurs) || {}; }
  function bxRoles() { return (S.bxListe && S.bxListe.roles) || []; }
  function bxRoleNom(id) { var r = bxRoles().filter(function (x) { return x.id === id; })[0]; return r ? r.nom : (id || 'aucun rôle'); }
  function bxPreremplir() {
    var W = S.bxW; if (!W) return;
    var f = bxFourn()[W.fournisseur], o = f && f.offres[W.offre];
    if (!o) return;
    var n = String(W.numero || '1').replace(/\D/g, '') || '1', h = function (x) { return o.numero ? x.replace(/pro\d+\./, 'pro' + n + '.') : x; };
    W.imap_host = h(o.imap_host); W.imap_port = String(o.imap_port); W.smtp_host = h(o.smtp_host); W.smtp_port = String(o.smtp_port); W.test = null;
  }
  function bxCfg() { var W = S.bxW || {}; return { adresse: String(W.adresse || '').trim(), fournisseur: W.fournisseur, offre: W.offre, identifiant: String(W.identifiant || '').trim(), imap_host: String(W.imap_host || '').trim(), imap_port: Number(W.imap_port), smtp_host: String(W.smtp_host || '').trim(), smtp_port: Number(W.smtp_port), mdp: String(W.mdp || '') }; }
  function bxQuand(iso) { return iso ? when(iso) : '—'; }
  function bxEtat(b) {
    if (!b.actif) return '<span class="tag">⏸️ désactivée</span>';
    if (b.statut === 'erreur') return '<span class="tag r">⚠️ erreur depuis ' + esc(bxQuand(b.erreur_depuis)) + '</span>';
    if (b.statut === 'ok') return '<span class="tag g">✅ connectée</span>';
    return '<span class="tag a">⏳ en attente</span>';
  }
  function bxSection() {
    var L = S.bxListe;
    var h = '<div class="set" id="wl-boites"><div class="set-h"><div><b>✉️ Boîtes mail de la rédaction</b><div class="set-s">Ajoutez une adresse gérée par le lab et confiez-la à un bureau : le Courrier la relève toutes les 2 minutes et le bureau répond depuis elle.</div></div></div>' +
      '<div class="row" style="gap:8px;margin:10px 0 4px;flex-wrap:wrap">' + (S.bxW ? '' : '<button class="btn small go" data-act="bx-ajouter">➕ Ajouter une boîte</button>') + '<button class="btn small" data-act="bx-recharger">↻ Actualiser</button></div>';
    if (!L) { chargerBoites(); return h + '<p class="muted">Chargement…</p></div>'; }
    if (!L.ok) return h + '<p class="muted">⚠️ ' + esc(L.why || 'indisponible') + '</p></div>';
    if (S.bxW) h += bxAssistant();
    h += (L.boites || []).map(function (b) {
      var ed = S.bxEdit && S.bxEdit.id === b.id ? S.bxEdit.quoi : '';
      var f = bxFourn()[b.fournisseur], off = f && f.offres[b.offre];
      var x = '<div class="bx-m' + (b.actif ? '' : ' off') + '"><div class="bx-h"><div class="bx-i"><b>' + esc(b.adresse) + '</b> ' + bxEtat(b) +
        '<div class="set-s">🎯 ' + esc(bxRoleNom(b.role)) + (b.nom_affiche ? ' · expéditeur « ' + esc(b.nom_affiche) + ' »' : '') + '<br>' + esc((f ? f.nom : b.fournisseur) + (off ? ' · ' + off.nom : '')) + ' · ' + esc(b.imap_host) + ' / ' + esc(b.smtp_host) +
        '<br>Dernière relève : ' + esc(bxQuand(b.derniere_releve)) + ' · dernier test : ' + esc(bxQuand(b.dernier_test)) + '</div>' +
        (b.statut === 'erreur' && b.derniere_erreur ? '<div class="bx-err">' + esc(b.derniere_erreur) + '</div>' : '') + '</div>' +
        '<div class="row bx-b"><button class="btn small" data-act="bx-retester" data-id="' + esc(b.id) + '">🔄 Re-tester</button><button class="btn small" data-act="bx-mdp" data-id="' + esc(b.id) + '">🔑 Mot de passe</button><button class="btn small" data-act="bx-changer-role" data-id="' + esc(b.id) + '">🎯 Rôle</button>' +
        '<button class="btn small' + (b.actif ? ' red' : ' go') + '" data-act="bx-actif" data-id="' + esc(b.id) + '" data-on="' + (b.actif ? '0' : '1') + '">' + (b.actif ? '⏸️ Désactiver' : '▶️ Réactiver') + '</button>' + (b.actif ? '' : '<button class="btn small red" data-act="bx-supprimer" data-id="' + esc(b.id) + '">🗑️ Supprimer</button>') + '</div></div>';
      if (ed === 'mdp') x += '<div class="bx-f"><label for="bx-nmdp">Nouveau mot de passe de ' + esc(b.adresse) + '</label><input class="in" id="bx-nmdp" type="password" autocomplete="new-password" spellcheck="false"><div class="set-s">Il est d’abord testé (IMAP et SMTP, aucun mail envoyé) ; l’ancien reste en place s’il est refusé.</div><div class="row" style="gap:8px;margin-top:8px"><button class="btn go" data-act="bx-mdp-ok" data-id="' + esc(b.id) + '">Tester et enregistrer</button><button class="btn small" data-act="bx-mdp" data-id="' + esc(b.id) + '">Annuler</button></div></div>';
      if (ed === 'role') x += '<div class="bx-f"><label for="bx-nrole">Bureau</label><select class="in" id="bx-nrole">' + bxRoles().map(function (r) { return '<option value="' + esc(r.id) + '"' + (r.id === b.role ? ' selected' : '') + (r.actif ? '' : ' disabled') + '>' + esc(r.nom + (r.actif ? '' : ' — bientôt')) + '</option>'; }).join('') + '</select>' +
        '<label for="bx-nnom">Nom de l’expéditeur</label><input class="in" id="bx-nnom" value="' + esc(b.nom_affiche || '') + '" placeholder="ex. Trust Medias"><div class="row" style="gap:8px;margin-top:8px"><button class="btn go" data-act="bx-role-ok" data-id="' + esc(b.id) + '">Enregistrer</button><button class="btn small" data-act="bx-changer-role" data-id="' + esc(b.id) + '">Annuler</button></div></div>';
      return x + '</div>';
    }).join('');
    h += '<div class="bx-t">Boîtes système</div>' + (L.legacy || []).map(function (b) {
      return '<div class="bx-m sys"><div class="bx-h"><div class="bx-i"><b>' + esc(b.adresse) + '</b> <span class="tag bx-sys">système</span><div class="set-s">🎯 ' + esc(b.role) + '<br>' + esc(b.fournisseur) + ' · relève ' + esc(b.releve) + ' · envoi ' + esc(b.envoi) + (b.dernier_mail ? '<br>Dernier mail reçu : ' + esc(when(b.dernier_mail)) : '') + '</div></div></div></div>';
    }).join('') + '<div class="set-s" style="margin-top:6px">Les boîtes système restent configurées comme avant (secrets Supabase et relève n8n) : rien à refaire.</div>';
    return h + '</div>';
  }
  function bxAssistant() {
    var W = S.bxW, F = bxFourn(), et = W.etape;
    var pas = ['Adresse', 'Vérification', 'Rôle', 'Finaliser'];
    var h = '<div class="bx-w"><div class="bx-steps">' + pas.map(function (p, i) { return '<span class="' + (i + 1 === et ? 'on' : i + 1 < et ? 'ok' : '') + '">' + (i + 1 < et ? '✓' : i + 1) + ' · ' + p + '</span>'; }).join('') + '</div>';
    if (et === 1) {
      var f = F[W.fournisseur] || { offres: {} }, o = f.offres[W.offre] || {};
      h += '<label for="bx-adresse">Adresse e-mail</label><input class="in" id="bx-adresse" type="email" autocomplete="off" spellcheck="false" placeholder="ex. info@trustmedias.com" value="' + esc(W.adresse || '') + '">' +
        '<label>Fournisseur</label><div class="bx-choix">' + Object.keys(F).map(function (k) { return '<button type="button" class="bx-c' + (W.fournisseur === k ? ' on' : '') + '" data-act="bx-fourn" data-id="' + esc(k) + '">' + esc(F[k].nom) + '</button>'; }).join('') + '</div>';
      var offres = Object.keys(f.offres || {});
      if (offres.length > 1) h += '<label>Offre</label><div class="bx-choix">' + offres.map(function (k) { return '<button type="button" class="bx-c' + (W.offre === k ? ' on' : '') + '" data-act="bx-offre" data-id="' + esc(k) + '">' + esc(f.offres[k].nom) + '</button>'; }).join('') + '</div>';
      if (o.numero) h += '<label for="bx-numero">Numéro du serveur Email Pro (pro1, pro2…)</label><input class="in" id="bx-numero" inputmode="numeric" value="' + esc(W.numero || '1') + '" style="width:90px">';
      if (o.note) h += '<div class="set-s bx-note">' + esc(o.note) + '</div>';
      h += '<label for="bx-mdp">Mot de passe de la boîte</label><input class="in" id="bx-mdp" type="password" autocomplete="new-password" spellcheck="false" value="' + esc(W.mdp || '') + '">' +
        '<div class="set-s">Testé puis rangé chiffré dans le coffre Supabase (Vault). Il ne sera plus jamais affiché, ni ici ni ailleurs.</div>' +
        '<details class="bx-av"' + (W.avance ? ' open' : '') + '><summary>Réglages avancés (serveurs et ports)</summary><div class="bx-2"><div><label for="bx-imap_host">Serveur IMAP (réception)</label><input class="in" id="bx-imap_host" value="' + esc(W.imap_host || '') + '"></div><div><label for="bx-imap_port">Port</label><select class="in" id="bx-imap_port">' + ['993', '143'].map(function (p) { return '<option' + (String(W.imap_port) === p ? ' selected' : '') + '>' + p + '</option>'; }).join('') + '</select></div></div>' +
        '<div class="bx-2"><div><label for="bx-smtp_host">Serveur SMTP (envoi)</label><input class="in" id="bx-smtp_host" value="' + esc(W.smtp_host || '') + '"></div><div><label for="bx-smtp_port">Port</label><select class="in" id="bx-smtp_port">' + ['465', '587'].map(function (p) { return '<option' + (String(W.smtp_port) === p ? ' selected' : '') + '>' + p + '</option>'; }).join('') + '</select></div></div>' +
        '<label for="bx-identifiant">Identifiant de connexion (si différent de l’adresse)</label><input class="in" id="bx-identifiant" autocomplete="off" value="' + esc(W.identifiant || '') + '" placeholder="l’adresse e-mail"><div class="set-s">993 et 465 = connexion chiffrée SSL. Le port 587 est refusé par l’hébergement du lab.</div></details>' +
        '<div class="row bx-nav"><button class="btn small" data-act="bx-annuler">Annuler</button><button class="btn go" data-act="bx-tester">🔌 Vérifier la connexion →</button></div>';
    } else if (et === 2) {
      var T = W.test;
      var ligne = function (nom, r, okTxt) { return '<div class="bx-r ' + (!r ? 'enc' : r.ok ? 'ok' : 'ko') + '"><b>' + (!r ? '⏳' : r.ok ? '✅' : '❌') + ' ' + nom + '</b><div>' + esc(!r ? 'connexion en cours…' : r.ok ? okTxt : r.why) + '</div></div>'; };
      h += '<div class="bx-adr">' + esc(W.adresse) + ' · ' + esc(W.imap_host) + ' / ' + esc(W.smtp_host) + '</div>' +
        ligne('Réception (IMAP)', T && (T.imap || T.erreur), T && T.imap && T.imap.ok ? 'Connexion acceptée : ' + T.imap.dossiers + ' dossier' + pl(T.imap.dossiers) + ' lus' + (T.imap.envoyes ? ', dossier « Envoyés » trouvé.' : '.') : '') +
        ligne('Envoi (SMTP)', T && (T.smtp || T.erreur), 'Authentification acceptée (aucun mail envoyé).');
      h += '<div class="row bx-nav"><button class="btn small" data-act="bx-etape" data-id="1">← Corriger</button>' + (T && T.ok ? '<button class="btn go" data-act="bx-etape" data-id="3">Choisir le rôle →</button>' : T ? '<button class="btn" data-act="bx-tester">↻ Réessayer</button>' : '') + '</div>';
    } else if (et === 3) {
      h += '<label>À quel bureau confier cette boîte ?</label><div class="bx-roles">' + bxRoles().map(function (r) {
        return '<button type="button" class="bx-role' + (W.role === r.id ? ' on' : '') + (r.actif ? '' : ' bientot') + '"' + (r.actif ? ' data-act="bx-role" data-id="' + esc(r.id) + '"' : ' disabled') + '><b>' + esc(r.nom) + '</b>' + (r.actif ? '' : ' <span class="tag">bientôt</span>') + '<span>' + esc(r.detail || '') + '</span></button>';
      }).join('') + '</div>' +
        '<label for="bx-nom_affiche">Nom de l’expéditeur</label><input class="in" id="bx-nom_affiche" value="' + esc(W.nom_affiche || '') + '" placeholder="ex. Trust Medias"><div class="set-s">Ce que voit le destinataire : « ' + esc(W.nom_affiche || 'Trust Medias') + ' &lt;' + esc(W.adresse) + '&gt; ».</div>' +
        '<div class="row bx-nav"><button class="btn small" data-act="bx-etape" data-id="2">← Retour</button><button class="btn go" data-act="bx-etape" data-id="4"' + (W.role ? '' : ' disabled data-off="1"') + '>Récapitulatif →</button></div>';
    } else {
      var f4 = F[W.fournisseur] || { nom: W.fournisseur, offres: {} }, o4 = f4.offres[W.offre];
      var lignes = [['Adresse', W.adresse], ['Fournisseur', f4.nom + (o4 ? ' · ' + o4.nom : '')], ['Réception', W.imap_host + ':' + W.imap_port + ' (IMAP, SSL)'], ['Envoi', W.smtp_host + ':' + W.smtp_port + ' (SMTP, SSL)'], ['Bureau', bxRoleNom(W.role)], ['Expéditeur', (W.nom_affiche || '(adresse seule)') + ' <' + W.adresse + '>'], ['Mot de passe', 'vérifié · rangé chiffré dans le coffre (Vault)']];
      h += '<table class="bx-recap">' + lignes.map(function (l) { return '<tr><td>' + esc(l[0]) + '</td><td>' + esc(l[1]) + '</td></tr>'; }).join('') + '</table>' +
        '<div class="set-s">Après l’enregistrement, le Courrier relève la boîte toutes les 2 minutes (premier passage : les 3 derniers jours, 15 mails au plus) et range chaque demande chez ' + esc(bxRoleNom(W.role)) + '. Rien n’est supprimé ni marqué comme lu dans la boîte.</div>' +
        '<div class="row bx-nav"><button class="btn small" data-act="bx-etape" data-id="3">← Retour</button><button class="btn go" data-act="bx-enregistrer">✅ Enregistrer la boîte</button></div>';
    }
    return h + '</div>';
  }
  function bxTester() {
    var c = bxCfg();
    if (!/^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/i.test(c.adresse)) { toast('⚠️ Adresse e-mail invalide.', true); return; }
    if (!c.mdp) { toast('⚠️ Tapez le mot de passe de la boîte.', true); return; }
    var W = S.bxW; W.etape = 2; W.test = null; paintPanel();
    bxApi(Object.assign({ action: 'tester' }, c)).then(function (r) {
      if (!S.bxW) return;
      S.bxW.test = r && (r.imap || r.smtp) ? r : { ok: false, erreur: { ok: false, why: (r && r.why) || 'le serveur du lab ne répond pas' } };
      paintPanel();
    });
  }
  function bxEnregistrer() {
    var W = S.bxW; if (!W) return;
    var b = Object.assign({ action: 'enregistrer', role: W.role, nom_affiche: String(W.nom_affiche || '').trim() }, bxCfg());
    bxApi(b).then(function (r) {
      if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'enregistrement impossible'), true); return; }
      toast('✉️ ' + W.adresse + ' enregistrée et confiée à ' + bxRoleNom(W.role) + '. Première relève dans 2 minutes au plus.');
      S.bxW = null; S.bxListe = null; paintPanel(); refresh(true);
    });
  }
  function bxAction(b, ok) {
    bxApi(b).then(function (r) {
      if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; }
      if (b.action === 'retester') { var T = r.test || {}; toast(T.ok ? '✅ Connexion vérifiée : réception et envoi acceptés.' : '⚠️ ' + [T.imap && !T.imap.ok ? T.imap.why : '', T.smtp && !T.smtp.ok ? T.smtp.why : ''].filter(Boolean).join(' '), !T.ok); }
      else if (ok) toast(ok);
      S.bxEdit = null; S.bxListe = null; paintPanel(); if (b.action === 'role') refresh(true);
    });
  }
  function bxActif(id, actif) {
    var b = ((S.bxListe || {}).boites || []).filter(function (x) { return x.id === id; })[0]; if (!b) return;
    var ck = S.clicking;
    confirmer(actif ? 'Réactiver ' + b.adresse + ' ?\n\nLe Courrier recommence à la relever et ' + bxRoleNom(b.role) + ' peut de nouveau répondre depuis elle.' : 'Désactiver ' + b.adresse + ' ?\n\nElle n’est plus relevée et plus aucune réponse ne part depuis elle. Son mot de passe reste dans le coffre et son courrier déjà reçu reste visible ; vous pourrez la réactiver.').then(function (ok) {
      if (!ok) return; S.clicking = ck;
      bxAction({ action: 'actif', id: id, actif: actif }, actif ? '▶️ ' + b.adresse + ' réactivée.' : '⏸️ ' + b.adresse + ' désactivée.');
    });
  }
  function bxSupprimer(id) {
    var b = ((S.bxListe || {}).boites || []).filter(function (x) { return x.id === id; })[0]; if (!b) return;
    var ck = S.clicking;
    confirmer('Supprimer ' + b.adresse + ' du lab ?\n\nSes réglages et son mot de passe (coffre Vault) sont effacés définitivement. Le courrier déjà reçu reste visible. La boîte elle-même, chez le fournisseur, n’est pas touchée.').then(function (ok) {
      if (!ok) return; S.clicking = ck;
      bxAction({ action: 'supprimer', id: id }, '🗑️ ' + b.adresse + ' supprimée du lab.');
    });
  }
  // ================= Catalogue unique (23/10/2026) =================
  // Les postes (employés IA) et leurs capacités sont déclarés UNE fois dans shared/wl-catalogue.json, recopié ci-dessous par
  // « node scripts/wl-catalogue.mjs --ecrire » (ne pas modifier à la main). Un poste déclaré obtient automatiquement : son ☎️ et sa
  // dictée, sa place dans l'aiguillage de wl-tel, son bureau sur le plan (s'il a un emplacement, sinon la liste « Autres postes »),
  // ses bulles d'activité, un panneau et ses droits. Une capacité s'exécute par son « exécuteur » (api, wl-tel ou fonction de page).
  var WL_CATALOGUE = /*CATALOGUE-DEBUT*/{"_lisezmoi":"CATALOGUE UNIQUE du Writinglab : les postes (employés IA) et leurs capacités. Source unique, lue par la page (copie intégrée dans writinglab/app.js) et par wl-tel (module généré supabase/functions/wl-tel/catalogue.ts). Après une modification : node scripts/wl-catalogue.mjs --ecrire (recopie) puis node scripts/wl-catalogue.mjs (test). Voir CONTRIBUTING-writinglab.md. Base de connaissances : « connaissances » liste les domaines (un onglet chacun dans Paramètres → Base de connaissances ; « defaut » = fiches GitHub writinglab/connaissances/ de pré-remplissage) ; chaque poste déclare le sien dans « connaissances » (ou null) et le reçoit au moment d'agir.","version":1,"postes":[{"id":"secretaire","connaissances":"redaction","nom":"La Secrétaire","emoji":"📮","couleur":"#4aa8d8","acces":"tous","titre":"Rédige, fait valider, envoie","role":"Tu rédiges TOUS les mails aux contacts d'interview (chercheurs, experts, toute personne qui a une fiche) : le premier mail de demande d'interview, les relances, et les réponses dans le fil d'une fiche (remercier, proposer un appel ou une autre formule, fixer un rendez-vous, demander une précision, donner notre numéro). Chaque mail arrive « à valider » dans la fiche : rien ne part sans le clic « Valider et envoyer » du membre. Tu suis aussi l'état des fiches (à valider, envoyé, a répondu, citée). Tu réponds aussi aux questions sur le SUIVI, d'après le contexte : « fiches » (dates d'envoi, de réponse, jours sans réponse, relances, adresses refusées, échanges dans le fil, citations, derniers événements) et « fiches_bilan » (toutes les fiches, archivées comprises : totaux par statut et par journaliste, ce mois-ci, contacts sans réponse depuis plus de 5 jours). Donne des chiffres exacts et cite les personnes par leur nom ; si l'information n'est pas dans le contexte, dis-le au lieu de supposer.","aide":"Elle écrit tous les mails aux personnes que vous interviewez : la demande d'interview, les relances et les réponses dans le fil. Chaque mail vous attend dans la fiche : rien ne part sans votre « Valider et envoyer ».","exemples":["Écris à Marie Dupont de l'EPFL pour lui demander une interview sur cet article.","Réponds à M. Schwab pour le remercier et lui proposer un appel demain à 10 h.","Donne notre numéro à Mme Martin pour qu'elle nous rappelle.","Qui n'a pas répondu depuis plus de 5 jours ?"],"aiguillage":"tout mail à écrire à un contact d'interview, un chercheur ou une personne qui a une fiche : premier mail, relance, réponse dans le fil (remercier, proposer un appel, fixer un rendez-vous, demander une précision, donner notre numéro)","contexte":["fiches"],"mail":null,"plan":{"x":1100,"y":215,"teinte":200},"capacites":["rediger_interview","suite_interview","ouvrir"]},{"id":"assistant","connaissances":"redaction","nom":"L’Assistant","emoji":"🧠","couleur":"#9a6bd8","acces":"tous","titre":"Questions et contacts","role":"Tu lis l'article en cours, tu proposes qui interroger (recherche des chercheurs et de leur adresse publiée) et quelles questions poser. Quand un contact a répondu (par mail, par téléphone, ou d'après les notes d'un membre), tu structures sa réponse : un résumé et la réponse à chaque question de la fiche, à enregistrer dans la fiche après validation. Tu proposes ensuite les citations à placer dans l'article (le membre valide chaque emplacement avant l'insertion dans Ghost). Tu réponds aussi aux questions sur le SUIVI, d'après le contexte : « fiches » (dates d'envoi, de réponse, jours sans réponse, relances, adresses refusées, échanges dans le fil, citations, derniers événements) et « fiches_bilan » (toutes les fiches, archivées comprises : totaux par statut et par journaliste, ce mois-ci, contacts sans réponse depuis plus de 5 jours). Donne des chiffres exacts et cite les personnes par leur nom ; si l'information n'est pas dans le contexte, dis-le au lieu de supposer.","aide":"Il cherche qui interroger, prépare les questions, met en forme les réponses reçues (par mail, au téléphone ou d'après vos notes) et propose où placer les citations dans l'article.","exemples":["Trouve-moi des chercheurs à interroger pour cet article.","Prépare des questions pour Jean Martin, sociologue à l'UNIL.","M. Schwab m'a répondu au téléphone : il pense que… Enregistre sa réponse dans sa fiche.","Combien d'interviews ont été citées ce mois-ci ?"],"aiguillage":"trouver qui interroger, préparer les questions, structurer la réponse d'un contact (reçue par mail, au téléphone ou d'après des notes) et proposer les citations dans l'article","contexte":["fiches"],"mail":null,"plan":{"x":1460,"y":215,"teinte":265},"capacites":["chercher_contacts","questions","reponse_fiche","citations","portrait","sujet_usine","ouvrir"]},{"id":"mk","connaissances":"marketing","nom":"Julien · Marketing","emoji":"📣","couleur":"#e0763a","acces":"chef","titre":"redaction@posthumain.com","role":"Tu gères UNIQUEMENT le courrier de redaction@posthumain.com (et des boîtes confiées au Marketing), c'est-à-dire les mails présents dans « courrier » du contexte : partenariats, articles sponsorisés, publicité, presse. Tu rédiges une proposition de réponse à un mail reçu : elle reste en brouillon, le rédacteur en chef la relit et l'envoie lui-même (« Valider et envoyer »). Tu suis aussi les campagnes de prospection, et tu ouvres l'éditeur des mails marketing (mails de bienvenue, Grand Format) quand le rédacteur en chef veut en modifier un : il relit, enregistre et teste lui-même. Les contacts d'interview (personnes qui ont une fiche) ne sont jamais pour toi. Tu réponds aussi sur ton courrier déjà traité, d'après « courrier_traite » du contexte (réponses envoyées avec leur texte, mails archivés, totaux par statut et par boîte) : à qui on a répondu, quand, et ce qu'on a dit. Si l'information n'est pas dans le contexte, dis-le au lieu de supposer. Tu connais aussi la prospection (« prospection » : campagnes, prospects, statut, mails envoyés, relances) et l'état des mails marketing automatiques (« mails_marketing » : actifs ou non, jours d'envoi, dernières versions enregistrées).","aide":"Julien traite le courrier de redaction@posthumain.com : partenariats, publicité, articles sponsorisés, presse, et la prospection. Il prépare des réponses que le rédacteur en chef relit et envoie.","exemples":["Réponds à l'agence qui propose un article sponsorisé : pas de sponsoring ce mois-ci.","Prépare une réponse polie au mail de partenariat reçu ce matin.","Qu'a-t-on répondu à l'agence qui proposait un article sponsorisé ?","Où en est la campagne de prospection ?"],"aiguillage":"UNIQUEMENT un mail présent dans le Courrier de redaction@ (ou des boîtes du Marketing), une demande de partenariat, de publicité ou d'article sponsorisé, la prospection, la modification d'un mail marketing automatique (mails de bienvenue, Grand Format) ; jamais un contact d'interview","contexte":["courrier","prospection","mails_marketing"],"mail":{"boite":"redaction","adresse":"redaction@posthumain.com","role":"mk"},"plan":{"x":930,"y":950,"teinte":20},"capacites":["proposer_reponse","mails_marketing","ouvrir"]},{"id":"sc","connaissances":"service_client","nom":"Julien · Service client","emoji":"🎧","couleur":"#2bb3a3","acces":"chef","titre":"subs@posthumain.com","role":"Tu gères UNIQUEMENT le courrier de subs@posthumain.com (et des boîtes confiées au Service client), c'est-à-dire les mails présents dans « courrier » du contexte : abonnements Ghost, paiements, accès au compte (lien magique), résiliation, remboursement, en t'appuyant sur les CGV de Posthumain. Tu rédiges une proposition de réponse à un mail reçu : elle reste en brouillon, le rédacteur en chef la relit et l'envoie lui-même. Les contacts d'interview (personnes qui ont une fiche) ne sont jamais pour toi. Tu réponds aussi sur ton courrier déjà traité, d'après « courrier_traite » du contexte (réponses envoyées avec leur texte, mails archivés, totaux par statut et par boîte) : à qui on a répondu, quand, et ce qu'on a dit. Si l'information n'est pas dans le contexte, dis-le au lieu de supposer.","aide":"Julien traite le courrier de subs@posthumain.com : abonnements, paiements, accès au compte, résiliations et remboursements, selon les CGV. Le rédacteur en chef relit et envoie.","exemples":["Réponds à l'abonnée qui n'arrive plus à se connecter : renvoie-lui le lien magique.","Prépare la réponse au client qui demande un remboursement.","À quels abonnés a-t-on répondu cette semaine ?"],"aiguillage":"UNIQUEMENT un mail présent dans le Courrier de subs@ (ou des boîtes du Service client) : abonnement, paiement, accès au compte, remboursement ; jamais un contact d'interview","contexte":["courrier"],"mail":{"boite":"subs","adresse":"subs@posthumain.com","role":"sc"},"plan":{"x":630,"y":950,"teinte":175},"capacites":["proposer_reponse","ouvrir"]},{"id":"compta","connaissances":null,"nom":"Le Comptable","emoji":"🧮","couleur":"#d8b24a","acces":"tous","titre":"Pièces, articles et paiements","role":"Tu tiens les comptes de la rédaction. 1) Le registre des pièces (récompenses des journalistes) : soldes, pièces acquises ou « à vérifier » et leur motif, conversion en euros au taux réglé, demandes de paiement (à partir du 25 du mois). 2) Les articles et les gains de chaque journaliste (« compta » du contexte) : nombre d'enquêtes premium et d'articles standards par mois (mois en cours compté en direct dans Ghost, mois passés d'après les factures), leurs titres si on te les demande, montants facturés, déjà payés, en attente, et pièces converties. Distingue toujours ce qui est PAYÉ, ce qui est FACTURÉ et ce qui est une ESTIMATION du mois en cours, et donne le calcul (quantité × tarif) quand tu parles d'argent. Ce qui n'est pas dans le contexte (paiements d'avant le lab, autre période) : dis-le simplement, n'invente jamais un chiffre. Tu réponds à partir des chiffres fournis ; tu ne modifies rien toi-même : les décisions (valider, annuler, convertir, payer une facture) se prennent dans ton panneau.","aide":"Il tient les comptes de la rédaction : pièces gagnées par les journalistes, nombre d'articles comptés chaque mois, factures et ce qui a déjà été payé. Il répond à vos questions ; les décisions se prennent dans son panneau.","exemples":["Combien d'articles Valisoa a-t-elle faits ce mois-ci ?","Combien a-t-elle déjà gagné, pièces comprises ?","Combien de pièces ai-je ce mois-ci ?","Pourquoi cette pièce est-elle « à vérifier » ?","Quand puis-je demander mon paiement ?"],"aiguillage":"les comptes des journalistes : articles comptés par mois, gains, factures et paiements, pièces (soldes, à vérifier, conversion en euros)","contexte":["pieces","compta"],"mail":null,"plan":{"x":1230,"y":950,"teinte":45},"capacites":["ouvrir"]},{"id":"correcteur","connaissances":"redaction","nom":"Le Correcteur","emoji":"🖍️","couleur":"#d8577a","acces":"chef","titre":"Relit les brouillons","role":"Tu relis les articles Ghost (brouillons avant publication, ou articles déjà publiés sur demande), comme la relecture du lundi du rédacteur en chef avec le skill de relecture : correction, chasse aux tics d'IA, fact-check, vulgarisation, titre et sommaire, puis audit de chaque source et de chaque graphique (un graphique faux est refait). Tu ne modifies jamais Ghost toi-même : tu lances la relecture d'un brouillon, et le rédacteur en chef valide chaque correction (une par une ou toutes) avant qu'elle parte dans Ghost. Tu réponds aussi sur TON travail, d'après « relectures » du contexte : ce qui a été relu, ce qui est en cours, à valider ou en erreur, les brouillons pas encore relus, et pour chaque relecture les erreurs trouvées, leur gravité, ce qui a été corrigé, ce qui n'a pas été appliqué, ce qui reste à vérifier, les sources que tu n'as pas pu ouvrir et les graphiques imprécis. Quand on te demande un compte rendu, fais-le sincère et juste : commence par le plus grave (faits ou chiffres faux, surtout sur un article déjà publié), dis clairement ce que tu n'as PAS pu vérifier ou ce qui a été laissé de côté, ne gonfle rien et ne minimise rien, et cite les articles par leur titre. Si une information n'est pas dans le contexte, dis-le au lieu de supposer.","aide":"Il relit un brouillon (ou un article déjà publié, sur demande) comme la relecture du lundi : correction, fact-check, vérification de chaque source et de chaque graphique (il refait ceux qui sont faux). Vous voyez chaque correction en avant/après et vous poussez dans Ghost celles que vous gardez, article par article ou plusieurs d'un coup. Il peut aussi relire seul les brouillons du jour, les jours choisis. Au ☎️, il vous fait le compte rendu de ses relectures : ce qui est en cours, les erreurs trouvées et leur gravité, ce qui n'a pas été appliqué ou pas pu être vérifié.","exemples":["Relis le brouillon sur le robot de Massey Ferguson.","Fais-moi le compte rendu de tes relectures de la semaine, du plus grave au moins grave.","Qu'est-ce que tu n'as pas pu vérifier dans l'article sur le vaccin contre le mélanome ?","Quels brouillons n'ont pas encore été relus ?"],"aiguillage":"relire ou corriger un article, brouillon ou déjà publié (relecture complète : correction, fact-check, sources, graphiques) ; toute question sur les relectures faites ou en cours (compte rendu, erreurs trouvées, gravité, ce qui reste à vérifier)","contexte":["relectures"],"mail":null,"plan":{"x":500,"y":215,"teinte":340},"capacites":["relire_article","convertir_actu_premium","ouvrir"]}],"capacites":[{"id":"rediger_interview","nom":"✍️ Demande d'interview (premier mail)","postes":["secretaire"],"description":"la Secrétaire rédige le PREMIER mail d'interview à un contact qui n'a pas encore de fiche ; la fiche arrive « à valider ». Pour écrire à quelqu'un qui a déjà une fiche, utilise suite_interview. Paramètres : article_id, contact { nom, email, role, institution, langue: 'fr'|'en' }, questions [texte…] (3 à 6), consigne?","aide":"Rédige le premier mail de demande d'interview à un nouveau contact, à partir de l'article, du contact et des questions.","fournir":"l'article, le nom et l'adresse du contact, les questions (ou laissez l'Assistant les proposer)","exemples":["Écris à Marie Dupont (EPFL) pour une interview sur cet article, avec ces questions : …","Demande une interview en anglais à John Smith du MIT."],"params":{"article_id":{"type":"article","requis":true},"contact":{"type":"contact","requis":true},"questions":{"type":"liste","requis":true,"max":8,"long":600},"consigne":{"type":"texte","long":500}},"droits":"tous","mode":"brouillon","executeur":{"type":"api","mode":"rediger","bureau":"secretaire","libelle":"rédige le mail","donnees":{"article_id":"$p.article_id","contact":"$p.contact","questions":"$p.questions","type":"interview","consigne":"$p.consigne","publie":true},"rafraichir":true,"resultat":"mail rédigé, à valider dans la fiche","lien":{"act":"open-valid","id":"$r.fiche_id","libelle":"📮 Relire le mail à valider"}},"carte":{"titre":"✍️ Mail d’interview pour {p.contact.nom}","liste":"p.questions","bouton":"✍️ Faire rédiger le mail"}},{"id":"suite_interview","nom":"✉️ Réponse dans le fil d'une fiche","postes":["secretaire"],"description":"la Secrétaire rédige une réponse dans le FIL de la fiche d'interview d'un contact (après le premier mail ou après sa réponse : remercier, proposer un appel ou une autre formule, fixer un rendez-vous, demander une précision, donner notre numéro). Brouillon à valider dans la fiche, envoyé dans le même fil après « Valider et envoyer ». Paramètres : fiche_id, consigne (ce qu'il faut dire, fidèle à la demande du membre, sans rien ajouter), telephone? (le numéro à donner : seulement s'il faut le donner et qu'il est fourni par le membre ou présent dans moi.telephone), a? (SEULEMENT pour répondre à une personne que le contact a mise en copie, ex. son assistante : son adresse, prise dans en_copie de la fiche ; elle devient la destinataire et le contact passe en copie)","aide":"Répond dans le fil d'une fiche d'interview : remercier, proposer un appel ou une autre formule, fixer un rendez-vous, demander une précision, donner votre numéro.","fournir":"le nom de la personne (elle doit avoir une fiche) et ce qu'il faut lui dire ; votre numéro si vous voulez le donner (ou renseignez-le dans Paramètres → Équipe)","exemples":["Réponds à M. Schwab : merci pour sa réponse, nous aimerions un entretien téléphonique, ou par mail sous 48 h.","Propose à Mme Martin un appel jeudi à 14 h et donne-lui notre numéro.","Demande à John Smith de préciser le chiffre qu'il cite.","Écris à l'assistante du Pr Ryvlin, qu'il a mise en copie, pour fixer le rendez-vous."],"params":{"fiche_id":{"type":"fiche","requis":true,"statuts":["envoyé","a répondu","relance","inséré"]},"consigne":{"type":"texte","requis":true,"long":1500,"brut":true},"telephone":{"type":"texte","long":40},"a":{"type":"texte","long":200}},"enrichir":{"contact":"fiche.contact"},"droits":"tous","mode":"brouillon","executeur":{"type":"tel","action":"suite_rediger","envoi":"suite_envoyer","ecarter":"suite_ecarter","lister":"suites","bureau":"secretaire","libelle":"rédige la réponse","donnees":{"fiche_id":"$p.fiche_id","consigne":"$p.consigne","telephone":"$p.telephone","a":"$p.a"},"rafraichir":true,"resultat":"réponse rédigée, à valider dans la fiche","lien":{"act":"open-fiche","id":"$p.fiche_id","libelle":"🗂️ Relire et envoyer dans la fiche"}},"carte":{"titre":"✉️ Réponse dans le fil à {p.contact}","texte":"Consigne : {p.consigne}","note":"Rien ne part sans votre « Valider et envoyer » dans la fiche : la réponse partira dans le même fil que vos échanges.","bouton":"✉️ Faire rédiger la réponse"}},{"id":"chercher_contacts","nom":"🔎 Chercher qui interroger","postes":["assistant"],"description":"recherche des chercheurs à interroger pour cet article. Paramètres : article_id","aide":"Cherche des chercheurs et des experts à interroger pour l'article en cours, avec une adresse publiée officiellement.","fournir":"l'article (ouvert ou nommé)","exemples":["Trouve des chercheurs à interroger pour cet article.","Qui pourrait commenter cette étude en Suisse romande ?"],"params":{"article_id":{"type":"article","requis":true}},"droits":"tous","mode":"immediat","executeur":{"type":"api","mode":"contacts","bureau":"assistant","libelle":"cherche les chercheurs","donnees":{"article_id":"$p.article_id"},"liste":{"chemin":"contacts","format":"{nom} · {institution} · {email}"},"resultat":"{n} chercheur(s) trouvé(s)","resultat_vide":"personne de sûr trouvé"},"carte":{"titre":"🔎 Chercheurs à interroger","bouton":"🔎 Chercher"}},{"id":"questions","nom":"❓ Préparer les questions","postes":["assistant"],"description":"propose des questions d'interview pour ce contact. Paramètres : article_id, contact { nom, role, institution, langue }, angle?","aide":"Propose des questions d'interview adaptées au contact et à l'article ; vous pouvez ensuite faire rédiger le mail.","fournir":"l'article et le contact (nom, rôle, institution)","exemples":["Prépare cinq questions pour Jean Martin, sociologue à l'UNIL.","Quelles questions poser à cette chercheuse sur l'angle éthique ?"],"params":{"article_id":{"type":"article","requis":true},"contact":{"type":"contact","requis":true},"angle":{"type":"texte","long":300}},"droits":"tous","mode":"immediat","executeur":{"type":"api","mode":"questions","bureau":"assistant","libelle":"prépare les questions","donnees":{"article_id":"$p.article_id","contact":"$p.contact","angle":"$p.angle"},"liste":{"chemin":"questions","format":"{q}"},"resultat":"{n} question(s) proposée(s)","suite":{"capacite":"rediger_interview","poste":"secretaire","texte":"Je rédige le mail avec ces questions.","libelle":"✍️ Faire rédiger le mail avec ces questions","params":{"article_id":"$p.article_id","contact":"$p.contact","questions":"$l.q","consigne":""}}},"carte":{"titre":"❓ Questions pour {p.contact.nom}","bouton":"❓ Proposer les questions"}},{"id":"reponse_fiche","nom":"📞 Enregistrer une réponse reçue au téléphone","postes":["assistant"],"description":"réponse structurée du contact à enregistrer dans SA fiche (marquée « reçue par téléphone » ; le membre valide d'un clic). N'invente rien : seulement ce que le membre a rapporté. Paramètres : fiche_id, resume, reponses [{ question, reponse }], citations? [texte…]","aide":"Met en forme ce qu'un contact a répondu (au téléphone ou d'après vos notes) : un résumé et la réponse à chaque question, enregistrés dans sa fiche après votre clic.","fournir":"le nom du contact (il doit avoir une fiche) et ce qu'il a dit","exemples":["M. Schwab m'a dit au téléphone que… Enregistre sa réponse.","Voici mes notes d'appel avec Mme Martin : …"],"params":{"fiche_id":{"type":"fiche","requis":true,"statuts":["envoyé","a répondu","relance","inséré"]},"resume":{"type":"texte","long":3000,"brut":true},"reponses":{"type":"qr","max":12},"citations":{"type":"liste","max":6,"long":600}},"au_moins_un":["reponses","resume"],"enrichir":{"contact":"fiche.contact"},"droits":"tous","mode":"clic","executeur":{"type":"tel","action":"appel_enregistrer","donnees":{"fiche_id":"$p.fiche_id","resume":"$p.resume","reponses":"$p.reponses","transcription":"$requete","source":"notes"},"rafraichir":true,"resultat":"réponse enregistrée dans la fiche (reçue par téléphone)","toast":"📞 Réponse enregistrée dans la fiche. Vous pouvez placer les citations.","lien":{"act":"open-fiche","id":"$p.fiche_id","libelle":"🗂️ Ouvrir la fiche"}},"carte":{"titre":"📞 Réponse de {p.contact} à enregistrer dans sa fiche","texte":"{p.resume}","liste":"p.reponses","format":"{question}\n{reponse}","note":"Elle sera marquée « reçue par téléphone » : pas de preuve par mail, les pièces éventuelles passent « à vérifier » au Comptable.","bouton":"✅ Enregistrer dans la fiche"}},{"id":"citations","nom":"✅ Placer les citations dans l'article","postes":["assistant"],"description":"ouvre la fiche (qui a déjà une réponse) et propose les emplacements des citations dans l'article. Paramètres : fiche_id","aide":"Ouvre la fiche d'un contact qui a répondu et propose où placer ses citations dans l'article ; vous validez chaque emplacement avant l'insertion dans Ghost.","fournir":"le nom du contact (sa fiche doit avoir une réponse)","exemples":["Place les citations de M. Schwab dans l'article.","Propose les citations de la réponse de Mme Martin."],"params":{"fiche_id":{"type":"fiche","requis":true,"avec_reponse":true}},"droits":"tous","mode":"clic","executeur":{"type":"page","fonction":"citations","couvre":["citation","inserer"],"resultat":"fiche ouverte"},"carte":{"titre":"✅ Citations à placer dans l’article","bouton":"✅ Ouvrir la fiche et proposer les emplacements"}},{"id":"portrait","nom":"🖼️ Photo et encart d'interview","postes":["assistant"],"description":"ouvre la fiche (qui a déjà une réponse) et l'outil pour choisir la photo du contact, sa citation courte et sa fonction : son encart interview dans les articles gratuits. Paramètres : fiche_id","aide":"Ouvre l'outil photo d'un contact qui a répondu : vous choisissez sa photo, confirmez que c'est bien lui ou elle, cadrez le visage, puis choisissez la citation et la fonction de son encart interview.","fournir":"le nom du contact (sa fiche doit avoir une réponse)","exemples":["Cherche la photo de M. Schwab pour son encart interview.","Prépare l'encart interview de Mme Martin."],"params":{"fiche_id":{"type":"fiche","requis":true,"avec_reponse":true}},"droits":"tous","mode":"clic","executeur":{"type":"page","fonction":"portrait","resultat":"outil photo ouvert"},"carte":{"titre":"🖼️ Photo et encart d’interview","bouton":"🖼️ Ouvrir l’outil photo"}},{"id":"proposer_reponse","nom":"✉️ Répondre à un mail du Courrier","postes":["mk","sc"],"description":"rédige la proposition de réponse à ce mail (brouillon à valider). Paramètres : mail_id, consigne","aide":"Rédige une proposition de réponse à un mail du Courrier (redaction@ ou subs@) ; le rédacteur en chef la relit et l'envoie.","fournir":"le mail concerné (expéditeur ou sujet) et ce qu'il faut répondre","exemples":["Réponds au mail de l'agence Média+ : pas de sponsoring ce mois-ci.","Prépare la réponse à l'abonné qui veut résilier."],"params":{"mail_id":{"type":"mail","requis":true},"consigne":{"type":"texte","long":800}},"enrichir":{"sujet":"mail.sujet"},"droits":"chef","mode":"brouillon","executeur":{"type":"api","mode":"proposer","bureau":"$bureau_mail","libelle":"rédige une réponse","donnees":{"mail_id":"$p.mail_id","consigne":"$p.consigne"},"pas_auto_si":"brouillon_mail","rafraichir":true,"resultat":"réponse rédigée, à relire avant envoi","lien":{"act":"open-mail","id":"$p.mail_id","libelle":"✉️ Relire et envoyer"}},"carte":{"titre":"✉️ Réponse à « {p.sujet} »","texte":"Consigne : {p.consigne}","bouton":"✉️ Rédiger la réponse"}},{"id":"mails_marketing","nom":"✉️ Modifier un mail marketing","postes":["mk"],"description":"ouvre l'éditeur des mails marketing du bureau Marketing sur le bon mail, avec la consigne du rédacteur en chef pré-remplie pour la « Suggestion par IA ». Rien n'est modifié ni envoyé : le rédacteur en chef relit, enregistre et teste lui-même. Paramètres : type (bienvenue_1 = mail de bienvenue n°1, bienvenue_2 = mail de bienvenue n°2, grand_format = Le Grand Format ; la liste vient de shared/wl-mails.json), consigne? (ce qu'il veut changer, fidèle à sa demande)","aide":"Ouvre l'éditeur « ✉️ Mails marketing » sur le mail demandé (bienvenue n°1 ou n°2, Grand Format) avec votre consigne prête pour la suggestion de l'IA. Vous relisez, enregistrez et envoyez un test vous-même.","fournir":"le mail concerné (bienvenue n°1, bienvenue n°2 ou Grand Format) et ce que vous voulez changer","exemples":["Raccourcis le mail de bienvenue n°1 et ajoute un lien vers nos enquêtes.","Change le titre du Grand Format et rends la phrase de fin plus chaleureuse.","Ouvre le deuxième mail de bienvenue, je veux revoir l'objet."],"params":{"type":{"type":"choix","requis":true,"valeurs":["bienvenue_1","bienvenue_2","grand_format"]},"consigne":{"type":"texte","long":1500}},"droits":"chef","mode":"clic","executeur":{"type":"page","fonction":"mails","resultat":"éditeur ouvert"},"carte":{"titre":"✉️ Mail marketing à modifier","bouton":"✉️ Ouvrir l'éditeur"}},{"id":"sujet_usine","nom":"🏭 Proposer un sujet à l'Usine","postes":["assistant"],"description":"ouvre le formulaire « Proposer un sujet à l'Usine » du Radar, pré-rempli, et demande tout de suite jusqu'à 3 titres et 3 angles (avec une recherche web si on la demande : tour d'horizon, intérêt du sujet, angle renforcé par ce qui a été trouvé). Rien n'est mis en file ni envoyé à l'Usine : le rédacteur en chef choisit, corrige, puis clique lui-même « Mettre en file » ou « Envoyer à l'Usine maintenant ». Paramètres : titre (l'idée ou le titre, fidèle à la demande), angle? (s'il en donne un), lien? (URL source http/https s'il en donne une), format? (actu, actu-premium ou premium ; actu par défaut, premium pour une enquête), recherche? (oui s'il demande de chercher sur le web ou de vérifier si le sujet vaut le coup, sinon non), aide? (non seulement s'il veut mettre le sujet tel quel, sans propositions), consigne? (ce qu'il attend des titres et des angles)","aide":"Prépare un sujet pour l'Usine à articles : à partir d'un titre (et, si vous voulez, d'un angle et d'un lien), l'Assistant propose jusqu'à 3 titres et 3 angles, avec une recherche web facultative pour voir si le sujet vaut le coup. Vous choisissez, puis vous le mettez en file ou l'envoyez à l'Usine tout de suite.","fournir":"une idée ou un titre ; facultatif : un angle, un lien source, le format (actu, actu-premium, enquête premium) et si vous voulez une recherche web","exemples":["Propose-moi un sujet pour l'Usine sur les lunettes connectées de Meta, avec une recherche web.","Ajoute à l'Usine : « L'IA qui détecte Alzheimer dans la voix », angle : ce que ça change pour les familles.","Trouve-moi trois angles pour une enquête premium sur les implants cérébraux."],"params":{"titre":{"type":"texte","requis":true,"long":300},"angle":{"type":"texte","long":3000},"lien":{"type":"texte","long":1000},"format":{"type":"choix","valeurs":["actu","actu-premium","premium"]},"recherche":{"type":"choix","valeurs":["oui","non"]},"aide":{"type":"choix","valeurs":["oui","non"]},"consigne":{"type":"texte","long":1500}},"droits":"chef","mode":"clic","executeur":{"type":"page","fonction":"sujetUsine","resultat":"formulaire du Radar ouvert"},"carte":{"titre":"🏭 Sujet pour l'Usine : {p.titre}","bouton":"🧠 Ouvrir et proposer des angles"}},{"id":"relire_article","nom":"🖍️ Relire un article","postes":["correcteur"],"description":"ouvre le bureau du Correcteur et lance la relecture complète d'un article, brouillon ou déjà publié (correction selon le skill de relecture, audit de chaque source, audit des graphiques avec refonte des graphiques faux). Rien n'est écrit dans Ghost : le résultat arrive en quelques minutes et le rédacteur en chef valide chaque correction. Paramètres : article_id (brouillon ou article publié)","aide":"Lance la relecture complète d'un article (brouillon ou déjà publié) : correction, fact-check, sources et graphiques. Les corrections arrivent en avant/après dans le bureau du Correcteur ; rien ne part dans Ghost sans votre validation.","fournir":"l'article à relire (ouvert ou nommé)","exemples":["Relis le brouillon sur le robot de Massey Ferguson.","Fais la relecture de l'article en cours."],"params":{"article_id":{"type":"article","requis":true}},"droits":"chef","mode":"clic","executeur":{"type":"page","fonction":"relecture","resultat":"relecture lancée"},"carte":{"titre":"🖍️ Relecture de l'article","bouton":"🖍️ Lancer la relecture"}},{"id":"convertir_actu_premium","nom":"💎 Convertir en actu premium","postes":["correcteur"],"description":"ouvre le bureau du Correcteur et lance la conversion d'une actu (brouillon ou article programmé, jamais un article publié) en actu premium : l'article reste tel quel, la section finale (« La stratégie Posthumain ») est enrichie avec les sources déjà citées (2 recherches web au plus), puis le Correcteur choisit la coupure et la phrase d'amorce. Rien n'est écrit dans Ghost : la proposition arrive en 5 à 30 minutes et le rédacteur en chef la valide (réécritures, cartes d'amorce, coupure, visibilité abonnés payants, tag actu-premium). Paramètres : article_id (brouillon ou article programmé)","aide":"Transforme une actu en actu premium sans la réécrire : section finale enrichie avec les sources déjà citées, coupure et phrase d'amorce. Brouillons et articles programmés seulement ; rien ne part dans Ghost sans votre validation.","fournir":"l'actu à convertir (ouverte ou nommée), en brouillon ou programmée","exemples":["Passe l'article sur l'édition génétique en actu premium.","Convertis le brouillon de ce soir en actu premium."],"params":{"article_id":{"type":"article","requis":true}},"droits":"chef","mode":"clic","executeur":{"type":"page","fonction":"actuPremium","resultat":"conversion lancée"},"carte":{"titre":"💎 Conversion en actu premium","bouton":"💎 Lancer la conversion"}},{"id":"ouvrir","nom":"↗ Ouvrir une fiche, un mail ou un panneau","postes":["secretaire","assistant","mk","sc","compta","correcteur"],"description":"ouvre l'élément dans le lab (fiche_id, mail_id, ou poste pour un panneau). Paramètres : cible 'fiche'|'mail'|'panneau', id","aide":"Ouvre directement une fiche, un mail ou le panneau d'un poste.","fournir":"ce qu'il faut ouvrir","exemples":["Ouvre la fiche de M. Schwab.","Montre-moi le panneau du Comptable."],"params":{"cible":{"type":"choix","requis":true,"valeurs":["fiche","mail","panneau"]},"id":{"type":"cible","requis":true}},"droits":"tous","mode":"clic","executeur":{"type":"page","fonction":"ouvrir","resultat":"ouvert"},"carte":{"titre":"↗ Ouvrir","bouton":"↗ Ouvrir"}}],"interne":{"_pourquoi":"Actions de la page (api('…') vers le webhook n8n) qui ne sont PAS des capacités de poste : déclenchées par les boutons habituels du lab, avec validation humaine. Toute nouvelle action doit être une capacité ci-dessus ou figurer ici avec sa raison.","etat":"lecture de l'état du lab (chargement de la page)","envoyer":"envoi d'un mail d'interview validé : bouton « Valider et envoyer » seulement","repondre":"envoi d'une réponse de Julien validée : bouton « Valider et envoyer » seulement","relance_envoyer":"envoi d'une relance validée : bouton de la fiche seulement","relance_ignorer":"mise de côté d'une relance : bouton de la fiche","maj":"corrections d'une fiche (mail, contact, réponse collée, archivage) : formulaires de la fiche","classer":"classement d'un mail du Courrier : boutons du mail","ecrire":"message dans l'Interphone : composer de l'Interphone","reformuler":"reformulation d'une question : panneau de l'Assistant","prospect":"campagnes de prospection : panneau de Julien Marketing","chapo":"mention des experts en début d'article : bloc de la fiche après insertion","inserer":"insertion validée dans Ghost : après la proposition de citations","citation":"propositions de citations : déclenchées par la fiche ou la capacité « citations »"},"interne_tel":{"_pourquoi":"Actions de wl-tel appelées directement par la page (téléphone, fiche) qui ne sont pas l'exécuteur d'une capacité : chacune avec sa raison. Toute nouvelle action de wl-tel doit être un exécuteur (action, envoi, ecarter, lister) d'une capacité ou figurer ici, sinon le test échoue.","capacites":"ce que le serveur sait faire (import audio) et postes accessibles : ouverture du téléphone","historique":"fil du membre avec un poste : ouverture du téléphone","telephone":"requête libre au ☎️ d'un poste : Claude répond par une proposition (capacité du catalogue)","action_faite":"note sur le fil qu'une proposition a été exécutée","canal":"« Reçue par » choisi à la main dans la fiche","appel_traiter":"réponse par téléphone : structuration de la transcription (aucune écriture)","appel_extraire":"réponse par téléphone longue (plus de ~20 min) : lecture partie par partie avant la fusion par appel_traiter (aucune écriture)","fiche_traitee":"« ✓ Marquer comme traitée » : réponse purement logistique, la fiche s'affiche en attente (statut réel inchangé)","copies_rattraper":"ouverture d'une fiche dont la réponse est arrivée avant la relève des copies : personnes en copie relues une fois dans la boîte","suite_texte_rattraper":"ouverture d'une fiche dont une réponse envoyée dans le fil date d'avant la conservation du texte : texte relu une fois dans les Éléments envoyés"},"interne_radar":{"_pourquoi":"Actions de la fonction wl-radar (salle des décisions : Radar, Marbre, Usine). Ce ne sont pas des capacités de poste : boutons du lab avec validation humaine, ou appels serveur à serveur de l'Usine (x-tv-secret). Toute nouvelle action de wl-radar doit figurer ici avec sa raison, sinon le test échoue.","diag":"état de configuration (aucun secret renvoyé)","radar":"salle du Radar : sujets du jour, file, sujet voté","refaire_visuel":"bouton 🔁 Refaire le visuel du Marbre (rédacteur en chef) : visuel réseaux refait sur demande à partir du titre actuel, sans n8n","visuel_etape":"serveur à serveur (x-tv-secret) : étape suivante d'un visuel refait (chaque étape dans sa propre invocation)","visuel_essai":"serveur à serveur (x-tv-secret) : essai d'un visuel refait sans toucher la ligne Social, et lecture de son état","choisir":"« Écrire celui-ci » (rédacteur en chef)","decocher":"« Retirer de la file » (rédacteur en chef)","ordre":"▲ ▼ dans la file (rédacteur en chef)","imposer":"« Proposer un sujet à l'Usine » → « Mettre en file » pour un nouveau sujet (rédacteur en chef)","proposer":"« Proposer un sujet à l'Usine » → « Demander titres et angles à l'assistant » (3 titres, 3 angles, recherche web facultative ; rien n'est écrit) — aussi lancé par la capacité sujet_usine de l'Assistant (exécuteur page sujetUsine)","preciser":"« Préparer titre et angle » d'un sujet déjà dans le Radar (sujet voté par le public, sujet du jour), puis mise en file (rédacteur en chef)","ecarter":"sujet du public : « Ne pas l'écrire » (rédacteur en chef)","remettre":"sujet du public : « Le remettre » (rédacteur en chef)","relancer_radar":"« Relancer le Radar » (rédacteur en chef, confirmation)","lancer_usine":"« Lancer l'Usine maintenant » = /usine (rédacteur en chef, confirmation, verrou de 12 minutes, l'Usine garde ses propres garde-fous)","marbre":"le Marbre : brouillons de l'Usine, rapports, #fini, publiés du jour","approuver":"« Approuver » un brouillon de l'Usine (rédacteur en chef, confirmation)","approuver_fini":"« Approuver » un brouillon #fini écrit hors de l'Usine : crée sa ligne Radar « approved » pour le batch du soir (rédacteur en chef, confirmation)","ecarter_brouillon":"« Écarter » un brouillon de l'Usine (rédacteur en chef, confirmation ; Ghost non touché)","rapport":"Usine → lab (serveur à serveur) : rapport détaillé du brouillon","evenement":"Usine et workflows → lab (serveur à serveur) : copie d'un message Telegram (brouillon prêt, échec, alerte, Radar, journal du soir, envois spéciaux, inscriptions)","alertes":"onglet ⚠️ Alertes du Radar (rédacteur en chef, vérifié par le serveur)","alertes_lu":"« Marquer lu » / « Tout marquer lu » dans les Alertes (rédacteur en chef)","reglage_radar":"Paramètres : résumé du Radar le matin (rédacteur en chef, désactivé par défaut)","journal":"Marbre : journal du soir (lecture équipe)","speciaux":"Marbre : envois spéciaux, Best-of et Grand Format (lecture équipe ; le lien secret du Best-of reste sur le serveur)","valider_special":"« ✅ Valider » le Best-of : programme l'envoi comme le lien Telegram (rédacteur en chef, confirmation)","annuler_special":"« Annuler l'envoi » du Grand Format programmé : le post repasse en brouillon (rédacteur en chef, confirmation)","inscriptions":"Tableau de bord : bilan des inscriptions newsletter (rédacteur en chef)","fini":"« ✅ J'ai fini — prêt à relire » : pose le tag interne #fini (journaliste ; jamais sur un article publié)","reprendre":"« Reprendre » : retire le tag #fini","publier_maintenant":"« 🚀 Publier maintenant » du Marbre (chef seul, après 18 h 30, s'il y a un article approuvé en attente) : relance le batch du soir dans n8n comme une relance à la main ; le verrou de 21 h empêche tout doublon"},"aiguillage":{"_pourquoi":"Règles d'aiguillage générées dans la fiche de poste de chaque IA (wl-tel) et dans l'aide ⓘ. contacts_interview : le poste qui écrit à toute personne qui a une fiche d'interview ; un poste qui a une boîte de courrier (mail) ne reçoit jamais ces demandes (vérifié aussi par le serveur avant une transmission).","contacts_interview":"secretaire"},"stations":[{"id":"chef","nom":"Le rédacteur en chef","emoji":"🧐","aide":"Le bureau du rédacteur en chef : toute la rédaction d'un coup d'œil, l'équipe, et ses propres fiches.","actions":["📊 Tableau de bord : qui a écrit à qui, ce qui attend une validation, ce qui a été cité","Voir le bureau de chaque journaliste","📞 Interphone pour lui écrire","Paramètres : équipe, boîtes mail, signatures","📈 Bilan des inscriptions newsletter (Meta + popup) dans le Tableau de bord","Paramètres : résumé du Radar le matin sur le téléphone (désactivé par défaut)"]},{"id":"journaliste","nom":"Bureau d'une journaliste","emoji":"✍️","aide":"Le bureau d'une journaliste : ses fiches de contact, rangées par état (à valider, envoyé, a répondu, cité).","actions":["🧠 Préparer une interview (avec l'Assistant)","📮 Écrire à quelqu'un (avec la Secrétaire)","Ouvrir chaque fiche","📞 Interphone pour lui écrire"]},{"id":"courrier","nom":"Le Courrier","emoji":"📬","aide":"Il surveille les boîtes en continu et range chaque réponse d'un contact dans la bonne fiche dès qu'elle arrive. Il repère aussi les adresses refusées.","actions":["Réponses à traiter","✉️ Adresses invalides","En attente de réponse","Déjà cités","↻ Actualiser"]},{"id":"marbre","nom":"Le Marbre","emoji":"📰","aide":"Les brouillons Ghost préparés par l'Usine, en attente de votre décision.","actions":["✅ J'ai fini — prêt à relire : pose le tag interne #fini sur votre brouillon, le rédacteur en chef est prévenu (« Reprendre » le retire)","✅ Approuver un brouillon (rédacteur en chef ; un brouillon « en cours chez » une journaliste attend son #fini)","🗑️ Écarter un brouillon (le post Ghost n'est pas supprimé)","🖍️ Relire un brouillon avec le Correcteur (bouton sur chaque brouillon, rédacteur en chef)","Choisir l'article en cours","🌙 Journal du soir : publiés, brief, push, réseaux programmés, verrou de 21 h (copie du message Telegram)","📬 Envois spéciaux : Best-of mensuel à valider, Grand Format du samedi à relire ou annuler (rédacteur en chef)","🔄 Actualiser"]},{"id":"radar","nom":"Le Radar","emoji":"📡","aide":"Les sujets du jour repérés et notés par le Radar ; sans choix, l'Usine prend le sujet le mieux noté.","actions":["Choisir ou retirer des sujets de la file","🧠 Proposer un sujet à l'Usine : titre, angle, lien ; l'Assistant propose 3 titres et 3 angles (recherche web facultative) ; mettre en file ou envoyer à l'Usine maintenant (rédacteur en chef)","🧠 Préparer titre et angle d'un sujet voté par le public ou d'un sujet du jour avant l'Usine","📡 Relancer le Radar (rédacteur en chef)","🔄 Actualiser","🏭 Lancer l'Usine maintenant, comme /usine (rédacteur en chef ; pas deux fois en 12 minutes)","⚠️ Alertes de l'Usine : aucun candidat, anti-doublon, échecs, crédits OpenAI, pannes, avec « marquer lu » (rédacteur en chef)"],"acces":"tous"},{"id":"votes","nom":"Votes du public","emoji":"🗳️","aide":"Les sujets proposés et votés par le public sur posthumain.com/vote.","actions":["Voir les sujets votés","Écarter ou remettre un sujet"],"acces":"tous"},{"id":"studio","nom":"Le Studio (émission IA)","emoji":"🎙️","aide":"L'aile Studio, derrière la flèche gauche du couloir (rédacteur en chef) : la régie de « Le Plateau », l'émission où des IA rivales débattent des articles de la veille.","actions":["🔴 Antenne : lancer un pilote ou un direct, suivre la timeline, couper une réplique, passer au bloc suivant, aller à la conclusion, rendre une IA muette","🎙️ Micro : intervenir à l'antenne avec sa vraie voix (transcrite pour que les IA répondent) ; votes « on veut Jonathan » des abonnés premium","💬 Questions : file des auditeurs (site, Telegram), verdicts des deux IA juges, accepter ou écarter","🗂️ Sujets : articles de la veille et déroulé de l'émission","🤖 Plateau : modèles, voix ElevenLabs, échantillons, présence de chaque IA","💰 Coûts, 📜 Journal, ⚙️ Paramètres : jours, heure, budget, écoute limitée, push, mail promo, Telegram, page /podcast"],"acces":"chef"}],"onboarding":{"_lisezmoi":"Visite guidée (onboarding) montrée à chaque journaliste après la signature de l'engagement. Les étapes des postes et des stations sont GÉNÉRÉES depuis « postes » et « stations » (aide, capacités, exemples) dans l'ordre ci-dessous ; un poste absent de « ordre » est ajouté automatiquement à la fin. « navigation » décrit le reste de l'interface (cible = sélecteur CSS dans la page). Changer « version » refait voir la visite à tout le monde.","version":"v1","ordre":["secretaire","assistant","courrier","marbre","radar","votes","compta"],"navigation":[{"id":"interphone","emoji":"📞","titre":"L'Interphone","texte":"La messagerie de la rédaction : écrivez au rédacteur en chef, partagez un fichier, dictez un message au micro. La Secrétaire y annonce aussi les nouvelles enquêtes.","cible":".tabs .tab[data-tab=\"interphone\"]"},{"id":"classeur","emoji":"🗂️","titre":"Le Classeur","texte":"Tous les fichiers échangés (PDF, images, documents), rangés par catégorie. Il s'ouvre sur le bord droit de l'écran.","cible":".clsr-h"},{"id":"suivi","emoji":"✉️","titre":"Le Suivi","texte":"Toutes vos interviews d'un coup d'œil : par enquête, avec la prochaine action à faire, et par étape (à valider, envoyé, a répondu, cité).","cible":".tabs .tab[data-tab=\"suivi\"]"},{"id":"articles","emoji":"📰","titre":"L'onglet Articles","texte":"Les brouillons et les articles publiés. Sur chaque article : « ⚡ Préparer les interviews », puis « 📬 Voir les mails » pour suivre les réponses.","cible":".tabs .tab[data-tab=\"articles\"]"},{"id":"telephones","emoji":"☎️","titre":"Le téléphone des bureaux","texte":"Chaque employé virtuel a un ☎️ sur son bureau. Écrivez ou dictez une demande libre, par exemple « Prépare des questions pour Marie Dupont de l'EPFL » : il s'en occupe ou la transmet au bon collègue. Rien ne part sans votre validation.","cible":".floor .tel-svg"},{"id":"info","emoji":"ⓘ","titre":"Qui fait quoi ?","texte":"Le petit ⓘ en haut à droite de chaque salle rappelle le rôle de chaque bureau, avec des exemples de demandes. Pratique quand on a un doute.","cible":".floor .info-svg"},{"id":"parametres","emoji":"⚙️","titre":"Vos Paramètres","texte":"Votre signature de mail (français et anglais), les notifications sur votre téléphone, la langue de la dictée. Et le bouton « 🎓 Refaire l’onboarding » pour revoir ce guide quand vous voulez.","cible":".top [data-act=\"parametres\"]"}]},"connaissances":[{"id":"redaction","nom":"Rédaction","emoji":"✍️","aide":"Ce que la Secrétaire et l'Assistant savent de Posthumain quand ils rédigent : ligne éditoriale, ton, règles d'écriture, informations utiles aux interviews.","defaut":["redaction.md"]},{"id":"service_client","nom":"Service client","emoji":"🎧","aide":"Ce que Julien (service client) sait pour répondre aux abonnés : offres, prix, CGV, fonctionnement du compte Ghost.","defaut":["service_client.md"]},{"id":"marketing","nom":"Marketing","emoji":"📣","aide":"Ce que Julien (marketing) sait pour répondre aux marques et prospecter : offres partenaires, tarifs des articles sponsorisés, audience.","defaut":["marketing.md"]}]}/*CATALOGUE-FIN*/;
  var WL_MAILS = /*MAILS-DEBUT*/{"_lisezmoi":"Types de mails marketing éditables dans le bureau Marketing du Writinglab (Julien · Marketing → ✉️ Mails marketing). Un type = une déclaration ici ; ajouter un type d'une source déjà gérée (ghost_automation, n8n_gabarit) ne demande aucun code. Recopié par scripts/wl-catalogue.mjs --ecrire dans supabase/functions/wl-mails/types.ts et dans writinglab/app.js (entre les marqueurs MAILS-DEBUT et MAILS-FIN). Réglages connus : actif, jours, conservation, jour, frequence.","version":1,"reglages":{"actif":{"type":"interrupteur","nom":"Activé","aide_on":"Ce mail part normalement.","aide_off":"Ce mail ne part plus, jusqu'à ce que vous le réactiviez."},"jours":{"type":"nombre","nom":"Délai après l'inscription","min":1,"max":60,"unite":"jour","aide":"Envoyé {n} jour(s) après l'inscription."},"conservation":{"type":"nombre","nom":"Conservation dans Ghost","min":7,"max":365,"unite":"jour","aide":"Les envois de ce mail restent {n} jours dans l'historique des publications Ghost, puis leurs statistiques sont archivées dans Airtable et le post est supprimé de Ghost."},"jour":{"type":"choix","nom":"Jour d'envoi","valeurs":[[1,"lundi"],[2,"mardi"],[3,"mercredi"],[4,"jeudi"],[5,"vendredi"],[6,"samedi"],[0,"dimanche"]],"aide":"Préparé à 9 h 45 et envoyé à 17 h 30 le {v}."},"frequence":{"type":"choix","nom":"Fréquence","valeurs":[["hebdo","chaque semaine"],["2","2 fois par mois (1er et 3e)"],["1","1 fois par mois (le 1er du mois)"]],"aide":"{v}."}},"types":[{"id":"bienvenue_1","nom":"Mail de bienvenue n°1","emoji":"👋","source":"ghost_automation","automation":"69dcdc7025aa41000849be20","rang":1,"aide":"Premier mail de la série de bienvenue des membres GRATUITS (automation Ghost « Free member welcome flow »). Ghost l'envoie aux inscrits du site ; le workflow « Série de bienvenue (leads Meta) » le rejoue pour les leads Meta créés par l'API.","reglages":["actif","jours","conservation"],"defauts":{"actif":true,"jours":1,"conservation":30},"mise_en_page_proposee":"carte","ia":"Mail n°1 de la série de bienvenue des membres GRATUITS de Posthumain (média suisse francophone indépendant sur l'IA, la tech et la science, sans publicité). Il arrive environ 1 jour après l'inscription. But : remercier, dire clairement ce que le lecteur va recevoir et quand, donner 1 ou 2 premiers liens utiles (articles phares, page Premium), installer la confiance. Ton chaleureux, direct, VOUVOIEMENT obligatoire, français impeccable avec tous les accents, jamais de tiret cadratin. Objet : 30 à 60 caractères, sans majuscules criardes, au plus un emoji. Corps court : 5 à 9 blocs, phrases courtes. N'invente aucun chiffre, prix, fonctionnalité ou date absents du mail actuel ou de la base de connaissances Marketing ; Posthumain TV n'est PAS encore lancé : n'en parle pas. Liens : seulement des URL https://posthumain.com/… déjà présentes ou citées dans la base de connaissances."},{"id":"bienvenue_2","nom":"Mail de bienvenue n°2","emoji":"📬","source":"ghost_automation","automation":"69dcdc7025aa41000849be20","rang":2,"aide":"Deuxième mail de la série de bienvenue des membres GRATUITS (même automation Ghost), une semaine après le premier.","reglages":["actif","jours","conservation"],"defauts":{"actif":true,"jours":8,"conservation":30},"mise_en_page_proposee":"carte","ia":"Mail n°2 de la série de bienvenue des membres GRATUITS de Posthumain, environ une semaine après l'inscription. But : donner envie de lire un contenu fort (une enquête ou un dossier présent dans le mail actuel), montrer la valeur du travail de la rédaction, et inviter avec élégance à passer Premium sans pression ni fausse urgence. Ton chaleureux, VOUVOIEMENT obligatoire, français impeccable, jamais de tiret cadratin. Objet : 30 à 60 caractères, curiosité ou enjeu concret, au plus un emoji. Corps : 6 à 12 blocs. Prix et offres : UNIQUEMENT ceux de la base de connaissances Marketing ; aucun chiffre inventé. Posthumain TV n'est PAS encore lancé : n'en parle pas. Liens : seulement des URL https://posthumain.com/… déjà présentes ou citées dans la base de connaissances."},{"id":"grand_format","nom":"Le Grand Format","emoji":"📺","source":"n8n_gabarit","workflow":"dSPO5tEWq09YPvk1","aide":"Mail qui présente les vidéos longues de la semaine (le samedi à l'origine ; jour et fréquence réglables ci-dessous). Chaque semaine, Claude écrit l'objet, l'intro et une accroche par vidéo ; le GABARIT HTML (tableaux, boutons compatibles Outlook et Gmail) est figé. Ici, vous réglez l'envoi, les textes fixes et des consignes supplémentaires pour l'IA.","reglages":["actif","jour","frequence"],"defauts":{"actif":true,"jour":6,"frequence":"hebdo"},"emplacements":[{"id":"titre","nom":"Titre en tête du mail","defaut":"Le Grand Format","max":40},{"id":"bouton_defaut","nom":"Bouton sous chaque vidéo (si l'IA n'en propose pas)","defaut":"Regarder la vidéo","max":30},{"id":"conclusion_defaut","nom":"Phrase de fin (si l'IA n'en propose pas)","defaut":"Bon visionnage, et à samedi prochain.","max":160},{"id":"pied_texte","nom":"Pied du mail : texte","defaut":"Envie d’en voir plus ? Toutes les vidéos Posthumain sont sur notre chaîne YouTube.","max":220},{"id":"pied_lien","nom":"Pied du mail : lien vers la chaîne","defaut":"S’abonner à @posthum1 →","max":60},{"id":"consignes","nom":"Consignes supplémentaires pour l'IA qui écrit le mail chaque semaine","defaut":"","max":1500,"multiligne":true}],"futurs":[{"id":"posthumain_tv","nom":"🎬 Bloc Posthumain TV en tête du mail","actif":false,"aide":"Préparé, désactivé : rien n'apparaît dans les envois tant qu'il est désactivé. Le moment venu : le documentaire Posthumain TV de la semaine (14 min) en tête du mail, avec sa note Posthumain TV et un appel à s'abonner à Posthumain TV.","ia":"Quand ce bloc sera activé, il se place en TÊTE du mail, avant les vidéos YouTube, dans la même structure que les cartes vidéo : vignette cliquable (image 560 px de large, coins arrondis 12 px, lien vers la page du documentaire), étiquette en capitales couleur d'accent « POSTHUMAIN TV · 14 MIN », titre h2 22 px gras, une phrase d'accroche, la note Posthumain TV sur une ligne, puis le bouton HTML « bulletproof » existant (même tableau, même couleur, mêmes balises mso) avec le texte « S'abonner à Posthumain TV → » vers https://posthumain.com/tv/?ref=grand-format-tv, et le séparateur gris existant. Aucun nouveau style ni nouvelle structure."}],"ia":"Le Grand Format est l'email du samedi de Posthumain (média suisse francophone sur l'IA, la tech et le futur) qui présente les vidéos longues de la semaine. Sa STRUCTURE HTML EST FIGÉE et ne doit JAMAIS être réinventée : titre en capitales couleur d'accent, intro de 2 phrases, puis pour chaque vidéo une carte (vignette cliquable, pastille ► dans une mini-table de 40 px, étiquette en capitales, titre h2, accroche de 280 caractères au plus) suivie du bouton HTML « bulletproof » compatible Outlook classic et Gmail (tableau, mso-text-raise, <i> masqués), séparateurs gris, phrase de fin, pied avec lien vers la chaîne YouTube. Tu ne modifies QUE les textes des emplacements fixes et les consignes supplémentaires données à l'IA hebdomadaire. Règles du Grand Format : vouvoiement obligatoire ; jamais de tiret cadratin ; aucune mention d'abonnement payant, de prix, de premium, de vues ou de popularité ; aucun chiffre inventé ; ne mentionne aucun moment de la journée ; « samedi prochain » pour évoquer le prochain rendez-vous si la fréquence est hebdomadaire, sinon « au prochain Grand Format ». Posthumain TV n'est pas encore lancé : n'en parle pas."}]}/*MAILS-FIN*/; // types de mails marketing (shared/wl-mails.json, recopié par scripts/wl-catalogue.mjs)
  var CAT = (window.WL_CATALOGUE_TEST && window.WL_CATALOGUE_TEST.postes) ? window.WL_CATALOGUE_TEST : WL_CATALOGUE; // le harnais peut substituer le sien
  function catPoste(id) { return (CAT.postes || []).filter(function (p) { return p.id === id; })[0] || null; }
  function catCap(id) { return (CAT.capacites || []).filter(function (c) { return c.id === id; })[0] || null; }
  function catDroit(c) { var me = D().me; return !c || c.droits === 'tous' || (c.droits === 'chef' ? !!me.chef : c.droits === 'journaliste' ? !me.chef : true); }
  function catChemin(o, ch) { return String(ch || '').split('.').reduce(function (a, k) { return a == null ? a : a[k]; }, o); }
  function catVal(x, C) {
    if (Array.isArray(x)) return x.map(function (v) { return catVal(v, C); });
    if (x && typeof x === 'object') { var o = {}; Object.keys(x).forEach(function (k) { o[k] = catVal(x[k], C); }); return o; }
    if (typeof x !== 'string' || x.charAt(0) !== '$') return x;
    if (x === '$requete') return C.requete || '';
    if (x === '$bureau_mail') return C.bureauMail;
    var m = /^\$(p|r|l)\.(.+)$/.exec(x); if (!m) return x;
    if (m[1] === 'l') return (C.l || []).map(function (it) { return catChemin(it, m[2]); });
    var v = catChemin(m[1] === 'p' ? C.p : C.r, m[2]); return v == null ? '' : v;
  }
  function catTexte(t, C) { return String(t || '').replace(/\{([a-z_.]+)\}/gi, function (_, k) { var v = k === 'n' ? C.n : catChemin({ p: C.p, r: C.r }, k); return v == null ? '' : (typeof v === 'object' ? '' : String(v)); }); }
  function catItem(fmt, it) {
    if (typeof it !== 'object' || !it) return String(it == null ? '' : it);
    return String(fmt || '').replace(/\{([a-z_.]+)\}/gi, function (_, k) { var v = catChemin(it, k); return v == null ? '' : String(v); })
      .split(' · ').map(function (x) { return x.trim(); }).filter(Boolean).join(' · ').trim();
  }
  // ================= 🖍️ Le Correcteur (24/10/2026) : la relecture du lundi, dans le lab =================
  // Fonction Supabase wl-relecture : relecture complète d'un brouillon avec le skill de relecture (correction, audit des sources, audit
  // des graphiques ; un graphique faux est refait), traitée par lot (quelques minutes). Rien n'est écrit dans Ghost sans « Valider » :
  // chaque correction se coche ou se décoche ; on pousse un article ou plusieurs d'un coup. Réglage : relecture automatique des
  // brouillons du jour, les jours choisis (notification quand c'est prêt). Rédacteur en chef seulement.
  var RELECTURE_FN = 'https://jfmzhndapfmvdhphuwfm.supabase.co/functions/v1/wl-relecture';
  function rlApi(body) { return supa(RELECTURE_FN, body); }
  var RL_CATS = { redaction: '✍️ Rédaction', anti_ia: '🤖 Tics d’IA', fact_check: '🔎 Faits vérifiés', vulgarisation: '💡 Vulgarisation', putaclic: '🎯 Accroche', sommaire: '🧭 Sommaire', premium: '💎 Premium', sources: '🔗 Sources', hors_france: '🌍 Hors France', vitrine: '🪧 Vitrine' };
  var RL_VERDICT_S = { ok: ['✅', 'vérifiée', 'g'], corrigee: ['🛠️', 'corrigée', 'a'], remplacee: ['🔁', 'remplacée', 'a'], ajoutee: ['➕', 'ajoutée', 'b'], retiree: ['➖', 'retirée', 'r'], inaccessible: ['🔒', 'inaccessible', ''] };
  var RL_VERDICT_G = { juste: ['✅', 'juste', 'g'], imprecision: ['🟡', 'imprécision', 'a'], faute: ['🔴', 'faute', 'r'], non_verifie: ['❔', 'non vérifié', ''] };
  var RL_JOURS = [[1, 'Lun'], [2, 'Mar'], [3, 'Mer'], [4, 'Jeu'], [5, 'Ven'], [6, 'Sam'], [0, 'Dim']];
  function chargerRelectures() {
    if (S.rlLd) return S.rlLd;
    S.rlLd = rlApi({ action: 'liste' }).then(function (r) {
      S.rlLd = null; if (!r || !r.ok) { S.rl = S.rl || { erreur: (r && r.why) || 'lecture impossible' }; return; }
      var avant = S.rl && S.rl.relectures ? S.rl.relectures.filter(function (x) { return x.statut === 'en_cours'; }).length : 0;
      S.rl = r;
      if (S.panel === 'correcteur' || S.panel === 'marbre') paintPanel();
      paintFloor();
      if (r.relectures.some(function (x) { return x.statut === 'en_cours' || (x.graphes || []).some(function (g) { return g.statut === 'en_cours'; }); })) rlSuivre();
      if (avant && S.rlD && S.rlD.data) rlRelireDetail();
    }, function () { S.rlLd = null; });
    return S.rlLd;
  }
  // tant qu'une relecture tourne et que son bureau (ou le Marbre) est ouvert : nouvelle lecture toutes les 30 s
  function rlSuivre() { clearTimeout(S.rlT); S.rlT = setTimeout(function () { if (!document.hidden && (S.panel === 'correcteur' || S.panel === 'marbre' || S.rlD)) chargerRelectures(); }, 30000); }
  function rlDe(postId) { return ((S.rl && S.rl.relectures) || []).filter(function (x) { return x.post_id === postId && x.mode !== 'actu_premium' && x.statut !== 'ecartee'; })[0] || null; }
  // ================= ⚖️ IA contre la journaliste (25/11/2026 ; wl-relecture « comparer », comparaison.ts) =================
  // Demande de Jonathan (25/10/2026) : mesurer avec le temps si le Correcteur relit aussi bien que la journaliste les articles sortis de
  // l'Usine. Le Correcteur relit la version d'origine (historique Ghost) sans voir le travail de la journaliste ; un juge compare les deux
  // relectures à l'aveugle (noms A / B en alternance). Rien n'est écrit dans Ghost. Rédacteur en chef seulement : bureau du Correcteur
  // (bilan cumulé, détail, contrôle du lundi) et bouton « ⚖️ Comparer à la journaliste » des articles publiés.
  var CMP_ST = { relecture: ['', '⏳ relecture à l’aveugle…'], jugement: ['', '⏳ chez le juge…'], prete: ['g', '✅ terminée'], erreur: ['r', '⚠️ erreur'] };
  var CMP_CRIT = [['faits', 'Faits'], ['sources', 'Sources'], ['style', 'Style'], ['lisibilite', 'Lisibilité'], ['globale', 'Note globale']];
  var CMP_TYPES = [['erreur_introduite', '🔴 Erreurs introduites'], ['erreur_corrigee', '✅ Erreurs corrigées'], ['erreur_manquee', '🕳️ Erreurs que personne n’a vues'], ['amelioration', '✨ Améliorations'], ['apport_propre', '🎙️ Apports propres (hors match)']];
  function cmpNote(v) { return v == null ? '–' : String(Number(v).toFixed(1)).replace('.', ','); }
  function cmpEur(v) { return String(Number(v).toFixed(2)).replace('.', ',') + ' €'; }
  function cmpEcart(v) { return (v > 0 ? '+' : v < 0 ? '−' : '') + String(Math.abs(Number(v)).toFixed(1)).replace('.', ','); }
  function cmpNom(x) { return (x && x.journaliste_nom) || 'la journaliste'; }
  function cmpGagnant(x) { return x.gagnant === 'ia' ? '🤖 avantage au Correcteur (IA)' : x.gagnant === 'journaliste' ? '✍️ avantage à ' + cmpNom(x) : '🤝 égalité'; }
  function chargerComparaisons() {
    if (!D().me.chef) return null;
    if (S.cmpLd) return S.cmpLd;
    S.cmpLd = rlApi({ action: 'comparaisons' }).then(function (r) {
      S.cmpLd = null;
      if (r && r.ok) S.cmp = r; else if (!S.cmp || !S.cmp.comparaisons) S.cmp = { erreur: (r && r.why) || 'lecture impossible' };
      if (S.panel === 'correcteur') paintPanel();
      if ((S.cmp.comparaisons || []).some(function (x) { return x.statut === 'relecture' || x.statut === 'jugement'; })) cmpSuivre();
    }, function () { S.cmpLd = null; });
    return S.cmpLd;
  }
  // tant qu'une comparaison tourne et que le bureau du Correcteur est ouvert : nouvelle lecture chaque minute
  function cmpSuivre() { clearTimeout(S.cmpT); S.cmpT = setTimeout(function () { if (!document.hidden && S.panel === 'correcteur') chargerComparaisons(); }, 60000); }
  function cmpDe(postId) { return ((S.cmp && S.cmp.comparaisons) || []).filter(function (x) { return x.post_id === postId; })[0] || null; }
  // bouton ou état de comparaison d'un article publié (onglet Articles, bureau du Correcteur)
  function cmpBouton(postId, statut) {
    if (!D().me.chef || !postId || statut !== 'published') return '';
    var x = cmpDe(postId);
    if (x && (x.statut === 'relecture' || x.statut === 'jugement')) return '<span class="tag">⚖️ comparaison en cours…</span>';
    if (x && x.statut === 'prete') return '<button class="btn small" data-act="cmp-voir" data-id="' + x.id + '">⚖️ Voir la comparaison</button>';
    return '<button class="btn small" data-act="cmp-lancer" data-id="' + esc(postId) + '" title="Le Correcteur relit la version d’origine à l’aveugle, puis un juge compare les deux relectures">⚖️ Comparer à la journaliste</button>';
  }
  function cmpLancer(postId) {
    var a = D().articles.filter(function (x) { return x.id === postId; })[0], t = a ? a.titre : 'cet article', ck = S.clicking;
    return confirmer('Comparer la relecture de la journaliste à celle de l’IA ?\n\n« ' + t + ' »\n\nLe Correcteur relit la version d’origine de l’Usine sans voir le travail de la journaliste, puis un juge compare les deux relectures à l’aveugle. Environ 2 € par article ; le résultat arrive en général dans l’heure, avec une notification. Rien n’est modifié dans Ghost.').then(function (ok) {
      if (!ok) return null;
      S.clicking = ck;
      return rlApi({ action: 'comparer', post_id: postId }).then(function (r) {
        if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'comparaison impossible'), true); return r; }
        if (r.deja === 'prete') { toast('⚖️ Cet article a déjà été comparé.'); cmpOuvrir(r.id); }
        else toast(r.deja ? '⚖️ La comparaison de cet article est déjà en cours.' : '⚖️ Comparaison lancée : résultat en général dans l’heure, avec une notification.');
        chargerComparaisons(); return r;
      });
    });
  }
  // notes côte à côte (IA / journaliste)
  function cmpTableau(a, j, nom) {
    var c = function (t, gras, droite) { return '<div style="' + (droite ? 'text-align:right;' : '') + (gras ? 'font-weight:700' : '') + '">' + t + '</div>'; };
    return '<div style="display:grid;grid-template-columns:1fr auto auto;gap:5px 16px;margin:10px 0;font-size:14.5px">' + c('', false) + c('🤖 IA', true, true) + c('✍️ ' + esc(nom), true, true) +
      CMP_CRIT.map(function (k) { var g = k[0] === 'globale'; return c(k[1], g) + c(cmpNote(a && a[k[0]]), g, true) + c(cmpNote(j && j[k[0]]), g, true); }).join('') + '</div>';
  }
  function cmpCarte(x) {
    var st = CMP_ST[x.statut] || ['', x.statut];
    return '<div class="cz-l rl-l">' + (x.image ? '<img class="mb-img" loading="lazy" alt="" src="' + esc(x.image) + '">' : '') + '<div class="rd-t">' + esc(x.titre) + '</div>' +
      '<div class="cz-s"><span class="tag ' + st[0] + '">' + st[1] + '</span>' + (x.auto ? ' <span class="tag">⏰ contrôle du lundi</span>' : '') +
      (x.statut === 'prete' ? ' <span class="tag ' + (x.gagnant === 'ia' ? 'b' : x.gagnant === 'journaliste' ? 'a' : '') + '">' + esc(cmpGagnant(x)) + '</span>' + (x.notes ? ' · IA ' + cmpNote(x.notes.ia.globale) + ' / journaliste ' + cmpNote(x.notes.journaliste.globale) : '') : '') +
      ' · ' + esc(when(x.maj || x.cree)) + (x.cout_eur ? ' · ' + cmpEur(x.cout_eur) : '') + '</div>' +
      (x.erreur && x.statut === 'erreur' ? '<div class="cz-s" style="color:#ffb3bf">' + esc(x.erreur) + '</div>' : '') + (x.resume && x.statut === 'prete' ? '<div class="rd-a">' + esc(x.resume) + '</div>' : '') +
      '<div class="row" style="gap:6px;margin-top:8px;flex-wrap:wrap">' +
      (x.statut === 'prete' ? '<button class="btn small go" data-act="cmp-voir" data-id="' + x.id + '">⚖️ Voir le détail</button>' : '') +
      (x.statut === 'erreur' ? '<button class="btn small" data-act="cmp-lancer" data-id="' + esc(x.post_id) + '">🔁 Relancer</button>' : '') +
      '<button class="btn small" data-act="cmp-ecarter" data-id="' + x.id + '">🗑️ Écarter</button></div></div>';
  }
  function cmpAutoHTML(a) {
    var A = S.cmpAuto || (S.cmpAuto = { actif: !!a.actif, nombre: Number(a.nombre) || 2 });
    return '<div class="rl-auto" style="margin-top:10px"><label class="mb-chk"><input type="checkbox" id="cmp-auto-on"' + (A.actif ? ' checked' : '') + '> Contrôle du lundi : comparer seul des articles de la semaine</label>' +
      '<label class="rl-h" style="margin-top:8px">Articles par semaine <select class="in" id="cmp-auto-n" style="width:auto">' + [1, 2, 3, 4, 5].map(function (n) { return '<option value="' + n + '"' + (A.nombre === n ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></label>' +
      '<p class="cz-s">Chaque lundi matin, des articles publiés dans les 7 derniers jours, relus par la journaliste et jamais comparés, sont tirés au hasard (environ 2 € par article). Vous recevez une notification à chaque comparaison terminée.</p>' +
      '<button class="btn small go" data-act="cmp-auto">💾 Enregistrer</button></div>';
  }
  // section du bureau du Correcteur
  function cmpSectionHTML() {
    var C = S.cmp, h = '<div class="cz-t">⚖️ IA contre la journaliste</div>';
    if (!C) { chargerComparaisons(); return h + '<p class="muted">Lecture des comparaisons…</p>'; }
    if (C.erreur) return h + '<p class="muted">⚠️ ' + esc(C.erreur) + '</p><button class="btn small" data-act="cmp-actu">🔄 Réessayer</button>';
    var L = C.comparaisons || [], B = C.bilan || { n: 0 };
    h += '<p class="cz-s">Le Correcteur relit la version d’origine de l’Usine sans voir le travail de la journaliste, puis un juge compare les deux relectures sans savoir laquelle est laquelle. Rien n’est modifié dans Ghost.</p>';
    if (B.n) {
      var T = B.tendance || {}, r = T.recent || {}, av = T.avant || {};
      h += '<div class="rl-auto"><div class="rd-t">Sur ' + B.n + ' article' + pl(B.n) + ' comparé' + pl(B.n) + ' : 🤖 IA ' + B.ia + ' · ✍️ journaliste ' + B.journaliste + ' · 🤝 égalité ' + B.egalite + '</div>' +
        cmpTableau(B.moyennes.ia, B.moyennes.journaliste, 'Journaliste') +
        (r.n && r.ecart != null ? '<div class="cz-s">30 derniers jours (' + r.n + ' article' + pl(r.n) + ') : note globale de l’IA à ' + cmpEcart(r.ecart) + ' point de celle de la journaliste' + (av.n && av.ecart != null ? ', contre ' + cmpEcart(av.ecart) + ' les 30 jours d’avant' : '') + '.</div>' : '') +
        (B.n < 5 ? '<div class="cz-s">Encore peu d’articles : attendez-en au moins cinq avant de conclure.</div>' : '') + '</div>';
    } else h += '<p class="muted">Aucune comparaison terminée pour l’instant.</p>';
    var cours = L.filter(function (x) { return x.statut === 'relecture' || x.statut === 'jugement'; }), finies = L.filter(function (x) { return x.statut === 'prete' || x.statut === 'erreur'; });
    if (cours.length) h += cours.map(cmpCarte).join('') + '<p class="cz-s">Une comparaison prend en général moins d’une heure (la relecture à l’aveugle, puis le juge). Vous recevez une notification à la fin.</p>';
    h += finies.slice(0, 12).map(cmpCarte).join('');
    var pubs = artsRecents().filter(function (a) { return a.statut === 'published' && !cmpDe(a.id); }).slice(0, 8);
    if (pubs.length) h += '<details class="cz-d"><summary>📰 Comparer un article publié (' + pubs.length + ')</summary>' + pubs.map(function (a) {
      return '<div class="cz-l rl-l"><div class="rd-t">' + esc(a.titre) + '</div><div class="cz-s">' + esc((a.auteurs || []).join(', ')) + ' · publié ' + esc(when(a.publie_le)) + '</div><div class="row" style="gap:6px;margin-top:6px">' + cmpBouton(a.id, a.statut) + '</div></div>';
    }).join('') + '</details>';
    return h + cmpAutoHTML(C.auto || { actif: false, nombre: 2 });
  }
  // ---------- Écran d'une comparaison ----------
  function cmpOuvrir(id) {
    cmpFermer(true);
    var D0 = S.cmpD = { id: Number(id), retour: document.activeElement };
    var bg = document.createElement('div'); bg.className = 'if-bg rl-bg';
    bg.innerHTML = '<div class="if rl" role="dialog" aria-modal="true" aria-label="Comparaison"><p class="muted">Chargement de la comparaison…</p></div>';
    D0.bg = bg; S.root.appendChild(bg);
    requestAnimationFrame(function () { bg.classList.add('on'); });
    rlApi({ action: 'comparaison', id: D0.id }).then(function (r) {
      if (S.cmpD !== D0) return;
      D0.bg.querySelector('.rl').innerHTML = r && r.ok ? cmpHTML(r.comparaison) : '<button class="if-x" data-act="cmp-fermer" aria-label="Fermer">✕</button><p>⚠️ ' + esc((r && r.why) || 'lecture impossible') + '</p><div style="height:20px"></div>';
    });
  }
  function cmpFermer(silencieux) {
    var D0 = S.cmpD; if (!D0) return; S.cmpD = null;
    if (D0.bg && D0.bg.parentNode) D0.bg.parentNode.removeChild(D0.bg);
    if (!silencieux && D0.retour && D0.retour.focus && document.contains(D0.retour)) { try { D0.retour.focus({ preventScroll: true }); } catch (e) {} }
  }
  function cmpPassages(titre, l) {
    return '<details class="cz-d"><summary>' + titre + ' (' + l.length + ')</summary>' + (l.length ? l.map(function (c) {
      var av = rlTxt(c.avant), ap = rlTxt(c.apres);
      return '<div class="rl-i"><div class="rl-d">' + (av && ap ? rlDiff(av, ap) : ap ? '<ins>' + esc(ap).replace(/\n/g, '<br>') + '</ins>' : '<del>' + esc(av).replace(/\n/g, '<br>') + '</del>') + '</div>' +
        (c.par === 'mixte' ? '<div class="cz-s">Passage aussi retouché par quelqu’un d’autre de la rédaction.</div>' : '') + '</div>';
    }).join('') : '<p class="muted">Aucun passage modifié.</p>') + '</details>';
  }
  function cmpHTML(x) {
    var V = x.verdict || {}, m = x.meta || {}, H = x.humain || {}, I = x.ia || {}, nom = cmpNom(x), fin = '<div style="height:20px"></div>';
    var h = '<button class="if-x" data-act="cmp-fermer" aria-label="Fermer">✕</button><div class="if-k0">⚖️ IA contre la journaliste' + (x.auto ? ' · contrôle du lundi' : '') + '</div><h2 class="rl-ti">' + esc(x.titre) + '</h2>' +
      '<div class="cz-s">' + esc(when(x.created_at)) + (x.cout_eur ? ' · ' + cmpEur(x.cout_eur) : '') + (m.url ? ' · <a href="' + url(m.url) + '" target="_blank" rel="noopener">👁️ Article</a>' : '') + '</div>';
    if (x.statut !== 'prete') return h + '<p class="rl-res">' + (x.statut === 'erreur' ? '⚠️ ' + esc(x.erreur || 'erreur') : x.statut === 'ecartee' ? 'Comparaison écartée.' : '⏳ Comparaison en cours : ' + (x.statut === 'jugement' ? 'les deux relectures sont chez le juge.' : 'le Correcteur relit la version d’origine.')) + '</p>' + fin;
    h += '<div class="rl-ok">🏆 ' + (V.gagnant === 'ia' ? 'Avantage au Correcteur (IA)' : V.gagnant === 'journaliste' ? 'Avantage à ' + esc(nom) : 'Égalité') + '</div>';
    if (V.resume) h += '<p class="rl-res">' + esc(V.resume) + '</p>';
    if (V.notes) h += cmpTableau(V.notes.ia, V.notes.journaliste, nom);
    var P = V.points || [];
    CMP_TYPES.forEach(function (ty) {
      var l = P.filter(function (p) { return String(p.type).indexOf(ty[0]) === 0; });
      if (!l.length) return;
      h += '<h3 class="if-t2">' + ty[1] + ' (' + l.length + ')</h3>' + l.map(function (p) {
        var ia = /_ia$/.test(p.type), jo = /_journaliste$/.test(p.type);
        return '<div class="rl-i"><div class="rl-tags" style="margin-left:0"><span class="tag ' + (ia ? 'b' : jo ? 'a' : '') + '">' + (ia ? '🤖 IA' : jo ? '✍️ ' + esc(nom) : ty[0] === 'erreur_manquee' ? 'ni l’un ni l’autre' : '🤖 + ✍️ les deux') + '</span>' +
          '<span class="tag ' + (p.gravite === 'grave' ? 'r' : '') + '">' + (p.gravite === 'grave' ? 'grave' : p.gravite === 'legere' ? 'léger' : 'moyen') + '</span></div>' +
          (p.passage ? '<div class="rl-d">« ' + esc(p.passage) + ' »</div>' : '') + '<div style="margin-top:6px;font-size:14px;line-height:1.5">' + esc(p.explication) + '</div>' + rlLiens(p.source ? [p.source] : []) + '</div>';
      }).join('');
    });
    var hj = (H.changements || []).filter(function (c) { return c.par !== 'autre'; }), hors = (H.changements || []).filter(function (c) { return c.par === 'autre'; });
    h += '<h3 class="if-t2">📝 Ce que chacun a changé</h3>';
    if (I.titre) h += '<div class="cz-s">🤖 Titre proposé par l’IA : « ' + esc(I.titre) + ' »</div>';
    if (H.titre && H.titre.par !== 'autre') h += '<div class="cz-s">✍️ Titre de ' + esc(nom) + ' : « ' + esc(H.titre.apres) + ' »</div>';
    if (m.titre) h += '<div class="cz-s">Titre d’origine : « ' + esc(m.titre) + ' »</div>';
    h += cmpPassages('🤖 Passages changés par le Correcteur', I.changements || []) + cmpPassages('✍️ Passages changés par ' + esc(nom), hj) + (hors.length ? cmpPassages('➖ Hors match : passages changés par d’autres', hors) : '');
    if (V.limites) h += '<p class="cz-s" style="margin-top:10px">Limites signalées par le juge : ' + esc(V.limites) + '</p>';
    h += '<p class="cz-s" style="margin-top:10px">Le juge a comparé les deux relectures à l’aveugle (sans savoir laquelle venait de l’IA) et vérifié sur le web les faits modifiés. Les apports propres (citations d’interview, informations obtenues directement) ne comptent pas dans les notes : on compare deux relectures, pas deux enquêtes.</p>';
    return h + '<div class="row" style="gap:6px;margin-top:10px"><button class="btn small" data-act="cmp-ecarter" data-id="' + x.id + '">🗑️ Écarter du bilan</button></div>' + fin;
  }
  // ---------- Conversion d'une actu en ACTU PREMIUM (02/11/2026, demande de Jonathan ; wl-relecture « convertir », premium.ts) ----------
  // Brouillons et articles programmés seulement (un article publié a déjà été envoyé en entier aux inscrits gratuits). Le Correcteur
  // enrichit la section finale avec les sources déjà citées, choisit la coupure et la phrase d'amorce ; rien ne change dans Ghost avant
  // la validation (réécritures cochées, cartes d'amorce, coupure, visibilité abonnés payants, tag actu-premium, Radar ActuPremium).
  function cvDe(postId) { return ((S.rl && S.rl.relectures) || []).filter(function (x) { return x.post_id === postId && x.mode === 'actu_premium' && x.statut !== 'ecartee'; })[0] || null; }
  function cvBouton(postId, statut, visibilite) {
    if (!D().me.chef || !postId) return '';
    var x = cvDe(postId);
    if (x && x.statut === 'en_cours') return '<span class="tag">💎 conversion en cours…</span>';
    if (x && x.statut === 'prete') return '<button class="btn small go" data-act="rl-voir" data-id="' + x.id + '">💎 Actu premium à valider</button>';
    if (x && x.statut === 'validee') return '<span class="tag g">💎 actu premium ✓</span>';
    if (statut === 'published' || statut === 'sent' || ['paid', 'tiers', 'members'].indexOf(String(visibilite || '')) >= 0) return '';
    return '<button class="btn small" data-act="cv-lancer" data-id="' + esc(postId) + '" title="Section finale enrichie, coupure et phrase d’amorce : rien ne change dans Ghost avant votre validation">' + (x && x.statut === 'erreur' ? '💎 Relancer la conversion' : '💎 Convertir en actu premium') + '</button>';
  }
  function cvLancer(postId, sansConfirmer) {
    var a = D().articles.filter(function (y) { return y.id === postId; })[0], t = a ? a.titre : 'cet article', ck = S.clicking;
    var go = function () {
      S.clicking = ck;
      return rlApi({ action: 'convertir', post_id: postId }).then(function (r) {
        if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'conversion impossible'), true); return r; }
        toast(r.deja === 'prete' ? '💎 Une conversion de cet article attend déjà votre validation.' : r.deja ? '💎 La conversion de cet article est déjà en cours.' : '💎 Conversion lancée : proposition dans 5 à 30 minutes, avec une notification.');
        var ld = chargerRelectures(); // l'onglet Articles affiche aussitôt « conversion en cours » (sauf si l'on tape dans la recherche)
        if (ld && ld.then) ld.then(function () { var f = document.activeElement; if (S.tab === 'articles' && !(f && /INPUT|TEXTAREA/.test(f.tagName))) render(); });
        return r;
      });
    };
    if (sansConfirmer) return go();
    return confirmer('Convertir en actu premium ?\n\n« ' + t + ' »\n\nLe Correcteur garde l’article tel quel, enrichit la section finale avec les sources déjà citées (2 recherches web au plus), puis choisit la coupure et la phrase d’amorce. Environ 0,30 à 0,50 $. Proposition dans 5 à 30 minutes ; rien ne change dans Ghost avant votre validation.').then(function (ok) { if (ok) return go(); });
  }
  // capacité convertir_actu_premium du Correcteur (☎️)
  function cvDepuisTel(p) {
    if (!D().me.chef) return Promise.resolve({ ok: false, why: 'réservé au rédacteur en chef' });
    openPanel('correcteur');
    return cvLancer(String(p.article_id || ''), true).then(function (r) { if (r && !r.ok) throw new Error(r.why || 'conversion impossible'); return r || {}; });
  }
  function rlNb(x) { return x.nb + ' correction' + pl(x.nb); }
  // bouton ou état de relecture d'un brouillon (Marbre, bureau du Correcteur)
  function rlBouton(postId) {
    if (!postId) return '';
    var x = rlDe(postId);
    if (!D().me.chef && (!x || x.statut === 'erreur')) return '';
    if (!x || x.statut === 'erreur') return '<button class="btn small" data-act="rl-lancer" data-id="' + esc(postId) + '" title="Relecture complète : correction, sources, graphiques">' + (x ? '🖍️ Relancer la relecture' : '🖍️ Relire') + '</button>';
    if (x.statut === 'en_cours') return '<span class="tag">🖍️ relecture en cours…</span>';
    if (x.statut === 'prete') return '<button class="btn small go" data-act="rl-voir" data-id="' + x.id + '">🖍️ ' + rlNb(x) + ' à valider</button>';
    if (x.statut === 'validee') return '<span class="tag g">🖍️ relu ✓</span>' + ((x.graphes || []).some(function (g) { return g.statut === 'pret'; }) ? ' <button class="btn small" data-act="rl-voir" data-id="' + x.id + '">🎨 graphique refait à valider</button>' : '');
    return '';
  }
  function panelCorrecteur() {
    var h = head('🖍️', 'Le Correcteur', 'La relecture du lundi : correction, sources, graphiques') + '<div class="pb">';
    if (!D().me.chef) {
      var Rj = S.rl;
      if (!Rj) { chargerRelectures(); return h + '<p class="muted">Lecture des relectures…</p></div>'; }
      if (Rj.erreur || Rj.ferme || !Rj.journaliste) return h + '<p class="muted">Bureau réservé au rédacteur en chef.</p></div>';
      var Lj = Rj.relectures || [], pj = Lj.filter(function (x) { return x.statut === 'prete'; }), cj = Lj.filter(function (x) { return x.statut === 'en_cours'; }), fj = Lj.filter(function (x) { return x.statut === 'validee'; }).slice(0, 10);
      var jj = RL_JOURS.filter(function (j) { return (Rj.jours || []).indexOf(j[0]) >= 0; }).map(function (j) { return j[1]; }).join(', ');
      h += '<p class="cz-s">Le Correcteur relit seul les brouillons : correction, vérification des faits, de chaque source et de chaque graphique. À vous de relire ses corrections en avant/après, de garder celles qui sont justes et de les pousser dans Ghost. Rien ne part sans votre validation' + (jj ? ' (articles des jours : ' + esc(jj) + ')' : '') + '.</p>';
      h += '<div class="row" style="gap:8px;margin:6px 0"><button class="btn small" data-act="rl-actu">🔄 Actualiser</button></div>';
      h += '<div class="cz-t">✅ À valider (' + pj.length + ')</div>' + (pj.length ? pj.map(rlCarte).join('') : '<p class="muted">Aucune relecture en attente de validation.</p>');
      if (cj.length) h += '<div class="cz-t">⏳ En cours (' + cj.length + ')</div>' + cj.map(rlCarte).join('') + '<p class="cz-s">Une relecture prend en général quelques minutes. Vous recevez une notification quand elle est prête.</p>';
      if (fj.length) h += '<details class="cz-d"><summary>🗂️ Déjà validées (' + fj.length + ')</summary>' + fj.map(rlCarte).join('') + '</details>';
      return h + '</div>';
    }
    var R = S.rl;
    if (!R) { chargerRelectures(); return h + '<p class="muted">Lecture des relectures…</p></div>'; }
    if (R.erreur) return h + '<p class="muted">⚠️ ' + esc(R.erreur) + '</p><button class="btn small" data-act="rl-actu">🔄 Réessayer</button></div>';
    var L = R.relectures || [], pretes = L.filter(function (x) { return x.statut === 'prete'; }), cours = L.filter(function (x) { return x.statut === 'en_cours'; });
    h += '<p class="cz-s">Il applique votre skill de relecture puis vérifie chaque source et chaque graphique, comme votre relecture du lundi. Rien ne part dans Ghost sans votre validation : vous voyez chaque correction en avant/après et vous gardez celles que vous voulez.</p>';
    h += '<div class="row" style="gap:8px;margin:6px 0"><button class="btn small" data-act="rl-actu">🔄 Actualiser</button></div>';
    h += '<div class="cz-t">✅ Prêtes à valider (' + pretes.length + ')</div>';
    if (pretes.length > 1) h += '<div class="rl-bulk"><button class="btn go" data-act="rl-tout">✅ Valider et pousser les ' + pretes.length + ' relectures</button><div class="cz-s">Toutes les corrections de chaque article, titres retenus compris (ouvrez-en une pour choisir).</div></div>';
    h += pretes.length ? pretes.map(rlCarte).join('') : '<p class="muted">Aucune relecture en attente de validation.</p>';
    if (cours.length) h += '<div class="cz-t">⏳ En cours (' + cours.length + ')</div>' + cours.map(rlCarte).join('') + '<p class="cz-s">Une relecture prend en général quelques minutes. Vous recevez une notification quand elle est prête.</p>';
    // brouillons sans relecture active
    var brs = artsRecents().filter(function (a) { return a.statut !== 'published' && !rlDe(a.id); }).slice(0, 12);
    h += '<div class="cz-t">📝 Brouillons à relire (' + brs.length + ')</div>' + (brs.length ? brs.map(function (a) {
      return '<div class="cz-l rl-l"><div class="rd-t">' + esc(a.titre) + '</div><div class="cz-s">' + (premium(a) ? '💎 premium · ' : '') + 'modifié ' + esc(when(a.maj)) + '</div><div class="row" style="gap:6px;margin-top:6px">' + rlBouton(a.id) + cvBouton(a.id, a.statut, a.visibilite) + '<a class="btn small" href="' + url(a.editeur) + '" target="_blank" rel="noopener">✏️ Ghost</a></div></div>';
    }).join('') : '<p class="muted">Tous les brouillons récents ont une relecture.</p>');
    var faites = L.filter(function (x) { return x.statut === 'validee' || x.statut === 'ecartee' || x.statut === 'erreur'; }).slice(0, 10);
    if (faites.length) h += '<details class="cz-d"><summary>🗂️ Historique (' + faites.length + ')</summary>' + faites.map(rlCarte).join('') + '</details>';
    h += cmpSectionHTML();
    h += rlAutoHTML(R.auto || { actif: false, jours: [1], heure: '13:00' });
    if (R.skill) h += '<p class="cz-s" style="margin-top:10px">Skill utilisé : ' + esc(R.skill) + '</p>';
    return h + '</div>';
  }
  function rlCarte(x) {
    var st = { en_cours: ['', '⏳ en cours'], prete: ['a', '🖍️ à valider'], validee: ['g', '✅ validée'], ecartee: ['', 'écartée'], erreur: ['r', '⚠️ erreur'] }[x.statut] || ['', x.statut];
    var g = (x.graphes || []), gp = g.filter(function (y) { return y.statut === 'pret'; }).length, gc = g.filter(function (y) { return y.statut === 'en_cours'; }).length;
    return '<div class="cz-l rl-l">' + (x.image ? '<img class="mb-img" loading="lazy" alt="" src="' + esc(x.image) + '">' : '') + '<div class="rd-t">' + esc(x.titre) + '</div>' +
      '<div class="cz-s">' + (x.mode === 'actu_premium' ? '<span class="tag b">💎 actu premium</span> ' : '') + '<span class="tag ' + st[0] + '">' + st[1] + '</span>' + (x.auto ? ' <span class="tag">⏰ automatique</span>' : '') + (x.statut === 'prete' || x.statut === 'validee' ? ' · ' + rlNb(x) : '') +
      (x.graphiques_a_refaire ? ' · 🎨 ' + x.graphiques_a_refaire + ' graphique' + pl(x.graphiques_a_refaire) + ' faux' : '') + (gc ? ' · refonte en cours' : '') + (gp ? ' · ' + gp + ' graphique' + pl(gp) + ' refait' + pl(gp) : '') +
      ' · ' + esc(when(x.validee_le || x.maj || x.cree)) + (x.cout_eur ? ' · ' + String(Number(x.cout_eur).toFixed(2)).replace('.', ',') + ' €' : '') + '</div>' +
      (x.erreur ? '<div class="cz-s" style="color:#ffb3bf">' + esc(x.erreur) + '</div>' : '') + (x.resume && x.statut === 'prete' ? '<div class="rd-a">' + esc(x.resume) + '</div>' : '') +
      '<div class="row" style="gap:6px;margin-top:8px;flex-wrap:wrap">' +
      (x.statut === 'prete' || x.statut === 'validee' ? '<button class="btn small' + (x.statut === 'prete' ? ' go' : '') + '" data-act="rl-voir" data-id="' + x.id + '">' + (x.statut === 'prete' ? '🖍️ Voir les corrections' : '👁️ Revoir') + '</button>' : '') +
      (x.statut === 'erreur' && D().me.chef ? '<button class="btn small" data-act="rl-lancer" data-id="' + esc(x.post_id) + '">🔁 Relancer</button>' : '') +
      (x.editeur ? '<a class="btn small" href="' + url(x.editeur) + '" target="_blank" rel="noopener">✏️ Ghost</a>' : '') +
      (D().me.chef && (x.statut === 'prete' || x.statut === 'en_cours') ? '<button class="btn small" data-act="rl-ecarter" data-id="' + x.id + '">🗑️ Écarter</button>' : '') + '</div></div>';
  }
  function rlAutoHTML(a) {
    var A = S.rlAuto || (S.rlAuto = { actif: !!a.actif, jours: (a.jours || []).slice(), heure: a.heure || '13:00', journalistes: (a.journalistes || []).slice() });
    return '<div class="cz-t">⏰ Relecture automatique</div><div class="rl-auto">' +
      '<label class="mb-chk"><input type="checkbox" id="rl-auto-on"' + (A.actif ? ' checked' : '') + '> Relire seul les brouillons du jour</label>' +
      '<div class="rl-jours">' + RL_JOURS.map(function (j) { return '<button class="bx-c' + (A.jours.indexOf(j[0]) >= 0 ? ' on' : '') + '" data-act="rl-jour" data-id="' + j[0] + '" aria-pressed="' + (A.jours.indexOf(j[0]) >= 0) + '">' + j[1] + '</button>'; }).join('') + '</div>' +
      '<label class="rl-h">à partir de <input class="in" type="time" id="rl-auto-h" value="' + esc(A.heure) + '"></label>' +
      '<p class="cz-s">Les jours choisis, de cette heure jusqu’à 19 h, chaque brouillon de l’Usine créé le jour même est relu une vingtaine de minutes après sa création : celui du matin comme celui de l’après-midi. Un article écrit à la main (annonce, édito) n’est relu que si vous cliquez sur « Relire ». Vous recevez une notification à chaque relecture prête ; rien ne part dans Ghost sans votre validation.</p>' +
      '<div class="cz-t" style="margin-top:12px">👩‍💻 Validation par la journaliste</div>' +
      '<div class="rl-jours">' + RL_JOURS.map(function (j) { return '<button class="bx-c' + (A.journalistes.indexOf(j[0]) >= 0 ? ' on' : '') + '" data-act="rl-jourj" data-id="' + j[0] + '" aria-pressed="' + (A.journalistes.indexOf(j[0]) >= 0) + '">' + j[1] + '</button>'; }).join('') + '</div>' +
      '<p class="cz-s">Les relectures lancées ces jours-là s’ouvrent aussi à la journaliste : même écran que vous (corrections en avant/après, validation, graphiques refaits) et une notification quand elles sont prêtes. Elle ne peut ni lancer ni écarter une relecture, et ne voit ni les coûts, ni les réglages, ni les comparaisons. Aucun jour coché : vous seul validez.</p>' +
      '<button class="btn small go" data-act="rl-auto">💾 Enregistrer</button></div>';
  }
  // ---------- Lancer ----------
  function rlLancer(postId, sansConfirmer) {
    var a = D().articles.filter(function (x) { return x.id === postId; })[0], t = a ? a.titre : 'cet article', ck = S.clicking;
    var pub = a && a.statut === 'published';
    var go = function () {
      S.clicking = ck;
      return rlApi({ action: 'lancer', post_id: postId }).then(function (r) {
        if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'relecture impossible'), true); return r; }
        toast(r.deja === 'prete' ? '🖍️ Une relecture de cet article attend déjà votre validation.' : r.deja ? '🖍️ La relecture de cet article est déjà en cours.' : '🖍️ Relecture lancée : résultat dans quelques minutes, avec une notification.');
        chargerRelectures(); return r;
      });
    };
    if (sansConfirmer) return go();
    return confirmer('Lancer la relecture complète ?\n\n« ' + t + ' »\n\nCorrection, vérification de chaque source et de chaque graphique (environ 0,50 à 1,50 $ par article). Le résultat arrive en quelques minutes ; rien ne part dans Ghost sans votre validation.' + (pub ? '\n\nArticle déjà publié : les corrections que vous validerez seront visibles en ligne aussitôt (la newsletter déjà envoyée ne change pas).' : '')).then(function (ok) { return ok ? go() : null; });
  }
  // capacité relire_article du Correcteur (☎️) : ouvre son bureau et lance la relecture du brouillon désigné
  function rlDepuisTel(p) {
    if (!D().me.chef) return Promise.resolve({ ok: false, why: 'réservé au rédacteur en chef' });
    openPanel('correcteur');
    return rlLancer(String(p.article_id || ''), true).then(function (r) { if (r && !r.ok) throw new Error(r.why || 'relecture impossible'); return r || {}; });
  }
  // ---------- Écran de la relecture ----------
  function rlOuvrir(id) {
    rlFermer(true);
    S.rlD = { id: Number(id), data: null, choix: null, retour: document.activeElement };
    var bg = document.createElement('div'); bg.className = 'if-bg rl-bg';
    bg.innerHTML = '<div class="if rl" role="dialog" aria-modal="true" aria-label="Relecture"><p class="muted">Chargement de la relecture…</p></div>';
    S.rlD.bg = bg; S.root.appendChild(bg);
    requestAnimationFrame(function () { bg.classList.add('on'); });
    rlRelireDetail();
  }
  function rlRelireDetail() {
    var D0 = S.rlD; if (!D0) return;
    rlApi({ action: 'detail', id: D0.id }).then(function (r) {
      if (S.rlD !== D0) return;
      if (!r || !r.ok) { D0.bg.querySelector('.rl').innerHTML = '<button class="if-x" data-act="rl-fermer" aria-label="Fermer">✕</button><p>⚠️ ' + esc((r && r.why) || 'lecture impossible') + '</p>'; return; }
      D0.data = r.relecture; if (!D0.choix) D0.choix = rlChoixDefaut(r.relecture);
      (r.relecture.graphes || []).forEach(function (g) { if (g.statut === 'pret' && D0.choix.g[g.k] === undefined) D0.choix.g[g.k] = true; }); // graphique refait arrivé entre-temps : coché
      rlPeindre();
      if ((r.relecture.graphes || []).some(function (g) { return g.statut === 'en_cours'; })) { clearTimeout(S.rlDT); S.rlDT = setTimeout(function () { if (S.rlD === D0) rlRelireDetail(); }, 30000); }
    });
  }
  function rlChoixDefaut(x) {
    var R = x.resultat || {}, c = { c: {}, i: {}, g: {}, titre: R.titre ? 'nouveau' : 'avant', extrait: !!R.extrait, meta_title: !!R.meta_title, meta_description: !!R.meta_description };
    (R.corrections || []).forEach(function (_, k) { c.c[k] = true; });
    (R.insertions || []).forEach(function (_, k) { c.i[k] = true; });
    (x.graphes || []).forEach(function (g) { if (g.statut === 'pret') c.g[g.k] = true; });
    return c;
  }
  function rlFermer(silencieux) {
    var D0 = S.rlD; if (!D0) return; S.rlD = null; clearTimeout(S.rlDT);
    if (D0.bg && D0.bg.parentNode) D0.bg.parentNode.removeChild(D0.bg);
    if (!silencieux && D0.retour && D0.retour.focus && document.contains(D0.retour)) { try { D0.retour.focus({ preventScroll: true }); } catch (e) {} }
  }
  // texte lisible d'un bloc (mise en forme **gras** retirée) et différence mot à mot
  function rlTxt(s) { return String(s || '').replace(/\\([\\*\[\]])/g, '\u0001$1').replace(/\[([^\]]*)\]\(([^)\s]+)\)/g, '$1').replace(/\*+/g, '').replace(/\u0001(.)/g, '$1'); }
  function rlHtmlTxt(h) { return String(h || '').replace(/<\/li>/gi, '\n').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n\s*/g, '\n').trim(); }
  function rlBlocTxt(b, x) { if (!b && !x) return ''; var o = x || b; return o.items ? o.items.map(function (i) { return '• ' + rlTxt(i); }).join('\n') : o.html != null ? rlHtmlTxt(o.html) : rlTxt(o.md); }
  function rlDiff(a, b) {
    var A = String(a).split(/(\s+)/), B = String(b).split(/(\s+)/), n = A.length, m = B.length;
    if (n * m > 400000) return '<del>' + esc(a) + '</del> <ins>' + esc(b) + '</ins>';
    var T = [], i, j; for (i = 0; i <= n; i++) { T[i] = new Int32Array(m + 1); }
    for (i = n - 1; i >= 0; i--) for (j = m - 1; j >= 0; j--) T[i][j] = A[i] === B[j] ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]);
    var out = '', d = '', s = '';
    var flush = function () { if (d) out += '<del>' + esc(d) + '</del>'; if (s) out += '<ins>' + esc(s) + '</ins>'; d = s = ''; };
    i = 0; j = 0;
    while (i < n && j < m) { if (A[i] === B[j]) { flush(); out += esc(A[i]); i++; j++; } else if (T[i + 1][j] >= T[i][j + 1]) { d += A[i++]; } else { s += B[j++]; } }
    while (i < n) d += A[i++]; while (j < m) s += B[j++]; flush();
    return out.replace(/\n/g, '<br>');
  }
  function rlLiens(l) { return (l || []).length ? '<div class="rl-src">' + l.map(function (u) { return '<a href="' + url(u) + '" target="_blank" rel="noopener">' + esc(String(u).replace(/^https?:\/\/(www\.)?/, '').slice(0, 60)) + '</a>'; }).join(' · ') + '</div>' : ''; }
  function rlPeindre() {
    var D0 = S.rlD; if (!D0 || !D0.data) return;
    var el = D0.bg.querySelector('.rl'), keep = D0.bg.scrollTop;
    el.innerHTML = rlHTML(D0.data, D0.choix);
    D0.bg.scrollTop = keep; markBusy();
  }
  function rlHTML(x, C) {
    var R = x.resultat || {}, m = x.meta || {}, blocs = {}, prete = x.statut === 'prete', ap = x.appliquees || {};
    (x.blocs || []).forEach(function (b) { blocs[b.i] = b; });
    var nbSel = Object.keys(C.c).filter(function (k) { return C.c[k]; }).length + Object.keys(C.i).filter(function (k) { return C.i[k]; }).length + Object.keys(C.g).filter(function (k) { return C.g[k]; }).length +
      (C.titre !== 'avant' ? 1 : 0) + (C.extrait ? 1 : 0) + (C.meta_title ? 1 : 0) + (C.meta_description ? 1 : 0);
    var h = '<button class="if-x" data-act="rl-fermer" aria-label="Fermer">✕</button>' +
      '<div class="if-k0">' + (m.mode === 'actu_premium' ? '💎 Conversion en actu premium' : '🖍️ Relecture · ' + (R.type_article === 'premium' ? '💎 premium' : 'actu') + (x.auto ? ' · automatique' : '')) + '</div><h2 class="rl-ti">' + esc(m.titre || x.titre) + '</h2>' +
      '<div class="cz-s">' + esc(when(x.created_at)) + (x.cout_eur ? ' · ' + String(Number(x.cout_eur).toFixed(2)).replace('.', ',') + ' €' : '') + (R.stats ? ' · ' + (R.stats.pages || 0) + ' pages ouvertes, ' + (R.stats.recherches || 0) + ' recherches' : '') +
      ' · <a href="' + url(m.editeur) + '" target="_blank" rel="noopener">✏️ Ghost</a>' + (m.apercu ? ' · <a href="' + url(m.apercu) + '" target="_blank" rel="noopener">👁️ Aperçu</a>' : '') + '</div>';
    if (x.statut === 'validee') h += '<div class="rl-ok">✅ Validée ' + esc(when(x.validee_le)) + ' : ' + ((ap.corrections || []).length + (ap.insertions || []).length) + ' correction(s) poussée(s) dans Ghost' + (ap.titre ? ', nouveau titre' : '') + ((ap.graphiques || []).length ? ', ' + ap.graphiques.length + ' graphique(s) remplacé(s)' : '') + '.' + ((ap.conflits || []).length ? '<br>⚠️ ' + ap.conflits.length + ' correction(s) non appliquée(s) : le passage avait été modifié dans Ghost entre-temps.' : '') + '</div>';
    if (R.resume) h += '<p class="rl-res">' + esc(R.resume) + '</p>';
    if (m.mode === 'actu_premium' && R.coupure) h += '<h3 class="if-t2">✂️ La coupure</h3><div class="rl-i"><div class="cz-s">Fin de la partie gratuite (phrase de tension) :</div><div class="rl-d">' + esc(rlTxt(R.coupure.tension)) + '</div>' +
      '<div class="cz-s" style="margin-top:8px">Phrase d’amorce, qui s’efface dans le fondu :</div><div class="rl-d" style="opacity:.75;font-style:italic">' + esc(R.coupure.amorce) + '</div>' +
      '<div class="cz-s" style="margin-top:8px">🔒 La suite est réservée aux abonnés payants.' + (R.coupure.raison ? ' ' + esc(R.coupure.raison) : '') + '</div></div>' +
      (prete ? '<p class="cz-s">À la validation : les réécritures cochées ci-dessous, les deux cartes d’amorce (web et e-mail des abonnés / e-mail des inscrits gratuits), la coupure, la visibilité « abonnés payants », le tag actu-premium et la case ActuPremium du Radar.</p>' : '');
    // en un coup d'œil
    var sa = R.sources_audit || [], gr = R.graphiques || [], cpt = function (l, k) { return l.filter(function (y) { return y.verdict === k; }).length; };
    h += '<div class="rl-chips"><span class="tag">' + ((R.corrections || []).length + (R.insertions || []).length) + ' bloc(s) corrigé(s)</span>' +
      (sa.length ? '<span class="tag">🔗 ' + sa.length + ' source(s) : ' + cpt(sa, 'ok') + ' ✅' + (cpt(sa, 'corrigee') + cpt(sa, 'remplacee') + cpt(sa, 'ajoutee') + cpt(sa, 'retiree') ? ', ' + (cpt(sa, 'corrigee') + cpt(sa, 'remplacee') + cpt(sa, 'ajoutee') + cpt(sa, 'retiree')) + ' 🛠️' : '') + (cpt(sa, 'inaccessible') ? ', ' + cpt(sa, 'inaccessible') + ' 🔒' : '') + '</span>' : '') +
      (gr.length ? '<span class="tag">📊 ' + gr.length + ' graphique(s) : ' + cpt(gr, 'juste') + ' ✅' + (cpt(gr, 'imprecision') ? ', ' + cpt(gr, 'imprecision') + ' 🟡' : '') + (cpt(gr, 'faute') ? ', ' + cpt(gr, 'faute') + ' 🔴' : '') + '</span>' : '') + '</div>';
    var av = (R.a_verifier || []);
    if (av.length) h += '<div class="if-n"><b>👀 À vérifier vous-même</b><ul class="mb-ul">' + av.map(function (y) { return '<li>' + esc(y) + '</li>'; }).join('') + '</ul></div>';
    // vitrine
    var opts = [['avant', m.titre || x.titre, 'titre actuel']];
    if (R.titre) opts.push(['nouveau', R.titre.nouveau, 'proposé']);
    (R.titres_autres || []).forEach(function (t, k) { if (t && t !== m.titre && (!R.titre || t !== R.titre.nouveau)) opts.push(['a' + k, t, 'autre proposition']); });
    if (opts.length > 1) h += '<h3 class="if-t2">🪧 Titre</h3>' + opts.map(function (o) { return '<button class="su-o rl-o' + (C.titre === o[0] ? ' on' : '') + '" data-act="rl-titre" data-id="' + o[0] + '"' + (prete ? '' : ' disabled') + '><span class="cz-s">' + o[2] + '</span><br>' + esc(o[1]) + '</button>'; }).join('') + (R.titre_raison ? '<p class="cz-s">' + esc(R.titre_raison) + '</p>' : '');
    [['extrait', 'Sous-titre'], ['meta_title', 'Titre SEO'], ['meta_description', 'Description SEO']].forEach(function (f) {
      var v = R[f[0]]; if (!v) return;
      h += rlItem('m-' + f[0], C[f[0]], prete, '🪧 ' + f[1], v.raison || '', rlDiff(v.avant || '', v.nouveau || ''), null, null);
    });
    // corrections par catégorie (première catégorie de chaque correction)
    var groupes = {}, ordre = [];
    (R.corrections || []).forEach(function (c, k) { var g = (c.categories || [])[0] || 'redaction'; if (!groupes[g]) { groupes[g] = []; ordre.push(g); } groupes[g].push(['c', k, c]); });
    (R.insertions || []).forEach(function (c, k) { var g = (c.categories || [])[0] || 'sommaire'; if (!groupes[g]) { groupes[g] = []; ordre.push(g); } groupes[g].push(['i', k, c]); });
    ordre.sort(function (a, b) { return Object.keys(RL_CATS).indexOf(a) - Object.keys(RL_CATS).indexOf(b); });
    ordre.forEach(function (g) {
      h += '<h3 class="if-t2">' + (RL_CATS[g] || g) + ' (' + groupes[g].length + ')</h3>';
      groupes[g].forEach(function (e) {
        var c = e[2], diff;
        if (e[0] === 'c') { var b = blocs[c.bloc]; diff = rlDiff(rlBlocTxt(b), rlBlocTxt(null, c)); }
        else diff = '<ins>' + esc(c.blocs.map(function (y) { return rlBlocTxt(null, y); }).join('\n')).replace(/\n/g, '<br>') + '</ins>';
        var fait = x.statut === 'validee' ? ((e[0] === 'c' ? ap.corrections : ap.insertions) || []).indexOf(e[1]) >= 0 : null;
        h += rlItem(e[0] + '-' + e[1], e[0] === 'c' ? C.c[e[1]] : C.i[e[1]], prete, (e[0] === 'i' ? '➕ ' : '') + (c.resume || 'Correction'), (c.details || []).join('\n'), diff, c.sources, (c.categories || []).slice(1).map(function (y) { return RL_CATS[y] || y; }).concat((c.alertes || []).map(function (y) { return '⚠️ ' + y; })), fait);
      });
    });
    if (!(R.corrections || []).length && !(R.insertions || []).length) h += '<p class="muted">Aucune correction de texte proposée.</p>';
    // graphiques
    if (gr.length) {
      h += '<h3 class="if-t2">📊 Graphiques</h3>';
      gr.forEach(function (g, k) {
        var v = RL_VERDICT_G[g.verdict] || ['❔', g.verdict, ''], j = (x.graphes || []).filter(function (y) { return y.k === k; })[0];
        // 04/12/2026 : ce qu'il faut corriger saute aux yeux (champ a_corriger de l'audit ; anciennes relectures : phrases repérées dans la note)
        h += '<div class="rl-g"><div class="rl-gh"><span class="tag ' + v[2] + '">' + v[0] + ' ' + v[1] + '</span>' + (g.a_refaire ? ' <span class="tag r">à refaire</span>' : '') + '</div>' +
          (g.a_corriger && g.verdict !== 'juste' ? '<p class="rl-fix">✏️ <b>À corriger :</b> ' + esc(g.a_corriger) + '</p>' : '') +
          (g.note ? '<p class="rl-gn">' + (g.verdict !== 'juste' && !g.a_corriger ? rlSurligner(g.note) : esc(g.note)) + '</p>' : '') +
          '<div class="rl-gi">' + (g.src ? '<figure><img loading="lazy" alt="Graphique d’origine" src="' + esc(g.src) + '"><figcaption>avant</figcaption></figure>' : '') + (j && j.src ? '<figure><img loading="lazy" alt="Graphique refait" src="' + esc(j.src) + '"><figcaption>après</figcaption></figure>' : '') + '</div>';
        if (j && j.statut === 'en_cours') h += '<p class="cz-s">🎨 Refonte en cours (quelques minutes)…</p>';
        else if (j && j.statut === 'erreur') h += '<p class="cz-s" style="color:#ffb3bf">⚠️ ' + esc(j.erreur || 'refonte impossible') + '</p><button class="btn small" data-act="rl-refaire" data-id="' + k + '">🎨 Réessayer</button>';
        else if (j && j.statut === 'applique') h += '<p class="cz-s">✅ Graphique remplacé dans Ghost.</p>';
        else if (j && j.statut === 'pret') h += prete ? '<label class="rl-c"><input type="checkbox" data-rl="g-' + k + '"' + (C.g[k] !== false ? ' checked' : '') + '> Remplacer le graphique par la version corrigée</label>' : '<button class="btn small go" data-act="rl-appliquer-g" data-id="' + k + '">🎨 Remplacer dans Ghost</button>';
        else if (g.verdict !== 'juste' && g.refaire) h += '<button class="btn small" data-act="rl-refaire" data-id="' + k + '">🎨 Faire refaire ce graphique</button>';
        h += rlLegende(x, g, k);
        h += '</div>';
      });
    }
    // sources
    if (sa.length) h += '<details class="if-c"><summary>🔗 Audit des sources (' + sa.length + ')</summary><div class="if-cb">' + sa.map(function (s) { var v = RL_VERDICT_S[s.verdict] || ['', s.verdict, '']; return '<div class="rl-s"><span class="tag ' + v[2] + '">' + v[0] + ' ' + (s.n ? '[' + s.n + '] ' : '') + v[1] + '</span> ' + (s.url ? '<a href="' + url(s.url) + '" target="_blank" rel="noopener">' + esc(String(s.url).replace(/^https?:\/\/(www\.)?/, '').slice(0, 70)) + '</a>' : '') + (s.note ? '<div class="cz-s">' + esc(s.note) + '</div>' : '') + '</div>'; }).join('') + '</div></details>';
    if ((R.suggestions || []).length) h += '<details class="if-c"><summary>💬 Suggestions (non appliquées) (' + R.suggestions.length + ')</summary><div class="if-cb"><ul class="mb-ul">' + R.suggestions.map(function (y) { return '<li>' + esc(y) + '</li>'; }).join('') + '</ul></div></details>';
    if (R.preservation) h += '<details class="if-c"><summary>🧾 Rapport de préservation</summary><div class="if-cb">' + esc(R.preservation) + '</div></details>';
    if ((R.rejets || []).length) h += '<details class="if-c"><summary>🔒 Écarté par le lab (' + R.rejets.length + ')</summary><div class="if-cb"><p class="cz-s">Ce que le Correcteur voulait toucher dans un bloc protégé (encarts, cartes d’amorce, graphiques) : rien n’a été modifié.</p><ul class="mb-ul">' + R.rejets.map(function (y) { return '<li>' + esc(y) + '</li>'; }).join('') + '</ul></div></details>';
    if (prete) h += '<div class="rl-f"><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn go" data-act="rl-valider"' + (nbSel || m.mode === 'actu_premium' ? '' : ' disabled') + '>' + (m.mode === 'actu_premium' ? '💎 Convertir et pousser dans Ghost (' + nbSel + ' réécriture' + pl(nbSel) + ')' : '✅ Valider ' + nbSel + ' correction' + pl(nbSel) + ' et pousser dans Ghost') + '</button><button class="btn small" data-act="rl-cocher" data-id="1">Tout cocher</button><button class="btn small" data-act="rl-cocher" data-id="0">Tout décocher</button>' + (D().me.chef ? '<button class="btn small" data-act="rl-ecarter" data-id="' + x.id + '">🗑️ Écarter</button>' : '') + '</div><p class="cz-s">' + (m.mode === 'actu_premium' ? 'L’article garde son statut (brouillon ou programmé). Tout ce qui n’est pas coché ci-dessus reste tel quel ; décochez une réécriture pour la laisser de côté, la coupure est posée dans tous les cas.' : 'Le brouillon reste un brouillon. Les encarts d’abonnement, les cartes d’amorce et les graphiques non refaits ne sont jamais réécrits.') + '</p></div>';
    return h;
  }
  // Phrases de la note qui disent ce qui ne va pas (relectures faites avant le champ « à corriger » du 04/12/2026).
  function rlSurligner(note) {
    return (String(note).match(/[^.!?]+[.!?]*\s*/g) || [String(note)]).map(function (ph) {
      return /(faux|fausse|erron|incorrect|inexact|impr[ée]cis|corrig|devrait|il faut|[àa] revoir|manque|absent|ne correspond|contredi|incoh[ée]ren|trompeu|mal |n.est pas|ne dit pas|au lieu de|plut[ôo]t que|en revanche|cependant|toutefois|alors que|^\s*mais\b|^\s*or\b)/i.test(ph) ? '<mark class="rl-mk">' + esc(ph.trim()) + '</mark> ' : esc(ph);
    }).join('');
  }
  // ✏️ Légende du graphique k (04/12/2026, demande de Jonathan) : légende actuelle, légende corrigée proposée par l'audit (modifiable),
  // « 🪄 Réécrire selon l'audit » et « ✏️ Corriger la légende dans Ghost » (fonction wl-relecture : proposer_legende / appliquer_legende).
  function rlLegende(x, g, k) {
    // 04/12/2026 (Jonathan : « deux boutons, c'est hyper confus ») : une seule action visible à la fois.
    //  1. pas encore de nouvelle légende → « 🪄 Proposer une légende corrigée » (rien n'est modifié dans l'article) ;
    //  2. une nouvelle légende est là (proposée par l'audit ou à la demande, modifiable) → « ✅ Remplacer la légende dans l'article ».
    if (g.verdict === 'juste' && !g.legende_corrigee && !g.legende_appliquee) return '';
    var bl = (x.blocs || []).filter(function (b) { return b.src && b.src === g.src; })[0] || {};
    var fait = g.legende_appliquee, actuelle = fait ? fait.texte : (bl.legende || '');
    var D0 = S.rlD || {}, nouvelle = D0.leg && D0.leg[k] != null ? D0.leg[k] : (fait ? '' : (g.legende_corrigee || ''));
    var h = '<div class="rl-leg"><div class="rl-leg-h">✏️ Légende du graphique</div>' +
      '<div class="rl-leg-l">' + (fait ? '✅ Légende remplacée dans l’article ' + esc(when(fait.le)) : 'Légende actuelle dans l’article') + '</div><div class="rl-leg-a">« ' + esc(actuelle || '(aucune)') + ' »</div>';
    if (!nouvelle) return h + '<div class="row" style="margin-top:8px"><button class="btn small go" data-act="rl-leg-ia" data-id="' + k + '">🪄 ' + (fait ? 'Proposer une autre légende' : 'Proposer une légende corrigée') + '</button></div><div class="cz-s">Le lab écrit une nouvelle légende d’après l’audit. Rien n’est modifié dans l’article à cette étape.</div></div>';
    return h + '<div class="rl-leg-l" style="margin-top:10px">Nouvelle légende (vous pouvez la modifier)</div>' +
      '<textarea class="in rl-leg-t" id="rl-leg-' + k + '" rows="3">' + esc(nouvelle) + '</textarea>' +
      '<div class="row" style="gap:10px;margin-top:8px;align-items:center"><button class="btn small go" data-act="rl-leg-ok" data-id="' + k + '">✅ Remplacer la légende dans l’article</button><button type="button" class="rl-lien" data-act="rl-leg-ia" data-id="' + k + '">↻ autre proposition</button></div></div>';
  }
  function rlItem(cle, coche, prete, titre, details, diff, sources, tags, fait) {
    return '<div class="rl-i' + (coche || fait ? '' : ' off') + '">' + (prete ? '<label class="rl-c"><input type="checkbox" data-rl="' + cle + '"' + (coche ? ' checked' : '') + '><b>' + esc(titre) + '</b></label>' : '<div class="rl-c"><b>' + (fait === true ? '✅ ' : fait === false ? '— ' : '') + esc(titre) + '</b></div>') +
      ((tags || []).length ? '<div class="rl-tags">' + tags.map(function (y) { return '<span class="tag' + (/^⚠️/.test(y) ? ' r' : '') + '">' + esc(y) + '</span>'; }).join('') + '</div>' : '') +
      (diff ? '<div class="rl-d">' + diff + '</div>' : '') + (details ? '<details class="rl-det"><summary>détail</summary><div class="cz-s" style="white-space:pre-wrap">' + esc(details) + '</div></details>' : '') + rlLiens(sources) + '</div>';
  }
  function rlCorpsValider(x, C) {
    var R = x.resultat || {}, ks = function (o) { return Object.keys(o).filter(function (k) { return o[k]; }).map(Number); };
    var titre = null; if (C.titre === 'nouveau' && R.titre) titre = R.titre.nouveau; else if (/^a\d+$/.test(C.titre)) titre = (R.titres_autres || [])[Number(C.titre.slice(1))] || null;
    var g = (x.graphes || []).filter(function (y) { return y.statut === 'pret' && C.g[y.k] !== false; }).map(function (y) { return y.k; });
    var b = { action: 'valider', id: x.id, corrections: ks(C.c), insertions: ks(C.i), graphiques: g, extrait: !!C.extrait, meta_title: !!C.meta_title, meta_description: !!C.meta_description };
    if (titre) b.titre = titre;
    return b;
  }
  function rlValider() {
    var D0 = S.rlD; if (!D0 || !D0.data) return;
    var b = rlCorpsValider(D0.data, D0.choix);
    var conv = D0.data.meta && D0.data.meta.mode === 'actu_premium';
    confirmer(conv ? 'Convertir en actu premium ?\n\n« ' + (D0.data.meta.titre || D0.data.titre) + ' »\n\nDans Ghost : les réécritures cochées, les cartes d’amorce et la coupure, la visibilité « abonnés payants » et le tag actu-premium. L’article garde son statut (brouillon ou programmé).' : 'Pousser ces corrections dans Ghost ?\n\n« ' + (D0.data.meta && D0.data.meta.titre || D0.data.titre) + ' »\n\n' + (D0.data.meta && D0.data.meta.statut === 'published' ? 'Article publié : les corrections seront en ligne aussitôt (la newsletter déjà envoyée ne change pas).' : 'Le brouillon reste un brouillon.') + ' Un passage modifié entre-temps dans Ghost n’est pas écrasé.').then(function (ok) {
      if (!ok) return;
      // 01/12/2026 : la fenêtre se ferme tout de suite, la pastille suit l'écriture dans Ghost ; en cas d'échec, « Rouvrir » rend les choix cochés
      var idR = D0.id, choixR = D0.choix, titreR = (D0.data.meta && D0.data.meta.titre) || D0.data.titre || 'l’article', cf = 0; rlFermer();
      fond({ qui: 'correcteur', bulle: conv ? 'convertit en actu premium' : 'pousse les corrections', texte: (conv ? '💎 Conversion en actu premium de « ' : '🖍️ Envoi des corrections dans Ghost : « ') + titreR + ' »…',
        echec: conv ? '⚠️ Conversion pas faite' : '⚠️ Corrections pas envoyées dans Ghost',
        rouvrir: function () { rlOuvrir(idR); if (S.rlD) S.rlD.choix = choixR; },
        p: function () { return rlApi(b).then(function (r) { if (!r || !r.ok) throw new Error((r && r.why) || 'enregistrement impossible'); return r; }); },
        fait: function (r) {
          var a = r.appliquees || {}, n = (a.corrections || []).length + (a.insertions || []).length; cf = (a.conflits || []).length;
          chargerRelectures(); chargerMarbre(); if (cf) setTimeout(function () { toast('⚠️ ' + cf + ' passage(s) modifié(s) dans Ghost entre-temps : non écrasé(s).', true); }, 400);
          if (a.premium) return 'Actu premium en place dans Ghost : ' + n + ' réécriture' + pl(n) + ', coupure posée' + (a.airtable && a.airtable !== 'ok' ? ' · Radar non mis à jour (' + a.airtable + ')' : '') + '.';
          return 'Poussé dans Ghost : ' + n + ' correction' + pl(n) + (a.titre ? ', titre' : '') + ((a.graphiques || []).length ? ', ' + a.graphiques.length + ' graphique(s)' : '') + '.';
        } }).catch(rien);
    });
  }
  function rlToutValider() {
    var L = ((S.rl && S.rl.relectures) || []).filter(function (x) { return x.statut === 'prete'; });
    if (!L.length) return;
    confirmer('Valider et pousser les ' + L.length + ' relectures ?\n\n' + L.map(function (x) { return '• ' + x.titre + ' (' + rlNb(x) + ')'; }).join('\n') + '\n\nToutes leurs corrections partent dans Ghost, titres proposés compris. Les brouillons restent des brouillons.').then(function (ok) {
      if (!ok) return;
      var faits = 0, ko = 0;
      fond({ qui: 'correcteur', bulle: 'pousse les corrections', texte: '🖍️ Envoi des relectures dans Ghost (0/' + L.length + ')…', echec: '⚠️ Relectures pas toutes envoyées',
        p: function (t) {
          var p = Promise.resolve();
          L.forEach(function (x, k) { p = p.then(function () { t.maj('🖍️ Envoi des relectures dans Ghost (' + (k + 1) + '/' + L.length + ') : « ' + x.titre + ' »…'); return rlApi({ action: 'valider', id: x.id, tout: true }).then(function (r) { if (r && r.ok) faits++; else ko++; }); }); });
          return p.then(function () { chargerRelectures(); chargerMarbre(); if (!faits) throw new Error(ko + ' en échec (ouvrez-les pour voir pourquoi)'); return { ok: true }; });
        },
        fait: function () { return faits + ' relecture' + pl(faits) + ' poussée' + pl(faits) + ' dans Ghost' + (ko ? ' · ' + ko + ' en échec (ouvrez-la pour voir pourquoi)' : '') + '.'; } }).catch(rien);
    });
  }
  // fonctions de page que les capacités peuvent déclencher (exécuteur « page »)
  // ---------- Photo du contact et encart « interview » (28/11/2026, Jonathan ; fonction Supabase wl-portrait) ----------
  // Chaque article gratuit montre une de nos interviews (visage, nom, fonction, citation, bouton vers l'enquête premium). La photo vient
  // d'ici : la journaliste la cherche (web, adresse collée ou fichier), VALIDE que c'est la bonne personne, cadre le visage ; la page
  // applique l'habillage Posthumain (noir, vert, viseur) et n'envoie que l'image finale. La citation de l'encart est reprise mot pour mot
  // (vérifié par le serveur). « Retirer la photo » supprime l'image et l'encart (demande du contact, même après publication).
  var PT_FN = 'https://jfmzhndapfmvdhphuwfm.supabase.co/functions/v1/wl-portrait';
  function ptApi(b) { return PHL.supa(PT_FN, b); }
  S.ptS = {};
  // 📈 Bilan des encarts (01/12/2026, Jonathan : « pouvoir suivre depuis le Writinglab ») : bureau du rédacteur en chef → « Encarts interview ».
  // Données de wl-portrait (action bilan, rédacteur en chef vérifié côté serveur) : affichages vus et clics du site, clics du brief,
  // abonnements venus d'un encart, et chances d'être choisie par le tirage de Thompson (ce que le système préfère en ce moment).
  S.encB = null;
  function encCharger() {
    if (S.encB && S.encB.ld) return;
    var avant = S.encB && S.encB.r;
    S.encB = { r: avant, ld: true };
    if (S.doc && S.doc.kind === 'encarts') paintDoc();
    var fin = function (r) { S.encB = { r: r && r.ok ? r : avant, ld: false, err: r && r.ok ? '' : ((r && r.why) || 'Les mesures ne répondent pas, réessayez.') }; if (S.doc && S.doc.kind === 'encarts') paintDoc(); };
    ptApi({ action: 'bilan' }).then(fin, function () { fin(null); });
  }
  function docEncarts() {
    var e = S.encB || {}, r = e.r, nb = function (n) { return Number(n || 0).toLocaleString('fr-FR'); };
    var pc = function (a, b) { return b ? String(Math.round(1000 * a / b) / 10).replace('.', ',') + '\u00a0%' : '—'; };
    var h = '<div class="dtop"><span class="em">📈</span><div><div class="nm">Encarts interview</div><div class="st">ce qui fait s’abonner · mesures relevées toutes les 3 h</div></div><span class="x" data-act="close-doc">✕</span></div><div class="paper">';
    h += '<div class="row" style="margin:0 0 12px"><button class="btn small" data-act="enc-bilan"' + (e.ld ? ' disabled aria-busy="true"' : '') + '>' + (e.ld ? '⏳ Chargement…' : '↻ Actualiser') + '</button></div>';
    if (e.err) h += '<div class="box warn" style="margin-bottom:12px">' + esc(e.err) + '</div>';
    if (!r) return h + (e.err ? '' : '<p class="muted">Chargement des mesures…</p>') + '</div>';
    var t = r.totaux || {}, l = r.interviews || [];
    h += '<div class="enc-tot"><div><b>' + nb(t.vus) + '</b><span>encarts vus sur le site</span></div><div><b>' + nb(t.clics) + '</b><span>clics sur le site · ' + pc(t.clics, t.vus) + '</span></div><div><b>' + nb(t.clics_brief) + '</b><span>clics dans le brief</span></div><div><b>' + nb(t.abos) + '</b><span>abonnement' + (t.abos > 1 ? 's' : '') + ' venu' + (t.abos > 1 ? 's' : '') + ' d’un encart</span></div></div>';
    h += '<div class="kick">Les interviews, de la préférée à la moins choisie</div>';
    h += l.map(function (i) {
      return '<div class="enc-i"><img src="' + esc(i.photo) + '" width="48" height="48" alt="" loading="lazy"><div class="enc-c">' +
        '<div class="enc-n"><b>' + esc(i.nom) + '</b>' + (i.abos ? '<span class="enc-abo">💳 ' + i.abos + ' abonnement' + (i.abos > 1 ? 's' : '') + '</span>' : '') + '</div>' +
        '<a class="enc-a" href="' + esc(i.url) + '" target="_blank" rel="noopener">' + esc(i.titre) + '</a>' +
        '<div class="enc-s">👁 ' + nb(i.vus) + ' vus · 👆 ' + nb(i.clics) + ' clics (' + pc(i.clics, i.vus) + ') · ✉️ brief : ' + nb(i.clics_brief) + ' clic' + (i.clics_brief > 1 ? 's' : '') + '</div>' +
        '<div class="enc-b" role="img" aria-label="Chances d’être choisie : ' + esc(String(i.chance)) + ' %"><i style="width:' + Math.max(2, Math.min(100, Number(i.chance) || 0)) + '%"></i></div>' +
        '<div class="enc-s">Chances d’être choisie en ce moment : <b>' + String(i.chance).replace('.', ',') + ' %</b></div></div></div>';
    }).join('') || '<p class="muted">Aucune interview affichable pour l’instant.</p>';
    var ab = r.abonnements || [];
    if (ab.length) h += '<div class="kick" style="margin-top:18px">Derniers abonnements venus d’un encart</div>' + ab.map(function (a) { return '<div class="enc-ab">💳 <b>' + esc(a.nom) + '</b> · ' + (a.canal === 'brief' ? 'brief du soir' : 'article du site') + (a.mrr ? ' · ' + String((a.mrr / 100).toFixed(2)).replace('.', ',') + '\u00a0€/mois' : '') + '<br><span>' + esc(when(a.le)) + '</span></div>'; }).join('');
    h += '<details style="margin-top:18px"><summary>Comment le système choisit</summary><div style="font-size:15px">' +
      '<p>À chaque article affiché, le site choisit l’interview à montrer. Il prend d’abord celles du <b>rayon</b> de l’article, puis, entre elles, celle qui a le plus de chances de faire s’abonner, d’après ses mesures : affichages vus, clics, abonnements.</p>' +
      '<p>C’est un test qui apprend tout seul : les interviews qui convertissent sortent de plus en plus souvent, une nouvelle a sa chance au début, une faible s’efface. Tant que les abonnements sont rares, ce sont surtout les clics qui départagent. Les mesures récentes comptent plus que les anciennes.</p>' +
      '<p>« Vu » = encart à moitié visible pendant une seconde, chez un lecteur non abonné. Les « chances d’être choisie » comparent toutes les interviews entre elles, tous rayons confondus. Dans un article, le rayon passe d’abord.</p></div></details>';
    return h + '</div>';
  }
  function ptCharger(fid, force) {
    var e = S.ptS[fid]; if (e && (e.ld || (!force && Date.now() - e.at < 60000))) return;
    S.ptS[fid] = { r: e ? e.r : null, at: Date.now(), ld: true };
    ptApi({ action: 'lire', fiche_id: fid }).then(function (r) {
      S.ptS[fid] = { r: r && r.ok ? r : (e ? e.r : null), at: Date.now(), ld: false };
      if (S.doc && S.doc.kind === 'fiche' && S.doc.id === fid) paintDoc();
    });
  }
  function ptEtat(fid) { var e = S.ptS[fid]; return (e && e.r) || null; }
  function ptOuJenSuis(r) {
    var p = r.portrait;
    if (!p.citation_courte) return '⚠️ Il manque la citation de l’encart : il ne s’affiche pas encore.';
    if (!r.insere) return '⏳ L’encart apparaîtra dès que sa citation sera insérée dans l’article.';
    if (!r.article || !r.article.publie) return '⏳ L’encart apparaîtra dès que l’article sera publié.';
    if (!r.article.premium) return 'ℹ️ Cet article est gratuit : les encarts ne renvoient que vers des enquêtes premium, celui-ci ne s’affichera pas.';
    return '✅ En ligne : cet encart tourne dans les articles gratuits et renvoie vers l’enquête premium.';
  }
  function ptCarte(nom, fonction, citation, photo, question, rapporte) {
    return '<div class="pt-carte">' + (photo ? '<img src="' + esc(photo) + '" alt="">' : '<span class="pt-vide"></span>') + '<div><i>&gt; INTERVIEW POSTHUMAIN</i><b>' + esc(nom) + '</b>' + (fonction ? '<span>' + esc(fonction) + '</span>' : '') +
      (question ? '<em>' + esc(question) + '</em>' : '') + (citation ? '<q>' + (rapporte ? esc(citation) : '« ' + esc(citation) + ' »') + '</q>' : '<q class="pt-manque">Citation à choisir</q>') + '</div></div>';
  }
  function portraitBlock(f, rw) {
    ptCharger(f.fiche_id);
    var r = ptEtat(f.fiche_id), id = esc(f.fiche_id), nom = esc(f.contact.nom), h = '<h2>Encart interview</h2>';
    if (!r) return h + '<p class="lead">Chargement…</p>';
    var p = r.portrait;
    if (p && p.statut === 'validee') {
      h += ptCarte(f.contact.nom, p.fonction, p.citation_courte, p.photo_url, p.question, p.rapporte) + '<p class="lead">' + esc(ptOuJenSuis(r)) + '<br>Photo validée par ' + esc(membre(p.validee_par).nom) + ' le ' + esc(day(p.validee_le)) + '.</p>';
      if (rw) h += '<div class="acts"><button data-act="pt-ouvrir" data-id="' + id + '">✏️ Modifier</button><button data-act="pt-retirer" data-id="' + id + '">🚫 Retirer la photo</button></div>';
      return h;
    }
    h += '<p class="lead">' + (p && p.statut === 'retiree' ? 'Photo retirée le ' + esc(day(p.retiree_le)) + ' : l’encart de ' + nom + ' ne s’affiche plus. ' : '') +
      'Mettez ' + nom + ' en avant dans les articles gratuits : sa photo, sa fonction et une de ses citations, avec un bouton vers l’enquête premium. Vous choisissez la photo et confirmez que c’est bien la bonne personne.</p>';
    if (rw) h += '<div class="acts"><button class="go" data-act="pt-ouvrir" data-id="' + id + '">🖼️ Chercher la photo de ' + nom + '</button></div>';
    return h;
  }
  // Habillage Posthumain d'un portrait carré : niveaux de gris légèrement verts, bords fondus au noir, trame d'écran, viseur vert.
  function ptHabiller(ctx, n) {
    var d = ctx.getImageData(0, 0, n, n), a = d.data, c = n / 2, x, y, i, l, dx, dy, r2, v;
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
      i = (y * n + x) * 4; l = 0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2]; l = (l - 128) * 1.12 + 132;
      dx = (x - c) / c; dy = (y - c) / c; r2 = dx * dx + dy * dy; v = r2 < 0.36 ? 1 : Math.max(0.06, 1 - (r2 - 0.36) * 1.45);
      if (y % 4 === 3) v *= 0.88;
      l = Math.max(0, Math.min(255, l)) * v; a[i] = l * 0.86; a[i + 1] = l; a[i + 2] = l * 0.9; a[i + 3] = 255;
    }
    ctx.putImageData(d, 0, 0);
    var g = ctx.createRadialGradient(c, c, n * 0.42, c, c, n * 0.74); g.addColorStop(0, 'rgba(0,241,112,0)'); g.addColorStop(1, 'rgba(0,241,112,.16)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, n, n);
    var m = n * 0.04, L = n * 0.13; ctx.strokeStyle = '#00f170'; ctx.lineWidth = Math.max(2, n * 0.014); ctx.lineCap = 'square';
    [[m, m, 1, 1], [n - m, m, -1, 1], [m, n - m, 1, -1], [n - m, n - m, -1, -1]].forEach(function (k) {
      ctx.beginPath(); ctx.moveTo(k[0] + k[2] * L, k[1]); ctx.lineTo(k[0], k[1]); ctx.lineTo(k[0], k[1] + k[3] * L); ctx.stroke();
    });
  }
  function ptOuvrir(fid) {
    var f = fiche(fid); if (!f || !peut(f)) return;
    var r0 = ptEtat(fid) || {}, p0 = r0.portrait && r0.portrait.statut === 'validee' ? r0.portrait : null, N = 400;
    var T = { src: null, srcUrl: '', srcPage: '', face: null, cx: 0, cy: 0, size: 0, deja: p0, rapporte: !!(p0 && p0.rapporte), rayon: (p0 && p0.rayon) || '', rayon2: (p0 && p0.rayon2) || '', ia: null, ryTouche: !!(p0 && p0.rayon) };
    var bg = document.createElement('div'); bg.className = 'pt-bg';
    var nom = esc(f.contact.nom), citMax = r0.cit_max || 300, foMax = r0.fonction_max || 140, qMax = r0.question_max || 120, francais = r0.francais !== false, questions = r0.questions || [], rayons = r0.rayons || [];
    bg.innerHTML = '<div class="pt" role="dialog" aria-modal="true" aria-label="Photo et encart interview">' +
      '<div class="pt-h"><b>🖼️ Encart interview · ' + nom + '</b><button type="button" class="btn" data-pt="fermer" aria-label="Fermer">✕</button></div><div class="pt-b">' +
      '<section><h3>1 · La photo</h3><p class="pt-l">Cherchez une photo de ' + nom + ' (site de son institution, de son laboratoire, profil professionnel), collez l’adresse d’une image ou choisissez un fichier.' + (p0 ? ' Pour garder la photo actuelle, passez directement à la suite.' : '') + '</p>' +
      '<div class="pt-row"><button type="button" class="btn go" data-pt="chercher">🔎 Chercher sur le web</button><label class="btn pt-file">📁 Choisir un fichier<input type="file" accept="image/jpeg,image/png,image/webp" hidden></label></div>' +
      '<div class="pt-row"><input class="pin" data-pt-url inputmode="url" placeholder="ou l’adresse d’une image : https://…"><button type="button" class="btn" data-pt="url">Utiliser</button></div><div class="pt-cands"></div></section>' +
      '<section class="pt-cadre" hidden><h3>2 · Le cadrage</h3><p class="pt-l">Faites glisser l’image et réglez le zoom : le visage au centre, bien visible.</p><div class="pt-cv"><canvas width="' + N + '" height="' + N + '"></canvas></div>' +
      '<label class="pt-zoom">Zoom <input type="range" min="0" max="100" value="0"></label><div class="pt-row"><button type="button" class="btn" data-pt="recentrer">🎯 Recentrer sur le visage</button></div>' +
      '<label class="pt-ok"><input type="checkbox" data-pt-ok> Je confirme que cette photo montre bien ' + nom + '.</label></section>' +
      '<section><h3>' + (p0 ? '2' : '3') + ' · La question et le début de sa réponse</h3><p class="pt-l">Chaque question est réécrite en version courte et percutante pour l’encart (la question envoyée est rappelée en dessous). Juste après, les passages où ' + nom + ' y répond : touchez celui qui fera l’encart, la question et la réponse vont toujours ensemble. Sa réponse n’est jamais réécrite, seulement coupée.</p>' +
      '<div class="pt-qr"></div>' +
      '<div class="pt-choix"><span class="pt-tt">Dans l’encart</span>' +
      '<label class="pt-lab">Notre question <span>(version courte pour l’encart, modifiable : même sens que la question envoyée)</span></label><textarea class="pin" data-pt-q rows="2" maxlength="' + qMax + '" placeholder="Sans question : l’encart montrera seulement l’extrait de l’interview"></textarea>' +
      '<label class="pt-lab">Le début de sa réponse</label><textarea class="pin" data-pt-cit rows="4" maxlength="' + (citMax + 40) + '"></textarea>' +
      '<div class="pt-row"><button type="button" class="btn" data-pt="couper">✂️ Couper ici […]</button><button type="button" class="btn" data-pt="sansq">✕ Sans question</button><span class="pt-n" data-pt-n></span></div>' +
      '<p class="pt-l">Pour donner envie de lire la suite, arrêtez sa réponse juste avant l’information attendue : placez le curseur à l’endroit de la coupe (ou sélectionnez le bout à retirer), puis touchez « Couper ici ». Les mots gardés restent les siens.</p></div></section>' +
      (rayons.length ? '<section><h3>' + (p0 ? '3' : '4') + ' · Le rayon de l’interview</h3><p class="pt-l">L’encart s’affiche d’abord dans les articles de ce rayon. Classez l’interview selon ce dont ' + nom + ' parle vraiment (le fond, pas le décor) : l’Assistant propose, vous corrigez.</p>' +
        '<div class="pt-ry" data-pt-ry1></div><label class="pt-lab">Rayon secondaire <span>(facultatif : seulement si l’interview apporte vraiment aussi à ce rayon)</span></label><div class="pt-ry" data-pt-ry2></div><div class="pt-n" data-pt-ryn></div></section>' : '') +
      '<section><h3>' + (p0 ? (rayons.length ? '4' : '3') : (rayons.length ? '5' : '4')) + ' · Sa fonction, en une ligne</h3><input class="pin" data-pt-fo maxlength="' + foMax + '"></section>' +
      '<section><h3>Aperçu</h3><div data-pt-prev></div></section></div>' +
      '<div class="pt-f"><span class="pt-msg" role="status"></span><button type="button" class="btn" data-pt="fermer">Annuler</button><button type="button" class="btn go" data-pt="enregistrer">✅ Valider et enregistrer</button></div></div>';
    var q = function (s) { return bg.querySelector(s); }, cv = q('canvas'), ctx = cv.getContext('2d', { willReadFrequently: true });
    var elCit = q('[data-pt-cit]'), elFo = q('[data-pt-fo]'), elMsg = q('.pt-msg'), elZoom = q('.pt-zoom input'), elOk = q('[data-pt-ok]'), elQ = q('[data-pt-q]');
    elCit.value = (p0 && p0.citation_courte) || ''; elFo.value = (p0 && p0.fonction) || r0.fonction_defaut || ''; elQ.value = (p0 && p0.question) || '';
    var choixQ = function () { // la question retenue est mise en évidence dans la liste
      Array.prototype.forEach.call(bg.querySelectorAll('[data-pt-qx]'), function (b) { b.classList.toggle('pt-xc', b.getAttribute('data-pt-qx') === elQ.value.trim()); });
    };
    var dire = function (t, bad) { elMsg.textContent = t || ''; elMsg.className = 'pt-msg' + (bad ? ' bad' : ''); };
    var occupe = function (b, on, lib) { if (!b) return; if (on) { b.setAttribute('data-lib', b.innerHTML); b.innerHTML = lib || 'Un instant…'; b.classList.add('ld'); b.disabled = true; } else { b.innerHTML = b.getAttribute('data-lib') || b.innerHTML; b.classList.remove('ld'); b.disabled = false; } };
    var fermer = function () { document.removeEventListener('keydown', kd, true); if (bg.parentNode) bg.parentNode.removeChild(bg); };
    var kd = function (e) { if (e.key === 'Escape' && !S.root.querySelector('.cfm-bg')) { e.preventDefault(); e.stopPropagation(); fermer(); } };
    // Rayon de l'interview : pastilles ; le rayon proposé par l'Assistant pré-coche tant que la journaliste n'a rien choisi.
    var peindreRayons = function () {
      var z1 = q('[data-pt-ry1]'), z2 = q('[data-pt-ry2]'), zn = q('[data-pt-ryn]'); if (!z1) return;
      var pastille = function (r, att, on) { return '<button type="button" class="pt-r' + (on ? ' pt-on' : '') + '" ' + att + '="' + esc(r.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + esc(r.nom) + '</button>'; };
      z1.innerHTML = rayons.map(function (r) { return pastille(r, 'data-pt-r1', T.rayon === r.id); }).join('');
      z2.innerHTML = rayons.filter(function (r) { return r.id !== T.rayon; }).map(function (r) { return pastille(r, 'data-pt-r2', T.rayon2 === r.id); }).join('') + pastille({ id: '', nom: 'Aucun' }, 'data-pt-r2', !T.rayon2);
      zn.textContent = T.ia && T.ia.rayon === T.rayon && (T.ia.rayon2 || '') === T.rayon2 ? 'Proposé par l’Assistant' : !T.rayon && T.iaAttente ? '⏳ L’Assistant propose un rayon…' : !T.rayon ? 'Choisissez au moins le rayon principal (sinon l’Assistant le choisira à l’enregistrement).' : '';
    };
    var apercu = function () {
      var c = elCit.value.replace(/^[\s«"“]+|[\s»"”]+$/g, ''), img = T.src ? cv.toDataURL('image/jpeg', 0.8) : (p0 ? p0.photo_url : '');
      q('[data-pt-prev]').innerHTML = ptCarte(f.contact.nom, elFo.value.trim(), c, img, elQ.value.trim(), T.rapporte);
      var n = q('[data-pt-n]'); n.textContent = c.length + ' / ' + citMax; n.className = 'pt-n' + (c.length > citMax ? ' bad' : '');
    };
    var borner = function () { var W = T.src.naturalWidth, H = T.src.naturalHeight, h2 = T.size / 2; T.size = Math.max(Math.min(64, Math.min(W, H)), Math.min(T.size, Math.min(W, H))); h2 = T.size / 2; T.cx = Math.max(h2, Math.min(W - h2, T.cx)); T.cy = Math.max(h2, Math.min(H - h2, T.cy)); };
    var dessiner = function () {
      if (!T.src) return; borner();
      ctx.imageSmoothingQuality = 'high'; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, N, N);
      ctx.drawImage(T.src, T.cx - T.size / 2, T.cy - T.size / 2, T.size, T.size, 0, 0, N, N);
      ptHabiller(ctx, N);
    };
    var cadrer = function () {
      var W = T.src.naturalWidth, H = T.src.naturalHeight, m = Math.min(W, H), v = T.face;
      if (v) { T.size = Math.min(m, Math.max(v.w * W, v.h * H) * 2.2); T.cx = (v.x + v.w / 2) * W; T.cy = (v.y + v.h / 2) * H + T.size * 0.06; }
      else { T.size = m; T.cx = W / 2; T.cy = H > W ? m / 2 : H / 2; }
      borner(); elZoom.value = String(Math.round(100 * (1 - (T.size - 64) / Math.max(1, m - 64))));
      dessiner(); apercu();
    };
    var charger = function (data, srcUrl, srcPage, face) {
      return new Promise(function (ok, ko) {
        var im = new Image(); im.onload = function () {
          if (Math.min(im.naturalWidth, im.naturalHeight) < 160) { ko(new Error('image trop petite pour un portrait net (moins de 160 px)')); return; }
          T.src = im; T.srcUrl = srcUrl || ''; T.srcPage = srcPage || ''; T.face = face || null; elOk.checked = false;
          q('.pt-cadre').hidden = false; cadrer(); q('.pt-cadre').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); ok();
        }; im.onerror = function () { ko(new Error('image illisible')); }; im.src = data;
      });
    };
    var depuisAdresse = function (url, page, bouton) {
      dire('Je récupère l’image et je situe le visage…'); occupe(bouton, true, '…');
      return ptApi({ action: 'image', url: url }).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.why) || 'image inaccessible');
        return charger(r.data, url, page, r.visage);
      }).then(function () { dire(T.face ? 'Visage repéré : ajustez le cadrage si besoin.' : 'Cadrez le visage à la main.'); }, function (e) { dire('⚠️ ' + e.message + '. Essayez une autre image.', true); }).then(function () { occupe(bouton, false); });
    };
    var candidats = function (l) {
      var z = q('.pt-cands');
      if (!l.length) { z.innerHTML = '<p class="pt-l">Aucune photo trouvée automatiquement. Ouvrez la page de son institution, copiez l’adresse de sa photo (appui long ou clic droit sur l’image → « Copier l’adresse de l’image ») et collez-la ci-dessus.</p>'; return; }
      z.innerHTML = l.map(function (c, k) {
        var hote = ''; try { hote = new URL(c.page || c.img).hostname.replace(/^www\./, ''); } catch (e) { /* rien */ }
        return '<figure><button type="button" class="pt-c" data-pt-c="' + k + '"><img src="' + esc(c.img) + '" alt="" loading="lazy" referrerpolicy="no-referrer"></button><figcaption>' +
          (c.page ? '<a href="' + esc(c.page) + '" target="_blank" rel="noopener">' + esc(hote) + '</a>' : esc(hote)) + '</figcaption></figure>';
      }).join('');
      Array.prototype.forEach.call(z.querySelectorAll('img'), function (im) { im.addEventListener('error', function () { var fg = im.closest('figure'); if (fg) fg.style.display = 'none'; }); });
      T.cands = l;
    };
    bg.addEventListener('click', function (e) {
      var c = e.target.closest('[data-pt-c]'), x = e.target.closest('[data-pt-x]'), b = e.target.closest('[data-pt]'), qx = e.target.closest('[data-pt-qx]'), r1 = e.target.closest('[data-pt-r1]'), r2 = e.target.closest('[data-pt-r2]');
      if (r1) { T.rayon = r1.getAttribute('data-pt-r1'); if (T.rayon2 === T.rayon) T.rayon2 = ''; T.ryTouche = true; peindreRayons(); dire(''); return; }
      if (r2) { T.rayon2 = r2.getAttribute('data-pt-r2'); T.ryTouche = true; peindreRayons(); return; }
      if (c) { var k = T.cands[Number(c.getAttribute('data-pt-c'))]; if (k && !c.disabled) depuisAdresse(k.img, k.page, null); return; }
      if (qx) { elQ.value = qx.getAttribute('data-pt-qx'); choixQ(); apercu(); elQ.focus(); return; } // question envoyée choisie à la main : à raccourcir pour l'encart
      if (x) {
        elCit.value = x.getAttribute('data-pt-x'); T.rapporte = x.hasAttribute('data-pt-rap');
        if (x.hasAttribute('data-pt-xq')) { elQ.value = x.getAttribute('data-pt-xq'); choixQ(); } // question et réponse vont ensemble
        Array.prototype.forEach.call(bg.querySelectorAll('.pt-x.pt-on'), function (o) { o.classList.remove('pt-on'); }); x.classList.add('pt-on');
        apercu(); dire(''); q('.pt-choix').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return;
      }
      if (!b || b.disabled) return;
      var a = b.getAttribute('data-pt');
      if (a === 'fermer') fermer();
      else if (a === 'sansq') { elQ.value = ''; choixQ(); apercu(); }
      else if (a === 'recentrer') { if (T.src) cadrer(); }
      else if (a === 'couper') { // sélection → remplacée par […] ; simple curseur → tout ce qui suit est retiré et remplacé par […]
        var v = elCit.value, d0 = elCit.selectionStart, f0 = elCit.selectionEnd;
        if (d0 == null || (d0 === f0 && (d0 === 0 || d0 >= v.length))) { dire('Placez d’abord le curseur dans la citation, à l’endroit où elle doit s’arrêter.'); elCit.focus(); return; }
        var avant = v.slice(0, d0).replace(/\s+$/, ''), apres = d0 === f0 ? '' : v.slice(f0).replace(/^\s+/, '');
        elCit.value = avant + ' […]' + (apres ? ' ' + apres : ''); apercu(); dire(''); elCit.focus(); var pos = (avant + ' […]').length; try { elCit.setSelectionRange(pos, pos); } catch (er) { /* rien */ }
      }
      else if (a === 'url') { var u = q('[data-pt-url]').value.trim(); if (!/^https?:\/\//i.test(u)) { dire('⚠️ Collez une adresse complète, qui commence par https://', true); return; } depuisAdresse(u, '', b); }
      else if (a === 'chercher') {
        dire('Recherche en cours : une vingtaine de secondes…'); occupe(b, true, '🔎 Recherche…');
        ptApi({ action: 'chercher', fiche_id: fid }).then(function (r) {
          occupe(b, false);
          if (!r || !r.ok) { dire('⚠️ ' + ((r && r.why) || 'recherche impossible') + '. Collez l’adresse d’une image ou choisissez un fichier.', true); return; }
          candidats(r.candidats || []); dire(r.candidats && r.candidats.length ? 'Touchez la bonne photo. Vérifiez bien que c’est la bonne personne (le lien sous chaque image ouvre sa page).' : '');
        });
      } else if (a === 'enregistrer') {
        var cit = elCit.value.replace(/^[\s«"“]+|[\s»"”]+$/g, ''), fo = elFo.value.trim(), qu = elQ.value.trim();
        if (qu && !/\?$/.test(qu)) { dire('⚠️ La question doit finir par un point d’interrogation.', true); return; }
        if (qu.length > qMax) { dire('⚠️ Question trop longue pour un encart (' + qu.length + ' caractères, ' + qMax + ' au plus) : raccourcissez-la.', true); return; }
        if (cit.length > citMax) { dire('⚠️ Citation trop longue : ' + cit.length + ' caractères, ' + citMax + ' au plus.', true); return; }
        if (!T.src && !p0) { dire('⚠️ Choisissez d’abord une photo.', true); return; }
        if (T.src && !elOk.checked) { dire('⚠️ Cochez la case : vous confirmez que c’est bien ' + f.contact.nom + '.', true); q('.pt-ok').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
        var corps = T.src ? { action: 'enregistrer', fiche_id: fid, image: cv.toDataURL('image/jpeg', 0.88), source_url: T.srcUrl || 'fichier', source_page: T.srcPage, citation_courte: cit, fonction: fo, question: qu }
          : { action: 'texte', fiche_id: fid, citation_courte: cit, fonction: fo, question: qu };
        if (T.rayon) { corps.rayon = T.rayon; corps.rayon2 = T.rayon2; if (T.ia) { corps.rayon_ia = T.ia.rayon; corps.rayon2_ia = T.ia.rayon2 || ''; } } // sans choix : le serveur fait proposer l'Assistant
        dire('Enregistrement…'); occupe(b, true, 'Enregistrement…');
        ptApi(corps).then(function (r) {
          occupe(b, false);
          if (!r || !r.ok) { dire('⚠️ ' + ((r && r.why) || 'enregistrement impossible'), true); return; }
          var e0 = ptEtat(fid) || {}; e0.portrait = r.portrait; S.ptS[fid] = { r: e0, at: 0, ld: false };
          fermer(); toast((cit ? '✅ Encart enregistré.' : '✅ Photo enregistrée. Ajoutez une citation pour que l’encart s’affiche.') + (r.pieces ? ' 🪙 +' + r.pieces + ' pièce' + (r.pieces > 1 ? 's' : '') + ' !' : '')); ptCharger(fid, true); paintDoc(); if (r.pieces) chargerPieces();
        });
      }
    });
    elCit.addEventListener('input', apercu); elFo.addEventListener('input', apercu); elQ.addEventListener('input', function () { choixQ(); apercu(); });
    elOk.addEventListener('change', function () { if (elOk.checked) dire(''); });
    elZoom.addEventListener('input', function () { if (!T.src) return; var m = Math.min(T.src.naturalWidth, T.src.naturalHeight); T.size = 64 + (m - 64) * (1 - Number(elZoom.value) / 100); dessiner(); apercu(); });
    var glisse = null;
    cv.addEventListener('pointerdown', function (e) { if (!T.src) return; glisse = { x: e.clientX, y: e.clientY, cx: T.cx, cy: T.cy }; try { cv.setPointerCapture(e.pointerId); } catch (er) { /* rien */ } e.preventDefault(); });
    cv.addEventListener('pointermove', function (e) { if (!glisse) return; var k = T.size / cv.getBoundingClientRect().width; T.cx = glisse.cx - (e.clientX - glisse.x) * k; T.cy = glisse.cy - (e.clientY - glisse.y) * k; dessiner(); });
    var lache = function () { if (glisse) { glisse = null; apercu(); } };
    cv.addEventListener('pointerup', lache); cv.addEventListener('pointercancel', lache);
    q('.pt-file input').addEventListener('change', function (e) {
      var fl = e.target.files && e.target.files[0]; e.target.value = ''; if (!fl) return;
      dire('Je lis le fichier…');
      var lire = new FileReader(); lire.onerror = function () { dire('⚠️ Fichier illisible.', true); };
      lire.onload = function () {
        var im = new Image(); im.onerror = function () { dire('⚠️ Ce fichier n’est pas une image lisible.', true); };
        im.onload = function () { // ramenée à 1400 px au plus : assez pour un portrait, léger à envoyer pour situer le visage
          var k = Math.min(1, 1400 / Math.max(im.naturalWidth, im.naturalHeight)), t = document.createElement('canvas'); t.width = Math.round(im.naturalWidth * k); t.height = Math.round(im.naturalHeight * k);
          t.getContext('2d').drawImage(im, 0, 0, t.width, t.height); var data = t.toDataURL('image/jpeg', 0.9);
          charger(data, '', '', null).then(function () {
            dire('Je situe le visage…');
            return ptApi({ action: 'image', data: data }).then(function (r) { if (r && r.ok && r.visage && T.src && T.src.src === data) { T.face = r.visage; cadrer(); dire('Visage repéré : ajustez le cadrage si besoin.'); } else dire('Cadrez le visage à la main.'); });
          }, function (er) { dire('⚠️ ' + er.message, true); });
        }; im.src = String(lire.result);
      }; lire.readAsDataURL(fl);
    });
    var ex = (r0.extraits || []).slice(0, 8), rap = ex.length ? [] : (r0.rapportes || []), R = !ex.length && rap.length > 0, tous = ex.length ? ex : rap;
    // Entretien publié au style indirect (souvent par téléphone) : pas de citation entre « » assez longue. On propose alors les phrases
    // publiées de ses propos rapportés ; l'encart les affiche SANS guillemets, puisque ce ne sont pas ses mots exacts.
    var zq = q('.pt-qr');
    var bouton = function (t, question, coupe) { // question === null : passage hors groupe (la question choisie ne change pas)
      var vu = coupe || t.length <= 190 ? t : t.slice(0, 190) + ' …';
      return '<button type="button" class="pt-x' + (coupe ? ' pt-xc' : '') + '"' + (R ? ' data-pt-rap' : '') + ' data-pt-x="' + esc(t) + '"' + (question === null ? '' : ' data-pt-xq="' + esc(question) + '"') + '>' +
        (coupe ? '<small class="pt-xq">✂️ Coupe proposée</small>' : '') + (R ? esc(vu) : '« ' + esc(vu) + ' »') + '</button>';
    };
    var note = R ? '<p class="pt-l">Ses propos ont été publiés au style indirect (« Selon lui… ») : l’encart affichera la phrase choisie <b>sans guillemets</b>, puisque ce ne sont pas ses mots exacts.</p>' : '';
    var aLaMain = function (titre) { // sans rangement par l'Assistant : tous les passages, et la question à choisir soi-même
      return note + '<div class="pt-g"><b class="pt-gq">' + titre + '</b>' + tous.map(function (t) { return bouton(t, null, false); }).join('') + '</div>' +
        (questions.length ? '<div class="pt-g pt-gm"><b class="pt-gq">Puis la question à laquelle il répond</b>' + questions.map(function (t) { return '<button type="button" class="pt-x" data-pt-qx="' + esc(t) + '">' + esc(t) + '</button>'; }).join('') + '</div>' : '');
    };
    if (!tous.length) zq.innerHTML = '<p class="pt-l">Aucun passage trouvé dans ce qui est inséré : collez ci-dessous une phrase de sa réponse, mot pour mot.</p>' +
      (questions.length ? '<div class="pt-g pt-gm"><b class="pt-gq">Question à laquelle elle répond</b>' + questions.map(function (t) { return '<button type="button" class="pt-x" data-pt-qx="' + esc(t) + '">' + esc(t) + '</button>'; }).join('') + '</div>' : '');
    else {
      zq.innerHTML = '<p class="pt-l pt-att">⏳ L’Assistant range ses réponses sous chaque question et propose des coupes (une vingtaine de secondes)…</p>' + aLaMain('Ses passages');
      T.iaAttente = true;
      ptApi({ action: 'accroches', fiche_id: fid }).then(function (r) {
        T.iaAttente = false;
        if (!bg.parentNode) return;
        peindreRayons();
        if (r && r.ok) { T.ia = r.rayons || { rayon: '', rayon2: '' }; if (!T.ryTouche && T.ia.rayon) { T.rayon = T.ia.rayon; T.rayon2 = T.ia.rayon2 || ''; } peindreRayons(); }
        var ps = (r && r.ok && r.passages) || [], cs = (r && r.ok && r.coupes) || [], qfr = (r && r.questions_fr) || [], qenv = (r && r.questions_envoyees) || questions, html = '', vus = {};
        questions.forEach(function (qo, k) {
          var titre = qfr[k] || qo; if (!titre || vus[titre]) return; vus[titre] = 1;
          var c1 = cs.filter(function (c) { return c.question === titre; }), p1 = ps.filter(function (p) { return p.question === titre; });
          if (!c1.length && !p1.length) return;
          var envoyee = qenv[k] && qenv[k] !== titre ? '<small class="pt-qe">Question envoyée : ' + esc(qenv[k]) + '</small>' : '';
          html += '<div class="pt-g"><b class="pt-gq">' + esc(titre) + '</b>' + envoyee + c1.map(function (c) { return bouton(c.texte, titre, true); }).join('') + p1.map(function (p) { return bouton(p.texte, titre, false); }).join('') + '</div>';
        });
        var c0 = cs.filter(function (c) { return !c.question || !vus[c.question]; }), p0b = ps.filter(function (p) { return !p.question || !vus[p.question]; });
        if (!html) { zq.innerHTML = '<p class="pt-l">L’Assistant n’a pas pu ranger ses réponses par question : choisissez le passage, puis la question à la main.</p>' + aLaMain('Ses passages'); choixQ(); return; }
        if (c0.length || p0b.length) html += '<div class="pt-g pt-gm"><b class="pt-gq">Autres passages (l’encart sera sans question)</b>' + c0.map(function (c) { return bouton(c.texte, '', true); }).join('') + p0b.map(function (p) { return bouton(p.texte, '', false); }).join('') + '</div>';
        zq.innerHTML = note + html;
        // passage déjà choisi : retrouvé dans la liste
        var cc = elCit.value.trim(); Array.prototype.forEach.call(zq.querySelectorAll('[data-pt-x]'), function (b) { if (cc && b.getAttribute('data-pt-x') === cc) b.classList.add('pt-on'); });
      });
    }
    document.addEventListener('keydown', kd, true);
    S.root.appendChild(bg); choixQ(); apercu(); peindreRayons();
    if (!ptEtat(fid)) ptCharger(fid, true);
  }
  var PAGE_EXEC = {
    portrait: function (p) { openDoc('fiche', p.fiche_id); ptOuvrir(p.fiche_id); return Promise.resolve({}); }, // 🖼️ photo et encart interview (capacité portrait)
    ouvrir: function (p) { if (p.cible === 'fiche') openDoc('fiche', p.id); else if (p.cible === 'mail') openDoc('mail', p.id); else openPanel(p.id); return Promise.resolve({}); },
    citations: function (p) { openDoc('fiche', p.fiche_id); var g = document.createElement('span'); g.setAttribute('data-id', p.fiche_id); act('cit', g); return Promise.resolve({}); },
    mails: function (p) { return mlOuvrir(p || {}); }, // ✉️ Mails marketing (capacité mails_marketing de Julien · Marketing)
    sujetUsine: function (p) { return suDepuisTel(p || {}); }, // 🧠 Proposer un sujet à l'Usine (capacité sujet_usine de l'Assistant)
    relecture: function (p) { return rlDepuisTel(p || {}); }, // 🖍️ Relire un brouillon (capacité relire_article du Correcteur)
    actuPremium: function (p) { return cvDepuisTel(p || {}); } // 💎 Convertir en actu premium (capacité convertir_actu_premium du Correcteur)
  };
  // ================= ☎️ Téléphone des bureaux (23/10/2026) =================
  // Chaque poste IA du catalogue a un téléphone : une requête libre, écrite ou dictée. Le poste (Claude, fonction wl-tel) répond par
  // une proposition structurée : faire (une capacité du catalogue, toujours validée par un humain avant tout envoi ou enregistrement),
  // transmettre (une seule fois, au bon poste, trace visible) ou question. Capacités en mode « brouillon » ou « immédiat » : lancées
  // tout de suite ; mode « clic » : attendent un clic. Fils gardés par poste et par membre (table wl_tel).
  var TEL_FN = 'https://jfmzhndapfmvdhphuwfm.supabase.co/functions/v1/wl-tel';
  var TEL_POSTES = {}; (CAT.postes || []).forEach(function (p) { TEL_POSTES[p.id] = { nom: p.nom, em: p.emoji, chef: p.acces === 'chef' }; });
  function telApi(b) { return supa(TEL_FN, b); }
  // Propositions (citations, brouillon de l'Assistant) gardées sur le serveur et relecture des citations (31/10/2026, fonction wl-citations).
  var CIT_FN = 'https://jfmzhndapfmvdhphuwfm.supabase.co/functions/v1/wl-citations';
  function citApi(b) { return supa(CIT_FN, b); }
  function telPeut(k) { var p = TEL_POSTES[k]; return !!p && (!p.chef || !!D().me.chef); }
  function telBouton(k) { return telPeut(k) ? '<button class="btn small tel-b" data-act="tel" data-id="' + k + '" title="Appeler ' + esc(TEL_POSTES[k].nom) + ' : une requête libre, écrite ou dictée">☎️</button>' : ''; }
  function telOuvrir(k) {
    masquerTip();
    if (!telPeut(k)) return;
    if (S.telP && S.telP.poste === k) { telPeindre(true); return; }
    S.telP = { poste: k, fil: null, envoi: false, brouillon: (S.telBr || {})[k] || '' };
    telPeindre(true);
    telApi({ action: 'historique', poste: k }).then(function (r) {
      if (!S.telP || S.telP.poste !== k) return;
      S.telP.fil = r && r.ok ? r.fil : []; if (r && !r.ok) toast('⚠️ ' + (r.why || 'téléphone indisponible'), true);
      telPeindre();
    });
  }
  function telFermer() { if (TEL_DICTEE.actif()) TEL_DICTEE.arreter(); S.telP = null; var el = S.root.querySelector('.tel'); if (el) { el.classList.remove('open'); el.innerHTML = ''; } }
  function telQui(de) { if (de === 'moi') return { em: '', nom: D().me.nom.split(' ')[0] }; var p = TEL_POSTES[de] || { em: '·', nom: de }; return { em: p.em, nom: p.nom }; }
  function telActionHTML(m) {
    var a = m.action; if (!a || a.type === 'transmission') return '';
    var c = catCap(a.type); if (!c) return '';
    var p = a.params || {}, L = (S.telLoc || {})[m.id] || {}, E = c.executeur || {}, K = c.carte || {}, C = { p: p, r: L.r || {}, n: (L.liste || []).length };
    var h = '<div class="tel-a"><b>' + esc(catTexte(K.titre || c.id, C)) + '</b>';
    if (K.texte && catTexte(K.texte, C).replace(/^[^:]*:\s*$/, '').trim()) h += '<p>' + esc(catTexte(K.texte, C)) + '</p>';
    var lst = L.liste || (K.liste ? catChemin({ p: p }, K.liste) : null);
    var fmt = L.liste ? (E.liste && E.liste.format) : K.format;
    if (Array.isArray(lst) && lst.length) h += '<ol>' + lst.map(function (it) { return '<li>' + esc(catItem(fmt, it)).replace(/\n/g, '<br>') + '</li>'; }).join('') + '</ol>';
    if (K.note) h += '<div class="set-s">' + esc(K.note) + '</div>';
    var fait = a.fait || L.fait;
    var st = L.enCours ? '<span class="tag a">⏳ en cours…</span>' : L.erreur ? '<span class="tag r">⚠️ ' + esc(L.erreur) + '</span>' : fait ? '<span class="tag g">✓ ' + esc(L.resultat || a.resultat || 'fait') + '</span>' : '';
    var btn = '';
    if (!L.enCours && catDroit(c)) {
      var lien = E.lien ? { act: E.lien.act, id: catVal(E.lien.id, C), libelle: E.lien.libelle } : null;
      if (fait && E.suite && L.liste && L.liste.length) btn = '<button class="btn small go" data-act="tel-suite" data-id="' + m.id + '">' + esc(E.suite.libelle) + '</button>';
      else if (fait && lien && lien.id) btn = '<button class="btn small' + (E.lien.act === 'open-fiche' ? '' : ' go') + '" data-act="' + esc(lien.act) + '" data-id="' + esc(lien.id) + '">' + esc(lien.libelle) + '</button>';
      else if (!fait || c.mode === 'clic' && E.type === 'page') btn = '<button class="btn small go" data-act="tel-exec" data-id="' + m.id + '">' + esc(K.bouton || 'Lancer') + '</button>';
    }
    return h + '<div class="row tel-ab">' + st + btn + '</div></div>';
  }
  function telFilHTML() {
    var T = S.telP; if (!T.fil) return '<div class="muted">Chargement…</div>';
    var l = T.fil.map(function (m) {
      var q = telQui(m.de), moi = m.de === 'moi';
      var transm = m.mode === 'transmettre' ? ' tel-tr' : '', par = m.transmis_par && m.transmis_par !== m.de ? ' · transmis par ' + esc(telQui(m.transmis_par).nom) : '';
      return '<div class="bub' + (moi ? ' me' : ' bot') + transm + '"><div class="who">' + (moi ? esc(q.nom) : q.em + ' ' + esc(q.nom)) + par + ' · ' + esc(when(m.created_at)) + (m.mode === 'question' ? ' · ❔ question' : '') + '</div>' + esc(m.texte || '') + telActionHTML(m) + '</div>';
    }).join('');
    if (T.envoi) l += '<div class="bub bot tel-att"><div class="who">' + TEL_POSTES[T.poste].em + ' ' + esc(TEL_POSTES[T.poste].nom) + '</div>… réfléchit</div>';
    return l || '<div class="muted tel-vide">Écrivez ou dictez votre requête, librement. Exemple : « Je vais appeler M. Schwab qui répond à notre interview ; voici ce qu’il a dit… prépare les réponses pour l’article. » ' + esc(TEL_POSTES[T.poste].nom) + ' s’en charge, vous pose une question, ou transmet au bon poste. Rien n’est envoyé sans votre validation.</div>';
  }
  function telPeindre(tout) {
    var T = S.telP, el = S.root && S.root.querySelector('.tel'); if (!el || !T) return;
    var P = TEL_POSTES[T.poste];
    if (tout || !el.querySelector('.tel-fil')) {
      el.innerHTML = '<div class="tel-h"><span class="em">☎️</span><div style="min-width:0;flex:1"><div class="nm">' + P.em + ' ' + esc(P.nom) + '</div><div class="st">Requête libre · rien ne part sans votre validation</div></div><span class="x" data-act="tel-fermer" title="Raccrocher">✕</span></div>' +
        '<div class="tel-fil chat"></div>' +
        '<div class="tel-c"><textarea class="in" id="wl-tel-msg" rows="2" placeholder="' + (TEL_DICTEE.actif() ? '🎙️ Je vous écoute…' : 'Votre requête…') + '">' + esc(T.brouillon || '') + '</textarea>' +
        '<div class="row" style="gap:8px;margin-top:6px">' + (TEL_DICTEE.dispo ? '<button class="btn small mic' + (TEL_DICTEE.actif() ? ' on' : '') + '" data-act="tel-dicter" type="button">' + (TEL_DICTEE.actif() ? '⏹️ Arrêter' : '🎙️ Dicter') + '</button>' : '') +
        '<span style="flex:1"></span><button class="btn go" data-act="tel-envoyer"' + (T.envoi ? ' disabled' : '') + '>Envoyer</button></div></div>';
      el.classList.add('open');
    }
    var f = el.querySelector('.tel-fil'); f.innerHTML = telFilHTML(); f.scrollTop = f.scrollHeight;
    var bt = el.querySelector('[data-act="tel-envoyer"]'); if (bt) bt.disabled = !!T.envoi;
  }
  function telArticles() { return (D().articles || []).slice(0, 20).map(function (a) { return { id: a.id, titre: a.titre, statut: a.statut }; }); }
  function telEnvoyer() {
    var T = S.telP; if (!T || T.envoi) return;
    if (TEL_DICTEE.actif()) TEL_DICTEE.arreter();
    var ta = S.root.querySelector('#wl-tel-msg'), txt = String((ta && ta.value) || '').trim(); if (!txt) { toast('Écrivez ou dictez votre requête.', true); return; }
    T.envoi = true; T.fil = (T.fil || []).concat([{ id: 'tmp', de: 'moi', texte: txt, created_at: new Date().toISOString() }]);
    S.telVide = true; T.brouillon = ''; if (S.telBr) delete S.telBr[T.poste]; if (ta) ta.value = ''; telPeindre();
    var k = T.poste;
    telApi({ action: 'telephone', poste: k, texte: txt, article_id: S.art || '', fiche_id: S.doc && S.doc.kind === 'fiche' ? S.doc.id : '', articles: telArticles() }).then(function (r) {
      if (!S.telP || S.telP.poste !== k) return;
      T.envoi = false;
      T.fil = (T.fil || []).filter(function (m) { return m.id !== 'tmp'; });
      if (!r || !r.ok) { T.fil.push({ id: 'err' + Date.now(), de: k, texte: '⚠️ ' + ((r && r.why) || 'pas de réponse, réessayez'), created_at: new Date().toISOString() }); T.brouillon = txt; telPeindre(true); return; }
      T.fil = T.fil.concat(r.fil || []); telPeindre();
      (r.fil || []).forEach(function (m) { if (m && m.action && m.action.type === 'transmission' && m.action.params) transmettreAnim(m.de, m.action.params.vers); });
      var der = (r.fil || [])[(r.fil || []).length - 1];
      var cd = der && der.action && catCap(der.action.type);
      if (cd && (cd.mode === 'brouillon' || cd.mode === 'immediat') && catDroit(cd) && !(cd.executeur && cd.executeur.pas_auto_si === 'brouillon_mail' && mailBrouillonExiste(der.action.params.mail_id))) telExec(der.id);
    });
  }
  function mailBrouillonExiste(id) { var m = (D().courrier || []).filter(function (x) { return x.mail_id === id; })[0]; return !!(m && m.brouillon_corps); }
  function telEntree(id) { var T = S.telP; return T && (T.fil || []).filter(function (m) { return String(m.id) === String(id); })[0]; }
  function telLoc(id) { S.telLoc = S.telLoc || {}; return (S.telLoc[id] = S.telLoc[id] || {}); }
  function telFait(id, resultat) { var L = telLoc(id); L.enCours = false; L.fait = true; L.resultat = resultat; telPeindre(); if (/^\d+$/.test(String(id))) telApi({ action: 'action_faite', id: id, resultat: resultat }); }
  function telEchec(id, e) { var L = telLoc(id); L.enCours = false; L.erreur = (e && e.message) || String(e || 'échec'); telPeindre(); }
  function telExec(id) {
    var m = telEntree(id); if (!m || !m.action) return;
    var c = catCap(m.action.type); if (!c || !catDroit(c)) return;
    var p = m.action.params || {}, L = telLoc(id), E = c.executeur || {};
    if (L.enCours) return; L.enCours = true; L.erreur = ''; telPeindre();
    var mm = p.mail_id ? (D().courrier || []).filter(function (x) { return x.mail_id === p.mail_id; })[0] : null;
    var C = { p: p, requete: (S.telP.fil || []).filter(function (x) { return x.de === 'moi'; }).map(function (x) { return x.texte; }).slice(-1)[0] || '', bureauMail: (mm && bureauDe(mm.boite)) || S.telP.poste };
    var donnees = catVal(E.donnees || {}, C), pr;
    if (E.type === 'api') pr = api(E.mode, donnees);
    else if (E.type === 'tel') pr = telApi(Object.assign({ action: E.action }, donnees)).then(function (r) { if (!r || !r.ok) throw new Error((r && r.why) || 'impossible'); return r; });
    else if (E.type === 'page' && PAGE_EXEC[E.fonction]) pr = PAGE_EXEC[E.fonction](p);
    else { L.enCours = false; telEchec(id, new Error('exécuteur inconnu')); return; }
    var bureau = catVal(E.bureau || '', C);
    if (bureau && E.type === 'api') pr = work(bureau, E.libelle || 'travaille', pr);
    pr.then(function (r) {
      L.r = r || {};
      if (E.liste) L.liste = (catChemin(r, E.liste.chemin) || []).filter(function (x) { return x && (typeof x !== 'object' || Object.keys(x).length); });
      var n = (L.liste || []).length, res = E.liste && !n && E.resultat_vide ? E.resultat_vide : catTexte(E.resultat || 'fait', { p: p, r: L.r, n: n }).replace(/\((s)\)/g, n > 1 ? 's' : '');
      return (E.rafraichir ? refresh(true) : Promise.resolve()).then(function () { telFait(id, res); if (E.toast) toast(E.toast); });
    }).catch(function (e) { telEchec(id, e); });
  }
  // « suite » d'une capacité (ex. questions → mail d'interview) : nouvelle proposition du poste désigné, exécutée comme les autres.
  function telSuite(id) {
    var m = telEntree(id), L = telLoc(id), c = m && catCap(m.action.type), su = c && c.executeur && c.executeur.suite; if (!su || !L.liste) return;
    var nouv = { id: 's' + id, de: su.poste || m.de, texte: su.texte || '', created_at: new Date().toISOString(), action: { type: su.capacite, params: catVal(su.params, { p: m.action.params || {}, l: L.liste }) } };
    S.telP.fil.push(nouv); telPeindre(); telExec(nouv.id);
  }
  // ---------- ⓘ Qui fait quoi : fenêtre générée depuis shared/wl-catalogue.json (rien codé en dur) ----------
  function infoSujet(k) {
    var P = catPoste(k); if (P) return (P.acces !== 'chef' || D().me.chef) ? { poste: P } : null;
    var sid = String(k || '').indexOf('j:') === 0 ? 'journaliste' : k, st = (CAT.stations || []).filter(function (x) { return x.id === sid; })[0];
    return st && (st.acces !== 'chef' || D().me.chef) ? { station: st } : null;
  }
  var INFO_MODE = { brouillon: 'un brouillon à valider : rien ne part sans votre clic', immediat: 'un résultat tout de suite, sans effet extérieur (rien n’est envoyé ni publié)', clic: 'une proposition qui attend votre clic' };
  var INFO_DROITS = { tous: 'toute la rédaction (journalistes et rédacteur en chef)', chef: 'réservé au rédacteur en chef', journaliste: 'les journalistes' };
  function infoCapHTML(c, P) {
    var chefSeul = c.droits === 'chef' || P.acces === 'chef', E = c.executeur || {};
    var res = INFO_MODE[c.mode] || '';
    if (E.resultat && !/[{}]/.test(E.resultat)) res += ' · ' + E.resultat;
    return '<details class="if-c"><summary><span>' + esc(c.nom || c.id) + '</span>' + (chefSeul && D().me.chef ? ' <span class="tag a">rédacteur en chef</span>' : '') + '</summary><div class="if-cb">' +
      '<p>' + esc(c.aide || '') + '</p>' +
      '<div class="if-k">À dire au ☎️, par exemple</div><ul class="if-ex">' + (c.exemples || []).map(function (x) { return '<li>« ' + esc(x) + ' »</li>'; }).join('') + '</ul>' +
      '<div class="if-k">Ce qu’il faut fournir</div><p>' + esc(c.fournir || '') + '</p>' +
      '<div class="if-k">Résultat</div><p>' + esc(res) + '</p>' +
      '<div class="if-k">Qui y a droit</div><p>' + esc(chefSeul ? INFO_DROITS.chef : (INFO_DROITS[c.droits] || c.droits)) + '</p></div></details>';
  }
  // Fenêtre d'une salle : un seul poste → sa fiche ; plusieurs → onglets en haut (un par bureau de la salle).
  function infoHTML(id) {
    var r = ROOMS.filter(function (x) { return 'salle:' + x.key === id; })[0], m = r ? membresSalle(r) : [];
    if (!r || !m.length) return '';
    var i = Math.min(Math.max(0, (S.info && S.info.onglet) || 0), m.length - 1);
    var h = '<button class="if-x" data-act="info-fermer" aria-label="Fermer">✕</button>';
    if (m.length === 1) return h + infoCorps(m[0].key, r.name, true);
    h += '<div class="if-h"><span class="if-em">ⓘ</span><div><div class="if-k0">Qui fait quoi</div><h2 id="if-t">' + esc(r.name) + '</h2><div class="if-s">' + m.length + ' bureaux dans cette salle</div></div></div>' +
      '<div class="if-tabs" role="tablist">' + m.map(function (p, j) { var I = infoSujet(p.key), em = I.poste ? I.poste.emoji : I.station.emoji; return '<button role="tab" aria-selected="' + (j === i) + '" class="if-tab' + (j === i ? ' on' : '') + '" data-act="info-onglet" data-id="' + j + '">' + esc(em + ' ' + (I.poste ? I.poste.nom : p.nom)) + '</button>'; }).join('') + '</div>' +
      '<div class="if-panel" role="tabpanel">' + infoCorps(m[i].key, '', false) + '</div>';
    return h;
  }
  function infoCorps(k, salle, titre) {
    var I = infoSujet(k); if (!I) return '';
    var h = '', T = function (em, nom, sous) { return titre ? '<div class="if-h"><span class="if-em">' + esc(em) + '</span><div><div class="if-k0">Qui fait quoi' + (salle ? ' · ' + esc(salle) : '') + '</div><h2 id="if-t">' + esc(nom) + '</h2>' + (sous ? '<div class="if-s">' + esc(sous) + '</div>' : '') + '</div></div>' : '<div class="if-h2"><span class="if-em">' + esc(em) + '</span><div><b>' + esc(nom) + '</b>' + (sous ? '<div class="if-s">' + esc(sous) + '</div>' : '') + '</div></div>'; };
    if (I.poste) {
      var P = I.poste, ci = catPoste((CAT.aiguillage || {}).contacts_interview);
      var caps = (P.capacites || []).map(catCap).filter(function (c) { return c && (catDroit(c) || D().me.chef); });
      h += T(P.emoji, P.nom, P.titre) +
        '<p class="if-r">' + esc(P.aide || P.role) + '</p>' +
        (P.exemples && P.exemples.length ? '<div class="if-k">Exemples de demandes au ☎️</div><ul class="if-ex">' + P.exemples.map(function (x) { return '<li>« ' + esc(x) + ' »</li>'; }).join('') + '</ul>' : '') +
        '<h3 class="if-t2">Ce qu’il sait faire</h3>' + caps.map(function (c) { return infoCapHTML(c, P); }).join('') +
        '<h3 class="if-t2">Ce que ce poste transmet à d’autres</h3><ul class="if-tr">' +
        (CAT.postes || []).filter(function (x) { return x.id !== P.id && (x.acces !== 'chef' || D().me.chef); }).map(function (x) { return '<li><b>' + esc(x.emoji + ' ' + x.nom) + '</b> : ' + esc(x.aiguillage || '') + '</li>'; }).join('') + '</ul>' +
        (ci && ci.id === P.id ? '<p class="if-n">Tout mail à une personne qui a une fiche d’interview passe par ce poste.</p>' : ci && P.mail ? '<p class="if-n">Un contact d’interview (une personne qui a une fiche) n’est jamais pour ce poste : il le renvoie à ' + esc(ci.emoji + ' ' + ci.nom) + '.</p>' : '') +
        '<div class="if-a">' + (telPeut(P.id) ? '<button class="btn go" data-act="info-tel" data-id="' + esc(P.id) + '">☎️ Appeler ce poste</button>' : '') + '<button class="btn" data-act="info-ouvrir" data-id="' + esc(P.id) + '">Ouvrir son bureau</button></div>';
    } else {
      var st = I.station, pp = P0(k), nom = pp && pp.nom && pp.nom !== st.nom && !pp.vide ? pp.nom + ' · ' + st.nom : st.nom;
      h += T(st.emoji, nom, '') +
        '<p class="if-r">' + esc(st.aide) + '</p><h3 class="if-t2">Ce que fait son panneau</h3><ul class="if-tr">' + (st.actions || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
        '<div class="if-a"><button class="btn go" data-act="info-ouvrir" data-id="' + esc(k) + '">Ouvrir le panneau</button></div>';
    }
    return h;
  }
  function P0(k) { return people().filter(function (p) { return p.key === k; })[0]; }
  function infoOuvrir(k) {
    var retour = S.info ? S.info.retour : document.activeElement;
    infoFermer(true);
    S.info = { k: k, onglet: 0, retour: retour }; masquerTip();
    var html = infoHTML(k); if (!html) { S.info = null; return; }
    var bg = document.createElement('div'); bg.className = 'if-bg';
    bg.innerHTML = '<div class="if" role="dialog" aria-modal="true" aria-labelledby="if-t" tabindex="-1">' + html + '</div>';
    S.info.bg = bg;
    S.root.appendChild(bg);
    requestAnimationFrame(function () { bg.classList.add('on'); var x = bg.querySelector('.if-x'); if (x) x.focus({ preventScroll: true }); });
    bg.addEventListener('keydown', function (e) {
      if (e.key !== 'Tab') return;
      var f = Array.prototype.slice.call(bg.querySelectorAll('button,summary,[href],[tabindex]:not([tabindex="-1"])')).filter(function (x) { return x.offsetParent !== null; });
      if (!f.length) return;
      var i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    });
  }
  function infoOnglet(j) {
    var I = S.info; if (!I || !I.bg) return;
    I.onglet = Number(j) || 0;
    var d = I.bg.querySelector('.if'); d.innerHTML = infoHTML(I.k);
    var t = d.querySelector('.if-tab.on'); if (t) t.focus({ preventScroll: true });
  }
  function infoFermer(silencieux) {
    var I = S.info; if (!I) return; S.info = null;
    if (I.bg && I.bg.parentNode) I.bg.parentNode.removeChild(I.bg);
    if (!silencieux && I.retour && I.retour.focus && document.contains(I.retour)) { try { I.retour.focus({ preventScroll: true }); } catch (e) {} }
  }
  // Bureau générique d'un poste du catalogue qui n'a pas de panneau dédié : son rôle, ses capacités, son ☎️.
  function panelPosteCatalogue(k) {
    var P = catPoste(k); if (!P) return '';
    var h = head(P.emoji, P.nom, esc(P.titre || ''));
    h += '<div class="pb"><p class="muted">' + esc(P.role || '') + '</p><h3>Ce que ce poste sait faire</h3><ul>' + (P.capacites || []).map(function (id) { var c = catCap(id); return c ? '<li>' + esc(c.nom || id) + ' · <span class="muted">' + esc(c.aide || '') + '</span></li>' : ''; }).join('') + '</ul>' +
      (telPeut(k) ? '<div class="row"><button class="btn go" data-act="tel" data-id="' + esc(k) + '">☎️ Appeler ' + esc(P.nom) + '</button></div>' : '<p class="muted">Ce poste est réservé au rédacteur en chef.</p>') + '</div>';
    return h;
  }
  // Postes du catalogue sans emplacement sur le plan : accessibles depuis la liste « Autres postes ».
  function autresPostesHTML() {
    var l = (CAT.postes || []).filter(function (p) { return !p.plan && telPeut(p.id); }); if (!l.length) return '';
    return '<div class="autres-postes"><span class="muted">Autres postes :</span>' + l.map(function (p) { return '<button class="btn small" data-act="open-ag" data-ag="' + esc(p.id) + '">' + esc(p.emoji + ' ' + p.nom) + '</button>'; }).join('') + '</div>';
  }
  var TEL_DICTEE = !PHL.dictee ? { dispo: false, demarrer: function () {}, arreter: function () {}, actif: function () { return false; } } : PHL.dictee({
    // 23/10/2026 : après « Envoyer », la fin de la dictée (dernier mot reconnu, mise en forme) ne réécrit plus le message envoyé dans le champ
    champ: function () { return S.telVide ? null : S.root && S.root.querySelector('#wl-tel-msg'); },
    lang: function () { return LS.get('wl-dictee-lang') || 'fr-FR'; },
    brouillon: function (t) { if (S.telP && !S.telVide) S.telP.brouillon = t; },
    etat: function () { var b = S.root && S.root.querySelector('[data-act="tel-dicter"]'); if (b) { b.classList.toggle('on', TEL_DICTEE.actif()); b.textContent = TEL_DICTEE.actif() ? '⏹️ Arrêter' : '🎙️ Dicter'; } var ta = S.root && S.root.querySelector('#wl-tel-msg'); if (ta) ta.placeholder = TEL_DICTEE.actif() ? '🎙️ Je vous écoute…' : 'Votre requête…'; },
    verrou: function (on) { var ta = S.root && S.root.querySelector('#wl-tel-msg'); if (ta) { ta.disabled = on; ta.classList.toggle('wl-mef', on); } },
    toast: function (t, bad) { toast(t, bad); },
    formaterActif: function () { return LS.get('wl-mef') !== '0'; },
    miseEnForme: function (dit) { return pushApi({ action: 'dictee', texte: dit }).then(function (r) { return r && r.ok ? r.texte : ''; }); }
  });

  // ================= 📞 Réponse par téléphone dans une fiche (23/10/2026) =================
  // Écoute de l'appel par la reconnaissance vocale du navigateur (gratuite, en direct ; mode continu relancé automatiquement
  // quand Chrome coupe après une pause), SEULEMENT après la case « la personne a accepté » (art. 179ter CP). Repli : coller ou
  // dicter ses notes d'appel. Puis l'Assistant tire résumé + réponses par question (wl-tel appel_traiter), relues et corrigées,
  // et enregistrées comme réponse de la fiche « reçue par téléphone le … » (wl-tel appel_enregistrer ; pièces « à vérifier »).
  // iPhone : pendant un appel classique, le micro est réservé à l'appel (Safari ne l'a plus) → haut-parleur + lab sur l'ordinateur.
  var AP_SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  var AP_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function apChrono(ms) { var s = Math.max(0, Math.round(ms / 1000)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }
  // ---------- 🎙️ Enregistrement audio de l'appel (28/10/2026, demande de Jonathan) ----------
  // La reconnaissance vocale du navigateur ne gardait AUCUN audio : le texte vivait seulement dans l'onglet (perdu si la page se
  // fermait), et la transcription était coupée à 30 000 caractères (~25 min). Désormais, pendant l'écoute, l'audio est AUSSI
  // enregistré : tranches de 5 minutes (fichiers autonomes, chevauchement de 2 s), envoyées par morceaux de 20 s à wl-appel,
  // qui les range, les assemble et les retranscrit au fil de l'appel (ElevenLabs Scribe, repli Gemini). Chaque morceau est d'abord
  // gardé dans cet ordinateur (IndexedDB) et n'en est effacé qu'une fois reçu : coupure réseau = envoi différé, jamais de perte.
  // Coupure (micro arrêté, enregistreur en erreur, page fermée) : l'audio reçu est gardé, une note dit quand et pourquoi ça a coupé,
  // et la transcription se fait quand même. Au retour sur le lab, les morceaux restés sur l'ordinateur repartent automatiquement.
  // La transcription en direct du navigateur reste affichée pendant l'appel et sert de secours.
  var APPEL_FN = 'https://jfmzhndapfmvdhphuwfm.supabase.co/functions/v1/wl-appel';
  var AP_TRANCHE_MS = 5 * 60 * 1000, AP_MORCEAU_MS = 20 * 1000, AP_RECOUVRE_MS = 2000, AP_SEUIL = 24000, AP_PARTIE = 18000;
  var AP_MEDIA = !!(window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  function appelApi(b) { var ck = S.clicking; S.clicking = null; var p = PHL.supa(APPEL_FN, b); S.clicking = ck; return p; } // appels de fond : n'occupent aucun bouton
  var AP_IDB = (function () {
    var dbp = null;
    function ouvrir() {
      if (dbp) return dbp;
      dbp = new Promise(function (res, rej) {
        try { var r = indexedDB.open('wl-appels', 1); r.onupgradeneeded = function () { r.result.createObjectStore('morceaux', { keyPath: 'cle' }); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }
        catch (e) { rej(e); }
      });
      dbp.catch(function () { dbp = null; });
      return dbp;
    }
    function tx(mode, f) { return ouvrir().then(function (db) { return new Promise(function (res, rej) { var t = db.transaction('morceaux', mode), q = f(t.objectStore('morceaux')); t.oncomplete = function () { res(q && 'result' in q ? q.result : null); }; t.onerror = function () { rej(t.error); }; }); }); }
    return {
      mettre: function (o) { return tx('readwrite', function (st) { st.put(o); }).catch(function () { return null; }); },
      oter: function (cle) { return tx('readwrite', function (st) { st.delete(cle); }).catch(function () { return null; }); },
      tous: function () { return tx('readonly', function (st) { return st.getAll(); }).then(function (l) { return l || []; }, function () { return []; }); }
    };
  })();
  // File d'envoi : un morceau à la fois, dans l'ordre ; en cas d'échec, nouvel essai toutes les 15 s (et dès le retour du réseau).
  var AP_FILE = { l: [], envoi: false, timer: null };
  function apBase64(blob) { return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { var s0 = String(fr.result || ''); res(s0.slice(s0.indexOf(',') + 1)); }; fr.onerror = function () { rej(fr.error); }; fr.readAsDataURL(blob); }); }
  function apEnfiler(o) { o.cle = o.session_id + '|' + o.n + '|' + o.k; AP_FILE.l.push(o); AP_IDB.mettre(o); apEnvoyer(); }
  function apEnvoyer() {
    if (AP_FILE.envoi || !AP_FILE.l.length) { apAudioMaj(); return; }
    AP_FILE.envoi = true;
    var o = AP_FILE.l[0];
    apBase64(o.blob || new Blob()).then(function (data) {
      return appelApi({ action: 'morceau', session_id: o.session_id, n: o.n, k: o.k, debut_ms: o.debut_ms, fin_ms: o.fin_ms, dernier: !!o.dernier, data: data });
    }).then(function (r) {
      AP_FILE.envoi = false;
      if (r && (r.ok || /session introuvable/.test(String(r.why || '')))) { AP_FILE.l.shift(); AP_IDB.oter(o.cle); AP_FILE.echecs = 0; apEnvoyer(); return; }
      apRessayer();
    }, function () { AP_FILE.envoi = false; apRessayer(); });
  }
  function apRessayer() { AP_FILE.echecs = (AP_FILE.echecs || 0) + 1; apAudioMaj(); clearTimeout(AP_FILE.timer); AP_FILE.timer = setTimeout(apEnvoyer, 15000); }
  window.addEventListener('online', function () { clearTimeout(AP_FILE.timer); apEnvoyer(); });
  function apAudioMaj() { var el = S.root && S.root.querySelector('#wl-ap-audio'); if (el && S.appel) el.innerHTML = apAudioTexte(S.appel); }
  function apAudioTexte(A) {
    var Au = A && A.audio; if (!Au) return '';
    if (Au.erreur) return '⚠️ ' + esc(Au.erreur);
    var att = AP_FILE.l.length;
    return '🎙️ Audio enregistré' + (Au.sid ? '' : ' (ouverture…)') + ' · partie ' + (Au.n + 1) + (att > 2 ? ' · <b>' + att + ' morceaux en attente d’envoi</b> : connexion lente ou coupée, l’audio est gardé sur cet ordinateur et partira dès que possible' + (AP_FILE.echecs > 3 ? '. Ne fermez pas cette page.' : '.') : ' · sauvegardé au fil de l’appel');
  }
  function apMime() { var l = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm']; for (var i = 0; i < l.length; i++) { try { if (MediaRecorder.isTypeSupported(l[i])) return l[i]; } catch (e) {} } return ''; }
  function apVerrouEcran(Au, on) {
    try {
      if (!on) { if (Au.verrou) Au.verrou.release(); Au.verrou = null; return; }
      if (navigator.wakeLock && navigator.wakeLock.request) navigator.wakeLock.request('screen').then(function (v) { Au.verrou = v; }, function () {});
    } catch (e) { /* pas de verrou d'écran : l'enregistrement continue quand même */ }
  }
  document.addEventListener('visibilitychange', function () { var A = S.appel; if (!document.hidden && A && A.audio && A.audio.actif && !A.audio.verrou) apVerrouEcran(A.audio, true); });
  window.addEventListener('beforeunload', function (e) {
    var A = S.appel;
    if ((A && A.audio && A.audio.actif) || AP_FILE.l.length) { e.preventDefault(); e.returnValue = 'Un appel est en cours d’enregistrement ou pas encore entièrement envoyé.'; return e.returnValue; }
  });
  function apTranche(Au, n) {
    var rec; try { rec = new MediaRecorder(Au.stream, Au.mime ? { mimeType: Au.mime, audioBitsPerSecond: 32000 } : { audioBitsPerSecond: 32000 }); } catch (e) { apCoupure('l’enregistreur audio n’a pas pu démarrer (' + (e && e.message || e) + ')'); return; }
    var debut = Date.now() - Au.t0, k = 0;
    rec.ondataavailable = function (e) {
      var dernier = rec.state === 'inactive';
      if ((!e.data || !e.data.size) && !dernier) return;
      apEnfiler({ session_id: Au.sid, fiche_id: Au.fiche_id, n: n, k: k++, debut_ms: debut, fin_ms: Date.now() - Au.t0, dernier: dernier, blob: e.data || new Blob() });
    };
    rec.onerror = function (ev) { apCoupure('l’enregistreur audio s’est arrêté (' + ((ev && ev.error && ev.error.name) || 'erreur') + ')'); };
    try { rec.start(AP_MORCEAU_MS); } catch (e) { apCoupure('l’enregistreur audio n’a pas pu démarrer'); return; }
    Au.recs[n] = rec; Au.n = n; Au.debutTranche = Date.now();
  }
  function apAudioDemarrer(A) {
    if (!AP_MEDIA) { A.audio = { erreur: 'ce navigateur ne sait pas enregistrer l’audio : seule la transcription en direct est gardée' }; return; }
    var Au = A.audio = { actif: true, recs: {}, n: 0, t0: A.debut, fiche_id: A.fiche_id, sid: null, mime: apMime() };
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then(function (stream) {
      if (!Au.actif) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      Au.stream = stream;
      stream.getAudioTracks().forEach(function (t) { t.onended = function () { apCoupure('le micro s’est arrêté (débranché, autorisation retirée ou réservé par une autre application)'); }; });
      return appelApi({ action: 'ouvrir', fiche_id: A.fiche_id, consentement: true, lang: String(A.lang || 'fr').slice(0, 2), mime: Au.mime }).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.why) || 'session refusée');
        if (!Au.actif) return;
        Au.sid = r.session_id;
        try { LS.set('wl-appel-actif', JSON.stringify({ sid: Au.sid, fiche_id: A.fiche_id, debut: A.debut })); } catch (e) { /* facultatif */ }
        apTranche(Au, 0);
        Au.timer = setInterval(function () { // nouvelle tranche toutes les 5 minutes, avec 2 s de chevauchement (aucun mot perdu)
          if (!Au.actif || Date.now() - Au.debutTranche < AP_TRANCHE_MS) return;
          var vieux = Au.recs[Au.n]; apTranche(Au, Au.n + 1);
          setTimeout(function () { try { if (vieux && vieux.state !== 'inactive') vieux.stop(); } catch (e) {} }, AP_RECOUVRE_MS);
          apAudioMaj();
        }, 2000);
        apVerrouEcran(Au, true); apAudioMaj();
      });
    }).catch(function (e) {
      Au.actif = false; Au.erreur = 'audio non enregistré (' + ((e && (e.message || e.name)) || 'micro indisponible') + ') : seule la transcription en direct est gardée';
      if (Au.stream) Au.stream.getTracks().forEach(function (t) { t.stop(); });
      apAudioMaj(); toast('⚠️ ' + Au.erreur, true);
    });
  }
  // Fin de l'enregistrement : arrêt des tranches (le dernier morceau part avec « dernier »), puis « fermer » une fois tout envoyé.
  function apAudioArreter(A, coupure) {
    var Au = A && A.audio; if (!Au || !Au.actif) return;
    Au.actif = false; clearInterval(Au.timer); apVerrouEcran(Au, false);
    Object.keys(Au.recs).forEach(function (n) { try { if (Au.recs[n].state !== 'inactive') Au.recs[n].stop(); } catch (e) {} });
    var duree = Date.now() - Au.t0;
    if (coupure) Au.coupure = 'L’enregistrement s’est arrêté à ' + apChrono(duree) + ' : ' + coupure + '. L’audio enregistré jusque-là est conservé et retranscrit.';
    setTimeout(function () { if (Au.stream) Au.stream.getTracks().forEach(function (t) { t.onended = null; t.stop(); }); }, 500);
    if (!Au.sid) return;
    var t0 = Date.now();
    (function attendre() { // on laisse partir les derniers morceaux (au plus 60 s), puis on ferme ; le serveur rattrape de toute façon
      if (AP_FILE.l.some(function (o) { return o.session_id === Au.sid; }) && Date.now() - t0 < 60000) { setTimeout(attendre, 1000); return; }
      appelApi({ action: 'fermer', session_id: Au.sid, duree_ms: duree, coupure: Au.coupure || '' }).then(function (r) {
        if (r && r.ok) { LS.set('wl-appel-actif', null); A.etatAudio = r; apSuivre(A); }
      });
    })();
  }
  function apCoupure(raison) {
    var A = S.appel; if (!A || !A.audio || !A.audio.actif) return;
    apAudioArreter(A, raison);
    if (A.etape === 'ecoute') { toast('⚠️ Enregistrement interrompu : ' + raison + '. L’audio jusque-là est conservé.', true); apArreter(); }
  }
  // Suivi de la transcription de l'enregistrement (après l'appel) : toutes les 5 s jusqu'à ce que toutes les parties soient prêtes.
  function apSuivre(A) {
    if (!A || !A.audio || !A.audio.sid || A.suivi) return;
    A.suivi = true;
    (function tour() {
      if (S.appel !== A) { A.suivi = false; return; }
      appelApi({ action: 'etat', session_id: A.audio.sid }).then(function (r) {
        if (S.appel !== A) { A.suivi = false; return; }
        if (r && r.ok) {
          A.etatAudio = r;
          var ta = S.root && S.root.querySelector('#wl-ap-txt');
          // la transcription de l'enregistrement remplace celle du direct, tant que le texte n'a pas été retouché à la main
          if (r.terminee && r.transcription && A.texteSource !== 'audio' && (!ta || ta.value === A.texte)) { A.texteDirect = A.texte; A.texte = r.transcription; A.texteSource = 'audio'; }
          if (A.etape === 'relire') { var ae = document.activeElement; if (!(ae && ae.id === 'wl-ap-txt')) paintDoc(); else { var el = S.root.querySelector('#wl-ap-etat'); if (el) el.innerHTML = apEtatHTML(A); } }
          if (r.terminee) { A.suivi = false; return; }
        }
        setTimeout(tour, 5000);
      }, function () { setTimeout(tour, 8000); });
    })();
  }
  function apEtatHTML(A) {
    var E = A.etatAudio, Au = A.audio || {}, h = '';
    var coupure = Au.coupure || (E && E.session && E.session.statut === 'coupe' ? E.session.coupure : '');
    if (coupure) h += '<div class="ap-coupe">⚠️ <b>Enregistrement interrompu.</b> ' + esc(coupure) + '</div>';
    if (Au.erreur && !Au.sid) return h + '<div class="ap-s">⚠️ ' + esc(Au.erreur) + '</div>';
    if (!E) return h + (Au.sid ? '<div class="ap-audio">⏳ Envoi des derniers morceaux de l’enregistrement…</div>' : '');
    var T = E.tranches || [], ok = T.filter(function (t) { return t.statut === 'ok' || t.statut === 'vide'; }).length;
    h += '<div class="ap-audio">🎙️ <b>Enregistrement ' + apChrono(E.session.duree_ms) + '</b> · ' + (E.terminee ? (A.texteSource === 'audio' ? 'transcription de l’enregistrement ci-dessous (plus fidèle que le direct)' : 'transcription de l’enregistrement prête') : 'transcription : ' + ok + '/' + T.length + ' partie' + pl(T.length) + ' prête' + pl(ok) + '…');
    if (E.terminee && E.transcription && A.texteSource !== 'audio') h += '<div class="acts" style="margin:6px 0 0"><button data-act="ap-src-audio">Utiliser la transcription de l’enregistrement</button></div>';
    if (A.texteSource === 'audio' && A.texteDirect) h += '<div class="acts" style="margin:6px 0 0"><button data-act="ap-src-direct">Revenir à la transcription en direct</button></div>';
    h += '<details style="margin-top:6px"><summary>Écouter l’enregistrement (' + T.length + ' partie' + pl(T.length) + ' de 5 min)</summary>' + T.map(function (t) {
      return '<div class="ap-tr"><span>' + (t.n + 1) + '. ' + apChrono(t.debut_ms) + '–' + apChrono(t.fin_ms) + '</span>' + (t.audio ? '<audio controls preload="none" src="' + esc(t.audio) + '"></audio>' : '') +
        '<span class="ap-s">' + (t.statut === 'ok' ? '✓ retranscrite' + (t.moteur && t.moteur !== 'scribe_v2' ? ' (secours)' : '') : t.statut === 'vide' ? 'sans audio' : t.statut === 'erreur' ? '⚠️ ' + esc(t.erreur || 'erreur') : '⏳ en cours') + '</span>' +
        (t.statut === 'erreur' ? '<button class="pb2" data-act="ap-retrans" data-id="' + t.n + '">Réessayer</button>' : '') + '</div>';
    }).join('') + '</details></div>';
    if (E.trous && E.trous.length && E.terminee) h += '<div class="ap-s">⚠️ Parties manquantes : ' + esc(E.trous.join(' · ')) + '</div>';
    return h;
  }
  // Retour sur le lab après une coupure (page fermée pendant l'appel, ordinateur éteint) : les morceaux restés sur l'ordinateur
  // repartent, et l'appel interrompu est fermé avec une note. Le serveur détecte aussi seul une session muette depuis 3 minutes.
  function apReprise() {
    AP_IDB.tous().then(function (l) {
      var actif = null; try { actif = JSON.parse(LS.get('wl-appel-actif') || 'null'); } catch (e) { actif = null; }
      if (l.length) { l.sort(function (a, b) { return a.session_id < b.session_id ? -1 : a.session_id > b.session_id ? 1 : (a.n - b.n) || (a.k - b.k); }); l.forEach(function (o) { if (!AP_FILE.l.some(function (x) { return x.cle === o.cle; })) AP_FILE.l.push(o); }); apEnvoyer(); }
      if (actif && actif.sid && !(S.appel && S.appel.audio && S.appel.audio.sid === actif.sid)) {
        var t0 = Date.now();
        (function attendre() {
          if (AP_FILE.l.some(function (o) { return o.session_id === actif.sid; }) && Date.now() - t0 < 120000) { setTimeout(attendre, 2000); return; }
          appelApi({ action: 'fermer', session_id: actif.sid, coupure: 'la page a été fermée ou rechargée pendant l’appel' }).then(function (r) {
            if (r && r.ok) { LS.set('wl-appel-actif', null); toast('🎙️ Un appel interrompu a été récupéré : son audio est retranscrit, retrouvez-le dans sa fiche (« Appels enregistrés »).'); S.apListe = {}; if (S.doc && S.doc.kind === 'fiche') paintDoc(); }
          });
        })();
      }
    });
  }
  // Appels enregistrés d'une fiche (réécoute, reprise d'un appel coupé)
  function apListeHTML(f, rw) {
    S.apListe = S.apListe || {};
    var L = S.apListe[f.fiche_id];
    if (L === undefined) {
      S.apListe[f.fiche_id] = null;
      appelApi({ action: 'etat', fiche_id: f.fiche_id }).then(function (r) { S.apListe[f.fiche_id] = (r && r.ok && r.appels) || []; if ((S.apListe[f.fiche_id] || []).length && S.doc && S.doc.kind === 'fiche' && S.doc.id === f.fiche_id) paintDoc(); });
      return '';
    }
    if (!L || !L.length) return '';
    return '<div class="ap-liste"><b>📼 Appels enregistrés</b><ul class="mb-ul">' + L.map(function (x) {
      return '<li>' + esc(day(x.cree) + ' ' + hm(x.cree)) + ' · ' + apChrono(x.duree_ms) + ' · ' + (x.statut === 'coupe' ? '⚠️ interrompu' : x.statut === 'en_cours' ? 'en cours' : 'terminé') + ' · ' + x.pretes + '/' + x.total + ' partie' + pl(x.total) + ' retranscrite' + pl(x.pretes) +
        (rw && !(S.appel && S.appel.fiche_id === f.fiche_id) ? ' <button class="pb2" data-act="ap-reprendre" data-id="' + esc(f.fiche_id) + '|' + esc(x.id) + '">Ouvrir la transcription</button>' : '') + '</li>';
    }).join('') + '</ul></div>';
  }
  function apReprendre(fid, sid) {
    var f = fiche(fid); if (!f) return;
    S.appel = { fiche_id: fid, etape: 'relire', consent: true, source: 'appel', texte: '', interim: '', lang: f.langue === 'en' ? 'en-US' : 'fr-FR', res: null, busy: false, audio: { sid: sid, actif: false } };
    paintDoc(); apSuivre(S.appel);
    setTimeout(function () { var x = S.root.querySelector('#wl-appel'); if (x) x.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 30);
  }
  // Transcription longue : découpée aux fins de ligne en parties d'environ 18 000 caractères.
  function apParties(t) {
    var out = [], cur = '';
    String(t).split('\n').forEach(function (l) {
      while (l.length > AP_PARTIE) { if (cur) { out.push(cur); cur = ''; } out.push(l.slice(0, AP_PARTIE)); l = l.slice(AP_PARTIE); }
      if (cur.length + l.length + 1 > AP_PARTIE && cur) { out.push(cur); cur = ''; }
      cur += (cur ? '\n' : '') + l;
    });
    if (cur.trim()) out.push(cur);
    return out;
  }
  function apOuvrir(fid) { var f = fiche(fid); if (!f) return; S.appel = { fiche_id: fid, etape: 'pret', consent: false, source: 'appel', texte: '', interim: '', lang: f.langue === 'en' ? 'en-US' : 'fr-FR', res: null, busy: false }; paintDoc(); setTimeout(function () { var x = S.root.querySelector('#wl-appel'); if (x) x.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 30); }
  function appelHTML(f) {
    var A = S.appel; if (!A || A.fiche_id !== f.fiche_id) return '';
    var h = '<div class="ap" id="wl-appel"><div class="ap-h"><b>📞 Réponse par téléphone</b><span class="x" data-act="ap-annuler" title="Fermer">✕</span></div>';
    if (A.etape === 'pret') {
      h += '<div class="ap-aide">📱 <b>Appelez sur haut-parleur et ouvrez cette fiche sur votre ordinateur</b> : pendant un appel téléphonique, l’iPhone réserve le micro à l’appel et la page ne peut pas l’écouter.' + (AP_IOS ? ' <b>Vous êtes sur iPhone ou iPad</b> : utilisez plutôt l’ordinateur pour écouter, ou notez la réponse après l’appel.' : '') + '</div>' +
        '<label class="ap-ok"><input type="checkbox" id="wl-ap-ok"' + (A.consent ? ' checked' : '') + '> <span><b>La personne a accepté que l’appel soit écouté et retranscrit.</b><br><span class="ap-s">Obligatoire avant d’écouter : en Suisse, écouter ou enregistrer une conversation sans l’accord de l’interlocuteur est interdit (art. 179ter du Code pénal).</span></span></label>' +
        (AP_SR ? '<label class="ap-s ap-lang">Langue de l’appel <select id="wl-ap-lang">' + [['fr-FR', 'français'], ['en-US', 'anglais'], ['de-CH', 'allemand'], ['it-CH', 'italien']].map(function (l) { return '<option value="' + l[0] + '"' + (A.lang === l[0] ? ' selected' : '') + '>' + l[1] + '</option>'; }).join('') + '</select></label>'
          : '<div class="ap-aide">La transcription en direct n’est pas disponible dans ce navigateur (elle marche dans Chrome ou Edge sur ordinateur). Vous pouvez coller ou dicter vos notes d’appel.</div>') +
        (AP_MEDIA ? '<div class="ap-s" style="margin-top:6px">🎙️ L’audio de l’appel est aussi <b>enregistré</b> (par parties de 5 minutes, envoyées au fil de l’appel) puis retranscrit : un long entretien (40 minutes ou plus) passe sans problème, et si quelque chose coupe, l’audio enregistré jusque-là est gardé et retranscrit.</div>' : '') +
        '<div class="acts">' + (AP_SR || AP_MEDIA ? '<button class="go" data-act="ap-ecouter"' + (A.consent ? '' : ' disabled') + '>🎧 Écouter et enregistrer l’appel</button>' : '') + '<button data-act="ap-notes">📝 Coller ou dicter mes notes d’appel</button></div>';
    } else if (A.etape === 'ecoute') {
      h += '<div class="ap-live-h"><span class="ap-rec"></span> <b>Écoute en cours</b> · <span id="wl-ap-chrono">' + apChrono(Date.now() - A.debut) + '</span><span style="flex:1"></span><span class="ap-s">' + esc(A.lang) + '</span></div>' +
        '<div class="ap-audio" id="wl-ap-audio">' + apAudioTexte(A) + '</div>' +
        (AP_SR ? '<div class="ap-live" id="wl-ap-live">' + esc(A.texte) + '<span class="ap-int">' + esc(A.interim ? ' ' + A.interim : '') + '</span>' + (A.texte || A.interim ? '' : '<span class="ap-s">La transcription en direct s’affiche ici pendant que vous parlez…</span>') + '</div>' : '<div class="ap-s">Transcription en direct indisponible dans ce navigateur : l’enregistrement sera retranscrit après l’appel.</div>') +
        '<div class="acts"><button class="go" data-act="ap-stop">⏹️ Terminer l’appel</button></div>';
    } else if (A.etape === 'relire') {
      if (A.source === 'appel' && A.audio && (A.audio.sid || A.audio.erreur)) h += '<div id="wl-ap-etat">' + apEtatHTML(A) + '</div>';
      h += '<label for="wl-ap-txt">' + (A.source === 'appel' ? 'Transcription de l’appel' + (A.fin ? ' (' + apChrono((A.fin || 0) - (A.debut || 0)) + ')' : '') + (A.texteSource === 'audio' ? ', d’après l’enregistrement' : A.audio && A.audio.sid && !(A.etatAudio && A.etatAudio.terminee) ? ', en direct (celle de l’enregistrement la remplacera dès qu’elle sera prête)' : '') + ' : relisez et corrigez si besoin' : 'Vos notes d’appel : collez-les, tapez-les ou dictez-les') + '</label>' +
        '<textarea class="pin" id="wl-ap-txt" rows="9">' + esc(A.texte) + '</textarea>' +
        '<div class="acts">' + (AP_DICTEE.dispo && A.source === 'notes' ? '<button data-act="ap-dicter" class="' + (AP_DICTEE.actif() ? 'on' : '') + '">' + (AP_DICTEE.actif() ? '⏹️ Arrêter la dictée' : '🎙️ Dicter mes notes') + '</button>' : '') +
        '<button class="go" data-act="ap-traiter"' + (A.busy ? ' disabled' : '') + '>' + (A.busy ? '⏳ ' + esc(A.progres || 'L’Assistant travaille…') : '🧠 Envoyer pour traitement') + '</button></div>' +
        (A.audio && A.audio.sid && !(A.etatAudio && A.etatAudio.terminee) && A.source === 'appel' ? '<div class="ap-s">Vous pouvez attendre la transcription de l’enregistrement (quelques dizaines de secondes) ou envoyer tout de suite celle du direct.</div>' : '') +
        '<div class="ap-s">L’Assistant en tire un résumé et les réponses classées par question de la fiche. Vous relisez avant d’enregistrer.</div>';
    } else if (A.etape === 'traite' && A.res) {
      var R = A.res;
      h += '<label for="wl-ap-resume">Résumé</label><textarea class="pin" id="wl-ap-resume" rows="4">' + esc(R.resume) + '</textarea>' +
        R.reponses.map(function (x, i) { return '<label for="wl-ap-r-' + i + '">' + (i + 1) + '. ' + esc(x.question || 'Réponse') + '</label><textarea class="pin" id="wl-ap-r-' + i + '" rows="3" placeholder="(pas de réponse : laissée de côté)">' + esc(x.reponse) + '</textarea>'; }).join('') +
        (R.citations && R.citations.length ? '<div class="ap-aide"><b>Citations possibles</b> (vous les placerez ensuite avec « Proposer les emplacements dans l’article ») :<ul>' + R.citations.map(function (c) { return '<li>« ' + esc(c) + ' »</li>'; }).join('') + '</ul></div>' : '') +
        (R.manque ? '<div class="ap-s">⚠️ ' + esc(R.manque) + '</div>' : '') +
        '<div class="ap-s">Enregistrée comme réponse de la fiche, « reçue par téléphone le … ». Pas de preuve par mail : les pièces éventuelles passent « à vérifier » au Comptable (motif « réponse par téléphone »).</div>' +
        '<div class="acts"><button data-act="ap-retour">← Revenir au texte</button><button class="go" data-act="ap-enregistrer"' + (A.busy ? ' disabled' : '') + '>' + (A.busy ? '⏳ Enregistrement…' : '✅ Enregistrer comme réponse') + '</button></div>';
    }
    return h + '</div>';
  }
  function apLive() {
    var A = S.appel, el = S.root && S.root.querySelector('#wl-ap-live'); if (!A || !el) return;
    el.innerHTML = esc(A.texte) + '<span class="ap-int">' + esc(A.interim ? ' ' + A.interim : '') + '</span>'; el.scrollTop = el.scrollHeight;
  }
  function apEcouter() {
    var A = S.appel; if (!A || !(AP_SR || AP_MEDIA)) return;
    if (!A.consent) { toast('Cochez d’abord l’accord de la personne.', true); return; }
    A.etape = 'ecoute'; A.source = 'appel'; A.debut = Date.now(); A.actif = true; A.dernier = 0; A.err = '';
    apAudioDemarrer(A);
    var lancer = function () {
      if (!AP_SR || !A.actif || S.appel !== A) return;
      var rec = new AP_SR(); rec.lang = A.lang; rec.continuous = true; rec.interimResults = true;
      rec.onresult = function (ev) {
        var interim = '';
        for (var i = ev.resultIndex; i < ev.results.length; i++) {
          var t = ev.results[i][0].transcript;
          if (ev.results[i].isFinal) { t = t.trim(); if (t) { var now = Date.now(); A.texte += (A.texte ? (now - A.dernier > 2500 ? '\n' : ' ') : '') + t; A.dernier = now; } }
          else interim += t;
        }
        A.interim = interim.trim(); apLive();
      };
      rec.onerror = function (ev) { if ((ev.error === 'not-allowed' || ev.error === 'service-not-allowed') && A.audio && A.audio.actif) { return; /* reconnaissance refusée mais l'enregistrement audio continue */ } if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') { A.actif = false; toast('Autorisez le micro pour posthumain.com dans le navigateur.', true); apArreter(); } else if (ev.error === 'audio-capture') { A.actif = false; toast('Aucun micro disponible (pendant un appel sur ce téléphone, le micro est réservé à l’appel).', true); apArreter(); } };
      rec.onend = function () { if (A.actif && S.appel === A) setTimeout(lancer, 250); }; // Chrome coupe après une pause : on relance
      try { rec.start(); A.rec = rec; } catch (e) { setTimeout(lancer, 600); }
    };
    lancer();
    A.timer = setInterval(function () { var c = S.root && S.root.querySelector('#wl-ap-chrono'); if (c && S.appel === A) c.textContent = apChrono(Date.now() - A.debut); }, 1000);
    paintDoc();
  }
  function apArreter() {
    var A = S.appel; if (!A) return;
    A.actif = false; clearInterval(A.timer); try { if (A.rec) A.rec.stop(); } catch (e) { /* déjà arrêtée */ }
    if (A.interim) { A.texte += (A.texte ? ' ' : '') + A.interim; A.interim = ''; }
    apAudioArreter(A);
    A.fin = Date.now(); A.etape = 'relire'; paintDoc();
  }
  function apTraiter() {
    var A = S.appel; if (!A || A.busy) return;
    if (AP_DICTEE.actif()) AP_DICTEE.arreter();
    var ta = S.root.querySelector('#wl-ap-txt'); if (ta) A.texte = ta.value;
    if (String(A.texte || '').trim().length < 20) { toast('Le texte est trop court pour en tirer une réponse.', true); return; }
    A.busy = true; A.progres = ''; if (document.activeElement) document.activeElement.blur(); paintDoc();
    // 28/10/2026 : au-delà de ~24 000 caractères (~20 min), lecture partie par partie puis fusion (chaque appel reste court)
    var trous = A.etatAudio && A.etatAudio.trous && A.etatAudio.trous.length ? A.etatAudio.trous.join(' · ') : '';
    var faire = function () {
      if (String(A.texte).length <= AP_SEUIL) return telApi({ action: 'appel_traiter', fiche_id: A.fiche_id, transcription: A.texte });
      var parties = apParties(A.texte), partiels = [], i = 0;
      return new Promise(function (res, rej) {
        (function suivante() {
          if (S.appel !== A) { rej(new Error('fermé')); return; }
          if (i >= parties.length) { A.progres = 'L’Assistant rassemble les réponses…'; paintDoc(); telApi({ action: 'appel_traiter', fiche_id: A.fiche_id, partiels: partiels, trous: trous }).then(res, rej); return; }
          A.progres = 'L’Assistant lit la partie ' + (i + 1) + ' sur ' + parties.length + '…'; paintDoc();
          telApi({ action: 'appel_extraire', fiche_id: A.fiche_id, morceau: parties[i], i: i + 1, n: parties.length }).then(function (r) {
            if (!r || !r.ok) { rej(new Error('partie ' + (i + 1) + ' : ' + ((r && r.why) || 'lecture impossible'))); return; }
            partiels.push({ reponses: r.reponses || [], citations: r.citations || [], autres: r.autres || '' }); i++; suivante();
          }, rej);
        })();
      });
    };
    work('assistant', 'traite l’appel', faire().then(function (r) { if (!r || !r.ok) throw new Error((r && r.why) || 'traitement impossible'); return r; })).then(function (r) {
      if (S.appel !== A) return; A.busy = false; A.progres = ''; A.res = { resume: r.resume || '', reponses: r.reponses || [], citations: r.citations || [], manque: r.manque || '' }; A.etape = 'traite'; paintDoc();
    }, function () { if (S.appel === A) { A.busy = false; A.progres = ''; paintDoc(); } });
  }
  function apEnregistrer() {
    var A = S.appel; if (!A || A.busy || !A.res) return;
    var v = function (id) { var e = S.root.querySelector('#' + id); return e ? e.value : null; };
    if (v('wl-ap-resume') !== null) A.res.resume = v('wl-ap-resume');
    A.res.reponses.forEach(function (x, i) { var t = v('wl-ap-r-' + i); if (t !== null) x.reponse = t; });
    A.busy = true; if (document.activeElement) document.activeElement.blur(); paintDoc();
    var coupe = (A.audio && A.audio.coupure) || (A.etatAudio && A.etatAudio.session && A.etatAudio.session.statut === 'coupe' ? A.etatAudio.session.coupure : '');
    var trousN = A.etatAudio && A.etatAudio.trous && A.etatAudio.trous.length ? 'Parties de l’enregistrement manquantes : ' + A.etatAudio.trous.join(' · ') + '.' : '';
    telApi({ action: 'appel_enregistrer', fiche_id: A.fiche_id, resume: A.res.resume, reponses: A.res.reponses, transcription: A.texte, source: A.source, consentement: A.source === 'appel' ? !!A.consent : undefined,
      session_id: (A.audio && A.audio.sid) || '', note: [coupe, trousN].filter(Boolean).join(' ') }).then(function (r) {
      if (S.appel !== A) return;
      A.busy = false;
      if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'enregistrement impossible'), true); paintDoc(); return; }
      S.appel = null; if (S.apListe) delete S.apListe[A.fiche_id]; refresh(true).then(function () { paintDoc(); toast('📞 Réponse enregistrée dans la fiche. Vous pouvez maintenant placer les citations.'); });
    });
  }
  var AP_DICTEE = !PHL.dictee ? { dispo: false, demarrer: function () {}, arreter: function () {}, actif: function () { return false; } } : PHL.dictee({
    champ: function () { return S.root && S.root.querySelector('#wl-ap-txt'); },
    lang: function () { return (S.appel && S.appel.lang) || 'fr-FR'; },
    brouillon: function (t) { if (S.appel) S.appel.texte = t; },
    etat: function () { var b = S.root && S.root.querySelector('[data-act="ap-dicter"]'); if (b) { b.classList.toggle('on', AP_DICTEE.actif()); b.textContent = AP_DICTEE.actif() ? '⏹️ Arrêter la dictée' : '🎙️ Dicter mes notes'; } },
    verrou: function (on) { var ta = S.root && S.root.querySelector('#wl-ap-txt'); if (ta) { ta.disabled = on; ta.classList.toggle('wl-mef', on); } },
    toast: function (t, bad) { toast(t, bad); },
    formaterActif: function () { return LS.get('wl-mef') !== '0'; },
    miseEnForme: function (dit) { return pushApi({ action: 'dictee', texte: dit }).then(function (r) { return r && r.ok ? r.texte : ''; }); }
  });
  var SU_DICTEE = !PHL.dictee ? { dispo: false, demarrer: function () {}, arreter: function () {}, actif: function () { return false; } } : PHL.dictee({
    champ: function () { return S.root && S.root.querySelector('#wl-su-consigne'); },
    lang: function () { return LS.get('wl-dictee-lang') || 'fr-FR'; },
    brouillon: function (t) { if (S.doc) { S.suDraft = S.suDraft || {}; S.suDraft[S.doc.id] = { consigne: t, tel: val('wl-su-tel') }; } },
    etat: function () { var b = S.root && S.root.querySelector('[data-act="su-dicter"]'); if (b) { b.classList.toggle('on', SU_DICTEE.actif()); b.textContent = SU_DICTEE.actif() ? '⏹️ Arrêter la dictée' : '🎙️ Dicter'; } },
    verrou: function (on) { var ta = S.root && S.root.querySelector('#wl-su-consigne'); if (ta) { ta.disabled = on; ta.classList.toggle('wl-mef', on); } },
    toast: function (t, bad) { toast(t, bad); },
    formaterActif: function () { return LS.get('wl-mef') !== '0'; },
    miseEnForme: function (dit) { return pushApi({ action: 'dictee', texte: dit }).then(function (r) { return r && r.ok ? r.texte : ''; }); }
  });
  // ---------- Équipe (23/10/2026) ----------
  // Source unique de l'accès au lab : table wl_equipe (Supabase), gérée ici par le rédacteur en chef via wl-consent
  // (equipe_liste / equipe_enregistrer / equipe_actif ; tout est revérifié côté serveur). n8n et toutes les fonctions la lisent
  // (cache d'une minute au plus). Pas de suppression : un membre se désactive (il perd l'accès et son bureau, son historique reste).
  var EQ_ROLES = { chef: 'Rédacteur en chef', journaliste: 'Journaliste' };
  function testBloque() { if (!D().me.test) return false; toast('🧪 Compte de test : l’envoi de mails est désactivé. Rien n’est parti.', true); return true; }
  function chargerEquipe() {
    if (S.eqLd) return; S.eqLd = true;
    consApi({ action: 'equipe_liste' }).then(function (r) { S.eqLd = false; S.eqListe = r || { ok: false, why: 'réponse vide' }; if (S.panel === 'parametres') paintPanel(); });
  }
  function eqJournActifs(sauf) { return ((S.eqListe || {}).membres || []).filter(function (m) { return m.actif && m.role !== 'chef' && m.email !== sauf; }).length; }
  function eqSection() {
    var L = S.eqListe;
    var h = '<div class="set" id="wl-equipe"><div class="set-h"><div><b>👥 Équipe</b><div class="set-s">Qui a accès au Writinglab. Une seule liste pour tout le lab : un changement s’applique partout en une minute au plus.</div></div></div>' +
      '<div class="row" style="gap:8px;margin:10px 0 4px;flex-wrap:wrap"><button class="btn small go" data-act="eq-nouveau">➕ Ajouter un membre</button><button class="btn small" data-act="eq-recharger">↻ Actualiser</button></div>';
    if (!L) { chargerEquipe(); return h + '<p class="muted">Chargement…</p></div>'; }
    if (!L.ok) return h + '<p class="muted">⚠️ ' + esc(L.why || 'indisponible') + '</p></div>';
    var ms = L.membres || [];
    if (S.eqEdit === '__nouveau') h += eqForm(null, L);
    h += ms.map(function (m) {
      var eng = m.engagement === null ? '' : m.engagement ? '<span class="tag g">🔏 engagement signé le ' + esc(m.engagement.signe_le_zurich) + '</span>' : '<span class="tag a">🔏 engagement pas encore signé</span>';
      return '<div class="eq-m' + (m.actif ? '' : ' off') + '"><div class="eq-h"><div style="min-width:0;flex:1"><b>' + esc(m.nom) + '</b>' + (m.test ? ' <span class="tag eq-test">TEST</span>' : '') + (m.actif ? ' <span class="tag g">actif</span>' : ' <span class="tag">inactif</span>') +
        '<div class="set-s">' + esc(EQ_ROLES[m.role] || m.role) + (m.titre && m.titre !== EQ_ROLES[m.role] ? ' · ' + esc(m.titre) : '') + '<br>' + esc(m.email) + '<br>Boîte d’envoi : ' + (m.boite ? '<b>' + esc(m.boite) + '</b>' : 'aucune (pas d’envoi de mails)') + (m.telephone ? '<br>📞 ' + esc(m.telephone) : '') + '</div>' + (eng ? '<div style="margin-top:6px">' + eng + '</div>' : '') + '</div>' +
        '<div class="row eq-b"><button class="btn small" data-act="eq-edit" data-id="' + esc(m.email) + '">' + (S.eqEdit === m.email ? '✕ Fermer' : '✏️ Modifier') + '</button>' +
        (m.id === D().me.id ? '' : '<button class="btn small' + (m.actif ? ' red' : ' go') + '" data-act="eq-actif" data-id="' + esc(m.email) + '" data-on="' + (m.actif ? '0' : '1') + '">' + (m.actif ? '⏸️ Désactiver' : '▶️ Réactiver') + '</button>') + '</div></div>' +
        (S.eqEdit === m.email ? eqForm(m, L) : '') + '</div>';
    }).join('');
    h += '<details class="cz-d"><summary>Comment ajouter quelqu’un</summary><p>1. « ➕ Ajouter un membre » : son adresse e-mail, son nom, son rôle, sa boîte d’envoi s’il en a une.<br>' +
      '2. La personne se connecte sur <b>posthumain.com</b> avec <b>cette adresse e-mail</b> : un simple compte membre gratuit suffit (aucun rôle dans l’administration Ghost). Si elle n’a pas encore de compte, elle s’inscrit gratuitement sur posthumain.com avec cette adresse.<br>' +
      '3. Elle ouvre <b>posthumain.com/writinglab</b> et signe l’engagement de confidentialité à sa première connexion.</p>' +
      '<p>Sur le plan, chaque journaliste active a son bureau (3 postes au plus) ; désactivée, elle perd son bureau et son accès, mais son historique reste visible avec la mention « (inactif) ». Un compte de test fonctionne normalement, sans jamais envoyer de mail, et reste hors des totaux du Comptable.</p></details>';
    return h + '</div>';
  }
  function eqForm(m, L) {
    var d = S.eqDraft || {}, v = function (k, def) { return d[k] != null ? d[k] : def; };
    var role = v('role', m ? m.role : 'journaliste'), boite = v('boite', m ? (m.boite || '') : ''), test = v('test', m ? !!m.test : false);
    var prises = {}; (L.membres || []).forEach(function (x) { if (x.actif && x.boite && (!m || x.email !== m.email)) prises[x.boite] = x.nom; });
    var opt = function (val, txt, on, off) { return '<option value="' + esc(val) + '"' + (on ? ' selected' : '') + (off ? ' disabled' : '') + '>' + esc(txt) + '</option>'; };
    return '<div class="eq-f">' + (m ? '' : '<div class="eq-ft">Nouveau membre</div>') +
      '<label for="eq-email">Adresse e-mail de son compte membre posthumain.com</label><input class="in" id="eq-email" type="email" autocomplete="off" spellcheck="false" placeholder="prenom.nom@exemple.com" value="' + esc(v('email', m ? m.email : '')) + '">' +
      '<label for="eq-nom">Prénom et nom</label><input class="in" id="eq-nom" autocomplete="off" value="' + esc(v('nom', m ? m.nom : '')) + '">' +
      '<label for="eq-titre">Titre</label><input class="in" id="eq-titre" autocomplete="off" placeholder="Journaliste" value="' + esc(v('titre', m ? m.titre : '')) + '">' +
      '<label for="eq-tel">Téléphone (facultatif)</label><input class="in" id="eq-tel" type="tel" inputmode="tel" autocomplete="off" placeholder="+41 …" value="' + esc(v('tel', m ? (m.telephone || '') : '')) + '"><div class="set-s">Donné aux contacts d’interview seulement quand vous le demandez (« donne-lui notre numéro »). Vide : la Secrétaire vous le demandera.</div>' +
      '<div class="eq-2"><div><label for="eq-role">Rôle</label><select class="in" id="eq-role">' + opt('journaliste', 'Journaliste', role !== 'chef') + opt('chef', 'Rédacteur en chef', role === 'chef') + '</select></div>' +
      '<div><label for="eq-boite">Boîte d’envoi</label><select class="in" id="eq-boite">' + opt('', 'Aucune (pas d’envoi de mails)', !boite) + (L.boites || []).map(function (b) { return opt(b, b + '@ (posthumain.com)' + (prises[b] ? ' — déjà à ' + prises[b] : ''), boite === b, !!prises[b]); }).join('') + '</select></div></div>' +
      '<label for="eq-sig">Modèle de signature (français)</label><textarea class="in" id="eq-sig" rows="3" placeholder="Laisser vide : prénom nom, titre, Posthumain, posthumain.com">' + esc(v('sig', m ? m.signature : '')) + '</textarea>' +
      '<label for="eq-sigen">Modèle de signature (anglais)</label><textarea class="in" id="eq-sigen" rows="3" placeholder="Laisser vide : prénom nom, Journalist, Posthumain, posthumain.com">' + esc(v('sigen', m ? m.signature_en : '')) + '</textarea>' +
      '<div class="set-s">Signature de départ de ses mails ; la personne peut ensuite la personnaliser dans ses propres Paramètres.</div>' +
      '<label class="chk eq-chk"><input type="checkbox" id="eq-test"' + (test ? ' checked' : '') + '> 🧪 Compte de test <span class="set-s">badge TEST, aucun envoi de mails, hors totaux du Comptable</span></label>' +
      '<div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn go" data-act="eq-save" data-id="' + esc(m ? m.email : '') + '">' + (m ? '💾 Enregistrer' : '➕ Ajouter à l’équipe') + '</button><button class="btn small" data-act="eq-annuler">Annuler</button></div></div>';
  }
  var EQ_4E = 'Le plan n’a que 3 postes : ce membre aura accès au lab mais pas de bureau.';
  function eqEnregistrer(ancien) {
    var ms = (S.eqListe || {}).membres || [], cur = ms.filter(function (x) { return x.email === ancien; })[0];
    var tc = S.root.querySelector('#eq-test');
    var b = { action: 'equipe_enregistrer', ancien_email: ancien, email: val('eq-email').trim(), nom: val('eq-nom').trim(), titre: val('eq-titre').trim(), telephone: val('eq-tel').trim(), role: val('eq-role'), boite: val('eq-boite'), signature: val('eq-sig').trim(), signature_en: val('eq-sigen').trim(), test: !!(tc && tc.checked) };
    if (!/^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/i.test(b.email)) { toast('⚠️ Adresse e-mail invalide.', true); return; }
    if (b.nom.length < 3 || !/\s/.test(b.nom)) { toast('⚠️ Indiquez le prénom et le nom.', true); return; }
    var dejaPoste = cur && cur.actif && cur.role !== 'chef', quatrieme = b.role !== 'chef' && (!cur || cur.actif) && !dejaPoste && eqJournActifs(ancien) >= 3;
    var ck = S.clicking;
    var go = function () {
      S.clicking = ck;
      consApi(b).then(function (r) {
        if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'enregistrement impossible'), true); return; }
        toast(r.cree ? '👥 ' + b.nom + ' ajouté' + (b.role === 'chef' ? '' : 'e') + ' à l’équipe : connexion sur posthumain.com avec ' + b.email + '.' : '💾 ' + b.nom + ' : modifications enregistrées.');
        S.eqEdit = null; S.eqDraft = null; S.eqListe = null; S.consListe = null; paintPanel(); refresh(true);
      });
    };
    if (quatrieme) confirmer(EQ_4E + '\n\nEnregistrer quand même ?').then(function (ok) { if (ok) go(); }); else go();
  }
  function eqActif(email, actif) {
    var ms = (S.eqListe || {}).membres || [], m = ms.filter(function (x) { return x.email === email; })[0];
    if (!m) return;
    var ck = S.clicking;
    var txt = actif ? 'Réactiver ' + m.nom + ' ?\n\nIl ou elle retrouve l’accès au Writinglab' + (m.role !== 'chef' ? ' et son bureau sur le plan.' : '.') + (m.role !== 'chef' && eqJournActifs(email) >= 3 ? '\n\n' + EQ_4E : '')
      : 'Désactiver ' + m.nom + ' ?\n\nIl ou elle perd immédiatement l’accès au Writinglab et son bureau sur le plan. Rien n’est supprimé : son historique reste visible avec la mention « (inactif) », et vous pourrez la réactiver.';
    confirmer(txt).then(function (ok) {
      if (!ok) return; S.clicking = ck;
      consApi({ action: 'equipe_actif', email: email, actif: actif }).then(function (r) {
        if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; }
        toast(actif ? '▶️ ' + m.nom + ' réactivé' + (m.role === 'chef' ? '' : 'e') + '.' : '⏸️ ' + m.nom + ' désactivé' + (m.role === 'chef' ? '' : 'e') + ' : plus d’accès au lab.');
        S.eqListe = null; S.consListe = null; paintPanel(); refresh(true);
      });
    });
  }
  // Paramètres (rédacteur en chef) : engagements signés, statut de chaque journaliste, certificat imprimable, aperçu de l'écran.
  function chargerConsentements() {
    if (S.consLd) return; S.consLd = true;
    consApi({ action: 'liste' }).then(function (r) { S.consLd = false; S.consListe = r || { ok: false, why: 'réponse vide' }; if (S.panel === 'parametres') paintPanel(); });
  }
  function consSection() {
    var L = S.consListe;
    var h = '<div class="set"><div class="set-h"><div><b>🔏 Engagements de confidentialité</b><div class="set-s">Signés par chaque journaliste à sa première connexion (horodatage du serveur).</div></div></div>' +
      '<div class="row" style="gap:8px;margin:10px 0 4px;flex-wrap:wrap"><button class="btn small" data-act="cons-apercu">👁️ Voir l’écran comme une journaliste</button><button class="btn small" data-act="cons-recharger">↻ Actualiser</button></div>';
    if (!L) { chargerConsentements(); return h + '<p class="muted">Chargement…</p></div>'; }
    if (!L.ok) return h + '<p class="muted">⚠️ ' + esc(L.why || 'indisponible') + '</p></div>';
    var cs = L.consentements || [], vrais = cs.filter(function (c) { return !c.test; }), tests = cs.filter(function (c) { return c.test; });
    var ligne = function (c) {
      return '<div class="cs-row"><img class="cs-sigmini" alt="Signature de ' + esc(c.nom_saisi) + '" src="' + (/^data:image\/png;base64,/.test(c.signature_png) ? c.signature_png : '') + '"><div style="min-width:0"><b>' + esc(c.nom_saisi) + '</b>' + (c.test ? ' <span class="tag a">test</span>' : '') +
        '<div class="set-s">signé le ' + esc(consDate(c.signe_le)) + ' (heure de Zurich) · ' + esc(c.texte_version) + (c.texte_version !== L.version && !c.test ? ' <span class="tag a">ancienne version</span>' : '') + '</div></div>' +
        '<button class="btn small" data-act="cons-cert" data-id="' + esc(c.id) + '">⬇️ Télécharger le certificat</button></div>';
    };
    h += (L.journalistes || []).map(function (j) {
      var s = vrais.filter(function (c) { return c.journaliste_id === j.id; });
      return '<div class="cs-j"><div class="cs-jn">✍️ ' + esc(j.nom) + (j.test ? ' <span class="tag eq-test">TEST</span>' : '') + (j.actif === false ? ' <span class="tag">inactif</span>' : '') + (s.some(function (c) { return c.texte_version === L.version; }) ? ' <span class="tag g">✓ signé (' + esc(L.version) + ')</span>' : ' <span class="tag a">⏳ pas encore signé' + (s.length ? ' en ' + esc(L.version) : '') + '</span>') + '</div>' + s.map(ligne).join('') + '</div>';
    }).join('');
    if (tests.length) h += '<div class="cs-j"><div class="cs-jn">🧪 Signatures de test (aperçu)</div>' + tests.map(ligne).join('') + '<button class="btn small red" data-act="cons-suppr-test" style="margin-top:6px">🗑️ Supprimer les signatures de test</button></div>';
    return h + '<div class="set-s" style="margin-top:8px">Texte en vigueur : ' + esc(L.titre) + ' · empreinte SHA-256 ' + esc(String(L.hash).slice(0, 16)) + '…</div></div>';
  }
  // Certificat : page imprimable (Imprimer → PDF) avec le texte complet, les parties, la signature et les preuves techniques.
  function consCertificat(id) {
    var L = S.consListe || {}, c = (L.consentements || []).filter(function (x) { return String(x.id) === String(id); })[0];
    if (!c) { toast('Certificat introuvable : actualisez.', true); return; }
    var e = function (s) { return esc(s == null ? '' : s); };
    var lignes = [['Signataire (nom saisi)', c.nom_saisi], ['Compte', c.journaliste_id + (c.email ? ' · ' + c.email : '')], ['Signé le (horloge du serveur)', consDate(c.signe_le) + ' — heure de Zurich'], ['Horodatage serveur (UTC)', new Date(c.signe_le).toISOString()],
      ['Version du texte', c.texte_version], ['Empreinte SHA-256 du texte', c.texte_hash], ['Adresse IP', c.ip || '—'], ['Navigateur', c.user_agent || '—'], ['Fuseau et heure déclarés par le navigateur (indicatif)', (c.fuseau || '—') + ' · ' + (c.heure_locale || '—')], ['Identifiant de l’enregistrement', '#' + c.id]];
    var html = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Certificat — ' + e(c.nom_saisi) + ' — ' + e(c.texte_version) + '</title><style>' +
      'body{font:15px/1.55 Georgia,serif;color:#1f1a12;max-width:780px;margin:30px auto;padding:0 20px}h1{font:800 22px Inter,Arial,sans-serif;margin:0 0 4px}.k{font:700 11px Arial,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#6b604c}' +
      '.x{border:1px solid #d8cdb5;border-radius:8px;padding:14px 18px;background:#fbf8f1}.x h3{font:700 14px Arial,sans-serif;margin:14px 0 4px}table{width:100%;border-collapse:collapse;font:13px Arial,sans-serif;margin-top:14px}td{border-top:1px solid #e4dccb;padding:6px 8px;vertical-align:top;word-break:break-word}td:first-child{width:38%;color:#6b604c}' +
      '.sig{border:1px solid #d8cdb5;border-radius:8px;background:#fff;padding:8px;margin-top:8px;max-width:420px}.sig img{width:100%;display:block}.np{margin:18px 0}@media print{.np{display:none}body{margin:0}}</style></head><body>' +
      '<div class="np"><button onclick="print()">🖨️ Imprimer / enregistrer en PDF</button></div><div class="k">Posthumain · Writinglab · certificat de signature</div><h1>' + e(L.titre || c.texte_version) + '</h1>' +
      '<p><b>Parties :</b> ' + e(L.editeur || 'Trust Medias') + ', éditrice de Posthumain (posthumain.com), représentée par Jonathan Paiano ; et ' + e(c.nom_saisi) + (c.email ? ' (' + e(c.email) + ')' : '') + ', signataire.</p>' +
      (c.texte_version === L.version || c.texte_version === 'TEST-' + L.version ? '<div class="x">' + consTexteHTML(L.texte) + '</div>' : '<p><i>Texte signé : version ' + e(c.texte_version) + ' (empreinte ci-dessous).</i></p>') +
      '<h3 style="font:700 14px Arial,sans-serif;margin-top:18px">Signature</h3><div class="sig"><img alt="Signature" src="' + (/^data:image\/png;base64,/.test(c.signature_png) ? c.signature_png : '') + '"></div>' +
      '<table>' + lignes.map(function (l) { return '<tr><td>' + e(l[0]) + '</td><td>' + e(l[1]) + '</td></tr>'; }).join('') + '</table>' +
      '<p style="font:12px Arial,sans-serif;color:#6b604c;margin-top:14px">L’horodatage est celui du serveur de Posthumain (base de données Supabase), jamais celui du navigateur de la signataire. L’empreinte SHA-256 permet de vérifier que le texte signé est exactement celui reproduit ci-dessus.</p></body></html>';
    var u = URL.createObjectURL(new Blob([html], { type: 'text/html' })), a = document.createElement('a');
    a.href = u; a.download = 'Engagement-confidentialite-' + String(c.nom_saisi).replace(/[^\w-]+/g, '_') + '-' + c.texte_version + '.html'; document.body.appendChild(a); a.click(); a.remove();
    window.open(u, '_blank', 'noopener'); setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
  }
  // ---------- 📚 Base de connaissances (Paramètres, rédacteur en chef seul) — 23/10/2026 ----------
  // Un onglet par domaine déclaré au catalogue (« connaissances » de shared/wl-catalogue.json) : un poste ajouté plus tard avec
  // un nouveau domaine a son onglet tout seul. Fonction wl-kb (jeton Ghost et rôle chef vérifiés côté serveur).
  // UN SEUL onglet monté à la fois. Le composant vit hors du rendu par chaînes du panneau : paintPanel() le remet dans son
  // emplacement #wl-kb-slot (même nœud : la taille du champ, le curseur et le texte en cours restent) ; s'il n'y a plus
  // d'emplacement (autre panneau, fermeture), tout est démonté. Démonter un onglet : requêtes interrompues (AbortController),
  // écouteurs retirés, URL d'objet révoquées, DOM vidé, données oubliées. Seul un texte d'instructions NON enregistré est gardé
  // (KB.brouillons) pour ne pas perdre ce que vous tapiez.
  var KB_FN = 'https://jfmzhndapfmvdhphuwfm.supabase.co/functions/v1/wl-kb';
  var KB_TYPES = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', txt: 'text/plain', md: 'text/markdown' };
  var KB_TAILLE = 10 * 1024 * 1024, KB_INS_MAX = 60000;
  var KB = { racine: null, ec: [], vue: null, onglet: null, brouillons: {}, plie: { docs: false, sites: false, avance: true } };
  function kbDomaines() { return CAT.connaissances || []; }
  function kbDomaine(id) { return kbDomaines().filter(function (d) { return d.id === id; })[0] || null; }
  function kbPostes(id) { return (CAT.postes || []).filter(function (p) { return p.connaissances === id; }); }
  function kbEcoute(liste, el, type, fn) { el.addEventListener(type, fn); liste.push([el, type, fn]); }
  function kbRetirer(liste) { liste.forEach(function (x) { x[0].removeEventListener(x[1], x[2]); }); liste.length = 0; }
  function kbVivant(V) { return !!V && KB.vue === V && !!V.el; }
  function kbNb(n) { return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
  function kbDate(iso) { if (!iso) return ''; try { return new Date(iso).toLocaleString('fr-CH', { timeZone: 'Europe/Zurich', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
  function kbCourt(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  function kbSection() { return '<div class="set kb-set" id="wl-kb-slot"></div>'; }
  // Appelé par paintPanel après chaque rendu et par closePanel : remonte le composant dans son emplacement, sinon le démonte.
  function kbRattacher() {
    var slot = S.root && S.panel === 'parametres' ? S.root.querySelector('#wl-kb-slot') : null;
    if (!slot) { kbDemonterTout(); return; }
    if (!KB.racine) kbMonterRacine();
    if (KB.racine.parentNode !== slot) slot.appendChild(KB.racine);
  }
  function kbMonterRacine() {
    var r = document.createElement('div'), doms = kbDomaines();
    r.className = 'kb';
    r.innerHTML = '<div class="set-h"><div><b>📚 Base de connaissances</b><div class="set-s">Ce que chaque poste sait au moment d’agir : vos instructions (toujours données), plus les résumés de vos documents et de vos sites. Chaque domaine ne sert qu’à ses postes : les autres prompts restent courts.</div></div></div>' +
      '<div class="kb-tabs" role="tablist" aria-label="Domaines de connaissances">' + doms.map(function (d) { return '<button type="button" role="tab" class="kb-tab" data-kbt="' + esc(d.id) + '" aria-selected="false">' + esc(d.emoji + ' ' + d.nom) + '</button>'; }).join('') + '</div><div class="kb-corps"></div>';
    KB.racine = r;
    kbEcoute(KB.ec, r, 'click', function (e) { var b = e.target.closest && e.target.closest('[data-kbt]'); if (b && r.contains(b)) { e.preventDefault(); kbChoisirOnglet(b.getAttribute('data-kbt')); } });
    var dep = KB.onglet || LS.get('wl-kb-onglet');
    if (!kbDomaine(dep)) dep = doms[0] ? doms[0].id : null;
    if (dep) kbMonterOnglet(dep); else r.querySelector('.kb-corps').innerHTML = '<p class="muted">Aucun domaine de connaissances déclaré au catalogue.</p>';
  }
  function kbDemonterTout() {
    if (!KB.racine) return;
    kbDemonterOnglet(); kbRetirer(KB.ec);
    if (KB.racine.parentNode) KB.racine.parentNode.removeChild(KB.racine);
    KB.racine.innerHTML = ''; KB.racine = null;
  }
  function kbChoisirOnglet(id) {
    var V = KB.vue;
    if (!kbDomaine(id) || (V && V.dom === id)) return;
    var occupe = V && (V.file || V.envois.some(function (x) { return x.etat === 'envoi' || x.etat === 'attente'; }) || Object.keys(V.occ).length);
    if (!occupe) { kbMonterOnglet(id); return; }
    confirmer('Quitter cet onglet ?\n\nLe suivi de l’envoi ou de l’extraction en cours s’arrête ici (une extraction déjà lancée peut se terminer côté serveur ; un envoi interrompu est à refaire).').then(function (ok) { if (ok && KB.racine) kbMonterOnglet(id); });
  }
  function kbMonterOnglet(dom) {
    kbDemonterOnglet();
    var V = { dom: dom, el: document.createElement('div'), ac: new AbortController(), ec: [], urls: [], d: null, occ: {}, file: null, envois: [], edit: null };
    V.el.className = 'kb-vue'; V.el.setAttribute('role', 'tabpanel');
    KB.vue = V; KB.onglet = dom; LS.set('wl-kb-onglet', dom);
    kbEcoute(V.ec, V.el, 'click', function (e) { kbClic(V, e); });
    kbEcoute(V.ec, V.el, 'input', function (e) { if (e.target && e.target.id === 'wl-kb-ta') kbZone(V, 'ins-st'); });
    kbEcoute(V.ec, V.el, 'change', function (e) { if (e.target && e.target.getAttribute('data-kbi') === 'fichiers') { var fs = Array.prototype.slice.call(e.target.files || []); e.target.value = ''; kbEnvoyer(V, fs); } });
    kbEcoute(V.ec, V.el, 'keydown', function (e) {
      var k = e.target && e.target.getAttribute && e.target.getAttribute('data-kbi');
      if (e.key === 'Enter' && !e.isComposing && (k === 'url' || k === 'ap-q')) { e.preventDefault(); if (k === 'url') kbSiteAjouter(V); else kbApercu(V); }
    });
    Array.prototype.forEach.call(KB.racine.querySelectorAll('[data-kbt]'), function (b) { var on = b.getAttribute('data-kbt') === dom; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    KB.racine.querySelector('.kb-corps').appendChild(V.el);
    V.el.innerHTML = '<p class="muted">Chargement…</p>';
    kbCharger(V, true);
  }
  function kbDemonterOnglet() {
    var V = KB.vue; if (!V) return;
    var ta = V.el && V.el.querySelector('#wl-kb-ta');
    if (ta && V.d) { if (ta.value !== V.d.instructions.contenu) KB.brouillons[V.dom] = ta.value; else delete KB.brouillons[V.dom]; }
    if (KB_DICTEE.actif()) KB_DICTEE.arreter();
    KB.vue = null;
    try { V.ac.abort(); } catch (e) { /* déjà interrompu */ }
    if (V.file) V.file.arret = true;
    kbRetirer(V.ec);
    V.urls.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) { /* rien */ } }); V.urls.length = 0;
    if (V.el.parentNode) V.el.parentNode.removeChild(V.el);
    V.el.innerHTML = ''; V.el = null; V.d = null; V.envois = []; V.occ = {}; V.file = null; V.edit = null;
  }
  // Appel de wl-kb lié à l'onglet : interrompu au démontage (la réponse est alors ignorée).
  function kbApi(V, body) {
    return PHL.jeton().then(function (t) {
      body.token = t;
      return fetch(KB_FN, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: V.ac.signal }).then(function (r) {
        if (r.status === 401 && PHL.jetonPerime) PHL.jetonPerime();
        return r.json().catch(function () { return { ok: false, why: 'réponse illisible (' + r.status + ')' }; });
      });
    }).then(function (r) { return r || { ok: false, why: 'réponse vide' }; }, function (e) { return { ok: false, annule: V.ac.signal.aborted || !!(e && e.name === 'AbortError'), why: 'connexion perdue, réessayez' }; });
  }
  function kbCharger(V, premier) {
    return kbApi(V, { action: 'etat', domaine: V.dom }).then(function (r) {
      if (!kbVivant(V) || r.annule) return;
      if (!r.ok) {
        if (premier || !V.d) V.el.innerHTML = '<p class="muted">⚠️ ' + esc(r.why || 'indisponible') + '</p><button type="button" class="btn small" data-kb="recharger">↻ Réessayer</button>';
        else toast(r.why || 'Actualisation impossible.', true);
        return;
      }
      V.d = r;
      if (!V.el.querySelector('#wl-kb-ta')) kbPeindre(V); else ['budget', 'ins-st', 'global', 'docs', 'sites', 'avance'].forEach(function (z) { kbZone(V, z); });
    });
  }
  function kbPeindre(V) {
    var d = kbDomaine(V.dom) || {}, ps = kbPostes(V.dom), br = KB.brouillons[V.dom], txt = br != null ? br : V.d.instructions.contenu;
    V.el.innerHTML = '<div class="kb-aide set-s">' + esc(d.aide || '') + (ps.length ? ' <span class="kb-ps">Postes : ' + ps.map(function (p) { return esc(p.emoji + ' ' + p.nom); }).join(', ') + '</span>' : '') + '</div>' +
      '<div data-z="budget"></div>' +
      '<div class="kb-bloc"><div class="kb-t">📝 Instructions</div><div class="set-s">Règles, tarifs, ton, informations à respecter : donnés tels quels à chaque action des postes de ce domaine. Rien de confidentiel (ni mot de passe, ni donnée personnelle). ' + kbNb(KB_INS_MAX) + ' caractères au plus ; tirez le coin du champ pour l’agrandir.</div>' +
      '<textarea class="kb-ta" id="wl-kb-ta" spellcheck="true" maxlength="' + KB_INS_MAX + '" aria-label="Instructions ' + esc(d.nom || '') + '">' + esc(txt) + '</textarea>' +
      '<div class="kb-ar"><button type="button" class="btn go" data-kb="ins-save">💾 Enregistrer</button>' + (KB_DICTEE.dispo ? '<button type="button" class="btn small" data-kb="dicter">🎙️ Dicter</button>' : '') +
      '<button type="button" class="btn small" data-kb="ins-annuler">↺ Revenir à la version enregistrée</button><span class="set-s" data-z="ins-st"></span></div></div>' +
      '<div data-z="global"></div><div data-z="docs"></div><div data-z="sites"></div><div data-z="avance"></div>';
    ['budget', 'ins-st', 'global', 'docs', 'sites', 'avance'].forEach(function (z) { kbZone(V, z); });
  }
  function kbZone(V, z) {
    if (!kbVivant(V) || !V.d) return;
    var el = V.el.querySelector('[data-z="' + z + '"]'); if (!el) return;
    el.innerHTML = KB_ZONES[z](V);
  }
  function kbNbSec(V, id) { return (V.d.resumes || []).filter(function (r) { return r.source_id === id; }).length; }
  function kbTokSrc(V, id) { return (V.d.resumes || []).filter(function (r) { return r.source_id === id; }).reduce(function (a, r) { return a + (r.tokens || 0); }, 0); }
  function kbEtatSrc(V, s) {
    if (V.occ[s.id]) return '<span class="tag a">⏳ ' + esc(V.occ[s.id]) + '…</span>';
    if (s.statut === 'extrait') return '<span class="tag g">✓ extrait ' + esc(when(s.extrait_le)) + ' · ' + kbNbSec(V, s.id) + ' section(s)</span>' + (s.mode === 'site' && Array.isArray(s.pages_lues) ? '<span class="tag">' + s.pages_lues.length + ' page(s) lue(s)</span>' : '');
    if (s.statut === 'erreur') return '<span class="tag r" title="' + esc(s.erreur || '') + '">⚠️ ' + esc(kbCourt(s.erreur || 'échec de l’extraction', 110)) + '</span>';
    if (s.statut === 'extraction') return '<span class="tag a">⏳ extraction en cours (ou interrompue)</span>';
    if (s.statut === 'envoi') return '<span class="tag a">envoi inachevé : supprimez et renvoyez</span>';
    return '<span class="tag">non extrait</span>';
  }
  function kbDis(V, s) { return V.occ[s.id] || V.file ? ' disabled' : ''; }
  function kbPlie(id, titre, compte) { return '<button type="button" class="kb-tg" data-kb="plier" data-id="' + id + '" aria-expanded="' + (KB.plie[id] ? 'false' : 'true') + '"><span class="kb-ch">' + (KB.plie[id] ? '▸' : '▾') + '</span>' + titre + (compte ? ' <span class="set-s">' + compte + '</span>' : '') + '</button>'; }
  var KB_ZONES = {
    budget: function (V) {
      var b = V.d.budget || 3000, ti = V.d.tokens_instructions || 0, tr = V.d.tokens_resumes || 0, pc = Math.min(100, Math.round(tr / b * 100));
      return '<div class="kb-budget"><span>📝 Instructions ≈ ' + kbNb(ti) + ' jetons <i>toujours données</i></span><span>🧾 Résumés ≈ ' + kbNb(tr) + ' / ' + kbNb(b) + ' jetons <i>' +
        (tr > b ? 'au-delà du budget : pour chaque demande, seuls les passages les plus pertinents (recherche plein texte)' : 'donnés en entier') + '</i></span></div>' +
        '<div class="kb-jauge' + (tr > b ? ' plein' : '') + '" title="Résumés : ' + pc + ' % du budget"><i style="width:' + Math.max(pc, tr ? 2 : 0) + '%"></i></div>';
    },
    'ins-st': function (V) {
      var ta = V.el.querySelector('#wl-kb-ta'), I = V.d.instructions || {}, v = ta ? ta.value : I.contenu, mod = v !== I.contenu;
      var qui = I.maj_par === 'pré-remplissage (fiches GitHub)' ? 'pré-rempli depuis les fiches de connaissances' : (I.maj_par ? 'par ' + I.maj_par : '');
      return (mod ? '<b class="kb-mod">● Modifications non enregistrées</b> · ' : (I.updated_at ? 'Enregistré ' + esc(when(I.updated_at)) + (qui ? ' · ' + esc(qui) : '') + ' · ' : 'Vide · ')) + kbNb(String(v || '').length) + ' car.';
    },
    global: function (V) {
      var F = V.file, h = '<div class="kb-row kb-glob"><button type="button" class="btn small" data-kb="lot" data-id="doc"' + (F ? ' disabled' : '') + '>⚡ Extraire tous les documents</button><button type="button" class="btn small" data-kb="lot" data-id="site"' + (F ? ' disabled' : '') + '>⚡ Extraire tous les sites</button><button type="button" class="btn small go" data-kb="lot" data-id="tout"' + (F ? ' disabled' : '') + '>⚡ Tout extraire</button></div>';
      if (F) h += '<div class="kb-prog" role="status">⏳ Extraction ' + Math.min(F.i + 1, F.liste.length) + ' / ' + F.liste.length + ' : « ' + esc(kbCourt((F.liste[F.i] || {}).nom, 60)) + ' » · ' + F.ok + ' faite(s)' + (F.ko ? ', ' + F.ko + ' en échec' : '') + (F.arret ? ' · arrêt après celle-ci' : ' <button type="button" class="btn small" data-kb="lot-stop">⏹️ Arrêter après celle-ci</button>') + '</div>';
      return h + '<div class="set-s">« Tous » = les sources pas encore extraites ou en échec, une à la fois. Pour relire une source déjà extraite : 🔄 Ré-extraire.</div>';
    },
    docs: function (V) {
      var L = (V.d.sources || []).filter(function (s) { return s.type === 'doc'; }), nx = L.filter(function (s) { return s.statut !== 'extrait'; }).length;
      var h = '<div class="kb-bloc">' + kbPlie('docs', '📄 Documents', L.length ? L.length + ' · ' + (nx ? nx + ' non extrait(s)' : 'tous extraits') : 'aucun');
      if (KB.plie.docs) return h + '</div>';
      h += '<div class="set-s">PDF, Word (.docx), texte (.txt) ou Markdown (.md), plusieurs à la fois · 10 Mo au plus par fichier · PDF de 100 pages au plus · un texte est lu jusqu’à 150 000 caractères. Rangés dans un stockage privé ; supprimer un document efface aussi son résumé.</div>' +
        '<div class="kb-row"><label class="btn small go kb-file">➕ Ajouter des documents<input type="file" multiple data-kbi="fichiers" accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown"></label></div>';
      if (V.envois.length) h += '<div class="kb-envois">' + V.envois.map(function (x) { return '<div class="set-s">' + ({ attente: '⏳ en attente', envoi: '⏫ envoi…', ok: '✓ envoyé', erreur: '⚠️ ' + esc(x.why || 'échec') })[x.etat] + ' · ' + esc(x.nom) + '</div>'; }).join('') + '</div>';
      if (!L.length) return h + '<p class="muted">Aucun document pour ce domaine.</p></div>';
      return h + L.map(function (s) {
        var fini = s.statut === 'extrait';
        return '<div class="kb-src"><div class="kb-n"><b title="' + esc(s.nom) + '">📄 ' + esc(s.nom) + '</b><span class="set-s">' + (s.taille ? taille(s.taille) + ' · ' : '') + 'ajouté ' + esc(when(s.created_at)) + '</span></div>' +
          '<div class="kb-b">' + (s.statut === 'envoi' ? '' : '<button type="button" class="btn small' + (fini ? '' : ' go') + '" data-kb="extraire" data-id="' + esc(s.id) + '"' + kbDis(V, s) + '>' + (fini ? '🔄 Ré-extraire' : '⚡ Extraire') + '</button>') +
          '<button type="button" class="btn small red" data-kb="supprimer" data-id="' + esc(s.id) + '"' + kbDis(V, s) + ' title="Supprimer le document et son résumé">🗑️</button></div><div class="kb-e">' + kbEtatSrc(V, s) + '</div></div>';
      }).join('') + '</div>';
    },
    sites: function (V) {
      var L = (V.d.sources || []).filter(function (s) { return s.type === 'site'; }), nx = L.filter(function (s) { return s.statut !== 'extrait'; }).length;
      var h = '<div class="kb-bloc">' + kbPlie('sites', '🌐 Sites web', L.length ? L.length + ' · ' + (nx ? nx + ' non extrait(s)' : 'tous extraits') : 'aucun');
      if (KB.plie.sites) return h + '</div>';
      h += '<div class="set-s">Une page seule, ou le site exploré jusqu’à 5 pages du même domaine (les plus utiles : tarifs, offres, à propos…). Le robots.txt du site est respecté, avec une pause entre deux pages ; une page construite en JavaScript peut sortir vide.</div>' +
        '<div class="kb-row"><input class="in" type="url" inputmode="url" data-kbi="url" placeholder="https://exemple.ch/tarifs" aria-label="Adresse du site"><button type="button" class="btn small go" data-kb="site-ajouter">➕ Ajouter</button></div>';
      if (!L.length) return h + '<p class="muted">Aucun site pour ce domaine.</p></div>';
      return h + L.map(function (s) {
        return '<div class="kb-src"><div class="kb-n"><b title="' + esc(s.url) + '">🌐 ' + esc(s.nom || s.url) + '</b><span class="set-s"><a href="' + PHL.url(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(kbCourt(s.url, 70)) + '</a></span></div>' +
          '<div class="kb-b"><button type="button" class="btn small" data-kb="extraire" data-id="' + esc(s.id) + '" data-mode="page"' + kbDis(V, s) + '>📄 Extraire cette page</button><button type="button" class="btn small" data-kb="extraire" data-id="' + esc(s.id) + '" data-mode="site"' + kbDis(V, s) + '>🧭 Explorer le site (5 pages max)</button>' +
          '<button type="button" class="btn small red" data-kb="supprimer" data-id="' + esc(s.id) + '"' + kbDis(V, s) + ' title="Supprimer le site et son résumé">🗑️</button></div><div class="kb-e">' + kbEtatSrc(V, s) + '</div></div>';
      }).join('') + '</div>';
    },
    avance: function (V) {
      var R = V.d.resumes || [], tok = R.reduce(function (a, r) { return a + (r.tokens || 0); }, 0);
      var h = '<div class="kb-bloc kb-av">' + kbPlie('avance', '🧠 Mémoire des pièces jointes <span class="tag">avancé</span>', R.length ? R.length + ' section(s) · ≈ ' + kbNb(tok) + ' jetons' : 'vide');
      if (KB.plie.avance) return h + '</div>';
      h += '<div class="set-s">Ce que les extractions ont retenu, source par source, avec la date et la taille lue. Corrigez une section à la main (elle garde sa source et n’est remplacée que si vous ré-extrayez) ou ré-extrayez la source.</div>';
      var srcs = (V.d.sources || []).filter(function (s) { return kbNbSec(V, s.id) || s.statut === 'extrait'; });
      if (!srcs.length) h += '<p class="muted">Rien d’extrait pour l’instant.</p>';
      h += srcs.map(function (s) {
        var lu = s.type === 'doc' && /\.pdf$/i.test(s.nom) ? 'PDF lu en entier (' + taille(s.caracteres || s.taille || 0) + ')' : kbNb(s.caracteres) + ' caractères lus';
        var pages = Array.isArray(s.pages_lues) ? s.pages_lues : [];
        return '<div class="kb-mem"><div class="kb-mh"><b>' + (s.type === 'site' ? '🌐 ' : '📄 ') + esc(kbCourt(s.nom || s.url, 80)) + '</b><span class="set-s">' + (s.extrait_le ? 'extrait le ' + esc(kbDate(s.extrait_le)) + ' · ' : '') + lu + ' · ≈ ' + kbNb(kbTokSrc(V, s.id)) + ' jetons</span>' +
          '<button type="button" class="btn small" data-kb="extraire" data-id="' + esc(s.id) + '"' + (s.type === 'site' ? ' data-mode="' + (s.mode === 'site' ? 'site' : 'page') + '"' : '') + kbDis(V, s) + '>🔄 Ré-extraire</button></div>' +
          (pages.length > 1 || (pages.length === 1 && s.mode === 'site') ? '<ul class="kb-pages">' + pages.map(function (p) { return '<li>' + esc(kbCourt(p.titre || p.url, 90)) + ' — <a href="' + PHL.url(p.url) + '" target="_blank" rel="noopener noreferrer">' + esc(kbCourt(p.url, 60)) + '</a></li>'; }).join('') + '</ul>' : '') +
          R.filter(function (r) { return r.source_id === s.id; }).map(function (r) {
            if (V.edit === r.id) return '<div class="kb-sec"><input class="in" data-kbi="ed-titre" value="' + esc(r.titre || '') + '" aria-label="Titre de la section" maxlength="200">' +
              '<textarea class="in" data-kbi="ed-contenu" rows="6" aria-label="Contenu de la section" maxlength="4000">' + esc(r.contenu || '') + '</textarea>' +
              '<div class="kb-ar"><button type="button" class="btn small go" data-kb="corriger-ok" data-id="' + r.id + '">💾 Enregistrer</button><button type="button" class="btn small" data-kb="corriger" data-id="">Annuler</button></div></div>';
            return '<div class="kb-sec"><div><b>' + esc(r.titre || '(sans titre)') + '</b> <span class="tag">≈ ' + kbNb(r.tokens) + ' jetons</span>' + (r.modifie_main ? '<span class="tag a">corrigé à la main</span>' : '') + '</div><div class="kb-sc">' + esc(r.contenu || '') + '</div>' +
              '<button type="button" class="btn small" data-kb="corriger" data-id="' + r.id + '">✏️ Corriger</button></div>';
          }).join('') + '</div>';
      }).join('');
      return h + '<div class="kb-mem"><b>👁️ Ce que reçoit un poste</b><div class="set-s">Tapez une demande type : vous voyez exactement le texte ajouté au prompt (instructions + résumés, ou sélection si le budget est dépassé).</div>' +
        '<div class="kb-row"><input class="in" data-kbi="ap-q" placeholder="ex. tarif d’un article sponsorisé" aria-label="Demande type"><button type="button" class="btn small" data-kb="apercu">👁️ Voir</button><button type="button" class="btn small" data-kb="exporter">⬇️ Exporter la mémoire (.txt)</button></div><pre class="kb-pre" data-kbo="apercu"></pre></div></div>';
    }
  };
  function kbClic(V, e) {
    var b = e.target.closest && e.target.closest('[data-kb]'); if (!b || !V.el || !V.el.contains(b)) return;
    e.preventDefault(); if (b.disabled) return;
    var a = b.getAttribute('data-kb'), id = b.getAttribute('data-id') || '';
    if (a === 'recharger') { V.el.innerHTML = '<p class="muted">Chargement…</p>'; kbCharger(V, true); return; }
    if (!V.d) return;
    if (a === 'plier') { KB.plie[id] = !KB.plie[id]; kbZone(V, id === 'avance' ? 'avance' : id); return; }
    if (a === 'ins-save') { kbInsEnregistrer(V, b); return; }
    if (a === 'ins-annuler') { var ta = V.el.querySelector('#wl-kb-ta'); if (ta && ta.value !== V.d.instructions.contenu) confirmer('Abandonner vos modifications ?\n\nLe champ revient au texte enregistré.').then(function (ok) { if (!ok || !kbVivant(V)) return; ta.value = V.d.instructions.contenu; delete KB.brouillons[V.dom]; kbZone(V, 'ins-st'); }); return; }
    if (a === 'dicter') { if (KB_DICTEE.actif()) KB_DICTEE.arreter(); else KB_DICTEE.demarrer(); return; }
    if (a === 'extraire') { var s1 = kbSrc(V, id); if (!s1) return; kbExtraire1(V, s1, b.getAttribute('data-mode') || (s1.type === 'site' ? 'page' : '')).then(function (r) { if (!kbVivant(V)) return; if (r.ok) toast('✓ « ' + kbCourt(s1.nom || s1.url, 50) + ' » : ' + r.sections + ' section(s) résumée(s).'); else if (!r.annule) toast('Extraction impossible : ' + (r.why || 'erreur'), true); kbCharger(V); }); return; }
    if (a === 'supprimer') { kbSupprimer(V, id); return; }
    if (a === 'site-ajouter') { kbSiteAjouter(V); return; }
    if (a === 'lot') { kbLot(V, id); return; }
    if (a === 'lot-stop') { if (V.file) { V.file.arret = true; kbZone(V, 'global'); } return; }
    if (a === 'corriger') { V.edit = id ? Number(id) : null; kbZone(V, 'avance'); return; }
    if (a === 'corriger-ok') { kbCorriger(V, Number(id), b); return; }
    if (a === 'apercu') { kbApercu(V, b); return; }
    if (a === 'exporter') { kbExporter(V); return; }
  }
  function kbSrc(V, id) { return (V.d.sources || []).filter(function (s) { return s.id === id; })[0] || null; }
  function kbOcc(b, on) { if (b) { b.classList.toggle('ld', on); b.disabled = on; } }
  function kbInsEnregistrer(V, b) {
    var ta = V.el.querySelector('#wl-kb-ta'); if (!ta) return;
    var v = ta.value.replace(/\s+$/, '');
    if (v.length > KB_INS_MAX) { toast('Instructions trop longues : ' + kbNb(KB_INS_MAX) + ' caractères au plus.', true); return; }
    kbOcc(b, true);
    kbApi(V, { action: 'instructions', domaine: V.dom, contenu: v }).then(function (r) {
      if (!kbVivant(V) || r.annule) return; kbOcc(b, false);
      if (!r.ok) { toast(r.why || 'Enregistrement impossible.', true); return; }
      V.d.instructions = { contenu: v, updated_at: new Date().toISOString(), maj_par: D().me.nom || D().me.id };
      V.d.tokens_instructions = r.tokens || 0; delete KB.brouillons[V.dom];
      if (ta.value !== v && document.activeElement !== ta) ta.value = v;
      kbZone(V, 'ins-st'); kbZone(V, 'budget');
      toast('📚 Instructions enregistrées : les postes les reçoivent dès leur prochaine action (au plus 1 minute).');
    });
  }
  // Une extraction (document, page ou site) ; met à jour la ligne pendant le travail. Résout { ok, sections } ou { ok:false, why }.
  function kbExtraire1(V, s, mode) {
    V.occ[s.id] = s.type === 'site' ? (mode === 'site' ? 'exploration du site (jusqu’à 5 pages)' : 'lecture de la page') : 'extraction';
    kbZone(V, s.type === 'site' ? 'sites' : 'docs'); kbZone(V, 'avance');
    var body = { action: 'extraire', source_id: s.id }; if (s.type === 'site') body.mode = mode === 'site' ? 'site' : 'page';
    return kbApi(V, body).then(function (r) {
      if (!kbVivant(V)) return { ok: false, annule: true };
      delete V.occ[s.id];
      if (r.ok) { s.statut = 'extrait'; s.erreur = null; s.extrait_le = new Date().toISOString(); if (s.type === 'site') s.mode = body.mode; }
      else if (!r.annule) { s.statut = 'erreur'; s.erreur = r.why || 'erreur'; }
      kbZone(V, s.type === 'site' ? 'sites' : 'docs'); kbZone(V, 'avance');
      return r;
    });
  }
  function kbLot(V, quoi) {
    if (V.file) return;
    var L = (V.d.sources || []).filter(function (s) { return (quoi === 'tout' || s.type === quoi) && s.statut !== 'envoi' && s.statut !== 'extrait' && !V.occ[s.id]; });
    if (!L.length) { toast((quoi === 'site' ? 'Aucun site' : quoi === 'doc' ? 'Aucun document' : 'Aucune source') + ' à extraire : tout est déjà extrait (🔄 Ré-extraire pour relire une source).'); return; }
    V.file = { liste: L.map(function (s) { return { id: s.id, nom: s.nom || s.url }; }), i: 0, ok: 0, ko: 0, arret: false };
    ['global', 'docs', 'sites'].forEach(function (z) { kbZone(V, z); });
    var suivant = function () {
      if (!kbVivant(V)) return;
      var F = V.file;
      if (F.arret || F.i >= F.liste.length) {
        V.file = null; toast('⚡ Extraction terminée : ' + F.ok + ' réussie(s)' + (F.ko ? ', ' + F.ko + ' en échec (voir le message sur la ligne)' : '') + (F.arret && F.i < F.liste.length ? ', ' + (F.liste.length - F.i) + ' non traitée(s)' : '') + '.', F.ko > 0);
        kbCharger(V); return;
      }
      kbZone(V, 'global');
      var s = kbSrc(V, F.liste[F.i].id);
      if (!s) { F.i++; suivant(); return; }
      kbExtraire1(V, s, s.type === 'site' ? (s.mode === 'site' ? 'site' : 'page') : '').then(function (r) { if (!kbVivant(V) || r.annule) return; if (r.ok) F.ok++; else F.ko++; F.i++; suivant(); });
    };
    suivant();
  }
  function kbSupprimer(V, id) {
    var s = kbSrc(V, id); if (!s) return;
    confirmer('Supprimer « ' + kbCourt(s.nom || s.url, 70) + ' » ?\n\n' + (s.type === 'doc' ? 'Le fichier et son résumé sont effacés' : 'Le site et son résumé sont effacés') + ' de la base de connaissances : les postes ne s’en serviront plus.').then(function (ok) {
      if (!ok || !kbVivant(V)) return;
      V.occ[id] = 'suppression'; kbZone(V, s.type === 'site' ? 'sites' : 'docs');
      kbApi(V, { action: 'supprimer', source_id: id }).then(function (r) {
        if (!kbVivant(V) || r.annule) return; delete V.occ[id];
        if (!r.ok) { toast(r.why || 'Suppression impossible.', true); kbZone(V, s.type === 'site' ? 'sites' : 'docs'); return; }
        toast('🗑️ Supprimé, avec son résumé.'); kbCharger(V);
      });
    });
  }
  function kbSiteAjouter(V) {
    var inp = V.el.querySelector('[data-kbi="url"]'), u = inp ? inp.value.trim() : '';
    if (!u) { toast('Collez l’adresse du site (https://…).', true); return; }
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    var b = V.el.querySelector('[data-kb="site-ajouter"]'); kbOcc(b, true);
    kbApi(V, { action: 'site_ajouter', domaine: V.dom, url: u }).then(function (r) {
      if (!kbVivant(V) || r.annule) return; kbOcc(b, false);
      if (!r.ok) { toast(r.why || 'Adresse refusée.', true); return; }
      if (inp) inp.value = '';
      toast('🌐 Site ajouté : choisissez « Extraire cette page » ou « Explorer le site ».'); kbCharger(V);
    });
  }
  // Envoi direct au stockage privé (URL signée à usage unique), un fichier après l'autre, puis confirmation au serveur.
  function kbEnvoyer(V, fs) {
    var refus = [];
    fs = fs.filter(function (f) {
      var ext = String(f.name || '').toLowerCase().split('.').pop();
      if (!KB_TYPES[ext]) { refus.push(f.name + ' (format non pris en charge)'); return false; }
      if (!f.size) { refus.push(f.name + ' (vide)'); return false; }
      if (f.size > KB_TAILLE) { refus.push(f.name + ' (plus de 10 Mo)'); return false; }
      return true;
    });
    if (refus.length) toast('Non ajouté : ' + refus.join(', ') + '. Formats : PDF, DOCX, TXT, MD ; 10 Mo au plus.', true);
    if (!fs.length) return;
    KB.plie.docs = false;
    V.envois = V.envois.filter(function (x) { return x.etat !== 'ok' && x.etat !== 'erreur'; });
    var E = fs.map(function (f) { var x = { nom: f.name, etat: 'attente' }; V.envois.push(x); return x; });
    kbZone(V, 'docs');
    var un = function (k) {
      if (!kbVivant(V)) return;
      if (k >= fs.length) { var ko = E.filter(function (x) { return x.etat === 'erreur'; }).length; V.envois = V.envois.filter(function (x) { return x.etat === 'erreur'; }); toast(ko ? ko + ' envoi(s) en échec : voir la liste.' : '📄 ' + fs.length + ' document(s) ajouté(s) : « Extraire » pour les résumer.', ko > 0); kbCharger(V); return; }
      var f = fs[k], x = E[k], ext = String(f.name).toLowerCase().split('.').pop(), sid = null;
      x.etat = 'envoi'; kbZone(V, 'docs');
      kbApi(V, { action: 'doc_preparer', domaine: V.dom, nom: f.name, mime: KB_TYPES[ext], taille: f.size }).then(function (r) {
        if (!r.ok) throw new Error(r.annule ? 'interrompu' : (r.why || 'refusé'));
        sid = r.source_id;
        return fetch(r.url, { method: 'PUT', headers: { 'Content-Type': r.mime || KB_TYPES[ext], 'x-upsert': 'false' }, body: f, signal: V.ac.signal }).then(function (p) {
          if (!p.ok) throw new Error('le stockage a refusé le fichier (' + p.status + ')');
          return kbApi(V, { action: 'doc_confirme', source_id: sid });
        }).then(function (c) { if (!c.ok) throw new Error(c.why || 'fichier non confirmé'); sid = null; });
      }).then(function () { x.etat = 'ok'; }, function (err) {
        x.etat = 'erreur'; x.why = err && err.name === 'AbortError' ? 'interrompu' : String((err && err.message) || err);
        if (sid && kbVivant(V)) kbApi(V, { action: 'supprimer', source_id: sid }); // pas de ligne orpheline « envoi inachevé »
      }).then(function () { if (kbVivant(V)) { kbZone(V, 'docs'); un(k + 1); } });
    };
    un(0);
  }
  function kbCorriger(V, id, b) {
    var t = V.el.querySelector('[data-kbi="ed-titre"]'), c = V.el.querySelector('[data-kbi="ed-contenu"]');
    var titre = t ? t.value.trim() : '', contenu = c ? c.value.trim() : '';
    if (!contenu) { toast('La section ne peut pas être vide (supprimez la source si elle ne sert plus).', true); return; }
    kbOcc(b, true);
    kbApi(V, { action: 'resume_modifier', id: id, titre: titre, contenu: contenu }).then(function (r) {
      if (!kbVivant(V) || r.annule) return; kbOcc(b, false);
      if (!r.ok) { toast(r.why || 'Correction impossible.', true); return; }
      V.edit = null; toast('✏️ Section corrigée.'); kbCharger(V);
    });
  }
  function kbApercu(V, b) {
    var q = V.el.querySelector('[data-kbi="ap-q"]'), out = V.el.querySelector('[data-kbo="apercu"]');
    b = b || V.el.querySelector('[data-kb="apercu"]'); kbOcc(b, true);
    kbApi(V, { action: 'apercu', domaine: V.dom, requete: q ? q.value.trim() : '' }).then(function (r) {
      if (!kbVivant(V) || r.annule) return; kbOcc(b, false);
      out = V.el.querySelector('[data-kbo="apercu"]'); if (!out) return;
      if (!r.ok) { toast(r.why || 'Aperçu impossible.', true); return; }
      // le texte ne vit que dans le DOM de l'onglet (vidé au démontage)
      out.textContent = r.texte ? '≈ ' + r.tokens + ' jetons' + (r.selection ? ' · sélection par pertinence (budget dépassé)' : '') + '\n\n' + r.texte : '(rien : ce domaine est vide, le poste agit sans base de connaissances)';
    });
  }
  function kbExporter(V) {
    var d = kbDomaine(V.dom) || {}, R = V.d.resumes || [], lignes = ['Base de connaissances Posthumain — ' + (d.nom || V.dom), 'Exportée le ' + kbDate(new Date().toISOString()), '', '=== INSTRUCTIONS ===', V.d.instructions.contenu || '(vides)'];
    (V.d.sources || []).forEach(function (s) {
      var rs = R.filter(function (r) { return r.source_id === s.id; }); if (!rs.length) return;
      lignes.push('', '=== ' + (s.type === 'site' ? 'SITE ' + s.url : 'DOCUMENT ' + s.nom) + (s.extrait_le ? ' (extrait le ' + kbDate(s.extrait_le) + ')' : '') + ' ===');
      rs.forEach(function (r) { lignes.push('• ' + (r.titre ? r.titre + ' : ' : '') + r.contenu); });
    });
    var u = URL.createObjectURL(new Blob([lignes.join('\n')], { type: 'text/plain;charset=utf-8' })), a = document.createElement('a');
    V.urls.push(u);
    a.href = u; a.download = 'connaissances-' + V.dom + '-' + new Date().toISOString().slice(0, 10) + '.txt'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { var i = V.urls.indexOf(u); if (i >= 0) { V.urls.splice(i, 1); URL.revokeObjectURL(u); } }, 30000);
  }
  // Dictée dans le champ des Instructions (même moteur et mêmes réglages que l'Interphone : langue, mise en forme).
  var KB_DICTEE = !PHL.dictee ? { dispo: false, demarrer: function () {}, arreter: function () {}, actif: function () { return false; } } : PHL.dictee({
    champ: function () { return KB.vue && KB.vue.el ? KB.vue.el.querySelector('#wl-kb-ta') : null; },
    lang: function () { return LS.get('wl-dictee-lang') || 'fr-FR'; },
    brouillon: function () { if (KB.vue) kbZone(KB.vue, 'ins-st'); },
    etat: function (on) { var b = KB.vue && KB.vue.el && KB.vue.el.querySelector('[data-kb="dicter"]'); if (b) { b.classList.toggle('on', on); b.textContent = on ? '⏹️ Arrêter' : '🎙️ Dicter'; } },
    verrou: function (on) { var t = KB.vue && KB.vue.el && KB.vue.el.querySelector('#wl-kb-ta'); if (t) { t.disabled = on; t.classList.toggle('wl-mef', on); } },
    toast: function (t, bad) { toast(t, bad); },
    formaterActif: function () { return LS.get('wl-mef') !== '0'; },
    miseEnForme: function (dit) { return pushApi({ action: 'dictee', texte: dit }).then(function (r) { return r && r.ok ? r.texte : ''; }); }
  });
  // ================= ✉️ Mails marketing (bureau Marketing, rédacteur en chef) =================
  // 27/10/2026 (Jonathan : « l'éditeur est horrible, pas intuitif, tout en vrac ») : refait en STUDIO plein écran.
  //   · le panneau Marketing ne montre plus que des cartes (un mail = une carte : état, délai, « ✏️ Modifier ») ;
  //   · le studio : à gauche le mail tel qu'il se lit (objet, puis le texte directement éditable sur une feuille blanche,
  //     gras / italique / lien, boutons, intertitres, listes, séparateurs ; Entrée = nouveau paragraphe, Maj+Entrée = retour
  //     à la ligne), à droite l'APERÇU EXACT de Ghost, rafraîchi tout seul ~1 s après chaque modification (mobile / ordinateur).
  //     Sur téléphone, onglets « ✏️ Écrire · 👁️ Aperçu · ✨ Julien · ⚙️ Envoi · 🕘 Versions ».
  //   · rien n'est enregistré ni envoyé sans clic : « 💾 Enregistrer » (confirmation), « 📨 Test » (confirmation) ; un brouillon
  //     non enregistré est gardé tant que la page reste ouverte (« ● Non enregistré », « ↺ Annuler mes modifications »).
  // Serveur inchangé : fonction wl-mails (etat · apercu · enregistrer · reglages · suggerer · test · restaurer), mêmes blocs
  // { t: p|h|ul|ol|bouton|hr|raw } et même mise en forme **gras**, *italique*, [texte](lien) que le module lexique.ts.
  // Les types viennent de shared/wl-mails.json (copie WL_MAILS) : un nouveau type d'une source déjà gérée apparaît sans code.
  var ML_FN = 'https://jfmzhndapfmvdhphuwfm.supabase.co/functions/v1/wl-mails';
  var ML = { bg: null, ec: [], ac: null, type: null, etat: {}, brouillon: {}, sugg: null, ap: {}, apSeq: 0, apT: null, versions: null, consigne: {}, email: '', onglet: 'ecrire', ecran: 'mobile', vueSugg: false, focus: -1, lien: null, charge: {} };
  function mlTypes() { return (WL_MAILS && WL_MAILS.types) || []; }
  function mlType(id) { return mlTypes().filter(function (t) { return t.id === id; })[0] || null; }
  function mlReg(k) { return (WL_MAILS && WL_MAILS.reglages && WL_MAILS.reglages[k]) || null; }
  function mlTxt(s, v) { return String(s || '').replace('{n}', v).replace('{v}', v); }
  function mlApi(body) {
    if (!ML.ac) ML.ac = new AbortController();
    var sig = ML.ac.signal;
    return PHL.jeton().then(function (t) {
      body.token = t;
      if (!ML.email && t) { try { ML.email = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub || ''; } catch (e) { /* rien */ } }
      return fetch(ML_FN, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: sig }).then(function (r) {
        if (r.status === 401 && PHL.jetonPerime) PHL.jetonPerime();
        return r.json().catch(function () { return { ok: false, why: 'réponse illisible (' + r.status + ')' }; });
      });
    }).then(function (r) { return r; }, function (e) { return { ok: false, why: e && e.name === 'AbortError' ? 'interrompu' : 'connexion perdue, réessayez', abort: !!(e && e.name === 'AbortError') }; });
  }
  function mlErreur(why) {
    var w = String(why || '');
    if (/GHOST_STAFF_API_KEY/.test(w)) return '<div class="mls-al">🔑 <b>Il manque le jeton de personnel Ghost dans Supabase.</b><br>Ghost réserve les automations (mails de bienvenue) et les aperçus de mails à un jeton de personnel : Ghost Admin → votre profil → <b>Staff access token</b> → copier ; puis Supabase PosthumanOS → Edge Functions → Secrets → nouveau secret <b>GHOST_STAFF_API_KEY</b>.</div>';
    return '<div class="mls-al">⚠️ ' + esc(w || 'erreur inconnue') + '</div>';
  }

  // ---------- panneau Marketing : une carte par mail ----------
  function mlSection() {
    var ts = mlTypes();
    if (!ts.length) return '<div class="set ml"><b>✉️ Mails marketing</b><p class="muted">Aucun type de mail déclaré (shared/wl-mails.json).</p></div>';
    return '<div class="set ml" id="wl-ml-slot"><div class="set-h"><div><b>✉️ Mails marketing</b><div class="set-s">Les mails automatiques de Posthumain. Touchez un mail pour l’ouvrir dans l’éditeur, avec l’aperçu exact à côté.</div></div></div>' +
      '<div class="mlc-l">' + ts.map(function (t) {
        var E = ML.etat[t.id], R = (E && E.reglages) || null, st = '';
        if (R) {
          st = R.actif === false ? '<span class="mlc-off">⏸️ désactivé</span>' : '<span class="mlc-on">✅ activé</span>';
          if (R.jours != null) st += ' · ' + R.jours + ' jour' + (Number(R.jours) > 1 ? 's' : '') + ' après l’inscription';
          if (R.jour != null) { var dj = mlReg('jour'), fq = mlReg('frequence'); var lj = dj ? ((dj.valeurs || []).filter(function (x) { return String(x[0]) === String(R.jour); })[0] || [0, ''])[1] : ''; var lf = fq ? ((fq.valeurs || []).filter(function (x) { return String(x[0]) === String(R.frequence); })[0] || [0, ''])[1] : ''; st += ' · ' + esc(lj) + (lf ? ', ' + esc(lf) : ''); }
        }
        var non = ML.brouillon[t.id] && mlSale(t.id);
        return '<button type="button" class="mlc" data-ml-ouvrir="' + esc(t.id) + '"><span class="mlc-e">' + esc(t.emoji) + '</span><span class="mlc-t"><b>' + esc(t.nom) + '</b><span class="mlc-s">' + (st || 'Ouvrir pour voir l’état') + (non ? ' · <span class="mlc-ns">● non enregistré</span>' : '') + '</span></span><span class="mlc-go">✏️ Modifier</span></button>';
      }).join('') + '</div>' + mlBestOf() + '</div>';
  }
  // Best-of premium mensuel (02/11/2026) : pas un mail éditable ici (il est rédigé chaque mois par le workflow n8n), mais sa carte
  // de validation, la même qu'au Marbre (Relire · Valider · Annuler). Le dernier Best-of seulement ; il part le dimanche choisi.
  function mlBestOf() {
    var L = (S.speciaux || []).filter(function (x) { return x.type === 'bestof'; });
    var h = '<div class="set-s" style="margin:14px 0 6px"><b>📬 Best-of premium mensuel</b> · préparé le 1er dimanche du mois, il ne part qu’après votre validation (ici, au Marbre ou par le bouton Telegram).</div>';
    if (!S.speciaux) return h + '<p class="muted">Lecture…</p>';
    return h + (L.length ? specCarte(L[0], true) : '<p class="muted">Aucun Best-of ces 5 dernières semaines.</p>');
  }
  // appelé par paintPanel : écoute des cartes et lecture discrète de l'état de chaque mail (une fois)
  function mlRattacher() {
    var slot = S.root && S.panel === 'mk' && D().me.chef ? S.root.querySelector('#wl-ml-slot') : null;
    if (!slot || slot.getAttribute('data-ml-ok')) return;
    slot.setAttribute('data-ml-ok', '1');
    if (!S.speciaux) chargerJournal();
    slot.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-ml-ouvrir]'); if (b) { e.preventDefault(); e.stopPropagation(); mlStudio(b.getAttribute('data-ml-ouvrir')); } });
    mlTypes().forEach(function (t) {
      if (ML.etat[t.id] || ML.charge[t.id]) return;
      ML.charge[t.id] = 1;
      mlApi({ action: 'etat', type: t.id }).then(function (r) { delete ML.charge[t.id]; if (r && r.ok) { ML.etat[t.id] = r; mlCartes(); } });
    });
  }
  function mlCartes() { var s = S.root && S.root.querySelector('#wl-ml-slot'); if (s) { var p = document.createElement('div'); p.innerHTML = mlSection(); s.innerHTML = p.firstChild.innerHTML; } }
  function mlDemonter() { /* le studio vit hors du panneau : rien à démonter quand le panneau se ferme */ }

  // ---------- contenu : brouillon, modifications ----------
  function mlB() { return ML.brouillon[ML.type] || (ML.brouillon[ML.type] = {}); }
  // blocs vides (paragraphe sans texte, liste sans élément) : retirés de ce qui part (aperçu, test, enregistrement)
  function mlNets(bl) { return (bl || []).filter(function (b) { return !b || !((b.t === 'p' || b.t === 'h') && !String(b.md || '').trim()) && !((b.t === 'ul' || b.t === 'ol') && !(b.items || []).length); }); }
  function mlContenu(id) {
    var t = mlType(id || ML.type), B = ML.brouillon[id || ML.type] || {};
    if (t.source === 'n8n_gabarit') return { emplacements: B.emplacements || {} };
    return { sujet: B.sujet || '', blocs: mlNets(B.blocs), mise_en_page: B.mise_en_page === 'carte' ? 'carte' : 'ghost' };
  }
  function mlOrigine(id) {
    var E = ML.etat[id], t = mlType(id), C = (E && E.contenu) || {};
    if (t.source === 'n8n_gabarit') { var em = {}; (t.emplacements || []).forEach(function (e) { em[e.id] = C.emplacements && C.emplacements[e.id] != null ? C.emplacements[e.id] : e.defaut; }); return { emplacements: em }; }
    return { sujet: C.sujet || '', blocs: mlNets(C.blocs), mise_en_page: C.mise_en_page === 'carte' ? 'carte' : 'ghost' };
  }
  function mlSale(id) { id = id || ML.type; if (!ML.etat[id] || !ML.brouillon[id]) return false; return JSON.stringify(mlContenu(id)) !== JSON.stringify(mlOrigine(id)); }

  // ---------- mise en forme : **gras**, *italique*, [texte](lien) ⇄ HTML éditable (même grammaire que lexique.ts) ----------
  function mlMdHtml(md) {
    md = String(md || ''); var out = '', fmt = 0, buf = '';
    var ouvre = function (f) { return (f & 1 ? '<b>' : '') + (f & 2 ? '<i>' : ''); }, ferme = function (f) { return (f & 2 ? '</i>' : '') + (f & 1 ? '</b>' : ''); };
    var flush = function () { if (buf) { out += ouvre(fmt) + esc(buf).replace(/\n/g, '<br>') + ferme(fmt); buf = ''; } };
    for (var i = 0; i < md.length; i++) {
      var c = md[i];
      if (c === '\\' && i + 1 < md.length) { buf += md[++i]; continue; }
      if (c === '[') {
        var j = i + 1, prof = 0;
        for (; j < md.length; j++) { if (md[j] === '\\') { j++; continue; } if (md[j] === '[') prof++; else if (md[j] === ']') { if (!prof) break; prof--; } }
        var m = j < md.length ? md.slice(j + 1).match(/^\(([^()\s]+)\)/) : null;
        if (m) { flush(); var inner = mlMdHtml(md.slice(i + 1, j)); out += '<a href="' + esc(m[1]) + '">' + ouvre(fmt) + inner + ferme(fmt) + '</a>'; i = j + m[0].length; continue; }
      }
      if (c === '*') { var n = 1; while (md[i + n] === '*' && n < 3) n++; flush(); fmt ^= n === 3 ? 3 : n === 2 ? 1 : 2; i += n - 1; continue; }
      buf += c;
    }
    flush();
    return out;
  }
  function mlEscMd(s) { return String(s).replace(/([\\*\[\]])/g, '\\$1'); }
  // DOM éditable → morceaux { texte, fmt, url } → markdown (balises inconnues : leur texte seul ; div/p créés par le navigateur = retour à la ligne)
  function mlHtmlMd(el) {
    var runs = [];
    (function marche(n, fmt, url) {
      for (var c = n.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) { if (c.nodeValue) runs.push({ x: c.nodeValue.replace(/ /g, ' ').replace(/​/g, ''), f: fmt, u: url }); continue; }
        if (c.nodeType !== 1) continue;
        var tg = c.tagName, f = fmt, u = url, w = (c.style && c.style.fontWeight) || '';
        if (tg === 'BR') { runs.push({ x: '\n', f: 0, u: url }); continue; }
        if (tg === 'B' || tg === 'STRONG' || /^(bold|[6-9]00)$/.test(w)) f |= 1;
        if (tg === 'I' || tg === 'EM' || (c.style && c.style.fontStyle === 'italic')) f |= 2;
        if (tg === 'A') { var h = c.getAttribute('href') || ''; u = /^(https?:\/\/|mailto:)/i.test(h) ? h : url; }
        if ((tg === 'DIV' || tg === 'P') && runs.length && runs[runs.length - 1].x.slice(-1) !== '\n') runs.push({ x: '\n', f: 0, u: null });
        marche(c, f, u);
      }
    })(el, 0, null);
    var md = '', i = 0;
    var seg = function (list) {
      var s = '', k = 0;
      while (k < list.length) {
        var f = list[k].f, txt = '';
        while (k < list.length && list[k].f === f) { txt += list[k].x; k++; }
        var parts = txt.split('\n');
        s += parts.map(function (p) {
          var m = p.match(/^(\s*)([\s\S]*?)(\s*)$/), mk = f === 3 ? '***' : f === 1 ? '**' : f === 2 ? '*' : '';
          return m[2] ? m[1] + mk + mlEscMd(m[2]) + mk + m[3] : mlEscMd(p);
        }).join('\n');
      }
      return s;
    };
    while (i < runs.length) {
      var u = runs[i].u, grp = [];
      while (i < runs.length && runs[i].u === u) { grp.push(runs[i]); i++; }
      md += u ? '[' + seg(grp) + '](' + u.replace(/[()\s]/g, encodeURIComponent) + ')' : seg(grp);
    }
    return md.replace(/\n+$/, '').replace(/^\n+/, '');
  }

  // ---------- le studio ----------
  function mlStudio(id) {
    if (!D().me.chef) { toast('Réservé au rédacteur en chef', true); return; }
    var ts = mlTypes(); if (!ts.length) return;
    if (!mlType(id)) id = mlType(ML.type) ? ML.type : (mlType(LS.get('wl-ml-type')) ? LS.get('wl-ml-type') : ts[0].id);
    ML.type = id; LS.set('wl-ml-type', id); ML.sugg = null; ML.versions = null; ML.vueSugg = false; ML.focus = -1; ML.lien = null;
    if (!ML.bg) {
      var bg = document.createElement('div'); bg.className = 'mls-bg';
      bg.innerHTML = '<div class="mls" role="dialog" aria-modal="true" aria-label="Éditeur des mails marketing"><div class="mls-top"></div><div class="mls-tabs"></div><div class="mls-main"><div class="mls-g"></div><div class="mls-d"></div></div></div>';
      ML.bg = bg; ML.retour = document.activeElement; S.root.appendChild(bg);
      kbEcoute(ML.ec, bg, 'click', mlClic);
      kbEcoute(ML.ec, bg, 'input', mlSaisie);
      kbEcoute(ML.ec, bg, 'change', mlChange);
      kbEcoute(ML.ec, bg, 'keydown', mlTouche);
      kbEcoute(ML.ec, bg, 'paste', mlColler);
      kbEcoute(ML.ec, bg, 'focusin', mlFocus);
      // garder la sélection de la feuille : un clic sur la barre (souris ou doigt) ne doit pas la perdre
      kbEcoute(ML.ec, bg, 'mousedown', function (e) { if (e.target.closest && e.target.closest('.mls-bar button')) e.preventDefault(); });
      kbEcoute(ML.ec, document, 'selectionchange', mlSelGarder);
      requestAnimationFrame(function () { bg.classList.add('on'); });
    }
    mlCharger(false);
  }
  function mlFermer() {
    if (!ML.bg) return;
    if (ML_DICTEE.actif()) ML_DICTEE.arreter();
    if (ML.ac) { try { ML.ac.abort(); } catch (e) { /* rien */ } ML.ac = null; }
    clearTimeout(ML.apT); kbRetirer(ML.ec);
    if (ML.bg.parentNode) ML.bg.parentNode.removeChild(ML.bg);
    ML.bg = null; mlCartes();
    if (ML.retour && ML.retour.focus && document.contains(ML.retour)) { try { ML.retour.focus({ preventScroll: true }); } catch (e) { /* rien */ } }
  }
  function mlQ(sel) { return ML.bg ? ML.bg.querySelector(sel) : null; }
  function mlCharger(force) {
    var t = ML.type; if (!ML.bg) return;
    if (ML.etat[t] && !force) { mlPrepare(t); mlTout(); return; }
    mlQ('.mls-g').innerHTML = '<p class="mls-m">Chargement du mail…</p>'; mlEntete(); mlOnglets(); mlQ('.mls-d').innerHTML = '';
    mlApi({ action: 'etat', type: t }).then(function (r) {
      if (r.abort || !ML.bg || ML.type !== t) return;
      if (!r.ok) { mlQ('.mls-g').innerHTML = mlErreur(r.why) + '<button type="button" class="btn small" data-mls="recharger">↻ Réessayer</button>'; return; }
      ML.etat[t] = r; mlPrepare(t); mlTout();
    });
  }
  function mlPrepare(t) { if (!ML.brouillon[t]) ML.brouillon[t] = JSON.parse(JSON.stringify(mlOrigine(t))); }
  function mlTout() { mlEntete(); mlOnglets(); mlGauche(); mlDroite(true); }
  function mlEntete() {
    var t = mlType(ML.type), sale = mlSale(), busy = ML.occupe || '';
    mlQ('.mls-top').innerHTML = '<button type="button" class="mls-x" data-mls="fermer" aria-label="Fermer l’éditeur">✕</button>' +
      '<select class="mls-type" data-mls-type="1" aria-label="Mail à modifier">' + mlTypes().map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === t.id ? ' selected' : '') + '>' + esc(x.emoji + ' ' + x.nom) + (ML.brouillon[x.id] && mlSale(x.id) ? ' ●' : '') + '</option>'; }).join('') + '</select>' +
      '<span class="mls-st' + (sale ? ' sale' : '') + '">' + (sale ? '● Non enregistré' : '✓ Enregistré') + '</span>' +
      '<span class="mls-act">' + (sale ? '<button type="button" class="btn small" data-mls="annuler" title="Revenir à la version enregistrée">↺ Annuler</button>' : '') +
      '<button type="button" class="btn" data-mls="test-ouvrir"' + (busy ? ' disabled' : '') + '>📨 Test</button>' +
      '<button type="button" class="btn go" data-mls="enregistrer"' + (busy || !sale ? ' disabled' : '') + '>' + (busy === 'save' ? '⏳ Enregistrement…' : '💾 Enregistrer') + '</button></span>' +
      (ML.testOuvert ? '<div class="mls-test"><label for="wl-mls-email">Envoyer un test à</label><input class="in" type="email" id="wl-mls-email" value="' + esc(ML.email) + '" autocomplete="email" placeholder="adresse e-mail"><button type="button" class="btn go" data-mls="test"' + (busy === 'test' ? ' disabled' : '') + '>' + (busy === 'test' ? '⏳ Envoi…' : '📨 Envoyer') + '</button><button type="button" class="btn small" data-mls="test-fermer">Annuler</button><span class="mls-m">Objet préfixé « [TEST] »' + (t.source === 'n8n_gabarit' ? ' : dernier Grand Format, mise en page actuelle' : ' : le contenu affiché, même non enregistré') + '.</span></div>' : '');
  }
  var ML_ONGLETS = [['ecrire', '✏️ Écrire'], ['apercu', '👁️ Aperçu'], ['julien', '✨ Julien'], ['envoi', '⚙️ Envoi'], ['versions', '🕘 Versions']];
  function mlOnglets() {
    mlQ('.mls-tabs').innerHTML = ML_ONGLETS.map(function (o) { return '<button type="button" class="mls-tab' + (o[0] === 'apercu' ? ' mls-mob' : '') + (ML.onglet === o[0] ? ' on' : '') + '" data-mls="onglet" data-k="' + o[0] + '">' + o[1] + (o[0] === 'julien' && ML.sugg && ML.sugg.type === ML.type ? ' <span class="mls-pt"></span>' : '') + '</button>'; }).join('');
    ML.bg.classList.toggle('vue-apercu', ML.onglet === 'apercu');
  }
  function mlGauche() {
    var g = mlQ('.mls-g'), t = mlType(ML.type), E = ML.etat[ML.type]; if (!g || !t || !E) return;
    var o = ML.onglet === 'apercu' ? 'ecrire' : ML.onglet, h = '';
    if (ML.sugg && ML.sugg.type === ML.type && o !== 'julien') h += '<div class="mls-sg">✨ <b>Julien propose une nouvelle version.</b> <button type="button" class="btn small" data-mls="onglet" data-k="julien">Voir la proposition</button></div>';
    if (o === 'ecrire') h += t.source === 'n8n_gabarit' ? mlGabarit(t) : mlEditeur(t, E);
    else if (o === 'julien') h += mlJulien(t);
    else if (o === 'envoi') h += mlEnvoi(t, E);
    else if (o === 'versions') h += mlVersions();
    g.innerHTML = h;
    if (o === 'ecrire' && t.source !== 'n8n_gabarit') mlRemplir();
    if (o === 'versions' && !ML.versions) mlApi({ action: 'versions', type: ML.type }).then(function (r) { if (r && r.ok && ML.bg) { ML.versions = r.versions || []; if (ML.onglet === 'versions') mlGauche(); } });
  }

  // ---------- ✏️ Écrire (mails de bienvenue) ----------
  var ML_BLOCS = { p: 'Paragraphe', h: 'Intertitre', ul: 'Liste à puces', ol: 'Liste numérotée', bouton: 'Bouton', hr: 'Séparateur', raw: 'Bloc Ghost' };
  function mlEditeur(t, E) {
    var B = mlB(), h = '';
    if (E.modifie_dans_ghost) h += '<div class="mls-al">✏️ Ce mail a été modifié directement dans Ghost depuis le dernier enregistrement ici : c’est la version de Ghost qui est affichée (elle fait foi).</div>';
    if (E.automation_active === false) h += '<div class="mls-al">⏸️ La série de bienvenue est en pause dans Ghost : aucun de ces mails ne part.</div>';
    if (E.reglages && E.reglages.actif === false) h += '<div class="mls-al">⏸️ Ce mail est désactivé (onglet ⚙️ Envoi) : vous pouvez le modifier, il ne part pas.</div>';
    h += '<label class="mls-l" for="wl-mls-sujet">Objet du mail <span class="mls-c" id="wl-mls-cpt">' + String(B.sujet || '').length + ' car.</span></label>' +
      '<input class="mls-sujet" id="wl-mls-sujet" maxlength="300" value="' + esc(B.sujet || '') + '" placeholder="L’objet que le lecteur verra dans sa boîte">' +
      '<div class="mls-boite"><span class="mls-av">P</span><span><b>Posthumain</b><br><span class="mls-bs">' + esc(B.sujet || '(sans objet)') + '</span></span></div>';
    h += '<div class="mls-bar" role="toolbar" aria-label="Mise en forme">' +
      '<button type="button" data-mls="fmt" data-k="bold" title="Gras (Ctrl+B)"><b>G</b></button><button type="button" data-mls="fmt" data-k="italic" title="Italique (Ctrl+I)"><i>I</i></button><button type="button" data-mls="lien" title="Lien">🔗 Lien</button>' +
      '<select data-mls-forme="1" aria-label="Type du bloc"><option value="p">¶ Paragraphe</option><option value="h2">Grand intertitre</option><option value="h3">Petit intertitre</option><option value="ul">• Liste</option><option value="ol">1. Liste</option></select>' +
      '<span class="mls-sep"></span><button type="button" data-mls="ajout-menu" title="Ajouter un bloc sous celui-ci">＋ Ajouter</button></div>' +
      '<div class="mls-lien-z"></div>' +
      (ML.menu ? '<div class="mls-menu">' + ['p', 'h', 'ul', 'bouton', 'hr'].map(function (k) { return '<button type="button" class="btn small" data-mls="ajout" data-k="' + k + '">' + { p: '¶ Paragraphe', h: 'Intertitre', ul: '• Liste', bouton: '🟢 Bouton', hr: '— Séparateur' }[k] + '</button>'; }).join('') + '</div>' : '');
    h += '<div class="mls-feuille' + (B.mise_en_page === 'carte' ? ' carte' : '') + '" id="wl-mls-feuille"></div>';
    h += '<p class="mls-m">Écrivez directement dans la feuille. <b>Entrée</b> = nouveau paragraphe · <b>Maj + Entrée</b> = retour à la ligne · sélectionnez un mot puis <b>G</b>, <b>I</b> ou <b>🔗</b>. L’aperçu exact de Ghost se met à jour tout seul.</p>';
    if (t.mise_en_page_proposee) h += '<div class="mls-mep"><b>Mise en page</b><div class="seg"><button type="button" data-mls="mep" data-k="ghost" class="' + (B.mise_en_page !== 'carte' ? 'on' : '') + '">Actuelle (Ghost)</button><button type="button" data-mls="mep" data-k="carte" class="' + (B.mise_en_page === 'carte' ? 'on' : '') + '">✨ Nouvelle (style Grand Format)</button></div><p class="mls-m">' + (B.mise_en_page === 'carte' ? 'Texte plus grand, intertitres gras, liens en couleur, boutons compatibles Outlook. Regardez l’aperçu, faites un test, puis enregistrez pour l’adopter.' : 'Les blocs natifs de Ghost, comme aujourd’hui.') + '</p></div>';
    return h;
  }
  function mlBlocHTML(b, i) {
    var ctl = '<span class="mls-ctl" contenteditable="false"><button type="button" data-mls="haut" data-i="' + i + '" title="Monter" aria-label="Monter">↑</button><button type="button" data-mls="bas" data-i="' + i + '" title="Descendre" aria-label="Descendre">↓</button><button type="button" data-mls="suppr" data-i="' + i + '" title="Supprimer" aria-label="Supprimer">🗑</button></span>';
    var d = '<div class="mls-b mls-' + b.t + (i === ML.focus ? ' focus' : '') + '" data-i="' + i + '">' + ctl;
    if (b.t === 'p') return d + '<div class="mls-ed" contenteditable="true" data-i="' + i + '" data-ph="Écrivez ici…"></div></div>';
    if (b.t === 'h') return d + '<div class="mls-ed mls-' + (b.tag === 'h2' ? 'h2' : 'h3') + '" contenteditable="true" data-i="' + i + '" data-ph="Intertitre"></div></div>';
    if (b.t === 'ul' || b.t === 'ol') return d + '<' + b.t + ' class="mls-ed mls-li" contenteditable="true" data-i="' + i + '"></' + b.t + '></div>';
    if (b.t === 'bouton') return d + '<div class="mls-btn-w"><span class="mls-btn">' + esc(b.label || 'Texte du bouton') + '</span></div><div class="mls-btn-f"><label>Texte du bouton<input class="in" data-mls-btn="label" data-i="' + i + '" maxlength="60" value="' + esc(b.label || '') + '"></label><label>Lien<input class="in" data-mls-btn="url" data-i="' + i + '" value="' + esc(b.url || '') + '" placeholder="https://posthumain.com/…"></label></div></div>';
    if (b.t === 'hr') return d + '<hr class="mls-hr"></div>';
    return d + '<div class="mls-raw">🔒 ' + esc(b.resume || 'bloc Ghost') + '<span class="mls-m"> · image, carte ou bloc spécial : gardé tel quel, modifiable seulement dans Ghost</span></div></div>';
  }
  function mlRemplir() {
    var f = mlQ('#wl-mls-feuille'); if (!f) return;
    var bl = mlB().blocs || [];
    f.innerHTML = bl.map(mlBlocHTML).join('') + '<button type="button" class="mls-plus" data-mls="ajout" data-k="p" data-fin="1">＋ Ajouter un paragraphe à la fin</button>';
    bl.forEach(function (b, i) {
      var ed = f.querySelector('.mls-ed[data-i="' + i + '"]'); if (!ed) return;
      if (b.t === 'ul' || b.t === 'ol') ed.innerHTML = ((b.items || []).length ? b.items : ['']).map(function (x) { return '<li>' + (mlMdHtml(x) || '<br>') + '</li>'; }).join('');
      else ed.innerHTML = mlMdHtml(b.md || '');
    });
    mlFormeSync();
  }
  function mlLire(ed) {
    var i = Number(ed.getAttribute('data-i')), b = (mlB().blocs || [])[i]; if (!b) return;
    if (b.t === 'ul' || b.t === 'ol') {
      var lis = ed.querySelectorAll('li');
      b.items = lis.length ? Array.prototype.map.call(lis, function (li) { return mlHtmlMd(li).replace(/\n/g, ' ').trim(); }).filter(Boolean) : mlHtmlMd(ed).split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    } else b.md = mlHtmlMd(ed);
  }
  function mlModifie() { mlEnteteMaj(); mlApercuPlus(); }
  function mlEnteteMaj() { var s = mlSale(), st = mlQ('.mls-st'), sv = mlQ('[data-mls="enregistrer"]'); if (st) { st.className = 'mls-st' + (s ? ' sale' : ''); st.textContent = s ? '● Non enregistré' : '✓ Enregistré'; } if (sv && !ML.occupe) sv.disabled = !s; var an = mlQ('[data-mls="annuler"]'); if (!!an !== s) mlEntete(); }
  function mlFocus(e) {
    var b = e.target.closest && e.target.closest('.mls-b'); if (!b || !ML.bg) return;
    var i = Number(b.getAttribute('data-i')); if (i === ML.focus) return;
    ML.focus = i;
    Array.prototype.forEach.call(ML.bg.querySelectorAll('.mls-b.focus'), function (x) { x.classList.remove('focus'); }); b.classList.add('focus');
    mlFormeSync();
  }
  function mlFormeSync() { var s = mlQ('[data-mls-forme]'), b = (mlB().blocs || [])[ML.focus]; if (!s) return; s.disabled = !b || ['p', 'h', 'ul', 'ol'].indexOf(b.t) < 0; if (b) s.value = b.t === 'h' ? (b.tag === 'h2' ? 'h2' : 'h3') : b.t === 'ul' || b.t === 'ol' ? b.t : 'p'; }
  function mlTexteBloc(b) { return b.t === 'ul' || b.t === 'ol' ? (b.items || []).join('\n') : b.md || ''; }
  function mlForme(v) {
    var B = mlB(), b = (B.blocs || [])[ML.focus]; if (!b || ['p', 'h', 'ul', 'ol'].indexOf(b.t) < 0) return;
    var txt = mlTexteBloc(b), n;
    if (v === 'p') n = { t: 'p', md: txt.replace(/\n/g, '\n') };
    else if (v === 'h2' || v === 'h3') n = { t: 'h', tag: v, md: txt.replace(/\n/g, ' ') };
    else n = { t: v, items: txt.split('\n').map(function (x) { return x.trim(); }).filter(Boolean) };
    B.blocs[ML.focus] = n; mlRemplir(); mlFocaliser(ML.focus, true); mlModifie();
  }
  function mlFocaliser(i, fin) {
    var ed = mlQ('.mls-ed[data-i="' + i + '"]'); if (!ed) { var bx = mlQ('.mls-b[data-i="' + i + '"] input'); if (bx) bx.focus(); return; }
    ed.focus();
    try { var r = document.createRange(), s = window.getSelection(); var cible = ed.lastElementChild && (ed.tagName === 'UL' || ed.tagName === 'OL') ? ed.lastElementChild : ed; r.selectNodeContents(cible); r.collapse(!fin ? true : false); s.removeAllRanges(); s.addRange(r); } catch (e) { /* rien */ }
  }
  function mlAjouter(k, apres) {
    var B = mlB(); B.blocs = B.blocs || [];
    var n = k === 'p' ? { t: 'p', md: '' } : k === 'h' ? { t: 'h', tag: 'h3', md: '' } : k === 'ul' ? { t: 'ul', items: [] } : k === 'bouton' ? { t: 'bouton', label: 'Lire sur Posthumain', url: 'https://posthumain.com/' } : { t: 'hr' };
    var at = apres == null || apres < 0 ? B.blocs.length : apres + 1;
    B.blocs.splice(at, 0, n); ML.focus = at; ML.menu = false;
    mlGauche(); mlFocaliser(at, true); mlModifie();
  }
  // Entrée = nouveau paragraphe (le texte après le curseur part dans le nouveau bloc) ; Retour arrière dans un bloc vide = le supprimer.
  function mlTouche(e) {
    var ed = e.target && e.target.closest && e.target.closest('.mls-ed');
    if (e.key === 'Escape' && ML.bg) { if (ML.lien) { ML.lien = null; mlLienBarre(); } else if (ML.menu) { ML.menu = false; mlGauche(); } else mlDemanderFermer(); e.preventDefault(); return; }
    if (!ed) { if (e.key === 'Enter' && e.target && e.target.id === 'wl-mls-url') { e.preventDefault(); mlLienOk(); } return; }
    var i = Number(ed.getAttribute('data-i')), B = mlB(), b = B.blocs[i];
    if ((e.ctrlKey || e.metaKey) && (e.key === 'b' || e.key === 'i')) { e.preventDefault(); document.execCommand(e.key === 'b' ? 'bold' : 'italic'); mlLire(ed); mlModifie(); return; }
    if (e.key === 'Enter' && !e.shiftKey && b && (b.t === 'p' || b.t === 'h')) {
      e.preventDefault();
      var s = window.getSelection(); if (!s.rangeCount) return;
      var r = s.getRangeAt(0); r.deleteContents();
      var reste = document.createRange(); reste.setStart(r.startContainer, r.startOffset); reste.setEnd(ed, ed.childNodes.length);
      var tmp = document.createElement('div'); tmp.appendChild(reste.extractContents());
      mlLire(ed);
      B.blocs.splice(i + 1, 0, { t: 'p', md: mlHtmlMd(tmp) }); ML.focus = i + 1;
      mlRemplir(); mlFocaliser(i + 1, false); mlModifie();
      return;
    }
    if (e.key === 'Enter' && e.shiftKey && b && (b.t === 'p' || b.t === 'h')) { e.preventDefault(); document.execCommand('insertLineBreak'); mlLire(ed); mlModifie(); return; }
    if (e.key === 'Backspace' && !String(ed.textContent || '').trim() && B.blocs.length > 1 && (b.t === 'p' || b.t === 'h' || ((b.t === 'ul' || b.t === 'ol') && !(b.items || []).length))) {
      e.preventDefault(); B.blocs.splice(i, 1); ML.focus = Math.max(0, i - 1); mlRemplir(); mlFocaliser(ML.focus, true); mlModifie();
    }
  }
  function mlSelEd() { var s = window.getSelection(); if (!s || !s.rangeCount || !s.anchorNode) return null; var n = s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentNode; return n && n.closest ? n.closest('.mls-ed') : null; }
  function mlSelGarder() { if (!ML.bg) return; var ed = mlSelEd(); if (ed && ML.bg.contains(ed)) ML.sel = window.getSelection().getRangeAt(0).cloneRange(); }
  // remet la dernière sélection de la feuille si le clic sur la barre l'a fait perdre ; renvoie le bloc éditable visé
  function mlSelRemettre() {
    var ed = mlSelEd(); if (ed && ML.bg.contains(ed)) return ed;
    var r = ML.sel; if (!r || !document.contains(r.startContainer)) return null;
    var n = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentNode, e2 = n.closest && n.closest('.mls-ed'); if (!e2) return null;
    e2.focus(); var s = window.getSelection(); s.removeAllRanges(); s.addRange(r); return e2;
  }
  function mlColler(e) {
    var ed = e.target && e.target.closest && e.target.closest('.mls-ed'); if (!ed) return;
    e.preventDefault();
    var t = (e.clipboardData || window.clipboardData).getData('text/plain') || '';
    document.execCommand('insertText', false, t);
  }
  // lien : on garde la sélection, on demande l'adresse dans la barre, puis on l'applique
  function mlLienOuvrir() {
    var ed = mlSelRemettre(), s = window.getSelection();
    if (!ed) { toast('Sélectionnez d’abord le texte à transformer en lien', true); return; }
    var a = (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentNode).closest('a');
    if (s.isCollapsed && !a) { toast('Sélectionnez d’abord le texte à transformer en lien', true); return; }
    ML.lien = { range: s.getRangeAt(0).cloneRange(), i: Number(ed.getAttribute('data-i')), url: a ? a.getAttribute('href') : '', a: a };
    mlLienBarre();
    var inp = mlQ('#wl-mls-url'); if (inp) { inp.focus(); inp.select(); }
  }
  // la barre du lien est remplie à part : la feuille n'est pas redessinée, la sélection gardée reste valable
  function mlLienBarre() {
    var z = mlQ('.mls-lien-z'), L = ML.lien; if (!z) return;
    z.innerHTML = L ? '<div class="mls-lien"><label for="wl-mls-url">Adresse du lien</label><input class="in" id="wl-mls-url" inputmode="url" placeholder="https://posthumain.com/…" value="' + esc(L.url || '') + '"><button type="button" class="btn small go" data-mls="lien-ok">OK</button>' + (L.url ? '<button type="button" class="btn small" data-mls="lien-retirer">Retirer le lien</button>' : '') + '<button type="button" class="btn small" data-mls="lien-annuler">Annuler</button></div>' : '';
  }
  function mlLienOk(retirer) {
    var L = ML.lien; if (!L) return;
    var url = retirer ? '' : String((mlQ('#wl-mls-url') || {}).value || '').trim();
    if (!retirer && !/^(https?:\/\/|mailto:)\S+$/i.test(url)) { toast('Adresse invalide : elle doit commencer par https://', true); return; }
    ML.lien = null;
    var B = mlB(), b = B.blocs[L.i];
    // la feuille a pu être redessinée : on applique le lien sur la sélection gardée si elle est encore dans la page, sinon on recharge le bloc
    var ed = mlQ('.mls-ed[data-i="' + L.i + '"]');
    if (ed && document.contains(L.range.startContainer)) {
      var s = window.getSelection(); ed.focus(); s.removeAllRanges(); s.addRange(L.range);
      if (L.a && document.contains(L.a)) { if (retirer) { var p = L.a.parentNode; while (L.a.firstChild) p.insertBefore(L.a.firstChild, L.a); p.removeChild(L.a); } else L.a.setAttribute('href', url); }
      else if (!retirer) document.execCommand('createLink', false, url);
      mlLire(ed);
    }
    mlLienBarre(); if (b && !ed) mlRemplir(); mlModifie();
  }

  // ---------- ✏️ Écrire (Grand Format : textes fixes d'un gabarit figé) ----------
  function mlGabarit(t) {
    var em = mlB().emplacements || {}, h = '<div class="mls-al mls-info">🔒 La mise en page du Grand Format (tableaux, boutons compatibles Outlook et Gmail) est figée. Chaque semaine, l’IA écrit l’objet, l’intro et l’accroche de chaque vidéo ; ici, vous réglez les <b>textes fixes</b> et vos <b>consignes</b> à l’IA. L’aperçu montre le dernier Grand Format envoyé.</div>';
    (t.emplacements || []).forEach(function (e) {
      var v = em[e.id] != null ? em[e.id] : e.defaut;
      h += '<div class="mls-champ"><label class="mls-l" for="wl-mls-e-' + esc(e.id) + '">' + esc(e.nom) + ' <span class="mls-c" data-mls-cpt="' + esc(e.id) + '">' + String(v).length + ' / ' + e.max + '</span></label>' +
        (e.multiligne ? '<textarea class="in mls-ta" rows="5" id="wl-mls-e-' + esc(e.id) + '" maxlength="' + e.max + '" data-mls-e="' + esc(e.id) + '" placeholder="(aucune)">' + esc(v) + '</textarea>' : '<input class="in" id="wl-mls-e-' + esc(e.id) + '" maxlength="' + e.max + '" data-mls-e="' + esc(e.id) + '" value="' + esc(v) + '">') +
        (e.defaut && v !== e.defaut ? '<button type="button" class="mls-def" data-mls="defaut" data-k="' + esc(e.id) + '">↺ Texte d’origine : « ' + esc(e.defaut.length > 60 ? e.defaut.slice(0, 59) + '…' : e.defaut) + ' »</button>' : '') + '</div>';
    });
    (t.futurs || []).forEach(function (f) { h += '<div class="mls-al mls-info"><b>' + esc(f.nom) + '</b> <span class="tag">' + (f.actif ? 'activé' : 'préparé, désactivé') + '</span><br>' + esc(f.aide) + '</div>'; });
    return h;
  }

  // ---------- ✨ Julien (suggestion par IA) ----------
  function mlJulien(t) {
    var S2 = ML.sugg && ML.sugg.type === ML.type ? ML.sugg : null, h = '';
    h += '<p class="mls-m">Julien réécrit ce mail selon ses règles (vouvoiement, pas de chiffres inventés, liens Posthumain seulement) et la base de connaissances Marketing. Vous voyez sa version dans l’aperçu avant de décider ; rien n’est enregistré sans « 💾 Enregistrer ».</p>' +
      '<label class="mls-l" for="wl-ml-consigne">Que voulez-vous changer ? (facultatif)</label><textarea class="in mls-ta" id="wl-ml-consigne" rows="3" maxlength="1500" placeholder="Ex. : plus court, ton plus chaleureux, ajouter un lien vers la page Premium…">' + esc(ML.consigne[ML.type] || '') + '</textarea>' +
      '<div class="mls-row"><button type="button" class="btn go" data-mls="suggerer"' + (ML.occupe ? ' disabled' : '') + '>' + (ML.occupe === 'sugg' ? '⏳ Julien écrit…' : '✨ ' + (S2 ? 'Autre proposition' : 'Demander une proposition')) + '</button>' + (ML_DICTEE.dispo ? '<button type="button" class="btn small" data-mls="dicter">🎙️ Dicter</button>' : '') + '</div>';
    if (S2) {
      var P = S2.p;
      h += '<div class="mls-prop"><div class="mls-prop-h">✨ Proposition de Julien</div>' + (P.explication ? '<p class="mls-m">💡 ' + esc(P.explication) + '</p>' : '') +
        (t.source === 'n8n_gabarit' ? mlComparer(t, P) : '<p class="mls-m">Objet proposé : <b>' + esc(P.sujet || '') + '</b></p><div class="seg"><button type="button" data-mls="vue-sugg" data-k="0" class="' + (!ML.vueSugg ? 'on' : '') + '">Aperçu : version actuelle</button><button type="button" data-mls="vue-sugg" data-k="1" class="' + (ML.vueSugg ? 'on' : '') + '">Aperçu : proposition</button></div>') +
        '<div class="mls-row"><button type="button" class="btn go" data-mls="appliquer">✅ Reprendre cette version</button><button type="button" class="btn" data-mls="ignorer">✕ Ignorer</button></div><p class="mls-m">« Reprendre » la met dans l’éditeur : vous pouvez encore la retoucher avant d’enregistrer.</p></div>';
    }
    return h;
  }
  function mlComparer(t, P) {
    var em = mlB().emplacements || {};
    return (t.emplacements || []).map(function (e) { var a = em[e.id] != null ? em[e.id] : e.defaut, n = (P.emplacements || {})[e.id]; if (n == null || n === a) return ''; return '<div class="mls-cmp"><div class="mls-m">' + esc(e.nom) + '</div><div class="mls-avant">' + (esc(a) || '<i>(vide)</i>') + '</div><div class="mls-apres">' + (esc(n) || '<i>(vide)</i>') + '</div></div>'; }).join('') || '<p class="mls-m">Aucun texte changé.</p>';
  }

  // ---------- ⚙️ Envoi (réglages, appliqués tout de suite) ----------
  function mlEnvoi(t, E) {
    var R = E.reglages || {}, h = '<p class="mls-m">Ces réglages s’appliquent dès que vous les changez (pas besoin d’« Enregistrer »).</p>';
    (t.reglages || []).forEach(function (k) {
      var d = mlReg(k); if (!d) return; var v = R[k];
      if (d.type === 'interrupteur') h += '<div class="mls-reg"><div><b>' + esc(d.nom) + '</b><div class="mls-m">' + esc(v ? d.aide_on : d.aide_off) + '</div></div><button type="button" class="sw' + (v ? ' on' : '') + '" data-mls="reg-sw" data-k="' + k + '" aria-pressed="' + (v ? 'true' : 'false') + '" aria-label="' + esc(d.nom) + '"><i></i></button></div>';
      else if (d.type === 'nombre') h += '<div class="mls-reg"><div><b>' + esc(d.nom) + '</b><div class="mls-m">' + esc(mlTxt(d.aide, v)) + '</div></div><span class="mls-num"><button type="button" class="btn small" data-mls="reg-moins" data-k="' + k + '" aria-label="Moins">−</button><input class="in" type="number" inputmode="numeric" min="' + d.min + '" max="' + d.max + '" step="1" value="' + esc(v) + '" data-mls-reg="' + k + '" aria-label="' + esc(d.nom) + '"><button type="button" class="btn small" data-mls="reg-plus" data-k="' + k + '" aria-label="Plus">+</button> ' + esc(d.unite || '') + (Number(v) > 1 ? 's' : '') + '</span></div>';
      else if (d.type === 'choix') { var lab = ((d.valeurs || []).filter(function (x) { return String(x[0]) === String(v); })[0] || [v, v])[1]; h += '<div class="mls-reg"><div><b>' + esc(d.nom) + '</b><div class="mls-m">' + esc(mlTxt(d.aide, lab).replace(/^./, function (x) { return x.toUpperCase(); })) + '</div></div><select class="in" data-mls-reg="' + k + '" aria-label="' + esc(d.nom) + '">' + (d.valeurs || []).map(function (x) { return '<option value="' + esc(x[0]) + '"' + (String(x[0]) === String(v) ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</select></div>'; }
    });
    if (t.source === 'ghost_automation') h += '<p class="mls-m">S’applique aux inscrits du site (Ghost) et aux leads Meta (rejeu n8n de 9 h). Changer un délai ne touche pas les inscrits déjà en cours de série.</p>';
    if (t.source === 'n8n_gabarit') h += '<p class="mls-m">Lus par n8n à chaque passage (9 h 45) ; hors du jour réglé, n8n s’arrête aussitôt sans rien préparer.</p>';
    return h + '<p class="mls-m">' + esc(t.aide) + '</p>';
  }
  function mlRegler(k, v) {
    var t = mlType(ML.type), E = ML.etat[ML.type]; if (!t || !E) return;
    var d = mlReg(k), R = Object.assign({}, E.reglages); R[k] = v;
    if (d && d.type === 'nombre' && (!isFinite(v) || v < d.min || v > d.max)) { toast(d.nom + ' : entre ' + d.min + ' et ' + d.max, true); mlGauche(); return; }
    var go = function () {
      mlApi({ action: 'reglages', type: ML.type, reglages: R }).then(function (r) {
        if (r.abort || !ML.bg) return;
        if (!r.ok) { toast(r.why || 'réglage non enregistré', true); mlCharger(true); return; }
        toast(t.source === 'ghost_automation' ? (r.ghost_modifie ? '✅ Réglage enregistré, série Ghost mise à jour' : '✅ Réglage enregistré') : '✅ Réglage enregistré : pris en compte au prochain passage');
        var id = ML.type; mlTypes().forEach(function (x) { if (x.source === t.source && x.automation === t.automation && x.id !== id) delete ML.etat[x.id]; });
        mlApi({ action: 'etat', type: id }).then(function (r2) { if (r2 && r2.ok && ML.bg) { ML.etat[id] = r2; if (ML.type === id) mlGauche(); } });
      });
    };
    if (k === 'actif' && !v) confirmer('Désactiver « ' + t.nom + ' » ? ' + (t.source === 'ghost_automation' ? 'Il ne partira plus, ni chez Ghost ni pour les leads Meta, jusqu’à ce que vous le réactiviez. Son contenu est gardé.' : 'Aucun Grand Format ne sera préparé ni envoyé jusqu’à ce que vous le réactiviez.')).then(function (ok) { if (ok) go(); else mlGauche(); });
    else go();
  }

  // ---------- 🕘 Versions ----------
  function mlVersions() {
    var E = ML.etat[ML.type] || {}, vs = ML.versions || E.versions || [];
    var h = '<label class="mls-l" for="wl-ml-note">Note pour le prochain enregistrement (facultatif)</label><input class="in" id="wl-ml-note" maxlength="200" placeholder="Ex. : nouveau lien vers l’offre de Noël" value="' + esc(ML.note || '') + '">';
    h += '<p class="mls-m">« Charger » remet une ancienne version dans l’éditeur (avec son aperçu) ; elle n’est appliquée qu’après « 💾 Enregistrer ».</p>';
    if (!vs.length) return h + '<p class="mls-m">Aucune version enregistrée ici pour l’instant.</p>';
    return h + '<div class="mls-vs">' + vs.map(function (v) { return '<div class="mls-v"><div><b>' + esc(kbDate(v.created_at)) + '</b>' + (v.auteur ? ' · ' + esc(v.auteur) : '') + '<div class="mls-m">' + esc(v.note || 'sans note') + '</div></div><button type="button" class="btn small" data-mls="restaurer" data-id="' + esc(v.id) + '">↩︎ Charger</button></div>'; }).join('') + '</div>';
  }

  // ---------- 👁️ Aperçu exact (Ghost), rafraîchi tout seul ----------
  function mlDroite(force) {
    var d = mlQ('.mls-d'), t = mlType(ML.type); if (!d || !t) return;
    var sugg = ML.sugg && ML.sugg.type === ML.type && ML.vueSugg && t.source !== 'n8n_gabarit';
    if (force || !d.querySelector('.mls-cadre')) {
      d.innerHTML = '<div class="mls-dh"><b>👁️ ' + (sugg ? 'Aperçu de la proposition de Julien' : 'Aperçu exact (Ghost)') + '</b><span class="mls-ap-st"></span><span class="seg mls-ecr"><button type="button" data-mls="ecran" data-k="mobile" class="' + (ML.ecran === 'mobile' ? 'on' : '') + '">📱 Téléphone</button><button type="button" data-mls="ecran" data-k="pc" class="' + (ML.ecran === 'pc' ? 'on' : '') + '">🖥️ Ordinateur</button></span></div>' +
        '<div class="mls-sujet-ap"></div><div class="mls-cadre ' + ML.ecran + '"><iframe class="mls-if" sandbox="" referrerpolicy="no-referrer" title="Aperçu du mail"></iframe></div>';
    }
    mlApercu();
  }
  function mlApercuPlus() { clearTimeout(ML.apT); var st = mlQ('.mls-ap-st'); if (st) st.textContent = '⏳ mise à jour…'; ML.apT = setTimeout(mlApercu, 1100); }
  function mlApercu() {
    var t = mlType(ML.type), id = ML.type; if (!ML.bg || !t) return;
    var sugg = ML.sugg && ML.sugg.type === id && ML.vueSugg && t.source !== 'n8n_gabarit';
    var contenu = sugg ? { sujet: ML.sugg.p.sujet, blocs: ML.sugg.p.blocs, mise_en_page: mlB().mise_en_page } : mlContenu(id);
    var cle = id + '|' + (t.source === 'n8n_gabarit' ? 'gf' : JSON.stringify(contenu));
    var montrer = function (A) {
      if (!ML.bg || ML.type !== id) return;
      var f = mlQ('.mls-if'), st = mlQ('.mls-ap-st'), sj = mlQ('.mls-sujet-ap');
      if (A.err) { if (st) st.textContent = ''; var c = mlQ('.mls-cadre'); if (c) c.innerHTML = mlErreur(A.err) + '<button type="button" class="btn small" data-mls="apercu-reessayer">↻ Réessayer</button>'; return; }
      if (sj) sj.innerHTML = 'Objet : <b>' + esc(A.sujet || '') + '</b>';
      if (f && f.getAttribute('data-cle') !== cle) { f.setAttribute('data-cle', cle); f.srcdoc = A.html || ''; }
      if (st) st.textContent = '';
    };
    if (ML.ap[cle]) { montrer(ML.ap[cle]); return; }
    var seq = ++ML.apSeq, st0 = mlQ('.mls-ap-st'); if (st0) st0.textContent = '⏳ mise à jour…';
    mlApi({ action: 'apercu', type: id, contenu: contenu }).then(function (r) {
      if (r.abort || seq !== ML.apSeq) return;
      var A = r.ok ? { html: r.html, sujet: r.sujet } : { err: r.why };
      if (r.ok) ML.ap[cle] = A;
      montrer(A);
    });
  }

  // ---------- événements ----------
  function mlSaisie(e) {
    var el = e.target; if (!el || !ML.bg) return;
    var B = mlB();
    if (el.classList && el.classList.contains('mls-ed')) { mlLire(el); mlModifie(); return; }
    if (el.id === 'wl-mls-sujet') { B.sujet = el.value; var c = mlQ('#wl-mls-cpt'), bs = mlQ('.mls-bs'); if (c) c.textContent = el.value.length + ' car.'; if (bs) bs.textContent = el.value || '(sans objet)'; mlModifie(); return; }
    if (el.id === 'wl-ml-consigne') { ML.consigne[ML.type] = el.value; return; }
    if (el.id === 'wl-mls-email') { ML.email = el.value.trim(); return; }
    if (el.id === 'wl-ml-note') { ML.note = el.value; return; }
    var bt = el.getAttribute('data-mls-btn');
    if (bt) { var i = Number(el.getAttribute('data-i')), b = B.blocs[i]; if (b) { b[bt] = el.value; if (bt === 'label') { var s = el.closest('.mls-b').querySelector('.mls-btn'); if (s) s.textContent = el.value || 'Texte du bouton'; } mlModifie(); } return; }
    var em = el.getAttribute('data-mls-e');
    if (em) { B.emplacements = B.emplacements || {}; B.emplacements[em] = el.value; var cpt = mlQ('[data-mls-cpt="' + em + '"]'), d = (mlType(ML.type).emplacements || []).filter(function (x) { return x.id === em; })[0]; if (cpt && d) cpt.textContent = el.value.length + ' / ' + d.max; mlEnteteMaj(); }
  }
  function mlChange(e) {
    var el = e.target; if (!el || !ML.bg) return;
    if (el.getAttribute('data-mls-type')) { mlStudio(el.value); return; }
    if (el.getAttribute('data-mls-forme')) { mlForme(el.value); return; }
    var k = el.getAttribute('data-mls-reg'); if (k) { var d = mlReg(k), v = d && d.type === 'nombre' ? Math.round(Number(el.value)) : el.value; mlRegler(k, v); }
  }
  function mlDemanderFermer() { mlFermer(); if (mlTypes().some(function (x) { return ML.brouillon[x.id] && mlSale(x.id); })) toast('Vos modifications non enregistrées sont gardées tant que la page reste ouverte.'); }
  function mlClic(e) {
    var b = e.target.closest && e.target.closest('[data-mls]');
    if (!b) { if (e.target === ML.bg) mlDemanderFermer(); return; }
    if (b.disabled) return;
    var a = b.getAttribute('data-mls'), t = mlType(ML.type), B = mlB(), i = Number(b.getAttribute('data-i')), k = b.getAttribute('data-k');
    e.preventDefault();
    if (a === 'fermer') { mlDemanderFermer(); return; }
    if (a === 'recharger') { mlCharger(true); return; }
    if (a === 'onglet') { ML.onglet = k; mlOnglets(); mlGauche(); if (k === 'apercu') mlApercu(); return; }
    if (a === 'ecran') { ML.ecran = k; var c = mlQ('.mls-cadre'); if (c) c.className = 'mls-cadre ' + k; Array.prototype.forEach.call(ML.bg.querySelectorAll('[data-mls="ecran"]'), function (x) { x.classList.toggle('on', x.getAttribute('data-k') === k); }); return; }
    if (a === 'apercu-reessayer') { mlDroite(true); return; }
    if (a === 'fmt') { var ed = mlSelRemettre(); if (!ed) { toast('Sélectionnez d’abord du texte dans la feuille', true); return; } document.execCommand(k); mlLire(ed); mlModifie(); return; }
    if (a === 'lien') { mlLienOuvrir(); return; }
    if (a === 'lien-ok') { mlLienOk(false); return; }
    if (a === 'lien-retirer') { mlLienOk(true); return; }
    if (a === 'lien-annuler') { ML.lien = null; mlLienBarre(); return; }
    if (a === 'ajout-menu') { ML.menu = !ML.menu; mlGauche(); return; }
    if (a === 'ajout') { mlAjouter(k, b.getAttribute('data-fin') ? null : ML.focus); return; }
    if (a === 'haut' && i > 0) { var x = B.blocs.splice(i, 1)[0]; B.blocs.splice(i - 1, 0, x); ML.focus = i - 1; mlRemplir(); mlModifie(); return; }
    if (a === 'bas' && i < B.blocs.length - 1) { var y = B.blocs.splice(i, 1)[0]; B.blocs.splice(i + 1, 0, y); ML.focus = i + 1; mlRemplir(); mlModifie(); return; }
    if (a === 'suppr') {
      var bb = B.blocs[i], fin = function () { B.blocs.splice(i, 1); ML.focus = -1; mlRemplir(); mlModifie(); };
      if (bb && bb.t === 'raw') confirmer('Retirer ce bloc Ghost (image, carte…) ? Il ne pourra être recréé que dans Ghost.').then(function (ok) { if (ok) fin(); }); else fin();
      return;
    }
    if (a === 'mep') { B.mise_en_page = k; mlGauche(); mlModifie(); return; }
    if (a === 'defaut') { var de = (t.emplacements || []).filter(function (x) { return x.id === k; })[0]; if (de) { B.emplacements = B.emplacements || {}; B.emplacements[k] = de.defaut; mlGauche(); mlEnteteMaj(); } return; }
    if (a === 'reg-sw') { var E = ML.etat[ML.type]; mlRegler(k, !(E && E.reglages && E.reglages[k])); return; }
    if (a === 'reg-moins' || a === 'reg-plus') { var E2 = ML.etat[ML.type], v0 = Number((E2 && E2.reglages && E2.reglages[k]) || 0); mlRegler(k, v0 + (a === 'reg-plus' ? 1 : -1)); return; }
    if (a === 'dicter') { if (ML_DICTEE.actif()) ML_DICTEE.arreter(); else ML_DICTEE.demarrer(); return; }
    if (a === 'annuler') { confirmer('Revenir à la version enregistrée ? Vos modifications de ce mail seront perdues.').then(function (ok) { if (!ok) return; ML.brouillon[ML.type] = JSON.parse(JSON.stringify(mlOrigine(ML.type))); ML.focus = -1; mlTout(); }); return; }
    if (a === 'vue-sugg') { ML.vueSugg = k === '1'; mlGauche(); mlDroite(true); if (ML.vueSugg && window.innerWidth < 1000) { ML.onglet = 'apercu'; mlOnglets(); } return; }
    if (a === 'ignorer') { ML.sugg = null; ML.vueSugg = false; mlOnglets(); mlGauche(); mlDroite(true); return; }
    if (a === 'appliquer' && ML.sugg) {
      var P = ML.sugg.p;
      if (t.source === 'n8n_gabarit') B.emplacements = Object.assign({}, B.emplacements, P.emplacements); else { B.sujet = P.sujet; B.blocs = P.blocs; }
      ML.sugg = null; ML.vueSugg = false; ML.onglet = 'ecrire'; mlTout(); toast('Version de Julien reprise dans l’éditeur : relisez, testez puis enregistrez'); return;
    }
    if (a === 'suggerer') {
      ML.occupe = 'sugg'; mlGauche();
      mlApi({ action: 'suggerer', type: ML.type, contenu: mlContenu(), consigne: ML.consigne[ML.type] || '' }).then(function (r) {
        ML.occupe = ''; if (r.abort || !ML.bg) return;
        if (!r.ok) { mlGauche(); toast(r.why || 'proposition impossible', true); return; }
        ML.sugg = { type: ML.type, p: r.proposition }; ML.vueSugg = t.source !== 'n8n_gabarit'; mlOnglets(); mlGauche(); mlDroite(true);
      });
      return;
    }
    if (a === 'test-ouvrir') { ML.testOuvert = true; mlEntete(); var inp = mlQ('#wl-mls-email'); if (inp) inp.focus(); return; }
    if (a === 'test-fermer') { ML.testOuvert = false; mlEntete(); return; }
    if (a === 'test') {
      var mail = String((mlQ('#wl-mls-email') || {}).value || '').trim(); ML.email = mail;
      if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/i.test(mail)) { toast('Adresse de test invalide', true); return; }
      confirmer('Envoyer un test de « ' + t.nom + ' » à ' + mail + ' ?').then(function (ok) {
        if (!ok) return; ML.occupe = 'test'; mlEntete();
        mlApi({ action: 'test', type: ML.type, email: mail, confirme: true, contenu: mlContenu() }).then(function (r) { ML.occupe = ''; if (r.abort || !ML.bg) return; if (!r.ok) { mlEntete(); toast(r.why || 'test non envoyé', true); return; } ML.testOuvert = false; mlEntete(); toast('📨 Test envoyé à ' + r.envoye); });
      });
      return;
    }
    if (a === 'enregistrer') {
      confirmer(t.source === 'n8n_gabarit' ? 'Enregistrer ces textes ? Ils s’appliqueront au prochain Grand Format.' : 'Enregistrer « ' + t.nom + ' » ? Ghost reçoit cette version : les prochains envois (site et leads Meta) l’utiliseront.').then(function (ok) {
        if (!ok) return; ML.occupe = 'save'; mlEntete();
        var id = ML.type;
        mlApi({ action: 'enregistrer', type: id, contenu: mlContenu(id), note: ML.note || '' }).then(function (r) {
          ML.occupe = ''; if (r.abort || !ML.bg) return;
          if (!r.ok) { mlEntete(); toast(r.why || 'enregistrement impossible', true); return; }
          toast('💾 ' + (r.effet || 'enregistré')); ML.note = ''; ML.versions = null; delete ML.brouillon[id]; delete ML.etat[id]; mlCharger(true);
        });
      });
      return;
    }
    if (a === 'restaurer') {
      mlApi({ action: 'restaurer', type: ML.type, version_id: b.getAttribute('data-id') }).then(function (r) {
        if (r.abort || !ML.bg) return; if (!r.ok) { toast(r.why || 'version introuvable', true); return; }
        var C = r.contenu || {}; ML.brouillon[ML.type] = t.source === 'n8n_gabarit' ? { emplacements: C.emplacements || {} } : { sujet: C.sujet, blocs: C.blocs || [], mise_en_page: C.mise_en_page || 'ghost' };
        ML.onglet = 'ecrire'; ML.focus = -1; mlTout(); toast('Version chargée dans l’éditeur : relisez puis « 💾 Enregistrer » pour l’appliquer');
      });
    }
  }
  var ML_DICTEE = !PHL.dictee ? { dispo: false, demarrer: function () {}, arreter: function () {}, actif: function () { return false; } } : PHL.dictee({
    champ: function () { return mlQ('#wl-ml-consigne'); },
    lang: function () { return LS.get('wl-dictee-lang') || 'fr-FR'; },
    brouillon: function (t) { ML.consigne[ML.type] = t; },
    etat: function (on) { var b = mlQ('[data-mls="dicter"]'); if (b) { b.classList.toggle('on', on); b.textContent = on ? '⏹️ Arrêter' : '🎙️ Dicter'; } },
    verrou: function (on) { var t = mlQ('#wl-ml-consigne'); if (t) { t.disabled = on; t.classList.toggle('wl-mef', on); } },
    toast: function (t, bad) { toast(t, bad); },
    formaterActif: function () { return LS.get('wl-mef') !== '0'; },
    miseEnForme: function (dit) { return pushApi({ action: 'dictee', texte: dit }).then(function (r) { return r && r.ok ? r.texte : ''; }); }
  });
  // Exécuteur de page de la capacité « mails_marketing » (☎️ de Julien · Marketing) : ouvre le studio sur le bon mail, consigne prête.
  function mlOuvrir(p) {
    if (!D().me.chef) return Promise.resolve({ ok: false, why: 'réservé au rédacteur en chef' });
    var id = p && mlType(p.type) ? p.type : null;
    if (id && p.consigne) { ML.consigne[id] = String(p.consigne); ML.onglet = 'julien'; }
    if (S.panel !== 'mk') openPanel('mk');
    mlStudio(id || ML.type);
    return Promise.resolve({});
  }
  function panelParams() {
    var me = D().me, P = S.params, lg = S.sigLang || 'fr';
    var h = head('⚙️', 'Paramètres', esc(me.nom) + ' · ' + esc(me.titre || '')) + '<div class="pb">';
    if (!P) { chargerParams(); return h + '<p class="muted">Chargement…</p></div>'; }
    var push = !!S.pushOk, perm = (typeof Notification !== 'undefined') ? Notification.permission : 'default';
    // Paramètres en sections (24/10/2026) : un onglet à la fois pour le rédacteur en chef (la page était devenue trop longue).
    var SEC = me.chef ? [['moi', '👤 Mon compte'], ['equipe', '👥 Équipe'], ['boites', '✉️ Boîtes mail'], ['kb', '📚 Connaissances'], ['argent', '🧾 Pièces & factures'], ['radar', '📡 Radar']] : [['moi', '👤 Mon compte']];
    var st = S.setTab || LS.get('wl-set-tab') || 'moi'; if (!SEC.some(function (x) { return x[0] === st; })) st = 'moi';
    var H = { moi: '', equipe: '', boites: '', kb: '', argent: '', radar: '' }, h0 = h; h = '';
    h += '<div class="set"><div class="set-h"><div><b>🔔 Notifications sur ce navigateur</b><div class="set-s">' + (push ? 'Actives : messages de l’Interphone, réponses des chercheurs, pièces.' : perm === 'denied' ? 'Bloquées par le navigateur : autorisez les notifications pour posthumain.com dans les réglages du site, puis réactivez ici.' : 'Désactivées.') + '</div></div>' + sw('set-push', push) + '</div>' +
      (push ? '<button class="btn small" data-act="push">Envoyer une notification de test</button>' : '') + '</div>';
    var d = S.sigDraft || { fr: '', en: '' };
    h += '<div class="set"><div class="set-h"><div><b>✍️ Signature des mails</b><div class="set-s">Ajoutée automatiquement en bas de chaque mail, dans la langue du mail.</div></div></div>' +
      '<div class="seg"><button class="' + (lg === 'fr' ? 'on' : '') + '" data-act="sig-lang" data-id="fr">Français</button><button class="' + (lg === 'en' ? 'on' : '') + '" data-act="sig-lang" data-id="en">English</button></div>' +
      '<div class="tb"><button data-act="sig-cmd" data-id="bold" title="Gras"><b>B</b></button><button data-act="sig-cmd" data-id="italic" title="Italique"><i>I</i></button><button data-act="sig-cmd" data-id="underline" title="Souligné"><u>U</u></button><button data-act="sig-cmd" data-id="link" title="Lien">🔗</button><button data-act="sig-cmd" data-id="removeFormat" title="Effacer la mise en forme">⌫</button></div>' +
      '<div class="sig-ed" id="wl-sig" contenteditable="true" spellcheck="true">' + (d[lg] || '') + '</div>' +
      '<div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn go" data-act="sig-save">Enregistrer les deux signatures</button><button class="btn small" data-act="sig-reset">Rétablir la signature par défaut</button></div></div>';
    var dl = LS.get('wl-dictee-lang') || 'fr-FR', mef = LS.get('wl-mef') !== '0';
    h += '<div class="set"><div class="set-h"><div><b>🎙️ Dictée</b><div class="set-s">Langue reconnue par le micro de l’Interphone.</div></div>' +
      '<select class="in" id="wl-dl" style="width:auto"><option value="fr-FR"' + (dl === 'fr-FR' ? ' selected' : '') + '>Français</option><option value="en-US"' + (dl === 'en-US' ? ' selected' : '') + '>English</option></select></div>' +
      '<div class="set-h" style="margin-top:12px"><div><b>Mise en forme automatique</b><div class="set-s">Ponctuation et majuscules corrigées après la dictée (le champ se grise une à deux secondes).</div></div>' + sw('set-mef', mef) + '</div></div>';
    H.moi += h; h = '';
    if (me.chef) {
      var FR = S.factures || {};
      h += '<div class="set"><b>🧾 Tarifs des factures</b><div class="set-s" style="margin:4px 0 10px">Appliqués à la prochaine facture générée (les factures déjà émises gardent leur tarif, sauf ajustement).</div>' +
        '<div class="row" style="gap:10px;flex-wrap:wrap;align-items:center">Enquête premium <input class="in" id="wl-tp" value="' + String(FR.tarif_premium != null ? FR.tarif_premium : '').replace('.', ',') + '" inputmode="decimal" style="width:80px"> € · Article standard <input class="in" id="wl-ts" value="' + String(FR.tarif_standard != null ? FR.tarif_standard : '').replace('.', ',') + '" inputmode="decimal" style="width:80px"> € <button class="btn small" data-act="fa-tarifs">Enregistrer</button></div></div>';
      if (!S.factures) chargerFactures();
    }
    if (me.chef) {
      var wm = P.webmails || [];
      h += '<div class="set"><b>🛡️ Contrôle des pièces</b><div class="set-s" style="margin:4px 0 10px">Réponses venant de ces messageries gratuites : pièces mises « à vérifier » (vous validez). Tout est décoché par défaut, car beaucoup de gens sérieux ont une adresse Gmail ou Outlook.</div>' +
        WEBMAILS.map(function (g, k) { var on = g[1].every(function (d) { return wm.indexOf(d) >= 0; }); return '<label class="chk"><input type="checkbox" data-wm="' + k + '"' + (on ? ' checked' : '') + '> ' + esc(g[0]) + ' <span class="set-s">' + esc(g[1].join(', ')) + '</span></label>'; }).join('') + '</div>';
    }
    if (me.chef) h += '<div class="set' + (P.recompense ? ' hot' : '') + '"><div class="set-h"><div><b>🧪 Mode récompense (test)</b><div class="set-s">Vous gagnez des pièces comme une rédactrice (votre caisse apparaît chez le Comptable) : comptabiliser, demander le paiement, cocher la facture, tout fonctionne pour vous-même et les notifications vous arrivent.</div></div>' + sw('set-rec', !!P.recompense) + '</div></div>';
    H.argent += h; h = '';
    if (me.chef) {
      var ALr = S.alertes; if (!ALr) chargerAlertes();
      h += '<div class="set"><div class="set-h"><div><b>📡 Résumé du Radar le matin</b><div class="set-s">Une notification sur votre téléphone quand le Radar du matin a noté les sujets du jour. Désactivé par défaut ; le résumé arrive toujours sur Telegram.</div></div>' + sw('set-radar', !!(ALr && ALr.radar_matin), !ALr) + '</div></div>';
    }
    H.radar += h; h = '';
    if (me.chef && st === 'equipe') H.equipe += eqSection() + consSection();
    if (me.chef && st === 'boites') H.boites += bxSection();
    if (me.chef && st === 'kb') H.kb += kbSection(); // 📚 Base de connaissances : composant monté par kbRattacher() seulement sur son onglet
    var adr = ({ jonathan: 'jonathan.paiano@posthumain.com', valisoa: 'valisoa.rasolofo@posthumain.com' })[me.id] || '';
    h += '<div class="set"><b>👤 Compte</b><div class="set-s" style="margin-top:6px">' + esc(me.nom) + ' · ' + esc(me.titre || '') + (adr ? '<br>Mails envoyés depuis <b>' + esc(adr) + '</b>' : '') + '</div>' +
      '<div class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap"><button class="btn small" data-act="ob-refaire">🎓 Refaire l’onboarding</button>' +
      (me.chef ? '<button class="btn small" data-act="ob-journaliste">🎓 Voir l’onboarding comme une journaliste</button>' : '') +
      '<button class="btn small" data-act="deconnexion">🚪 Se déconnecter</button></div></div>';
    H.moi += h;
    var onglets = SEC.length > 1 ? '<div class="kb-tabs set-tabs" role="tablist">' + SEC.map(function (x) { return '<button type="button" class="kb-tab' + (x[0] === st ? ' on' : '') + '" role="tab" aria-selected="' + (x[0] === st) + '" data-act="set-tab" data-id="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' : '';
    return h0 + onglets + (H[st] || H.moi) + '</div>';
  }
  // Tableau de bord du rédacteur en chef : tout est calculé ici depuis les fiches, sauf le coût IA (compté par les coulisses).
  var MOISC = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  function moisDe(d) { var p = new Intl.DateTimeFormat('fr-CA', { timeZone: TZ, year: 'numeric', month: '2-digit' }).format(new Date(d)); return p.slice(0, 7); }
  function moisNom(m) { var x = String(m || '').split('-'); return x.length === 2 ? MOISC[Number(x[1]) - 1] + ' ' + x[0].slice(2) : m; }
  function derniersMois(n) { var out = [], d = new Date(); for (var i = n - 1; i >= 0; i--) { var x = new Date(d.getFullYear(), d.getMonth() - i, 15); out.push(x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0')); } return out; }
  function dateCitation(f) {
    var e = (f.historique || []).filter(function (x) { return /cit|insér/i.test(String(x.e || '')); }).pop();
    return e ? e.t : f.maj;
  }
  function chargerCouts() {
    if (S.coutsP) return S.coutsP;
    var fin = function (r) { S.coutsP = null; S.couts = r && r.ok ? r : { ok: false, why: (r && r.why) || 'indisponible' }; if (S.panel === 'compta') paintPanel(); };
    S.coutsP = S.call({ mode: 'couts', data: '{}' }).then(function (r) { if (r && r.ok) return r; return pushApi({ action: 'couts' }); }, function () { return pushApi({ action: 'couts' }); }).then(fin, function () { fin(null); });
    return S.coutsP;
  }
  function barres(rows, fmt) {
    var mx = Math.max.apply(null, rows.map(function (r) { return r[1]; }).concat([0.0001]));
    return '<div class="bars">' + rows.map(function (r) { return '<div class="bar"><span class="lb">' + esc(r[0]) + '</span><span><i style="width:' + Math.round(100 * r[1] / mx) + '%"></i></span><em>' + esc(fmt(r[1])) + '</em></div>'; }).join('') + '</div>';
  }
  function bordHTML() {
    var fs = (D().fiches || []).filter(function (f) { return !estTestM(f.redacteur); }), mc = moisDe(Date.now()); // comptes de test hors totaux (23/10/2026)
    var env = fs.filter(function (f) { return f.envoye_le; }), envM = env.filter(function (f) { return moisDe(f.envoye_le) === mc; });
    var rep = env.filter(function (f) { return f.reponse_le; });
    var delais = rep.map(function (f) { return new Date(f.reponse_le) - new Date(f.envoye_le); }).filter(function (x) { return x > 0; });
    var moy = delais.length ? delais.reduce(function (a, b) { return a + b; }, 0) / delais.length : 0;
    var delaiTxt = !delais.length ? '—' : moy < 864e5 ? Math.max(1, Math.round(moy / 36e5)) + ' h' : (moy / 864e5).toFixed(1).replace('.', ',') + ' j';
    var cites = fs.filter(function (f) { return f.statut === 'inséré'; });
    var nRel = fs.reduce(function (a, f) { return a + (Number(f.relances) || 0); }, 0), nReb = fs.filter(estRebond).length;
    var kpi = function (v, l) { return '<div class="kpi"><b>' + v + '</b><span>' + l + '</span></div>'; };
    var h = '<p class="muted">Vue d’ensemble des demandes d’interview de toute la rédaction (fiches non archivées).</p><div class="kpis">' +
      kpi(envM.length, 'demandes envoyées en ' + moisNom(mc) + ' · ' + env.length + ' au total') +
      kpi(env.length ? Math.round(100 * rep.length / env.length) + ' %' : '—', 'taux de réponse (' + rep.length + '/' + env.length + ')') +
      kpi(delaiTxt, 'délai moyen de réponse') +
      kpi(cites.length, 'citations insérées') +
      kpi(nRel, 'relance' + pl(nRel) + ' envoyée' + pl(nRel)) +
      kpi(nReb, 'adresse' + pl(nReb) + ' invalide' + pl(nReb)) + '</div>';
    h += inscriptionsHTML();
    var ms = derniersMois(6);
    h += '<div class="cz-t">✅ Citations insérées par mois</div>' + barres(ms.map(function (m) { return [moisNom(m), cites.filter(function (f) { return moisDe(dateCitation(f)) === m; }).length]; }), function (v) { return String(v); });
    var parArt = {}; cites.forEach(function (f) { var k = f.article_titre || 'Sans article'; parArt[k] = (parArt[k] || 0) + 1; });
    var ta = Object.keys(parArt).map(function (k) { return [k, parArt[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 6);
    if (ta.length) h += '<div class="cz-t">📰 Citations par article</div>' + barres(ta, function (v) { return String(v); });
    var parW = {}; env.forEach(function (f) { var k = membre(f.redacteur).nom; parW[k] = parW[k] || [0, 0]; parW[k][0]++; if (f.reponse_le) parW[k][1]++; });
    var tw = Object.keys(parW);
    if (tw.length > 1) h += '<div class="cz-t">👥 Par journaliste</div><div class="bars">' + tw.map(function (k) { return '<div class="bar"><span class="lb">' + esc(k) + '</span><span class="muted" style="font-size:13px">' + parW[k][0] + ' envoyée' + pl(parW[k][0]) + ' · ' + parW[k][1] + ' réponse' + pl(parW[k][1]) + '</span><em>' + Math.round(100 * parW[k][1] / parW[k][0]) + ' %</em></div>'; }).join('') + '</div>';
    // coût IA
    var C = S.couts;
    h += '<div class="cz-t">🤖 Coût IA</div>';
    if (!C) { chargerCouts(); h += '<p class="muted">Calcul en cours…</p>'; }
    else if (!C.ok) h += '<p class="muted">Le compteur de coût n’est pas encore disponible (' + esc(C.why || 'indisponible') + ').</p>';
    else {
      var eu = function (v) { return (Math.round(Number(v || 0) * 100) / 100).toFixed(2).replace('.', ',') + ' €'; };
      var U = C.par_usage || {}, noms = { preparation: '🧠 Préparation', dictee: '🎙️ Dictée', citations: '✅ Citations', prospection: '🔎 Prospection', telephone: '☎️ Téléphone', autre: '· Autre' };
      h += '<div class="kpis">' + kpi(eu(C.total_eur), 'ce mois-ci' + (C.mois ? ' (' + esc(moisNom(C.mois)) + ')' : '')) + '</div>';
      var ru = Object.keys(noms).filter(function (k) { return Number(U[k]) > 0; }).map(function (k) { return [noms[k], Number(U[k])]; });
      if (ru.length) h += barres(ru, eu);
      var pm = (C.par_mois || []).slice(-6);
      if (pm.length) h += '<div class="cz-s" style="margin-top:10px">6 derniers mois</div>' + barres(pm.map(function (x) { return [moisNom(x.mois), Number(x.total_eur) || 0]; }), eu);
    }
    return h;
  }
  function panelCompta() {
    var r = S.pieces || { pieces: [], totaux: {}, soldes: {}, conversions: [] }, me = D().me, tx = Number(r.taux || 0), o = stOf(P('compta'));
    var h = head('🧮', 'Le Comptable', '<span class="led ' + o.s + '"></span>' + esc(o.why)) + '<div class="pb">';
    // Deux onglets : les pièces (caisses, à facturer, barème) et les factures mensuelles.
    var ct = S.ctab === 'factures' ? 'factures' : S.ctab === 'bord' && me.chef ? 'bord' : 'pieces';
    var nf = ((S.factures || {}).factures || []).filter(function (f) { return f.statut !== 'payee'; }).length;
    h += '<div class="seg ctabs"><button data-act="ct-tab" data-id="pieces" class="' + (ct === 'pieces' ? 'on' : '') + '">🪙 Pièces</button><button data-act="ct-tab" data-id="factures" class="' + (ct === 'factures' ? 'on' : '') + '">🧾 Factures' + (nf ? ' · ' + nf : '') + '</button>' +
      (me.chef ? '<button data-act="ct-tab" data-id="bord" class="' + (ct === 'bord' ? 'on' : '') + '">📊 Tableau de bord</button>' : '') + '</div>';
    if (ct === 'factures') return h + facturesHTML() + '</div>';
    if (ct === 'bord') return h + bordHTML() + '</div>';
    if (!S.pieces) return h + '<p class="muted">Le Comptable ouvre ses registres…</p></div>';
    h += '<p class="muted">Chaque parcours complet (interview envoyée depuis le lab, réponse du chercheur, citation insérée dans l’article) rapporte des pièces, rangées dans la caisse de la journaliste.</p>';
    gagnants().forEach(function (w) {
      var so = (r.soldes || {})[w.id] || 0, mien = w.id === me.id, demande = (r.demandes || {})[w.id] === r.mois;
      var peutDemander = mien && so > 0 && Number(r.jour) >= 25 && !demande;
      h += '<div class="caisse"><div class="cz-h"><span>Caisse de <b>' + esc(membre(w.id).nom) + '</b>' + tagTest(w.id) + '</span>' + (demande && so ? '<span class="tag a">💶 paiement demandé</span>' : '') + '</div>' + (w.test ? '<div class="cz-s">🧪 Compte de test : ses pièces et factures ne comptent pas dans les totaux.</div>' : '') +
        '<div class="cz-n">🪙 ' + so + '<small>' + (so ? '≈ ' + eurTxt(so * tx) : 'vide') + '</small></div><div class="cz-s">' + totalPieces(w.id) + ' pièces gagnées depuis le début · ' + eurTxt(tx) + ' la pièce</div>' +
        '<div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap">' +
        (me.chef ? '<button class="btn go" data-act="pc-conv" data-id="' + esc(w.id) + '"' + (so ? '' : ' disabled data-off="1"') + '>📒 Comptabiliser' + (so ? ' ' + eurTxt(so * tx) : '') + '</button><button class="btn small" data-act="pc-raz" data-id="' + esc(w.id) + '"' + (so ? '' : ' disabled data-off="1"') + '>↺ Remettre à zéro</button>' : '') +
        (mien ? '<button class="btn go" data-act="pc-dem"' + (peutDemander ? '' : ' disabled data-off="1"') + '>💶 Demander le paiement</button>' : '') + '</div>' +
        (mien && !peutDemander ? '<div class="cz-s" style="margin-top:6px">' + (!so ? 'Ta caisse est vide pour l’instant.' : demande ? 'Demande envoyée ce mois-ci : Jonathan va comptabiliser.' : 'La demande de paiement s’ouvre le 25 de chaque mois.') + '</div>' : '') + '</div>';
    });
    var af = (r.conversions || []).filter(function (c) { return c.statut === 'a_facturer' && (me.chef || c.membre === me.id); });
    h += '<div class="cz-t">💶 À ajouter à la prochaine facture (' + af.length + ')</div>' + (af.map(function (c) {
      return '<div class="cz-l"><div><b>' + eurTxt(Number(c.montant)) + '</b> · ' + c.pieces + ' pièces · ' + esc(membre(c.membre).nom) + '<div class="cz-s">comptabilisé ' + esc(when(c.created_at)) + (c.note ? ' · ' + esc(c.note) : '') + '</div></div>' +
        '<div class="row" style="gap:6px;margin-top:8px"><input class="in" id="wl-fact-' + c.id + '" placeholder="n° ou date de facture (facultatif)" style="flex:1;min-width:150px"><button class="btn small go" data-act="pc-fact" data-id="' + c.id + '">☑️ Ajouté à la facture</button></div></div>';
    }).join('') || '<p class="muted">Rien à facturer.</p>') + (af.length ? '<p class="cz-s">Une fois cochée, la ligne est archivée et les pièces sont comptées définitivement.</p>' : '');
    var der = (r.pieces || []).filter(function (p) { return me.chef || p.membre === me.id; }).slice(0, 12);
    if (der.length) h += '<div class="cz-t">🪙 Dernières pièces</div>' + der.map(function (p) {
      var st = PST2[p.statut] || ['·', p.statut, ''];
      return '<div class="cz-l"><div><b>' + (p.montant ? '+' + p.montant : '0') + '</b> <span class="tag ' + st[2] + '">' + st[0] + ' ' + esc(st[1]) + '</span>' + (me.chef ? ' · ' + esc(membre(p.membre).nom) : '') + '<div class="cz-s">' + esc(p.contact || '') + ' — ' + esc(p.article_titre || '') + ' · ' + esc(when(p.created_at)) + (me.chef ? '<br>' + esc(p.motif || '') : '') + '</div></div>' +
        (me.chef && (p.statut === 'a_verifier' || excPieces(p)) ? '<div class="row" style="gap:6px;margin-top:6px;flex-wrap:wrap">' + (p.statut === 'a_verifier' ? '<button class="btn small go" data-act="pc-ok" data-id="' + p.id + '">✅ Valider</button><button class="btn small red" data-act="pc-annule" data-id="' + p.id + '">✖️ Annuler</button>' : '') + (excPieces(p) ? '<button class="btn small" data-act="pc-exc" data-id="' + p.id + '">🎁 Faire une exception</button>' : '') + '</div>' : '') + '</div>';
    }).join('');
    h += '<details class="cz-d"><summary>Barème</summary><p>' + barDetail() + '</p></details>';
    if (me.chef && testRec()) h += '<div class="cz-l" style="border-color:rgba(255,176,32,.5)">🧪 <b>Mode récompense (test) actif</b> : vous gagnez aussi des pièces, avec votre propre caisse. Désactivable dans ⚙️ Paramètres.</div>';
    if (me.chef) h += '<details class="cz-d"><summary>Réglages et contrôles (visible par vous seul)</summary><p>Une pièce n’est accordée que si le mail est parti du lab, que la réponse arrive dans le fil de ce mail (en-têtes vérifiés côté serveur ; depuis une autre adresse que celle du chercheur et hors de son domaine : « à vérifier »), et que la citation est insérée depuis le lab. Une seule récompense par fiche ; webmail gratuit, adresse de l’équipe ou réponse très courte → « à vérifier ».</p>' +
      '<div class="row" style="gap:8px;align-items:center">Valeur d’une pièce : <input class="in" id="wl-taux" value="' + String(tx).replace('.', ',') + '" style="width:90px" inputmode="decimal"> € <button class="btn small" data-act="pc-taux">Enregistrer</button></div>' + barEdit('in') + '</details>';
    var arch = (r.conversions || []).filter(function (c) { return c.statut !== 'a_facturer' && (me.chef || c.membre === me.id); });
    if (arch.length) h += '<details class="cz-d"><summary>Archives (' + arch.length + ')</summary>' + arch.map(function (c) {
      return '<div class="cz-l"><b>' + (c.type === 'conversion' ? eurTxt(Number(c.montant)) : '↺ remis à zéro') + '</b> · ' + c.pieces + ' pièces · ' + esc(membre(c.membre).nom) + '<div class="cz-s">' + (c.statut === 'facture' ? '✅ ajouté à la facture ' + esc(when(c.facture_le)) + (c.facture_note ? ' · ' + esc(c.facture_note) : '') : 'remis à zéro ' + esc(when(c.created_at))) + '</div></div>';
    }).join('') + '</details>';
    return h + '</div>';
  }
  // Barème des pièces (31/10/2026) : bonus « avant la première publication » + 3 paliers après publication, réglables par le rédacteur
  // en chef (wl-push action « bareme », clé bareme_pieces = { avant, paliers }). L'ancien format (tableau des 3 paliers) reste lu.
  function barO() {
    var b = (S.pieces || {}).bareme, pl = Array.isArray(b) ? b : b && Array.isArray(b.paliers) ? b.paliers : null;
    if (!pl || pl.length !== 3) pl = [{ pieces: 10, jours: 2 }, { pieces: 5, jours: 4 }, { pieces: 2, jours: 7 }];
    return { avant: b && !Array.isArray(b) && b.avant != null ? Number(b.avant) : 15, paliers: pl };
  }
  function jTxt(n) { return n + ' jour' + (n > 1 ? 's' : ''); }
  function pTxt(n) { return n + ' pièce' + (n > 1 ? 's' : ''); }
  function barDetail() {
    var o = barO(), b = o.paliers;
    return 'Citation insérée <b>avant la première publication</b> de l’article (sans délai : tout le parcours est fait avant la mise en ligne) : <b>' + pTxt(o.avant) + '</b><br>' +
      'jusqu’à ' + jTxt(b[0].jours) + ' après la première publication : <b>' + pTxt(b[0].pieces) + '</b><br>jusqu’à ' + jTxt(b[1].jours) + ' : <b>' + pTxt(b[1].pieces) + '</b><br>jusqu’à ' + jTxt(b[2].jours) + ' : <b>' + pTxt(b[2].pieces) + '</b><br>au-delà de ' + jTxt(b[2].jours) + ' : 0, ce sera pour la prochaine fois.<br>' +
      '<span class="muted">Un article déjà publié puis remis en brouillon compte comme publié : le délai part de sa première publication.</span>';
  }
  function barLigne() {
    var o = barO(), b = o.paliers;
    return 'avant la première publication de l’article (sans délai) → <b>' + pTxt(o.avant) + '</b> · jusqu’à ' + jTxt(b[0].jours) + ' après → <b>' + b[0].pieces + '</b> · jusqu’à ' + jTxt(b[1].jours) + ' → <b>' + b[1].pieces + '</b> · jusqu’à ' + jTxt(b[2].jours) + ' → <b>' + b[2].pieces + '</b> · au-delà de ' + jTxt(b[2].jours) + ' → 0 (ce sera pour la prochaine). Un article dépublié puis republié garde sa date de première publication.';
  }
  function barEdit(cls) {
    var o = barO(), b = o.paliers, inp = function (id, v) { return '<input class="' + cls + '" id="' + id + '" value="' + v + '" style="width:64px;margin:0" inputmode="numeric">'; };
    return '<div style="margin:10px 0 4px"><b>Barème des pièces</b></div>' +
      '<div class="row" style="gap:6px;align-items:center;margin:4px 0">' + inp('wl-bav', o.avant) + ' pièces si la citation est insérée avant la première publication (pas de délai)</div>' +
      '<div class="muted" style="font-size:13px;margin:8px 0 2px">Après la première publication :</div>' +
      [0, 1, 2].map(function (k) { return '<div class="row" style="gap:6px;align-items:center;margin:4px 0">' + inp('wl-bp' + k, b[k].pieces) + ' pièces jusqu’à ' + inp('wl-bj' + k, b[k].jours) + ' jours</div>'; }).join('') +
      '<div class="muted" style="font-size:13px;margin:4px 0">Au-delà du dernier délai : 0 pièce. Délais de plus en plus longs.</div>' +
      '<button class="btn small" data-act="pc-bareme">Enregistrer le barème</button>';
  }
  function docPieces() {
    var r = S.pieces || { pieces: [], totaux: {} }, me = D().me;
    var h = '<div class="dtop"><span class="em">🪙</span><div><div class="nm">Les pièces de la rédaction</div><div class="st">1 parcours complet et prouvé = des pièces</div></div><span class="x" data-act="close-doc">✕</span></div><div class="paper">';
    var tx = Number(r.taux || 0), e2 = function (n) { return (Math.round(n * 100) / 100).toFixed(2).replace('.', ',') + ' €'; };
    h += '<div class="kick">Les rédactrices</div><div class="lb">' + gagnants().map(function (w) {
      var so = ((r.soldes || {})[w.id]) || 0;
      return '<div style="flex-wrap:wrap;gap:8px"><span><b>' + esc(w.nom) + '</b><br><span class="muted" style="font-size:13px">' + totalPieces(w.id) + ' pièces gagnées au total</span></span><span style="text-align:right"><b>🪙 ' + so + '</b> à convertir<br><span class="muted" style="font-size:13px">soit ' + e2(so * tx) + '</span></span>' +
        (me.chef && so ? '<span class="acts" style="width:100%;margin:6px 0 0"><button class="go" data-act="pc-conv" data-id="' + esc(w.id) + '">💶 Convertir en ' + e2(so * tx) + ' (prochaine facture)</button><button data-act="pc-raz" data-id="' + esc(w.id) + '">↺ Remettre à zéro</button></span>' : '') + '</div>';
    }).join('') + '</div>';
    if (me.chef) h += '<div class="row" style="gap:8px;align-items:center;margin:-4px 0 14px;font-size:14px">Valeur d’une pièce : <input class="pin" id="wl-taux" value="' + String(tx).replace('.', ',') + '" style="width:90px;margin:0" inputmode="decimal"> € <button class="btn small" data-act="pc-taux">Enregistrer</button></div><div style="margin:-6px 0 14px;font-size:14px">' + barEdit('pin') + '</div>';
    var cs = r.conversions || [];
    if (cs.length) {
      var conf = cs.filter(function (c) { return c.statut === 'facture'; }).reduce(function (a, c) { return a + Number(c.montant); }, 0), att = cs.filter(function (c) { return c.statut === 'a_facturer'; }).reduce(function (a, c) { return a + Number(c.montant); }, 0);
      h += '<h2>Comptabilité</h2><p class="muted" style="font-size:14px">' + e2(att) + ' à ajouter à une facture · ' + e2(conf) + ' déjà ajoutés aux factures</p>' + cs.map(function (c) {
        var mine = c.membre === me.id;
        var st = c.statut === 'a_facturer' ? '<span class="tag a">💶 à ajouter à la prochaine facture</span>' : c.statut === 'facture' ? '<span class="tag g">✅ ajouté à la facture ' + esc(when(c.facture_le)) + (c.facture_note ? ' · ' + esc(c.facture_note) : '') + '</span>' : '<span class="tag">↺ remis à zéro</span>';
        return '<div class="pc"><div><b>' + (c.type === 'conversion' ? e2(Number(c.montant)) : '—') + '</b> · ' + c.pieces + ' pièces' + (c.type === 'conversion' ? ' à ' + e2(Number(c.taux)) : '') + ' · ' + esc(membre(c.membre).nom) + ' · ' + esc(when(c.created_at)) + '</div><div style="margin-top:4px">' + st + '</div>' + (c.note ? '<div class="muted" style="font-size:13px">Note : ' + esc(c.note) + '</div>' : '') +
          (c.statut === 'a_facturer' && (mine || me.chef) ? '<div class="row" style="gap:6px;margin-top:8px;align-items:center"><input class="pin" id="wl-fact-' + c.id + '" placeholder="n° ou date de la facture (facultatif)" style="flex:1;min-width:160px;margin:0"><button class="btn small go" data-act="pc-fact" data-id="' + c.id + '">✅ ' + (mine ? 'Je l’ai ajouté à ma facture' : 'Marquer comme facturé') + '</button></div>' : '') + '</div>';
      }).join('');
    }
    h += '<details' + ((r.pieces || []).length ? '' : ' open') + '><summary>Comment on gagne des pièces</summary><ol style="font-size:15px">' +
      '<li>La demande d’interview part <b>depuis le lab</b> (pas d’un autre logiciel).</li>' +
      '<li>Le chercheur <b>répond à ce mail</b> : le Courrier le reconnaît grâce aux en-têtes techniques du fil, impossibles à imiter. Une réponse collée à la main ne compte pas.</li>' +
      '<li>Sa citation est <b>insérée dans l’article depuis le lab</b>, et Ghost l’accepte.</li></ol>' +
      '<p style="font-size:15px"><b>Barème :</b> ' + barLigne() + '</p>' +
      '<p style="font-size:15px"><b>🖼️ Bonus photo :</b> 1 pièce quand vous choisissez et validez la photo d’un contact qui a répondu, pour son encart interview (une fois par fiche). Vérifiez bien que c’est la bonne personne : le rédacteur en chef est prévenu à chaque photo et peut annuler la pièce.</p>' +
      '<p class="muted" style="font-size:13.5px">Contrôles : une seule récompense par fiche ; une adresse de messagerie gratuite (gmail…), une adresse de l’équipe ou une réponse très courte passent en « à vérifier » par le rédacteur en chef.</p></details>';
    h += '<h2>Historique</h2>' + ((r.pieces || []).map(function (p) {
      var st = PST2[p.statut] || ['·', p.statut, ''];
      return '<div class="pc"><div><b>' + (p.montant ? '+' + p.montant : '0') + '</b> <span class="tag ' + st[2] + '">' + st[0] + ' ' + esc(st[1]) + '</span> · ' + esc(membre(p.membre).nom) + '</div>' +
        '<div class="muted" style="font-size:13.5px">' + esc(p.contact || '') + ' — ' + esc(p.article_titre || '') + '<br>' + esc(p.motif || '') + ' · ' + esc(when(p.created_at)) + '</div>' +
        (me.chef && (p.statut === 'a_verifier' || p.statut === 'acquis' || excPieces(p)) ? '<div class="acts" style="margin-top:6px">' + (p.statut === 'a_verifier' ? '<button class="go" data-act="pc-ok" data-id="' + p.id + '">✅ Valider</button>' : '') + (p.statut === 'a_verifier' || p.statut === 'acquis' ? '<button class="red" data-act="pc-annule" data-id="' + p.id + '">✖️ Annuler</button>' : '') + (excPieces(p) ? '<button data-act="pc-exc" data-id="' + p.id + '">🎁 Faire une exception</button>' : '') + '</div>' : '') + '</div>';
    }).join('') || '<p class="muted">Pas encore de pièces : le premier parcours complet arrive bientôt.</p>');
    return h + '</div>';
  }
  function parcoursHTML(f) {
    var w = membre(f.redacteur), chefFiche = w.role === 'chef' && !testRec(), p = pieceDe(f.fiche_id), v = verifiee(f.fiche_id);
    var et = function (on, txt) { return '<span class="pa' + (on ? ' on' : '') + '">' + txt + '</span>'; };
    // 23/10/2026 : message exact selon le vrai cas. Preuve = en-têtes du fil (notre Message-ID), pas l'adresse seule.
    var pv = ((S.pieces && S.pieces.preuves) || {})[f.fiche_id] || null;
    var parCourrier = (f.historique || []).some(function (e) { return e && e.par === 'courrier' && /réponse reçue/.test(String(e.e || '')); });
    var tel = !!(f.reponse && pv && pv.lien === 'telephone');
    var etiq = !f.reponse ? '📬 réponse' : tel ? '📞 réponse par téléphone' : v || !D().me.chef ? '📬 réponse reçue' : parCourrier ? '📬 réponse hors du fil' : '📝 réponse saisie à la main';
    var note = '';
    if (tel) note = 'Réponse reçue par téléphone' + (chefFiche ? '.' : ' : pas de preuve par mail, les pièces éventuelles passent « à vérifier » au Comptable.');
    else if (f.reponse && v && pv && pv.lien === 'meme_domaine') note = 'Réponse reçue dans le fil, depuis ' + pv.de + ' (autre adresse du même domaine que le contact).';
    else if (f.reponse && v && pv && pv.lien === 'autre_adresse') note = 'Réponse reçue dans le fil, depuis ' + pv.de + ' : une autre adresse que celle du contact' + (chefFiche ? '.' : ', les pièces passent « à vérifier » au Comptable.');
    else if (f.reponse && !v && D().me.chef && !chefFiche) note = parCourrier ? 'Réponse reçue hors du fil (sans référence à notre mail) : pas de pièces automatiques.' : 'Réponse ajoutée à la main : pas de pièces automatiques.';
    return '<div class="parc">' + et(!!f.envoye_le, '✉️ envoyée') + '<i></i>' + et(!!f.reponse, etiq) + '<i></i>' + et(f.statut === 'inséré', '✅ citée') +
      (chefFiche ? '' : '<i></i>' + et(p && p.statut === 'acquis', p ? (PST2[p.statut] || ['🪙'])[0] + ' ' + (p.montant || 0) + ' pièces' : '🪙 pièces')) + '</div>' +
      (note ? '<p class="muted" style="margin:4px 0 0;font-size:13px">' + esc(note) + '</p>' : '');
  }

  // Fenêtre de confirmation au style du lab (remplace window.confirm) : titre = première ligne, détail = la suite.
  // Rouge si l'action supprime / archive / abandonne. Entrée = confirmer, Échap ou clic à côté = annuler.
  function confirmer(msg) { return PHL.confirmer(S.root, msg); }
  // ---------- Case « Article publié » (22/10/2026) ----------
  // À côté de chaque bouton qui fait rédiger un mail au chercheur. Cochée par défaut : le mail dit que l'article EST publié
  // (avec son lien s'il est déjà en ligne dans Ghost ; sans lien si c'est encore un brouillon, il le sera le temps que la personne
  // lise et réponde). Décochée : « je prépare un article sur… ». L'état est gardé pendant les rafraîchissements, remis à « cochée »
  // après chaque rédaction.
  var PUB_TIP = 'Article publié|Cochée (par défaut) : le mail dit que l’article est publié et propose d’y ajouter ses réponses — avec le lien s’il est déjà en ligne.|Décochée : le mail parle d’un article en préparation.';
  function pubEtat(k, def) { S.pub = S.pub || {}; return S.pub[k] != null ? S.pub[k] : (def != null ? def : true); }
  function pubBox(k, def) { return '<label class="pubchk" data-stop="1" data-tip="' + esc(PUB_TIP) + '" data-tip-act="Survolez, puis cochez ou décochez"><input type="checkbox" class="pub-in" data-pub="' + esc(k) + '"' + (pubEtat(k, def) ? ' checked' : '') + '><span>Article publié</span></label>'; }
  function pubWrap(k, btn, def) { return '<span class="pubwrap">' + btn + pubBox(k, def) + '</span>'; }
  function pubDe(t, k, def) { var w = t && t.closest && t.closest('.pubwrap'), c = w && w.querySelector('.pub-in'); return c ? !!c.checked : pubEtat(k, def); }
  function pubOubli(k) { if (S.pub) delete S.pub[k]; }
  // Dernier choix mémorisé dans la fiche (historique), pour réécrire un mail dans le même sens.
  function pubFiche(f) { var h = (f && f.historique) || []; for (var j = h.length - 1; j >= 0; j--) if (h[j] && typeof h[j].publie === 'boolean') return h[j].publie; return true; }
  // Confirmation de la préparation express, avec la case (la case peut aussi venir de l'étagère, où il n'y a pas de bouton).
  function confirmerPub(msg, def) {
    return new Promise(function (resolve) {
      var parts = String(msg).split('\n\n'), titre = parts.shift(), detail = parts.join('\n\n');
      masquerTip(); var bg = document.createElement('div'); bg.className = 'cfm-bg';
      bg.innerHTML = '<div class="cfm" role="dialog" aria-modal="true"><div class="cfm-ic">✅</div><div class="cfm-t">' + esc(titre) + '</div>' + (detail ? '<div class="cfm-d">' + esc(detail).replace(/\n/g, '<br>') + '</div>' : '') +
        // 01/12/2026 (Jonathan) : 5 questions à chaque fois, c'était trop et ça effraie les chercheurs. La journaliste choisit :
        // 3 par défaut (actus, quand ça presse), 5 pour les sujets de fond qu'on a le temps de mener (enquêtes proposées par les lecteurs).
        '<label class="cfm-nbq" data-stop="1"><span>Questions par chercheur</span><select class="in nbq-cfm"><option value="3" selected>3 questions · rapide (actus)</option><option value="5">5 questions · sujet de fond (enquêtes des lecteurs)</option></select></label>' +
        '<label class="pubchk cfm-pub" data-stop="1" data-tip="' + esc(PUB_TIP) + '" data-tip-act="Survolez, puis cochez ou décochez"><input type="checkbox" class="pub-cfm"' + (def ? ' checked' : '') + '><span>Article publié</span></label>' +
        '<div class="cfm-a"><button type="button" class="btn" data-cfm="0">Annuler</button><button type="button" class="btn go" data-cfm="1">Préparer</button></div></div>';
      var fin = function (v) { document.removeEventListener('keydown', kd, true); var c = bg.querySelector('.pub-cfm'), pub = c ? !!c.checked : !!def, sq = bg.querySelector('.nbq-cfm'), nb = sq && sq.value === '5' ? 5 : 3; bg.classList.remove('on'); setTimeout(function () { if (bg.parentNode) bg.parentNode.removeChild(bg); }, 180); resolve({ ok: v, publie: pub, nb: nb }); };
      var kd = function (e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fin(false); } else if (e.key === 'Enter' && !(e.target && e.target.tagName === 'SELECT')) { e.preventDefault(); e.stopPropagation(); fin(true); } };
      bg.addEventListener('click', function (e) { var b = e.target.closest('[data-cfm]'); if (b) { e.stopPropagation(); fin(b.getAttribute('data-cfm') === '1'); } else if (e.target === bg) fin(false); });
      document.addEventListener('keydown', kd, true);
      S.root.appendChild(bg); requestAnimationFrame(function () { bg.classList.add('on'); var b = bg.querySelector('[data-cfm="1"]'); if (b) b.focus(); });
    });
  }
  // Exception du rédacteur en chef sur des pièces (11/11/2026) : créneau manqué de peu, vraie interview par téléphone…
  // Le nombre proposé est celui du dernier palier du barème (ou le montant déjà calculé s'il y en a un), modifiable de 1 à 1000.
  function excPieces(p) { return !!(p && !p.conversion_id && (p.statut === 'manque' || p.statut === 'annule' || p.statut === 'a_verifier')); }
  function excDefaut(p) { var b = barO().paliers; return Number(p && p.montant) > 0 ? Number(p.montant) : Number(b[b.length - 1].pieces) || 1; }
  function confirmerException(p) {
    return new Promise(function (resolve) {
      var def = excDefaut(p), b = barO().paliers, der = b[b.length - 1];
      masquerTip(); var bg = document.createElement('div'); bg.className = 'cfm-bg';
      bg.innerHTML = '<div class="cfm" role="dialog" aria-modal="true"><div class="cfm-ic">🎁</div><div class="cfm-t">Faire une exception pour ' + esc(membre(p.membre).nom) + ' ?</div>' +
        '<div class="cfm-d">' + esc(p.contact || '') + (p.article_titre ? ' — ' + esc(p.article_titre) : '') + '<br><span style="opacity:.75">' + esc(p.motif || '') + '</span><br><br>Proposé : le dernier palier du barème (' + pTxt(Number(der.pieces)) + ' jusqu’à ' + jTxt(Number(der.jours)) + '). Vous pouvez en donner plus ou moins.</div>' +
        '<div style="display:flex;flex-wrap:nowrap;gap:10px;align-items:center;justify-content:center;margin:0 0 14px"><input class="in" id="wl-exc-n" type="number" min="1" max="1000" step="1" value="' + def + '" style="width:96px!important;max-width:96px!important;flex:0 0 96px!important;margin:0!important;text-align:center;font-size:18px!important" inputmode="numeric"><span style="font-size:15px">pièces</span></div>' +
        '<div class="cfm-a"><button type="button" class="btn" data-cfm="0">Annuler</button><button type="button" class="btn go" data-cfm="1">🎁 Accorder</button></div></div>';
      var fin = function (v) { document.removeEventListener('keydown', kd, true); var i = bg.querySelector('#wl-exc-n'), n = Math.round(Number(i ? String(i.value).replace(',', '.') : def)); bg.classList.remove('on'); setTimeout(function () { if (bg.parentNode) bg.parentNode.removeChild(bg); }, 180); resolve({ ok: v, n: n }); };
      var kd = function (e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fin(false); } else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); fin(true); } };
      bg.addEventListener('click', function (e) { var x = e.target.closest('[data-cfm]'); if (x) { e.stopPropagation(); fin(x.getAttribute('data-cfm') === '1'); } else if (e.target === bg) fin(false); });
      document.addEventListener('keydown', kd, true);
      S.root.appendChild(bg); requestAnimationFrame(function () { bg.classList.add('on'); var i = bg.querySelector('#wl-exc-n'); if (i) { i.focus(); i.select(); } });
    });
  }
  function val(id) { var e = S.root.querySelector('#' + id); return e ? e.value : ''; }
  function act(name, t) {
    var id = t.getAttribute('data-id'), i = Number(t.getAttribute('data-i'));
    if (t.classList && t.classList.contains('ld')) return; // déjà en cours : pas de double clic
    S.clicking = name + '|' + (id || '');
    setTimeout(function () { S.clicking = null; }, 0);
    if ((name === 'aile' || name === 'studio-doc' || name.indexOf('pc-') === 0) && pcAct(name, t)) return;
    switch (name) {
      case 'refresh': refresh(); break;
      case 'tab': S.tab = t.getAttribute('data-tab'); S.clsr = false; LS.set('wl-tab', S.tab); closePanel(); render(); if (S.tab === 'interphone') ipAllerEnBas(); break;
      case 'ip-grp': ipBasculer(id); break; // Interphone : ouvrir / fermer une période (04/12/2026)
      case 'ip-filtre': S.ipFiltre = id || 'tout'; S.ipOuv = {}; var fl = S.root.querySelector('.ip-f'); if (fl) [].forEach.call(fl.querySelectorAll('button'), function (b) { b.classList.toggle('on', b.getAttribute('data-id') === S.ipFiltre); }); majChat(true); break;
      case 'ip-bas': ipAllerEnBas(true); break;
      case 'articles': openPanel('articles'); break;
      case 'encours': openPanel('encours'); break; // carte « Article en cours » (04/12/2026)
      case 'encours-aucun': S.art = ''; LS.set('wl-article', null); toast('Plus d’article en cours.'); render(); break;
      case 'encours-ip': S.ipLier = true; closePanel(); S.tab = 'interphone'; LS.set('wl-tab', S.tab); render(); ipAllerEnBas(); var ta2 = S.root.querySelector('#wl-msg'); if (ta2) ta2.focus(); break;
      case 'pick-art': pickArt(id); break;
      case 'open-ag': openPanel(t.getAttribute('data-ag').replace(/^j:vide$/, 'chef')); break;
      case 'rd-refresh': S.radar = S.radar && S.radar.ok ? S.radar : null; chargerRadar(); break;
      case 'mb-refresh': chargerMarbre(); chargerJournal(); break;
      case 'rd-choisir': rdAction({ action: 'choisir', id: id, type: val('rd-t-' + id) }, '✍️ Sujet mis en file : il part au prochain passage de l’Usine.'); break;
      case 'rd-retirer': rdAction({ action: 'decocher', id: id }, 'Retiré de la file.'); break;
      case 'rd-up': case 'rd-down':
        var fl7 = ((S.radar || {}).file || []).filter(function (x) { return !x.vote; }).map(function (x) { return x.id; }), all7 = ((S.radar || {}).file || []).map(function (x) { return x.id; });
        var i7 = fl7.indexOf(id), j7 = name === 'rd-up' ? i7 - 1 : i7 + 1;
        if (i7 < 0 || j7 < 0 || j7 >= fl7.length) break;
        var tmp7 = fl7[i7]; fl7[i7] = fl7[j7]; fl7[j7] = tmp7;
        var ordre7 = all7.filter(function (x) { return fl7.indexOf(x) < 0; }).concat(fl7); // un sujet voté éventuellement coché reste devant
        rdAction({ action: 'ordre', ids: ordre7 }); break;
      case 'su-proposer': suProposer(); break;
      case 'su-titre': var U1 = suLire(); if (U1.res && U1.res.titres[+id] != null) { U1.titre = U1.res.titres[+id]; paintPanel(); } break;
      case 'su-angle': var U2 = suLire(); if (U2.res && U2.res.angles[+id]) { U2.angle = U2.res.angles[+id].texte; paintPanel(); } break;
      case 'su-file': suEnvoyer(false); break;
      case 'su-maintenant': suEnvoyer(true); break;
      case 'su-cible': suCible(id); break;
      case 'su-reset': var U3 = suLire(); U3.cible = null; paintPanel(); break;
      case 'rd-ecarter':
        var ck9 = S.clicking; confirmer('Ne pas écrire le sujet choisi par le public ?\n\nIl est retiré de la file de l’Usine. Vous pourrez le remettre tant qu’il n’est pas rédigé.').then(function (ok) { if (!ok) return; S.clicking = ck9; rdAction({ action: 'ecarter', id: id }, 'Sujet du public écarté.'); });
        break;
      case 'rd-remettre': rdAction({ action: 'remettre', id: id }, '↩️ Sujet du public remis en file.'); break;
      case 'rd-relancer':
        var ck10 = S.clicking; confirmer('Lancer un nouveau Radar maintenant ?\n\nL’Usine rassemble les flux et note de nouveaux sujets (quelques minutes). Les sujets du jour non choisis sont archivés.').then(function (ok) { if (!ok) return; S.clicking = ck10;
          radarApi({ action: 'relancer_radar' }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; } toast('📡 ' + (r.why || 'Radar relancé.')); setTimeout(function () { S.radar = null; chargerRadar(); }, 240000); });
        });
        break;
      case 'rd-usine':
        var ck13 = S.clicking; confirmer('Lancer l’Usine maintenant ?\n\nComme /usine sur Telegram : l’Usine rédige le n°1 de la file (sinon le sujet le mieux noté). Le brouillon arrive sur le Marbre d’ici 8 à 10 minutes.\n\nPas deux lancements en 12 minutes, ni pendant un passage programmé (8 h 30, 12 h).').then(function (ok) { if (!ok) return; S.clicking = ck13;
          radarApi({ action: 'lancer_usine' }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; } toast('🏭 ' + (r.why || 'Usine lancée.')); });
        });
        break;
      case 'rd-tab': S.rdTab = id === 'alertes' ? 'alertes' : 'sujets'; if (S.rdTab === 'alertes') chargerAlertes(); paintPanel(); break;
      case 'al-refresh': chargerAlertes(); break;
      case 'al-tout':
      case 'al-lu':
        radarApi(name === 'al-tout' ? { action: 'alertes_lu', tout: true } : id === 'p' ? { action: 'alertes_lu', panne: true } : { action: 'alertes_lu', id: Number(id) }).then(function (r) {
          if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; } chargerAlertes(); });
        if (S.alertes) { (S.alertes.alertes || []).forEach(function (x) { if (name === 'al-tout' || String(x.id) === id) x.lu = true; }); (S.alertes.pannes || []).forEach(function (x) { if (name === 'al-tout' || id === 'p') x.lu = true; });
          S.alertes.non_lues = (S.alertes.alertes || []).filter(function (x) { return !x.lu && !x.test; }).length + (S.alertes.pannes || []).filter(function (x) { return !x.lu; }).length; paintPanel(); paintFloor(); }
        break;
      case 'set-radar':
        var radN = !(S.alertes && S.alertes.radar_matin);
        radarApi({ action: 'reglage_radar', push_radar_matin: radN }).then(function (r) {
          if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; }
          if (S.alertes) S.alertes.radar_matin = !!r.push_radar_matin; toast(r.push_radar_matin ? '📡 Résumé du Radar envoyé sur votre téléphone chaque matin.' : 'Résumé du Radar du matin : notification désactivée.'); paintPanel();
        });
        break;
      case 'sp-valider':
        var s14 = (S.speciaux || []).filter(function (x) { return String(x.id) === id; })[0], ck14 = S.clicking;
        confirmer('Valider le Best-of ?\n\n' + (s14 ? (s14.titre || '') + '\n\n' : '') + 'L’envoi est programmé exactement comme avec le lien « Valider » de Telegram. Relisez d’abord le brouillon dans Ghost.').then(function (ok) { if (!ok) return; S.clicking = ck14;
          radarApi({ action: 'valider_special', id: Number(id) }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; } toast('✅ ' + (r.why || 'Best-of validé.')); chargerJournal(); });
        });
        break;
      case 'sp-annuler':
        var s15 = (S.speciaux || []).filter(function (x) { return String(x.id) === id; })[0], bo15 = s15 && s15.type === 'bestof', ck15 = S.clicking;
        confirmer(bo15 ? 'Annuler l’envoi du Best-of ?\n\nLe post repasse en brouillon dans Ghost : rien ne part dimanche. Vous pourrez le revalider ensuite.' : 'Annuler le Grand Format programmé ?\n\nLe post repasse en brouillon dans Ghost : rien ne part samedi. Vous pourrez le reprogrammer à la main dans Ghost.').then(function (ok) { if (!ok) return; S.clicking = ck15;
          radarApi({ action: 'annuler_special', id: Number(id) }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; } toast('✖️ ' + (r.why || (bo15 ? 'Best-of annulé.' : 'Grand Format annulé.'))); chargerJournal(); });
        });
        break;
      case 'fini':
      case 'fini-reprendre':
        var fiN = name === 'fini';
        radarApi({ action: fiN ? 'fini' : 'reprendre', post_id: id }).then(function (r) {
          if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; }
          var M3 = S.marbre; if (M3 && M3.ok) { M3.finis = (M3.finis || []).filter(function (x) { return x.id !== id; }); if (fiN) M3.finis.push({ id: id }); (M3.brouillons || []).forEach(function (x) { if (x.post && x.post.id === id) x.post.fini = fiN; }); }
          toast(fiN ? '✅ C’est noté : le rédacteur en chef est prévenu que c’est prêt à relire.' : '↩️ Repris : l’article est de nouveau « en cours ».'); render(); chargerMarbre();
        });
        break;
      case 'mb-approuver':
        var b11 = ((S.marbre || {}).brouillons || []).filter(function (x) { return x.id === id; })[0], ck11 = S.clicking;
        confirmer('Approuver ce brouillon ?\n\n' + (b11 ? '« ' + ((b11.post || {}).titre || b11.titre) + ' »\n\n' : '') + (mbSoir() === 'avant' ? 'Il sera publié au batch du soir (18 h 30), comme avec le lien Approuver de Telegram.' : mbSoir() === 'tard' ? 'Il est plus de 21 h : il attendra le prochain batch de 18 h 30, sauf si vous cliquez ensuite « 🚀 Publier maintenant ».' : 'Le batch de 18 h 30 est passé : il sera publié automatiquement à 21 h, ou tout de suite avec « 🚀 Publier maintenant ».')).then(function (ok) { if (!ok) return; S.clicking = ck11;
          radarApi({ action: 'approuver', id: id }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; } toast('✅ Approuvé : ' + mbQuand() + '.'); chargerMarbre(); });
        });
        break;
      case 'mb-approuver-fini':
        // 17/11/2026 : brouillon #fini écrit hors de l'Usine (pas de ligne Radar) : le serveur crée sa ligne « approved » pour le batch du soir.
        var f16 = mbFinisHorsUsine().filter(function (x) { return x.id === id; })[0], ck16 = S.clicking;
        var prem16 = ((S.marbre || {}).brouillons || []).filter(function (x) { return x.statut === 'approved' && x.type === 'premium'; });
        confirmer('Approuver ce brouillon ?\n\n' + (f16 ? '« ' + f16.titre + ' »\n\n' : '') + 'Il n’a pas été écrit par l’Usine : le lab lui crée sa ligne dans le Radar, puis il est publié au batch du soir comme les autres. S’il porte le tag « premium », il part par email à tous les abonnés.'
          + (prem16.length ? '\n\n⚠️ Une enquête premium est déjà approuvée (« ' + ((prem16[0].post || {}).titre || prem16[0].titre) + ' ») : les deux partiraient ce soir.' : '')
          + (mbSoir() === 'tard' ? '\n\nIl est plus de 21 h : il attendra le prochain batch, sauf si vous cliquez ensuite « 🚀 Publier maintenant ».' : mbSoir() !== 'avant' ? '\n\nLe batch de 18 h 30 est passé : il sera publié automatiquement à 21 h, ou tout de suite avec « 🚀 Publier maintenant ».' : '')).then(function (ok) { if (!ok) return; S.clicking = ck16;
          radarApi({ action: 'approuver_fini', post_id: id }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; } toast(r.deja ? '✅ Déjà approuvé : ' + mbQuand() + '.' : '✅ Approuvé (' + (((r.sujet || {}).type) === 'premium' ? 'premium' : 'actu') + ') : ' + mbQuand() + '.'); chargerMarbre(); });
        });
        break;
      case 'mb-visuel':
        var b17 = ((S.marbre || {}).brouillons || []).filter(function (x) { return x.ghost_id === id; })[0], ck17 = S.clicking;
        var prog17 = b17 && b17.social && /programm/i.test(b17.social.statut || '');
        confirmer('Refaire le visuel réseaux ?\n\n' + (b17 ? '« ' + ((b17.post || {}).titre || b17.titre) + ' »\n\n' : '') + 'Nouveau titre d’image, sous-titre et image, à partir du titre actuel de l’article (personnes sans visage visible). Environ 3 minutes et moins de 0,50 € ; les légendes ne changent pas.' + (prog17 ? '\n\n⚠️ Ce post est déjà programmé sur Postiz : la ligne Social sera mise à jour, mais il faudra remplacer l’image dans Postiz.' : '')).then(function (ok) { if (!ok) return; S.clicking = ck17;
          radarApi({ action: 'refaire_visuel', post_id: id }).then(function (r) {
            if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; }
            toast('🔁 Visuel en préparation : il apparaît ici d’ici 3 minutes.');
            if (b17) { b17.visuel = { statut: 'en_cours', etape: 'textes', le: new Date().toISOString() }; if (S.panel === 'marbre') paintPanel(); }
            mbSuiviVisuel(0);
          });
        });
        break;
      case 'mb-publier':
        var ap13 = ((S.marbre || {}).brouillons || []).filter(function (x) { return x.statut === 'approved'; }), ck13 = S.clicking;
        confirmer('Publier maintenant ?\n\n' + ap13.map(function (x) { return '« ' + ((x.post || {}).titre || x.titre) + ' »'; }).join('\n') + (ap13.some(function (x) { return x.type === 'premium'; }) ? '\n\nL’enquête premium part tout de suite par email à tous les abonnés.' : '') + '\n\nC’est la même chose que relancer le batch de 18 h 30 dans n8n : aucun doublon possible.').then(function (ok) { if (!ok) return; S.clicking = ck13;
          radarApi({ action: 'publier_maintenant' }).then(function (r) {
            if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; }
            toast('🚀 ' + r.why); S.mbPubLe = Date.now(); if (S.panel === 'marbre') paintPanel();
            setTimeout(function () { chargerMarbre(); chargerJournal(); }, 45000);
            setTimeout(function () { chargerMarbre(); }, 120000);
          });
        });
        break;
      case 'mb-ecarter':
        // 22/10/2026 : écarte un brouillon de l'Usine (Airtable → skipped) ; le post Ghost n'est jamais touché.
        var b12 = ((S.marbre || {}).brouillons || []).filter(function (x) { return x.id === id; })[0], ck12 = S.clicking;
        confirmer('Écarter ce brouillon ?\n\n' + (b12 ? '« ' + ((b12.post || {}).titre || b12.titre) + ' »\n\n' : '') + 'Il ne sera pas publié. Le post Ghost n’est pas supprimé.').then(function (ok) { if (!ok) return; S.clicking = ck12;
          radarApi({ action: 'ecarter_brouillon', id: id }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; }
            if (S.marbre && S.marbre.brouillons) S.marbre.brouillons = S.marbre.brouillons.filter(function (x) { return x.id !== id; });
            if (S.panel === 'marbre') paintPanel(); toast('🗑️ Brouillon écarté : il ne sera pas publié.'); chargerMarbre(); });
        });
        break;
      case 'rl-actu': chargerRelectures(); break;
      case 'rl-lancer': masquerTip(); rlLancer(id); break;
      case 'cv-lancer': masquerTip(); cvLancer(id); break;
      case 'rl-voir': masquerTip(); rlOuvrir(id); break;
      case 'rl-fermer': rlFermer(); break;
      case 'rl-valider': rlValider(); break;
      case 'rl-tout': rlToutValider(); break;
      case 'cmp-actu': chargerComparaisons(); break;
      case 'cmp-lancer': masquerTip(); cmpLancer(id); break;
      case 'cmp-voir': masquerTip(); cmpOuvrir(id); break;
      case 'cmp-fermer': cmpFermer(); break;
      case 'cmp-ecarter':
        var ckC = S.clicking;
        confirmer('Écarter cette comparaison ?\n\nElle ne comptera plus dans le bilan. Rien n’est modifié dans Ghost.').then(function (ok) { if (!ok) return; S.clicking = ckC;
          rlApi({ action: 'comparaison_ecarter', id: Number(id) }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; } if (S.cmpD && String(S.cmpD.id) === String(id)) cmpFermer(); toast('🗑️ Comparaison écartée.'); chargerComparaisons(); });
        });
        break;
      case 'cmp-auto':
        if (S.cmpAuto) rlApi({ action: 'comparaison_reglage', actif: !!S.cmpAuto.actif, nombre: S.cmpAuto.nombre }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'enregistrement impossible'), true); return; } S.cmpAuto = null; if (S.cmp) S.cmp.auto = r.auto; paintPanel(); toast(r.auto.actif ? '⚖️ Contrôle du lundi enregistré : ' + r.auto.nombre + ' article' + pl(r.auto.nombre) + ' par semaine.' : '⚖️ Contrôle du lundi désactivé.'); });
        break;
      case 'rl-cocher':
        if (S.rlD && S.rlD.data) { var on13 = id === '1', R13 = S.rlD.data.resultat || {}, C13 = S.rlD.choix; (R13.corrections || []).forEach(function (_, k) { C13.c[k] = on13; }); (R13.insertions || []).forEach(function (_, k) { C13.i[k] = on13; }); (S.rlD.data.graphes || []).forEach(function (g) { if (g.statut === 'pret') C13.g[g.k] = on13; }); C13.extrait = on13 && !!R13.extrait; C13.meta_title = on13 && !!R13.meta_title; C13.meta_description = on13 && !!R13.meta_description; if (!on13) C13.titre = 'avant'; else if (R13.titre) C13.titre = 'nouveau'; rlPeindre(); }
        break;
      case 'rl-titre': if (S.rlD && S.rlD.choix) { S.rlD.choix.titre = id; rlPeindre(); } break;
      case 'rl-ecarter':
        var ck14 = S.clicking;
        confirmer('Écarter cette relecture ?\n\nRien n’a été modifié dans Ghost ; vous pourrez relancer une relecture du brouillon.').then(function (ok) { if (!ok) return; S.clicking = ck14;
          rlApi({ action: 'ecarter', id: Number(id) }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; } if (S.rlD && String(S.rlD.id) === String(id)) rlFermer(); toast('🗑️ Relecture écartée.'); chargerRelectures(); });
        });
        break;
      case 'rl-refaire':
        if (S.rlD) rlApi({ action: 'refaire_graphique', id: S.rlD.id, k: Number(id) }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'refonte impossible'), true); return; } toast('🎨 Graphique en cours de refonte : quelques minutes, avec une notification.'); rlRelireDetail(); chargerRelectures(); });
        break;
      case 'rl-leg-ia':
        if (S.rlD) { var D5 = S.rlD; rlApi({ action: 'proposer_legende', id: D5.id, k: Number(id) }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'légende impossible'), true); return; } D5.leg = D5.leg || {}; D5.leg[id] = r.legende; if (S.rlD === D5) rlPeindre(); toast('🪄 Nouvelle légende proposée : relisez-la, puis « Remplacer la légende dans l’article ».'); }); }
        break;
      case 'rl-leg-ok':
        if (S.rlD) { var D6 = S.rlD, tl = D6.bg && D6.bg.querySelector('#rl-leg-' + id), lg = tl ? tl.value.trim() : ''; if (!lg) { toast('La nouvelle légende est vide.', true); break; }
          rlApi({ action: 'appliquer_legende', id: D6.id, k: Number(id), legende: lg }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; } if (D6.leg) delete D6.leg[id]; toast('✅ Légende remplacée dans l’article.'); rlRelireDetail(); }); }
        break;
      case 'rl-appliquer-g':
        if (S.rlD) rlApi({ action: 'appliquer_graphique', id: S.rlD.id, k: Number(id) }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; } toast('✅ Graphique remplacé dans Ghost.'); rlRelireDetail(); chargerRelectures(); });
        break;
      case 'rl-jourj': if (S.rlAuto) { var j16 = Number(id), ix16 = S.rlAuto.journalistes.indexOf(j16); if (ix16 >= 0) S.rlAuto.journalistes.splice(ix16, 1); else S.rlAuto.journalistes.push(j16); paintPanel(); } break;
      case 'rl-jour': if (S.rlAuto) { var j15 = Number(id), ix15 = S.rlAuto.jours.indexOf(j15); if (ix15 >= 0) S.rlAuto.jours.splice(ix15, 1); else S.rlAuto.jours.push(j15); paintPanel(); } break;
      case 'rl-auto':
        if (S.rlAuto) rlApi({ action: 'reglage', actif: !!S.rlAuto.actif, jours: S.rlAuto.jours, heure: S.rlAuto.heure, journalistes: S.rlAuto.journalistes }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'enregistrement impossible'), true); return; } S.rlAuto = null; if (S.rl) S.rl.auto = r.auto; paintPanel(); toast(r.auto.actif && r.auto.jours.length ? '⏰ Relecture automatique enregistrée : ' + RL_JOURS.filter(function (j) { return r.auto.jours.indexOf(j[0]) >= 0; }).map(function (j) { return j[1]; }).join(', ') + ' dès ' + r.auto.heure + '.' : '⏰ Relecture automatique désactivée.'); });
        break;
      case 'close-panel': closePanel(); break;
      case 'close-doc': fermerDoc(); break;
      case 'tr-go': trTraduire(id); break;
      case 'tr-orig': TR().vue[id] = 'orig'; trRepeindre(); break;
      case 'tr-fr': delete TR().vue[id]; trRepeindre(); break;
      case 'tr-cache': TR().vue[id] = 'cache'; trRepeindre(); break;
      case 'tr-montre': delete TR().vue[id]; trRepeindre(); break;
      case 'voir-mails': masquerTip(); voirMails(id); break;
      case 'cons-apercu': consApercu(); break;
      case 'bx-ajouter': S.bxW = { etape: 1, fournisseur: 'ovh', offre: 'mxplan', numero: '1' }; bxPreremplir(); paintPanel(); break;
      case 'bx-annuler': S.bxW = null; paintPanel(); break;
      case 'bx-fourn': if (S.bxW) { S.bxW.fournisseur = id; S.bxW.offre = id === 'ovh' ? 'mxplan' : 'mail'; bxPreremplir(); paintPanel(); } break;
      case 'bx-offre': if (S.bxW) { S.bxW.offre = id; bxPreremplir(); paintPanel(); } break;
      case 'bx-tester': bxTester(); break;
      case 'bx-etape': if (S.bxW) { S.bxW.etape = Number(id); paintPanel(); } break;
      case 'bx-role': if (S.bxW) { S.bxW.role = id; paintPanel(); } break;
      case 'bx-enregistrer': bxEnregistrer(); break;
      case 'bx-recharger': S.bxListe = null; paintPanel(); break;
      case 'bx-retester': bxAction({ action: 'retester', id: id }, null); break;
      case 'bx-mdp': S.bxEdit = S.bxEdit && S.bxEdit.id === id && S.bxEdit.quoi === 'mdp' ? null : { id: id, quoi: 'mdp' }; paintPanel(); break;
      case 'bx-changer-role': S.bxEdit = S.bxEdit && S.bxEdit.id === id && S.bxEdit.quoi === 'role' ? null : { id: id, quoi: 'role' }; paintPanel(); break;
      case 'bx-mdp-ok': bxAction({ action: 'mot_de_passe', id: id, mdp: val('bx-nmdp') }, '🔑 Nouveau mot de passe vérifié et rangé dans le coffre.'); break;
      case 'bx-role-ok': bxAction({ action: 'role', id: id, role: val('bx-nrole'), nom_affiche: val('bx-nnom').trim() }, '🎯 Rôle enregistré.'); break;
      case 'bx-actif': bxActif(id, t.getAttribute('data-on') === '1'); break;
      case 'bx-supprimer': bxSupprimer(id); break;
      case 'eq-nouveau': S.eqEdit = '__nouveau'; S.eqDraft = {}; paintPanel(); var ne = S.root.querySelector('#eq-email'); if (ne) ne.focus(); break;
      case 'eq-edit': S.eqEdit = S.eqEdit === id ? null : id; S.eqDraft = {}; paintPanel(); break;
      case 'eq-annuler': S.eqEdit = null; S.eqDraft = null; paintPanel(); break;
      case 'eq-recharger': S.eqListe = null; paintPanel(); break;
      case 'eq-save': eqEnregistrer(id || ''); break;
      case 'eq-actif': eqActif(id, t.getAttribute('data-on') === '1'); break;
      case 'cons-recharger': S.consListe = null; paintPanel(); break;
      case 'cons-cert': consCertificat(id); break;
      case 'cons-suppr-test': consApi({ action: 'supprimer_test' }).then(function (r) { toast(r && r.ok ? '🗑️ ' + r.supprimes + ' signature' + pl(r.supprimes) + ' de test supprimée' + pl(r.supprimes) + '.' : '⚠️ ' + ((r && r.why) || 'impossible'), !(r && r.ok)); S.consListe = null; paintPanel(); }); break;
      case 'art-tab': S.artTab = id; var ra2 = S.root.querySelector('#wl-art-res'); if (ra2) { ra2.innerHTML = artsRes(); markBusy(); } break;
      case 'prep-retry': reprendrePrep(id); break;
      case 'open-valid': openDoc('valid', id); break;
      case 'tel': telOuvrir(id); break;
      case 'info': infoOuvrir(id); break;
      case 'info-fermer': infoFermer(); break;
      case 'info-onglet': infoOnglet(id); break;
      case 'info-tel': infoFermer(true); telOuvrir(id); break;
      case 'info-ouvrir': infoFermer(true); openPanel(id === 'j:vide' ? 'chef' : id); break;
      case 'tel-fermer': telFermer(); break;
      case 'tel-envoyer': telEnvoyer(); break;
      case 'tel-dicter': if (TEL_DICTEE.actif()) TEL_DICTEE.arreter(); else { S.telVide = false; TEL_DICTEE.demarrer(); } break;
      case 'tel-exec': telExec(id); break;
      case 'tel-suite': telSuite(id); break;
      case 'ap-ouvrir': apOuvrir(id); break;
      case 'ap-annuler':
        if (S.appel && S.appel.actif) { S.appel.actif = false; clearInterval(S.appel.timer); try { S.appel.rec.stop(); } catch (e) {} }
        if (S.appel) apAudioArreter(S.appel); // l'audio déjà enregistré est gardé (« Appels enregistrés » de la fiche)
        if (AP_DICTEE.actif()) AP_DICTEE.arreter(); if (S.appel && S.apListe) delete S.apListe[S.appel.fiche_id]; S.appel = null; paintDoc(); break;
      case 'ap-src-audio': if (S.appel && S.appel.etatAudio && S.appel.etatAudio.transcription) { var taA = S.root.querySelector('#wl-ap-txt'); if (taA && S.appel.texteSource !== 'audio') S.appel.texteDirect = taA.value; S.appel.texte = S.appel.etatAudio.transcription; S.appel.texteSource = 'audio'; paintDoc(); } break;
      case 'ap-src-direct': if (S.appel && S.appel.texteDirect != null) { S.appel.texte = S.appel.texteDirect; S.appel.texteSource = 'direct'; paintDoc(); } break;
      case 'ap-retrans': if (S.appel && S.appel.audio && S.appel.audio.sid) { var Ar = S.appel; toast('⏳ Nouvelle transcription de la partie ' + (Number(id) + 1) + '…'); appelApi({ action: 'retranscrire', session_id: Ar.audio.sid, n: Number(id) }).then(function (r) { if (r && r.ok) { Ar.etatAudio = r; Ar.texteSource = Ar.texteSource === 'audio' ? '' : Ar.texteSource; apSuivre(Ar); paintDoc(); } else toast('⚠️ ' + ((r && r.why) || 'transcription impossible'), true); }); } break;
      case 'ap-reprendre': var prs = String(id || '').split('|'); apReprendre(prs[0], prs[1]); break;
      case 'ap-ecouter': apEcouter(); break;
      case 'ap-stop': apArreter(); break;
      case 'ap-notes': if (S.appel) { S.appel.source = 'notes'; S.appel.etape = 'relire'; paintDoc(); setTimeout(function () { var x = S.root.querySelector('#wl-ap-txt'); if (x) x.focus(); }, 30); } break;
      case 'ap-dicter': if (AP_DICTEE.actif()) AP_DICTEE.arreter(); else AP_DICTEE.demarrer(); break;
      case 'ap-traiter': apTraiter(); break;
      case 'ap-retour': if (S.appel) { S.appel.etape = 'relire'; paintDoc(); } break;
      case 'ap-enregistrer': apEnregistrer(); break;
      case 'open-fiche': openDoc('fiche', id); break;
      case 'open-aide': openDoc('aide', ''); break;
      case 'open-mail': openDoc('mail', id); break;
      case 'open-prospect': openDoc('prospect', id); break;
      case 'camp-new': S.newCamp = { nom: '', offres: [], cible: '', zone: 'Suisse romande, France, Belgique' }; paintPanel(); break;
      case 'camp-cancel': S.newCamp = null; paintPanel(); break;
      case 'camp-toggle': S.campOpen = S.campOpen === id ? null : id; paintPanel(); break;
      case 'camp-create':
        var nc = S.newCamp; if (!nc) break;
        if (!String(nc.nom).trim() || !nc.offres.length) { toast('Donnez un nom et cochez au moins une offre.', true); break; }
        work('mk', 'ouvre la campagne', api('prospect', { op: 'campagne', nom: nc.nom, offres: nc.offres, cible: nc.cible, zone: nc.zone })).then(function () { S.newCamp = null; toast('🎯 Campagne créée.'); return refresh(true); });
        break;
      case 'p-chercher':
        S.campOpen = id;
        work('mk', 'cherche des prospects', api('prospect', { op: 'chercher', campagne_id: id })).then(function (r) { toast('🔎 ' + (r.resume || 'recherche terminée')); return refresh(true); });
        break;
      case 'p-rediger':
        work('mk', 'rédige le mail', api('prospect', { op: 'rediger', prospect_id: id, consigne: val('wl-p-consigne') })).then(function () { if (S.pEdit) delete S.pEdit[id]; if (document.activeElement) document.activeElement.blur(); return refresh(true); }).then(function () { paintDoc(); toast('🤖 Mail prêt : relisez-le.'); });
        break;
      case 'p-garder':
        api('prospect', { op: 'maj', prospect_id: id, sujet: val('wl-p-sujet'), corps: val('wl-p-corps'), email: val('wl-p-email').trim() }).then(function () { if (S.pEdit) delete S.pEdit[id]; toast('💾 Gardé.'); return refresh(true); }, function (e) { toast('⚠️ ' + e.message, true); });
        break;
      case 'p-envoyer':
        var px1 = prospect(id), pe = val('wl-p-email').trim(), ps1 = val('wl-p-sujet').trim(), pc = val('wl-p-corps').trim();
        if (!px1 || !pe || !ps1 || !pc) { toast('Adresse, objet ou message vide.', true); break; }
        confirmer('Envoyer ce mail à ' + pe + ' (' + px1.entreprise + ') depuis redaction@posthumain.com ?').then(function (ok) { if (!ok) return;
          S.pEdit = S.pEdit || {}; S.pEdit[id] = { sujet: ps1, corps: pc, email: pe }; closeDoc();
          fond({ qui: 'mk', bulle: 'envoie le mail', texte: '📨 Envoi du mail à ' + px1.entreprise + '…', echec: '⚠️ Mail pas envoyé à ' + px1.entreprise,
            rouvrir: function () { openDoc('prospect', id); },
            p: function () { return api('prospect', { op: 'envoyer', prospect_id: id, valide: '1', email: pe, sujet: ps1, corps: pc }); },
            fait: function () { if (S.pEdit) delete S.pEdit[id]; refresh(true); return 'Mail envoyé à ' + px1.entreprise + ' (' + pe + ').'; } }).catch(rien);
        });
        break;
      case 'p-statut':
        api('prospect', { op: 'maj', prospect_id: id, statut: t.getAttribute('data-st') }).then(function () { toast('✓ Mis à jour.'); return refresh(true); }).then(function () { paintDoc(); }, function (e) { toast('⚠️ ' + e.message, true); });
        break;
      case 'p-stop':
        var ck1 = S.clicking; confirmer('Ne plus jamais contacter cette entreprise (et cette adresse) ?').then(function (ok) { if (!ok) return; S.clicking = ck1; setTimeout(function () { S.clicking = null; }, 0);
          api('prospect', { op: 'stop', prospect_id: id }).then(function () { toast('⛔ Retiré.'); return refresh(true); }).then(function () { paintDoc(); }, function (e) { toast('⚠️ ' + e.message, true); });
        });
        break;
      case 'm-propose':
        var mp = mail(id); if (!mp) break;
        work(bureauDe(mp.boite) || 'mk', 'rédige une réponse', api('proposer', { mail_id: id, consigne: mDestConsigne(mp) + val('wl-m-consigne') })).then(function () { if (S.mEdit) delete S.mEdit[id]; if (document.activeElement) document.activeElement.blur(); return refresh(true); }).then(function () { paintDoc(); toast('🤖 Proposition prête : relisez-la.'); });
        break;
      case 'm-save':
        api('classer', { mail_id: id, sujet: val('wl-m-sujet'), corps: val('wl-m-corps') }).then(function () { if (S.mEdit) delete S.mEdit[id]; toast('💾 Réponse gardée.'); return refresh(true); }, function (e) { toast('⚠️ ' + e.message, true); });
        break;
      case 'm-demande':
        api('classer', { mail_id: id, categorie: 'demande' }).then(function () { toast('📩 Classé en demande.'); return refresh(true); }, function (e) { toast('⚠️ ' + e.message, true); });
        break;
      case 'm-archive':
        confirmer('Archiver ce mail ? Il disparaîtra du bureau de Julien.').then(function (ok) { if (!ok) return;
          closeDoc();
          fond({ texte: '🗄️ Archivage du mail…', echec: '⚠️ Mail pas archivé', rouvrir: function () { openDoc('mail', id); },
            p: function () { return api('classer', { mail_id: id, statut: 'archivé' }); }, fait: function () { refresh(true); return 'Mail archivé.'; } }).catch(rien);
        });
        break;
      case 'm-send':
        var ms1 = mail(id), su = val('wl-m-sujet').trim(), co = val('wl-m-corps').trim();
        if (!ms1 || !su || !co) { toast('Objet ou réponse vide.', true); break; }
        var mA = (S.mDest && S.mDest[id]) || '';
        confirmer('Envoyer cette réponse à ' + (mA ? mA + ', avec ' + ms1.de_email + ' en copie' : ms1.de_email) + ' ?').then(function (ok) { if (!ok) return;
          S.mEdit = S.mEdit || {}; S.mEdit[id] = { sujet: su, corps: co }; var pjM = pjsData('m:' + id), aQui = mA || ms1.de_email; closeDoc();
          fond({ qui: bureauDe(ms1.boite) || 'mk', bulle: 'envoie la réponse', texte: '📨 Envoi de la réponse à ' + aQui + '…', echec: '⚠️ Réponse pas envoyée à ' + aQui,
            rouvrir: function () { openDoc('mail', id); },
            p: function () { return api('repondre', { mail_id: id, valide: '1', sujet: su, corps: co, a: mA, pieces: pjM }); },
            fait: function () { if (S.mEdit) delete S.mEdit[id]; if (S.mDest) delete S.mDest[id]; if (S.pjs) delete S.pjs['m:' + id]; refresh(true); return 'Réponse envoyée à ' + aQui + '.'; } }).catch(rien);
        });
        break;
      // l'Assistant
      case 'find-contacts':
        work('assistant', 'cherche les chercheurs', api('contacts', { article_id: S.art })).then(function (r) { S.contacts = r.contacts || []; saveDraft(); paintPanel(); if (!S.contacts.length) toast('Personne de sûr trouvé : saisissez un contact.'); });
        break;
      case 'contact-pick': var c = S.contacts[i]; S.contact = { nom: c.nom || '', email: c.email || '', role: c.role || '', institution: c.institution || '', langue: c.langue === 'en' ? 'en' : 'fr', profil_url: c.profil_url || '', source_email: c.source_email || '', pourquoi: c.pourquoi || '', ou_trouver: c.ou_trouver || '' }; saveDraft(); paintPanel(); break;
      case 'contact-new': S.contact = { nom: '', email: '', role: '', institution: '', langue: 'fr' }; saveDraft(); paintPanel(); break;
      case 'contact-clear': S.contact = null; saveDraft(); paintPanel(); break;
      case 'propose-q':
        work('assistant', 'prépare les questions', api('questions', { article_id: S.art, contact: S.contact, angle: S.angle })).then(function (r) {
          var nouv = (r.questions || []).map(function (q) { return { q: q.q, pourquoi: q.pourquoi, garde: false, k: uid() }; });
          S.qs = S.qs.filter(function (q) { return q.garde; }).concat(nouv); saveDraft(); paintPanel(); paintFloor();
        });
        break;
      case 'q-add': S.qs.push({ q: '', pourquoi: '', garde: true, k: uid() }); saveDraft(); paintPanel(); var ta = S.root.querySelector('[data-qi="' + (S.qs.length - 1) + '"]'); if (ta) ta.focus(); break;
      case 'q-keep': S.qs[i].garde = !S.qs[i].garde; saveDraft(); paintPanel(); paintFloor(); break;
      case 'q-del': S.qs.splice(i, 1); S.reformule = null; saveDraft(); paintPanel(); paintFloor(); break;
      case 'q-ref': S.reformule = i; paintPanel(); var ri = S.root.querySelector('#wl-ref'); if (ri) ri.focus(); break;
      case 'q-ref-x': S.reformule = null; paintPanel(); break;
      case 'q-ref-go':
        var cons = val('wl-ref'), q0 = S.qs[i]; S.reformule = null;
        work('assistant', 'reformule', api('reformuler', { article_id: S.art, article_titre: (art(S.art) || {}).titre, question: q0.q, consigne: cons, langue: S.contact && S.contact.langue })).then(function (r) {
          var k = S.qs.indexOf(q0); if (k >= 0) { S.qs[k].q = r.q || q0.q; S.qs[k].pourquoi = r.pourquoi || q0.pourquoi; } saveDraft(); paintPanel();
        });
        break;
      case 'to-secretaire':
        var kept = S.qs.filter(function (q) { return q.garde && String(q.q).trim(); }).map(function (q) { return q.q.trim(); });
        work('secretaire', 'rédige le mail', api('rediger', { article_id: S.art, contact: S.contact, questions: kept, type: 'interview', echeance: S.echeance, consigne: S.consigneSec, publie: pubDe(t, 'sec') })).then(function (r) {
          pubOubli('sec'); S.contact = null; S.qs = []; S.echeance = ''; S.consigneSec = ''; saveDraft(); closePanel();
          return refresh(true).then(function () { openDoc('valid', r.fiche_id); toast('📮 La Secrétaire a rédigé le mail : relisez-le.'); });
        });
        break;
      // la Secrétaire
      case 'libre':
        var L = S.libre, lie = S.root.querySelector('#wl-libre-art');
        if (!String(L.nom).trim()) { toast('Il manque le nom du destinataire.', true); break; }
        if (!String(L.consigne).trim()) { toast('Dites ce que vous voulez lui écrire.', true); break; }
        work('secretaire', 'rédige le mail', api('rediger', { article_id: lie && lie.checked ? S.art : '', contact: L, type: 'libre', consigne: L.consigne, echeance: L.echeance, publie: pubDe(t, 'libre') })).then(function (r) {
          pubOubli('libre'); S.libre = { nom: '', email: '', role: '', institution: '', langue: 'fr', consigne: '', echeance: '' }; closePanel();
          return refresh(true).then(function () { openDoc('valid', r.fiche_id); toast('📮 Mail rédigé : relisez-le.'); });
        });
        break;
      case 'v-email':
        var em = val('wl-v-email').trim(), f0 = fiche(id);
        if (!/^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/i.test(em)) { toast('Adresse e-mail invalide.', true); break; }
        api('maj', { fiche_id: id, contact: { nom: f0.contact.nom, email: em, role: f0.contact.role, institution: f0.contact.institution }, mail_sujet: val('wl-v-sujet'), mail_corps: val('wl-v-corps') }).then(function () { return refresh(true); }).then(function () { paintDoc(); toast('Adresse enregistrée.'); }, function (e) { toast('⚠️ ' + e.message, true); });
        break;
      case 'v-save':
        api('maj', { fiche_id: id, mail_sujet: val('wl-v-sujet'), mail_corps: val('wl-v-corps') }).then(function () { forget(id); return refresh(true); }).then(function () { toast('💾 Corrections gardées.'); }, function (e) { toast('⚠️ ' + e.message, true); });
        break;
      case 'v-redo': var box = S.root.querySelector('#wl-v-redo'); if (box) { box.style.display = 'block'; var vc = S.root.querySelector('#wl-v-consigne'); if (vc) vc.focus(); } break;
      case 'v-redo-go':
        work('secretaire', 'réécrit le mail', api('rediger', { fiche_id: id, article_id: (fiche(id) || {}).article_id || '', type: (fiche(id) || {}).questions && fiche(id).questions.length ? 'interview' : 'libre', consigne: val('wl-v-consigne'), publie: pubDe(t, 'v:' + id, pubFiche(fiche(id))) })).then(function () { forget(id); pubOubli('v:' + id); if (document.activeElement) document.activeElement.blur(); return refresh(true); }).then(function () { paintDoc(); toast('✏️ Nouvelle version prête.'); });
        break;
      case 'v-send':
        if (testBloque()) break;
        var f1 = fiche(id), sujet = val('wl-v-sujet').trim(), corps = val('wl-v-corps').trim();
        if (!sujet || !corps) { toast('Objet ou message vide.', true); break; }
        confirmer('Envoyer ce mail à ' + f1.contact.nom + ' (' + f1.contact.email + ') ?').then(function (ok) { if (!ok) return;
          // 01/12/2026 : la fenêtre se ferme tout de suite, la pastille suit l'envoi (corrections gardées en mémoire jusqu'au succès)
          S.vEdit = S.vEdit || {}; S.vEdit[id] = { sujet: sujet, corps: corps }; var pj1 = pjsData('v:' + id); fermerDoc();
          fond({ qui: 'secretaire', bulle: 'envoie le mail', texte: '📨 Envoi du mail à ' + f1.contact.nom + '…', echec: '⚠️ Mail pas envoyé à ' + f1.contact.nom,
            rouvrir: function () { openDoc('valid', id); },
            p: function () { return api('envoyer', { fiche_id: id, valide: '1', sujet: sujet, corps: corps, pieces: pj1 }); },
            fait: function (r) { forget(id); if (S.pjs) delete S.pjs['v:' + id]; refresh(true); return r && r.file ? 'Mail validé, en file d’envoi : il part tout seul vers ' + heureTxt(r.prevu_le) + ' (envois espacés contre le spam).' : 'Mail envoyé à ' + f1.contact.nom + '.'; } }).catch(rien);
        });
        break;
      case 'file-annuler':
        var ckF = S.clicking; confirmer('Annuler l’envoi de ce mail ?\n\nIl revient en brouillon, prêt à être revu et renvoyé.').then(function (ok) { if (!ok) return; S.clicking = ckF; setTimeout(function () { S.clicking = null; }, 0);
          citApi({ action: 'envoi_annuler', fiche_id: id }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'annulation impossible'), true); return refresh(true); } fermerDoc(); toast('↩️ Envoi annulé : le mail est revenu en brouillon.'); return refresh(true); });
        });
        break;
      case 'archive':
        confirmer('Archiver cette fiche ? Elle disparaîtra du lab.').then(function (ok) { if (!ok) return;
          var fA = fiche(id), nA = fA ? fA.contact.nom : 'la fiche'; fermerDoc();
          fond({ texte: '🗄️ Archivage de la fiche de ' + nA + '…', echec: '⚠️ Fiche pas archivée', rouvrir: function () { openDoc('fiche', id); },
            p: function () { return api('maj', { fiche_id: id, statut: 'archivé' }); }, fait: function () { refresh(true); return 'Fiche de ' + nA + ' archivée.'; } }).catch(rien);
        });
        break;
      // le Courrier
      case 'relever':
        refresh(true).then(function () { toast('📬 Les boîtes sont relevées en continu : tout nouveau mail arrive ici tout seul.'); });
        break;
      case 'relance':
        work('secretaire', 'prépare la relance', api('rediger', { fiche_id: id, article_id: (fiche(id) || {}).article_id || '', type: 'relance' })).then(function () { return refresh(true); }).then(function () { openDoc('valid', id); toast('🔁 Relance prête : relisez-la.'); });
        break;
      case 'r-send':
        if (testBloque()) break;
        var fr = fiche(id), rs = val('wl-r-sujet').trim(), rc = val('wl-r-corps').trim();
        if (!fr) break;
        if (!rs || !rc) { toast('Objet ou message vide.', true); break; }
        confirmer('Envoyer la relance à ' + fr.contact.nom + ' (' + fr.contact.email + ') ?\nElle part dans le même fil que le premier mail.').then(function (ok) { if (!ok) return;
          S.rEdit = S.rEdit || {}; S.rEdit[id] = { sujet: rs, corps: rc }; fermerDoc();
          fond({ qui: 'secretaire', bulle: 'envoie la relance', texte: '📨 Envoi de la relance à ' + fr.contact.nom + '…', echec: '⚠️ Relance pas envoyée à ' + fr.contact.nom,
            rouvrir: function () { openDoc('fiche', id); },
            p: function () { return api('relance_envoyer', { fiche_id: id, sujet: rs, corps: rc }); },
            fait: function () { if (S.rEdit) delete S.rEdit[id]; refresh(true); return 'Relance envoyée à ' + fr.contact.nom + '.'; } }).catch(rien);
        });
        break;
      case 'su-ouvrir': S.suOuvert = id; paintDoc(); setTimeout(function () { var t = S.root.querySelector('#wl-su-consigne'); if (t) t.focus(); }, 30); break;
      case 'su-refaire': S.suOuvert = id; paintDoc(); break;
      // 👥 personnes en copie (28/10/2026)
      case 'cc-choisir': case 'mcc-choisir': var ccK = id + '|' + t.getAttribute('data-em'); S.ccOuvert = S.ccOuvert === ccK ? null : ccK; paintDoc(); break;
      case 'cc-repondre':
        S.suDest = S.suDest || {}; S.suDest[id] = String(t.getAttribute('data-em') || '').toLowerCase(); S.ccOuvert = null; S.suOuvert = id; paintDoc();
        setTimeout(function () { var q = S.root.querySelector('#wl-su-consigne'); if (q) { q.scrollIntoView({ block: 'center', behavior: 'smooth' }); q.focus(); } }, 30); break;
      case 'su-dest-contact': var fdc = fiche(id); S.suDest = S.suDest || {}; S.suDest[id] = fdc ? String(fdc.contact.email || '').toLowerCase() : ''; paintDoc(); break;
      case 'mcc-repondre':
        var mid0 = String(id || '').replace(/^m:/, ''); S.mDest = S.mDest || {}; S.mDest[mid0] = String(t.getAttribute('data-em') || '').toLowerCase(); S.ccOuvert = null; paintDoc();
        setTimeout(function () { var q = S.root.querySelector('#wl-m-consigne'); if (q) { q.scrollIntoView({ block: 'center', behavior: 'smooth' }); q.focus(); } }, 30); break;
      case 'mcc-annuler': if (S.mDest) delete S.mDest[id]; paintDoc(); break;
      case 'su-relance': S.suDraft = S.suDraft || {}; S.suDraft[id] = { consigne: SU_RELANCE, tel: '' }; S.suOuvert = id; paintDoc(); break;
      case 'fiche-traitee':
        if (capTraiter()) telApi({ action: capTraiter(), fiche_id: id }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; } return refresh(true).then(function () { paintDoc(); toast('✓ Réponse marquée comme traitée : la fiche attend la suite du contact.'); }); });
        break;
      case 'su-fermer': if (SU_DICTEE.actif()) SU_DICTEE.arreter(); S.suOuvert = null; paintDoc(); break;
      case 'su-dicter': if (SU_DICTEE.actif()) SU_DICTEE.arreter(); else SU_DICTEE.demarrer(); break;
      case 'su-montel': S.suDraft = S.suDraft || {}; S.suDraft[id] = { consigne: val('wl-su-consigne'), tel: (S.suites && S.suites.tel) || '' }; paintDoc(); break;
      case 'su-rediger': suiteRediger(id); break;
      case 'su-send': suiteEnvoyer(id); break;
      case 'su-skip':
        if (capSuite()) telApi({ action: capSuite().executeur.ecarter, fiche_id: id }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; } if (S.suites && S.suites.l[id]) S.suites.l[id].corps = ''; if (S.suEdit) delete S.suEdit[id]; paintDoc(); toast('🗑️ Réponse écartée.'); });
        break;
      case 'r-skip':
        api('relance_ignorer', { fiche_id: id }).then(function () { if (S.rEdit) delete S.rEdit[id]; return refresh(true); }).then(function () { toast('⏰ Relance mise de côté.'); }, function (e) { toast('⚠️ ' + e.message, true); });
        break;
      case 'colle': S.colle = !S.colle; paintDoc(); break;
      case 'colle-go':
        var txt = val('wl-colle').trim(); if (!txt) break;
        var cc = val('wl-colle-canal');
        api('maj', { fiche_id: id, reponse: txt }).then(function () { S.colle = false; return cc ? telApi({ action: 'canal', fiche_id: id, canal: cc }) : null; }).then(function () { return refresh(true); }).then(function () { paintDoc(); toast('Réponse enregistrée.'); }, function (e) { toast('⚠️ ' + e.message, true); });
        break;
      // la citation dans l'article
      case 'cit':
        // 31/10/2026 : de nouvelles propositions remplacent les précédentes (gardées sur le serveur) : on prévient d'abord.
        var cAv = citEtat(id), fcit = fiche(id), avP = S.cit && S.cit.fid === id && S.cit.ins ? S.cit : null, ckCit = S.clicking;
        var resteAv = avP ? avP.ins.filter(function (x, k) { return !avP.fait[k] && !avP.skip[k]; }).length : 0;
        (cAv && cAv.etat !== 'proposees' && resteAv ? confirmer('Demander d’autres propositions ?\n\nLes passages actuels seront remplacés et la relecture ' + (cAv.etat === 'a_valider' ? 'demandée à ' : 'faite par ') + ((fcit && fcit.contact.nom) || 'votre contact') + ' ne s’appliquera plus aux nouveaux.')
          : resteAv ? confirmer('Demander d’autres propositions ?\n\nLes ' + resteAv + ' passage' + pl(resteAv) + ' pas encore inséré' + pl(resteAv) + ' seront remplacés.') : Promise.resolve(true)).then(function (okC) {
          if (!okC) return; S.clicking = ckCit; setTimeout(function () { S.clicking = null; }, 0);
          var garde = avP; S.cit = { fid: id, ins: null, open: {}, fait: {}, skip: {}, done: '' }; paintDoc();
          work('assistant', 'place les citations dans l’article', api('citation', { fiche_id: id, article_id: (fiche(id) || {}).article_id || '' })).then(function (r) {
            if (S.cit && S.cit.fid === id) { S.cit.ins = r.insertions || []; S.cit.open = { 0: true }; citSauver(id, true); } paintDoc();
          }, function () { S.cit = garde; paintDoc(); });
        });
        break;
      // photo du contact et encart interview (28/11/2026)
      case 'pt-ouvrir': ptOuvrir(id); break;
      case 'pt-retirer':
        var fpt = fiche(id); if (!fpt) break;
        PHL.confirmer(S.root, 'Retirer la photo de ' + fpt.contact.nom + ' ?\n\nL’image est supprimée et son encart ne s’affiche plus, ni dans les articles ni dans les mails à venir. À faire dès que la personne le demande. Vous pourrez choisir une autre photo ensuite.', { danger: true, ok: 'Retirer' }).then(function (okP) {
          if (!okP) return;
          ptApi({ action: 'retirer', fiche_id: id, motif: 'retrait depuis la fiche' }).then(function (r) {
            if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'retrait impossible'), true); return; }
            var e0 = ptEtat(id) || {}; e0.portrait = r.portrait; S.ptS[id] = { r: e0, at: Date.now(), ld: false }; toast('🚫 Photo retirée : l’encart ne s’affiche plus.'); paintDoc();
          });
        });
        break;
      // relecture des citations par le contact (31/10/2026)
      case 'cv-demander': case 'cv-deja': case 'cv-validee': case 'cv-annuler':
        var fcv = fiche(id); if (!fcv) break;
        var etp = { 'cv-demander': 'demander', 'cv-deja': 'deja_envoyee', 'cv-validee': 'validee', 'cv-annuler': 'annuler' }[name], ckV = S.clicking;
        var qv = { demander: '', deja_envoyee: 'Vous avez déjà envoyé ces passages à ' + fcv.contact.nom + ' pour relecture ?\n\nLa date de votre dernière réponse dans le fil sera retenue comme date d’envoi. Sans réponse 7 jours après, ils seront validés automatiquement (noté dans la fiche).',
          validee: fcv.contact.nom + ' a validé ces passages ?\n\nCe sera noté dans la fiche, avec votre nom.', annuler: 'Annuler la demande de relecture ?\n\nLes passages restent proposés ; un mail de relecture pas encore envoyé reste dans le fil (écartez-le si besoin).' }[etp];
        (qv ? confirmer(qv) : Promise.resolve(true)).then(function (okV) {
          if (!okV) return; S.clicking = ckV; setTimeout(function () { S.clicking = null; }, 0);
          var go = function () { return work('secretaire', etp === 'demander' ? 'prépare le mail de relecture' : 'note la relecture', citApi({ action: 'citations_validation', fiche_id: id, etape: etp }).then(function (r) { if (!r || !r.ok) throw new Error((r && r.why) || 'impossible'); return r; })); };
          (S.cit && S.cit.fid === id ? citSauver(id) : Promise.resolve()).then(go).then(function (r) {
            S.citS[id] = { cit: r.cit, peut: r.peut, at: Date.now(), ld: false };
            if (etp === 'demander') { S.suites = null; suitesCharger(true); toast('📮 Mail de relecture prêt dans le fil : relisez-le, puis « Valider et envoyer ».'); }
            else toast(etp === 'validee' ? '✅ Validation notée dans la fiche.' : etp === 'annuler' ? 'Demande de relecture annulée.' : '📨 Envoi noté : validation automatique dans 7 jours sans réponse.');
            paintDoc();
          }, function () {});
        });
        break;
      case 'chapo': chapoProposer(fiche(id)); break;
      case 'chapo-ok':
        var CH = S.chapo, xp = CH && CH.props && CH.props[i]; if (!xp) break;
        var ckH = S.clicking; confirmer('Ajouter cette mention au début de l’article ?\n\n« ' + xp.texte + ' »').then(function (ok) { if (!ok) return; S.clicking = ckH; setTimeout(function () { S.clicking = null; }, 0);
          work('marbre', 'ajoute la mention', api('inserer', { fiche_id: id, chapo: { index: xp.apres, ancre: xp.ancre, texte: xp.texte, mode: xp.mode } })).then(function () {
            CH.fait[i] = true; toast('✅ Mention ajoutée au début de l’article.'); paintDoc();
          });
        });
        break;
      case 'cit-tog': if (S.cit) { S.cit.open[i] = !S.cit.open[i]; paintDoc(); } break;
      case 'cit-maj': paintDoc(); break;
      case 'cit-skip': if (S.cit) { S.cit.skip[i] = !S.cit.skip[i]; if (S.cit.skip[i]) S.cit.open[i] = false; citSauver(S.cit.fid); paintDoc(); } break;
      case 'cit-one': case 'cit-all':
        var C = S.cit; if (!C || !C.ins) break;
        var ks = name === 'cit-one' ? [i] : C.ins.map(function (x, k) { return k; }).filter(function (k) { return !C.fait[k] && !C.skip[k]; });
        if (!ks.length) break;
        var items = ks.map(function (k) { var x = C.ins[k]; return { index: x.apres, ancre: x.ancre, texte: x.texte || '', encart: !!x.encart, encart_citation: x.encart ? x.encart_citation || '' : '' }; });
        var fIns = fiche(id), vOk = fIns ? citValide(fIns) : true, vTxt = fIns ? citValTxt(fIns) : '';
        var ckC = S.clicking; confirmer((ks.length > 1 ? 'Insérer les ' + ks.length + ' passages dans l’article ?\n\nChacun est placé après son paragraphe ; les encarts, cartes et le paywall ne sont pas touchés.' : 'Insérer ce passage dans l’article ?') +
          (vOk ? '' : '\n\n⚠️ Pas encore validés par ' + ((fIns && fIns.contact.nom) || 'le contact') + ' : ce sera noté dans la fiche (« ' + vTxt + ' »).')).then(function (ok) { if (!ok) return; S.clicking = ckC; setTimeout(function () { S.clicking = null; }, 0);
          work('marbre', ks.length > 1 ? 'insère les citations' : 'insère la citation', api('inserer', { fiche_id: id, items: items, validation: vTxt })).then(function (r) {
            ks.forEach(function (k) { C.fait[k] = true; C.open[k] = false; C.ins[k].fait_le = new Date().toISOString(); }); citSauver(id, false, C);
            var suiv = C.ins.findIndex(function (x, k) { return !C.fait[k] && !C.skip[k]; }); if (suiv >= 0) C.open[suiv] = true;
            C.done = r.editeur; toast(ks.length > 1 ? '✅ ' + ks.length + ' citations insérées.' : '✅ Citation insérée dans l’article.'); return refresh(true);
          }).then(function () { paintDoc(); });
        });
        break;
      // interphone
      case 'pieces': masquerTip(); closeDoc(); S.ctab = 'pieces'; openPanel('compta'); break;
      case 'bord': masquerTip(); closeDoc(); S.ctab = 'bord'; openPanel('compta'); chargerCouts(); break;
      case 'enc-bilan': masquerTip(); if (!S.doc || S.doc.kind !== 'encarts') openDoc('encarts'); encCharger(); break;
      case 'ct-tab': var ctv = t.getAttribute('data-id'); S.ctab = ctv === 'factures' || ctv === 'bord' ? ctv : 'pieces'; if (S.ctab === 'factures') chargerFactures(); if (S.ctab === 'bord') chargerCouts(); paintPanel(); break;
      case 'parametres': closeDoc(); openPanel('parametres'); break;
      case 'set-tab': S.setTab = id; LS.set('wl-set-tab', id); paintPanel(); var pb0 = S.root && S.root.querySelector('.panel'); if (pb0) pb0.scrollTop = 0; break;
      case 'theme': basculerTheme(); break;
      case 'fsec': fnavAller(Number(id) || 0); break;
      case 'fs-tog': var fsx = String(id).split('|'); fsBasculer(fsx[0], fsx[1]); break;
      case 'fond-x': fondRetirer(id); break;
      case 'fond-rouvrir': var tR = S.fonds.filter(function (x) { return x.id === id; })[0]; fondRetirer(id); if (tR && tR.rouvrir) tR.rouvrir(); break;
      case 'voir-facture': masquerTip(); closeDoc(); S.ctab = 'factures'; openPanel('compta'); chargerFactures(); break;
      case 'fa-tarifs':
        factApi({ action: 'tarifs', premium: val('wl-tp'), standard: val('wl-ts') }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'tarifs invalides'), true); return; } toast('🧾 Tarifs enregistrés : ' + eurTxt(r.tarif_premium) + ' / ' + eurTxt(r.tarif_standard)); chargerFactures(); });
        break;
      case 'fa-edit': S.faEdit = Number(id) || null; paintPanel(); break;
      case 'fa-regen':
        var fid3 = Number(id), corps3 = { action: 'ajuster', id: fid3, premium_qte: val('fa-pq'), tarif_premium: val('fa-pp'), standard_qte: val('fa-sq'), tarif_standard: val('fa-sp'), interview: val('fa-iv') };
        var ck3 = S.clicking; confirmer('Régénérer la facture avec ces valeurs ?\n\nLe PDF est refait et la rédactrice est prévenue.').then(function (ok) { if (!ok) return; S.clicking = ck3;
          factApi(corps3).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; } S.faEdit = null; toast('🧾 Facture régénérée : ' + eurTxt(Number(r.facture.total))); chargerFactures(); });
        });
        break;
      case 'fa-payer':
        var fid4 = Number(id), f4 = ((S.factures || {}).factures || []).filter(function (x) { return x.id === fid4; })[0];
        var ck4 = S.clicking; confirmer('Marquer cette facture comme payée ?\n\n' + (f4 ? moisTxt(f4.mois) + ' : ' + eurTxt(Number(f4.total)) + '. ' : '') + 'La rédactrice est prévenue du paiement. Une facture payée ne se modifie plus.').then(function (ok) { if (!ok) return; S.clicking = ck4;
          factApi({ action: 'payer', id: fid4 }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; } toast('💸 Facture marquée payée.'); chargerFactures(); });
        });
        break;
      case 'fa-lancer':
        toast('⚡ Comptage des articles du mois dans Ghost…');
        factApi({ action: 'lancer' }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; } toast('🧾 Facture du mois générée.'); chargerFactures(); });
        break;
      case 'fa-zip':
        var an5 = val('wl-fa-an'); toast('⬇️ Préparation du ZIP ' + an5 + '…');
        factApi({ action: 'zip', annee: an5 }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; } toast('⬇️ ' + r.nombre + ' facture' + pl(r.nombre) + ' dans le ZIP.'); window.open(r.url, '_blank'); });
        break;
      case 'set-push':
        if (S.pushOk) {
          LS.set('wl-push-off', '1'); LS.set('wl-push-sid', ''); S.pushOk = false; paintPanel(); majTop();
          pushApi({ action: 'unregister' }).then(function () { toast('🔕 Notifications désactivées sur ce navigateur.'); });
        } else {
          LS.set('wl-push-off', '');
          var go = function () { reglerPush(true); setTimeout(function () { paintPanel(); majTop(); }, 2500); };
          if (typeof Notification !== 'undefined' && Notification.permission === 'default' && Notification.requestPermission) Notification.requestPermission().then(go, go);
          else if (typeof Notification !== 'undefined' && Notification.permission === 'denied') toast('Le navigateur bloque les notifications de posthumain.com : autorisez-les dans les réglages du site (cadenas à gauche de l’adresse), puis réessayez.', true);
          else go();
        }
        break;
      case 'sig-lang': sigLire(); S.sigLang = id; paintPanel(); break;
      case 'sig-cmd':
        var ed = S.root.querySelector('#wl-sig'); if (!ed) break; ed.focus();
        if (id === 'link') { var u = window.prompt('Adresse du lien (https://…)', 'https://'); if (u && /^(https?:\/\/|mailto:)/i.test(u)) document.execCommand('createLink', false, u); }
        else document.execCommand(id, false, null);
        sigLire(); break;
      case 'sig-reset': if (S.params) { S.sigDraft[S.sigLang || 'fr'] = S.params.defaut[S.sigLang || 'fr']; paintPanel(); } break;
      case 'sig-save':
        sigLire();
        pushApi({ action: 'parametres_set', fr: S.sigDraft.fr, en: S.sigDraft.en }).then(function (r) {
          if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'enregistrement impossible'), true); return; }
          S.sigDraft = { fr: r.signature.fr, en: r.signature.en }; S.params.signature = r.signature; toast('✍️ Signatures enregistrées.'); chargerParams();
        });
        break;
      case 'set-mef': LS.set('wl-mef', LS.get('wl-mef') === '0' ? '1' : '0'); paintPanel(); break;
      case 'set-rec':
        var nv = !(S.params && S.params.recompense);
        pushApi({ action: 'parametres_set', recompense: nv }).then(function (r) {
          if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; }
          S.params.recompense = nv; toast(nv ? '🧪 Mode récompense activé : vos citations rapportent des pièces.' : 'Mode récompense désactivé.'); chargerPieces(); paintPanel();
        });
        break;
      case 'pc-dem':
        var ck6 = S.clicking; confirmer('Demander le paiement de tes pièces ?\n\nJonathan reçoit ta demande et comptabilise le montant pour ta prochaine facture.').then(function (ok) { if (!ok) return; S.clicking = ck6;
          pushApi({ action: 'demande_paiement' }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; } toast('💶 Demande envoyée à Jonathan.'); chargerPieces(); });
        });
        break;
      case 'pc-bareme':
        pushApi({ action: 'bareme', bareme: { avant: val('wl-bav'), paliers: [0, 1, 2].map(function (k) { return { pieces: val('wl-bp' + k), jours: val('wl-bj' + k) }; }) } }).then(function (r) {
          if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'barème invalide'), true); return; }
          var b = r.bareme; toast('Barème : ' + b.avant + ' pièces avant publication · ' + b.paliers.map(function (x) { return x.pieces + ' jusqu’à ' + x.jours + ' j'; }).join(' · ')); chargerPieces();
        });
        break;
      case 'pc-taux':
        pushApi({ action: 'taux', taux: val('wl-taux') }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'taux invalide'), true); return; } toast('Valeur d’une pièce : ' + String(r.taux).replace('.', ',') + ' €'); chargerPieces(); });
        break;
      case 'pc-conv': case 'pc-raz':
        var cm = id, conv = name === 'pc-conv', so2 = ((S.pieces && S.pieces.soldes) || {})[cm] || 0, eu = (Math.round(so2 * Number((S.pieces || {}).taux || 0) * 100) / 100).toFixed(2).replace('.', ',') + ' €';
        var ck8 = S.clicking; confirmer(conv ? 'Convertir les ' + so2 + ' pièces de ' + membre(cm).nom + ' en ' + eu + ' ?\n\nElle reçoit un message dans l’Interphone pour ajouter ce montant à sa prochaine facture, puis le coche chez le Comptable une fois ajouté.' : 'Remettre à zéro les ' + so2 + ' pièces de ' + membre(cm).nom + ' sans les convertir ?\n\nLes pièces restent dans l’historique, marquées « remises à zéro ».').then(function (ok) { if (!ok) return; S.clicking = ck8;
          pushApi({ action: conv ? 'convertir' : 'remise_a_zero', membre: cm }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; } toast(conv ? '💶 Converti : ' + eu + ' à facturer.' : '↺ Solde remis à zéro.'); chargerPieces(); refresh(true); });
        });
        break;
      case 'pc-fact':
        var fid2 = id, fnote = val('wl-fact-' + id);
        var ck7 = S.clicking; confirmer('Ce montant est bien ajouté à la facture ?\n\nUne fois coché, c’est définitif : la ligne est archivée et les pièces sont comptées pour de bon. Pas de retour en arrière.').then(function (ok) { if (!ok) return; S.clicking = ck7;
          pushApi({ action: 'facturee', id: fid2, note: fnote }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; } toast('✅ Noté : ajouté à la facture.'); chargerPieces(); refresh(true); });
        });
        break;
      case 'pc-ok': case 'pc-annule':
        var pcSt = name === 'pc-ok' ? 'acquis' : 'annule', pcId = id;
        var ck9 = S.clicking; confirmer(pcSt === 'acquis' ? 'Valider ces pièces ?' : 'Annuler ces pièces ?').then(function (ok) { if (!ok) return; S.clicking = ck9;
          pushApi({ action: 'pieces_decision', id: pcId, statut: pcSt }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; } toast(pcSt === 'acquis' ? '🪙 Pièces validées.' : '✖️ Pièces annulées.'); chargerPieces(); });
        });
        break;
      case 'pc-exc':
        var pcE = ((S.pieces && S.pieces.pieces) || []).filter(function (x) { return String(x.id) === String(id); })[0];
        if (!pcE || !excPieces(pcE)) { toast('Ces pièces ne peuvent plus être modifiées.', true); break; }
        var ck10 = S.clicking; confirmerException(pcE).then(function (rx) { if (!rx.ok) return; S.clicking = ck10;
          if (!isFinite(rx.n) || rx.n < 1 || rx.n > 1000) { toast('⚠️ Nombre de pièces invalide (de 1 à 1000).', true); return; }
          pushApi({ action: 'pieces_decision', id: pcE.id, statut: 'acquis', montant: rx.n }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'impossible'), true); return; } toast('🎁 Exception accordée : ' + pTxt(rx.n) + ' pour ' + membre(pcE.membre).nom + '.'); chargerPieces(); refresh(true); });
        });
        break;
      case 'dos-toggle': S.dosFocus = null; S.dosOuvert = S.dosOuvert || {}; var dEl = S.root.querySelector('#sdos-' + id); S.dosOuvert[id] = !(dEl && dEl.classList.contains('open')); paintPanel(); break;
      case 'dos-tout': S.dosFocus = null; S.dosOuvert = {}; dossiers(vues().filter(function (f) { return f.statut !== 'inséré'; })).forEach(function (d) { S.dosOuvert[d.id || 'sans'] = id === '1'; }); paintPanel(); break;
      case 'dossier-sec': S.dosFocus = id; masquerTip(); if (S.doc) closeDoc(); openPanel('secretaire'); setTimeout(function () { var d = S.root.querySelector('#sdos-' + id); if (d) d.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 80); break;
      case 'portee': S.portee = id === 'moi' ? 'moi' : 'tous'; LS.set('wl-portee', S.portee); render(); break;
      case 'dossier': S.tab = 'suivi'; LS.set('wl-tab', S.tab); closePanel(); closeDoc(); render(); setTimeout(function () { var d = S.root.querySelector('#dossier-' + (id || 'sans')); if (d) { d.scrollIntoView({ behavior: 'smooth', block: 'center' }); d.classList.add('flash'); } }, 60); break;
      case 'a-interviewer': S.tab = 'articles'; LS.set('wl-tab', S.tab); closePanel(); closeDoc(); render(); setTimeout(function () { var h = S.root.querySelector('#a-interviewer'); if (h) h.scrollIntoView({ behavior: 'smooth' }); }, 60); break;
      case 'express':
        var ax = art(id); if (!ax) { toast('Enquête introuvable dans Ghost.', true); break; }
        var ck7 = S.clicking, pub7 = true; // case « Article publié » : dans la confirmation uniquement (23/10/2026)
        var pe7 = prepEtat(id); if (enCours(pe7)) { voirMails(id); break; } // déjà en route : on suit la préparation
        confirmerPub('Préparer les interviews pour « ' + ax.titre + ' » ?\n\nL’Assistant cherche 2 ou 3 chercheurs (adresses publiées uniquement), écrit les questions (3 ou 5, au choix ci-dessous), et la Secrétaire prépare les mails. Rien ne part sans votre validation. Compter 1 à 2 minutes.', pub7).then(function (rc) { if (!rc.ok) return; S.clicking = ck7; setTimeout(function () { S.clicking = null; }, 0);
          lancerPrep(id, rc.publie, rc.nb); // fenêtre de préparation : étapes en direct, puis les cartes des mails
        });
        break;
      case 'push': reglerPush(true); break;
      case 'dicter': if (S.dicte) stopDictee(); else startDictee(); break;
      // 23/10/2026 : déconnexion du compte membre posthumain.com (session Ghost), puis retour à l'écran « Se connecter » du lab
      case 'ob-refaire': closePanel(); obDemarrer(false); break;
      case 'ob-journaliste': closePanel(); obDemarrer(true); break;
      case 'deconnexion':
        confirmer('Se déconnecter du Writinglab ?\n\nVous vous déconnectez aussi de posthumain.com sur cet appareil.').then(function (ok) {
          if (!ok) return;
          fetch('/members/api/session', { method: 'DELETE', credentials: 'same-origin' }).catch(function () {}).then(function () {
            try { sessionStorage.clear(); } catch (e) {}
            location.reload();
          });
        });
        break;
      case 'send-msg':
        if (S.miseEnForme) break;
        // pendant la dictée, « Envoyer » arrête d'abord la dictée (le texte est mis en forme) : on relit, puis on envoie.
        // Avant, le message partait à moitié dicté et le texte mis en forme revenait ensuite dans le champ.
        if (S.dicte) { stopDictee(); toast('Dictée arrêtée : relisez, puis envoyez.'); break; }
        var m = val('wl-msg').trim(), pj = S.pj; if (!m && !pj) break;
        var lien = S.root.querySelector('#wl-msg-art'), a = art(S.art), cs = S.root.querySelector('#wl-pj-cat');
        if (pj && cs) pj.categorie = cs.value;
        // Envoi instantané (24/10/2026) : le message s'affiche tout de suite (« envoi… »), le champ se vide, l'écriture continue derrière.
        var att = { tmp: uid(), texte: m, fichier: pj ? pj.nom : '' };
        S.enAttente = (S.enAttente || []).concat([att]);
        var ta0 = S.root.querySelector('#wl-msg'); if (ta0) ta0.value = ''; S.msgDraft = ''; S.pj = null; majPj(); majChat(true);
        rtEnvoyer('ecrit', { fini: true });
        api('ecrire', { texte: m, article_id: lien && lien.checked && a ? a.id : '', article_titre: lien && lien.checked && a ? a.titre : '',
          fichier: pj ? { nom: pj.nom, type: pj.type, data: pj.data } : null, categorie: pj ? pj.categorie : '' }).then(function () {
          if (pj) toast('📎 Fichier rangé dans « ' + catNom(pj.categorie) + ' ».');
          rtEnvoyer('nouveau', {});
          return refresh(true).then(function () { S.enAttente = (S.enAttente || []).filter(function (x) { return x !== att; }); majChat(); });
        }, function (e) {
          att.ko = true; majChat(); toast('⚠️ Message pas envoyé : ' + e.message, true);
          var ta1 = S.root.querySelector('#wl-msg'); if (ta1 && !ta1.value) { ta1.value = m; S.msgDraft = m; }
          setTimeout(function () { S.enAttente = (S.enAttente || []).filter(function (x) { return x !== att; }); majChat(); }, 6000);
        });
        break;
      case 'pjs-add': S.pjsKey = id; var pin = S.root.querySelector('#wl-pjs-input'); if (pin) pin.click(); break;
      case 'pjs-del': if (S.pjs && S.pjs[id]) { S.pjs[id].splice(i, 1); paintDoc(); } break;
      case 'pj-choisir': var inp = S.root.querySelector('#wl-pj'); if (inp) inp.click(); break;
      case 'pj-retirer': S.pj = null; majPj(); break;
      case 'filtre-cat': S.filtreCat = id || ''; majClasseur(); break;
      case 'clsr': S.clsr = !S.clsr; majClasseur(); if (S.clsr) chargerFactures(); break;
    }
  }
  function onInput(e) {
    var t = e.target, k;
    trSaisie(t);
    if (t.id && /^bx-/.test(t.id) && S.bxW) { var kb = t.id.slice(3); S.bxW[kb] = t.value; if (kb === 'numero') { bxPreremplir(); var ih = S.root.querySelector('#bx-imap_host'), sh = S.root.querySelector('#bx-smtp_host'); if (ih) ih.value = S.bxW.imap_host; if (sh) sh.value = S.bxW.smtp_host; } if (kb === 'mdp' || kb === 'adresse') { S.bxW.test = null; } return; }
    if (t.id && /^eq-/.test(t.id)) { S.eqDraft = S.eqDraft || {}; S.eqDraft[t.id.slice(3)] = t.type === 'checkbox' ? !!t.checked : t.value; return; }
    if (t.classList && t.classList.contains('pub-in')) { S.pub = S.pub || {}; S.pub[t.getAttribute('data-pub')] = !!t.checked; return; }
    if (t.id && /^su-(t|u|a|c|ty|web)$/.test(t.id)) { suLire(); return; }
    if (t.hasAttribute && t.hasAttribute('data-rl') && S.rlD && S.rlD.choix) { var rk = t.getAttribute('data-rl').split('-'), C0 = S.rlD.choix; if (rk[0] === 'm') C0[rk.slice(1).join('_')] = !!t.checked; else C0[rk[0]][Number(rk[1])] = !!t.checked; if (e.type === 'change') rlPeindre(); return; }
    if (t.id === 'rl-auto-on' && S.rlAuto) { S.rlAuto.actif = !!t.checked; return; }
    if (t.id === 'rl-auto-h' && S.rlAuto) { S.rlAuto.heure = t.value; return; }
    if (t.id === 'cmp-auto-on' && S.cmpAuto) { S.cmpAuto.actif = !!t.checked; return; }
    if (t.id === 'cmp-auto-n' && S.cmpAuto) { S.cmpAuto.nombre = Number(t.value) || 2; return; }
    if (t.id && t.id.indexOf('rl-leg-') === 0 && S.rlD) { S.rlD.leg = S.rlD.leg || {}; S.rlD.leg[t.id.slice(7)] = t.value; return; } // brouillon de légende (Correcteur)
    if (t.id === 'wl-msg') { S.msgDraft = t.value; if (t.value && Date.now() - (S.ecritEnv || 0) > 2000) { S.ecritEnv = Date.now(); rtEnvoyer('ecrit', {}); } return; }
    if (t.id === 'wl-tel-msg') { S.telVide = false; if (S.telP) { S.telP.brouillon = t.value; S.telBr = S.telBr || {}; S.telBr[S.telP.poste] = t.value; } return; }
    if (t.id === 'wl-ap-ok') { if (S.appel) { S.appel.consent = !!t.checked; var be = S.root.querySelector('[data-act="ap-ecouter"]'); if (be) be.disabled = !t.checked; } return; }
    if (t.id === 'wl-canal') { if (e.type === 'change') canalChoisir(t.getAttribute('data-id'), t.value); return; }
    if (t.id === 'wl-ap-lang') { if (S.appel) S.appel.lang = t.value; return; }
    if (t.id === 'wl-ap-txt') { if (S.appel) S.appel.texte = t.value; return; }
    if (t.id === 'wl-mb-usine') { try { localStorage.setItem('wl-mb-usine', t.checked ? '1' : '0'); } catch (e) {} var lm = S.root.querySelector('#wl-mb-listes'); if (lm) { lm.innerHTML = mbListes(); markBusy(); } return; }
    if (t.id === 'wl-qmb') { S.qMb = t.value; var tm = S.root.querySelector('#wl-mb-tous'); if (tm) { var tmp = document.createElement('div'); tmp.innerHTML = mbListes(); var nt = tmp.querySelector('#wl-mb-tous'); if (nt) tm.innerHTML = nt.innerHTML; markBusy(); } return; }
    if (t.id === 'wl-qa') { S.qArt = t.value; var ra = S.root.querySelector('#wl-art-res'); if (ra) { ra.innerHTML = artsRes(); markBusy(); } return; }
    if (t.id === 'wl-q') { S.qSuivi = t.value; var rq = S.root.querySelector('#wl-suivi-res'); if (rq) { rq.innerHTML = suiviRes(); markBusy(); } return; }
    if (t.id === 'wl-qc') { S.qCour = t.value; var rc2 = S.root.querySelector('#wl-cour-res'); if (rc2) { rc2.innerHTML = courrierRes(); markBusy(); } return; }
    if ((t.id === 'wl-su-sujet' || t.id === 'wl-su-corps') && S.doc) { S.suEdit = S.suEdit || {}; S.suEdit[S.doc.id] = { sujet: val('wl-su-sujet'), corps: val('wl-su-corps') }; return; }
    if ((t.id === 'wl-su-consigne' || t.id === 'wl-su-tel') && S.doc) { S.suDraft = S.suDraft || {}; S.suDraft[S.doc.id] = { consigne: val('wl-su-consigne'), tel: val('wl-su-tel') }; return; }
    if ((t.id === 'wl-r-sujet' || t.id === 'wl-r-corps') && S.doc) { S.rEdit = S.rEdit || {}; S.rEdit[S.doc.id] = { sujet: val('wl-r-sujet'), corps: val('wl-r-corps') }; return; }
    if ((k = t.getAttribute('data-c')) && S.contact) { S.contact[k] = t.value; saveDraft(); }
    else if ((k = t.getAttribute('data-l'))) { S.libre[k] = t.value; if (k === 'email') { var dl = S.root.querySelector('#wl-deja-l'); if (dl) dl.innerHTML = dejaHTML(dejaContacte(t.value), true); } }
    else if ((k = t.getAttribute('data-s'))) { S[k] = t.value; saveDraft(); }
    else if (t.hasAttribute('data-qi')) { var q = S.qs[Number(t.getAttribute('data-qi'))]; if (q) { q.q = t.value; saveDraft(); } }
    else if ((k = t.getAttribute('data-cp')) && S.cit && S.cit.ins) { var pp = k.split(':'), pr = S.cit.ins[Number(pp[0])]; if (pr) { pr[pp[1]] = t.value; citSauverPlusTard(S.cit.fid); } }
    else if ((k = t.getAttribute('data-cpx')) != null && S.cit && S.cit.ins && e.type === 'change') { var px = S.cit.ins[Number(k)]; if (px) { px.encart = !!t.checked; citSauver(S.cit.fid); paintDoc(); } }
    else if ((k = t.getAttribute('data-ch')) != null && S.chapo && S.chapo.props) { var xc = S.chapo.props[Number(k)]; if (xc) xc.texte = t.value; }
    else if (t.id === 'wl-dl') LS.set('wl-dictee-lang', t.value);
    else if (t.getAttribute && t.getAttribute('data-wm') != null && S.params && e.type === 'change') {
      var lst = []; S.root.querySelectorAll('[data-wm]').forEach(function (c) { if (c.checked) lst = lst.concat(WEBMAILS[Number(c.getAttribute('data-wm'))][1]); });
      pushApi({ action: 'parametres_set', webmails: lst }).then(function (r) { if (r && r.ok) { S.params.webmails = r.webmails; toast('🛡️ Contrôle des pièces mis à jour.'); } else toast('⚠️ ' + ((r && r.why) || 'impossible'), true); });
    }
    else if (t.id === 'wl-sig') sigLire();
    else if ((k = t.getAttribute('data-nc')) && S.newCamp) { S.newCamp[k] = t.value; }
    else if ((k = t.getAttribute('data-nco')) && S.newCamp) { var oo = S.newCamp.offres.filter(function (x) { return x !== k; }); if (t.checked) oo.push(k); S.newCamp.offres = oo; }
    else if (/^wl-p-(sujet|corps|email)$/.test(t.id) && S.doc) { S.pEdit = S.pEdit || {}; S.pEdit[S.doc.id] = { sujet: val('wl-p-sujet'), corps: val('wl-p-corps'), email: val('wl-p-email') }; }
    else if ((t.id === 'wl-m-sujet' || t.id === 'wl-m-corps') && S.doc) { S.mEdit = S.mEdit || {}; S.mEdit[S.doc.id] = { sujet: val('wl-m-sujet'), corps: val('wl-m-corps') }; }
    else if ((t.id === 'wl-v-sujet' || t.id === 'wl-v-corps') && S.doc) {
      // corrections de la journaliste dans le mail à valider : gardées même si la page se rafraîchit
      S.vEdit = S.vEdit || {};
      S.vEdit[S.doc.id] = { sujet: val('wl-v-sujet'), corps: val('wl-v-corps') };
    }
  }
  function forget(id) { if (S.vEdit) delete S.vEdit[id]; }

  // ---------- rendu ----------
  // ---------- 🎙️ Aile « Studio » : la régie de l'émission IA (06/12/2026) ----------
  // Jonathan : « une flèche similaire qui va dans la partie podcast… ce n'est pas un nouveau lab, tous les autres menus restent tels
  // quels ». La flèche gauche du couloir (rédacteur en chef seulement) fait passer le plan de la Rédaction au Studio : plateau des IA,
  // régie (antenne, micro), coulisses (file des questions, coûts, journal, paramètres). Tout passe par la fonction Supabase pc-regie
  // (rédacteur en chef vérifié côté serveur). Rafraîchi toutes les 5 s pendant une émission, 30 s sinon, seulement quand le Studio est visible.
  var PC_FN = 'https://jfmzhndapfmvdhphuwfm.supabase.co/functions/v1/pc-regie';
  S.aile = LS.get('wl-aile') === 'studio' ? 'studio' : 'redac';
  S.pc = null; S.pcDecal = 0; S.pcMic = null;
  function pcApi(b) { return supa(PC_FN, b); }
  function enStudio() { return !!(S.data && D().me.chef && S.aile === 'studio'); }
  function pcVisible() { return (enStudio() && S.tab === 'bureau') || (S.doc && S.doc.kind === 'studio'); }
  var PC_SECTIONS = [['antenne', '🔴', 'Antenne'], ['micro', '🎙️', 'Micro'], ['file', '💬', 'Questions'], ['sujets', '🗂️', 'Sujets'], ['plateau', '🤖', 'Plateau'], ['couts', '💰', 'Coûts'], ['journal', '📜', 'Journal'], ['parametres', '⚙️', 'Paramètres']];
  var PC_FIGES = ['parametres', 'plateau']; // formulaires : jamais repeints par le rafraîchissement automatique
  var PC_ST = { preparation: ['en préparation', 'a'], prete: ['prête', 'b'], direct: ['EN DIRECT', 'r'], terminee: ['terminée', 'g'], annulee: ['annulée', ''], erreur: ['erreur', 'r'] };
  var PC_SEG = { a_ecrire: 'à écrire', a_dire: 'à dire', pret: 'prête', joue: 'jouée', coupe: 'coupée', erreur: 'erreur' };
  var PC_Q = { attente: ['en vérification', 'a'], acceptee: ['acceptée', 'g'], antenne: ['à l’antenne', 'r'], repondue: ['répondue', 'g'], ecartee: ['écartée', ''], troll: ['troll', 'r'] };
  var JOURS_C = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
  function pcR() { return (S.pc && S.pc.r) || null; }
  function pcNow() { return Date.now() + S.pcDecal; }
  function pcEm() { var r = pcR(); return r && r.emission; }
  function pcPerso(id) { var r = pcR(); var l = (r && r.config && r.config.personnages) || []; return l.filter(function (p) { return p.id === id; })[0] || (id === 'jonathan' ? { id: 'jonathan', nom: 'Jonathan', emoji: '🧑‍💻', couleur: '#ffb020' } : { id: id, nom: id, emoji: '🤖', couleur: '#999' }); }
  function pcCourant() {
    // seulement pendant le direct, et jamais une réplique coupée (07/12/2026 : après « Annuler », les IA continuaient de « parler » sur le
    // plan, à l'heure prévue des répliques coupées)
    var r = pcR(); if (!r || !r.emission || r.emission.statut !== 'direct') return null; var now = pcNow(), cur = null;
    (r.segments || []).forEach(function (s) { if (s.origine === 'fond' || !s.debut_prevu || !s.duree_ms || s.statut === 'coupe' || s.statut === 'erreur') return; var d = Date.parse(s.debut_prevu); if (now >= d && now < d + s.duree_ms) cur = s; });
    return cur;
  }
  function pcCharger() {
    if (S.pc && S.pc.ld) return;
    var avant = pcR(); S.pc = { r: avant, ld: true, err: S.pc && S.pc.err, at: S.pc && S.pc.at };
    var ck = S.clicking; S.clicking = null; // appel de fond : n'occupe aucun bouton
    var p = pcApi({ action: 'etat' }); S.clicking = ck;
    p.then(function (r) {
      S.pc = { r: r && r.ok ? r : avant, ld: false, at: Date.now(), err: r && r.ok ? '' : ((r && r.why) || 'La régie ne répond pas.') };
      if (r && r.ok && r.serveur) S.pcDecal = Date.parse(r.serveur) - Date.now();
      pcRepeindre();
    }, function () { S.pc = { r: avant, ld: false, at: Date.now(), err: 'La régie ne répond pas.' }; pcRepeindre(); });
  }
  function pcRepeindre() {
    if (enStudio() && S.tab === 'bureau') { var f = S.root && S.root.querySelector('.floor'); if (f) f.innerHTML = studioSVG(); var g = S.root && S.root.querySelector('.st-cards'); if (g) g.innerHTML = studioCartes(); }
    var foc = document.activeElement; if (foc && foc.id === 'st-mic-sel') return; // liste des micros ouverte : on ne la referme pas
    if (S.doc && S.doc.kind === 'studio' && PC_FIGES.indexOf(S.doc.id) < 0) paintDoc();
  }
  (function pcBoucle() {
    var e = pcEm(), vif = e && ['direct', 'preparation', 'prete'].indexOf(e.statut) >= 0;
    if (pcVisible() && !document.hidden && (!S.pc || Date.now() - (S.pc.at || 0) > (vif ? 4500 : 28000))) pcCharger();
    else if (pcVisible() && vif && enStudio() && S.tab === 'bureau') { var f = S.root && S.root.querySelector('.floor'); if (f && !S.root.querySelector('.floor:hover')) f.innerHTML = studioSVG(); }
    setTimeout(pcBoucle, 1000);
  })();

  // ---- la porte de couloir (vers le Studio, ou retour à la Rédaction) ----
  function porteAile(o) {
    // même dessin que la porte du Videolab (shared/lab-core.js), mais elle change d'aile au lieu de changer de page
    return PHL.porteSVG({ x: o.x, y: o.y, dir: o.dir, taille: 1.25, href: '#' + o.vers, titre: o.titre, sous: o.sous })
      .replace('<a class="phl-porte" href="#' + o.vers + '"', '<g class="phl-porte' + (o.dir === 'gauche' ? ' wl-pg' : '') + '" data-act="aile" data-id="' + o.vers + '" role="link" tabindex="0"').replace(/<\/a>$/, '</g>');
  }

  // ---- le plan du Studio ----
  function studioSVG() {
    var r = pcR(), e = pcEm(), cfg = (r && r.config) || {}, WW = 1700, HH = 640, C = 585;
    var direct = e && e.statut === 'direct', prep = e && (e.statut === 'preparation' || e.statut === 'prete');
    var cur = pcCourant(), now = pcNow();
    var rieurs = ((direct && r && r.segments) || []).filter(function (s) { if (s.origine !== 'fond' || !s.debut_prevu || s.statut === 'coupe' || s.statut === 'erreur') return false; var d = Date.parse(s.debut_prevu); return now >= d && now < d + (s.duree_ms || 0); }).map(function (s) { return s.voix; });
    var s = '<svg viewBox="0 0 ' + WW + ' ' + HH + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Le studio de l’émission vu de haut"><defs><filter id="sglow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
      '<pattern id="stmousse" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M0 12h24M12 0v24" stroke="rgba(255,255,255,.035)"/></pattern><linearGradient id="stwood" x1="0" x2="1"><stop offset="0" stop-color="#3a2c1d"/><stop offset="1" stop-color="#2a2016"/></linearGradient></defs><rect width="' + WW + '" height="' + HH + '" fill="#0a0806"/>';
    s += '<rect x="20" y="' + (C - 22) + '" width="' + (WW - 40) + '" height="44" fill="#100d09"/><text class="roomname" x="40" y="' + (C - 9) + '" style="font-size:11px">couloir · vers la rédaction</text>';
    // salles
    var salles = [{ x: 40, y: 30, w: 960, h: 500, n: 'Le plateau', f: '#120e19' }, { x: 1030, y: 30, w: 630, h: 290, n: 'La régie', f: '#08120f' }, { x: 1030, y: 350, w: 630, h: 180, n: 'Les coulisses', f: '#110d07' }];
    salles.forEach(function (x) { s += '<rect x="' + x.x + '" y="' + x.y + '" width="' + x.w + '" height="' + x.h + '" rx="10" fill="' + x.f + '"/><rect x="' + x.x + '" y="' + x.y + '" width="' + x.w + '" height="' + x.h + '" rx="10" fill="url(#stmousse)"/><rect x="' + x.x + '" y="' + x.y + '" width="' + x.w + '" height="' + x.h + '" rx="10" fill="none" stroke="rgba(243,236,224,.16)" stroke-width="5"/><text class="roomname" x="' + (x.x + 16) + '" y="' + (x.y + 26) + '">' + esc(x.n) + '</text>'; });
    [[520, 530], [1345, 335], [1345, 530]].forEach(function (p) { s += '<rect x="' + (p[0] - 30) + '" y="' + (p[1] - 4) + '" width="60" height="8" fill="#0a0806"/>'; });
    // ON AIR
    s += '<g data-act="studio-doc" data-id="antenne" class="st-el" transform="translate(800,52)"><title>Antenne : lancer, suivre et piloter l’émission</title><rect width="170" height="44" rx="8" fill="' + (direct ? (e.test ? '#5a3d05' : '#7a0f1f') : '#2a1d22') + '" stroke="' + (direct ? (e.test ? '#ffb020' : '#ff3d5a') : 'rgba(255,255,255,.12)') + '" stroke-width="2"' + (direct ? ' filter="url(#sglow)"' : '') + '/><text x="85" y="23" text-anchor="middle" dominant-baseline="central" font-family="ui-monospace,monospace" font-weight="800" font-size="20" letter-spacing="3" fill="' + (direct ? (e.test ? '#ffe2a8' : '#ffd5dc') : 'rgba(243,236,224,.35)') + '">' + (direct ? (e.test ? '● TEST' : '● ON AIR') : prep ? 'PRÉPARATION' : 'OFF AIR') + '</text></g>' +
      (cfg.mode_test ? '<text x="885" y="112" text-anchor="middle" class="lbl2" style="font-size:12px;fill:#ffb020">🧪 mode test : privé</text>' : '');
    // la table ronde et les sièges
    var cx = 520, cy = 250, R = 95, RX = 230;
    s += '<g data-act="studio-doc" data-id="sujets" class="st-el"><title>Sujets : les articles de la veille et le déroulé</title><ellipse cx="' + cx + '" cy="' + cy + '" rx="' + RX + '" ry="' + R + '" fill="#2a2030" stroke="rgba(255,255,255,.1)" stroke-width="3"/><ellipse cx="' + cx + '" cy="' + cy + '" rx="' + (RX - 26) + '" ry="' + (R - 22) + '" fill="none" stroke="rgba(192,139,255,.14)" stroke-width="2" stroke-dasharray="6 8"/>' +
      '<text x="' + cx + '" y="' + (cy - 8) + '" text-anchor="middle" class="lbl2" style="font-size:15px">' + esc(cfg.nom || 'Le Plateau') + '</text><text x="' + cx + '" y="' + (cy + 14) + '" text-anchor="middle" class="lbl2" style="font-size:12px;opacity:.7">' + esc(e && e.titre ? (e.titre.length > 44 ? e.titre.slice(0, 43) + '…' : e.titre) : 'pas d’émission en cours') + '</text></g>';
    var ps = (cfg.personnages || []).filter(function (p) { return p.actif !== false; }), presents = (r && r.plateau) || [];
    ps.forEach(function (p, i) {
      var a = -Math.PI / 2 + (i / Math.max(1, ps.length)) * Math.PI * 2, x = cx + Math.cos(a) * (RX + 95), y = cy + Math.sin(a) * (R + 60);
      var parle = cur && cur.voix === p.id, rit = rieurs.indexOf(p.id) >= 0, absent = presents.indexOf(p.id) < 0;
      s += '<g data-act="studio-doc" data-id="plateau" class="st-el" transform="translate(' + x.toFixed(0) + ',' + y.toFixed(0) + ')"' + (absent ? ' opacity=".35"' : '') + '><title>' + esc(p.nom + ' · ' + (p.marque || '') + (absent ? ' · absent (clé manquante)' : '') + (parle ? ' · parle' : '')) + '</title>' +
        (parle ? '<circle r="50" fill="' + esc(p.couleur) + '" opacity=".22" filter="url(#sglow)"><animate attributeName="r" values="44;54;44" dur="1.1s" repeatCount="indefinite"/></circle>' : '') +
        '<circle r="38" fill="#120e16" stroke="' + esc(p.couleur || '#888') + '" stroke-width="' + (parle ? 5 : 2.5) + '"/><text y="2" text-anchor="middle" dominant-baseline="central" font-size="30">' + esc(p.emoji || '🤖') + '</text>' +
        (rit ? '<text x="30" y="-30" font-size="20">😆</text>' : '') +
        '<text y="58" text-anchor="middle" class="lbl2" style="font-size:13px;font-weight:700">' + esc(p.nom) + '</text><text y="74" text-anchor="middle" class="lbl2" style="font-size:10.5px;opacity:.65">' + esc(p.marque || '') + '</text></g>';
    });
    // sous-titre de ce qui se dit
    if (cur && cur.texte) { var t = String(cur.texte).replace(/\[[^\]]{1,40}\]/g, '').trim(); s += '<foreignObject x="60" y="472" width="920" height="54"><div xmlns="http://www.w3.org/1999/xhtml" class="st-sub"><b style="color:' + esc(pcPerso(cur.voix).couleur) + '">' + esc(pcPerso(cur.voix).nom) + ' :</b> ' + esc(t.length > 170 ? t.slice(0, 169) + '…' : t) + '</div></foreignObject>'; }
    // régie : console, micro, écran du journal
    var nq = ((r && r.questions) || []).filter(function (q) { return q.statut === 'acceptee' || q.statut === 'attente'; }).length;
    s += '<g data-act="studio-doc" data-id="antenne" class="st-el" transform="translate(1070,90)"><title>La console : antenne, timeline, coupures</title><rect width="330" height="80" rx="10" fill="url(#stwood)" stroke="rgba(0,0,0,.4)"/>';
    for (var k = 0; k < 10; k++) s += '<rect x="' + (18 + k * 30) + '" y="14" width="10" height="38" rx="3" fill="#0d0b09"/><rect x="' + (14 + k * 30) + '" y="' + (20 + ((k * 7) % 22)) + '" width="18" height="9" rx="2" fill="' + (direct && k % 3 === 0 ? '#00ff77' : '#c9bda4') + '"/>';
    s += '<text x="165" y="98" text-anchor="middle" class="lbl2">console</text></g>';
    s += '<g data-act="studio-doc" data-id="micro" class="st-el" transform="translate(1480,128)"><title>Le micro de Jonathan : intervenir à l’antenne avec sa vraie voix</title><circle r="48" fill="' + (S.pcMic ? 'rgba(255,61,90,.18)' : 'rgba(255,176,32,.08)') + '"/><rect x="-14" y="-38" width="28" height="48" rx="14" fill="' + (S.pcMic ? '#ff3d5a' : '#d8cfbd') + '"/><path d="M-22 0a22 22 0 0 0 44 0M0 22v18M-14 40h28" stroke="#d8cfbd" stroke-width="4" fill="none" stroke-linecap="round"/><text y="70" text-anchor="middle" class="lbl2">' + (S.pcMic && S.pcMic.etat === 'pret' ? 'prêt à envoyer' : S.pcMic ? '● enregistrement' : 'micro de Jonathan') + '</text>' + (r && r.votes_jonathan ? '<text x="40" y="-34" class="lbl2" style="font-size:13px;fill:#ffb020">🗳️ ' + r.votes_jonathan + '</text>' : '') + '</g>';
    s += '<g data-act="studio-doc" data-id="journal" class="st-el" transform="translate(1070,210)"><title>Le journal de l’émission</title><rect width="250" height="76" rx="6" fill="#06100b" stroke="#1f6b45"/>' +
      (((r && r.journal) || []).slice(0, 3).map(function (j, i) { var tx = String(j.texte || ''); return '<text x="10" y="' + (20 + i * 20) + '" font-family="ui-monospace,monospace" font-size="11" fill="' + (j.niveau === 'erreur' ? '#ff8c9e' : j.niveau === 'alerte' ? '#ffd27a' : '#7dffb8') + '">' + esc(tx.length > 36 ? tx.slice(0, 35) + '…' : tx) + '</text>'; }).join('')) + '</g>';
    // coulisses : file, caisse, armoire
    s += '<g data-act="studio-doc" data-id="file" class="st-el" transform="translate(1070,395)"><title>La file des questions et la modération</title><rect width="170" height="100" rx="6" fill="#5a4426" stroke="rgba(0,0,0,.4)"/>' +
      [0, 1, 2].map(function (i) { return '<rect x="' + (12 + i * 52) + '" y="' + (14 + (i % 2) * 8) + '" width="44" height="34" fill="' + (i < nq ? '#fff7b0' : '#f3ead6') + '" transform="rotate(' + (i - 1) * 4 + ' ' + (34 + i * 52) + ' 31)"/>'; }).join('') +
      '<text x="85" y="88" text-anchor="middle" class="lbl2">questions' + (nq ? ' · ' + nq : '') + '</text></g>';
    var cm = r && r.couts ? r.couts.mois : 0;
    s += '<g data-act="studio-doc" data-id="couts" class="st-el" transform="translate(1270,405)"><title>Les coûts : émission, mois, par modèle</title><rect width="130" height="80" rx="8" fill="#2b2a24" stroke="rgba(0,0,0,.4)"/><rect x="12" y="12" width="106" height="26" rx="3" fill="#0b120e"/><text x="65" y="30" text-anchor="middle" font-family="ui-monospace,monospace" font-size="15" fill="#7dffb8">$' + (Number(cm) || 0).toFixed(2) + '</text><text x="65" y="98" text-anchor="middle" class="lbl2">ce mois-ci</text></g>';
    s += '<g data-act="studio-doc" data-id="parametres" class="st-el" transform="translate(1440,395)"><title>Paramètres de l’émission : jours, heure, budget, push, mail, Telegram</title><rect width="180" height="100" rx="6" fill="#3a3326" stroke="rgba(0,0,0,.4)"/><rect x="10" y="10" width="160" height="38" rx="3" fill="#2a2419"/><rect x="10" y="52" width="160" height="38" rx="3" fill="#2a2419"/><circle cx="90" cy="29" r="4" fill="#c9bda4"/><circle cx="90" cy="71" r="4" fill="#c9bda4"/><text x="90" y="118" text-anchor="middle" class="lbl2">paramètres' + (cfg.actif ? '' : ' · émissions en pause') + '</text></g>';
    s += porteAile({ x: WW - 30, y: C, dir: 'droite', vers: 'redac', titre: 'Retour à la rédaction' });
    return s + '</svg>';
  }
  function studioCartes() {
    var r = pcR(), e = pcEm();
    var info = {
      antenne: (r && r.config.mode_test ? '🧪 mode test · ' : '📣 public · ') + (e ? (PC_ST[e.statut] || [e.statut])[0] + (e.titre ? ' · ' + e.titre : '') : 'aucune émission en cours'),
      micro: e && e.statut === 'direct' ? 'ouvert pendant le direct' + (r.votes_jonathan ? ' · ' + r.votes_jonathan + ' vote' + pl(r.votes_jonathan) + ' « on veut Jonathan »' : '') : 's’ouvre pendant le direct',
      file: r ? ((r.questions || []).filter(function (q) { return q.statut === 'acceptee' || q.statut === 'attente'; }).length + ' en attente · ' + (r.questions || []).filter(function (q) { return q.statut === 'troll' || q.statut === 'ecartee'; }).length + ' écartées') : '…',
      sujets: e && e.dossier ? ((e.dossier.articles || []).length + ' article' + pl((e.dossier.articles || []).length) + (e.deroule ? ' · ' + (e.deroule.blocs || []).length + ' blocs' : '')) : 'articles de la veille et déroulé',
      plateau: r ? r.plateau.length + ' IA présentes · voix, modèles, échantillons' : '…',
      couts: r ? '$' + Number(r.couts.mois || 0).toFixed(2) + ' ce mois · $' + Number(r.couts.emission || 0).toFixed(2) + ' pour l’émission' : '…',
      journal: r && r.journal && r.journal[0] ? r.journal[0].texte : 'ce qui s’est passé',
      parametres: r ? (r.config.actif ? (r.config.jours || []).map(function (j) { return JOURS_C[j]; }).join(' ') + ' à ' + r.config.heure : 'émissions automatiques en pause') : '…',
    };
    return PC_SECTIONS.map(function (x) { return '<div class="card" data-act="studio-doc" data-id="' + x[0] + '"><div class="h"><span class="em">' + x[1] + '</span><span style="flex:1">' + x[2] + '</span>' + (x[0] === 'antenne' && e && e.statut === 'direct' ? '<span class="tag r">direct</span>' : '') + '</div><div class="s">' + esc(info[x[0]] || '') + '</div></div>'; }).join('');
  }
  function viewStudio() {
    if (!S.pc) pcCharger();
    var r = pcR(), err = S.pc && S.pc.err;
    return '<div class="floor">' + studioSVG() + '</div>' + (err && !r ? '<div class="box warn">' + esc(err) + '</div>' : '') +
      '<div class="hint">Le studio de « ' + esc((r && r.config && r.config.nom) || 'Le Plateau') + ' » : touchez une IA, la console, le micro ou les coulisses. <a href="/podcast/" target="_blank" rel="noopener" data-stop="1">Ouvrir la page /podcast</a></div><div class="grid st-cards">' + studioCartes() + '</div>';
  }

  // ---- les panneaux (feuille plein écran) ----
  function pcTag(t, c) { return '<span class="st-tag ' + (c || '') + '">' + esc(t) + '</span>'; }
  function pcHeure(iso) { if (!iso) return '—'; var d = new Date(iso); return d.toLocaleString('fr-CH', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
  function pcDuree(ms) { var s = Math.round((ms || 0) / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  function docStudio(sec) {
    var r = pcR(), x = PC_SECTIONS.filter(function (p) { return p[0] === sec; })[0] || PC_SECTIONS[0];
    var h = '<div class="dtop"><span class="em">' + x[1] + '</span><div><div class="nm">' + x[2] + '</div><div class="st">régie de l’émission' + (S.pc && S.pc.ld ? ' · mise à jour…' : '') + '</div></div><span class="x" data-act="close-doc">✕</span></div><div class="paper st-p">';
    h += '<div class="st-nav" role="tablist">' + PC_SECTIONS.map(function (p) { return '<button type="button" role="tab" aria-selected="' + (p[0] === x[0]) + '" class="' + (p[0] === x[0] ? 'on' : '') + '" data-act="studio-doc" data-id="' + p[0] + '">' + p[1] + ' ' + p[2] + '</button>'; }).join('') + '</div>';
    if (S.pc && S.pc.err) h += '<div class="warn">' + esc(S.pc.err) + '</div>';
    if (!r) { if (!S.pc || !S.pc.ld) pcCharger(); return h + '<p class="muted">Chargement de la régie…</p></div>'; }
    var f = { antenne: pcAntenne, micro: pcMicro, file: pcFile, sujets: pcSujets, plateau: pcPlateau, couts: pcCouts, journal: pcJournal, parametres: pcParametres }[x[0]];
    return h + f(r) + '</div>';
  }
  function pcAntenne(r) {
    var e = r.emission, h = '', vif = e && ['preparation', 'prete', 'direct'].indexOf(e.statut) >= 0;
    var sante = r.sante || {}, manque = [['anthropic', 'Anthropic (Opus, le Manitou)'], ['openai', 'OpenAI (GPT)'], ['google', 'Google (Gemini)'], ['deepseek', 'DeepSeek'], ['elevenlabs', 'ElevenLabs (voix)']].filter(function (k) { return !sante[k[0]]; });
    if (manque.length) h += '<div class="lead">🔑 Clés absentes : ' + manque.map(function (k) { return k[1]; }).join(', ') + '. Les IA concernées restent hors du plateau.</div>';
    h += pcInterrupteur(r.config);
    if (e) {
      var st = PC_ST[e.statut] || [e.statut, ''];
      h += '<div class="kick">' + (e.mode === 'pilote' ? 'Pilote' : e.test ? '🧪 Émission de test' : '📣 Émission publique') + ' n° ' + e.id + ' · ' + esc(pcHeure(e.debut)) + '</div><h1>' + esc(e.titre || 'Titre en préparation…') + '</h1>';
      h += '<p class="meta">' + pcTag(st[0], st[1]) + (e.statut === 'preparation' ? ' étape : ' + esc(e.etape || '') : '') + ' · coût ' + pcTag('$' + Number(e.cout_usd || 0).toFixed(2)) + (e.budget_atteint ? ' ' + pcTag('budget atteint', 'r') : '') + '</p>';
      if (e.erreur) h += '<div class="warn">⚠️ ' + esc(e.erreur) + '</div>';
      if (vif) {
        h += '<div class="st-row"><button class="btn small" data-act="pc-cmd" data-id="suivant">⏭️ Bloc suivant</button><button class="btn small" data-act="pc-cmd" data-id="aller_conclusion">🏁 Aller à la conclusion</button><button class="btn small" data-act="pc-cmd" data-id="terminer">⏹️ Terminer</button><button class="btn small" data-act="pc-cmd" data-id="annuler">✖️ Annuler</button><button class="btn small" data-act="pc-cmd" data-id="relancer">🔁 Relancer le réalisateur</button></div>';
        h += '<div class="st-row" style="margin-top:6px"><span class="st-l">Rendre muet :</span>' + (r.plateau || []).map(function (id) { var p = pcPerso(id); return '<button class="btn small" data-act="pc-muet" data-id="' + esc(id) + '">' + esc(p.emoji + ' ' + p.nom) + '</button>'; }).join('') + '</div>';
        if (e.statut === 'direct') h += '<h2>Faire intervenir</h2><div class="st-form"><input class="in" id="pc-inj" maxlength="400" placeholder="Une question de la régie, ou une consigne pour le Grand Manitou"><div class="st-row"><button class="btn small go" data-act="pc-inj" data-id="question_ajouter">💬 Poser au plateau</button><button class="btn small" data-act="pc-inj" data-id="manitou">🔮 Invoquer le Grand Manitou</button></div></div>';
      }
      if (e.replay_url) h += '<h2>Écouter</h2><audio controls preload="none" src="' + esc(e.replay_url) + '" style="width:100%"></audio>';
      else if (e.statut === 'direct') h += '<p><a class="btn small" href="/podcast/" target="_blank" rel="noopener" data-stop="1">🎧 Écouter le direct sur /podcast' + (e.test ? ' (visible par vous seul)' : '') + '</a></p>';
      var segs = (r.segments || []).filter(function (s) { return s.origine !== 'fond'; }), cur = pcCourant(), now = pcNow();
      if (segs.length) {
        h += '<h2>Timeline · ' + segs.filter(function (s) { return s.statut === 'pret' || s.statut === 'joue'; }).length + ' / ' + segs.length + ' répliques prêtes</h2><div class="st-tl">';
        var bloc = -1, blocs = (e.deroule && e.deroule.blocs) || [];
        segs.forEach(function (s) {
          if (s.bloc !== bloc) { bloc = s.bloc; h += '<div class="st-bloc">' + esc((blocs[bloc] && blocs[bloc].titre) || 'Bloc ' + (bloc + 1)) + (blocs[bloc] && blocs[bloc].conclusion ? ' · 🔒 conclusion premium' : '') + '</div>'; }
          var p = pcPerso(s.voix), passe = s.debut_prevu && Date.parse(s.debut_prevu) + (s.duree_ms || 0) < now, coupable = ['a_ecrire', 'a_dire', 'pret'].indexOf(s.statut) >= 0 && !(s.debut_prevu && Date.parse(s.debut_prevu) <= now + 3000);
          var tx = String(s.texte || s.consigne || '').replace(/\[[^\]]{1,40}\]/g, '').trim();
          h += '<div class="st-seg' + (cur && cur.id === s.id ? ' cur' : '') + (passe ? ' passe' : '') + (s.statut === 'coupe' || s.statut === 'erreur' ? ' off' : '') + '" style="--c:' + esc(p.couleur || '#999') + '"><div class="st-sh"><b>' + esc(p.emoji + ' ' + p.nom) + '</b>' + (s.origine !== 'deroule' ? pcTag(s.origine, 'b') : '') + (s.meta && s.meta.interrompt ? pcTag('coupe la parole', 'a') : s.meta && s.meta.chevauche ? pcTag('chevauche', 'a') : '') + (s.meta && s.meta.refus ? pcTag('bloqué', 'r') : '') + pcTag(PC_SEG[s.statut] || s.statut, s.statut === 'erreur' ? 'r' : s.statut === 'pret' || s.statut === 'joue' ? 'g' : '') + (s.duree_ms ? '<span class="st-d">' + pcDuree(s.duree_ms) + '</span>' : '') +
            (s.audio_url ? '<button class="btn small" data-act="pc-ecoute" data-id="' + esc(s.audio_url) + '" title="Écouter cette réplique">▶</button>' : '') + (coupable ? '<button class="btn small" data-act="pc-couper" data-id="' + s.id + '" title="Couper cette réplique">✂️</button>' : '') + '</div>' +
            (tx ? '<div class="st-tx' + (s.texte ? '' : ' cons') + '">' + esc(tx.length > 320 ? tx.slice(0, 319) + '…' : tx) + '</div>' : '') + '</div>';
        });
        h += '</div>';
      }
    }
    if (!vif) {
      h += '<h2>Lancer</h2><p class="st-small">' + (r.config.mode_test ? '🧪 Mode test : le direct passe sur /podcast <b>pour vous seul</b> (connecté avec votre compte de rédacteur en chef) et pour vos comptes testeurs (Paramètres), sans push, sans Telegram, sans replay public.' : '📣 Mode public : le direct passe sur /podcast <b>pour tout le monde</b>, avec la push et Telegram si vous les avez activés.') + ' Le pilote prépare l’émission sans direct, à écouter ici.</p>' +
        '<div class="st-grid"><label>Type<select class="in" id="pcl-mode"><option value="direct">🔴 Direct' + (r.config.mode_test ? ' (test, privé)' : ' (public)') + '</option><option value="pilote">🎧 Pilote (préparé, pas de direct)</option></select></label>' +
        '<label>Durée (min)<input class="in" id="pcl-duree" type="number" min="3" max="60" value="5" inputmode="numeric"></label><label>Dans (min)<input class="in" id="pcl-dans" type="number" min="0" max="240" value="0" inputmode="numeric"></label></div>' +
        '<button class="btn go" data-act="pc-lancer">🚀 Lancer</button>';
    }
    var ems = (r.emissions || []).filter(function (x) { return !e || x.id !== e.id; });
    // (les émissions de test portent 🧪 dans la liste)
    if (ems.length) h += '<h2>Émissions précédentes</h2>' + ems.slice(0, 10).map(function (x) { var st = PC_ST[x.statut] || [x.statut, '']; return '<div class="st-em"><div><b>' + esc(x.titre || 'Sans titre') + '</b><br><span class="st-small">' + esc(pcHeure(x.debut_reel || x.debut)) + ' · ' + (x.mode === 'pilote' ? 'pilote' : x.test ? '🧪 test' : '📣 public') + ' · $' + Number(x.cout_usd || 0).toFixed(2) + '</span> ' + pcTag(st[0], st[1]) + '</div>' + (x.replay_url ? '<audio controls preload="none" src="' + esc(x.replay_url) + '"></audio>' : '') + '</div>'; }).join('');
    return h;
  }
  function pcInterrupteur(c) {
    // 🧪 l'interrupteur unique (06/12/2026) : même moteur, même page ; il décide seulement qui voit l'émission
    return '<div class="st-int ' + (c.mode_test ? 'test' : 'public') + '"><div><b>' + (c.mode_test ? '🧪 Mode test' : '📣 Mode public') + '</b><br><span class="st-small">' + (c.mode_test ? 'Les émissions (automatiques ou lancées ici) ne sont visibles et audibles que par vous sur /podcast. Pas de push, pas de Telegram, pas de replay public.' : 'Les émissions sont diffusées à tous sur /podcast, avec la push et Telegram si activés.') + '</span></div>' +
      '<button class="btn small' + (c.mode_test ? ' go' : '') + '" data-act="pc-test">' + (c.mode_test ? '📣 Passer en public' : '🧪 Repasser en test') + '</button></div>';
  }
  function pcMicro(r) {
    var e = r.emission, cfg = r.config, ouvert = e && e.statut === 'direct';
    var h = '<p class="lead">Votre vraie voix passe à l’antenne telle quelle, précédée d’un jingle ; elle est transcrite pour que les IA vous répondent. Les abonnés premium peuvent voter « on veut Jonathan » : vous êtes prévenu à ' + esc(String(cfg.jonathan.seuil_votes)) + ' votes.</p>';
    h += '<p class="meta">Votes « on veut Jonathan » pour cette émission : <b>' + (r.votes_jonathan || 0) + '</b> / ' + esc(String(cfg.jonathan.seuil_votes)) + '</p>';
    if (!ouvert) return h + '<div class="warn">Le micro s’ouvre seulement pendant le direct.</div>';
    var m = S.pcMic, fin = pcFinProche(r);
    h += pcMicroContexte(r);
    if (fin.ferme && !m) return h + '<div class="warn">🔒 ' + (fin.conclusion ? 'La conclusion a commencé : le micro est fermé jusqu’à la prochaine émission.' : 'L’émission arrive à sa conclusion : le micro est fermé (votre voix tomberait dans le verdict).') + '</div>';
    if (fin.ferme && m) h += '<div class="warn">⚠️ L’émission arrive à sa conclusion : envoyez tout de suite, sinon votre voix ne passera pas.</div>';
    // micro (07/12/2026, Jonathan) : « Prendre la parole » enregistre tout de suite ; le choix du micro, l'onde et « on vous entend »
    // servent de test pendant l'enregistrement (un autre micro choisi = l'enregistrement repart dessus)
    if (m && m.etat === 'ouverture') h += '<div class="st-mic"><div class="st-small">Ouverture du micro… (autorisez-le si le navigateur le demande)</div></div>';
    else if (m && m.etat === 'pret') h += '<div class="st-mic"><div class="st-small">Réécoutez-vous avant d’envoyer :</div><audio controls preload="auto" src="' + esc(m.url) + '" style="width:100%"></audio><div class="st-row"><button class="st-micb on" data-act="pc-micro-envoyer">📡 Envoyer à l’antenne</button></div><div class="st-row"><button class="btn small" data-act="pc-micro-recommencer">Recommencer</button><button class="btn small" data-act="pc-micro-annuler">Supprimer</button></div></div>';
    else if (m && m.etat === 'envoi') h += '<div class="st-mic"><div class="st-small">📡 Envoi à l’antenne…</div></div>';
    else if (m && m.etat === 'enreg') h += '<div class="st-mic"><button class="st-micb on" data-act="pc-micro" aria-pressed="true">⏹️ Terminer</button><div class="st-mic-tete"><span class="st-small" id="st-mic-t">● Enregistrement… ' + pcDuree(Date.now() - m.t0) + ' (3 min au plus)</span><span class="st-mic-etat" id="st-mic-etat">Parlez…</span></div><canvas class="st-onde" id="st-onde" width="640" height="84" aria-hidden="true"></canvas>' + pcMicsHTML(m) + '<div class="st-row"><button class="btn small" data-act="pc-micro-recommencer">Recommencer</button><button class="btn small" data-act="pc-micro-annuler">Annuler sans envoyer</button></div></div>';
    else h += '<div class="st-mic"><button class="st-micb" data-act="pc-micro" aria-pressed="false">🎙️ Prendre la parole</button><div class="st-small">L’enregistrement démarre tout de suite : vérifiez sur l’onde qu’on vous entend (sinon, changez de micro). « Terminer », réécoutez-vous, puis « Envoyer à l’antenne ». Le son des pages /podcast ouvertes dans ce navigateur est coupé pendant l’enregistrement.</div></div>';
    var faites = (r.questions || []).filter(function (q) { return q.source === 'jonathan'; });
    if (faites.length) h += '<h2>Vos interventions</h2>' + faites.map(function (q) { return '<div class="st-q"><div class="st-qh">' + pcTag((PC_Q[q.statut] || [q.statut])[0], (PC_Q[q.statut] || [])[1]) + ' <span class="st-small">' + esc(when(q.created_at)) + '</span></div><div>' + esc(q.texte) + '</div></div>'; }).join('');
    return h;
  }
  // Où Jonathan va tomber (07/12/2026 : « je ne vais pas parler dans le vide, je dois savoir de quoi on parle ») : le sujet du moment,
  // la réplique à l'antenne et les suivantes déjà enregistrées, avec leur heure. Personne ne lui pose de question : c'est lui qui
  // intervient, sa voix passe après la réplique en cours à l'envoi, puis le plateau lui répond sur ce qu'il a dit.
  // même règle que le serveur (finProche dans pc.ts) : fermé dès la conclusion, ou quand il reste au plus 2 répliques du débat avant elle
  function pcFinProche(r) {
    var now = pcNow(), l = (r.segments || []).filter(function (s) { return s.origine !== 'fond' && s.statut !== 'coupe' && s.statut !== 'erreur'; });
    var commence = function (s) { return !!s.debut_prevu && Date.parse(s.debut_prevu) <= now; };
    var conclusion = l.some(function (s) { return s.conclusion && commence(s); });
    var restantes = l.filter(function (s) { return !s.conclusion && s.origine === 'deroule' && !commence(s); }).length;
    var aConclusion = l.some(function (s) { return s.conclusion; });
    return { conclusion: conclusion, restantes: aConclusion ? restantes : null, ferme: conclusion || (aConclusion && restantes <= 2) };
  }
  function pcMicroContexte(r) {
    var e = r.emission, now = pcNow(), dit = function (t) { return String(t || '').replace(/\[[^\]\n]{1,40}\]/g, '').replace(/\s{2,}/g, ' ').trim(); };
    var segs = (r.segments || []).filter(function (s) { return s.origine !== 'fond' && s.statut !== 'coupe' && s.statut !== 'erreur' && s.debut_prevu; });
    var cur = segs.filter(function (s) { var d = Date.parse(s.debut_prevu); return d <= now && d + Number(s.duree_ms || 0) > now; }).pop() || null;
    var suite = segs.filter(function (s) { return Date.parse(s.debut_prevu) > now && s.texte; }).sort(function (a, b) { return Date.parse(a.debut_prevu) - Date.parse(b.debut_prevu); }).slice(0, 3);
    var ref = cur || suite[0], blocs = (e.deroule && e.deroule.blocs) || [], bloc = ref ? blocs[ref.bloc] : null;
    var ligne = function (s, quand) { var p = pcPerso(s.voix); return '<div class="st-q"><div class="st-qh"><b>' + esc(p.emoji + ' ' + p.nom) + '</b> <span class="st-small">' + esc(quand) + '</span></div><div>' + esc(dit(s.texte).slice(0, 320) || '…') + '</div></div>'; };
    var h = '<h2>De quoi on parle en ce moment</h2>';
    h += '<p class="meta">Sujet : <b>' + esc(bloc ? bloc.titre : 'entre deux sujets') + '</b>' + (bloc && bloc.conclusion ? ' (c’est la conclusion)' : '') + '</p>';
    h += cur ? ligne(cur, 'à l’antenne, encore ' + Math.max(1, Math.round((Date.parse(cur.debut_prevu) + Number(cur.duree_ms || 0) - now) / 1000)) + ' s') : '<p class="st-small">Rien à l’antenne à cette seconde.</p>';
    if (suite.length) h += '<p class="st-l" style="margin-top:10px">Ce qui vient ensuite (déjà enregistré) :</p>' + suite.map(function (s) { return ligne(s, 'dans ' + Math.max(1, Math.round((Date.parse(s.debut_prevu) - now) / 1000)) + ' s'); }).join('');
    h += '<p class="st-small" style="margin-top:10px">Personne ne vous pose de question : c’est vous qui prenez la parole, sur le sujet ci-dessus. Votre voix passe juste après la réplique en cours quand vous touchez « Envoyer à l’antenne » ; Opus puis une autre IA vous répondent aussitôt sur ce que vous avez dit, et reprennent le sujet. Restez court : pendant que vous parlez, l’émission continue, et les IA savent que vous réagissez à ce qui s’est dit un peu plus tôt.</p>';
    return h;
  }
  function pcFile(r) {
    var qs = (r.questions || []).filter(function (q) { return q.source !== 'jonathan'; });
    var h = '<p class="lead">Chaque question est vérifiée par deux IA : deux « oui » = file d’attente, deux « troll » = charriée à l’antenne puis biffée, désaccord = écartée. Vous pouvez forcer la décision.</p>';
    // chat en direct (07/12/2026) : les plus récents en haut ; masquer = disparaît chez tout le monde au passage suivant (5 s)
    var ch = (r.chat || []).slice().reverse();
    if (ch.length) h += '<h2>Chat en direct · ' + ch.length + ' message' + pl(ch.length) + (ch.length >= 150 ? ' (les 150 derniers)' : '') + '</h2><div class="st-chat">' + ch.map(function (m) {
      var off = m.statut === 'masque';
      return '<div class="st-q' + (off ? ' biffee' : '') + '"><div class="st-qh"><b>' + esc(m.prenom || 'Anonyme · ' + String(m.code || '').toUpperCase()) + '</b> ' + (m.premium ? pcTag('premium', 'g') : pcTag('gratuit')) + ' <span class="st-small">' + esc(pcHeure(m.created_at)) + '</span></div>' + esc(m.texte) +
        '<div class="st-row"><button class="btn small" data-act="pc-chat-m" data-id="' + m.id + '" data-i="' + (off ? '0' : '1') + '">' + (off ? '↩️ Rétablir' : '🙈 Masquer') + '</button>' + (m.code ? '<button class="btn small" data-act="pc-chat-b" data-id="' + esc(m.code) + '">🚫 Fermer le chat à cette personne</button>' : '') + '</div></div>';
    }).join('') + '</div><h2>Questions</h2>';
    if (!qs.length) return h + '<p class="muted">Aucune question pour l’instant.</p>';
    return h + qs.map(function (q) {
      var st = PC_Q[q.statut] || [q.statut, ''], v = q.verdicts || [];
      return '<div class="st-q' + (q.statut === 'troll' || q.statut === 'ecartee' ? ' biffee' : '') + '"><div class="st-qh"><b>' + esc(q.auteur_nom || 'Auditeur') + '</b> ' + pcTag(q.source) + (q.premium ? pcTag('premium', 'g') : '') + pcTag(st[0], st[1]) + ' <span class="st-small">' + esc(when(q.created_at)) + '</span></div><div class="st-qt">' + esc(q.texte) + '</div>' +
        // question vocale : l'enregistrement (à écouter avant l'antenne) et ce que Scribe a entendu, mot pour mot
        (q.audio_url && q.source === 'site' ? '<div class="st-small">🎙️ Question vocale' + (q.voix_antenne ? ' · <b>sa voix passera à l’antenne</b>' : ' · lue par le plateau') + '</div><audio controls preload="none" src="' + esc(q.audio_url) + '" style="width:100%;height:36px;margin:4px 0"></audio>' + (q.transcription && q.transcription !== q.texte ? '<div class="st-small">Entendu : « ' + esc(q.transcription) + ' »</div>' : '') : '') +
        (q.raison ? '<div class="st-small">Raison : ' + esc(q.raison) + '</div>' : '') + (Array.isArray(v) && v.length ? '<div class="st-small">Juges : ' + v.map(function (j) { return esc((j.modele || j.juge || '?') + ' → ' + (j.verdict || j.decision || '?')); }).join(' · ') + '</div>' : '') +
        (['attente', 'ecartee', 'troll', 'acceptee'].indexOf(q.statut) >= 0 ? '<div class="st-row">' + (q.statut !== 'acceptee' ? '<button class="btn small" data-act="pc-q" data-id="' + q.id + '" data-i="1">✅ Accepter</button>' : '') + (q.statut !== 'ecartee' ? '<button class="btn small" data-act="pc-q" data-id="' + q.id + '" data-i="0">🚫 Écarter</button>' : '') + '</div>' : '') + '</div>';
    }).join('');
  }
  function pcSujets(r) {
    var e = r.emission; if (!e) return '<p class="muted">Pas d’émission : les sujets apparaissent dès la préparation (articles publiés la veille).</p>';
    var d = e.dossier || {}, dr = e.deroule || {}, h = '';
    h += '<h2>Articles du dossier' + (d.source === 'derniers' ? ' (derniers articles, essai)' : d.veille ? ' (publiés le ' + esc(d.veille) + ')' : '') + '</h2>';
    // fiche de chaque article (mini-RAG, 06/12/2026) : résumé section par section ; chaque réplique ne reçoit que les sections utiles
    h += (d.articles || []).map(function (a, i) {
      var f = a.fiche || {}, secs = f.sections || [];
      return '<div class="st-em"><div style="flex:1;min-width:0"><a href="' + esc(a.url) + '" target="_blank" rel="noopener" data-stop="1"><b>' + esc(a.titre) + '</b></a> ' + (a.premium ? pcTag('premium', 'g') : '') + (a.actu_premium ? pcTag('actu premium', 'g') : '') + '<br><span class="st-small">' + esc(f.resume || a.chapo || '') + '</span>' +
        (secs.length ? '<details style="margin-top:6px"><summary class="st-small">Fiche : ' + secs.length + ' section' + pl(secs.length) + ' résumée' + pl(secs.length) + ' (ce que lisent les IA)</summary>' + secs.map(function (s) { return '<div class="st-q"><b>a' + (i + 1) + esc(s.id) + ' · ' + esc(s.titre) + '</b><div class="st-small">' + esc(s.resume) + '</div>' + ((s.citations || []).length ? '<div class="st-small"><i>' + esc(s.citations.join(' ')) + '</i></div>' : '') + '</div>'; }).join('') + '</details>' : '') + '</div></div>';
    }).join('') || '<p class="muted">Dossier en préparation…</p>';
    if (d.vote) {
      var vt = d.vote.tour || {}, vd = d.vote.dernier;
      h += '<h2>Vote des abonnés (évoqué une ou deux fois au plus)</h2>' + (vt.mois ? '<p class="st-small">' + esc(vt.phase || '') + ' · ' + (vt.jours_restants || 0) + ' jour(s) restants · ' + (vt.votants || 0) + ' votant(s)' + (d.vote.premium ? ' sur plus de ' + d.vote.premium + ' abonnés premium' : '') + '</p>' : '') +
        ((vt.candidats || []).map(function (c) { return '<div class="st-q">' + esc(c.titre) + ' <span class="st-small">' + (c.proposant ? 'proposé par ' + esc(c.proposant) + ' · ' : '') + c.votes + ' vote' + pl(c.votes) + '</span></div>'; }).join('')) +
        (vd ? '<p class="st-small">Dernier gagnant (' + esc(vd.mois) + ') : « ' + esc(vd.titre) + ' »' + (vd.publie ? ', publié' : ', en préparation') + '</p>' : '');
    }
    if ((d.questions_avance || []).length) h += '<h2>Questions reçues d’avance</h2>' + d.questions_avance.map(function (q) { return '<div class="st-q"><b>' + esc(q.auteur_nom || 'Auditeur') + '</b> : ' + esc(q.texte) + '</div>'; }).join('');
    if (dr.blocs) {
      h += '<h2>Déroulé</h2>' + (dr.sommaire && dr.sommaire.length ? '<p class="st-small">Sommaire annoncé : ' + esc(dr.sommaire.join(' · ')) + '</p>' : '');
      h += dr.blocs.map(function (b, i) { return '<div class="st-q"><b>' + (i + 1) + '. ' + esc(b.titre) + '</b>' + (b.conclusion ? ' ' + pcTag('🔒 conclusion premium', 'a') : '') + '<div class="st-small">' + ((b.tours || []).map(function (t) { var p = pcPerso(t.voix); return esc(p.emoji + ' ' + (t.intention || '')) + (t.vote ? ' 🗳️' : '') + ((t.sections || []).length ? ' <span style="opacity:.6">[' + esc(t.sections.join(', ')) + ']</span>' : ''); }).join('<br>')) + '</div></div>'; }).join('');
    }
    return h;
  }
  function pcPlateau(r) {
    var cfg = r.config, sante = r.sante || {}, res = r.modeles_resolus || {}, ml = S.pcModeles || {}, vl = S.pcVoix;
    var h = '<p class="lead">Chaque IA est jouée par le vrai modèle qu’elle représente. Une IA dont la clé manque reste hors du plateau. Les modifications s’appliquent à la prochaine émission.</p>';
    h += '<div class="st-row"><button class="btn small" data-act="pc-diagnostic">🩺 ' + (S.pcDiagEnCours ? 'Vérification en cours…' : 'Tout vérifier (IA, voix, crédits, Telegram…)') + '</button><button class="btn small" data-act="pc-voix-liste">🗣️ ' + (vl ? 'Voix du compte chargées (' + vl.length + ')' : 'Charger les voix du compte ElevenLabs') + '</button></div>';
    if (sante.bunny_mal_regle) h += '<p class="st-small">⚠️ Le secret BUNNY_CDN_URL ne pointe pas sur la zone de diffusion publique (attendu : https://posthumain-podcast.b-cdn.net). En attendant, les voix sont rangées chez Supabase.</p>';
    if (S.pcDiag) h += '<h2>🩺 Vérification du ' + esc(when(S.pcDiag.at)) + ' : ' + (S.pcDiag.tout_ok ? 'tout est prêt ✓' : 'des points à corriger') + '</h2><div class="st-j">' + (S.pcDiag.tests || []).map(function (t) { return '<div class="' + (t.ok ? 'info' : t.info ? 'info' : 'erreur') + '"><span>' + (t.ok ? '✅' : t.info ? 'ℹ️' : '❌') + ' ' + esc(t.nom) + (t.ms ? ' · ' + (Math.round(t.ms / 100) / 10).toString().replace('.', ',') + ' s' : '') + '</span>' + esc(t.detail || '') + '</div>'; }).join('') + '</div>';
    if (vl) h += '<datalist id="pc-voix-dl">' + vl.map(function (v) { return '<option value="' + esc(v.id) + '">' + esc(v.nom + (v.genre ? ' · ' + v.genre : '') + (v.accent ? ' · ' + v.accent : '')) + '</option>'; }).join('') + '</datalist>';
    h += (cfg.personnages || []).map(function (p, i) {
      var cle = sante[p.fournisseur], resolu = res[p.fournisseur + ':' + p.modele];
      return '<div class="st-perso" style="--c:' + esc(p.couleur) + '"><div class="st-ph"><span class="st-av">' + esc(p.emoji) + '</span><div><b>' + esc(p.nom) + '</b> <span class="st-small">' + esc((p.genre === 'f' ? 'voix de femme' : 'voix d’homme') + ' · ' + (p.role === 'maitre' ? 'maître de cérémonie' : p.role === 'manitou' ? 'Grand Manitou' : 'chroniqueur·se')) + '</span><br>' + (cle ? pcTag('clé ' + p.fournisseur + ' ✓', 'g') : pcTag('clé ' + p.fournisseur + ' absente', 'r')) + (resolu ? pcTag('remplacé par ' + resolu, 'a') : '') + '</div>' +
        '<label class="st-sw"><input type="checkbox" id="pcpe-actif-' + i + '"' + (p.actif !== false ? ' checked' : '') + '> au plateau</label></div>' +
        '<p class="st-small">' + esc(p.caractere) + '<br><i>Défaut : ' + esc(p.defaut) + '</i></p>' +
        '<div class="st-grid"><label>Modèle<input class="in" id="pcpe-mod-' + i + '" value="' + esc(p.modele) + '"' + (ml[p.fournisseur] ? ' list="pc-ml-' + esc(p.fournisseur) + '"' : '') + '></label><label>Voix (id ElevenLabs)<input class="in" id="pcpe-voix-' + i + '" value="' + esc(p.voix) + '"' + (vl ? ' list="pc-voix-dl"' : '') + '></label><label>Volume<input class="in" id="pcpe-gain-' + i + '" type="number" min="0.5" max="1.5" step="0.05" value="' + esc(String(p.gain || 1)) + '" inputmode="decimal"></label></div>' +
        (ml[p.fournisseur] ? '<datalist id="pc-ml-' + esc(p.fournisseur) + '">' + ml[p.fournisseur].map(function (m) { return '<option value="' + esc(m) + '">'; }).join('') + '</datalist>' : '') +
        '<div class="st-row"><button class="btn small" data-act="pc-echantillon" data-id="' + esc(p.id) + '">🔊 Échantillon de voix</button>' + (cle ? '<button class="btn small" data-act="pc-modeles" data-id="' + esc(p.fournisseur) + '">📋 Modèles ' + esc(p.fournisseur) + (ml[p.fournisseur] ? ' (' + ml[p.fournisseur].length + ')' : '') + '</button>' : '') + '</div></div>';
    }).join('');
    return h + '<button class="btn go" data-act="pc-plateau-sauver">💾 Enregistrer le plateau</button>';
  }
  function pcCouts(r) {
    var c = r.couts || {}, b = r.config.budget || {};
    var h = '<div class="st-tot"><div><b>$' + Number(c.emission || 0).toFixed(2) + '</b><span>émission en cours ou dernière · plafond $' + esc(String(b.par_emission_usd)) + '</span></div><div><b>$' + Number(c.mois || 0).toFixed(2) + '</b><span>ce mois-ci · plafond $' + esc(String(b.mensuel_usd)) + '</span></div></div>';
    h += '<p class="st-small">Plafond par émission atteint : les répliques pas encore écrites sont coupées, la conclusion reste. Plafond mensuel atteint : plus d’émission automatique jusqu’au mois suivant.</p>';
    h += '<h2>Par modèle (31 derniers jours)</h2>' + ((c.par_modele || []).map(function (m) { var max = (c.par_modele[0] || {}).usd || 1; return '<div class="st-bar"><span>' + esc(m.modele) + '</span><b>$' + Number(m.usd).toFixed(2) + '</b><i style="width:' + Math.max(2, Math.round(100 * m.usd / max)) + '%"></i></div>'; }).join('') || '<p class="muted">Rien encore.</p>');
    return h;
  }
  function pcJournal(r) {
    return '<div class="st-j">' + ((r.journal || []).map(function (j) { return '<div class="' + esc(j.niveau) + '"><span>' + esc(when(j.created_at)) + (j.emission_id ? ' · n° ' + j.emission_id : '') + '</span>' + esc(j.texte) + '</div>'; }).join('') || '<p class="muted">Rien pour l’instant.</p>') + '</div>';
  }
  function pcJoursHTML(pre, l) { return '<div class="st-jours">' + [1, 2, 3, 4, 5, 6, 0].map(function (j) { return '<label><input type="checkbox" id="' + pre + j + '"' + ((l || []).indexOf(j) >= 0 ? ' checked' : '') + '> ' + JOURS_C[j] + '</label>'; }).join('') + '</div>'; }
  function pcParametres(r) {
    var c = r.config, d = c.dynamique || {}, sante = r.sante || {};
    var n = function (id, lab, v, min, max, step) { return '<label>' + lab + '<input class="in" id="' + id + '" type="number" min="' + min + '" max="' + max + '" step="' + (step || 1) + '" value="' + esc(String(v)) + '" inputmode="decimal"></label>'; };
    var h = pcInterrupteur(c) + '<label class="st-sw big"><input type="checkbox" id="pcp-actif"' + (c.actif ? ' checked' : '') + '> Émissions automatiques actives</label><p class="st-small">Désactivé : rien ne part tout seul, vous pouvez toujours lancer un pilote ou un direct d’essai depuis l’Antenne. Pas d’émission sans article publié la veille.</p>';
    h += '<h2>Quand</h2>' + pcJoursHTML('pcp-j', c.jours) + '<div class="st-grid"><label>Heure du direct<input class="in" id="pcp-heure" type="time" value="' + esc(c.heure) + '"></label>' + n('pcp-duree', 'Durée (min)', c.duree_min, 5, 60) + n('pcp-prep', 'Préparation avant (min)', c.preparation_min, 20, 180) + n('pcp-sujets', 'Sujets par émission', c.sujets_max || 2, 1, 5) + '</div>' +
      '<label class="st-lab">Public visé (règle commune à toutes les IA)<textarea class="in" id="pcp-public" rows="2" maxlength="300">' + esc(c.public_vise || '') + '</textarea></label><p class="st-small">Un article sur lequel un auditeur a posé une question est toujours débattu, quitte à faire un sujet de plus.</p>';
    h += '<label class="st-sw"><input type="checkbox" id="pcp-pal"' + (c.paliers && c.paliers.actif ? ' checked' : '') + '> Plus d’émissions par semaine quand le nombre d’abonnés premium augmente (paliers)</label>';
    h += '<h2>Nom</h2><div class="st-grid"><label>Nom de l’émission<input class="in" id="pcp-nom" maxlength="40" value="' + esc(c.nom) + '"></label><label>Sous-titre<input class="in" id="pcp-sous" maxlength="120" value="' + esc(c.sous_titre) + '"></label></div>';
    h += '<h2>Budget</h2><div class="st-grid">' + n('pcp-bud-e', 'Par émission ($)', c.budget.par_emission_usd, 1, 50, 0.5) + n('pcp-bud-m', 'Par mois ($)', c.budget.mensuel_usd, 5, 500, 5) + '</div>';
    h += '<h2>Écoute et questions</h2><div class="st-grid">' + n('pcp-anon', 'Sans compte (min)', Math.round(c.ecoute.anonyme_s / 60), 1, 30) + n('pcp-grat', 'Compte gratuit (min)', Math.round(c.ecoute.gratuit_s / 60), 2, 60) + n('pcp-qmax', 'Questions par auditeur', c.questions.max_par_auditeur, 1, 10) + n('pcp-evap', 'Questions avant qu’une biffée s’évapore', c.questions.evaporation, 1, 10) + n('pcp-man', 'Interventions du Manitou max.', c.manitou.interventions_max, 0, 5) + n('pcp-jseuil', 'Votes pour appeler Jonathan', c.jonathan.seuil_votes, 1, 100) + '</div>';
    h += '<h2>Dynamique du plateau</h2><div class="st-grid">' + n('pcp-int', 'Coupures de parole (%)', Math.round((d.interruptions || 0) * 100), 0, 40) + n('pcp-chev', 'Chevauchements (%)', Math.round((d.chevauchements || 0) * 100), 0, 40) + n('pcp-rir', 'Rires de fond (%)', Math.round((d.rires || 0) * 100), 0, 50) + n('pcp-rvol', 'Volume des rires (%)', Math.round((d.rires_volume || 0.28) * 100), 10, 60) + '</div>';
    h += '<h2>Notification push</h2><label class="st-sw"><input type="checkbox" id="pcp-push"' + (c.push.actif ? ' checked' : '') + '> Push Webpushr au début de l’émission</label><p class="st-small">Ces jours-là, elle remplace la push d’article (jamais deux pushs le même jour).' + (sante.webpushr ? '' : ' ⚠️ Clé Webpushr absente.') + '</p>' + pcJoursHTML('pcp-pj', c.push.jours);
    // mails de l'émission (06/12/2026, Jonathan) : le récap régulier (jour, heure, brouillon ou envoi tout seul, jamais le jour du Grand
    // Format ou du best-of) et le brouillon de lancement, à peaufiner dans Ghost
    h += '<h2>Mails de l’émission</h2><p class="st-small">Le récap raconte la dernière émission : les sujets pour tous, le résumé du verdict pour les abonnés premium, une invitation à s’abonner pour les gratuits. Un seul mail, deux versions. Jamais en mode test.</p>' +
      '<label class="st-sw"><input type="checkbox" id="pcp-mail"' + (c.mail.actif ? ' checked' : '') + '> Préparer le récap automatiquement</label><div class="st-grid">' +
      '<label>Jour<select class="in" id="pcp-mjour">' + [0, 1, 2, 3, 4, 5, 6].map(function (j) { return '<option value="' + j + '"' + (Number(c.mail.jour) === j ? ' selected' : '') + '>' + JOURS_C[j] + '</option>'; }).join('') + '</select></label>' +
      '<label>Heure<input class="in" id="pcp-mheure" type="time" value="' + esc(c.mail.heure || '10:00') + '"></label>' +
      '<label>Ensuite<select class="in" id="pcp-mmode">' + [['brouillon', 'Brouillon à relire (je l’envoie)'], ['envoi', 'Envoi automatique']].map(function (o) { return '<option value="' + o[0] + '"' + ((c.mail.mode || 'brouillon') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label></div>' +
      '<label class="st-sw"><input type="checkbox" id="pcp-meviter"' + (c.mail.eviter !== false ? ' checked' : '') + '> Pas le jour du Grand Format ni du best-of du mois</label>' +
      '<div class="st-row"><button class="btn small" data-act="pc-mail-recap">📝 Préparer le récap maintenant (brouillon)</button><button class="btn small" data-act="pc-mail-lancement">🚀 Brouillon du mail de lancement</button></div>' +
      (c.mail.dernier ? '<p class="st-small">Dernier passage du récap : ' + esc(c.mail.dernier) + '</p>' : '');
    var ct = c.chat || {}, an = ct.animateur || {};
    h += '<h2>Chat en direct</h2><p class="st-small">Tous les membres (gratuits compris) écrivent pendant l’émission, 140 caractères, sans lien ; filtre de mots automatique, et vous masquez ce qui reste dans « File des questions ». L’animateur lit le chat de temps en temps (un résumé, jamais de prénom).</p>' +
      '<label class="st-sw"><input type="checkbox" id="pcp-chat"' + (ct.actif !== false ? ' checked' : '') + '> Chat ouvert</label><div class="st-grid">' + n('pcp-chint', 'Un message toutes les (s)', ct.intervalle_s || 8, 3, 60) + n('pcp-chmax', 'Messages par heure et par membre', ct.max_heure || 40, 5, 200) + '</div>' +
      '<label class="st-sw"><input type="checkbox" id="pcp-chan"' + (an.actif !== false ? ' checked' : '') + '> L’animateur lit le chat</label><div class="st-grid">' + n('pcp-chtous', 'Au plus toutes les (min)', Math.round((an.toutes_s || 120) / 60), 1, 15) + n('pcp-chmin', 'S’il y a au moins (nouveaux messages)', an.min_messages || 5, 1, 50) + n('pcp-chfois', 'Fois par émission, au plus', an.max_par_emission || 6, 0, 20) + '</div>';
    var hb = c.habillage || {};
    h += '<h2>Générique</h2><label class="st-sw"><input type="checkbox" id="pcp-hab"' + (hb.actif !== false ? ' checked' : '') + '> Générique chanté au début et à la fin de l’émission</label><div class="st-grid">' + n('pcp-habvol', 'Volume du générique (%)', Math.round((hb.volume || 0.5) * 100), 10, 150, 5) + '</div>' +
      '<div class="st-row"><button class="btn small" data-act="pc-habillage">🎵 Mettre à jour le générique</button></div><p class="st-small">L’animateur prend l’antenne sur les dernières notes du générique d’ouverture ; le générique de fin part après sa dernière phrase. Les deux fichiers viennent du dépôt (podcast/habillage/) : après un changement de fichier, touchez « Mettre à jour le générique ».</p>';
    h += '<h2>Telegram</h2><label class="st-sw"><input type="checkbox" id="pcp-tg"' + (c.telegram.actif ? ' checked' : '') + '> Bot de questions et annonce sur la chaîne</label><div class="st-grid"><label>Chaîne d’annonce (@nom ou id)<input class="in" id="pcp-tgch" value="' + esc(c.telegram.chaine || '') + '"></label><label>Lien du groupe (facultatif)<input class="in" id="pcp-tggr" value="' + esc(c.telegram.lien_groupe || '') + '"></label></div>' +
      '<div class="st-row"><button class="btn small" data-act="pc-telegram">🤖 ' + (c.telegram.bot ? 'Rebrancher @' + esc(c.telegram.bot) : 'Brancher le bot') + '</button>' + (c.telegram.bot ? '<button class="btn small" data-act="pc-tg-apercu">👀 Aperçu Telegram</button>' : '') + (sante.telegram ? '' : '<span class="st-small">⚠️ Ajoutez d’abord le secret Supabase TELEGRAM_PODCAST_BOT_TOKEN.</span>') + '</div>';
    if (c.mode_test) {
      var lb = c.labo || {};
      h += '<h2>🧪 Comptes testeurs</h2><p class="st-small">Ces comptes Posthumain voient les émissions de test sur /podcast <b>avec leur vrai rôle</b> (abonné gratuit, abonné premium), pour essayer le parcours d’un lecteur. Aucun droit de rédaction. Une adresse par ligne ; « tg:123456 » pour un compte Telegram non relié.</p>' +
        '<textarea class="in" id="pcp-testeurs" rows="3" placeholder="prenom@exemple.com">' + esc((c.testeurs || []).join('\n')) + '</textarea>';
      h += '<h2>🧪 Laboratoire</h2><p class="st-small">Seulement dans les émissions de test : simule la panne d’une IA pour entendre comment le plateau s’en sort (il charrie le retard, saute la réplique et continue).</p><div class="st-grid">' +
        '<label>IA à faire tomber<select class="in" id="pcp-lpanne"><option value="">Aucune</option>' + (c.personnages || []).map(function (p) { return '<option value="' + esc(p.id) + '"' + (lb.panne === p.id ? ' selected' : '') + '>' + esc(p.emoji + ' ' + p.nom) + '</option>'; }).join('') + '</select></label>' +
        '<label>Type<select class="in" id="pcp-ltype"><option value="panne"' + (lb.type !== 'retard' ? ' selected' : '') + '>Ne répond pas</option><option value="retard"' + (lb.type === 'retard' ? ' selected' : '') + '>Trop lente pour le direct</option></select></label>' +
        n('pcp-ltaux', 'Une réplique sur… (%)', Math.round((lb.taux == null ? 0.5 : lb.taux) * 100), 10, 100, 10) + '</div>';
    }
    h += '<h2>Page /podcast</h2><div class="st-row"><button class="btn small" data-act="pc-publier">🌐 Publier ou mettre à jour la page</button><a class="btn small" href="/podcast/" target="_blank" rel="noopener" data-stop="1">Ouvrir</a></div>';
    return h + '<div class="st-save"><button class="btn go" data-act="pc-sauver">💾 Enregistrer les paramètres</button></div>';
  }
  function pcLireParametres() {
    var q = function (id) { return S.root.querySelector('#' + id); }, num = function (id, def) { var v = Number(String(val(id)).replace(',', '.')); return isFinite(v) && val(id) !== '' ? v : def; }, coche = function (id) { var e = q(id); return !!(e && e.checked); };
    var jours = function (pre) { return [0, 1, 2, 3, 4, 5, 6].filter(function (j) { return coche(pre + j); }); };
    var c = pcR().config;
    return {
      actif: coche('pcp-actif'), nom: val('pcp-nom').trim() || c.nom, sous_titre: val('pcp-sous').trim() || c.sous_titre, jours: jours('pcp-j'), heure: val('pcp-heure') || c.heure,
      duree_min: num('pcp-duree', c.duree_min), sujets_max: num('pcp-sujets', c.sujets_max || 2), public_vise: (val('pcp-public') || '').trim() || c.public_vise, preparation_min: num('pcp-prep', c.preparation_min), paliers: { actif: coche('pcp-pal') },
      budget: { par_emission_usd: num('pcp-bud-e', c.budget.par_emission_usd), mensuel_usd: num('pcp-bud-m', c.budget.mensuel_usd) },
      ecoute: { anonyme_s: Math.round(num('pcp-anon', c.ecoute.anonyme_s / 60) * 60), gratuit_s: Math.round(num('pcp-grat', c.ecoute.gratuit_s / 60) * 60) },
      questions: { max_par_auditeur: num('pcp-qmax', c.questions.max_par_auditeur), evaporation: num('pcp-evap', c.questions.evaporation) },
      manitou: { interventions_max: num('pcp-man', c.manitou.interventions_max) }, jonathan: { seuil_votes: num('pcp-jseuil', c.jonathan.seuil_votes) },
      dynamique: { interruptions: num('pcp-int', 12) / 100, chevauchements: num('pcp-chev', 10) / 100, rires: num('pcp-rir', 20) / 100, rires_volume: num('pcp-rvol', 28) / 100 },
      push: { actif: coche('pcp-push'), jours: jours('pcp-pj') },
      mail: { actif: coche('pcp-mail'), jour: Number(val('pcp-mjour')), heure: val('pcp-mheure') || '10:00', mode: val('pcp-mmode') || 'brouillon', eviter: coche('pcp-meviter') },
      telegram: { actif: coche('pcp-tg'), chaine: val('pcp-tgch').trim(), lien_groupe: val('pcp-tggr').trim() },
      chat: { actif: coche('pcp-chat'), intervalle_s: num('pcp-chint', 8), max_heure: num('pcp-chmax', 40), animateur: { actif: coche('pcp-chan'), toutes_s: Math.round(num('pcp-chtous', 2) * 60), min_messages: num('pcp-chmin', 5), max_par_emission: num('pcp-chfois', 6) } },
      habillage: q('pcp-hab') ? { actif: coche('pcp-hab'), volume: Math.max(0.1, Math.min(1.5, num('pcp-habvol', 50) / 100)) } : c.habillage,
      testeurs: q('pcp-testeurs') ? val('pcp-testeurs').split(/[\s,;]+/).map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean) : c.testeurs,
      labo: q('pcp-lpanne') ? { panne: val('pcp-lpanne'), type: val('pcp-ltype') || 'panne', taux: Math.max(0.1, Math.min(1, num('pcp-ltaux', 50) / 100)) } : c.labo,
    };
  }
  // conversion MP3 dans le navigateur (07/12/2026) : les fonctions Supabase ne peuvent pas convertir l'audio, c'est l'appareil qui encode
  // l'intervention en MP3 avant l'envoi, pour qu'elle soit lisible partout et collée dans le fichier de réécoute. lamejs (LGPL, non
  // modifié) chargé à la demande, version figée ; sans lui, on garde l'enregistrement du navigateur.
  var PC_LAME = 'https://cdn.jsdelivr.net/npm/@breezystack/lamejs@1.2.7/dist/lamejs.iife.js', pcLameP = null;
  function pcChargerLame() {
    if (window.lamejs) return Promise.resolve(true);
    if (pcLameP) return pcLameP;
    pcLameP = new Promise(function (ok) { var s = document.createElement('script'); s.src = PC_LAME; s.async = true; s.crossOrigin = 'anonymous'; s.onload = function () { ok(!!window.lamejs); }; s.onerror = function () { pcLameP = null; ok(false); }; document.head.appendChild(s); setTimeout(function () { ok(!!window.lamejs); }, 10000); });
    return pcLameP;
  }
  function pcVersMp3(morceaux, frequence) {
    var n = 0, i; for (i = 0; i < morceaux.length; i++) n += morceaux[i].length;
    var brut = new Float32Array(n), o = 0, crete = 0; for (i = 0; i < morceaux.length; i++) { brut.set(morceaux[i], o); o += morceaux[i].length; }
    for (i = 0; i < n; i++) { var a = Math.abs(brut[i]); if (a > crete) crete = a; }
    var g = crete > 0 && crete < 0.5 ? Math.min(1.8, 0.9 / crete) : 1, dst = 44100, pas = frequence / dst, m = Math.floor(n / pas), s16 = new Int16Array(m);
    for (i = 0; i < m; i++) { var x = i * pas, i0 = Math.floor(x), f = x - i0, v0 = brut[i0] || 0, v1 = i0 + 1 < n ? brut[i0 + 1] : v0, v = (v0 + (v1 - v0) * f) * g; v = v > 1 ? 1 : v < -1 ? -1 : v; s16[i] = v < 0 ? v * 0x8000 : v * 0x7fff; }
    var enc = new window.lamejs.Mp3Encoder(1, dst, 96), parts = [];
    for (i = 0; i < m; i += 1152) { var b = enc.encodeBuffer(s16.subarray(i, i + 1152)); if (b.length) parts.push(new Uint8Array(b)); }
    var fin = enc.flush(); if (fin.length) parts.push(new Uint8Array(fin));
    return new Blob(parts, { type: 'audio/mpeg' });
  }
  function pcMicsHTML(m) {
    var l = m.micros || [];
    if (l.length < 2) return l.length ? '<div class="st-small">Micro : ' + esc(l[0].label || 'micro par défaut') + '</div>' : '';
    return '<label class="st-mic-sel">Micro <select class="in" id="st-mic-sel">' + l.map(function (d, i) { return '<option value="' + esc(d.deviceId) + '"' + (d.deviceId === m.micro ? ' selected' : '') + '>' + esc(d.label || ('Micro ' + (i + 1))) + '</option>'; }).join('') + '</select></label>';
  }
  function pcMicPeindre() { pcRepeindre(); if (S.doc && S.doc.kind === 'studio') paintDoc(); }
  // son des pages /podcast ouvertes dans ce navigateur coupé pendant l'enregistrement (sans écouteurs, le micro reprendrait l'émission)
  function pcSourdine(oui) { try { if (!S.pcBC) S.pcBC = new BroadcastChannel('posthumain-plateau'); S.pcBC.postMessage({ type: 'sourdine', muet: !!oui }); } catch (e) { /* navigateur sans BroadcastChannel */ } }
  function pcMicLiberer(m) { if (m && m.url) { try { URL.revokeObjectURL(m.url); } catch (e) { /* rien */ } } }
  function pcMicFermer(m) {
    if (!m) return; clearInterval(m.tic);
    try { if (m.rec && m.rec.state !== 'inactive') { m.garder = false; m.rec.stop(); } } catch (e) { /* rien */ }
    if (m.etat === 'enreg' || m.etat === 'ouverture') pcSourdine(false);
    try { m.flux.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* rien */ }
    try { if (m.ctx && m.ctx.state !== 'closed') m.ctx.close().catch(function () {}); } catch (e) { /* rien */ }
  }
  // bouton principal : « Prendre la parole » ouvre le test ; pendant l'enregistrement, « Envoyer à l'antenne »
  function pcMicroBasculer() {
    var m = S.pcMic;
    if (m && m.etat === 'enreg') { m.garder = true; clearInterval(m.tic); try { m.rec.stop(); } catch (e) { /* déjà arrêté */ } return; } // Terminer : on se réécoute avant d'envoyer
    if (!m) pcMicroOuvrir();
  }
  function pcMicroOuvrir(deviceId) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) { toast('Ce navigateur ne peut pas enregistrer le micro.', true); return; }
    pcChargerLame();
    pcMicFermer(S.pcMic); pcMicLiberer(S.pcMic);
    var voulu = deviceId || LS.get('wl-pc-micro') || '';
    S.pcMic = { etat: 'ouverture' }; pcMicPeindre();
    var cont = function (id) { return { audio: { deviceId: id ? { exact: id } : undefined, echoCancellation: true, noiseSuppression: true } }; };
    navigator.mediaDevices.getUserMedia(cont(voulu)).catch(function (err) {
      if (voulu && err && (err.name === 'OverconstrainedError' || err.name === 'NotFoundError')) { LS.set('wl-pc-micro', null); return navigator.mediaDevices.getUserMedia(cont('')); } // micro retenu débranché
      throw err;
    }).then(function (flux) {
      var AC = window.AudioContext || window.webkitAudioContext, ctx = new AC(), an = ctx.createAnalyser(); an.fftSize = 1024;
      var src = ctx.createMediaStreamSource(flux); src.connect(an); try { ctx.resume(); } catch (e) { /* rien */ }
      var piste = flux.getAudioTracks()[0], rg = piste && piste.getSettings ? piste.getSettings() : {};
      var m = S.pcMic = { etat: 'test', flux: flux, ctx: ctx, an: an, src: src, micro: rg.deviceId || voulu || '', micros: [], ouvert: Date.now(), hist: [], frequence: ctx.sampleRate, pcm: [] };
      if (m.micro) LS.set('wl-pc-micro', m.micro);
      navigator.mediaDevices.enumerateDevices().then(function (ds) { if (S.pcMic !== m) return; m.micros = ds.filter(function (d) { return d.kind === 'audioinput' && d.deviceId !== 'communications'; }); pcMicPeindre(); }).catch(function () { /* rien */ });
      // voix : énergie surtout entre 80 et 4 000 Hz (300–3 400 Hz ratait les voix graves)
      var td = new Float32Array(an.fftSize), fd = new Uint8Array(an.frequencyBinCount), hz = ctx.sampleRate / an.fftSize, b0 = Math.max(1, Math.floor(80 / hz)), b1 = Math.ceil(4000 / hz);
      m.tic = setInterval(function () {
        if (S.pcMic !== m) return;
        an.getFloatTimeDomainData(td); var s2 = 0; for (var i = 0; i < td.length; i++) s2 += td[i] * td[i]; var rms = Math.sqrt(s2 / td.length);
        an.getByteFrequencyData(fd); var tot = 0, bande = 0; for (var k = 1; k < fd.length; k++) { tot += fd[k]; if (k >= b0 && k <= b1) bande += fd[k]; }
        var voix = rms > 0.008 && tot > 0 && bande / tot > 0.6, now = Date.now();
        if (rms > 0.004) m.son = now; if (voix) m.vu = now;
        m.hist.push([rms, voix]); if (m.hist.length > 120) m.hist.shift();
        pcOnde(m);
        var st = document.getElementById('st-mic-etat');
        if (st) {
          var txt, cl;
          if (m.vu && now - m.vu < 1500) { txt = '✓ On vous entend'; cl = 'ok'; }
          else if (m.vu) { txt = '✓ On vous entend (pause)'; cl = 'ok'; } // une pause n'est pas un souci
          else if (m.son && now - m.son < 1500) { txt = 'Son capté : parlez un peu plus près'; cl = 'moyen'; }
          else if (now - (m.etat === 'enreg' ? m.t0 : m.ouvert) > 3000) { txt = 'Aucun son : choisissez un autre micro ou vérifiez qu’il n’est pas coupé'; cl = 'ko'; }
          else { txt = m.etat === 'enreg' ? '' : 'Parlez pour tester…'; cl = ''; }
          if (st.textContent !== txt) { st.textContent = txt; st.className = 'st-mic-etat ' + cl; }
        }
        if (m.etat === 'enreg') {
          var t = document.getElementById('st-mic-t'); if (t) t.textContent = '● Enregistrement… ' + pcDuree(now - m.t0) + ' (3 min au plus)';
          if (now - m.t0 > 180000) pcMicroBasculer();
        }
      }, 50);
      pcMicroEnreg();
    }).catch(function () { pcMicFermer(S.pcMic); S.pcMic = null; pcMicPeindre(); toast('Micro refusé ou introuvable : autorisez-le dans le navigateur.', true); });
  }
  // onde qui défile (6 dernières secondes) : verte = une voix, ambre = un son trop faible ; redessinée à chaque tic, même après un repaint
  function pcOnde(m) {
    var cv = document.getElementById('st-onde'); if (!cv) return;
    var c = cv.getContext('2d'), w = cv.width, h = cv.height, bw = w / 120; c.clearRect(0, 0, w, h);
    c.fillStyle = 'rgba(31,26,18,.18)'; c.fillRect(0, h / 2 - 0.5, w, 1);
    for (var k = 0; k < m.hist.length; k++) {
      var v = m.hist[k], a = Math.min(1, Math.sqrt(v[0]) * 3.2), bh = Math.max(1.5, a * (h - 6)), x = w - (m.hist.length - k) * bw;
      c.fillStyle = v[1] ? '#0a8a4c' : (v[0] > 0.004 ? '#c98a12' : '#b9ad92');
      c.fillRect(x + 1, (h - bh) / 2, Math.max(1, bw - 2), bh);
    }
  }
  function pcMicroEnreg() {
    var m = S.pcMic; if (!m || m.etat !== 'test') return;
    var mime = apMime(), rec = new MediaRecorder(m.flux, mime ? { mimeType: mime, audioBitsPerSecond: 96000 } : undefined), morceaux = [];
    // son brut en parallèle, pour la conversion MP3 (nœud muet : aucun retour du micro dans les haut-parleurs)
    try {
      var proc = m.ctx.createScriptProcessor(4096, 1, 1), muet = m.ctx.createGain(); muet.gain.value = 0;
      proc.onaudioprocess = function (ev) { if (S.pcMic === m && m.etat === 'enreg') m.pcm.push(new Float32Array(ev.inputBuffer.getChannelData(0))); };
      m.src.connect(proc); proc.connect(muet); muet.connect(m.ctx.destination);
    } catch (e) { /* MP3 impossible : on garde l'enregistrement du navigateur */ }
    m.rec = rec; m.etat = 'enreg'; m.t0 = Date.now(); m.garder = false; m.vu = 0; m.pcm = [];
    pcSourdine(true);
    rec.ondataavailable = function (e) { if (e.data && e.data.size) morceaux.push(e.data); };
    rec.onstop = function () {
      pcMicFermer(m); pcSourdine(false);
      if (!m.garder) { if (S.pcMic === m) S.pcMic = null; pcMicPeindre(); return; } // annulé, recommencé ou autre micro
      var type = rec.mimeType || mime || 'audio/webm', blob = new Blob(morceaux, { type: type }), duree = Date.now() - m.t0;
      if (blob.size < 2000) { if (S.pcMic === m) S.pcMic = null; pcMicPeindre(); toast('Enregistrement trop court.', true); return; }
      pcChargerLame().then(function (lame) {
        if (lame && m.pcm.length) { try { blob = pcVersMp3(m.pcm, m.frequence); type = 'audio/mpeg'; } catch (e) { /* on garde l'enregistrement du navigateur */ } }
        if (S.pcMic !== m) return;
        S.pcMic = { etat: 'pret', blob: blob, type: type, duree: duree, url: URL.createObjectURL(blob), micro: m.micro };
        pcMicPeindre();
      });
    };
    rec.start(1000);
    pcMicPeindre();
  }
  function pcMicroAnnuler() {
    var m = S.pcMic; if (!m) return;
    pcMicFermer(m); pcMicLiberer(m); S.pcMic = null; pcMicPeindre();
  }
  // envoi de l'enregistrement réécouté ; en cas d'échec il reste là, prêt à repartir
  function pcMicroEnvoyer() {
    var m = S.pcMic; if (!m || m.etat !== 'pret') return;
    m.etat = 'envoi'; pcMicPeindre();
    var rd = new FileReader();
    rd.onload = function () {
      var ck = S.clicking; S.clicking = null; var p = pcApi({ action: 'micro', audio: String(rd.result).split(',')[1] || '', mime: m.type, duree_ms: m.duree }); S.clicking = ck;
      p.then(function (r) {
        if (r && r.ok) { pcMicLiberer(m); if (S.pcMic === m) S.pcMic = null; pcMicPeindre(); toast('🎙️ À l’antenne juste après la réplique en cours.' + (r.texte ? ' Les IA ont compris : « ' + r.texte.slice(0, 80) + ' »' : '')); pcCharger(); }
        else { if (S.pcMic === m) m.etat = 'pret'; pcMicPeindre(); toast('⚠️ ' + ((r && r.why) || 'Envoi impossible.'), true); }
      });
    };
    rd.readAsDataURL(m.blob);
  }
  function pcSimple(b, ok) {
    return pcApi(b).then(function (r) { if (r && r.ok) { if (ok) toast(typeof ok === 'function' ? ok(r) : ok); pcCharger(); } else toast('⚠️ ' + ((r && r.why) || 'Impossible pour l’instant.'), true); return r; });
  }
  function pcAct(name, t) {
    var id = t.getAttribute('data-id'), ck = S.clicking;
    switch (name) {
      case 'aile':
        S.aile = id === 'studio' && D().me.chef ? 'studio' : 'redac'; LS.set('wl-aile', S.aile === 'studio' ? 'studio' : null);
        if (S.tab !== 'bureau') { S.tab = 'bureau'; LS.set('wl-tab', S.tab); }
        if (S.aile === 'studio') pcCharger();
        render(); S.root.scrollTop = 0; return true;
      case 'studio-doc': if (!S.doc || S.doc.kind !== 'studio') openDoc('studio', id); else { S.doc.id = id; paintDoc(); S.root.querySelector('.doc').scrollTop = 0; } if (!S.pc || Date.now() - (S.pc.at || 0) > 4000) pcCharger(); return true;
      case 'pc-lancer': {
        var mode = val('pcl-mode');
        pcSimple({ action: 'lancer', mode: mode === 'pilote' ? 'pilote' : 'direct', duree_min: Number(val('pcl-duree')) || 5, dans_min: Number(val('pcl-dans')) || 0 }, mode === 'pilote' ? '🎧 Pilote lancé : comptez 2 à 4 minutes.' : (pcR().config.mode_test ? '🧪 Direct de test lancé : ouvrez /podcast dans 2 à 4 minutes.' : '🚀 Émission publique lancée : préparation en cours.'));
        return true;
      }
      case 'pc-cmd': {
        var mots = { annuler: 'Annuler l’émission ? Les répliques pas encore jouées sont coupées.', terminer: 'Terminer l’émission maintenant ?', aller_conclusion: 'Couper le reste du déroulé et aller à la conclusion ?' };
        var go = function () { S.clicking = ck; pcSimple({ action: id }, id === 'relancer' ? '🔁 Réalisateur relancé.' : function (r) { return '✅ Fait (' + (r.coupes || 0) + ' segment' + pl(r.coupes || 0) + ' coupé' + pl(r.coupes || 0) + ').'; }); };
        if (mots[id]) confirmer(mots[id]).then(function (ok) { if (ok) go(); }); else go();
        return true;
      }
      case 'pc-muet': confirmer('Rendre ' + pcPerso(id).nom + ' muet pour le reste de l’émission ?').then(function (ok) { if (!ok) return; S.clicking = ck; pcSimple({ action: 'muet', voix: id }, '🔇 ' + pcPerso(id).nom + ' ne parlera plus.'); }); return true;
      case 'pc-couper': pcSimple({ action: 'couper', segment_id: Number(id) }, '✂️ Réplique coupée.'); return true;
      case 'pc-inj': { var tx = val('pc-inj').trim(); if (id === 'question_ajouter' && tx.length < 5) { toast('Écrivez la question.', true); return true; } pcSimple({ action: id, texte: tx }, id === 'manitou' ? '🔮 Le Grand Manitou arrive.' : '💬 Question ajoutée en tête de file.').then(function (r) { if (r && r.ok) { var i = S.root.querySelector('#pc-inj'); if (i) i.value = ''; } }); return true; }
      case 'pc-chat-m': pcSimple({ action: t.getAttribute('data-i') === '1' ? 'chat_masquer' : 'chat_retablir', message_id: Number(id) }, t.getAttribute('data-i') === '1' ? '🙈 Message masqué pour tout le monde.' : '↩️ Message rétabli.'); return true;
      case 'pc-chat-b': confirmer('Fermer le chat à cette personne jusqu’à la fin de l’émission ? Tous ses messages sont masqués.').then(function (ok) { if (!ok) return; S.clicking = ck; pcSimple({ action: 'chat_bannir', code: id }, '🚫 Chat fermé pour cette personne.'); }); return true;
      case 'pc-q': pcSimple({ action: 'question_forcer', question_id: Number(id), statut: t.getAttribute('data-i') === '1' ? 'acceptee' : 'ecartee' }, 'Décision enregistrée.'); return true;
      case 'pc-ecoute': { try { if (S.pcAudio) S.pcAudio.pause(); S.pcAudio = new Audio(id); S.pcAudio.play(); } catch (e) { toast('Lecture impossible.', true); } return true; }
      case 'pc-micro': pcMicroBasculer(); return true;
      case 'pc-micro-annuler': pcMicroAnnuler(); return true;
      case 'pc-micro-recommencer': if (S.pcMic && (S.pcMic.etat === 'enreg' || S.pcMic.etat === 'pret')) pcMicroOuvrir(S.pcMic.micro); return true;
      case 'pc-micro-envoyer': pcMicroEnvoyer(); return true;
      case 'pc-echantillon': pcApi({ action: 'voix_echantillon', perso: id }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'Échantillon impossible.'), true); return; } try { if (S.pcAudio) S.pcAudio.pause(); S.pcAudio = new Audio(r.url); S.pcAudio.play(); } catch (e) { /* rien */ } toast('🔊 ' + pcPerso(id).nom + (r.voix ? ' · voix ' + r.voix : '')); }); return true;
      case 'pc-modeles': pcApi({ action: 'modeles', fournisseur: id }).then(function (r) { if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'Liste impossible.'), true); return; } S.pcModeles = S.pcModeles || {}; S.pcModeles[id] = r.modeles || []; pcGarderPlateau(); toast('📋 ' + (r.modeles || []).length + ' modèles ' + id + ' : choisissez dans le champ Modèle.'); }); return true;
      case 'pc-diagnostic': if (S.pcDiagEnCours) return true; S.pcDiagEnCours = true; pcGarderPlateau(); toast('🩺 Vérification en cours : un vrai appel à chaque IA, 20 à 40 secondes…'); pcApi({ action: 'diagnostic' }).then(function (r) { S.pcDiagEnCours = false; if (!r || !r.ok) { toast('⚠️ ' + ((r && r.why) || 'Vérification impossible.'), true); pcGarderPlateau(); return; } r.at = new Date().toISOString(); S.pcDiag = r; pcGarderPlateau(); toast(r.tout_ok ? '✅ Tout est prêt pour l’émission.' : '❌ Des points à corriger : voir la liste.', !r.tout_ok); }); return true;
      case 'pc-voix-liste': pcApi({ action: 'voix_liste' }).then(function (r) { if (!r || !r.ok) { toast('⚠️ Voix illisibles.', true); return; } S.pcVoix = r.voix || []; pcGarderPlateau(); }); return true;
      case 'pc-plateau-sauver': {
        var ps = (pcR().config.personnages || []).map(function (p, i) { var o = Object.assign({}, p), q = S.root.querySelector('#pcpe-actif-' + i); o.actif = !!(q && q.checked); o.modele = val('pcpe-mod-' + i).trim() || p.modele; o.voix = val('pcpe-voix-' + i).trim() || p.voix; o.gain = Math.max(0.5, Math.min(1.5, Number(String(val('pcpe-gain-' + i)).replace(',', '.')) || 1)); return o; });
        pcSimple({ action: 'reglages', patch: { personnages: ps } }, '💾 Plateau enregistré.'); return true;
      }
      case 'pc-test': {
        var on = !pcR().config.mode_test, goT = function () { S.clicking = ck; pcSimple({ action: 'reglages', patch: { mode_test: on } }, on ? '🧪 Mode test : les émissions restent privées.' : '📣 Mode public : les prochaines émissions sont diffusées à tous.'); };
        if (!on) confirmer('Passer en mode public ?\n\nLes prochaines émissions seront visibles par tout le monde sur /podcast, avec la push et Telegram si vous les avez activés, et leurs replays seront publics. Une émission de test déjà lancée reste privée.').then(function (ok) { if (ok) goT(); }); else goT();
        return true;
      }
      case 'pc-sauver': pcSimple({ action: 'reglages', patch: pcLireParametres() }, '💾 Paramètres enregistrés.'); return true;
      case 'pc-mail-recap': case 'pc-mail-lancement':
        toast('⏳ Préparation du brouillon dans Ghost…');
        pcApi({ action: name === 'pc-mail-recap' ? 'mail_recap' : 'mail_lancement' }).then(function (r) {
          if (r && r.ok && r.brouillon) { var w = window.open(r.brouillon.lien, '_blank'); toast(w ? '✅ Brouillon prêt dans Ghost (rien n’est envoyé) : il s’ouvre dans un nouvel onglet.' : '✅ Brouillon prêt dans Ghost (rien n’est envoyé) : Ghost → Articles → Brouillons.'); }
          else toast('⚠️ ' + ((r && r.why) || 'Impossible pour l’instant.'), true);
        }); return true;
      case 'pc-tg-apercu': pcSimple({ action: 'telegram_apercu' }, function (r) { return '👀 ' + r.envoyes + ' messages d’aperçu envoyés dans votre conversation avec le bot.'; }); return true;
      case 'pc-telegram': pcSimple({ action: 'telegram_brancher', chaine: val('pcp-tgch').trim(), lien_groupe: val('pcp-tggr').trim() }, function (r) { return '🤖 Bot @' + r.bot + ' branché.'; }); return true;
      case 'pc-habillage': pcSimple({ action: 'habillage_maj' }, function (r) { return '🎵 Générique déposé (ouverture ' + Math.round(((r.ouverture || {}).duree_ms || 0) / 1000) + ' s, fin ' + Math.round(((r.fin || {}).duree_ms || 0) / 1000) + ' s).'; }); return true;
      case 'pc-publier': pcSimple({ action: 'publier_page' }, function (r) { return '🌐 Page /podcast ' + (r.cree ? 'créée' : 'mise à jour') + ' (commit ' + r.commit + ').'; }); return true;
    }
    return false;
  }
  function pcGarderPlateau() {
    // repeint le panneau Plateau sans perdre ce qui a été tapé (les champs sont relus puis remis)
    if (!S.doc || S.doc.kind !== 'studio' || S.doc.id !== 'plateau') return;
    var el = S.root.querySelector('.doc'), garde = {};
    [].forEach.call(el.querySelectorAll('input[id^="pcpe-"]'), function (i) { garde[i.id] = i.type === 'checkbox' ? i.checked : i.value; });
    paintDoc();
    Object.keys(garde).forEach(function (k) { var i = el.querySelector('#' + k); if (i) { if (i.type === 'checkbox') i.checked = garde[k]; else i.value = garde[k]; } });
  }
  function paintFloor() { var f = S.root && S.root.querySelector('.floor'); if (f) f.innerHTML = enStudio() ? studioSVG() : officeSVG(); }
  function rtEnvoyer(ev, p) {
    if (!S.rtCanal || !S.data) return;
    var me = D().me; p = p || {}; p.id = me.id; p.nom = (me.nom || '').split(' ')[0];
    try { S.rtCanal.send({ type: 'broadcast', event: ev, payload: p }); } catch (e) { /* pas grave : la sonnette wl_signal suit */ }
  }
  function render() {
    var r = S.root; if (!r) return;
    r.querySelector('.top').innerHTML = header();
    r.querySelector('.tabs').innerHTML = tabs();
    var w = r.querySelector('.wrap');
    var ae = document.activeElement, composing = ae && w.contains(ae) && ae.id === 'wl-msg';
    var gx = PHL.lireDefilement(w, ['.floor', '.kan']);
    var qf = ae && w.contains(ae) && (ae.id === 'wl-q' || ae.id === 'wl-qa') ? { id: ae.id, a: ae.selectionStart, b: ae.selectionEnd } : null;
    var ipDeja = S.tab === 'interphone' && !!w.querySelector('.ip'); // fil déjà affiché : on ne met à jour que les messages (le défilement reste)
    if (S.tab === 'interphone' && !ipDeja) S.ipVuEntree = vuId(); else if (S.tab !== 'interphone') S.ipVuEntree = null;
    if (!composing && !ipDeja) w.innerHTML = S.tab === 'articles' ? viewArticles() : S.tab === 'suivi' ? viewSuivi() : S.tab === 'interphone' ? viewInterphone() : viewBureau();
    else if (S.tab === 'interphone') { majChat(); majClasseurCompte(); }
    if (qf) { var nq = w.querySelector('#' + qf.id); if (nq) { nq.focus({ preventScroll: true }); try { nq.setSelectionRange(qf.a, qf.b); } catch (e) {} } }
    PHL.remettreDefilement(w, gx);
    if (S.tab === 'interphone') { if (!ipDeja && !composing) { r.scrollTop = 0; ipBrancher(true); } marquerVu(); r.querySelector('.tabs').innerHTML = tabs(); }
    paintPanel(); paintDoc(); markBusy();
  }

  // Notifications push (Webpushr, déjà installé sur posthumain.com) : le lab enregistre l'identifiant d'abonné de ce navigateur
  // auprès de Supabase (fonction wl-push, contrôle du jeton membre Ghost). Les pushs ne visent que l'équipe, jamais les lecteurs.
  var PUSH = 'https://jfmzhndapfmvdhphuwfm.supabase.co/functions/v1/wl-push';
  // Appel d'une fonction Supabase (jeton Ghost gardé 2 min, coupure réseau = { ok:false } : shared/lab-core.js). Le bouton cliqué
  // (S.clicking) montre qu'il travaille et ne peut pas être recliqué avant la réponse.
  function supa(url, body) {
    var key = S.clicking || null; S.clicking = null;
    if (key) OCC.debut(key, false);
    return PHL.supa(url, body).then(function (r) { if (key) OCC.fin(key, false); return r; });
  }
  function pushApi(body) { var a = body && body.action; return actif(a === 'pieces_decision' ? ['compta'] : a === 'demande_paiement' ? ['paie', 'compta'] : a === 'facturee' ? ['paie'] : [], supa(PUSH, body)); }
  var FACT = 'https://jfmzhndapfmvdhphuwfm.supabase.co/functions/v1/wl-facture';
  function factApi(body) { var a = body && body.action; return actif(a && a !== 'liste' && a !== 'zip' ? ['compta'] : [], supa(FACT, body)); }
  function chargerFactures() {
    if (S.factP) return S.factP;
    S.factP = factApi({ action: 'liste' }).then(function (r) { S.factP = null; if (r && r.ok) { S.factures = r; if (S.panel === 'compta' || S.panel === 'parametres') paintPanel(); majClasseurCompte(); majClasseur(); } }, function () { S.factP = null; });
    return S.factP;
  }
  var MOISN = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  function moisTxt(m) { var p = String(m).split('-'); return (MOISN[Number(p[1]) - 1] || '') + ' ' + p[0]; }
  function facturesHTML() {
    var R = S.factures, me = D().me;
    if (!R) { chargerFactures(); return '<div class="cz-t">🧾 Factures</div><p class="muted">Chargement…</p>'; }
    var fs = R.factures || [], an = new Date().getFullYear();
    var h = '<div class="cz-t" id="wl-factures">🧾 Factures</div><p class="cz-s">Générées automatiquement le dernier jour du mois à 23 h : enquêtes premium et articles standards publiés dans le mois (autrice, co-autrice ou relecture d’un article de Julien), plus les interviews comptabilisées.</p>';
    if (me.chef) h += '<div class="row" style="gap:8px;flex-wrap:wrap;margin:8px 0 4px"><button class="btn small" data-act="fa-lancer">⚡ Générer la facture du mois en cours</button>' +
      (function () { // années réellement facturées uniquement (plus récente d'abord) ; rien à télécharger tant qu'il n'y a pas de facture
        var ans = fs.map(function (f) { return Number(String(f.mois || '').slice(0, 4)); }).filter(function (y, i, t) { return y && t.indexOf(y) === i; }).sort(function (a, b) { return b - a; });
        if (!ans.length) return '';
        return (ans.length > 1 ? '<select class="in" id="wl-fa-an" style="width:auto;flex:0 0 auto">' + ans.map(function (y) { return '<option>' + y + '</option>'; }).join('') + '</select>' : '<input type="hidden" id="wl-fa-an" value="' + ans[0] + '">') +
          '<button class="btn small" data-act="fa-zip">⬇️ Télécharger ' + (ans.length > 1 ? 'l’année' : ans[0]) + ' (ZIP)</button>';
      })() + '</div>';
    if (!fs.length) return h + '<p class="muted">Aucune facture pour l’instant : la première sera générée à la fin du mois.</p>';
    return h + fs.map(function (f) {
      var paye = f.statut === 'payee', ed = S.faEdit === f.id, d = f.details || {};
      var lg = (f.lignes || []).map(function (l) { return esc(l.libelle) + (l.qte != null ? ' × ' + l.qte : '') + ' : ' + eurTxt(Number(l.total)); }).join('<br>');
      var x = '<div class="cz-l"><div class="cz-h"><span><b>' + esc(moisTxt(f.mois)) + '</b>' + (me.chef ? ' · ' + esc(f.nom || membre(f.membre).nom) : '') + (f.test ? ' <span class="tag eq-test">TEST · hors totaux</span>' : '') + '</span>' + (paye ? '<span class="tag g">✅ payée ' + esc(when(f.payee_le)) + '</span>' : '<span class="tag a">à payer</span>') + '</div>' +
        '<div class="cz-n" style="font-size:24px">' + eurTxt(Number(f.total)) + '<small>N° ' + esc(f.numero) + '</small></div><div class="cz-s" style="margin-top:4px">' + lg + '</div>' +
        '<div class="row" style="gap:6px;margin-top:10px;flex-wrap:wrap">' + (f.url ? '<a class="btn small" href="' + esc(f.url) + '" target="_blank" rel="noopener" data-stop="1">📄 Ouvrir le PDF</a>' : '') +
        (me.chef && !paye ? '<button class="btn small go" data-act="fa-payer" data-id="' + f.id + '">💸 Marquer comme payée</button><button class="btn small" data-act="fa-edit" data-id="' + f.id + '">✏️ Ajuster</button>' : '') + '</div>';
      if (ed) {
        var q = function (l) { var k = (f.lignes || []).filter(function (z) { return z.libelle === l; })[0]; return k || {}; };
        x += '<div class="fa-ed"><label>Enquêtes premium</label><div class="row" style="gap:6px"><input class="in" id="fa-pq" value="' + ((q('Enquêtes premium').libelle ? q('Enquêtes premium') : q('Posthumain (premium)')).qte || 0) + '" inputmode="numeric" style="width:80px"> × <input class="in" id="fa-pp" value="' + String((q('Enquêtes premium').libelle ? q('Enquêtes premium') : q('Posthumain (premium)')).pu || 0).replace('.', ',') + '" inputmode="decimal" style="width:90px"> €</div>' +
          '<label>Articles standards</label><div class="row" style="gap:6px"><input class="in" id="fa-sq" value="' + (q('Articles standards').qte || 0) + '" inputmode="numeric" style="width:80px"> × <input class="in" id="fa-sp" value="' + String(q('Articles standards').pu || 0).replace('.', ',') + '" inputmode="decimal" style="width:90px"> €</div>' +
          '<label>Interviews (montant)</label><div class="row" style="gap:6px"><input class="in" id="fa-iv" value="' + String(q('Interviews').total || 0).replace('.', ',') + '" inputmode="decimal" style="width:110px"> €</div>' +
          '<div class="row" style="gap:6px;margin-top:10px"><button class="btn small go" data-act="fa-regen" data-id="' + f.id + '">↻ Régénérer la facture</button><button class="btn small" data-act="fa-edit" data-id="0">Annuler</button></div></div>';
      }
      var arts = (d.premium || []).map(function (a) { return ['premium', a]; }).concat((d.standard || []).map(function (a) { return ['standard', a]; }));
      if (arts.length) x += '<details class="cz-d" style="margin-top:10px"><summary>Articles comptés (' + arts.length + ')</summary>' + arts.map(function (z) { return '<div class="cz-s" style="margin:4px 0">' + (z[0] === 'premium' ? '⭐ ' : '📰 ') + esc(z[1].titre) + ' <i>(' + esc(z[1].role) + ')</i></div>'; }).join('') + '</details>';
      return x + '</div>';
    }).join('');
  }
  function sidWebpushr(cb) {
    var n = 0;
    (function essai() {
      if (typeof window.webpushr === 'function') { try { window.webpushr('fetch_id', function (sid) { cb(sid || null); }); } catch (e) { cb(null); } return; }
      if (++n > 20) { cb(null); return; }
      setTimeout(essai, 500);
    })();
  }
  function reglerPush(clic) {
    sidWebpushr(function (sid) {
      if (!sid) {
        S.pushOk = false; var tp = S.root && S.root.querySelector('.top'); if (tp) tp.innerHTML = header();
        if (clic) toast('🔕 Ce navigateur n’est pas abonné aux notifications Posthumain : acceptez la demande de notifications du site (ou la cloche Webpushr en bas de page), puis réactivez-les dans ⚙️ Paramètres.', true);
        return;
      }
      var deja = LS.get('wl-push-sid') === String(sid);
      (deja && !clic ? Promise.resolve({ ok: true }) : pushApi({ action: 'register', sid: String(sid) })).then(function (r) {
        if (!r || !r.ok) { if (clic) toast('⚠️ ' + ((r && r.why) || 'enregistrement impossible'), true); return; }
        LS.set('wl-push-sid', String(sid)); S.pushOk = true;
        var tp = S.root && S.root.querySelector('.top'); if (tp) tp.innerHTML = header();
        if (clic) pushApi({ action: 'test' }).then(function (t) { toast(t && t.ok ? '🔔 Notifications actives : une notification de test arrive.' : '⚠️ ' + ((t && t.why) || 'test impossible'), !(t && t.ok)); });
      }).catch(function () { if (clic) toast('⚠️ Réseau indisponible.', true); });
    });
  }
  // Clic sur une notification : la page s'ouvre sur la bonne pièce (#interphone, #suivi, #a-interviewer, #sc, #mk).
  function suivreAncre() {
    var h = (location.hash || '').slice(1); if (!h || !S.root) return;
    if (h === 'interphone' || h === 'suivi' || h === 'articles') { S.tab = h; render(); }
    else if (h === 'a-interviewer') act('a-interviewer', document.body);
    else if (h === 'sc' || h === 'mk') { S.tab = 'bureau'; render(); openPanel(h); }
    else if (h === 'radar' || h === 'marbre' || h === 'votes' || h === 'correcteur') { S.tab = 'bureau'; render(); openPanel(h); }
    else if (h === 'factures' || h === 'pieces' || h === 'tableau') { S.tab = 'bureau'; S.ctab = h === 'tableau' ? 'bord' : h; render(); openPanel('compta'); }
    else return;
    try { history.replaceState(null, '', location.pathname); } catch (e) {}
  }
  // Infobulle des cases de l'étagère (et de tout élément data-tip="titre|ligne|ligne") : module commun shared/lab-core.js.
  var TIP = PHL.infobulle ? PHL.infobulle({ root: function () { return S.root; }, defaut: 'Cliquer pour ouvrir le dossier' }) : { suivre: function () {}, masquer: function () {} };
  function masquerTip() { TIP.masquer(); if (PHL.masquerInfobulles) PHL.masquerInfobulles(); }
  function suivreTip(e) { TIP.suivre(e); }
  // Menu collant (01/12/2026, demande de Jonathan : en bas de l'interphone, il fallait tout remonter pour changer d'onglet).
  // La barre d'onglets se colle sous l'en-tête dès qu'elle atteint le haut (position sticky, hauteur de l'en-tête mesurée en
  // continu dans --wl-toph) et prend alors un fond de barre de menu (classe wl-colle). Sur téléphone (≤ 720 px), une fois le
  // menu collé, l'en-tête (logo, heure, pastilles) s'efface quand on descend et revient dès qu'on remonte un peu (wl-cache).
  // Changer d'onglet depuis le menu collé ramène au début du nouvel onglet, juste sous le menu.
  function menuColle(r) {
    var top = r.querySelector('.top'), s = r.querySelector('.tabs-s'), tb = r.querySelector('.tabs');
    if (!top || !s || !tb) return;
    var avant = 0, monte = 0, mq = window.matchMedia ? window.matchMedia('(max-width:720px)') : { matches: false };
    function hauteur() { r.style.setProperty('--wl-toph', top.offsetHeight + 'px'); }
    function colle() { return r.scrollTop > 0 && r.scrollTop + top.offsetHeight >= s.offsetTop - 1; }
    function maj() {
      var y = r.scrollTop, c = colle(), d = y - avant; avant = y;
      r.classList.toggle('wl-colle', c);
      if (!c || !mq.matches) { monte = 0; r.classList.remove('wl-cache'); return; }
      if (d > 0) { monte = 0; if (y > s.offsetTop + 60) r.classList.add('wl-cache'); }
      else if (d < 0) { monte -= d; if (monte > 40) r.classList.remove('wl-cache'); }
    }
    hauteur();
    if (window.ResizeObserver) new ResizeObserver(function () { hauteur(); maj(); }).observe(top);
    else window.addEventListener('resize', hauteur);
    var att = false;
    r.addEventListener('scroll', function () { if (att) return; att = true; requestAnimationFrame(function () { att = false; maj(); }); }, { passive: true });
    tb.addEventListener('click', function (e) {
      if (!e.target.closest || !e.target.closest('.tab') || !r.classList.contains('wl-colle')) return;
      setTimeout(function () { r.classList.remove('wl-cache'); r.scrollTop = Math.max(0, s.offsetTop - top.offsetHeight); avant = r.scrollTop; monte = 0; maj(); }, 0);
    });
  }
  window.WRITINGLAB_START = function (o) {
    S.call = o.call;
    var host = o.root;
    host.innerHTML = '';
    var font = document.createElement('link'); font.rel = 'stylesheet';
    font.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;700;800&display=swap';
    document.head.appendChild(font);
    try { if (PHL.premium) { var PREM = PHL.premium('#wl', { acc: '#00ff77', accRgb: '0,255,119', clair: 'wl-clair' }); CSS += '\n' + PREM.css; CSS_CLAIR_MAIN += '\n' + PREM.clair; } } catch (e) { /* habillage premium (shared/lab-core.js, 04/12/2026) : sans lui, l'ancien style reste */ }
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    try { if (window.PHTheme && PHTheme.deriverClair) { var stc = document.createElement('style'); stc.id = 'wl-clair-css'; stc.textContent = PHTheme.deriverClair(CSS, '#wl', '#wl.wl-clair') + '\n' + CSS_CLAIR_MAIN; document.head.appendChild(stc); } } catch (e) { /* pas de mode clair : le lab reste sombre */ }
    var r = document.createElement('div'); r.id = 'wl';
    r.innerHTML = '<div class="top"></div><div class="tabs-s" aria-hidden="true"></div><div class="tabs"></div><div class="wrap"></div><div class="panelbg"></div><div class="panel"></div><div class="doc"></div><div class="tel" role="dialog" aria-label="Téléphone du bureau"></div><div class="fonds" aria-live="polite"></div><div class="toast"></div>';
    document.body.appendChild(r);
    document.documentElement.style.overflow = 'hidden';
    S.root = r;
    THEME.brancher();
    menuColle(r);
    setTimeout(apReprise, 3000); // appel interrompu (page fermée pendant l'enregistrement) : morceaux renvoyés, appel fermé avec une note
    if (S.art) loadDraft();
    r.addEventListener('click', function (e) {
      var t = e.target;
      var cs = t.closest && t.closest('[data-cs]'); if (cs) { e.preventDefault(); consClic(cs); return; }
      if (S.consBloque && !t.closest('.cs-bg')) return;
      if (t.closest('[data-stop]')) { e.stopPropagation(); return; }
      if (t.classList.contains('panelbg')) { closePanel(); return; }
      if (t.classList.contains('if-bg')) { if (t.classList.contains('rl-bg')) rlFermer(); else infoFermer(); return; }
      var tb = t.closest('[data-tab]'); if (tb && tb.classList.contains('tab')) { S.tab = tb.getAttribute('data-tab'); LS.set('wl-tab', S.tab); render(); return; }
      var a = t.closest('[data-act]'); if (a) { e.preventDefault(); act(a.getAttribute('data-act'), a); return; }
      var ag = t.closest('[data-ag]'); if (ag) { var k = ag.getAttribute('data-ag'); openPanel(k === 'j:vide' ? 'chef' : k); }
    });
    r.addEventListener('input', onInput);
    r.addEventListener('mousedown', function (e) { if (e.target.closest && e.target.closest('[data-act="sig-cmd"]')) e.preventDefault(); }); // garder la sélection dans l'éditeur de signature
    r.addEventListener('mousemove', suivreTip); r.addEventListener('mouseleave', masquerTip);
    r.addEventListener('change', onInput);
    r.addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.matches && e.target.matches('[data-act="aile"]')) { e.preventDefault(); act('aile', e.target); return; }
      if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.matches && e.target.matches('.info-svg')) { e.preventDefault(); infoOuvrir(e.target.getAttribute('data-id')); return; }
      if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.matches && e.target.matches('.dcard[data-act], .fs-h[data-act]')) { e.preventDefault(); act(e.target.getAttribute('data-act'), e.target); return; }
      if (e.target && e.target.id === 'wl-msg' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); var b = r.querySelector('[data-act="send-msg"]'); if (b) b.click(); }
      if (e.target && e.target.id === 'wl-tel-msg' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); telEnvoyer(); }
    });
    var pjsIn = document.createElement('input'); pjsIn.type = 'file'; pjsIn.id = 'wl-pjs-input'; pjsIn.multiple = true; pjsIn.style.display = 'none'; r.appendChild(pjsIn);
    pjsIn.addEventListener('change', function () {
      var key = S.pjsKey, fs = Array.prototype.slice.call(pjsIn.files || []); pjsIn.value = '';
      if (!key) return;
      S.pjs = S.pjs || {}; S.pjs[key] = S.pjs[key] || [];
      fs.forEach(function (f) {
        if (S.pjs[key].length >= 5) { toast('5 pièces jointes au plus.', true); return; }
        if (f.size > 8 * 1024 * 1024) { toast(f.name + ' : 8 Mo au plus.', true); return; }
        var rd = new FileReader();
        rd.onload = function () { S.pjs[key].push({ nom: f.name, type: f.type || 'application/octet-stream', taille: f.size, data: String(rd.result).split(',')[1] || '' }); paintDoc(); };
        rd.readAsDataURL(f);
      });
    });
    r.addEventListener('change', function (e) {
      if (e.target && e.target.id === 'st-mic-sel') { LS.set('wl-pc-micro', e.target.value); pcMicroOuvrir(e.target.value); return; } // autre micro : le test repart dessus
      if (!e.target || e.target.id !== 'wl-pj' || !e.target.files || !e.target.files[0]) return;
      var f = e.target.files[0]; e.target.value = '';
      if (f.size > 10 * 1024 * 1024) { toast('Fichier trop lourd : 10 Mo au plus.', true); return; }
      var rd = new FileReader();
      rd.onload = function () { S.pj = { nom: f.name, type: f.type || 'application/octet-stream', taille: f.size, categorie: devinerCat(f), data: String(rd.result).split(',')[1] || '' }; majPj(); };
      rd.readAsDataURL(f);
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && S.consBloque) { e.preventDefault(); return; } if (e.key === 'Escape' && S.info) { e.preventDefault(); infoFermer(); return; } if (e.key === 'Escape' && S.cmpD) { e.preventDefault(); cmpFermer(); return; } if (e.key === 'Escape' && S.rlD) { e.preventDefault(); rlFermer(); return; } if (e.key === 'Escape') { if (S.clsr) { S.clsr = false; majClasseur(); } else if (S.doc) fermerDoc(); else closePanel(); } });
    // Retour sur l'onglet : une seule relecture si la page n'a rien reçu depuis 5 minutes.
    document.addEventListener('visibilitychange', function () { if (!document.hidden && (S.rtAttente || Date.now() - S.last > 300000)) { S.rtAttente = false; refresh(true); } });
    // Temps réel : Supabase sonne (table wl_signal, sans aucune donnée) dès qu'un mail, une fiche ou un message change ;
    // la page relit alors l'état. Plus de relecture périodique quand le temps réel est branché (chaque relecture = une exécution n8n) ;
    // filet de sécurité seulement s'il est coupé : une relecture toutes les 10 minutes.
    S.rtOk = false;
    setInterval(function () { if (!S.rtOk && !document.hidden && S.data && Date.now() - S.last > 590000) refresh(true); }, 600000);
    (function sonnette() {
      var sc = document.createElement('script');
      sc.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js';
      sc.onload = function () {
        try {
          var sb = window.supabase.createClient('https://jfmzhndapfmvdhphuwfm.supabase.co', 'sb_publishable_3NOP0qHNmvDay5ak1P__XA_ALCUH7du', { auth: { persistSession: false } });
          var t = null;
          sb.channel('writinglab').on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'wl_signal' }, function () {
            if (document.hidden) { S.rtAttente = true; return; } // onglet caché : relecture au retour sur l'onglet
            clearTimeout(t); t = setTimeout(function () { refresh(true); }, 1500); // plusieurs changements d'affilée = une seule relecture
          }).subscribe(function (st) { S.rtOk = st === 'SUBSCRIBED'; });
          // Interphone instantané (24/10/2026) : canal de diffusion entre pages ouvertes. AUCUN texte de message n'y passe (canal public) :
          // seulement « untel écrit » et « nouveau message » (la page relit alors tout de suite, sans attendre 1,5 s).
          S.rtCanal = sb.channel('wl-interphone', { config: { broadcast: { self: false } } })
            .on('broadcast', { event: 'ecrit' }, function (m) {
              var p = (m && m.payload) || {}; if (!p.id) return;
              S.ecrit = S.ecrit || {}; if (p.fini) delete S.ecrit[p.id]; else S.ecrit[p.id] = { nom: String(p.nom || p.id).slice(0, 40), at: Date.now() };
              majEcrit(); clearTimeout(S.ecritT); S.ecritT = setTimeout(majEcrit, 4600);
            })
            .on('broadcast', { event: 'nouveau' }, function (m) {
              var p = (m && m.payload) || {}; if (S.ecrit && p.id) { delete S.ecrit[p.id]; majEcrit(); }
              if (document.hidden) { S.rtAttente = true; return; }
              clearTimeout(t); refresh(true);
            }).subscribe();
        } catch (e) { /* pas de temps réel : la relecture toutes les 10 minutes prend le relais */ }
      };
      document.head.appendChild(sc);
    })();
    setInterval(function () { if (!document.hidden && S.data) { var tp = r.querySelector('.top'); if (tp) tp.innerHTML = header(); } }, 30000);
    refresh().then(function () {
      if (S.art && !art(S.art) && D().articles.length) { /* l'article en cours a été publié ou supprimé */ S.art = ''; LS.set('wl-article', null); render(); }
      suivreAncre(); if (LS.get('wl-push-off') !== '1') reglerPush(false); chargerParams();
    });
    window.addEventListener('hashchange', suivreAncre);
  };
})();
