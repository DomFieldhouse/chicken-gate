"""Charts for the Chicken Gate report.
Measured figures (1-6) come from the event logs: the 22 Nov hen evening and the
27 Nov lab runs 1-4, via rawdata.json (beam edges and sweep results taken from the logs).
Figures 7-8 are from an early simulation and are not used in the final report;
they say SIMULATED in their titles so they cannot be mistaken for measurements."""
import datetime as dt
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.dates as mdates

BLUE, ORANGE, AQUA = "#257de0", "#f47230", "#00b894"
BLUE_LT, BLUE_DK, GREY = "#84b9f3", "#1b64be", "#9e9e9e"
INK, INK2, GRID = "#191919", "#666666", "#e6e6e6"
plt.rcParams.update({
    "font.family": "DejaVu Sans", "font.size": 9.5, "text.color": INK, "axes.labelcolor": INK2,
    "axes.edgecolor": "#bdbdbd", "xtick.color": INK2, "ytick.color": INK2, "axes.grid": True,
    "grid.color": GRID, "grid.linewidth": 0.6, "axes.axisbelow": True,
    "axes.spines.top": False, "axes.spines.right": False, "axes.titlesize": 10.5,
    "axes.titleweight": "bold", "axes.titlelocation": "left", "savefig.dpi": 200,
})
OUT = "./"
def T(hms): return dt.datetime(2026, 11, 22, *map(int, hms.split(":")))

# ---------- Fig 1: dusk light + count, 22 Nov (measured) ----------
# vis_norm = mean of the three visible channels divided by sensor gain, so readings at
# different auto-gain settings can be compared. The board samples every 30 s (LIGHT_PERIOD_MS):
# dusk changes over tens of minutes, so that is plenty and keeps the log small. Plotted here at 90 s.
LIGHT = [19.94,20.4,20.39,20.34,20.6,20.06,19.46,18.74,17.83,17.01,16.29,15.52,14.39,13.48,12.74,12.03,11.82,11.67,11.18,10.34,
         9.81,9.61,9.59,9.0,8.51,8.2,7.78,7.4,6.82,6.11,5.53,5.11,4.16,3.71,3.37,3.06,2.78,2.59,2.34,2.1,1.91,1.77,1.54,1.34,1.12,
         0.96,0.86,0.76,0.67,0.57,0.48,0.4,0.32,0.26,0.21,0.17,0.13,0.1,0.078,0.062]
lt = [T("15:00:00") + dt.timedelta(seconds=90 * i) for i in range(len(LIGHT))]
cross = [("16:22:31", 1, "IN"), ("16:23:45", 2, "IN"), ("16:26:04", 3, "IN"), ("16:26:37", 2, "OUT"),
         ("16:27:57", 3, "IN"), ("16:29:56", 4, "IN?")]
fig, (a, b) = plt.subplots(2, 1, figsize=(7.2, 5.6), sharex=True, gridspec_kw={"height_ratios": [2.2, 1], "hspace": 0.12})
# log scale: light falls by ~300x over the evening, so a linear axis would hide the dusk part
a.semilogy(lt, LIGHT, color=BLUE, lw=2)
# DUSK_LEVEL on the board: the light level used as a back-up if the sunset time is unavailable
a.axhline(0.2, color=INK2, ls=":", lw=1.2)
a.text(T("15:02:00"), 0.23, "dusk threshold 0.2", color=INK2, fontsize=8.5)
for ax in (a, b):
    ax.axvline(T("15:59:00"), color=ORANGE, ls="--", lw=1.2)
    ax.axvline(T("16:37:00"), color=INK2, ls="--", lw=1.2)
a.text(T("15:59:40"), 25, "sunset 15:59", color=INK, fontsize=8.5)
a.text(T("16:37:40"), 25, "civil dusk\n16:37", color=INK, fontsize=8.5, va="top")
a.annotate("first hen in 16:22\n(light 0.18)", xy=(T("16:22:31"), 0.18), xytext=(T("16:04:00"), 0.035),
           fontsize=8.5, arrowprops=dict(arrowstyle="-", color=INK2, lw=0.8))
