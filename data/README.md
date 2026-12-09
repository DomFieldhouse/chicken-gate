# Data

`event-logs/` holds the raw logs written by the ESP32 to its flash (`events.csv`), one file per download.
Each row is `time,ms,type,detail,inside`: wall-clock time, the board's millisecond timer, the event type,
its detail, and the board's count of hens inside after the event. `BEAM` rows are the raw beam edges
(`O`/`I` = outer/inner, `BROKEN`/`CLEAR`), which is what makes every replay in the report possible.

| File | Contents | Firmware |
| --- | --- | --- |
| `events (1).csv` | 22 Nov evening with our three hens (15:06 to 16:30), untimed tests after the 18:05 restart, and lab run 1 (27 Nov) | v1 |
| `events (2).csv` to `events (4).csv` | Lab runs 2 to 4 (27 Nov), including 12 close pairs in run 4 | v1, v2 |
| `events (5).csv` | 2 Dec bench test of counting and logging (not hen data) | not recorded in the log |

A second evening of hen data was recorded but its log file was corrupted, so it is not included.
