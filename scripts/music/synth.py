import numpy as np
from scipy.signal import butter, sosfilt, lfilter, fftconvolve
SR=44100
rng=np.random.default_rng(8)
def hz(n): return 440*2**((n-69)/12)
N={'C':0,'Db':1,'C#':1,'D':2,'Eb':3,'D#':3,'E':4,'F':5,'F#':6,'Gb':6,'G':7,'Ab':8,'G#':8,'A':9,'Bb':10,'A#':10,'B':11}
def m(s):
    k=s[:-1]; return 12*(int(s[-1])+1)+N[k]
def lp(x,f,o=2): return sosfilt(butter(o,min(f,SR*.47)/(SR/2),output='sos'),x,axis=-1)
def hp(x,f,o=2): return sosfilt(butter(o,f/(SR/2),'high',output='sos'),x,axis=-1)
def bp(x,a,b,o=2): return sosfilt(butter(o,[a/(SR/2),min(b,SR*.47)/(SR/2)],'band',output='sos'),x,axis=-1)
def T(d): return np.arange(int(d*SR))/SR
def adsr(d,a=.005,dc=.1,s=.7,r=.08):
    n=int((d+r)*SR); t=np.arange(n)/SR
    e=np.where(t<a,t/max(a,1e-5),s+(1-s)*np.exp(-(t-a)/max(dc,1e-4)))
    k=t>d; e[k]=e[k]*np.exp(-(t[k]-d)/(r/4)); 
    f=min(200,n); e[-f:]*=np.linspace(1,0,f); return e
def noise(d): return rng.standard_normal(int(d*SR))
def saw(ph): # band-limited-ish via polyblep skipped: use additive table
    return 2*(ph%1)-1
def blsaw(f,n,phase=0.,maxh=60,roll=0.,decay=0.):
    t=np.arange(n)/SR; out=np.zeros(n); H=int(min(maxh,16000/f))
    for k in range(1,H+1):
        a=(1/k)*np.exp(-roll*k)
        out+=a*np.sin(2*np.pi*(k*f*t+phase*k))*(np.exp(-decay*k*t) if decay else 1)
    return out*.6
# ---------- drums
def kick(d=.42,f0=150,f1=47,sweep=.035,click=.35,drive=1.6):
    t=T(d); f=f1+(f0-f1)*np.exp(-t/sweep); ph=2*np.pi*np.cumsum(f)/SR
    x=np.sin(ph)*np.exp(-t/(d*.36)); x[:int(.004*SR)]*=np.linspace(0,1,int(.004*SR))
    c=hp(noise(.012),1800)*np.exp(-T(.012)/.003)*click; x[:len(c)]+=c
    x=np.tanh(x*drive)/np.tanh(drive); x[-300:]*=np.linspace(1,0,300); return x
def snare(d=.24,tone=190,snap=.75,bright=6500):
    t=T(d); b=(np.sin(2*np.pi*tone*t+1.5*np.exp(-t/.01))+.5*np.sin(2*np.pi*tone*1.6*t))*np.exp(-t/.05)
    s=bp(noise(d),900,bright)*np.exp(-t/(d*.32)); x=.6*b+snap*s; x[-200:]*=np.linspace(1,0,200); return np.tanh(x*1.3)*.75
def clap(d=.26,lo=900,hi=5200):
    t=T(d); e=np.zeros_like(t)
    for o,g in((0,.8),(.011,.9),(.022,1.)): e+=g*np.where(t>=o,np.exp(-(t-o)/.006),0)
    e+=.75*np.where(t>=.026,np.exp(-(t-.026)/.06),0); x=bp(noise(d),lo,hi)*e; x[-200:]*=np.linspace(1,0,200); return x*.75
def hat(d=.05,f=7800): 
    t=T(d+.02); x=hp(noise(d+.02),f,3)*np.exp(-t/(d*.4)); x[-100:]*=np.linspace(1,0,100); return x*.5