a.annotate("logging stopped 16:29\n(beam blocked)", xy=(lt[-1], LIGHT[-1]), xytext=(T("16:31:00"), 0.9),
           fontsize=8.5, arrowprops=dict(arrowstyle="-", color=INK2, lw=0.8))
a.set_ylabel("light, vis_norm (log scale)"); a.set_ylim(0.02, 40)
a.set_title("Figure 1. Dusk light and hens counted in, 22 Nov field test (measured)")
xs = [T("15:00:00")] + [T(t) for t, _, _ in cross] + [T("16:45:00")]
ys = [0] + [c for _, c, _ in cross] + [4]
b.step(xs, ys, where="post", color=BLUE, lw=2)
for t, c, d in cross:
    col = ORANGE if d == "IN?" else (INK if d == "OUT" else BLUE)
    b.plot(T(t), c, "o", ms=6, color=col, mec="white", mew=1.5, zorder=3)
b.annotate("likely false IN", xy=(T("16:29:56"), 4), xytext=(T("16:08:00"), 3.6), fontsize=8.5,
           arrowprops=dict(arrowstyle="-", color=INK2, lw=0.8))
b.annotate("1 hen back out", xy=(T("16:26:37"), 2), xytext=(T("16:02:00"), 0.9), fontsize=8.5,
           arrowprops=dict(arrowstyle="-", color=INK2, lw=0.8))
b.axhline(3, color=INK2, ls=":", lw=1); b.text(T("15:02:00"), 3.12, "flock = 3", color=INK2, fontsize=8.5)
b.set_ylim(-0.3, 4.7); b.set_yticks(range(5)); b.set_ylabel("count inside")
b.xaxis.set_major_formatter(mdates.DateFormatter("%H:%M")); b.set_xlim(T("15:00:00"), T("16:45:00"))
fig.savefig(OUT + "fig1_dusk_light.png", bbox_inches="tight"); plt.close(fig)

# ---------- Fig 2: accuracy across lab runs ----------
groups = ["Single objects", "Two objects together"]
conds = [("v1, 10 cm", GREY, False), ("v2, 10 cm", BLUE_LT, True), ("v2, 5 cm", BLUE_DK, False), ("pair rule, 5 cm", AQUA, True)]
vals = {"Single objects": [(59, 63), (62, 63), (26, 26), (14, 16)], "Two objects together": [(2, 5), (0, 5), (0, 12), (12, 12)]}
fig, ax = plt.subplots(figsize=(7.2, 3.6)); w = 0.2
for gi, g in enumerate(groups):
    for i, ((name, col, rep), (ok, n)) in enumerate(zip(conds, vals[g])):
        x = gi + (i - 1.5) * w; pct = ok / n * 100
        ax.bar(x, max(pct, 0.8), w * 0.9, color=col, hatch="///" if rep else None, edgecolor="white", lw=0,
               label=f"{name}{' (replayed)' if rep else ' (measured)'}" if gi == 0 else None)
        ax.text(x, pct + 2, f"{ok}/{n}", ha="center", fontsize=8.5, color=INK)
ax.set_xticks(range(2)); ax.set_xticklabels(groups, fontsize=10); ax.set_ylim(0, 112); ax.grid(axis="x", visible=False)
ax.set_ylabel("trials counted correctly (%)")
ax.set_title("Figure 3. Beam-gate accuracy across lab runs, 27 Nov")
ax.legend(frameon=False, ncol=2, loc="upper center", bbox_to_anchor=(0.5, -0.1), fontsize=8.5)
fig.savefig(OUT + "fig3_lab_accuracy.png", bbox_inches="tight"); plt.close(fig)

# ---------- raw-data figures ----------
import json, numpy as np
R=json.load(open(OUT+"rawdata.json"))

