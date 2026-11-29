function ghostJWT(){
  const crypto=require('crypto');
  const key=(($('Config batch').first().json.POSTHUMAIN_GHOST_ADMIN_KEY)||''); const parts=key.split(':'); const id=parts[0], secret=parts[1];
  const now=Math.floor(Date.now()/1000);
  const enc=(o)=>Buffer.from(JSON.stringify(o)).toString('base64url');
  const head=enc({alg:'HS256',typ:'JWT',kid:id}); const body=enc({iat:now,exp:now+300,aud:'/admin/'});
  const sig=crypto.createHmac('sha256',Buffer.from(secret,'hex')).update(head+'.'+body).digest('base64url');
  return head+'.'+body+'.'+sig;
}
const cfg=$('Config batch').first().json;
const g0=(cfg.POSTHUMAIN_GHOST_URL||''); const ghostUrl=g0.endsWith('/')?g0.slice(0,-1):g0;
const slug=cfg.POSTHUMAIN_NEWSLETTER_BRIEFS_SLUG||cfg.POSTHUMAIN_NEWSLETTER_SLUG;
const http=(o)=>this.helpers.httpRequest(o);
const TEST_SEGMENT='';
const TG_TOKEN=cfg.POSTHUMAIN_TELEGRAM_TOKEN, TG_CHAT=cfg.POSTHUMAIN_TELEGRAM_CHATID;
const alert=async(msg)=>{ try{ await http({method:'POST',url:'https://api.telegram.org/bot'+TG_TOKEN+'/sendMessage',body:{chat_id:TG_CHAT,text:msg},json:true}); }catch(e){} };
// Extrait le VRAI motif renvoye par Ghost (le stack axios ne contient que le code HTTP).
// Ghost repond {errors:[{type,message,context}]} : c'est la qu'on lit "confirm pricing",
// "Host limit", cle Admin invalide, etc. Sans ca un 403 reste muet jusqu'au lendemain.
const ghostErr=(e)=>{
  let src=null;
  try{ src=(e.response&&(e.response.data||e.response.body))||(e.cause&&e.cause.response&&(e.cause.response.data||e.cause.response.body))||e.error||null; }catch(_x){}
  const st=(e&&(e.httpCode||e.status||(e.response&&e.response.status)))||'';
  const arr=(src&&Array.isArray(src.errors))?src.errors:null;
  if(arr&&arr.length){ const x=arr[0]||{};
    return (st?('HTTP '+st+' — '):'')+[x.type,x.message,x.context].filter(Boolean).join(' — '); }
  if(src&&typeof src==='string') return (st?('HTTP '+st+' — '):'')+src.slice(0,400);
  return (st?('HTTP '+st+' — '):'')+String((e&&e.message)||e).slice(0,400);
};
// Articles dans l'ordre trié par Prepare briefs (les teasers IA sont dans le même ordre)
const articles=((($('Prepare briefs (Claude)').first())||{}).json||{}).articles||[];
// Parse réponse IA
let txt=''; try{ for(const b of ($json.content||[])) if(b.type==='text') txt+=b.text; }catch(e){}
txt=txt.replace(/```json/gi,'').replace(/```/g,'').trim();
let o={}; try{o=JSON.parse(txt);}catch(e){const m=txt.match(/\{[\s\S]*\}/);if(m){try{o=JSON.parse(m[0]);}catch(e2){}}}
const teasers=Array.isArray(o.teasers)?o.teasers:[];
let accroche=(o.accroche||'').toString().trim();
// Anti-doublon : retire un "Le Brief Posthumain" / "Brief Posthumain" éventuel en tête d'accroche
accroche=accroche.replace(/^\s*(le\s+)?brief\s+posthumain\s*[:\-–—]?\s*/i,'').trim();
const intro=(o.intro||'').toString().trim();
const signature=(o.signature||'').toString().trim();
// ===== GARDE-FOUS : on n'envoie QUE si le brief est complet et cohérent =====
const problems=[];
if(!articles.length) problems.push('aucun article');
if(!accroche) problems.push('accroche manquante');
if(teasers.length!==articles.length) problems.push('teasers '+teasers.length+' != articles '+articles.length);
if(teasers.some(t=>!t||!t.toString().trim())) problems.push('teaser vide');
if(articles.some(x=>!x.url||String(x.url).slice(0,4)!=='http')) problems.push('URL article invalide');
if(problems.length){ await alert('Brief NON envoyé (format invalide) : '+problems.join(' ; ')); return [{json:{ok:false,sent:false,problems}}]; }
// ===== Assemblage HTML par le CODE (liens garantis corrects, format constant) =====
const esc=(s)=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const escT=(s)=>esc(s).replace(/&lt;strong&gt;/g,'<strong>').replace(/&lt;\/strong&gt;/g,'</strong>');
let html='';
const introHtml=intro?'<p>'+esc(intro)+'</p>':'';
const artBlocks=articles.map((x,i)=>{ const url=x.url; const title=esc(x.title||'Article');
  return '<h3><a href="'+url+'">'+title+'</a></h3>'
    +'<p>'+escT(teasers[i])+'</p>'
    +'<p><a href="'+url+'">Lire l’article →</a></p>';
});
const sigHtml=signature?'<p>'+esc(signature)+'</p>':'';
// ===== ENCART ENQUÊTES PREMIUM (refonte 14/10/2026) =====
// Réservé aux membres gratuits (visibilité status:free posée plus bas), placé AU MILIEU du brief.
// Sélection inchangée : le vendredi (dernier brief de la semaine) les 2 dernières enquêtes ; les autres jours
// une enquête des 14 derniers jours, parmi les 4 qui convertissent le mieux, en rotation.
// Mise en page du best-of dans un encart noir : miniature sur l'enquête n°1 seulement (la plus convertissante), numéros dès 2 enquêtes,
// chapô, bouton vert par enquête, puis bouton d'abonnement. L'accroche change à chaque brief (Claude, angle tournant).
let promo='', promoInfo=null;
let _allPrem=[], _convMap={}; // repris par la version B de l'A/B test
// 23/10/2026 — fenetre 60 -> 180 jours (Jonathan : « ça choisit des sujets pas du tout parmi les meilleurs convertisseurs »).
// A 60 jours, les vrais champions (200 € par mois : 8, 40 métiers : 7, reconversion, enfants, Cowork : 5) etaient
// tous trop vieux ; le top 5 se completait avec des enquetes a 1 conversion (ex. IA avocat le 23/10), poussees 1 jour sur 5.
const PROMO_WINDOW_DAYS=180;   // 🎛️ age max des enquetes mises en avant dans l'encart (A et B)
const PROMO_TOP_N=5;           // 🎛️ nombre d'enquetes en rotation quotidienne, les plus convertissantes de la fenetre
// Pour retirer une enquete de l'encart (sujet perime, offre disparue...) : lui ajouter l'etiquette interne #hors-encart dans Ghost.
const AB_SAME_PICK=true;   // 🎛️ 21/10/2026 : A et B montrent la même enquête (false = ancienne sélection de A)
let _abPick=null;          // enquête choisie pour A, reprise par B
try{
  const _wd=new Intl.DateTimeFormat('en-US',{weekday:'short',timeZone:'Europe/Paris'}).format(new Date());
  // 21/10/2026 — A/B : A montre désormais LA MÊME enquête que B (tous les jours, vendredi compris), pour que le test
  // ne compare que le format (accroche + bouton d'abonnement contre encart nu). Avant, A poussait la dernière enquête
  // et B un des meilleurs convertisseurs : deux variables à la fois, verdict illisible.
  const _recap=AB_SAME_PICK?false:(_wd==='Fri');
  const _now=Date.now(), _14d=14*864e5;
  const _g=await http({method:'GET',
    url:ghostUrl+'/ghost/api/admin/posts/?filter='+encodeURIComponent('tag:premium+tag:-actu-premium+tag:-hash-hors-encart+status:published')+'&order='+encodeURIComponent('published_at desc')+'&limit=100&fields=id,title,url,published_at,feature_image,custom_excerpt',
    headers:{Authorization:'Ghost '+ghostJWT(),'Content-Type':'application/json'},json:true});
  const _all=(((_g||{}).posts)||[]).filter(p=>p&&p.url&&p.title);
  let _picks=[];
  let _conv={};
  try{
    const _at=await http({method:'GET',
      url:'https://api.airtable.com/v0/'+cfg.POSTHUMAIN_AIRTABLE_BASE+'/ConvLeaderboard?filterByFormula='+encodeURIComponent("{Bucket}='premium'")+'&pageSize=100&fields%5B%5D=GhostPostId&fields%5B%5D=PaidConversions',
      headers:{Authorization:'Bearer '+cfg.POSTHUMAIN_AIRTABLE_TOKEN},json:true});
    for(const r of (((_at||{}).records)||[])){ const f=r.fields||{}; if(f.GhostPostId) _conv[f.GhostPostId]=Number(f.PaidConversions)||0; }
  }catch(_ae){}
  _allPrem=_all; _convMap=_conv;
  const _byConv=(a,b)=>((_conv[b.id]||0)-(_conv[a.id]||0))||(Date.parse(b.published_at)-Date.parse(a.published_at));
  if(AB_SAME_PICK){
    // même règle que B : top PROMO_TOP_N des PROMO_WINDOW_DAYS derniers jours par conversions, rotation quotidienne ; B reprend ce choix tel quel
    const _topW=_all.filter(p=>p.published_at&&(_now-Date.parse(p.published_at))<=PROMO_WINDOW_DAYS*864e5).sort(_byConv).slice(0,PROMO_TOP_N);
    if(_topW.length){ _abPick=_topW[Math.floor(_now/864e5)%_topW.length]; _picks=[_abPick]; }
  } else if(_recap){
    // les 2 enquêtes de la semaine, la plus convertissante en n°1 (à égalité : la plus récente)
    _picks=_all.slice(0,2).sort(_byConv);
  } else {
    const _recent=_all.filter(p=>p.published_at&&(_now-Date.parse(p.published_at))<=_14d);
    _recent.sort(_byConv);
    const _pool=_recent.slice(0,4);
    if(_pool.length) _picks=[_pool[Math.floor(_now/864e5)%_pool.length]];
  }
  if(_picks.length){
    const n=_picks.length;
    // --- Accroche variable : un angle différent à chaque brief, écrit par Claude ; repli sur une bibliothèque ---
    const ANGLES=[
      'l’indépendance : ni pub, ni actionnaire, ni maître, seuls les lecteurs financent le journal',
      'ce que l’enquête révèle et que l’actu en continu ne montre pas',
      'ce que le lecteur rate en restant à la surface de l’actu',
      'la profondeur : comprendre plutôt que survoler',
      'soutenir une presse libre, et y gagner les enquêtes en entier',
      'la question précise que l’enquête tranche, posée au lecteur',
    ];
    const _day=Math.floor(_now/864e5);
    const angle=ANGLES[_day%ANGLES.length];
    const FALLBACK=[
      {t:'✊ Posthumain n’a ni pub, ni actionnaire, ni maître.',x:'Ce journal n’existe que grâce à ses lecteurs. '+(n>1?'Voici les enquêtes que vous avez manquées :':'Voici l’enquête que vous avez manquée :')},
      {t:'🔎 Là où l’actu s’arrête, nos enquêtes commencent.',x:(n>1?'Deux enquêtes de fond pour voir ce que les autres ne montrent pas.':'Une enquête de fond pour voir ce que les autres ne montrent pas.')},
      {t:'🧠 Comprendre plutôt que survoler.',x:'Nos enquêtes prennent le temps de creuser. '+(n>1?'Celles-ci valent le détour :':'Celle-ci vaut le détour :')},
      {t:'📬 Vous avez lu le brief. Voici la suite.',x:(n>1?'Les enquêtes complètes sont réservées à nos abonnés, ceux qui font vivre ce journal.':'L’enquête complète est réservée à nos abonnés, ceux qui font vivre ce journal.')},
      {t:'🗝️ Ce qu’on ne lit nulle part ailleurs.',x:'Sans pub ni actionnaire, Posthumain enquête librement. '+(n>1?'À lire en entier :':'À lire en entier :')},
    ];
    let hook=FALLBACK[_day%FALLBACK.length];
    const st=$getWorkflowStaticData('global');
    const recentHooks=Array.isArray(st.encartHooks)?st.encartHooks:[];
    try{
      const sys='Tu écris l’accroche d’un encart glissé au milieu du brief de Posthumain, média francophone indépendant sur l’IA, la tech et le futur, sans publicité ni actionnaire, financé uniquement par ses abonnés. L’encart est montré aux membres GRATUITS et met en avant '+(n>1?n+' enquêtes premium':'une enquête premium')+(_recap?' (les enquêtes de la semaine)':'')+'. Objectif : donner envie de lire '+(n>1?'ces enquêtes':'cette enquête')+' et de s’abonner pour y accéder en entier.\n'
        +'Angle imposé pour cette fois : '+angle+'.\n'
        +'Rends UNIQUEMENT un JSON : {"titre":"une phrase forte, 60 caractères maximum, qui peut commencer par un emoji","texte":"1 ou 2 phrases, 200 caractères maximum, qui annonce '+(n>1?'les enquêtes':'l’enquête')+' juste en dessous"}.\n'
        +'Règles : honnête et éditorial, jamais racoleur ; aucun chiffre ni fait inventé ; aucun prix, promo ou fausse urgence ; aucun moment de la journée (ni matin, ni soir) ; n’emploie jamais le mot « premium » (dis « enquête ») ; jamais de tiret cadratin ; français impeccable avec tous les accents.'
        +(recentHooks.length?'\nNe reprends aucune de ces accroches récentes ni leur tournure : '+recentHooks.map(h=>'« '+h+' »').join(' ; '):'');
      const usr=_picks.map((p,i)=>'Enquête '+(i+1)+' : '+p.title+(p.custom_excerpt?'\nChapô : '+p.custom_excerpt:'')).join('\n\n');
      const _r=await http({method:'POST',url:'https://api.anthropic.com/v1/messages',
        headers:{'x-api-key':cfg.POSTHUMAIN_ANTHROPIC_KEY,'anthropic-version':'2023-06-01','content-type':'application/json','anthropic-beta':'server-side-fallback-2026-07-01'},
        body:{model:'claude-opus-5-5',max_tokens:2000,output_config:{effort:'low'},fallbacks:[{model:'claude-opus-4-8',max_tokens:800}],system:sys,messages:[{role:'user',content:usr}]},json:true,timeout:90000});
      let _t=''; for(const b of (_r.content||[])) if(b.type==='text') _t+=b.text;
      const _m=_t.match(/\{[\s\S]*\}/); const _o=_m?JSON.parse(_m[0]):{};
      const _ti=String(_o.titre||'').replace(/\s*—\s*/g,', ').trim(), _tx=String(_o.texte||'').replace(/\s*—\s*/g,', ').trim();
      if(_ti&&_tx&&_ti.length<=90&&_tx.length<=280) hook={t:_ti,x:_tx,ai:true};
    }catch(_ce){}
    st.encartHooks=[hook.t].concat(recentHooks.filter(h=>h!==hook.t)).slice(0,8);
    // --- HTML (tables, compatible Outlook / Gmail / Apple Mail, couleurs forcées pour le mode sombre) ---
    const G='#00ff87', BG='#020806';
    const W='color:#ffffff !important;-webkit-text-fill-color:#ffffff;';
    const abs=(u)=>/^https?:/i.test(u)?u:(ghostUrl+u);
    const img=(u)=>String(u||'').replace(/\/content\/images\/(?!size\/)/,'/content/images/size/w1000/');
    const thumb=(u)=>'https://wsrv.nl/?url='+encodeURIComponent(abs(img(u)))+'&w=720&h=270&fit=cover&a=center&output=jpg&q=82';
    const lnk=(u)=>abs(u)+(abs(u).indexOf('?')>=0?'&':'?')+'ref=brief-encart-a';
    const btn=(href,label,filled)=>'<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr><td align="center" bgcolor="'+(filled?G:BG)+'" style="background:'+(filled?G:BG)+';border:2px solid '+G+';">'
      +'<a href="'+href+'" style="display:inline-block;padding:12px 24px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:800;line-height:1.2;text-decoration:none;'+(filled?'color:'+BG+' !important;-webkit-text-fill-color:'+BG+';':'color:'+G+' !important;-webkit-text-fill-color:'+G+';')+'">'+label+'</a></td></tr></table>';
    let h='<!--kg-card-begin: html-->';
    h+='<table role="presentation" data-ph-brief-cta="1" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="'+BG+'" style="margin:28px 0;background:'+BG+';border-collapse:collapse;"><tr><td bgcolor="'+BG+'" style="background:'+BG+';border:2px solid '+G+';padding:26px 24px;font-family:Arial,Helvetica,sans-serif;color-scheme:light dark;">';
    h+='<p style="margin:0 0 8px;'+W+'font-weight:800;font-size:20px;line-height:1.35;">'+esc(hook.t)+'</p>';
    h+='<p style="margin:0 0 22px;'+W+'font-size:15px;line-height:1.55;">'+esc(hook.x)+'</p>';
    _picks.forEach((p,i)=>{
      const u=lnk(p.url);
      if(i>0) h+='<div style="border-top:1px solid #1f3a2c;margin:6px 0 24px;font-size:0;line-height:0;">&nbsp;</div>';
      // miniature sur l'enquête n°1 seulement : bandeau 8:3 recadré au centre (wsrv.nl, rendu identique sur tous les clients mail), 360 px max
      if(i===0&&p.feature_image) h+='<a href="'+u+'"><img src="'+thumb(p.feature_image)+'" width="360" height="135" alt="'+esc(p.title)+'" style="display:block;width:100%;max-width:360px;height:auto;border:0;margin:0 0 16px;"></a>';
      h+='<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>'
        +(n>1?'<td width="34" height="34" align="center" valign="middle" bgcolor="'+G+'" style="width:34px;height:34px;background:'+G+';border-radius:17px;color:'+BG+' !important;-webkit-text-fill-color:'+BG+';font-size:17px;font-weight:800;line-height:34px;text-align:center;">'+(i+1)+'</td><td width="10" style="width:10px;">&nbsp;</td>':'')
        +'<td valign="middle" style="font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:'+G+' !important;-webkit-text-fill-color:'+G+';">Enquête</td></tr></table>';
      h+='<p style="margin:12px 0 8px;font-size:20px;line-height:1.3;font-weight:800;"><a href="'+u+'" style="'+W+'text-decoration:none;">'+esc(p.title)+'</a></p>';
      if(p.custom_excerpt) h+='<p style="margin:0 0 16px;color:#c9d1cc !important;-webkit-text-fill-color:#c9d1cc;font-size:15px;line-height:1.55;">'+esc(p.custom_excerpt)+'</p>';
      h+=btn(u,'Lire l’enquête →',true);
      h+='<div style="height:22px;line-height:22px;font-size:0;">&nbsp;</div>';
    });
    h+='<div style="border-top:1px solid #1f3a2c;margin:4px 0 20px;font-size:0;line-height:0;">&nbsp;</div>';
    h+='<p style="margin:0 0 14px;'+W+'font-size:14px;line-height:1.5;">Abonnez-vous pour lire '+(n>1?'ces enquêtes':'cette enquête')+' en entier, et toutes les suivantes.</p>';
    h+=btn(ghostUrl+'/#/portal/signup/monthly','JE M’ABONNE',false);
    h+='</td></tr></table>';
    h+='<!--kg-card-end: html-->';
    promo=h;
    promoInfo={n, recap:_recap, ai:!!hook.ai, titre:hook.t, angle, titles:_picks.map(p=>p.title)};
  }
}catch(_e){ /* l'encart ne doit jamais bloquer l'envoi du brief */ }
// Placement au milieu : après la moitié des articles (après le seul article s'il n'y en a qu'un)
const _cut=Math.max(1,Math.ceil(artBlocks.length/2));
// 22/10/2026 — Vote du public (posthumain.com/vote) : l'enquête choisie par les abonnés est rappelée EN BAS du brief du
// PREMIER vendredi qui suit sa publication, pour tout le monde (le paywall fait le reste). La fonction Supabase « vote »
// décide (date figée à la publication : un seul vendredi correspond) ; si elle ne répond pas, le brief part sans ce bloc.
let voteHtml='';
try{
  const _vb=await http({method:'POST',url:'https://jfmzhndapfmvdhphuwfm.supabase.co/functions/v1/vote',headers:{'Content-Type':'application/json'},body:{action:'brief_du_jour'},json:true,timeout:10000});
  const v=_vb&&_vb.bloc;
  if(v&&v.url&&/^https:\/\//.test(String(v.url))){
    const G='#00ff87',BG='#020806',W='color:#ffffff !important;-webkit-text-fill-color:#ffffff;';
    const u=String(v.url)+(String(v.url).indexOf('?')>=0?'&':'?')+'ref=brief-vote';
    let h='<!--kg-card-begin: html-->';
    h+='<table role="presentation" data-ph-brief-vote="1" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="'+BG+'" style="margin:28px 0;background:'+BG+';border-collapse:collapse;"><tr><td bgcolor="'+BG+'" style="background:'+BG+';border:2px solid '+G+';padding:26px 24px;font-family:Arial,Helvetica,sans-serif;color-scheme:light dark;">';
    h+='<p style="margin:0 0 10px;font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:'+G+' !important;-webkit-text-fill-color:'+G+';">🗳️ Le sujet choisi par nos abonnés</p>';
    h+='<p style="margin:0 0 8px;font-size:20px;line-height:1.3;font-weight:800;"><a href="'+u+'" style="'+W+'text-decoration:none;">'+esc(v.titre||'')+'</a></p>';
    if(v.extrait) h+='<p style="margin:0 0 12px;color:#c9d1cc !important;-webkit-text-fill-color:#c9d1cc;font-size:15px;line-height:1.55;">'+esc(v.extrait)+'</p>';
    h+='<p style="margin:0 0 16px;color:#c9d1cc !important;-webkit-text-fill-color:#c9d1cc;font-size:13px;line-height:1.5;">Proposée puis élue par les abonnés premium'+(v.mois_txt?' (vote de '+esc(v.mois_txt)+')':'')+'. Le prochain sujet se décide sur posthumain.com/vote.</p>';
    h+='<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr><td align="center" bgcolor="'+G+'" style="background:'+G+';border:2px solid '+G+';"><a href="'+u+'" style="display:inline-block;padding:12px 24px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:800;line-height:1.2;text-decoration:none;color:'+BG+' !important;-webkit-text-fill-color:'+BG+';">Lire l’enquête →</a></td></tr></table>';
    h+='</td></tr></table><!--kg-card-end: html-->';
    voteHtml=h;
  }
}catch(_ev){ /* le bloc vote ne doit jamais bloquer le brief */ }
// ===== ENCART INTERVIEW (29/11/2026, Jonathan) : en bas du brief, juste avant la signature =====
// Le même encart que dans les articles gratuits du site : gabarit encarts/interview.html du dépôt posthumain-ghost-assets (tables + styles
// en ligne, prévu pour les mails), données de la fonction Supabase wl-portrait (interviews dont la photo est validée et l'article premium
// publié). On y lit l'article premium d'où vient l'interview, le chercheur, la question posée (version courte) et le début de sa réponse.
// Deux cartes : gratuits « Ce que vous ratez… » (marqueur data-ph-brief-cta : même ciblage status:free que l'encart enquêtes) et abonnés
// « Vous avez peut-être manqué… » (marqueur data-ph-brief-itw-paye : ciblage status:-free). Une interview par brief, qui tourne de jour en
// jour, jamais celle d'une enquête déjà mise en avant dans ce brief. Au moindre problème, le brief part sans ce bloc.
const ITW_GABARIT='https://cdn.jsdelivr.net/gh/trustmedias/posthumain-ghost-assets@3c86e27d26eda174999ab87254578c0f375beda8/encarts/interview.html'; // 🎛️ commit du gabarit
let itwHtml='', itwInfo=null;
try{
  const [_il,_ig]=await Promise.all([
    http({method:'GET',url:'https://jfmzhndapfmvdhphuwfm.supabase.co/functions/v1/wl-portrait',json:true,timeout:10000}),
    http({method:'GET',url:ITW_GABARIT,timeout:10000})
  ]);
  const gab=String(_ig||'');
  const chemin=(u)=>{ try{ return new URL(/^https?:/i.test(u)?u:ghostUrl+u).pathname.replace(/\/+$/,''); }catch(_){ return String(u||''); } };
  const deja=new Set(articles.map(a=>chemin(a.url)));
  for(const m of String(promo||'').matchAll(/href="([^"]+)"/g)) deja.add(chemin(m[1].split('?')[0]));
  if(_abPick&&_abPick.url) deja.add(chemin(_abPick.url));
  const liste=((_il&&_il.encarts)||[]).filter(e=>e&&e.url&&e.photo&&e.citation&&e.nom&&!deja.has(chemin(e.url)));
  if(gab.indexOf('{{CITATION}}')!==-1 && liste.length){
    const e=liste[Math.floor(Date.now()/864e5)%liste.length];
    const q=String(e.question||'').trim(), genre=e.genre==='article'?'article premium':'enquête';
    const escA=(s)=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
    const carte=(paye)=>{
      const ch={ BANDEAU: paye?'Vous avez peut-être manqué cette interview':'Ce que vous ratez sans l’abonnement premium',
        URL: e.url+(e.url.indexOf('?')>=0?'&':'?')+'ref=brief-interview'+(paye?'-abonne':''),
        GENRE: (genre==='enquête'?'enquête premium':genre).toUpperCase(), TITRE: e.titre||'', PHOTO: e.photo, NOM: e.nom, FONCTION: e.fonction||'',
        QUESTION: q, LIBELLE: q?'> SA RÉPONSE':'> EXTRAIT DE L’INTERVIEW', OUVRE: e.rapporte?'':'«\u00a0', FERME: e.rapporte?'':'\u00a0»', CITATION: e.citation,
        SUITE: paye?((q?'Sa réponse complète':'L’interview complète')+' est dans l’'+genre+', incluse dans votre abonnement.')
                   :('🔒 La suite '+(q?'de sa réponse':'de l’interview')+' est réservée aux abonnés premium.'),
        BOUTON: q?'Lire toute sa réponse →':'Lire l’interview →', PIED: 'Interview exclusive, réalisée pour Posthumain.' };
      let g=q?gab:gab.replace(/<!--QUESTION-DEBUT-->[\s\S]*?<!--QUESTION-FIN-->/g,'');
      g=g.replace(/<!--[\s\S]*?-->/g,'').trim().replace(/\{\{([A-Z]+)\}\}/g,(m,k)=>escA(ch[k]==null?'':ch[k]));
      g=g.replace('<table ','<table '+(paye?'data-ph-brief-itw-paye="1" ':'data-ph-brief-cta="1" data-ph-brief-itw="1" '));
      return '<!--kg-card-begin: html-->'+g+'<!--kg-card-end: html-->';
    };
    itwHtml=carte(false)+carte(true);
    itwInfo={nom:e.nom, article:e.titre, question:q, interviews:liste.length};
  }
}catch(_ei){ itwHtml=''; /* l'encart interview ne doit jamais bloquer le brief */ }
const buildHtml=(p,itw=true)=>introHtml+artBlocks.slice(0,_cut).join('')+p+artBlocks.slice(_cut).join('')+voteHtml+(itw?itwHtml:'')+sigHtml; // itw=false : version de secours sans encart ciblé

