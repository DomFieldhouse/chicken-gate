"""Draws the hold-time figure from timing_sweep.csv (made by sweep_fine.py).
Three panels share the x axis so one hold time can be read across all three
measures at once; the shaded band is the 1100-1950 ms window where all are right."""
import pandas as pd, matplotlib
matplotlib.use("Agg"); import matplotlib.pyplot as plt
exec(open("charts.py").read().split("OUT =")[0])   # palette + rcParams
T=pd.read_csv("timing_sweep.csv"); x=T.hold
BAND="#e3eefb"
fig,(a,b,c)=plt.subplots(3,1,figsize=(7.4,7.6),sharex=True,gridspec_kw={"height_ratios":[1.5,1,1],"hspace":0.28})
for ax in (a,b,c):
    ax.axvspan(1100,1950,color=BAND,zorder=0,lw=0)
    for xv in (300,1500): ax.axvline(xv,color=INK2,ls=":",lw=1)
a.text(1525,52,"best window\n1100–1950 ms",ha="center",fontsize=9,color=BLUE_DK,fontweight="bold")
a.text(310,8,"v1\n300 ms",fontsize=8.5,color=INK2); a.text(1510,8,"v2\n1500 ms",fontsize=8.5,color=INK2)
# a) accuracy
a.plot(x,T.single_ok/T.single_n*100,color=BLUE,lw=2); a.plot(x,T.pair_ok/T.pair_n*100,color=ORANGE,lw=2)
a.text(3020,T.single_ok.iloc[-1]/T.single_n.iloc[-1]*100,"single objects\n88/89 from 1050 ms",va="center",fontsize=8.5)
a.text(3020,2,"pairs\n0/17 from 1100 ms",va="center",fontsize=8.5)
a.text(110,T.single_ok[0]/T.single_n[0]*100-6,"84/89",fontsize=8.5); a.text(110,8/17*100+4,"8/17",fontsize=8.5)
a.set_ylim(-5,108); a.set_ylabel("lab trials correct (%)")
a.set_title("a) Lab accuracy: runs 1–4, 89 single crossings and 17 close pairs",fontsize=9.5)
# b) split fragments
b.step(x,T.split,where="mid",color=BLUE_DK,lw=2)
b.text(3020,1,"1 (T23,\nobject lifted out)",va="center",fontsize=8.5); b.text(110,T.split[0]+1,"21",fontsize=8.5)
b.set_ylim(0,24); b.set_ylabel("split fragments")
b.set_title("b) Single crossings broken into ABORT fragments (lab runs 1–3)",fontsize=9.5)
# c) real hens
c.step(x,T.hen_final,where="mid",color=BLUE,lw=2.2); c.axhline(3,color=INK2,ls="--",lw=1)
c.text(3020,3,"true count 3",va="center",fontsize=8.5,color=INK2)
c.annotate("below 1.1 s: likely-false IN at\n16:29:56 is counted (4)",xy=(600,4),xytext=(150,1.6),fontsize=8.3,arrowprops=dict(arrowstyle="-",color=INK2,lw=0.8))
c.annotate("from 2.0 s: hesitating hen merged\nwith her real entry at 16:23 (2)",xy=(2400,2),xytext=(2050,3.55),fontsize=8.3,arrowprops=dict(arrowstyle="-",color=INK2,lw=0.8))
c.set_ylim(1.2,4.7); c.set_yticks([2,3,4]); c.set_ylabel("final count")
c.set_title("c) Real hens, 22 Nov: final count at the end of the evening",fontsize=9.5)
c.set_xlabel("CLEAR_HOLD_MS: how long both beams must be clear before a crossing is finished (ms)")
c.set_xlim(100,3000); c.set_xticks([100,300,500,1000,1500,2000,2500,3000])
fig.suptitle("Choosing the crossing timing: every logged reading replayed at 100–3000 ms",x=0.02,ha="left",fontsize=11,fontweight="bold",y=0.97)
fig.savefig("timing_sweep.png",bbox_inches="tight",dpi=200)
