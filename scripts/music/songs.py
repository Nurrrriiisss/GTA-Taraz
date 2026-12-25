import sys; from synth import *
def drumroll(M,bar,start,cnt,fn,bus='snare',g=.6,div=1): 
    for i in range(cnt): M.put(bus,M.t(bar)+ (start+i*div)*M.b/4,fn(),g*(.5+.5*i/cnt))

def cruise(SONG='cruise'): # G-funk, F minor, 93 bpm
    M=Mix(93,44,swing=.22); K=kick(.4,140,50); S=snare(.22,200,.7); C=clap()
    ch=[['F3','Ab3','C4','Eb4','G4'],['F3','Ab3','C4','Eb4','G4'],['Db3','F3','Ab3','C4','Eb4'],['C3','E3','Bb3','Eb4','G4']]
    line=[[(0,'F1',2.6),(3,'F1',.8),(4,'F2',1),(6,'Eb2',1.6),(8,'F1',1.6),(10,'Ab1',1.7),(12,'Bb1',1.6),(14,'C2',1),(15,'Eb2',.9)],
          [(0,'F1',2.6),(3,'F1',.8),(5,'F2',.9),(6,'Eb2',1.6),(8,'C2',1.6),(10,'Bb1',1.7),(12,'Ab1',1.6),(14,'Eb1',1.8)],
          [(0,'Db2',2.6),(3,'Db2',.8),(4,'Ab1',1.6),(6,'Db2',1.6),(8,'Db1',1.6),(10,'F1',1.7),(12,'Ab1',1.6),(14,'Bb1',1.8)],
          [(0,'C2',2.6),(3,'C2',.8),(4,'G1',1.6),(6,'Bb1',1.6),(8,'C1',1.6),(10,'E1',1.7),(12,'G1',1.6),(14,'Bb1',.9),(15,'E1',.9)]]
    # whistle lead, 8 bar phrase (bar,step,len,note)
    A=[(0,0,6,'C6'),(0,6,2,'Bb5'),(0,8,4,'Ab5'),(0,12,4,'G5'),(1,0,3,'Ab5'),(1,3,3,'F5'),(1,6,8,'C6'),(2,0,4,'Eb6'),(2,4,2,'Db6'),(2,6,6,'C6'),(2,12,4,'Ab5'),(3,0,6,'Bb5'),(3,6,2,'Ab5'),(3,8,8,'G5'),
       (4,0,6,'C6'),(4,6,2,'Eb6'),(4,8,6,'F6'),(4,14,2,'Eb6'),(5,0,3,'C6'),(5,3,3,'Bb5'),(5,6,8,'Ab5'),(6,0,4,'Ab5'),(6,4,4,'C6'),(6,8,8,'Eb6'),(7,0,4,'E6'),(7,4,4,'Db6'),(7,8,8,'C6')]
    lead=[]
    secs={'lead':[8,16,32],'keys':range(4,44),'bass':[b for b in range(4,42)],'dr':[b for b in range(4,42) if not 24<=b<28]}
    for b0 in secs['lead']:
        for b,s,l,n in A: lead.append((M.t(b0+b,s),l*M.b/4*.96,m(n)))
    M.put('lead',0,glide(lead,'sine',.055,5.6,.007,M.n/SR,.03,.09),.34)
    low=[(M.t(24+b,s),l*M.b/4*.95,m(n)-12) for b,s,l,n in A[:14]]
    M.put('lead',0,glide(low,'saw',.05,5.2,.006,M.n/SR,.02,.08),.1)
    for b in range(44):
        c=ch[b%4]
        if b<4 or 24<=b<28 or b>=42:
            for i,n in enumerate(c): M.put('keys',M.t(b)+i*.018,ep(m(n),M.bar*.95,.7),.55,(i-2)*.22)
        else:
            for st,l,v in((0,3,.75),(3,2,.5),(6,3,.62),(10,2,.7),(14,1.4,.5)):
                for i,n in enumerate(c[1:]): M.put('keys',M.t(b,st)+i*.006,ep(m(n),l*M.b/4,v,.8),.5,(i-1.5)*.3)
        if b>=12: M.put('pad',M.t(b),supersaw([m(n)+12 for n in c[1:4]],M.bar*.9,1500,.25,.4),.1)
        if b in secs['bass']:
            for s,n,l in line[b%4]: M.put('bass',M.t(b,s),funkbass(m(n)+12,l*M.b/4*.92),.62)
        if b in secs['dr']:
            for s in((0,7,10) if b%2==0 else (0,3,10,11)): M.put('kick',M.t(b,s),K,.95)
            for s in(4,12): M.put('snare',M.t(b,s),S,.5); M.put('snare',M.t(b,s)+.006,C,.55)
            for s in range(16): M.put('hat',M.t(b,s),hat(.035 if s%4!=2 else .06),(.42,.2,.5,.22)[s%4]*(.9+.2*rng.random()),.25)
            for s in(4,12): M.put('hat',M.t(b,s),tamb(),.5,-.35)
            if b%8==7: drumroll(M,b,14,2,lambda:S,g=.5)
        elif b<4:
            for s in range(0,16,2): M.put('hat',M.t(b,s),hat(.04),.3,.25)
        if b in(4,16,28): M.put('hat',M.t(b),crash(),.5)
    M.put('fx',M.t(27),riser(M.bar),.25)
    M.fx('keys',lambda x:chorus(x,.002,.8,.4)); M.fx('keys',lambda x:reverb(x,1.2,.2)); M.fx('lead',lambda x:reverb(delay(x,M.b*.75,.35,.22),1.8,.22)); M.fx('pad',lambda x:reverb(x,2,.4)); M.fx('snare',lambda x:reverb(x,.7,.14))
    d=M.duck(.35,.09); return total(M,d,('bass','pad'),SONG)