# Fig 2: beam signals
fig, axs = plt.subplots(3, 1, figsize=(7.2, 5.4), gridspec_kw={"hspace": 0.75})
def draw(ax, tr, title, decs):
    st={"O":0,"I":0}; pts={"O":[(0,0)],"I":[(0,0)]}
    for t,d in tr["edges"]:
        s=d[0]; v=1 if d.endswith("BROKEN") else 0; pts[s].append((t/1000,v))
    L=tr["len"]/1000
    for s,y0,col,lab in [("O",1.3,BLUE,"outer"),("I",0,ORANGE,"inner")]:
        xs=[p[0] for p in pts[s]]+[L]; ys=[p[1] for p in pts[s]]+[pts[s][-1][1]]
        ax.step(xs,[y0+0.9*v for v in ys],where="post",color=col,lw=1.6)
        ax.text(-0.012*L,y0+0.45,lab,ha="right",va="center",fontsize=8.5,color=INK2)
    for row,(lab,dd,yy) in enumerate(decs):
        for t,d in dd:
            ax.annotate(d,(t/1000,yy),fontsize=8,ha="center",color=INK,bbox=dict(boxstyle="round,pad=0.2",fc="white",ec="#bdbdbd",lw=0.6))
        if lab: ax.text(L*1.01,yy,lab,fontsize=8,va="center",color=INK2)
    ax.set_xlim(0,L); ax.set_ylim(-0.3,3.3); ax.set_yticks([]); ax.grid(axis="y",visible=False)
    ax.set_title(title,fontsize=9.5); ax.spines["left"].set_visible(False)
draw(axs[0],R["tr_clean"],"a) Lab object, clean IN (run 3, 5 cm)",[("",R["tr_clean"]["dec"],2.75)])
draw(axs[1],R["tr_split"],"b) Lab object pauses between the beams: trial T13 (run 1, 10 cm)",[("v1 decisions",R["tr_split"]["v1"],2.75),("v2 decision",R["tr_split"]["v2"],-0.05)])
draw(axs[2],R["tr_hen"],"c) Real hen going in, 22 Nov 16:25–16:26 (55 s, 30 beam edges)",[("",R["tr_hen"]["dec"],2.75)])
axs[2].set_xlabel("seconds (high = beam broken)")
fig.suptitle("Figure 2. Raw beam signals from the event logs", x=0.02, ha="left", fontsize=10.5, fontweight="bold", y=0.99)
fig.savefig(OUT + "fig2_beam_signals.png", bbox_inches="tight"); plt.close(fig)

# Fig 4: clear-time sweep, all runs replayed from raw
sw=R["sweep"]; H=sw["hold"]
fig, ax = plt.subplots(figsize=(7.2, 3.6))
for key,col,lab,dy in [("s5",BLUE_DK,"single objects, 5 cm (26 trials)",4),("s10",BLUE_LT,"single objects, 10 cm (63 trials)",-3),
                       ("p10","#f6a77c","two objects, 10 cm (5 pairs)",3),("p5",ORANGE,"two objects, 5 cm (12 pairs)",-4)]:
    y=[o/n*100 for o,n in sw[key]]
    ax.plot(H,y,"-o",color=col,lw=2,ms=5.5,mec="white",mew=1.3)
    ax.text(H[-1]+50,y[-1]+dy,lab,va="center",fontsize=8.5)
for xv,t in [(300,"v1 = 300 ms"),(1500,"v2 = 1500 ms")]:
    ax.axvline(xv,color=INK2,ls=":",lw=1); ax.text(xv+15,57,t,fontsize=8.5,color=INK2)
ax.text(200,46,"5/12",fontsize=8.5,ha="center")
ax.set_xlim(100,3050); ax.set_ylim(-6,108); ax.set_xticks([300,500,750,1000,1500,2000]); ax.tick_params(axis="x",labelsize=8.5)
ax.set_xlabel("CLEAR_HOLD_MS (both beams clear this long = crossing finished)"); ax.set_ylabel("trials correct (%)")
ax.set_title("Figure 4. Longer clear times stop splitting but merge pairs (all runs replayed)")
fig.savefig(OUT + "fig4_hold_tradeoff.png", bbox_inches="tight"); plt.close(fig)

