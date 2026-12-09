"""Lab run 1: score each hand-labelled trial for any CLEAR_HOLD_MS value.

Run 1 is used on its own because its trials were defined by time windows,
whereas later runs use the phone MARK taps (see score_taps in common.py).
"""
from common import *
e1=load("../data/event-logs/events (1).csv")
# lab run 1 (27 Nov, v1 firmware, 10 cm beam gap) starts when the clock was set from the phone
lab=e1[e1.time>="2026-11-27 15:28:49"]
D="2026-11-27 "
# The 24 trials of run 1: id, start, end (phone time) and what the object really did.
# A mix of IN, OUT and TURNBACK so all three outcomes get tested, not just the easy one.
trials=[("T1","15:28:55.9","15:29:01.2","IN"),("T2","15:29:08.8","15:29:14.1","IN"),("T3","15:30:19.6","15:30:25.1","IN"),
("T4","15:30:46.9","15:30:51.8","OUT"),("T5","15:31:06.1","15:31:08.8","OUT"),("T6","15:31:18.3","15:31:24.1","OUT"),
("T7","15:31:36.0","15:31:38.8","TURNBACK"),("T8","15:31:47.5","15:31:50.6","TURNBACK"),("T9","15:32:00.3","15:32:04.7","TURNBACK"),
("T10","15:32:44.2","15:32:52.4","IN"),("T11","15:32:57.3","15:33:06.0","IN"),("T12","15:33:26.1","15:33:38.6","OUT"),
("T13","15:33:42.9","15:33:49.9","OUT"),("T14","15:34:03.5","15:34:08.6","TURNBACK"),("T15","15:34:15.6","15:34:21.2","TURNBACK"),
("T16","15:34:32.7","15:34:40.6","TURNBACK"),("T17","15:34:53.2","15:34:59.3","IN"),("T18","15:35:18.0","15:35:26.7","IN"),
("T19","15:35:34.0","15:35:37.9","IN"),("T20","15:35:55.7","15:36:06.9","IN"),("T21","15:36:15.8","15:36:22.0","OUT"),
("T22","15:36:25.9","15:36:31.7","OUT"),("T23","15:36:38.7","15:36:42.8","OUT"),("T24","15:36:52.4","15:37:03.4","OUT")]
# convert times to board ms using the sync point (15:28:49.000 = ms 101773)
t0=pd.Timestamp(D+"15:28:49.000"); m0=101773
def toms(t): return int((pd.Timestamp(D+t)-t0).total_seconds()*1000)+m0
# pad each window by 50 ms either side to allow for timing error
tr=pd.DataFrame([(i,toms(a)-50,toms(b)+50,x) for i,a,b,x in trials],columns=["id","lo","hi","exp"])
B=beams(lab)
# Score run 1 at a given hold time: a trial is correct if the crossings that END inside its window
# give the right net count change. Extra ABORTs in an IN/OUT trial are split fragments.
def score1(hold):
    p=replay(B,hold); rows=[]
    for r in tr.itertuples():
        d=p[(p.end>=r.lo)&(p.end<=r.hi)].dir.tolist(); net=d.count("IN")-d.count("OUT")
        rows.append(dict(id=r.id,exp=r.exp,det=" ".join(d) or "-",ok=net==NET[r.exp],frag=max(d.count("ABORT")-(1 if r.exp=="TURNBACK" and "ABORT" in d else 0),0)))
    return pd.DataFrame(rows),p
