import pandas as pd, numpy as np
def load(p):
    rows=[]
    for i,line in enumerate(open(p).read().splitlines()[1:]):
        if not line.strip(): continue
        a=line.split(",",3); d,ins=a[3].rsplit(",",1); rows.append((i,a[0],int(a[1]),a[2],d,int(ins)))
    return pd.DataFrame(rows,columns=["line","time","ms","type","detail","inside"])
def replay(b,hold):
    st={"O":False,"I":False}; act=None; out=[]
    def fin(a): out.append((a["start"],a["end"],"IN" if a["f"]=="O" and a["l"]=="I" else "OUT" if a["f"]=="I" and a["l"]=="O" else "ABORT"))
    for ms,d in zip(b.ms,b.detail):
        s=d[0]; br=d.endswith("BROKEN")
        if act and not st["O"] and not st["I"] and ms-act["end"]>=hold: fin(act); act=None
        if st[s]==br: continue
        st[s]=br
        if br and act is None: act=dict(f=s,l=None,start=ms,end=ms)
        if act:
            if not br: act["l"]=s
            act["end"]=ms
    if act: fin(act)
    return pd.DataFrame(out,columns=["start","end","dir"])
NET={"SAW_IN":1,"SAW_OUT":-1,"SAW_TURNBACK":0,"IN":1,"OUT":-1,"TURNBACK":0}
def beams(ev,lo=0,hi=1e13): return ev[(ev.type=="BEAM")&(ev.ms>=lo)&(ev.ms<=hi)].sort_values("ms",kind="stable")
def clusters(ev,lo=0,hi=1e13,win=2500):
    m=ev[(ev.type=="MARK")&(ev.ms>=lo)&(ev.ms<=hi)].sort_values("ms"); cl=[]
    for ms,d in zip(m.ms,m.detail):
        if d not in NET: continue
        if cl and ms-cl[-1][1]<win and d==cl[-1][2]: cl[-1][3]+=1; cl[-1][1]=ms
        else: cl.append([ms,ms,d,1])
    return pd.DataFrame(cl,columns=["ms","last","mark","n"])
def score_taps(ev,hold,lo=0,hi=1e13,win=2500):
    """each crossing belongs to the first tap at/after its START (taps after trials)."""
    cl=clusters(ev,lo,hi+20000,win); p=replay(beams(ev,lo,hi),hold); p["t"]=np.searchsorted(cl.ms.values,p.start.values)
    res=[]
    for i,r in cl.iterrows():
        d=p[p.t==i].dir.tolist(); net=d.count("IN")-d.count("OUT")
        frag=d.count("ABORT")-(1 if r.mark=="SAW_TURNBACK" and "ABORT" in d else 0)
        res.append(dict(ms=r.ms,mark=r.mark,n=r.n,detected=" ".join(d) or "-",ok=net==NET[r.mark]*r.n,frag=max(frag,0)))
    return pd.DataFrame(res), p
