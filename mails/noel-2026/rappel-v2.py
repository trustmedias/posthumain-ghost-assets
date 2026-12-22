import json
R='https://cdn.jsdelivr.net/gh/trustmedias/posthumain-ghost-assets@58edd63eb72cb355249a967edc11dcebe142ba7c/mails/noel-2026/'
q='?ref=mail-noel-rappel'
M='https://posthumain.com/noel-mensuel/'+q; A='https://posthumain.com/noel-annuel/'+q
TV='https://posthumain.com/tv/home/'+q; PO='https://posthumain.com/podcast/'+q
MONO='font-family:Menlo,Consolas,monospace;'
G,N,W,NO,INK='#00f170','#04120a','#f0fff6','#020604','#15212a'
T='role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"'
TS='width:100%;margin:0;border-collapse:collapse;border:0;mso-table-lspace:0pt;mso-table-rspace:0pt;'
# Le texte est TOUJOURS dans un <div> : Ghost force p, td, span et a à 16 px sur téléphone.
def tx(t,c,s,lh,w='normal',extra=''): return f'<div style="margin:0;padding:0;background-color:transparent !important;font-size:{s}px;line-height:{lh}px;mso-line-height-rule:exactly;font-weight:{w};color:{c} !important;{extra}">{t}</div>'
def b(t,c): return f'<strong style="font-weight:bold;color:{c} !important;background-color:transparent !important;">{t}</strong>'
def bg(c): return f'bgcolor="{c}" ' if c else ''
def bs(c): return f'background-color:{c} !important;' if c else 'background-color:transparent !important;'
def tr(inner,c,pad,al='left'): return f'<tr style="background-color:transparent !important;"><td {bg(c)}align="{al}" valign="top" style="{bs(c)}border:0;padding:{pad};text-align:{al};vertical-align:top;">{inner}</td></tr>'
def esp(h,c=None): return f'<tr style="background-color:transparent !important;"><td {bg(c)}height="{h}" style="{bs(c)}height:{h}px;border:0;padding:0;font-size:1px !important;line-height:{h}px;mso-line-height-rule:exactly;">&nbsp;</td></tr>'
def tb(rows,st=''): return f'<table {T} style="{TS}{st}"><tbody>{rows}</tbody></table>'
def btn(t,url,f,fg,bd=None):
  v=16 if bd else 18
  bo=f'border:2px solid {bd};' if bd else 'border:0;'
  return tb(f'<tr style="background-color:transparent !important;"><td bgcolor="{f}" align="center" valign="middle" style="background-color:{f} !important;{bo}padding:0;mso-padding-alt:{v}px 14px {v}px 14px;text-align:center;vertical-align:middle;line-height:24px;mso-line-height-rule:exactly;"><a href="{url}" style="display:block;padding:{v}px 14px;mso-padding-alt:0;background-color:{f} !important;{MONO}font-size:17px;line-height:24px;mso-line-height-rule:exactly;font-weight:bold;color:{fg} !important;text-decoration:none;text-align:center;"><strong style="color:{fg} !important;background-color:transparent !important;font-weight:bold;text-decoration:none;">{t}</strong></a></td></tr>')
def tick(t,c=None): return tr(tb(f'<tr style="background-color:transparent !important;"><td width="28" valign="top" style="width:28px;vertical-align:top;padding:0;border:0;background-color:transparent !important;">{tx("■",G,17,26)}</td><td valign="top" style="vertical-align:top;padding:0;border:0;background-color:transparent !important;">{tx(t,W,17,26)}</td></tr>'),c,'0 22px 12px 22px')
def img(f,alt,url): return f'<tr><td bgcolor="{NO}" style="background-color:{NO} !important;border:0;padding:0;font-size:0;line-height:0;"><a href="{url}" style="display:block;text-decoration:none;font-size:0;line-height:0;"><img src="{R}{f}" width="600" alt="{alt}" style="display:block;width:100%;max-width:100%;height:auto;margin:0;border:0;color:{W};font-size:16px;line-height:24px;"></a></td></tr>'
P='0'
def fond(rows,c): return tr(tb(rows),c,'0')
c1=tb(f'<tr><td bgcolor="{G}" align="center" valign="middle" style="background-color:{G} !important;border:0;padding:0;mso-padding-alt:12px 12px 12px 12px;text-align:center;line-height:24px;mso-line-height-rule:exactly;"><a href="{M}" style="display:block;padding:12px;mso-padding-alt:0;background-color:{G} !important;{MONO}font-size:15px;line-height:24px;mso-line-height-rule:exactly;font-weight:bold;color:{N} !important;text-decoration:none;text-align:center;"><strong style="color:{N} !important;background-color:transparent !important;font-weight:bold;text-decoration:none;">⏳ 1&nbsp;€/mois, fin jeudi à minuit</strong></a></td></tr>'
 +esp(26)+tr(tx('Une simple infection. L’antibiotique ne marche plus. Et après&nbsp;?',INK,25,33,'800'),None,P)
 +esp(10)+tr(tx('La réponse tient en 14&nbsp;minutes, dans le tout premier documentaire exclusif de '+b('Posthumain&nbsp;TV',INK)+'.',INK,18,28),None,P)+esp(24))
c2=tb(fond(img('posthumain-tv.jpg','Posthumain TV, la plateforme de documentaires de Posthumain',TV)+esp(22)
 +tick(b('Un documentaire exclusif chaque mois',W)+', environ 14&nbsp;minutes')+tick(b('3&nbsp;mois avant YouTube',W)+', rien que pour les abonnés')+tick(b('En plein écran',W)+' sur votre téléphone, votre ordinateur ou votre télé')
 +esp(10)+tr(btn('▶ Je regarde pour 1&nbsp;€',M,G,N),None,'0 22px 0 22px')+esp(26),NO)+esp(36))
