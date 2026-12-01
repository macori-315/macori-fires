# Synthetic business-card benchmark: writes flat{i}.jpg, photo{i}.jpg (rotated, blurred, glare, coloured table) and meta.json.
# Needs Pillow + numpy + the Liberation/DejaVu fonts. Usage: python3 gen_cards.py   (run it in an empty scratch folder)
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np, random, json
random.seed(23); np.random.seed(23)
FD='/usr/share/fonts/truetype/'
FONTS={'lib':(FD+'liberation/LiberationSans-Regular.ttf',FD+'liberation/LiberationSans-Bold.ttf'),
       'dej':(FD+'dejavu/DejaVuSans.ttf',FD+'dejavu/DejaVuSans-Bold.ttf'),
       'ser':(FD+'liberation/LiberationSerif-Regular.ttf',FD+'liberation/LiberationSerif-Bold.ttf'),
       'dser':(FD+'dejavu/DejaVuSerif.ttf',FD+'dejavu/DejaVuSerif-Bold.ttf')}
THEMES=[((255,255,255),(35,35,35),(200,30,50)),((50,62,70),(255,255,255),(234,0,41)),((245,245,238),(30,30,30),(0,90,160)),
        ((20,40,80),(255,255,255),(255,190,40)),((236,240,236),(25,60,35),(30,120,60)),((255,255,255),(60,60,60),(120,120,120)),((28,28,28),(240,240,240),(220,60,60))]
