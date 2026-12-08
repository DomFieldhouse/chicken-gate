exec(open("run1.py").read())
import json
r2=load("../data/event-logs/events (2).csv"); r3=load("../data/event-logs/events (3).csv"); r4=load("../data/event-logs/events (4).csv"); e1=load("../data/event-logs/events (1).csv")
sun=e1[(e1.time>="2026-11-22 15:06")&(e1.time<"2026-11-22 18")]
def replay_open(b,hold):
    """like replay() but an unfinished crossing at the end is NOT counted (as on the board)"""
    p=replay(b,hold); 
    last=b.iloc[-1]; st={"O":False,"I":False}
    for d in b.detail: st[d[0]]=d.endswith("BROKEN")
    if st["O"] or st["I"]: p=p.iloc[:-1]
    return p
Bs=beams(sun)
H=list(range(100,3001,50))
rows=[]
for h in H:
    s1,_=score1(h); s2,_=score_taps(r2,h,327000,870000); s3,_=score_taps(r3,h); s4,_=score_taps(r4,h)
    s2s=s2[(s2.n==1)&(s2.ms<=740000)]; s2p=s2[s2.n==2]
    single_ok=int(s1.ok.sum()+s2s.ok.sum()+s3.ok.sum()); single_n=len(s1)+len(s2s)+len(s3)
    inout=lambda df,col,exp: sum(r[col].split().count("ABORT") for _,r in df.iterrows() if r[exp] in ("IN","OUT","SAW_IN","SAW_OUT"))
    split=inout(s1,"det","exp")+inout(s2s,"detected","mark")+inout(s3,"detected","mark")
    tb=s1[s1.exp=="TURNBACK"].ok.sum()+s2s[s2s.mark=="SAW_TURNBACK"].ok.sum()+s3[s3.mark=="SAW_TURNBACK"].ok.sum()
    tbn=(s1.exp=="TURNBACK").sum()+(s2s.mark=="SAW_TURNBACK").sum()+(s3.mark=="SAW_TURNBACK").sum()
    ps=replay_open(Bs,h); final=(ps.dir=="IN").sum()-(ps.dir=="OUT").sum()
    rows.append(dict(hold=h,single_ok=single_ok,single_n=single_n,tb_ok=int(tb),tb_n=int(tbn),
        pair_ok=int(s2p.ok.sum()+s4.ok.sum()),pair_n=len(s2p)+len(s4),split=int(split),hen_final=int(final),
        hen_dirs=" ".join(ps.dir)))
T=pd.DataFrame(rows); T.to_csv("timing_sweep.csv",index=False)
pd.set_option("display.width",250); print(T.drop(columns="hen_dirs").to_string(index=False))
print(T.groupby("hen_final").hold.agg(["min","max"]))
print(T[T.hold.isin([300,1500])][["hold","hen_dirs"]].to_string())
