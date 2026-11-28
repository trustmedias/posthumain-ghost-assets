from PIL import Image, ImageDraw
W,H=30,30
m=Image.new('L',(W,H),0); d=ImageDraw.Draw(m)
# cône mou qui retombe vers la droite (pixels nets : dessin sans anticrénelage à petite échelle)
cone=[(3,17),(5,10),(9,5),(14,3),(19,4),(23,7),(26,12),(27,18),(26,21),(24,21),(23,16),(21,14),(18,15),(12,15),(8,17)]
d.polygon(cone,fill=1)
brim=Image.new('L',(W,H),0); db=ImageDraw.Draw(brim); db.rounded_rectangle((1,15,18,20),radius=2,fill=1)
pom=Image.new('L',(W,H),0); dp=ImageDraw.Draw(pom); dp.ellipse((22,20,28,26),fill=1)
img=Image.new('RGBA',(W,H),(0,0,0,0)); px=img.load()
M,B,P=m.load(),brim.load(),pom.load()
RED=(214,24,40,255); RED2=(150,12,28,255); RED3=(240,70,70,255)
WH=(245,245,240,255); WH2=(190,200,195,255); OUT=(6,28,14,255)
for y in range(H):
  for x in range(W):
    if B[x,y] or P[x,y]:
      shade = (y>=19) if B[x,y] else (x>=26 or y>=25)
      px[x,y]=WH2 if shade else WH
    elif M[x,y]:
      if x+y>36 or (x>20 and y>12): px[x,y]=RED2
      elif x<9 and y<14 or (x+y<16): px[x,y]=RED3
      else: px[x,y]=RED
# contour sombre (look 8 bits)
src=img.copy(); s=src.load()
for y in range(H):
  for x in range(W):
    if s[x,y][3]==0 and any(0<=x+dx<W and 0<=y+dy<H and s[x+dx,y+dy][3] for dx,dy in((1,0),(-1,0),(0,1),(0,-1))):
      px[x,y]=OUT
# pluie « Matrix » : quelques colonnes de pixels verts sombres qui tombent du pompon et du bord
rain=[(4,22,4),(9,22,3),(14,22,5),(25,28,2),(20,23,3)]
for x,y0,n in rain:
  for i in range(n):
    y=y0+i*2
    if y<H and px[x,y][3]==0:
      a=230-i*45
      px[x,y]=(4,60,28,max(a,60))
img.save('hat-small.png')
S=4
big=img.resize((W*S,H*S),Image.NEAREST); b=big.load()
# fines lignes de trame entre les pixels (écran)
for y in range(H*S):
  for x in range(W*S):
    r,g,bb,a=b[x,y]
    if a and (x%S==S-1 or y%S==S-1):
      b[x,y]=(int(r*.78),int(g*.78),int(bb*.78),a)
big=big.crop(big.getbbox())
big.save('bonnet-noel.png'); print(big.size)
# aperçu sur le vert du bandeau
bg=Image.new('RGBA',(big.width+40,big.height+40),(0,241,112,255)); bg.alpha_composite(big,(20,20)); bg.resize((bg.width*2,bg.height*2),Image.NEAREST).save('apercu.png')