C=[
 dict(name='Carlos Ruiz de la Fuente',title='Director de Operaciones',company='Aerobomberos Levante, S.A.',slogan='',phones=[('Tel.','+34 96 123 45 67','o'),('Móvil','629 123 456','m')],email='cruiz@aerobomberos.es',web='www.aerobomberos.es',addr=['C/ Colón 25, 3º','46004 Valencia']),
 dict(name='Bernd Schröder',title='Geschäftsführer',company='Heli Bavaria Luftrettung GmbH',slogan='',phones=[('T','+49 89 99887766','o'),('M','+49 172 9988776','m')],email='b.schroeder@helibavaria.de',web='www.helibavaria.de',addr=['Am Flughafen 1','85356 München']),
 dict(name='Hanna Virtanen',title='Toimitusjohtaja',company='Nordic Rescue Oy',slogan='Rescue from above',phones=[('Puh.','+358 40 123 4567','m')],email='hanna.virtanen@nordicrescue.fi',web='www.nordicrescue.fi',addr=['Lentokentäntie 2','01530 Vantaa']),
 dict(name='Pierre-Yves Martin',title='Chef de Base',company='Sécurité Civile',slogan='',phones=[('Tél.','+33 4 91 00 11 22','o'),('Port.','+33 6 11 22 33 44','m')],email='py.martin@interieur.gouv.fr',web='',addr=['Base d\'hélicoptères de Nîmes','30000 Nîmes']),
 dict(name='Joanna Kowalczyk',title='Head of Procurement',company='Polish Rotors Sp. z o.o.',slogan='',phones=[('Tel.','+48 22 765 43 21','o'),('Kom.','+48 502 111 222','m')],email='j.kowalczyk@polishrotors.pl',web='www.polishrotors.pl',addr=['ul. Marszałkowska 10','00-590 Warszawa']),
 dict(name='Michael Thompson',title='Aviation Operations Manager',company='US Forest Service',slogan='Caring for the land',phones=[('Office','+1 208 555 0199','o'),('Cell','+1 208 555 0143','m')],email='michael.thompson@usda.gov',web='www.fs.usda.gov',addr=['3833 S Development Ave','Boise, ID 83705']),
 dict(name='Alessandro Bianchi',title='Responsabile Acquisti',company='Elifriulia S.p.A.',slogan='',phones=[('Tel.','+39 0432 123456','o'),('Cell.','+39 348 123 4567','m')],email='a.bianchi@elifriulia.it',web='www.elifriulia.it',addr=['Via Aeroporto 2','33050 Ronchi dei Legionari (GO)']),
 dict(name='Marta Oliveira',title='Gestora de Frota',company='Helisul Aviação, Lda',slogan='',phones=[('Tlm','+351 93 456 78 90','m')],email='marta.oliveira@helisul.pt',web='www.helisul.pt',addr=['Aeródromo Municipal de Évora','7000-000 Évora']),
 dict(name='Jan de Vries',title='Technical Director',company='Heli Holland B.V.',slogan='',phones=[('T','+31 53 123 4567','o'),('M','+31 6 2345 6789','m')],email='jan.devries@heliholland.nl',web='www.heliholland.nl',addr=['Vliegveld Twente 12','7524 PT Enschede']),
 dict(name='Karolina Nowak',title='Pilot',company='Aerofire',slogan='',phones=[('Mob.','+48 600 700 800','m')],email='karolina@aerofire.pl',web='',addr=[]),
 dict(name='Sven Johansson',title='Chief Executive Officer',company='Arctic Air Services AB',slogan='Operating above the circle',phones=[('Tel','+46 980 123 45','o'),('Mob','+46 70 987 65 43','m')],email='sven.johansson@arcticair.se',web='www.arcticair.se',addr=['Kiruna Airport','981 93 Kiruna']),
 dict(name='Maria Papadaki',title='Procurement Specialist',company='Aegean Heli Services',slogan='',phones=[('T','+30 2810 123456','o'),('M','+30 698 765 4321','m')],email='m.papadaki@aegeanheli.gr',web='www.aegeanheli.gr',addr=['Heraklion Airport']),
 dict(name='Tomás Herrera',title='Supervisor de Mantenimiento',company='Servicios Aéreos del Pacífico',slogan='',phones=[('Cel.','+56 9 8765 4321','m'),('Tel.','+56 2 2345 6789','o')],email='therrera@sapacifico.cl',web='www.sapacifico.cl',addr=['Aeródromo Tobalaba','Santiago de Chile']),
 dict(name='Fiona McGregor',title='Head of Business Development',company='Highland Helicopters Ltd',slogan='',phones=[('M','+44 7700 900777','m'),('T','+44 1463 123456','o')],email='fiona.mcgregor@highlandheli.co.uk',web='www.highlandheli.co.uk',addr=['Inverness Airport','Inverness IV2 7JB']),
 dict(name='Dr. Ing. Wolfgang Becker',title='Leiter Technik',company='Flugwerft Süd GmbH',slogan='',phones=[('Tel.','+49 8161 123456','o'),('Mobil','+49 160 1234567','m')],email='w.becker@flugwerft-sued.de',web='www.flugwerft-sued.de',addr=['Flugplatz 7','85356 Freising']),
 dict(name='Yusuf Demir',title='Sales Director',company='Anatolia Aviation',slogan='',phones=[('M','+90 532 123 45 67','m')],email='yusuf.demir@anatoliaaviation.com.tr',web='www.anatoliaaviation.com.tr',addr=['Esenboğa Airport, Ankara']),
 dict(name='Ioana Popescu',title='Operations Manager',company='Carpathian Air Rescue',slogan='',phones=[('Tel','+40 21 123 45 67','o'),('Mob','+40 722 123 456','m')],email='ioana.popescu@carpathianrescue.ro',web='www.carpathianrescue.ro',addr=['Aeroportul Băneasa','București']),
 dict(name='Lars-Erik Nilsson',title='Brandchef',company='Räddningstjänsten Syd',slogan='',phones=[('Tel','+46 40 123 456','o'),('Mob','+46 73 123 45 67','m')],email='lars-erik.nilsson@rsyd.se',web='www.rsyd.se',addr=['Box 1234','212 20 Malmö']),
 dict(name='Lucía Fernández',title='Directora Comercial',company='Helicópteros Sanitarios, S.L.',slogan='',phones=[('Móvil','+34 678 901 234','m'),('Tel.','+34 91 765 43 21','o')],email='lucia.fernandez@helisan.es',web='www.helisan.es',addr=['Av. de América 32','28028 Madrid']),
 dict(name='Andrei Ionescu',title='Safety & Quality Manager',company='Danube Heli',slogan='',phones=[('M','+40 744 555 666','m')],email='andrei.ionescu@danubeheli.ro',web='www.danubeheli.ro',addr=[]),
 dict(name='Benoît Lemaire',title='Responsable Maintenance',company='Alpes Hélicoptères SARL',slogan='',phones=[('T.','+33 4 79 12 34 56','o'),('M.','+33 6 70 12 34 56','m')],email='b.lemaire@alpes-helico.fr',web='www.alpes-helico.fr',addr=['Aérodrome de Chambéry','73420 Voglans']),
 dict(name='Gareth Evans',title='Senior Pilot',company='Cambrian Air',slogan='',phones=[('Mob','+44 7811 223344','m')],email='gareth.evans@cambrianair.co.uk',web='www.cambrianair.co.uk',addr=['Cardiff Airport','Rhoose CF62 3BD']),
 dict(name='Pavel Novotný',title='Vedoucí provozu',company='Letecká záchranná služba',slogan='',phones=[('Tel.','+420 224 123 456','o'),('Mob.','+420 602 123 456','m')],email='pavel.novotny@lzs.cz',web='www.lzs.cz',addr=['Letiště Václava Havla','160 08 Praha']),
 dict(name='Rui Santos',title='Piloto-Chefe',company='Aero Algarve',slogan='',phones=[('Tlm','+351 91 234 56 78','m'),('Tel','+351 289 123 456','o')],email='rui.santos@aeroalgarve.pt',web='www.aeroalgarve.pt',addr=['Aeródromo de Portimão','8500-000 Portimão']),
]
def F(kind,sz,b=False):
    fn=FONTS[kind][1 if b else 0]; return ImageFont.truetype(fn,sz)
