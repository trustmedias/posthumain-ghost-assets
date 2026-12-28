let txt='';
try { for (const b of ($json.content||[])) if (b.type==='text') txt += b.text; } catch(e){}
txt = txt.replace(/```json/gi,'').replace(/```/g,'').trim();
let arr=[];
try { arr = JSON.parse(txt); } catch(e){
  const m = txt.match(/\[[\s\S]*\]/); if (m) { try { arr = JSON.parse(m[0]); } catch(e2){} }
}
if(!arr.length){ const objs = txt.match(/\{[^{}]*\}/g) || []; for(const o of objs){ try{ arr.push(JSON.parse(o)); }catch(e){} } }
const cands = ($('Evergreen — injecte sujets de fond').first().json.candidates) || ($('Dedup candidats').first().json.candidates) || [];
const now = new Date().toISOString();
// 28/12/2026 : jour premium, tous les sujets de fond retenus passent, que le noteur des actus les ait rendus ou non, avec LEUR titre, la note
// du juge telle quelle (il avait ramene un 8/10 a 34 : « le lecteur n'a aucun levier »), et le fait trouve sur le web, pour Jonathan et la redaction.
const _snip = (c)=>{ const m = String((c||{}).snippet||'').match(/Cible : ([\s\S]*?)\. Promesse : ([\s\S]*?)\. Portee declaree : [^/]*\/5\. ?([\s\S]*)$/) || []; const n = (x)=> String(x||'').replace(/\|/g,'/').replace(/\s+/g,' ').trim(); return { cible:n(m[1]), promesse:n(m[2]), faits:n(m[3]) }; };

// --- Gating premium par jour (Europe/Paris) ---
// PREMIUM_DAYS ne cape QUE les enquetes premium completes (1/jour max, mar/jeu depuis le 15/10/2026).
// ActuPremium (paywall leger sur une actu) est un mecanisme independant, evalue
// tous les jours sur son propre gate (leverScore>=4) — voir plus bas.
// 11/12/2026 (Jonathan) : un seul premium par semaine, propose par le Radar premium du dimanche soir (3 sujets).
// Le Radar du matin (lun-ven) ne propose plus que des actus ; le mardi et le jeudi, l'une d'elles est marquee actu premium.
const wd = new Intl.DateTimeFormat('en-US',{timeZone:'Europe/Paris',weekday:'short'}).format(new Date());
const DOW = {Sun:0,Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6}[wd];
let radarPremium = false; try { radarPremium = $('⏰ Radar premium — dimanche 18:00').isExecuted; } catch (e) {}
const premiumDay = radarPremium;
if (radarPremium) { const par = new Map(arr.map(o=>[Number(o && o.i),o])); arr = cands.map((c,k)=>({ c, i:k+1 })).filter(x=>x.c.evergreen===true).map(x=>Object.assign({}, par.get(x.i)||{}, { i:x.i, duplicate:false, angle:x.c.title })); }
const ACTU_PREMIUM_DAYS = [2,4];   // 🎛️ mardi + jeudi : une actu premium d'office (a la place des anciens premiums)

// ===== PONDERATION PAR CATEGORIE (🎛️ regle ici) =====
// IA / tech privilegies largement ; sciences dures admises mais doivent meriter par l'accroche.
const CATEGORY_WEIGHTS = { ia:1.00, tech:1.00, robotique:1.00, quantique:0.95, cyber:0.80, bourse:0.90, futurs:0.85, biohacking:0.85, genetique:0.72, neuro:0.75 };
const DEFAULT_W = 1.00;   // raté de mapping catégorie = neutre, plus de malus 0.8
const norm = (s)=> String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').trim();
const catWeight = (cat)=>{ const k=norm(cat); return (CATEGORY_WEIGHTS[k]!=null)?CATEGORY_WEIGHTS[k]:DEFAULT_W; };
// Penalite "grand public" (0-5) : un premium illisible pour le lecteur lambda chute fort.
const accFactor = (type, gp)=> (type==='premium')
  ? (gp>=4?1.0 : gp===3?0.82 : gp===2?0.58 : 0.40)
  : (gp>=3?1.0 : gp===2?0.90 : 0.82);