def ohat(d=.24,f=7000): return hat(d,f)
def rim():
    t=T(.06); return (np.sin(2*np.pi*1750*t)+.6*np.sin(2*np.pi*820*t))*np.exp(-t/.009)*.6
def tom(f=110,d=.35):
    t=T(d); ph=2*np.pi*np.cumsum(f*(1+.6*np.exp(-t/.03)))/SR; x=np.sin(ph)*np.exp(-t/(d*.3))+.12*lp(noise(d),900)*np.exp(-t/.02); x[-200:]*=np.linspace(1,0,200); return x
def tamb(d=.09):
    t=T(d); x=(bp(noise(d),6000,13000)+.15*sum(np.sin(2*np.pi*f*t) for f in(6200,7450,8810)))*np.exp(-t/.025); return x*.4
def crash(d=2.2):
    t=T(d); x=hp(noise(d),4200)*np.exp(-t/.55); x[-2000:]*=np.linspace(1,0,2000); return x*.35
def riser(d):
    n=int(d*SR); x=noise(d); out=np.zeros(n); B=2048
    for i in range(0,n,B):
        k=i/n; seg=x[max(0,i-B):i+B]; y=bp(seg,300+3500*k**2,1200+9000*k**2); y=y[-len(x[i:i+B]):]; out[i:i+B]=y*np.minimum(1,np.arange(len(y))/64+.9)
    return out*np.linspace(0,1,n)**2*.4
# ---------- pitched
def sub808(n,d,frm=None,drive=2.2,gl=.07,dec=None):
    t=T(d+.05); f=np.full(len(t),hz(n)); 
    if frm is not None: f=hz(n)+(hz(frm)-hz(n))*np.exp(-t/gl)
    f=f*(1+.9*np.exp(-t/.012)); ph=2*np.pi*np.cumsum(f)/SR
    e=np.exp(-t/(dec or max(.35,d*.8))); e[:80]*=np.linspace(0,1,80); r=int(.045*SR); e[-r:]*=np.linspace(1,0,r)
    return np.tanh(np.sin(ph)*drive)*e*.8
def funkbass(n,d,bright=9.):
    x=blsaw(hz(n),int((d+.05)*SR),maxh=24,decay=bright)*1.1+.55*np.sin(2*np.pi*hz(n)*T(d+.05)[:int((d+.05)*SR)])
    return np.tanh(x*adsr(d,.004,.25,.55,.05)[:len(x)]*1.5)*.7
def ep(n,d,vel=.8,bright=1.): # tine piano
    t=T(d+.35); f=hz(n); e=np.exp(-t/(1.5*(60/max(n,40))**1.2)); mod=(1.7*vel*bright)*np.exp(-t/.28)
    x=np.sin(2*np.pi*f*t+mod*np.sin(2*np.pi*f*t))+.22*vel*np.sin(2*np.pi*f*t+.9*np.exp(-t/.06)*np.sin(2*np.pi*f*14*t))*np.exp(-t/.4)
    trem=1+.12*np.sin(2*np.pi*4.6*t); r=np.ones_like(t); k=int(.35*SR); r[-k:]=np.linspace(1,0,k)**2; x=x*e*trem*r*vel*.4; x[:90]*=np.linspace(0,1,90); return x
def bell(n,d=1.6,ratio=3.51,idx=2.2):
    t=T(d); f=hz(n); x=np.sin(2*np.pi*f*t+idx*np.exp(-t/.35)*np.sin(2*np.pi*f*ratio*t))*np.exp(-t/(d*.3))+.35*np.sin(2*np.pi*2*f*t)*np.exp(-t/.25); x[:60]*=np.linspace(0,1,60); x[-400:]*=np.linspace(1,0,400); return x*.4