def wrap_lines(t): return t.split('\n')
def card(c,layout,theme,font,upper,W=1050,H=600):
    bg,fg,acc=theme; im=Image.new('RGB',(W,H),bg); g=ImageDraw.Draw(im)
    nm=c['name'].upper() if upper else c['name']
    ph=[(l+' '+n if l else n) for l,n,k in c['phones']]
    ct=ph+[c['email']]+([c['web']] if c['web'] else [])+c['addr']
    def txt(x,y,t,sz,b=False,col=fg,anchor='la'):
        g.text((x,y),t,font=F(font,sz,b),fill=col,anchor=anchor); return y+int(sz*1.25)
    if layout=='A':
        g.rectangle([0,0,16,H],fill=acc)
        y=txt(60,56,nm,52,True); 
        for tl in wrap_lines(c['title']): y=txt(60,y,tl,28,False,acc)
        y+=12; y=txt(60,y,c['company'],38,True)
        if c['slogan']: y=txt(60,y-4,c['slogan'],22,False,fg)
        y=max(y+16,340)
        for l in ct: y=txt(60,y,l,25)
    elif layout=='B':
        g.ellipse([800,40,980,220],fill=acc)
        txt(60,50,c['company'].upper(),32,True)
        if c['slogan']: txt(60,95,c['slogan'],20)
        y=txt(60,300,nm,46,True)
        for tl in wrap_lines(c['title']): y=txt(60,y,tl,26,False,(190,190,190) if bg[0]<128 else (90,90,90))
        y=max(y+14,430)
        # two-column contacts
        half=(len(ct)+1)//2
        for i,l in enumerate(ct[:half]): txt(60,y+i*34,l,22)
        for i,l in enumerate(ct[half:]): txt(520,y+i*34,l,22)
    elif layout=='C':
        y=txt(60,44,c['company'],44,True,acc)
        g.line([60,y+6,990,y+6],fill=acc,width=3)
        if c['slogan']: txt(60,y+12,c['slogan'],20,False,fg)
        y=y+66; y=txt(60,y,nm,42,True)
        for tl in wrap_lines(c['title']): y=txt(60,y,tl,24)
        y=max(y+20,330); col2=[l for l in ct if l in ph]; col1=[l for l in ct if l not in ph]
        yy=y
        for l in col1: yy=txt(60,yy,l,23)
        yy=y
        for l in col2: yy=txt(620,yy,l,23)
    elif layout=='E':
        def cen(t,y,sz,b=False,col=fg):
            w=g.textlength(t,font=F(font,sz,b)); g.text(((W-w)/2,y),t,font=F(font,sz,b),fill=col); return y+int(sz*1.3)
        y=cen(c['company'],50,44,True,acc)
        if c['slogan']: y=cen(c['slogan'],y-6,20)
        y=cen(nm,max(y+50,190),50,True)
        for tl in wrap_lines(c['title']): y=cen(tl,y,26)
        y=max(y+24,370)
        for l in ct: y=cen(l,y,24)
    elif layout=='F':  # name biggest, company small at bottom-left with bar
        y=txt(60,70,nm,60,True)
        for tl in wrap_lines(c['title']): y=txt(60,y,tl,28,False,acc)
        g.rectangle([60,y+20,160,y+26],fill=acc)
        y=y+50
        for l in ct: y=txt(60,y,l,24)
        g.rectangle([0,H-90,W,H],fill=acc)
        g.text((60,H-65),c['company'],font=F(font,34,True),fill=bg)
    elif layout=='G':  # label initials column
        g.rectangle([0,0,W,150],fill=acc)
        g.text((60,45),c['company'],font=F(font,44,True),fill=bg if sum(acc)>400 else (255,255,255))
        y=txt(60,190,nm,46,True)
        for tl in wrap_lines(c['title']): y=txt(60,y,tl,26)
        y=max(y+24,360)
        for l,n,k in c['phones']:
            g.text((60,y),'T' if k=='o' else ('M' if k=='m' else 'F'),font=F(font,24,True),fill=acc); txt(110,y,n,24); y+=36
        g.text((60,y),'E',font=F(font,24,True),fill=acc); txt(110,y,c['email'],24); y+=36
        
        if c['web']:
            g.text((60,y),'W',font=F(font,24,True),fill=acc); txt(110,y,c['web'],24); y+=36
        for l in c['addr']: txt(110,y,l,22); y+=32
    return im