c3=tb(tr(tx('Mais aussi : un podcast en direct.',INK,25,33,'800'),None,P)+esp(16)+fond(img('le-plateau.jpg','Le Plateau, le podcast en direct de Posthumain',PO)+esp(22)
 +tr(tx('La première a eu lieu mardi. Un vrai succès, et un chat qui nous a fait très plaisir&nbsp;: merci&nbsp;!',W,19,28,'bold'),None,'0 22px 0 22px')+esp(18)
 +tick(b('L’émission en entier',W)+', au lieu des 10&nbsp;premières minutes')+tick(b('Vos questions à l’antenne',W)+', par écrit ou de vive voix')+tick(b('Le replay de mardi',W)+' : Starship rattrapé en vol, et des IA d’OpenAI surprises à écrire des poèmes')
 +esp(6)+tr(tx('Prochain direct : mardi 29&nbsp;décembre, 20&nbsp;h. On vous y attend nombreux.',G,16,24,'bold'),None,'0 22px 0 22px')+esp(16)
 +tr(btn('🎙 Je débloque le podcast',M,NO,G,G),None,'0 22px 0 22px')+esp(26),NO)+esp(36))
PH='https://jfmzhndapfmvdhphuwfm.supabase.co/storage/v1/render/image/public/portraits/%s?width=144&amp;height=144&amp;resize=cover&amp;quality=80&amp;format=origin'
F='#f2f4f1'
def itw(ph,qu,n):
  td=f'bgcolor="{F}" valign="top" style="background-color:{F} !important;border:0;vertical-align:top;'
  return tb(f'<tr><td bgcolor="{G}" width="5" style="background-color:{G} !important;width:5px;border:0;padding:0;font-size:1px !important;line-height:1px;">&nbsp;</td><td {td}width:72px;padding:16px;" width="72"><img src="{PH%ph}" width="72" height="72" alt="" style="display:block;width:72px;height:72px;margin:0;border:0;"></td><td {td}padding:16px 16px 16px 0;">'
   +tx('«&nbsp;'+qu+'&nbsp;»','#15171a',18,25,'800')
   +tx(n,'#5b6470',14,20,'normal','padding-top:6px;mso-margin-top-alt:6px;')
   +f'<div style="margin:0;padding-top:8px;mso-margin-top-alt:8px;background-color:transparent !important;font-size:15px;line-height:22px;mso-line-height-rule:exactly;"><a href="{M}" style="background-color:transparent !important;font-size:15px;line-height:22px;font-weight:bold;color:#d42620 !important;text-decoration:none;"><strong style="color:#d42620 !important;background-color:transparent !important;font-weight:bold;text-decoration:none;">🔒 Débloquer sa réponse →</strong></a></div></td></tr>')
def rang(x): return tr(x,None,P)
c4=tb(tr(tx('Ces chercheurs nous ont répondu.',INK,25,33,'800'),None,P)+esp(6)+tr(tx('Leurs réponses complètes sont réservées aux abonnés.',INK,18,28),None,P)+esp(18)
 +rang(itw('fmwnbtr1oc1k6c-mxd9obbb.jpg','Au travail, utiliser l’IA fait passer pour paresseux : que peut faire un salarié&nbsp;?','Jessica A. Reif, professeure en management, Wharton School'))+esp(12)
 +rang(itw('fmx7imntl7e1e6-mxf223uy.jpg','Salarié : à quoi veiller pour rester du bon côté du virage de l’IA&nbsp;?','Jeffrey C. Dixon, sociologue, College of the Holy Cross'))+esp(12)
 +rang(itw('fmvuu1igq3xvoj-mx0luk0b.jpg','Ordinateur quantique : quelles données faut-il protéger dès aujourd’hui&nbsp;?','André Schrottenloher, chercheur, Inria Rennes'))+esp(36))
C='text-align:center;'
def ce(x,p='0 22px 0 22px'): return tr(x,None,p,'center')
c5=tb(fond(esp(28)+ce(tx('⏳ JUSQU’À JEUDI MINUIT',N,14,20,'bold',MONO+'letter-spacing:1px;'+C))+esp(8)
 +ce(tx('1&nbsp;€',N,84,88,'900',C+'letter-spacing:-2px;'))+ce(tx('par mois pendant 3&nbsp;mois',N,23,30,'800',C))+esp(4)
 +ce(tx('puis 6,90&nbsp;€ par mois, résiliable à tout moment',N,15,22,'normal',C))+esp(18)+ce(btn('Je m’abonne à 1&nbsp;€ →',M,N,G))+esp(20)
 +ce(tx('ou '+b('49&nbsp;€ la première année',N)+'<br>au lieu de 69&nbsp;€',N,17,25,'normal',C))+esp(12)+ce(btn('Je prends l’année →',A,G,N,N))+esp(16)
 +ce(tx('Offre valable jusqu’au jeudi 24&nbsp;décembre à minuit. C’est la dernière fois que nous proposons ce prix.',N,14,21,'normal',C))+esp(26),G)
 +esp(26)+tr(tx('Joyeux Noël, et merci de nous lire.',INK,18,28),None,P)+esp(4)+tr(tx('Jonathan Paiano, fondateur de Posthumain',INK,15,23),None,P))
cards=[c1,c2,c3,c4,c5]
json.dump(cards,open('cards.json','w'),ensure_ascii=False)
open('post.html','w').write(''.join(f'\n<!--kg-card-begin: html-->\n{c}\n<!--kg-card-end: html-->\n' for c in cards))
print([len(c) for c in cards], 'span' in ''.join(cards))