_ks={}
def dombra(n,d=.9,bright=.55,vel=1.):
    key=(n,round(d,2),bright)
    if key not in _ks:
        f=hz(n); P=SR/f-.5; L=int(P); fr=P-L; g=.9965**(110/f*1.15)*.9985; ln=int(d*SR)
        ex=np.zeros(ln); b=rng.standard_normal(L); b=lp(b,1500+7000*bright,1); pk=max(1,int(L*.18)); b=b-.9*np.roll(b,pk); ex[:L]=b
        a=np.zeros(L+3); a[0]=1; a[L]=-g*.5*(1-fr); a[L+1]=-g*.5; a[L+2]=-g*.5*fr
        y=lfilter([1],a,ex); body=1.1*bp(y,170,420,1)+.7*bp(y,700,1500,1)+.8*y; body=hp(body,90,1)
        body/=np.abs(body).max()+1e-9; body[-900:]*=np.linspace(1,0,900); body[:len(T(.004))]+=.12*hp(noise(.004),2500); _ks[key]=body
    return _ks[key]*vel*.55
def glide(notes,wave='sine',port=.06,vib=5.3,vd=.006,total=None,a=.02,r=.1):
    """notes: list (start,dur,midi) mono with portamento"""
    n=int(total*SR); f=np.zeros(n); g=np.zeros(n); last=None
    for st,du,nt in notes:
        i=int(st*SR); j=min(n,int((st+du)*SR)); t=np.arange(j-i)/SR; tgt=hz(nt)
        f[i:]=tgt; 
        if last: f[i:j]=tgt+(last-tgt)*np.exp(-t/port)
        f[i:j]*=1+vd*np.sin(2*np.pi*vib*t)*np.clip((t-.15)/.25,0,1)
        e=np.clip(t/a,0,1)*(1-.25*np.clip(t/.8,0,1)); q=min(len(t),int(r*SR)); e[-q:]*=np.linspace(1,0,q); g[i:j]=np.maximum(g[i:j],e); last=tgt
    ph=np.cumsum(f)/SR
    if wave=='sine': x=np.sin(2*np.pi*ph)+.12*np.sin(4*np.pi*ph)+.05*np.sin(6*np.pi*ph)
    elif wave=='square': x=sum(np.sin(2*np.pi*k*ph)/k for k in(1,3,5,7,9,11))
    else: x=sum(np.sin(2*np.pi*k*ph)/k for k in range(1,14))*.8
    return x*g
def supersaw(ns,d,cut=2600,a=.05,r=.25,det=.11):
    n=int((d+r)*SR); L=np.zeros(n); R=np.zeros(n)
    for nt in ns:
        for i,c in enumerate((-det,-det*.45,0,det*.5,det)):
            s=blsaw(hz(nt+c),n,rng.random(),40); p=(i%2)*.6+.2 if i!=2 else .5; L+=s*(1-p); R+=s*p
    e=adsr(d,a,.4,.8,r)[:n]; return lp(np.stack([L,R])*e/len(ns)*.6,cut)
def pulsearp(n,d,cut=3200): 
    x=blsaw(hz(n),int((d+.06)*SR),maxh=30,decay=6)-blsaw(hz(n),int((d+.06)*SR),.5*0+.5,maxh=30,decay=6); return x*adsr(d,.003,.09,.35,.06)[:len(x)]*.7
def cowbell(n,d=.32):
    t=T(d); f=hz(n); sq=lambda q:sum(np.sin(2*np.pi*k*q*t)/k for k in(1,3,5,7)); x=sq(f)+.8*sq(f*1.4826); x=bp(x,f*.8,min(9000,f*7),1)*(np.exp(-t/.02)*.6+np.exp(-t/(d*.36))*.7); x[-200:]*=np.linspace(1,0,200); return np.tanh(x*1.4)*.45
# ---------- mixing
GAIN={}
def total(M,duck,keys,song):
    g={'kick':.62,'bass':.68,'snare':1.7,'hat':1.7,'fx':1.6}; g.update(GAIN.get(song,{}))
    return sum(v*g.get(k,1.)*(duck if k in keys else 1) for k,v in M.bus.items())