def photo(im,i):
    W,H=2400,1800
    base=np.array([random.randint(60,180) for _ in range(3)],np.float32)
    yy,xx=np.mgrid[:H,:W].astype(np.float32)
    grad=1+0.25*((xx/W)-0.5)+0.18*((yy/H)-0.5)
    bg=(base[None,None,:]*grad[...,None]+np.random.normal(0,6,(H,W,1))).clip(0,255).astype(np.uint8)
    B=Image.fromarray(bg)
    scale=random.uniform(0.55,0.75)
    c=im.resize((int(W*scale),int(W*scale*im.height/im.width))).convert('RGBA')
    # gloss highlight
    if random.random()<0.5:
        hl=Image.new('RGBA',c.size,(255,255,255,0)); d=ImageDraw.Draw(hl); x0=random.randint(0,c.width//2); d.polygon([(x0,0),(x0+c.width//3,0),(x0+c.width//3-120,c.height),(x0-120,c.height)],fill=(255,255,255,55)); hl=hl.filter(ImageFilter.GaussianBlur(40)); c.alpha_composite(hl)
    sh=Image.new('RGBA',(c.width+60,c.height+60),(0,0,0,0)); ImageDraw.Draw(sh).rectangle([25,35,c.width+35,c.height+40],fill=(0,0,0,100)); sh=sh.filter(ImageFilter.GaussianBlur(16))
    lay=Image.new('RGBA',(c.width+60,c.height+60),(0,0,0,0)); lay.alpha_composite(sh); lay.alpha_composite(c,(15,15))
    ang=random.uniform(-6,6); lay=lay.rotate(ang,expand=True,resample=Image.BICUBIC)
    B.paste(lay,((W-lay.width)//2+random.randint(-60,60),(H-lay.height)//2+random.randint(-40,40)),lay)
    B=B.filter(ImageFilter.GaussianBlur(random.uniform(0.8,1.8)))
    a=np.array(B).astype(np.float32)+np.random.normal(0,5,(H,W,3)); return Image.fromarray(a.clip(0,255).astype(np.uint8))
meta=[]
layouts='ABCEFG'
for i,c in enumerate(C):
    lay=layouts[(i+2)%6]; th=THEMES[(i*2+3)%len(THEMES)]; fo=['lib','dej','ser','dser'][i%4] if i%7 else 'lib'; up=(i%5==2)
    if lay in 'F' and th[0][0]<100: th=THEMES[0]
    im=card(c,lay,th,fo,up)
    im.resize((2100,1200)).save(f'flat{i}.jpg',quality=92)
    photo(im,i).save(f'photo{i}.jpg',quality=88)
    ok=[n for l,n,k in c['phones'] if k!='f']
    meta.append(dict(i=i,layout=lay,name=c['name'],title=' '.join(c['title'].split('\n')),company=c['company'],email=c['email'],phones=ok,mobile=[n for l,n,k in c['phones'] if k=='m']))
json.dump(meta,open('meta.json','w'),indent=1,ensure_ascii=False)  # ground truth for run_bench.js
print(len(C),'cards')
