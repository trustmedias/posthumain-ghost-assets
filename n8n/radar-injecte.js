// EVERGREEN (4/4) — LES SUJETS PREMIUM PROPOSÉS À JONATHAN. Nœud « Evergreen — injecte sujets de fond ». Hors jour premium : passe-plat.
// 28/12/2026 : réécrit. Depuis que rien ne part sans sa validation, les vieux quotas (3 sujets, 1 « bascule », 1 « révélation », 1 hors IA)
// ne protégeaient plus rien et jetaient de bons sujets : « un patient inconscient sur trois répondait par la pensée », validé 7/10 par le
// juge, n'arrivait pas jusqu'à lui. Règle unique : les 5 mieux notés, à partir de 6/10, avec l'avis du juge ; il choisit.
// Entrée : verdicts du Convertisseur + remplacements rejugés à l'aveugle. Juge muet : les premières idées du générateur.
const P = $('Evergreen — prépare la demande').first().json;
if (!P.premium) return [{ json: { candidates: P.candidates || [], evergreenCount: 0 } }];
const NB = 5, PLANCHER = 6;   // 🎛️ sujets proposés au plus ; note minimale pour être montré
const cfg = $('Config radar').first().json;
const dedup = P.candidates || [], recentPrem = P.recentPrem || [];
let V = {}; try { V = $('Evergreen — vivier').first().json || {}; } catch (e) { V = {}; }
const pool = V.pool || [], SEUIL = Number(V.seuil) || 7, rejLog = (V.rejLog || []).slice();
const hkRejects = (V.hkRejects || []).map(x => ({ t: x.t, proche: String(x.proche || '').slice(0, 110) }));
const nrm = s => String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9']+/g,' ').replace(/\s+/g,' ').trim();
const STOP = new Set('le la les un une des du de au aux et ou en sur pour par avec sans dans ce cet cette ces son sa ses leur leurs qui que dont est sont etre avoir plus moins tout tous toute toutes on il elle ils elles nous vous je tu ne pas the and for with from that this you are was how why what its his her'.split(' '));
const toks = s => new Set(nrm(s).replace(/'/g,' ').split(' ').filter(w => w && (w.length>2 || /^[0-9]+$/.test(w)) && !STOP.has(w)).map(w => w.length>=5 && /[sx]$/.test(w) ? w.slice(0,-1) : w));
const sim = (a,b) => { if (!a.size || !b.size) return false; let i=0; for (const x of a) if (b.has(x)) i++; return i > 0 && (i/(a.size+b.size-i) >= 0.45 || (i>=3 && i/Math.min(a.size,b.size) >= 0.6)); };
const FAMILIES = {
  'energie': /energ|electri|data ?centers?|centrale|nucleaire|petrole|batterie|solaire|eolien/,
  'quantique': /quantique/,
  'genetique': /genetique|\badn\b|genome|\bgenes?\b|crispr|edition du vivant/,
  'longevite / sante': /longevite|vieilli|anti ?age|mort naturelle|immortal|esperance de vie|maladie|sommeil|immunit|cancer/,
  'cerveau': /cerveau|neuro|alzheimer|cognitif/,
  'espace': /spatial|orbite|satellite|fusee|\bmars\b/,
  'robotique': /robot/
};
const famOf = t => { const s = nrm(t); return Object.keys(FAMILIES).filter(k => FAMILIES[k].test(s)); };
const LARGE = new Set(['','autre','entreprise-ia','outil-ia','modele-ia','ia-societe','ia-emploi','ia-argent']);
const last3 = recentPrem.slice(0,3), themes3 = new Set(last3.map(p => p.th).filter(t => !LARGE.has(t))), fams3 = new Set([].concat(...last3.map(p => famOf(p.t+' '+p.a))));
const NICHE = /(independant|freelance|artisan|auto entrepreneur|autoentrepreneur|dirigeant|chef d'entreprise|patron de|detenteur|capital de [0-9]|etudiant)/;
const NATURES = ['carte','plan','bascule','revelation'];
const traites = (P.publishedTitles || []).concat(P.skippedTitles || []).map(toks).filter(s => s.size);
const now = new Date().toISOString();
const cand = o => { const title = String(o.angle||'').trim(), n0 = nrm(o.nature), nature = NATURES.includes(n0) ? n0 : 'plan'; return {
  title, url:'', source:'EVERGREEN', category: String(o.theme||'premium').trim(), nature, themeCode: String(o.theme_code||'').trim().toLowerCase(), fams: famOf(title),
  snippet: 'SUJET DE FOND (evergreen, cree de toutes pieces). Nature : '+nature+'. A juger sur le POTENTIEL DE CONVERSION, pas la fraicheur. Cible : '+String(o.cible||'(non precisee)')+'. Promesse : '+String(o.promesse||'(non precisee)')+'. Portee declaree : '+String(o.portee!=null?o.portee:'?')+'/5. '+String('auto_note' in o ? '' : (o.rationale||'')),
  feedDate: now, deep:false, evergreen:true }; };
const refus = (c, o) => {
  if ((o.portee!=null && Number(o.portee)<3) || NICHE.test(nrm(c.title+' '+String(o.cible||'')))) return 'cible de niche ou portee < 3';
  const t = toks(c.title); if (t.size && traites.some(s => sim(t,s))) return 'trop proche d\'un sujet deja passe par le Radar';
  if (c.themeCode && themes3.has(c.themeCode)) return 'theme '+c.themeCode+' deja servi (3 derniers premiums)';
  const f = c.fams.filter(x => fams3.has(x)); return f.length ? 'domaine '+f.join(', ')+' deja servi (3 derniers premiums)' : '';
};
const lire = resp => { try { let x=''; for (const b of ((resp && resp.content)||[])) if (b.type==='text') x += b.text; const a = x.indexOf('{'), z = x.lastIndexOf('}'); return a>=0 && z>a ? JSON.parse(x.slice(a,z+1)) : null; } catch (e) { return null; } };
const noter = (c, score, why) => { c.convScore = Math.max(0, Math.min(10, Math.round(Number(score)||0))); c.convWhy = String(why||'').replace(/^Contre-épreuve à l'aveugle : /,'').slice(0,400); return c; };
const conv = lire($json);
const convOk = !!(conv && (pool.length ? Array.isArray(conv.verdicts) && conv.verdicts.length : Array.isArray(conv.remplacements)));
const convRejects = []; let tous = [], repl = 0;
if (convOk) {
  const v = new Map(); for (const x of (conv.verdicts||[])) v.set(Number(x && x.n)-1, x);
  tous = pool.map((c,i) => noter(c, v.has(i) ? v.get(i).score : 0, v.has(i) ? v.get(i).raison : 'non jugé'));
  for (const o of (conv.remplacements||[])) {
    if (!o || !String(o.angle||'').trim()) continue;
    const c = noter(cand(o), o.score, o.rationale), why = refus(c, o);
    if (why) rejLog.push('« '+c.title+' » (Convertisseur) : '+why); else { tous.push(c); repl++; }
  }
  tous.sort((a,b) => b.convScore - a.convScore);
} else tous = pool.slice();
let garde = [];
for (const c of tous) if ((!convOk || c.convScore >= PLANCHER) && garde.length < NB && !garde.some(o => sim(toks(o.title), toks(c.title)))) garde.push(c);
if (!garde.length && tous.length) garde = [tous[0]];
for (const c of tous) if (!garde.includes(c)) { rejLog.push('« '+c.title+' » : '+(convOk ? c.convScore+'/10'+(c.convWhy ? ' — '+c.convWhy : '') : 'au-dela des '+NB+' sujets proposes')); if (convOk) convRejects.push({ t:c.title, s:c.convScore, why:c.convWhy }); }
const aucun = convOk && !tous.some(c => c.convScore >= SEUIL);
let alerte = false;
if (!garde.length || aucun) {
  try {
    const t = (garde.length ? '⚠️ Radar premium : le juge n\'a donné 7 ou plus à aucun sujet. Les moins mauvais sont proposés quand même, à toi de voir. Rien ne part sans ta validation.' : '⚠️ Radar premium : aucun sujet trouvé (appel au modèle en échec ?). Relance depuis le Writinglab : « Proposer d\'autres sujets ».') + '\n\nÉcartés :\n' + (rejLog.slice(0,15).join('\n') || '(aucun)');
    await this.helpers.httpRequest({ method:'POST', url:'https://api.telegram.org/bot'+cfg.POSTHUMAIN_TELEGRAM_TOKEN+'/sendMessage', body:{ chat_id: cfg.POSTHUMAIN_TELEGRAM_CHATID, text: t.slice(0,3900), disable_web_page_preview:true }, json:true }); alerte = true;
  } catch (e) {}
}
return [{ json: { candidates: garde.concat(dedup), evergreenCount: garde.length, evergreenRejected: rejLog.length, evergreenRetries: V.retries || 0, evergreenRejects: rejLog, evergreenAlert: alerte, evergreenHaikuRejects: hkRejects,
  convertisseurOk: convOk, convertisseurSeuil: SEUIL, convertisseurRejects: convRejects, convertisseurRemplacants: repl, convertisseurAucun: aucun,
  recentPremiums: last3.map(p => ({ t:p.t, th:p.th, fams:famOf(p.t+' '+p.a) })) } }];