# Fig 5: split fragments v1 vs v2
sp=R["split"]; runs=["run1","run2","run3"]; labs=["Run 1 · 10 cm","Run 2 · 10 cm","Run 3 · 5 cm"]
measured={"300":["run1","run2"],"1500":["run3"]}
fig, ax = plt.subplots(figsize=(7.2, 2.7)); w=0.34
for i,r in enumerate(runs):
    for j,(h,col,name) in enumerate([("300",GREY,"v1 (300 ms)"),("1500",BLUE,"v2 (1500 ms)")]):
        v=sp[h][r]; x=i+(j-0.5)*w; rep=r not in measured[h]
        ax.bar(x,max(v,0.12),w*0.9,color=col,hatch="///" if rep else None,edgecolor="white",lw=0,label=name if i==0 else None)
        ax.text(x,v+0.25,str(v),ha="center",fontsize=9)
ax.set_xticks(range(3)); ax.set_xticklabels(labs); ax.set_ylim(0,11); ax.grid(axis="x",visible=False)
ax.set_ylabel("ABORTs inside IN/OUT trials")
ax.legend(frameon=False,ncol=2,fontsize=8.5,loc="upper right")
ax.set_title("Figure 5. Crossings split into fragments, v1 vs v2 (hatched = replayed)")
fig.savefig(OUT + "fig5_split_fragments.png", bbox_inches="tight"); plt.close(fig)

# Fig 6: crossing durations, lab vs hens
fig, ax = plt.subplots(figsize=(7.2, 2.4))
rng=np.random.default_rng(1)
for yi,(key,col,lab) in enumerate([("dur_lab",BLUE,"lab object (57 crossings)"),("dur_hens",ORANGE,"real hens, 22 Nov (5 crossings)")]):
    d=np.array(R[key]); ax.scatter(d,yi+rng.uniform(-0.12,0.12,len(d)),s=30,color=col,edgecolor="white",lw=0.8,zorder=3)
    m=np.median(d); ax.plot([m,m],[yi-0.28,yi+0.28],color=INK,lw=1.6); ax.text(m,yi+0.34,f"median {m:.1f} s",ha="center",fontsize=8.5)
ax.set_xscale("log"); ax.set_xticks([1,2,5,10,20,50]); ax.set_xticklabels(["1","2","5","10","20","50"])
ax.set_yticks([0,1]); ax.set_yticklabels(["lab object\n(57 crossings)","real hens\n(5 crossings)"]); ax.set_ylim(-0.5,1.7); ax.set_xlim(1,80)
ax.grid(axis="y",visible=False); ax.set_xlabel("crossing duration, first break to last clear (s, log scale)")
ax.set_title("Figure 6. Real hens take far longer to cross than the lab object")
fig.savefig(OUT + "fig6_durations.png", bbox_inches="tight"); plt.close(fig)

# ---------- Fig 5: SIMULATED final count outcome ----------
fig, ax = plt.subplots(figsize=(7.2, 2.4))
data = {"v1 (300 ms)": (77.8, 15.2, 7.0), "v2 (1500 ms)": (85.2, 14.8, 0.0)}
labels = ["correct", "undercount", "overcount"]; cols = [BLUE, ORANGE, AQUA]
for yi, (k, v) in enumerate(data.items()):
    left = 0
    for val, col, lab in zip(v, cols, labels):
        if val > 0:
            ax.barh(yi, val - 0.4, left=left, height=0.5, color=col, label=lab if yi == 0 else None)
            if val >= 5: ax.text(left + val / 2, yi, f"{val:.1f}%", ha="center", va="center", fontsize=8.5, color="white" if col == BLUE else INK)
        left += val
