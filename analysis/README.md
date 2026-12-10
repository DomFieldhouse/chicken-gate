# Analysis

Python scripts that replay the logged beam edges through the firmware's crossing logic, so any hold time
can be tested on every recorded crossing without touching the board.

```
pip install pandas numpy matplotlib
cd analysis
python sweep_fine.py      # replays all logs at hold times 100 to 3000 ms -> timing_sweep.csv
python timing_chart.py    # draws the hold-time figure (Fig. A1) from timing_sweep.csv
```

- `common.py`: log loader and the `replay()` state machine (the same rules as the firmware).
- `run1.py`, `sweep_fine.py`: the field and lab replays and the hold-time sweep.
- `charts.py`: report figures from `rawdata.json`.
- `sweep_all.csv`, `transit.json`, `timing_sweep.csv`, `rawdata.json`: outputs used in the report.