def talas(SONG='talas'): # dark trap, C# minor, 140
    M=Mix(140,64); K=kick(.3,170,52,.025); S=snare(.2,210,.95,8000); C=clap(.3)
    roots=['C#2','A1','F#1','G#1']; ch=[['C#4','E4','G#4'],['A3','C#4','E4'],['F#3','A3','C#4'],['G#3','B#3' if 0 else 'C4','D#4']]
    mel=[(0,'G#5'),(3,'E5'),(6,'D#5'),(8,'C#5'),(11,'E5'),(14,'D#5'),(16,'C#5'),(19,'E5'),(22,'A5'),(24,'G#5'),(28,'E5'),(32,'F#5'),(35,'A5'),(38,'G#5'),(40,'F#5'),(43,'E5'),(46,'F#5'),(48,'D#5'),(51,'C5'),(54,'D#5'),(56,'G#5'),(60,'F#5')]
    mel2=[(0,'C#6'),(6,'B5'),(8,'G#5'),(16,'A5'),(22,'G#5'),(24,'E5'),(32,'F#5'),(38,'A5'),(40,'C#6'),(48,'C6'),(54,'D#6'),(56,'G#5')]
    for b in range(0,64,4):
        on=8<=b<28 or 36<=b<60; lift=b>=44
        for s,n in mel: M.put('bell',M.t(b,s),bell(m(n),1.5),.5 if on else .42,.3*np.sin(s))
        if 16<=b<28 or lift:
            for s,n in mel2: M.put('keys',M.t(b,s),pulsearp(m(n)-12,.3),.16,-.4)
        for i in range(4):
            M.put('pad',M.t(b+i),supersaw([m(n) for n in ch[i]],M.bar*.98,1100 if not lift else 1700,.3,.5,.14),.34)
            if on:
                r=m(roots[i]); nx=m(roots[(i+1)%4])
                M.put('bass',M.t(b+i),sub808(r,6*M.b/4),.8); M.put('bass',M.t(b+i,7),sub808(r,2.6*M.b/4),.7)
                M.put('bass',M.t(b+i,10),sub808(r+12 if i%2 else r+7,2.6*M.b/4,frm=r),.62)
                M.put('bass',M.t(b+i,13),sub808(nx if i%2 else r,2.8*M.b/4,frm=r+(12 if i==3 else 0)),.72)
                for s in((0,7,10) if i%2==0 else (0,3,10,13)): M.put('kick',M.t(b+i,s),K,.72)
                M.put('snare',M.t(b+i,8),S,.62); M.put('snare',M.t(b+i,8)+.004,C,.6)
                for s in range(0,16,2): M.put('hat',M.t(b+i,s),hat(.035,8500),.46 if s%4==0 else .32,.2)
                if i==1: [M.put('hat',M.t(b+i,12+k*.5),hat(.025,9000),.22+.03*k,.35) for k in range(8)]
                if i==3: [M.put('hat',M.t(b+i,4+k*2/3),hat(.028,8800),.2+.04*k,-.3) for k in range(6)]; [M.put('hat',M.t(b+i,14+k*.25),hat(.02,9500),.18+.03*k) for k in range(8)]
                if i%2==1: M.put('hat',M.t(b+i,6),ohat(.2),.3,-.3)
                if i==3: M.put('snare',M.t(b+i,14),rim(),.4,.4)
        if b in(8,36,44): M.put('hat',M.t(b),crash(2.8),.6)
    M.put('fx',M.t(6),riser(2*M.bar),.4); M.put('fx',M.t(34),riser(2*M.bar),.4)
    for b in(7,35): drumroll(M,b,8,8,lambda:S,g=.45)
    M.fx('bell',lambda x:reverb(delay(x,M.b*.75,.4,.3),2.8,.4)); M.fx('pad',lambda x:reverb(chorus(x),2.6,.35)); M.fx('snare',lambda x:reverb(x,1.1,.16)); M.fx('keys',lambda x:reverb(delay(x,M.b*.5),2,.3))
    d=M.duck(.5,.1); return total(M,d,('bass','pad'),SONG)