ax.set_yticks(range(2)); ax.set_yticklabels(list(data)); ax.invert_yaxis(); ax.set_xlim(0, 100); ax.grid(axis="y", visible=False)
ax.set_xlabel("share of 500 simulated evenings (%)")
ax.set_title("Figure 7. SIMULATED: final hen count, v1 vs v2 (5% chance two hens enter together)")
ax.legend(frameon=False, ncol=3, loc="upper center", bbox_to_anchor=(0.5, -0.3), fontsize=8.5)
fig.savefig(OUT + "fig7_sim_count.png", bbox_inches="tight"); plt.close(fig)

# ---------- Fig 6: SIMULATED bedtime prediction + gate-time rule ----------
fig, (a, b) = plt.subplots(1, 2, figsize=(7.4, 3.0), gridspec_kw={"width_ratios": [1.6, 1], "wspace": 0.35})
rows = [("First hen in", "16:24", "16:17", "16:31", "16:22"), ("All in", "16:29", "16:22", "16:35", "16:28")]
for yi, (lab, m, lo, hi, real) in enumerate(rows):
    a.plot([T(lo + ":00"), T(hi + ":00")], [yi, yi], color=BLUE, lw=3, solid_capstyle="round")
    a.plot(T(m + ":00"), yi, "o", color=BLUE, ms=8, mec="white", mew=1.5)
    a.plot(T(real + ":00"), yi, "D", color=ORANGE, ms=7, mec="white", mew=1.2)
    a.text(T(hi + ":00") + dt.timedelta(minutes=1), yi, f"{lo}–{hi}", va="center", fontsize=8.5)
a.axvline(T("15:59:00"), color=ORANGE, ls="--", lw=1); a.text(T("15:59:30"), 1.45, "sunset", fontsize=8.5)
a.axvline(T("16:37:00"), color=INK2, ls="--", lw=1); a.text(T("16:37:30"), 1.45, "dark", fontsize=8.5)
a.set_yticks([0, 1]); a.set_yticklabels([r[0] for r in rows]); a.set_ylim(1.7, -0.6)
a.xaxis.set_major_formatter(mdates.DateFormatter("%H:%M")); a.set_xlim(T("15:55:00"), T("16:47:00")); a.grid(axis="y", visible=False)
a.plot([], [], "o", color=BLUE, label="predicted (90% range)"); a.plot([], [], "D", color=ORANGE, label="real, 22 Nov")
a.legend(frameon=False, fontsize=8, loc="upper left", bbox_to_anchor=(0, -0.13), ncol=2)
a.set_title("a) Predicted bedtime", fontsize=9.5)
for yi, (lab, mu, sd, col) in enumerate([("clock rule\nsunset + 27 min", -2.6, 4.1, ORANGE), ("light rule\nvis_norm < 0.06", 1.0, 1.8, BLUE)]):
    b.errorbar(mu, yi, xerr=sd, fmt="o", color=col, ms=7, capsize=4, lw=2, mec="white", mew=1.2)
    b.text(mu, yi - 0.28, f"{mu:+.1f} ± {sd:.1f} min", ha="center", fontsize=8.5)
b.axvline(0, color=INK2, lw=1); b.set_yticks([0, 1]); b.set_yticklabels(["clock rule\nsunset + 27 min", "light rule\nvis_norm < 0.06"], fontsize=8.5)
b.set_ylim(1.6, -0.6); b.set_xlim(-8, 5); b.grid(axis="y", visible=False); b.set_xlabel("error vs real all-in (min)")
b.set_title("b) Gate-time rule error", fontsize=9.5)
fig.suptitle("Figure 8. SIMULATED: predicting hen bedtime (500 evenings)", x=0.02, ha="left", fontsize=10.5, fontweight="bold", y=1.03)
fig.savefig(OUT + "fig8_sim_bedtime.png", bbox_inches="tight"); plt.close(fig)
print("ok")