// ===== A/B TEST DE L'ENCART (depuis le 16/10/2026, verdict prévu vers le 06/11) =====
// Les membres gratuits sont répartis une fois pour toutes en deux moitiés stables (labels Ghost ab-encart-a / ab-encart-b,
// tirage par l'identifiant du membre ; les nouveaux inscrits sont répartis à chaque brief). Chaque brief part en DEUX emails
// identiques sauf l'encart :
//   A = l'encart complet (accroche variable, 1 ou 2 enquêtes, bouton d'abonnement) → groupe A + payants et offerts ;
//   B = une seule enquête, sans accroche ni bouton d'abonnement : la même que A (AB_SAME_PICK), choisie en rotation
//       quotidienne parmi les PROMO_TOP_N plus convertissantes des PROMO_WINDOW_DAYS derniers jours → groupe B.
// Mesure : clics de l'encart (?ref=brief-encart-a / -b) et passages en payant (labels ab-encart-a-payant / ab-encart-b-payant). AB_ON=false : retour à un seul email (version A).
const AB_ON=true;
const LAB_A='ab-encart-a', LAB_B='ab-encart-b';
let promoB='', promoBInfo=null;
try{
  const _now2=Date.now(), _60d=PROMO_WINDOW_DAYS*864e5;   // (nom historique : la fenetre suit PROMO_WINDOW_DAYS)
  const _byConv2=(a,b)=>((_convMap[b.id]||0)-(_convMap[a.id]||0))||(Date.parse(b.published_at)-Date.parse(a.published_at));
  const _top=_allPrem.filter(p=>p.published_at&&(_now2-Date.parse(p.published_at))<=_60d).sort(_byConv2).slice(0,PROMO_TOP_N);
  if(_top.length){
    const p=(AB_SAME_PICK&&_abPick)?_abPick:_top[Math.floor(_now2/864e5)%_top.length];
    const G='#00ff87', BG='#020806', W='color:#ffffff !important;-webkit-text-fill-color:#ffffff;';
    const abs=(u)=>/^https?:/i.test(u)?u:(ghostUrl+u);
    const img=(u)=>String(u||'').replace(/\/content\/images\/(?!size\/)/,'/content/images/size/w1000/');
    const u=abs(p.url)+(abs(p.url).indexOf('?')>=0?'&':'?')+'ref=brief-encart-b';
    let h='<!--kg-card-begin: html-->';
    h+='<table role="presentation" data-ph-brief-cta="1" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="'+BG+'" style="margin:28px 0;background:'+BG+';border-collapse:collapse;"><tr><td bgcolor="'+BG+'" style="background:'+BG+';border:2px solid '+G+';padding:26px 24px;font-family:Arial,Helvetica,sans-serif;color-scheme:light dark;">';
    if(p.feature_image) h+='<a href="'+u+'"><img src="https://wsrv.nl/?url='+encodeURIComponent(abs(img(p.feature_image)))+'&w=720&h=270&fit=cover&a=center&output=jpg&q=82" width="360" height="135" alt="'+esc(p.title)+'" style="display:block;width:100%;max-width:360px;height:auto;border:0;margin:0 0 16px;"></a>';
    h+='<p style="margin:0;font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:'+G+' !important;-webkit-text-fill-color:'+G+';">Enquête</p>';
    h+='<p style="margin:12px 0 8px;font-size:20px;line-height:1.3;font-weight:800;"><a href="'+u+'" style="'+W+'text-decoration:none;">'+esc(p.title)+'</a></p>';
    if(p.custom_excerpt) h+='<p style="margin:0 0 16px;color:#c9d1cc !important;-webkit-text-fill-color:#c9d1cc;font-size:15px;line-height:1.55;">'+esc(p.custom_excerpt)+'</p>';
    h+='<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr><td align="center" bgcolor="'+G+'" style="background:'+G+';border:2px solid '+G+';"><a href="'+u+'" style="display:inline-block;padding:12px 24px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:800;line-height:1.2;text-decoration:none;color:'+BG+' !important;-webkit-text-fill-color:'+BG+';">Lire l’enquête →</a></td></tr></table>';
    h+='</td></tr></table>';
    h+='<!--kg-card-end: html-->';
    promoB=h; promoBInfo={title:p.title, top5:_top.map(x=>x.title+' ('+(_convMap[x.id]||0)+')')};
  }
}catch(_eb){}

