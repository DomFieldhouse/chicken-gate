"""Shared helpers for the Chicken Gate log analysis.

The board logs every raw beam edge (BEAM rows), not just its final decisions.
That was a deliberate choice: it means any crossing rule or timing can be
re-tested later on the real recorded data, without re-running the hens or the
lab trials. replay() below is that re-test.
"""
import pandas as pd, numpy as np
# Read one events.csv download into a table.
# Rows are time,ms,type,detail,inside. The detail field can itself contain commas,
# so split the first three fields from the left and 'inside' from the right.
# 'line' keeps the file order so ties in ms stay in the order the board wrote them.
def load(p):
    rows=[]
    for i,line in enumerate(open(p).read().splitlines()[1:]):
        if not line.strip(): continue
        a=line.split(",",3); d,ins=a[3].rsplit(",",1); rows.append((i,a[0],int(a[1]),a[2],d,int(ins)))
    return pd.DataFrame(rows,columns=["line","time","ms","type","detail","inside"])

# Re-run the firmware's crossing logic (handleEdge/checkPassDone in the .ino) on logged beam edges.
#  - a crossing starts at the first beam broken while nothing is in progress
#  - it finishes once BOTH beams have been clear for `hold` ms (CLEAR_HOLD_MS on the board)
#  - IN  = first broken was Outer and last cleared was Inner
#    OUT = first broken was Inner and last cleared was Outer
#    anything else (a peek and turn back) = ABORT, which leaves the count alone
# `hold` is the parameter being tested: v1 used 300 ms, v2 uses 1500 ms.
def replay(b,hold):
    st={"O":False,"I":False}; act=None; out=[]
    def fin(a): out.append((a["start"],a["end"],"IN" if a["f"]=="O" and a["l"]=="I" else "OUT" if a["f"]=="I" and a["l"]=="O" else "ABORT"))
    for ms,d in zip(b.ms,b.detail):
        s=d[0]; br=d.endswith("BROKEN")
        # both beams clear for long enough before this edge -> close the previous crossing first
        if act and not st["O"] and not st["I"] and ms-act["end"]>=hold: fin(act); act=None
        # repeated state = sensor bounce, ignored exactly as the board does
        if st[s]==br: continue
        st[s]=br
        if br and act is None: act=dict(f=s,l=None,start=ms,end=ms)
        if act:
            if not br: act["l"]=s
            act["end"]=ms
    # end of log: close whatever is still open (see replay_open in sweep_fine.py for the hen evening)
    if act: fin(act)
    return pd.DataFrame(out,columns=["start","end","dir"])

# What each label should do to the count. SAW_* are the MARK taps made on the phone
# during lab runs to record what really happened (ground truth).
NET={"SAW_IN":1,"SAW_OUT":-1,"SAW_TURNBACK":0,"IN":1,"OUT":-1,"TURNBACK":0}
# Only the raw beam edges in a time window (board ms), in logged order.
def beams(ev,lo=0,hi=1e13): return ev[(ev.type=="BEAM")&(ev.ms>=lo)&(ev.ms<=hi)].sort_values("ms",kind="stable")
# Group the MARK taps. Taps of the same kind less than `win` ms (2.5 s) apart count as
# one trial with n objects, e.g. two SAW_IN taps in quick succession = a close pair (n=2).
def clusters(ev,lo=0,hi=1e13,win=2500):
    m=ev[(ev.type=="MARK")&(ev.ms>=lo)&(ev.ms<=hi)].sort_values("ms"); cl=[]
    for ms,d in zip(m.ms,m.detail):
        # skip any other MARK text
        if d not in NET: continue
        if cl and ms-cl[-1][1]<win and d==cl[-1][2]: cl[-1][3]+=1; cl[-1][1]=ms
        else: cl.append([ms,ms,d,1])
    return pd.DataFrame(cl,columns=["ms","last","mark","n"])
def score_taps(ev,hold,lo=0,hi=1e13,win=2500):
    """each crossing belongs to the first tap at/after its START (taps after trials)."""
    # look 20 s past the window so the tap after the last trial is still found
    cl=clusters(ev,lo,hi+20000,win); p=replay(beams(ev,lo,hi),hold); p["t"]=np.searchsorted(cl.ms.values,p.start.values)
    res=[]
    # a trial is correct if the net count change matches the tap(s); for a turn-back one ABORT is expected,
    # so any other ABORT is a "fragment" (one movement wrongly split into pieces)
    for i,r in cl.iterrows():
        d=p[p.t==i].dir.tolist(); net=d.count("IN")-d.count("OUT")
        frag=d.count("ABORT")-(1 if r.mark=="SAW_TURNBACK" and "ABORT" in d else 0)
        res.append(dict(ms=r.ms,mark=r.mark,n=r.n,detected=" ".join(d) or "-",ok=net==NET[r.mark]*r.n,frag=max(frag,0)))
    return pd.DataFrame(res), p
