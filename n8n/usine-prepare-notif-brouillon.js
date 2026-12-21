const d=$('Prepare maj Airtable').first().json;
// Lien « Approuver » signé (22/10/2026) : HMAC propre au brouillon, vérifié par « Approbation — vérifie signature ». Sans signature valide, le webhook refuse.
const _cfgU=$('Config usine').first().json;
const _sig=require('crypto').createHmac('sha256','posthumain-approve|'+_cfgU.POSTHUMAIN_AIRTABLE_TOKEN).update(String(d.recordId)+'|'+String(d.postId)).digest('hex').slice(0,32);
const approve=`${_cfgU.POSTHUMAIN_N8N_BASEURL}/webhook/posthumain-approve?postId=${d.postId}&rec=${d.recordId}&sig=${_sig}`;
const editor=`${$('Config usine').first().json.POSTHUMAIN_GHOST_URL}/ghost/#/editor/post/${d.postId}`;
const plan=$('Plan editorial du jour').first().json;
const brief=$('Prepare brief redaction').first().json;
const effType=(brief && brief.type) ? brief.type : plan.type;
const isAP=!!(brief && brief.actuPremium);
const t = effType==='premium' ? 'ENQUETE premium'
        : isAP ? 'ACTU-PREMIUM'
        : (plan.push ? 'ACTU (+push)' : 'ACTU');
let coverOk=false; try{ coverOk=!!$('Ghost — upload image').first().json.images[0].url; }catch(e){}
// 22/09/2026 : on remonte la cause OpenAI (429 = credits epuises ou limite de debit, cf. 21-22/09).
let coverWhy='';
if(!coverOk){
  for (const nn of ['OpenAI — image couverture','OpenAI — image couverture (edits)']) {
    try{ const e=$(nn).first().json.error; if(e){ const st=e.status||e.httpCode||''; coverWhy = 'OpenAI ' + (st?('HTTP '+st+' '):'') + (String(st)==='429' ? '— credits epuises ou limite de debit : verifier https://platform.openai.com/settings/organization/billing' : String(e.message||'').slice(0,160)); } }catch(e){}
  }
}
const warn = coverOk ? '' : `\n\n⚠️ COUVERTURE MANQUANTE (echec generation ou upload) — a ajouter a la main dans l'editeur.` + (coverWhy ? `\n   Cause : ${coverWhy}` : '');
// 16/09/2026 : photo de reference de la couverture (objet reel).
let refTxt='';
try{
  const v=$('Cover ref — verif objet').first().json||{};
  if(v.refOk){
    let editsKo=false; try{ editsKo=$('OpenAI — image couverture').isExecuted; }catch(e){}
    refTxt = editsKo
      ? `\n⚠️ Photo de référence validée (${v.object}) mais /v1/images/edits a échoué : couverture de repli SANS l'objet, à vérifier`
      : `\n🖼️ Couverture : photo de référence utilisée (${v.object} — ${v.imageUrl})`
        + (v.refVerified==='replaced' ? `\n   🔎 ${v.verifyNote}` : (v.refVerified==='unchecked' ? `\n   ⚠️ ${v.verifyNote} : à vérifier` : (v.refVerified==='ok' ? ' ✅ vérifiée' : '')));
  } else if(v.refExpected){
    refTxt = v.refReason==='no_verified_photo'
      ? `\n⚠️ Aucune photo fiable de ${v.object} (${v.verifyNote}) : couverture et visuel social SANS l'objet, à vérifier`
      : `\n⚠️ Référence introuvable pour ${v.object} (${v.refReason}) : couverture de repli SANS l'objet, à vérifier`;
  }
}catch(e){}

// 16/10/2026 : photos reelles dans l'article (« Photos — figures ») ; 21/12/2026 : + captures des guides (« Captures — figures », meme rapport).
let phTxt='';
try{ const pr=$('Captures — figures').first().json.photosReport||[]; if(pr.length) phTxt=`\n${pr.join('\n')}`; }catch(e){}