// --- Répartition des membres gratuits (stable : parité de l'identifiant ; les nouveaux inscrits sont répartis à chaque brief) ---
const gh=async(method,path,body)=>http({method,url:ghostUrl+'/ghost/api/admin/'+path,headers:{Authorization:'Ghost '+ghostJWT(),'Content-Type':'application/json'},body,json:true});
const labelId=async(name)=>{
  const r=await gh('GET','labels/?filter='+encodeURIComponent('slug:'+name)+'&limit=1');
  if(r.labels&&r.labels[0]) return r.labels[0].id;
  const c2=await gh('POST','labels/',{labels:[{name}]}); return c2.labels[0].id;
};
const abSplit=async()=>{
  const idA=await labelId(LAB_A), idB=await labelId(LAB_B);
  const filt='status:free+label:-'+LAB_A+'+label:-'+LAB_B;
  const ids=[];
  for(let page=1;page<=200;page++){
    const r=await gh('GET','members/?filter='+encodeURIComponent(filt)+'&fields=id&limit=100&page='+page);
    for(const m of (r.members||[])) ids.push(m.id);
    if(!(r.meta&&r.meta.pagination&&r.meta.pagination.next)) break;
  }
  const par=(id)=>parseInt(String(id).slice(-1),16)%2; // identifiant Ghost hexadécimal : dernier chiffre pair = A, impair = B
  const toA=ids.filter(id=>par(id)===0), toB=ids.filter(id=>par(id)===1);
  for(const [list,lid] of [[toA,idA],[toB,idB]]){
    for(let i=0;i<list.length;i+=100){
      const chunk=list.slice(i,i+100);
      await gh('PUT','members/bulk/?filter='+encodeURIComponent('id:['+chunk.join(',')+']'),{bulk:{action:'addLabel',meta:{label:{id:lid}}}});
    }
  }
  // Membres du test passés en payant : on garde la trace de leur groupe (label ab-encart-x-payant) et on leur retire
  // le label du test. Ainsi le groupe B ne contient QUE des gratuits et personne ne peut recevoir les deux emails.
  const listIds=async(f)=>{ const out=[]; for(let page=1;page<=50;page++){ const r=await gh('GET','members/?filter='+encodeURIComponent(f)+'&fields=id&limit=100&page='+page); for(const m of (r.members||[])) out.push(m.id); if(!(r.meta&&r.meta.pagination&&r.meta.pagination.next)) break; } return out; };
  const converted={};
  for(const [lab,lid] of [[LAB_A,idA],[LAB_B,idB]]){
    const conv=await listIds('label:'+lab+'+status:-free');
    converted[lab]=conv.length;
    if(conv.length){
      const pid=await labelId(lab+'-payant');
      for(let i=0;i<conv.length;i+=100){
        const f2=encodeURIComponent('id:['+conv.slice(i,i+100).join(',')+']');
        await gh('PUT','members/bulk/?filter='+f2,{bulk:{action:'addLabel',meta:{label:{id:pid}}}});
        await gh('PUT','members/bulk/?filter='+f2,{bulk:{action:'removeLabel',meta:{label:{id:lid}}}});
      }
    }
  }
  const cnt=async(f)=>{ const r=await gh('GET','members/?filter='+encodeURIComponent(f)+'&fields=id&limit=1'); return (r.meta&&r.meta.pagination&&r.meta.pagination.total)||0; };
  const paidInB=await cnt('label:'+LAB_B+'+status:-free');
  if(paidInB) throw new Error('le groupe B contient encore '+paidInB+' payant(s) : A/B suspendu pour éviter un double envoi');
  return { newA:toA.length, newB:toB.length, totalA:await cnt('label:'+LAB_A), totalB:await cnt('label:'+LAB_B), convertedThisRun:converted,
    paidA:await cnt('label:'+LAB_A+'-payant'), paidB:await cnt('label:'+LAB_B+'-payant') };
};

