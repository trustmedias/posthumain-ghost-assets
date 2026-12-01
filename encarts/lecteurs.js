// POSTHUMAIN — Bloc « Ce sujet, nos lecteurs l'ont choisi » (01/12/2026, Jonathan ; option C, style terminal).
// Carte HTML insérée par l'Usine AVANT le premier paragraphe des articles issus du vote posthumain.com/vote (étiquette interne
// #propose-par-lecteurs). Dans le texte de l'article : réservée dans la mise en page dès le chargement (aucun décalage, CLS 0),
// visible sur le site ET dans les mails. Source unique : ce fichier ; le nœud n8n « Tags — premium en dernier » en contient une
// COPIE à l'identique de blocLecteurs et insererLecteurs (à recopier si ce fichier change). Le thème du site met 48 px au-dessus
// des tableaux du texte : « table{margin:0!important} » les annule. Le bloc se pose avant le premier paragraphe (ou en tête),
// jamais deux fois. Si l'Usine ne peut pas le poser, l'article part sans lui et une alerte arrive (Writinglab + Telegram).
// Mails (Gmail, Outlook classique et nouveau, Apple Mail) : tableaux + styles en ligne, polices SANS guillemets (Ghost rend invalide
// font-family:'Fira Mono' et Gmail / Outlook jettent alors tout le style de l'élément), bouton = case colorée + lien en bloc
// (mso-padding-alt pour Outlook classique), curseur = caractère █. Site : le <style> ajoute Fira Mono, le mode clair
// (html.white-mode force « body * { fond blanc ; texte noir } ») et le clignotement du curseur ; ignoré sans dommage par les mails.
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
function blocLecteurs(tour) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(tour || ''));
  const mois = m && MOIS[Number(m[2]) - 1] ? ' · ' + MOIS[Number(m[2]) - 1] + ' ' + m[1] : '';
  const F = 'font-family:Menlo,Consolas,monospace;';
  const S = 'div[data-ph-lecteurs]';
  const css =
    'body .gh-content>' + S + '{margin:0!important}body .gh-content>' + S + ':first-child{margin-top:-16px!important}' +
    'body ' + S + ' table{margin:0!important}' +
    'body ' + S + ' .phl-rang{display:flex!important;align-items:center;justify-content:space-between;gap:16px}' +
    'body ' + S + ' .phl-txt{max-width:none!important;width:auto!important;flex:1 1 auto;min-width:0}body ' + S + ' .phl-act{padding:0!important;flex:0 0 auto}' +
    '@media (max-width:560px){body ' + S + ' .phl-rang{flex-direction:column;align-items:flex-start;gap:8px}body ' + S + ' .phl-cadre{padding:10px 12px!important}' +
    'body ' + S + ' .phl-titre{font-size:13.5px!important;line-height:19px!important}body ' + S + ' .phl-label{font-size:11px!important}body ' + S + ' .phl-lien{padding:6px 11px!important;font-size:12px!important}}' +
    'body ' + S + ' .phl-cadre,body ' + S + ' .phl-cadre div,body ' + S + ' .phl-lien{font-family:Fira Mono,Menlo,Consolas,monospace!important}' +
    'html:not(.white-mode) body ' + S + ' .phl-cadre{background:#020806!important;background-color:#020806!important;border:1px solid #00f170!important}' +
    'html:not(.white-mode) body ' + S + ' .phl-label{color:#00f170!important;-webkit-text-fill-color:#00f170!important}' +
    'html:not(.white-mode) body ' + S + ' .phl-titre{color:#ffffff!important;-webkit-text-fill-color:#ffffff!important}' +
    'body ' + S + ' .phl-cur{color:#00f170!important;-webkit-text-fill-color:#00f170!important;animation:phlCur 1s steps(1) infinite}' +
    '@keyframes phlCur{50%{opacity:0}}@media (prefers-reduced-motion:reduce){body ' + S + ' .phl-cur{animation:none}}' +
    'body ' + S + ' .phl-cadre,body ' + S + ' .phl-btn{border-radius:4px}' +
    'body ' + S + ' .phl-btn{background:#00f170!important;background-color:#00f170!important}' +
    'body ' + S + ' .phl-lien,body ' + S + ' .phl-lien *{background:transparent!important;color:#04120a!important;-webkit-text-fill-color:#04120a!important;text-decoration:none!important;border:0!important;white-space:nowrap}' +
    'html.white-mode body ' + S + ',html.white-mode body ' + S + ' table,html.white-mode body ' + S + ' tbody,html.white-mode body ' + S + ' tr,html.white-mode body ' + S + ' .phl-rang,html.white-mode body ' + S + ' .phl-txt,html.white-mode body ' + S + ' .phl-act{background:transparent!important;background-color:transparent!important}' +
    'html.white-mode body ' + S + ' .phl-cadre{background:#f4f6f3!important;background-color:#f4f6f3!important;border:1px solid #00813e!important}' +
    'html.white-mode body ' + S + ' .phl-label{background:transparent!important;color:#00813e!important;-webkit-text-fill-color:#00813e!important}' +
    'html.white-mode body ' + S + ' .phl-titre{background:transparent!important;color:#070908!important;-webkit-text-fill-color:#070908!important}' +
    'html.white-mode body ' + S + ' .phl-cur{background:transparent!important;color:#00813e!important;-webkit-text-fill-color:#00813e!important}' +
    'html.white-mode body ' + S + ' .phl-btn{background:#00c95d!important;background-color:#00c95d!important}';
  // Mails : deux colonnes « fluides » (inline-block) côte à côte sur grand écran, l'une sous l'autre sur téléphone ; Outlook classique
  // (Word) ignore inline-block : un tableau en commentaires conditionnels [if mso] les tient côte à côte. Site : le <style> passe en flex.
  return '<!--kg-card-begin: html-->\n' +
    '<div data-ph-lecteurs="1" style="margin:0 0 18px 0;"><style>' + css + '</style>' +
    '<table class="phl-boite" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;margin:0;border-collapse:collapse;border:0;"><tr>' +
    '<td class="phl-cadre" bgcolor="#020806" style="background-color:#020806;border:1px solid #00f170;padding:12px 16px;">' +
    '<div class="phl-rang" style="font-size:0;line-height:0;">' +
    '<!--[if mso]><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td valign="middle" style="padding:0;"><![endif]-->' +
    '<div class="phl-txt" style="display:inline-block;width:100%;max-width:350px;vertical-align:middle;">' +
    '<div class="phl-label" style="margin:0 0 2px 0;' + F + 'font-size:12px;line-height:16px;color:#00f170;">&gt; vote_des_lecteurs' + mois + '</div>' +
    '<div class="phl-titre" style="margin:0;' + F + 'font-size:14px;line-height:20px;font-weight:bold;color:#ffffff;">Ce sujet, nos lecteurs l’ont choisi<span class="phl-cur" style="color:#00f170;font-weight:normal;">&#9608;</span></div>' +
    '</div>' +
    '<!--[if mso]></td><td valign="middle" align="right" style="padding:0 0 0 12px;"><![endif]-->' +
    '<div class="phl-act" style="display:inline-block;vertical-align:middle;padding:8px 0 0 0;">' +
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0;border-collapse:separate;border:0;width:auto;"><tr>' +
    '<td class="phl-btn" align="center" bgcolor="#00f170" style="background:#00f170;background-color:#00f170;border:0;padding:0;mso-padding-alt:8px 14px;">' +
    '<a class="phl-lien" href="https://posthumain.com/vote/?ref=article-lecteurs" style="display:block;padding:8px 14px;' + F + 'font-size:13px;line-height:17px;font-weight:bold;color:#04120a;text-decoration:none;"><span style="color:#04120a;text-decoration:none;">Proposez le vôtre →</span></a>' +
    '</td></tr></table></div>' +
    '<!--[if mso]></td></tr></table><![endif]-->' +
    '</div></td></tr></table></div>\n' +
    '<!--kg-card-end: html-->';
}
function insererLecteurs(html, tour) {
  html = String(html || '');
  if (html.indexOf('data-ph-lecteurs') >= 0) return html;
  const bloc = blocLecteurs(tour);
  const i = html.search(/<p[\s>]/i);
  return i >= 0 ? html.slice(0, i) + bloc + '\n' + html.slice(i) : bloc + '\n' + html;
}
if (typeof module !== 'undefined') module.exports = { blocLecteurs, insererLecteurs };