GAIN.update(cruise={'lead':.95,'keys':1.25,'pad':1.8,'bass':.62},talas={'bell':1.1,'kick':.7},steppe={'dom':1.25,'lead':1.05,'pad':1.2},winter={'bass':.55,'kick':.8,'snare':2.6,'hat':4.5,'mel':2.4,'keys':1.15},neon={'lead':1.15,'arp':1.5},drift={'cow':1.35,'bass':.5,'kick':.55,'pad':.7})
class Mix:
    def __init__(s,bpm,bars,tail=2.5,swing=0.):
        s.b=60/bpm; s.bar=4*s.b; s.n=int((bars*s.bar+tail)*SR); s.bus={}; s.kicks=[]; s.swing=swing
    def t(s,bar,step=0.): # step in 16ths
        q=step; f=q%2
        if s.swing and abs(f-1)<.01: q+=s.swing
        return bar*s.bar+q*s.b/4
    def put(s,bus,t,x,g=1.,pan=0.):
        B=s.bus.setdefault(bus,np.zeros((2,s.n))); i=int(max(0,t)*SR)
        if x.ndim==1:
            a=(pan+1)*np.pi/4; x=np.stack([x*np.cos(a),x*np.sin(a)])*1.2
        j=min(s.n,i+x.shape[1]); 
        if j>i: B[:,i:j]+=x[:,:j-i]*g
        if bus=='kick': s.kicks.append(t)
    def duck(s,depth=.5,rel=.16):
        e=np.ones(s.n)
        for t in s.kicks:
            i=int(t*SR); L=int(rel*3*SR); j=min(s.n,i+L); c=1-depth*np.exp(-np.arange(j-i)/SR/rel); e[i:j]=np.minimum(e[i:j],c)
        return e
    def fx(s,bus,fn): s.bus[bus]=fn(s.bus[bus])
def reverb(x,sec=1.8,mix=.25,lo=250,hi=6500,pre=.015):
    n=int(sec*1.3*SR); t=np.arange(n)/SR; ir=np.random.default_rng(3).standard_normal((2,n))*np.exp(-t/(sec/5)); ir=lp(hp(ir,lo),hi); ir/=np.sqrt((ir**2).sum(1,keepdims=True)); p=int(pre*SR)
    w=np.stack([fftconvolve(x[c],ir[c])[:x.shape[1]] for c in(0,1)]); w=np.pad(w,((0,0),(p,0)))[:,:x.shape[1]]; return x+w*mix
def delay(x,t,fb=.38,mix=.28,cut=3200):
    d=int(t*SR); out=x.copy(); w=x.copy()
    for i in range(6):
        w=np.pad(w,((0,0),(d,0)))[:,:x.shape[1]][::-1]; w=lp(w,cut,1)*(mix if i==0 else fb); out=out+w
    return out
def chorus(x,depth=.0025,rate=.7,mix=.5):
    n=x.shape[1]; t=np.arange(n); out=x.copy()
    for c,p in((0,0),(1,np.pi/2)):
        d=(.012+depth*np.sin(2*np.pi*rate*t/SR+p))*SR; out[c]=x[c]*(1-mix/2)+mix*np.interp(t-d,t,x[c])
    return out
def master(x,drive=1.25,target=.93):
    x=hp(x,28); x=x/np.sqrt((x**2).mean())*.17; 
    # gentle bus compression
    e=np.sqrt(lp((x**2).mean(0),8,1).clip(1e-9)); g=np.minimum(1,(.2/np.maximum(e,1e-4))**.35); x=x*g
    x=x+.38*hp(x,3200,1)
    x=np.tanh(x*drive*.82)/.9; f=int(.01*SR); x[:,:f]*=np.linspace(0,1,f); return x/np.abs(x).max()*target
def save(name,x,fade=3.5):
    f=int(fade*SR); x=x.copy(); x[:,-f:]*=np.linspace(1,0,f)**1.6
    import wave; w=wave.open(name,'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x.T*32767).astype('<i2').tobytes()); w.close()