// Sujet : préfixe fixe + accroche IA (plafonné à 60 c)
let subject='Brief Posthumain : '+accroche;
if(subject.length>60) subject=subject.slice(0,59).replace(/\s+$/,'')+'…';
// Préheader maîtrisé (custom_excerpt)
const excerpt=(intro||'Votre brief quotidien Posthumain.').slice(0,140);
// Crée le brouillon email-only + visibilité de l'encart (status:free) ; renvoie {id, updated_at}
// safeHtml : version sans encart. Si l'encart n'a pas pu être réservé aux gratuits, on jette le brouillon et on repart
// de safeHtml : mieux vaut un brief sans encart qu'un « abonnez-vous » montré aux abonnés payants.
const makeDraft=async(h,tagNames,safeHtml)=>{
  let c;
  try{
    c=await http({method:'POST',url:ghostUrl+'/ghost/api/admin/posts/?source=html',
      headers:{Authorization:'Ghost '+ghostJWT(),'Content-Type':'application/json'},
      body:{posts:[{title:subject,html:h,custom_excerpt:excerpt,status:'draft',email_only:true,tags:tagNames.map(n=>({name:n}))}]},json:true});
  }catch(_ec){
    await alert('❌ Brief NON envoye — Ghost a refuse la CREATION du brouillon.\n\nMotif : '+ghostErr(_ec)+'\n\nSujet prevu : '+subject+'\nAucun brouillon a recuperer, le brief est a refaire.');
    throw _ec;
  }
  const post=c.posts[0];
  let upd=post.updated_at, gated=false;
  try{
    const _gl=await gh('GET','posts/'+post.id+'/?formats=lexical');
    const _gp=_gl&&_gl.posts&&_gl.posts[0];
    if(_gp&&_gp.lexical){
      const _doc=JSON.parse(_gp.lexical);
      const _vis={web:{nonMember:true,memberSegment:'status:free'},email:{memberSegment:'status:free'}};
      const _visPaye={web:{nonMember:false,memberSegment:'status:-free'},email:{memberSegment:'status:-free'}}; // carte interview des abonnés
      let _n=0;
      (function _walk(node){ if(!node||typeof node!=='object') return; if(node.type==='html'&&typeof node.html==='string'&&node.html.indexOf('data-ph-brief-cta')!==-1){ node.visibility=_vis; _n++; } else if(node.type==='html'&&typeof node.html==='string'&&node.html.indexOf('data-ph-brief-itw-paye')!==-1){ node.visibility=_visPaye; _n++; } if(Array.isArray(node.children)) node.children.forEach(_walk); })(_doc.root);
      if(_n>0){
        const _pl=await gh('PUT','posts/'+post.id+'/',{posts:[{lexical:JSON.stringify(_doc),updated_at:_gp.updated_at}]});
        const _pp=_pl&&_pl.posts&&_pl.posts[0];
        if(_pp&&_pp.updated_at){ upd=_pp.updated_at; gated=true; }
      }
    }
  }catch(_eg){ /* le gating ne doit jamais bloquer l'envoi du brief */ }
  if(!gated && typeof safeHtml==='string' && h.indexOf('data-ph-brief-cta')!==-1){
    try{ await gh('DELETE','posts/'+post.id+'/'); }catch(_ed){}
    await alert('⚠️ Brief : impossible de réserver l’encart enquêtes aux gratuits. Il est retiré de ce brief pour ne pas le montrer aux abonnés payants. Le brief part quand même.');
    return await makeDraft(safeHtml,tagNames);
  }
  return {id:post.id, updated_at:upd, gated};
};
const publishDraft=(d,segment)=>http({method:'PUT',
  url:ghostUrl+'/ghost/api/admin/posts/'+d.id+'/?newsletter='+encodeURIComponent(slug)+'&email_segment='+encodeURIComponent(segment),
  headers:{Authorization:'Ghost '+ghostJWT(),'Content-Type':'application/json'},
  body:{posts:[{status:'published',email_only:true,updated_at:d.updated_at}]},json:true});