// 16/10/2026 : encart video (« Vidéo — insertion ») : integree, proposee mais non retenue, ou retiree.
let vidTxt='';
try{ const vr=$('Vidéo — insertion').first().json.videoReport; if(vr) vidTxt=`\n${vr}`; }catch(e){}

// Garde-fou 11/08/2026 : alertes de completude de la redaction remontees par
// « Normalise sortie redaction » (blocs HTML multiples, stop_reason, HTML tronque,
// sources / paywall / marqueurs de graphiques manquants).
let qw=[]; try{ qw=$('Normalise sortie redaction').first().json.qualityWarnings||[]; }catch(e){}
const qwTxt = (qw && qw.length) ? `\n\n🚨 REDACTION A VERIFIER :\n- ${qw.join('\n- ')}` : '';
// 18/08/2026 : graphiques declares par la redaction mais sans marqueur dans le corps,
// donc volontairement non rendus par la passe 2 (cf. "Prepare rendu charts").
let dropTxt='';
try{
  const dr=$('Prepare rendu charts').first().json.droppedCharts||[];
  if(dr.length) dropTxt=`\n\n📉 GRAPHIQUE(S) NON PLACE(S) par la redaction, donc absent(s) de l'article :\n- ${dr.map(x=>'CHART_'+x.n+(x.title?' : '+x.title:'')).join('\n- ')}`;
}catch(e){}
// 21/08/2026 : sommaire reconstruit et/ou format des sources non conforme.
let fmtTxt='';
try{
  const nf=$('Parse article JSON').first().json.notesFormat||[];
  if(nf.length) fmtTxt=`\n\n🧾 MISE EN FORME :\n- ${nf.join('\n- ')}`;
}catch(e){}
// 05/09/2026 : rapport du controle des sources (entrees, appels, provenance des URL, paywall).
let srcTxt='';
try{ const sr=$('Parse article JSON').first().json.sourcesReport; if(sr) srcTxt=`\n\n🔗 ${sr}`; }catch(e){}
const text=`📝 Brouillon pret — ${t}\n\n${d.title}\n\n✏️ Relire : ${editor}\n✅ Approuver (publie au batch du soir ~18h30) : ${approve}${warn}${refTxt}${phTxt}${vidTxt}${qwTxt}${dropTxt}${fmtTxt}${srcTxt}`;
// 22/10/2026 : le même rapport, structuré, part aussi au Marbre du Writinglab (nœud « Marbre — rapport du brouillon » → wl-radar).
let _pr=[], _vr='', _dr=[], _nf=[], _sr='';
try{ _pr=$('Captures — figures').first().json.photosReport||[]; }catch(e){}
try{ _vr=$('Vidéo — insertion').first().json.videoReport||''; }catch(e){}
try{ _dr=($('Prepare rendu charts').first().json.droppedCharts||[]).map(x=>'CHART_'+x.n+(x.title?' : '+x.title:'')); }catch(e){}
try{ _nf=$('Parse article JSON').first().json.notesFormat||[]; }catch(e){}
try{ _sr=$('Parse article JSON').first().json.sourcesReport||''; }catch(e){}
const rapport = { type:t, editeur:editor, couverture:{ ok:coverOk, cause:coverWhy },
  reference: refTxt ? refTxt.split('\n').map(x=>x.trim()).filter(Boolean) : [], photos:_pr, video:_vr?[_vr]:[],
  alertes:qw||[], graphiques_non_places:_dr, mise_en_forme:_nf, sources:String(_sr||'') };
return [{ json:{ requestBody:{ chat_id:$('Config usine').first().json.POSTHUMAIN_TELEGRAM_CHATID, text, disable_web_page_preview:true },
  marbre:{ action:'rapport', post_id:d.postId, airtable_id:d.recordId, titre:d.title, texte:text, rapport } } }];