def steppe(SONG='steppe'): # dombra gallop + big drums, D minor pentatonic, 112
    M=Mix(112,52); K=kick(.45,130,48,.04); C=clap(); F=lambda f:tom(f,.45)
    D='D3'
    # two-string dombra: melody string over a ringing D/G drone. gallop 16ths: x.xx
    P1=['D4','D4','F4','G4','A4','G4','F4','D4'],['F4','F4','G4','A4','C5','A4','G4','F4'],['G4','G4','A4','C5','D5','C5','A4','G4'],['A4','G4','F4','G4','F4','E4','D4','D4']
    P2=['D5','D5','C5','D5','F5','D5','C5','A4'],['C5','C5','A4','C5','D5','C5','A4','G4'],['Bb4','Bb4','A4','Bb4','C5','Bb4','A4','G4'],['A4','G4','F4','E4','D4','E4','F4','D4']
    root=[['D2','D2','Bb1','A1'],['D2','F1','G1','A1']]
    def strum(b,P,g=1.,bus='dom'):
        for i,n in enumerate(P):
            for s,v in((0,1.),(1,.0),(2,0)) if 0 else ((0,1.),(.99,.48)):
                st=i*2+s; tt=M.t(b,st)+rng.normal(0,.0025); up=s>0
                M.put(bus,tt+(.006 if up else 0),dombra(m(n),.8,.62,v*g),.95,.12); M.put(bus,tt+(0 if up else .007),dombra(m('D3') if b%4<2 else m('A2')+ (5 if b%4==2 else 0),.9,.5,v*g*.75),.7,-.15)
    for b in range(52):
        sec=b//4; P=P1 if (b//8)%2==0 or b<8 else P2
        strum(b,P[b%4],.95 if b<48 else .8)
        r=root[(b//8)%2][b%4]
        on=8<=b<28 or 32<=b<50
        if b>=4 and not on:
            for s in(0,6,10): M.put('kick',M.t(b,s),F(82),.6)
            for s in(4,12): M.put('snare',M.t(b,s),C,.25)
        if on:
            for s in((0,3,6,10) if b%2==0 else (0,3,6,8,11)): M.put('kick',M.t(b,s),K,.9)
            for s in(4,12): M.put('snare',M.t(b,s),C,.7); M.put('snare',M.t(b,s),snare(.25,170,.6),.45)
            for s in range(16): M.put('hat',M.t(b,s),hat(.03),(.36,.14,.26,.2)[s%4],.3)
            for s in(2,6,10,14): M.put('hat',M.t(b,s),ohat(.11),.2,-.2)
            for s,l in((0,2.6),(3,2.6),(6,3.4),(10,2),(12,3.6)): M.put('bass',M.t(b,s),funkbass(m(r)+(12 if s==10 else 0),l*M.b/4*.9,7)+0,.75); M.put('bass',M.t(b,s),sub808(m(r),l*M.b/4*.9,dec=.3),.3)
            if b%8 in(3,7): [M.put('snare',M.t(b,12+k),F([150,130,105,85][k]),.55,(k-1.5)*.35) for k in range(4)]
        if 16<=b<28 or b>=36:
            c={'D2':['D4','F4','A4'],'Bb1':['Bb3','D4','F4'],'A1':['A3','C4','E4'],'F1':['F3','A3','C4'],'G1':['G3','Bb3','D4']}[r]
            M.put('pad',M.t(b),supersaw([m(n) for n in c],M.bar*.97,1900,.12,.35),.3)
        if b in(8,16,32,40): M.put('hat',M.t(b),crash(),.6)
    # kobyz-like bowed line in the second half
    kb=[(0,0,8,'A4'),(0,8,8,'D5'),(1,0,12,'C5'),(1,12,4,'A4'),(2,0,8,'Bb4'),(2,8,8,'D5'),(3,0,16,'A4'),(4,0,8,'D5'),(4,8,8,'F5'),(5,0,12,'E5'),(5,12,4,'C5'),(6,0,8,'D5'),(6,8,8,'Bb4'),(7,0,16,'A4')]
    ln=[(M.t(b0+b,s),l*M.b/4*.98,m(n)) for b0 in(20,36,44) for b,s,l,n in kb if b0+b<50 and not(b0==20 and b0+b>=28)]
    q=glide(ln,'saw',.07,5.8,.009,M.n/SR,.07,.12); M.put('lead',0,bp(q,300,3200,1),.24)
    M.put('fx',M.t(30),riser(2*M.bar),.4); M.put('fx',M.t(7),riser(M.bar),.35)
    M.fx('dom',lambda x:reverb(x,1.1,.16)); M.fx('lead',lambda x:reverb(delay(x,M.b*.5,.3,.2),2.4,.4)); M.fx('snare',lambda x:reverb(x,1.4,.22)); M.fx('pad',lambda x:reverb(x,2,.3))
    d=M.duck(.45,.1); return total(M,d,('bass','pad'),SONG)

def winter(SONG='winter'): # lo-fi hip-hop, C major, 78
    M=Mix(78,36,swing=.3); K=kick(.32,110,52,.03,.1,1.2); S=lp(snare(.18,185,.6,4500),5200)
    ch=[['D3','F3','A3','C4','E4'],['G2','F3','A3','B3','E4'],['C3','E3','G3','B3','D4'],['A2','G3','C#4','F4','Bb3']]
    bs=[('D2','A1'),('G1','D2'),('C2','G1'),('A1','E2')]
    mel=[[(4,2,'A5'),(6,2,'G5'),(8,5,'E5'),(14,2,'D5')],[(0,3,'E5'),(4,2,'F5'),(6,6,'D5')],[(4,2,'B4'),(6,2,'D5'),(8,3,'E5'),(12,4,'G5')],[(0,6,'E5'),(8,2,'F5'),(10,2,'E5'),(12,4,'C#5')],
         [(2,2,'A5'),(4,2,'C6'),(6,6,'A5'),(14,2,'G5')],[(0,5,'E5'),(6,2,'D5'),(8,6,'B4')],[(4,2,'G5'),(6,2,'E5'),(8,4,'D5'),(12,2,'E5'),(14,2,'G5')],[(0,8,'A5'),(10,2,'Bb5'),(12,4,'G5')]]
    for b in range(36):
        c=ch[b%4]; v=.62 if b<4 else .72
        for i,n in enumerate(c): M.put('keys',M.t(b)+.012*i+rng.normal(0,.003),ep(m(n),M.b*2.3,v),.62,(i-2)*.2)
        for i,n in enumerate(c[1:]): M.put('keys',M.t(b,9 if b%2 else 10)+.01*i,ep(m(n),M.b*1.4,.45),.55,(i-1.5)*.25)
        if b>=4 and b<34:
            a,e=bs[b%4]
            for s,n,l in((0,a,5),(6,a,1.6),(8,e,4),(14,a,1.6)): t=T(l*M.b/4+.08); f=hz(m(n)); x=(np.sin(2*np.pi*f*t)+.3*np.sin(4*np.pi*f*t)*np.exp(-t/.15))*np.exp(-t/.7); x[:120]*=np.linspace(0,1,120); x[-1500:]*=np.linspace(1,0,1500); M.put('bass',M.t(b,s),x,.55)
        if 4<=b<20 or 22<=b<34:
            for s in((0,7,10) if b%2==0 else (0,6,11)): M.put('kick',M.t(b,s)+.004,K,.8)
            for s in(4,12): M.put('snare',M.t(b,s)+.012,S,.62)
            for s in range(0,16,1 if b%4==3 else 2): M.put('hat',M.t(b,s)+rng.normal(0,.004),lp(hat(.035,6000),9000),(.3,.14,.22,.14)[s%4],.3)
            if b%4==1: M.put('snare',M.t(b,15),rim(),.25,-.4)
        if 8<=b<20 or 24<=b<34:
            for s,l,n in mel[b%8]: M.put('mel',M.t(b,s)+rng.normal(0,.004),dombra(m(n),1.5,.25),.42,-.2); M.put('mel',M.t(b,s),bell(m(n),1.2,2.,.7),.16,.25)
    n=M.n; cr=np.zeros((2,n)); idx=rng.integers(0,n-60,int(n/SR*9)); 
    for i in idx: cr[rng.integers(0,2),i:i+40]+=rng.normal(0,.5)*np.exp(-np.arange(40)/6)
    hiss=lp(hp(rng.standard_normal((2,n)),900),5200)*.006
    M.fx('keys',lambda x:reverb(chorus(lp(x,3400),.0035,.45,.6),1.5,.22)); M.fx('mel',lambda x:reverb(delay(x,M.b*.75,.3,.25,2400),2,.35))
    d=M.duck(.3,.12); y=total(M,d,('keys','bass'),SONG)
    # tape wow
    t=np.arange(n); w=(.0011*np.sin(2*np.pi*.55*t/SR)+.0004*np.sin(2*np.pi*3.1*t/SR))*SR; y=np.stack([np.interp(t-w-60,t,y[c]) for c in(0,1)])
    return lp(y,11000)+hp(cr,1200)*.07+hiss

def neon(SONG='neon'): # synthwave, A minor, 106
    M=Mix(106,48); K=kick(.4,150,49); 
    n_=T(.45); gate=np.where(n_<.24,1,np.exp(-(n_-.24)/.02)); SN=reverb(np.stack([np.pad(snare(.25,180,.9),(0,len(n_)-int(.25*SR)))]*2),1.6,.9)*gate
    prog=[('A1',['A3','C4','E4']),('F1',['F3','A3','C4']),('C2',['G3','C4','E4']),('G1',['G3','B3','D4'])]
    arp=[0,1,2,3,2,1,2,3,0,1,2,3,4,3,2,1]
    mel=[(0,0,6,'E5'),(0,6,2,'D5'),(0,8,4,'C5'),(0,12,4,'D5'),(1,0,6,'C5'),(1,6,2,'A4'),(1,8,8,'A4'),(2,0,6,'G5'),(2,6,2,'E5'),(2,8,4,'E5'),(2,12,4,'D5'),(3,0,12,'D5'),(3,12,4,'B4'),
         (4,0,6,'E5'),(4,6,2,'G5'),(4,8,8,'A5'),(5,0,4,'G5'),(5,4,4,'F5'),(5,8,8,'C5'),(6,0,6,'E5'),(6,6,2,'D5'),(6,8,8,'G5'),(7,0,8,'F5'),(7,8,8,'D5')]
    for b in range(48):
        r,c=prog[b%4]; tones=[m(x)+12 for x in c]+[m(c[0])+24,m(c[1])+24]
        op=min(1,b/8) if b<8 else 1
        for s in range(16): M.put('arp',M.t(b,s),pulsearp(tones[arp[s]],.13),(.2+.12*(s%4==0))*(.4+.6*op),.55*np.sin(s*1.3))
        if b>=4: M.put('pad',M.t(b),supersaw([m(x) for x in c]+[m(c[0])-12],M.bar*.97,1500+900*(b%16>=8),.15,.35),.42)
        if 8<=b<46:
            for s in range(0,16,2): M.put('bass',M.t(b,s),funkbass(m(r)+(12 if s in(6,14) else 0),1.55*M.b/4,6),.6)
        if 8<=b<24 or 28<=b<46:
            for s in(0,4,8,12) if b>=28 else (0,8,10): M.put('kick',M.t(b,s),K,.85)
            for s in(4,12): M.put('snare',M.t(b,s),SN,.42)
            for s in range(0,16): M.put('hat',M.t(b,s),hat(.03),(.26,.12,.34,.12)[s%4],.2)
            if b%8==7: [M.put('snare',M.t(b,8+k),tom([190,160,130,100,190,150,120,90][k],.4),.5,(k%4-1.5)*.4) for k in range(8)]
        if b in(8,16,28,36): M.put('hat',M.t(b),crash(2.6),.6)
    ln=[(M.t(b0+b,s),l*M.b/4*.96,m(n)) for b0 in(16,28,36) for b,s,l,n in mel]
    a=glide(ln,'saw',.03,5.5,.006,M.n/SR,.015,.09); M.put('lead',0,lp(a,3600),.17,.12); M.put('lead',0,lp(glide([(t,d,n+.08) for t,d,n in ln],'square',.03,5.5,.006,M.n/SR,.015,.09),2600),.11,-.15)
    M.put('fx',M.t(26),riser(2*M.bar),.4); M.put('fx',M.t(6),riser(2*M.bar),.3)
    M.fx('arp',lambda x:reverb(delay(x,M.b*.75,.35,.3),1.6,.2)); M.fx('pad',lambda x:reverb(chorus(x),2.2,.3)); M.fx('lead',lambda x:reverb(delay(chorus(x),M.b*.75,.38,.3),2.4,.32))
    d=M.duck(.55,.13); return total(M,d,('bass','pad','arp'),SONG)

def drift(SONG='drift'): # phonk, F# minor, 134
    M=Mix(134,60); K=kick(.32,190,54,.022,.5,2.6); C=clap(.3); S=snare(.2,205,.9)
    R1=[(0,'F#5'),(2,'F#5'),(3,'A5'),(5,'F#5'),(6,'E5'),(8,'F#5'),(10,'C#6'),(11,'B5'),(13,'A5'),(14,'G5')]
    R2=[(0,'F#5'),(2,'F#5'),(3,'A5'),(5,'B5'),(6,'C#6'),(8,'E6'),(10,'C#6'),(11,'B5'),(13,'A5'),(14,'E5')]
    R3=[(0,'D6'),(2,'D6'),(3,'C#6'),(5,'B5'),(6,'A5'),(8,'B5'),(10,'A5'),(11,'G5'),(13,'F#5'),(14,'E5')]
    R4=[(0,'F#5'),(3,'G5'),(6,'F#5'),(8,'E5'),(11,'F#5'),(12,'A5'),(14,'C#6')]
    seqA=[R1,R2,R1,R4]; seqB=[R3,R2,R3,R4]; roots=['F#1','F#1','D1','E1']
    for b in range(60):
        seq=seqB if (24<=b<32 or 48<=b<56) else seqA
        on=8<=b<32 or 36<=b<58
        for s,n in seq[b%4]:
            M.put('cow',M.t(b,s),cowbell(m(n),.34),.62 if on else .5,.12*np.sin(s*2.))
            if b>=16 and on: M.put('cow',M.t(b,s),cowbell(m(n)-12,.3),.3,-.2)
        M.put('pad',M.t(b),supersaw([m(roots[b%4])+24,m(roots[b%4])+31],M.bar*.98,700 if on else 1000,.2,.3,.16),.4)
        if on:
            r=m(roots[b%4])
            for s,o,l in((0,0,3),(3,0,2.6),(6,0,3.4),(10,12,1.8),(12,0,1.8),(14,0,1.8)): M.put('bass',M.t(b,s),np.tanh(sub808(r+o+12,l*M.b/4,drive=4.5,dec=.5)*2.2),.52)
            for s in(0,4,8,12): M.put('kick',M.t(b,s),K,.85)
            for s in(3,11) if b%2 else (11,): M.put('kick',M.t(b,s),K,.55)
            for s in(4,12): M.put('snare',M.t(b,s),C,.7); M.put('snare',M.t(b,s),S,.4)
            for s in range(16): M.put('hat',M.t(b,s),hat(.026,8600),(.3,.16,.42,.2)[s%4],.25)
            for s in(2,6,10,14): M.put('hat',M.t(b,s),ohat(.12),.3,-.15)
            if b%4==3: [M.put('hat',M.t(b,12+k*.5),hat(.02,9500),.2+.03*k) for k in range(8)]
        if b in(8,24,36,48): M.put('hat',M.t(b),crash(2.4),.65)
        if b in(7,35): drumroll(M,b,0,16,lambda:S,g=.42)
    M.put('fx',M.t(6),riser(2*M.bar),.4); M.put('fx',M.t(33),riser(3*M.bar),.45)
    M.fx('cow',lambda x:reverb(delay(np.tanh(x*1.5)*.75,M.b*.5,.25,.16,4200),1.3,.2)); M.fx('pad',lambda x:reverb(x,2.4,.4)); M.fx('snare',lambda x:reverb(x,.9,.14))
    d=M.duck(.6,.11); return np.tanh(total(M,d,('bass','pad','cow'),SONG)*.9)

if __name__=='__main__':
    import time
    for f in sys.argv[1:]:
        t=time.time(); x=master(globals()[f]()); save(f+'.wav',x); print(f,x.shape[1]/SR,'s in',round(time.time()-t))
