/* Posthumain — /offrir/ : comportement de la landing cadeau.
   - Bloc d'offres 3 mois / 6 mois / 1 an (?pack=3|6|12 présélectionne, liens des encarts mail et web).
   - Barre des cadeaux à débloquer, carte cadeau en direct, atelier « carte à imprimer » (window.print, CSS @media print).
   - Bouton d'achat : ouvre la page cadeau native de Ghost (#/portal/gift) et clique la durée choisie dans l'iframe Portal
     (même origine). Repose sur les libellés de Portal : « 3 mois », « 6 mois », « 1 an » (relevés le 28/11/2026).
     Si Portal change ses libellés, la page cadeau s'ouvre quand même, sans présélection.
   - Prix = ceux que Ghost calcule depuis le tier Posthumain (6,90 €/mois, 69 €/an) : à mettre à jour ici ET dans
     offrir/page.html et offrir/encart.html si le prix du tier change. */
(function () {
  if (!document.getElementById('phg')) return;

  const root=document.getElementById('phg');
  const P={3:{lab:'3 mois',dur:'3 MOIS',price:'20,70 €',portal:'3 mois'},6:{lab:'6 mois',dur:'6 MOIS',price:'41,40 €',portal:'6 mois'},12:{lab:'1 an',dur:'1 AN',price:'69 €',portal:'1 an'}};
  let pack=12;
  const q=new URLSearchParams(location.search).get('pack');
  if(P[q])pack=+q;

  const setText=(sel,v)=>root.querySelectorAll(sel).forEach(e=>{e.textContent=v});
  function render(){
    root.querySelectorAll('.offer').forEach(o=>{const on=+o.dataset.m===pack;o.classList.toggle('on',on);o.querySelector('input').checked=on});
    root.querySelectorAll('.gift').forEach(g=>{const ok=pack>=+g.dataset.min;g.classList.toggle('ok',ok);g.querySelector('.ico').textContent=ok?'✓':'🔒'});
    const p=P[pack];
    root.querySelector('[data-buy]').textContent='Offrir '+p.lab+' · '+p.price;
    setText('[data-c=sticky]',p.lab+' · '+p.price);
    root.querySelector('[data-card=hero] [data-c=dur]').textContent=p.dur;
    const sel=document.getElementById('phg-dur'); if(sel)sel.value=String(pack);
    syncCard();
  }
  root.querySelectorAll('.offer input').forEach(i=>i.addEventListener('change',()=>{pack=+i.value;render()}));

  function syncCard(){
    const to=(document.getElementById('phg-to').value||'').trim()||'…';
    const from=(document.getElementById('phg-from').value||'').trim()||'…';
    const msg=(document.getElementById('phg-msg').value||'').trim();
    const d=P[document.getElementById('phg-dur').value]||P[12];
    setText('[data-c=to]',to);setText('[data-c=from]',from);
    const card=document.getElementById('phg-print');
    card.querySelector('[data-c=dur]').textContent=d.dur;
    const m=card.querySelector('[data-c=msg]');m.textContent=msg;m.style.display=msg?'':'none';
  }
  ['phg-to','phg-from','phg-msg'].forEach(id=>document.getElementById(id).addEventListener('input',syncCard));
  document.getElementById('phg-dur').addEventListener('change',e=>{pack=+e.target.value;render()});
  root.querySelector('[data-print]').addEventListener('click',()=>{try{window.print()}catch(e){}});

  /* Ouvre la page cadeau native de Ghost et présélectionne la durée */
  const onSite=/(^|\.)posthumain\.com$/.test(location.hostname);
  function openGift(btn){
    const label=P[pack].portal;
    if(!onSite){location.href='https://posthumain.com/offrir/?pack='+pack;return}
    btn.setAttribute('aria-busy','true');const old=btn.textContent;btn.textContent='Ouverture…';
    location.hash='#/portal/gift';
    let n=0;const t=setInterval(()=>{
      n++;
      try{
        const f=document.querySelector('iframe[title="portal-popup"]');
        const d=f&&f.contentDocument;
        const b=d&&[...d.querySelectorAll('button')].find(x=>x.textContent.trim()===label);
        if(b){b.click();done()}
      }catch(e){}
      if(n>40)done();
    },150);
    function done(){clearInterval(t);btn.removeAttribute('aria-busy');btn.textContent=old}
  }
  root.querySelector('[data-buy]').addEventListener('click',e=>openGift(e.currentTarget));

  /* Barre mobile : visible quand le bloc d'offres sort de l'écran */
  const sticky=document.getElementById('phg-sticky');
  const io=new IntersectionObserver(es=>es.forEach(en=>sticky.classList.toggle('show',!en.isIntersecting&&en.boundingClientRect.top<0)));
  io.observe(root.querySelector('[data-buy]'));
  root.querySelectorAll('[data-top]').forEach(a=>a.addEventListener('click',e=>{e.preventDefault();document.getElementById('phg-offres').scrollIntoView({behavior:'smooth'})}));

  render();

})();
