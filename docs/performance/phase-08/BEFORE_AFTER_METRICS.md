# BEFORE / AFTER PERFORMANCE METRICS — PHASE 08

## 1. Frontend Build & Assets
| Metric | Before (Phase 08.1 Baseline) | After (Phase 08 Final) | Difference |
|---|---:|---:|---:|
| Initial Preloaded JS (`dist/index.html`) | `437.32 kB` | **`346.47 kB`** | **`-90.85 kB` (`-20.78%`)** |
| Gzipped Initial JS | `139.19 kB` | **`111.71 kB`** | **`-27.48 kB` (`-19.74%`)** |
| Total JS (`dist/assets/*.js`) | `783.65 kB` (`54` chunks) | `788.14 kB` (`59` chunks) | `+4.49 kB` (`domMax` split async) |
| Total CSS (`dist/assets/*.css`) | `79.75 kB` (`14.13 kB` gzip) | `79.79 kB` (`14.13 kB` gzip) | `+0.04 kB` (`0.00 kB` gzip) |
| Largest JS Chunk | `133.51 kB` (`index`) | `135.60 kB` (`index`) | `+2.09 kB` |
| Vite Production Build Time | `3.39 s` | **`1.91 s`** | **`-1.48 s` (`-43.7%`)** |
| Founder Image Asset (`front/public/`) | `183,137 B` (`768x1024` JPG) | **`68,534 B` (`680x907` WebP)** / `91,168 B` JPG | **`-62.6%` WebP / `-50.2%` JPG** |

## 2. Chrome CDP Web Vitals (`vite preview`, Cold Cache)
| Route & Device | Metric | Before Stage 2 | After Stage 2 | Change |
|---|---|---:|---:|---:|
| `/` Mobile (390x844, 4x CPU) | FCP / LCP / TBT-approx | `956 ms` / `956 ms` / `1040 ms` | **`904 ms` / `904 ms` / `788 ms`** | **`-5.4%` / `-5.4%` / `-24.2%`** |
| `/about` Mobile (390x844, 4x CPU) | Image Wire Transfer | `179.9 KB` | **`68.0 KB`** | **`-62.2%`** |
| `/about` Mobile (390x844, 4x CPU) | Page Wire Transfer | `459.1 KB` | **`347.4 KB`** | **`-24.3%`** |
| `/about` Mobile (390x844, 4x CPU) | CLS / LCP / FCP | `0.4076` / `2436 ms` / `1140 ms` | **`0.0000` / `1560 ms` / `420 ms`** | **`-100%` / `-36.0%` / `-63.2%`** |

## 3. Backend Scale Benchmark & Wire Size (`200` Schemes Synthetic Scale)
| Metric | Before Phase 08 | After Phase 08 | Change |
|---|---:|---:|---:|
| `/eligibility` Wire Size | `34,729 B` (`none`) | **`1,177 B`** (`br`) | **`-96.6%`** |
| `/eligibility` 10-VU Avg / p95 / RPS | `92.83 ms` / `122.15 ms` / `107.5` | **`48.71 ms` / `67.86 ms` / `203.5`** | **`-47.5%` lat / `+89.3%` RPS** |
| `/eligibility` 25-VU Avg / p95 / RPS | `239.82 ms` / `276.19 ms` / `99.2` | **`162.46 ms` / `184.84 ms` / `148.3`** | **`-32.3%` lat / `+49.5%` RPS** |
| `/claims` Wire Size | `29,191 B` (`none`) | **`2,781 B`** (`br`) | **`-90.5%`** |
| `/saved-schemes` Wire Size | `11,588 B` (`none`) | **`1,228 B`** (`br`) | **`-89.4%`** |
| `/notifications?limit=20` Wire Size | `12,053 B` (`none`) | **`920 B`** (`br`) | **`-92.4%`** |
| `/notifications/unread-count` 10-VU Avg / RPS | `18.10 ms` / `548.2` | **`12.01 ms` / `812.5`** | **`-33.6%` lat / `+48.2%` RPS** |
| `/ai/conversations/:id` Wire Size | `34,824 B` (`none`) | **`1,164 B`** (`br`) | **`-96.7%`** |
| Node Benchmark RSS / Heap Used | `318.2 MB` / `127.8 MB` | **`261.8 MB` / `93.8 MB`** | **`-17.7%` / `-26.6%`** |

## 4. MongoDB Query Execution Plans
| Query | Before Stage (Docs Examined) | After Stage (Docs Examined) |
|---|---|---|
| `Scheme.find(Active).sort({createdAt:-1}).limit(9)` | `SORT <- COLLSCAN` (`200`) | **`LIMIT <- FETCH <- IXSCAN` (`9`)** |
| `Scheme.find(Active+endDate)` (Eligibility) | `COLLSCAN` (`200`) | **`FETCH <- OR <- IXSCAN` (`132`)** |
| `Notification.find(user,!isDeleted).sort({createdAt:-1}).limit(20)` | `SORT <- FETCH <- IXSCAN` (`100`) | **`LIMIT <- FETCH <- IXSCAN` (`20`)** |
| `Claim.find(user).sort({updatedAt:-1})` | `SORT <- FETCH <- IXSCAN` (`30`) | **`FETCH <- IXSCAN` (`30`)** |
| `SavedScheme.find(user).sort({createdAt:-1})` | `SORT <- FETCH <- IXSCAN` (`30`) | **`FETCH <- IXSCAN` (`30`)** |
| `ChatMessage.find(conv,user).sort({createdAt:-1,_id:-1}).limit(100)` | `SORT <- FETCH <- IXSCAN` (`150`) | **`LIMIT <- FETCH <- IXSCAN` (`100`)** |