// --- Mode A/B : répartition, puis B d'abord ; si B échoue, A part à tout le monde (personne ne rate le brief) ---
let ab=null, abNote='';
if(AB_ON && !TEST_SEGMENT && promo && promoB){
  try{ ab=await abSplit(); }catch(_es){ ab=null; abNote='répartition A/B impossible : '+ghostErr(_es); }
}
let sentB=false, postB=null;
if(ab){
  try{
    postB=await makeDraft(buildHtml(promoB),['#daily-brief','#ab-encart-b'],buildHtml(promoB,false)); // secours : sans les cartes interview ciblées
    await publishDraft(postB,'label:'+LAB_B);
    sentB=true;
  }catch(_eb2){
    // erreur à la publication : on vérifie si Ghost l'a quand même envoyée (sinon le groupe B recevrait deux briefs)
    try{ if(postB){ const _chk=await gh('GET','posts/'+postB.id+'/?fields=status'); if(_chk.posts&&_chk.posts[0]&&_chk.posts[0].status!=='draft') sentB=true; } }catch(_ec2){}
    if(!sentB) abNote='version B non envoyée ('+ghostErr(_eb2)+') : tout le monde reçoit la version A';
  }
}
// A part aussi aux payants : si l'encart ne peut pas être réservé aux gratuits, A part sans encart. B (que des gratuits) n'en a pas besoin.
const postA=await makeDraft(buildHtml(promo),sentB?['#daily-brief','#ab-encart-a']:['#daily-brief'],buildHtml('',false));
// A = groupe A + tous les non-gratuits (payants, offerts) ; B = groupe B (que des gratuits) : aucun recouvrement
const segA=TEST_SEGMENT||(sentB?'label:'+LAB_A+',status:-free':'all');
try{
  await publishDraft(postA,segA);
}catch(_ep){
  await alert('❌ Brief ECRIT mais NON envoye — Ghost a refuse la publication'+(sentB?' de la version A (la version B est partie)':'')+'.\n\nMotif : '+ghostErr(_ep)+'\n\nLe brouillon est pret, il suffit de le publier a la main :\n'+ghostUrl+'/ghost/#/editor/post/'+postA.id+'\n\nSujet : '+subject);
  throw _ep;
}
if(abNote) await alert('⚠️ Brief A/B : '+abNote+'. Le brief est bien parti.');
return [{json:{ok:true,sent:true,subject:subject,articles:articles.length,encart:promoInfo,interview:itwInfo,
  ab: sentB ? {groups:ab, segmentA:segA, postA:postA.id, postB:postB.id, encartB:promoBInfo} : {off:true, note:abNote||(!AB_ON?'AB_ON=false':(!promoB?'aucune enquête pour B':'test segment'))}}}];