// --- ANTI-MONOTONIE (01/08/2026) : decote des themes servis recemment ---
let recentThemes = [];
try { recentThemes = $('Prepare scoring (Claude)').first().json.recentThemes || []; } catch(e){}
const recent3 = recentThemes.slice(0,3), recent6 = recentThemes.slice(0,6);
const themeFactor = (th)=>{
  if(!th || th==='autre') return 1.0;
  if(th==='cyber' && recent6.includes(th)) return 0.75;   // 07/09/2026 : cyber = 1 seul theme (l'IA en a 6) -> rotation plus dure
  // 17/11/2026 (Jonathan) : decote allegee (avant 0.70 / 0.80 / 0.90). Elle faisait tomber de 30 % les familles
  // qui decollent sur Facebook des qu'on venait d'en publier une (robot dans l'espace 60 -> 42 au lendemain de la
  // superette de Shanghai) : la rotation ne doit que departager deux sujets proches, pas enterrer un bon sujet.
  if(recent3.includes(th)) return 0.90;                              // servi dans les 3 derniers
  if(recent6.filter(x=>x===th).length>=2) return 0.93;               // sature sur 6
  if(recent6.includes(th)) return 0.97;
  return 1.0;
};
// --- 10/10/2026 : sujets de fond -> decote x0.70 si theme ou domaine deja servi dans les 2 derniers premiums.
// Filet derriere le frein du generateur (le theme du scorer peut differer de celui du generateur).
let _prem2 = [];
try { _prem2 = ($('Evergreen — injecte sujets de fond').first().json.recentPremiums || []).slice(0,2); } catch(e){}
const _EV_BROAD = new Set(['','autre','entreprise-ia','outil-ia','modele-ia','ia-societe','ia-emploi','ia-argent']);   // codes IA = angles, pas des domaines
const _thA = (t)=> (t==='espace-energie' ? 'energie' : t);
const _p2Th = new Set(_prem2.map(p=>_thA(norm(p.th))).filter(t=>!_EV_BROAD.has(t)));
const _p2Fam = new Set([].concat(..._prem2.map(p=>p.fams||[])));
const evRepeatFactor = (c, th)=> ((!_EV_BROAD.has(_thA(th)) && _p2Th.has(_thA(th))) || (c.fams||[]).some(f=>_p2Fam.has(f))) ? 0.70 : 1.0;
// --- TEST DU VIDEUR PREMIUM (01/08/2026) : cible + promesse obligatoires ---
const VAGUE = /(tout le monde|grand public|les curieux|les francais|ceux que|n'importe qui|chacun|tous les lecteurs)/i;
const gateOK = (o)=>{
  const cb = String(o.cible||'').trim(), pr = String(o.promesse||'').trim();
  const gs = Number(o.premium_gate_score)||0;
  return gs>=4 && cb.length>=12 && pr.length>=12 && !VAGUE.test(norm(cb));
};
// --- PORTEE DE LA CIBLE (07/09/2026) : precis != etroit. Le videur du 01/08 exigeait une cible
// precise et l'anti-doublon poussait vers « autre cible » -> derive vers des niches (freelances,
// detenteurs de 50 k). Les gros convertisseurs visent tous une cible majoritaire.
const NICHE = /(independant|freelance|artisan|auto-entrepreneur|autoentrepreneur|cadre dirigeant|dirigeant|chef d'entreprise|patron de|detenteur|detient|dispose d'un capital|capital de [0-9]|etudiant|medecin|avocat|comptable|developpeur|ingenieur|commercant|agriculteur|infirmier|enseignant)/i;
const porteeOf = (o)=>{ let p = Number(o.portee); if(isNaN(p)) p = 3; p = Math.max(0,Math.min(5,p)); if(NICHE.test(norm(o.cible||''))) p = Math.min(p,2); return p; };
const porteeFactor = (p)=> (p>=5?1.0 : p===4?0.95 : p===3?0.85 : 0.60);

// --- FORMAT EDITORIAL (10/09/2026, regle « Promesse du titre ») : cle "format" du scorer, avec
// filet regex sur l'angle (un angle qui promet un guide sans le declarer partirait avec le budget
// actu et se ferait retrograder le titre par write-article).
const FORMATS = { 'actu':'actu', 'guide':'guide', 'liste-n':'liste-N', 'comparatif':'comparatif', 'test':'test' };
const GUIDE_RX = /\b(guide|mode d.emploi|tout ce qu.il faut savoir|checklist|pas.a.pas|etape par etape|la methode complete)\b/i;   // 27/10/2026 : « selon votre profil/metier/age » et « metier par metier » ne font plus un guide (trop permissif)
const LISTE_RX = /(^|[:\-–]\s*)(les|voici les|nos)\s+(\d{1,2})\s+\w+/i;   // « les 7 reflexes… » en tete ou apres un deux-points, N >= 3
const COMP_RX = /\b(comparatif|face a face|versus|\bvs\b|lequel choisir|match)\b/i;
const TEST_RX = /\b(le test|testez|test en \d+ minutes|auto-?evaluation|quiz)\b/i;
const formatOf = (o)=>{
  const decl = FORMATS[norm(o.format)];
  if (decl && decl!=='actu') return decl;
  const a = norm(o.angle||'');
  if (GUIDE_RX.test(a)) return 'guide';
  if (TEST_RX.test(a)) return 'test';
  if (COMP_RX.test(a)) return 'comparatif';
  const _m = a.match(LISTE_RX); if (_m && Number(_m[3])>=3) return 'liste-N';
  return 'actu';
};

// --- ENTREPRISE (02/12/2026, Jonathan) : cle de comparaison du champ "entreprise" du scorer ---
const entKey = (s)=> norm(s).replace(/[^a-z0-9]+/g,' ').replace(/\b(inc|ltd|llc|plc|corp|corporation|sa|sas|ag|gmbh)\b/g,' ').replace(/\s+/g,' ').trim();
let records = arr.map(o=>{
  const c = cands[(Number(o.i)||0)-1] || {};
  if (o && o.duplicate === true) return null;   // meme evenement qu'un autre candidat / deja redige
  const isEv = (c.evergreen===true || c.source==='EVERGREEN');
  const leverScore = Number(o.premium_lever_score)||0;
  let type = o.type||'actu';
  let isActuPremium = (String(o.type||'')!=='premium') && !!o.actu_premium && leverScore>=4;
  if (!premiumDay){ type='actu'; }
  if (isEv){ type='premium'; isActuPremium=false; }   // sujet de fond : reste premium, jamais rabaisse
  // Gate premium : un sujet payant sans cible nette ni promesse tenable n'est pas un premium.
  const portee = porteeOf(o);
  const okGate = gateOK(o) && (type!=='premium' || portee>=3);
  let gatePenalty = 1.0;
  if (type==='premium' && !okGate){
    if (isEv) gatePenalty = 0.50;                     // evergreen : pas de repli en actu -> forte decote
    else { type='actu'; isActuPremium=false; }        // candidat RSS : retrograde en actu
  }
  // Score pondere : merite editorial (LLM) x categorie x accessibilite grand public
  // 10/11/2026 : pour un sujet de fond, la note du CONVERTISSEUR (envie de payer, 0-10) fait le score brut.
  // La note du scorer (pensee pour le clic des actus) ne sert plus qu'en secours si le Convertisseur n'a pas tourne.
  const llmRaw = Number(o.score)||0;
  const hasConv = isEv && c.convScore!=null && !isNaN(Number(c.convScore));
  const raw = hasConv ? Math.round(Number(c.convScore)*10) : llmRaw;
  const gpRaw = Number(o.grandpublic); const gp = isNaN(gpRaw)?3:Math.max(0,Math.min(5,gpRaw));
  const cw = isEv ? 1.0 : catWeight(c.category);   // evergreen : poids categorie neutre (concurrence loyale)
  const th = norm(o.theme)||'autre';
  const tf = isEv ? evRepeatFactor(c, th) : themeFactor(th);   // evergreen : hors rotation des actus, mais decote si deja servi en premium (10/10/2026)
  const pf = (type==='premium') ? porteeFactor(portee) : 1.0;   // portee de la cible (premium uniquement)
  let score = hasConv ? raw : Math.round(raw * cw * accFactor(type, gp) * tf * gatePenalty * pf);
  score = Math.max(0, Math.min(100, score));
  const _sn = hasConv ? _snip(c) : null;
  const _cb = (_sn && _sn.cible) || String(o.cible||'').trim(), _pr = (_sn && _sn.promesse) || String(o.promesse||'').trim();
  const _entNom = String(o.entreprise||'').trim().slice(0,60);
  return { _theme: th, _ev: isEv, _cat: norm(c.category), _ent: entKey(_entNom), _lev: leverScore, fields:{
    Title:c.title||'', URL:c.url||'', Source:c.source||'', Category:c.category||'',
    Type:type, ActuPremium:isActuPremium, Format:formatOf(o), Score:score, Angle:o.angle||'', Entreprise:_entNom,
    Rationale:((hasConv ? '' : (o.rationale||''))
      + (isActuPremium && o.premium_lever ? ` | Levier premium (${leverScore}/5) : ${o.premium_lever}` : '')
      + ((type==='premium' && _cb && _pr) ? ` | Cible : ${_cb} | Promesse : ${_pr}${_sn && _sn.faits ? ' Point de départ, à vérifier : '+_sn.faits : ''}` : '')
      + (hasConv ? ` | Convertisseur ${c.convScore}/10${c.convWhy ? ' : '+String(c.convWhy).replace(/\|/g,'/') : ''}` : '')
      + (hasConv ? '' : ` | [pond ${norm(c.category)||'?'} x${cw} · gp ${gp}/5 · th ${th} x${tf}${gatePenalty<1?' · gate x'+gatePenalty:''}${type==='premium'?' · portee '+portee+'/5 x'+pf:''} · brut ${raw} -> ${score}]`)).replace(/^ \| /,''),
    Status:'new', CreatedAt:now
  }};
}).filter(r=> r && r.fields.Title)
  .sort((a,b)=> (b.fields.Score||0)-(a.fields.Score||0));

// --- Decote intra-lot : deux candidats du meme theme le meme jour ne montent pas ensemble ---
const _seenTh = {};
for (const r of records){
  if (r._ev) continue;
  const th = r._theme; if (!th || th==='autre') continue;
  _seenTh[th] = (_seenTh[th]||0) + 1;
  if (_seenTh[th] === 2) r.fields.Score = Math.round(r.fields.Score * 0.88);
  else if (_seenTh[th] > 2) r.fields.Score = Math.round(r.fields.Score * 0.75);
}
// --- Decote intra-lot par CATEGORIE cyber (07/09/2026) : deux sujets cyber ne montent jamais
// ensemble le meme jour, quel que soit le theme que le scorer leur a donne.
let _seenCyber = 0;
for (const r of records){
  if (r._ev || r._cat!=='cyber') continue;
  _seenCyber++;
  if (_seenCyber >= 2) r.fields.Score = Math.round(r.fields.Score * 0.70);
}
// --- MEME ENTREPRISE (02/12/2026, Jonathan : « jamais deux fois la meme entreprise dans les sujets du jour ») ---
// Deux sujets de la meme entreprise ne sont jamais cote a cote : le moins bien note passe sous le sujet suivant d'une AUTRE
// entreprise (au moins une place d'ecart). L'Usine ecrit les deux premiers : ils ne parlent donc jamais de la meme entreprise.
// Garde de l'Usine en plus (« Meilleur candidat ») : jamais deux sujets d'une meme entreprise ecrits le meme jour.
const _parScore = (a,b)=> (b.fields.Score||0)-(a.fields.Score||0);
records.sort(_parScore);
for (let tour=0; tour<30; tour++){
  let bouge = false;
  for (let i=1; i<records.length; i++){
    const e = records[i]._ent;
    if (!e || records[i-1]._ent !== e) continue;
    let j = i+1; while (j<records.length && records[j]._ent === e) j++;
    if (j >= records.length) continue;   // plus personne d'autre en dessous : rien a intercaler
    const avant = records[i].fields.Score;
    const cible = Math.max(0, (records[j].fields.Score||0) - 1);
    if (cible >= avant) continue;
    records[i].fields.Score = cible;
    records[i].fields.Rationale = (records[i].fields.Rationale||'') + ` | [meme entreprise (${records[i].fields.Entreprise}) que le sujet juste au-dessus : ${avant} -> ${cible}]`;
    records.sort(_parScore); bouge = true; break;
  }
  if (!bouge) break;
}
records = records.sort(_parScore);
if (radarPremium) {
  // Radar du dimanche soir : seulement les sujets premium (sujets de fond), les 5 meilleurs. Les actus du dimanche ne servent pas.
  records = records.filter(r => r.fields.Type === 'premium').slice(0, 5);
} else {
  records = records.filter(r => r.fields.Type !== 'premium');   // filet : jamais de premium en semaine
  if (ACTU_PREMIUM_DAYS.includes(DOW) && records.length && !records.slice(0, 2).some(r => r.fields.ActuPremium)) {
    // Mardi / jeudi : l'Usine ecrit les 2 premiers. Si aucun n'est deja actu premium, le meilleur levier premium des deux le devient.
    const lev = (r) => Number(r._lev) || 0;
    const top = records.slice(0, 2).sort((a, b) => lev(b) - lev(a) || (b.fields.Score || 0) - (a.fields.Score || 0))[0];
    top.fields.ActuPremium = true;
    top.fields.Rationale = (top.fields.Rationale || '') + ' | [actu premium d\'office : ' + (DOW === 2 ? 'mardi' : 'jeudi') + ', nouvelle cadence du 11/12/2026]';
  }
}
records = records.slice(0,10).map(r=>({ fields: r.fields }));
return [{ json: { requestBody: { records, typecast:true } } }];