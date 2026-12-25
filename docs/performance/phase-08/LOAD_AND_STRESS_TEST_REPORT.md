# LOAD AND STRESS TEST REPORT — PHASE 08

## 1. Test Environment & Methodology
- **Tool:** Custom zero-dependency Node `v24.15.0` HTTP runner (`http.request` with `Accept-Encoding: br, gzip`, `perf_hooks.performance.now()`).
- **Environment:** Windows 11 Home, localhost `127.0.0.1`, Express `5.2.1`, local MongoDB `127.0.0.1:27017` (`claimit_perf_scale_08`, dropped cleanly after run).
- **Synthetic Dataset:** `200` schemes (padded `fullDescription` ~12x, `180` Active / `20` Closed), `1` verified test user, `30` claims, `30` saved schemes, `100` notifications, `1` conversation (`150` messages).
- **Condition:** `4` warmup requests followed by `50` measured requests per scenario across `1`, `5`, `10`, and `25` concurrent workers. `AUTH_RATE_LIMIT_MAX=5000` set strictly in isolated test script (zero production rate-limit logic modified).

## 2. Controlled Load & Latency Results (Before vs. After Phase 08)

| Endpoint | VUs | Before Avg / p95 / p99 (ms) | After Avg / p95 / p99 (ms) | Before -> After RPS | Wire Bytes (B) | Err |
|---|---:|---|---|---|---|---:|
| `/health` | 1 | `0.70 / 1.48 / 1.61` | `0.81 / 1.39 / 1.63` | `1415.1 -> 1230.6` | `69 -> 69` | `0%` |
| `/health` | 5 | `2.13 / 4.71 / 4.86` | `2.68 / 5.34 / 5.61` | `2286.0 -> 1826.8` | `69 -> 69` | `0%` |
| `/health` | 10 | `5.91 / 13.48 / 13.63` | **`4.08 / 7.27 / 7.35`** | `1592.7 -> 2341.1` | `69 -> 69` | `0%` |
| `/health` | 25 | `10.02 / 16.53 / 17.05` | `16.12 / 26.75 / 27.43` | `2252.6 -> 1390.9` | `69 -> 69` | `0%` |
| `/schemes?page=1&limit=9` | 1 | `2.93 / 3.86 / 4.48` | `3.23 / 4.55 / 5.41` | `341.0 -> 309.4` | **`3,649 -> 1,175`** (`br`) | `0%` |
| `/schemes?page=1&limit=9` | 5 | `12.12 / 13.67 / 14.14` | **`10.97 / 14.29 / 16.60`** | `409.9 -> 449.2` | `3,649 -> 1,175` | `0%` |
| `/schemes?page=1&limit=9` | 10 | `17.10 / 28.58 / 31.53` | `20.96 / 27.38 / 29.03` | `549.8 -> 467.0` | `3,649 -> 1,175` | `0%` |
| `/schemes?page=1&limit=9` | 25 | `38.31 / 57.67 / 61.50` | `47.81 / 74.01 / 75.19` | `598.2 -> 504.2` | `3,649 -> 1,175` | `0%` |
| **`/eligibility`** | 1 | `12.08 / 20.64 / 25.25` | **`9.33 / 11.47 / 13.09`** | `82.8 -> 107.2` (`+29.5%`) | **`34,729 -> 1,177`** (`br`) | `0%` |
| **`/eligibility`** | 5 | `56.12 / 69.50 / 69.82` | **`28.71 / 36.60 / 36.88`** | `89.0 -> 173.9` (`+95.4%`) | `34,729 -> 1,177` | `0%` |
| **`/eligibility`** | 10 | `92.83 / 122.15 / 122.28` | **`48.71 / 67.86 / 68.29`** | `107.5 -> 203.5` (`+89.3%`) | `34,729 -> 1,177` | `0%` |
| **`/eligibility`** | 25 | `239.82 / 276.19 / 295.43` | **`162.46 / 184.84 / 192.76`** | `99.2 -> 148.3` (`+49.5%`) | `34,729 -> 1,177` | `0%` |
| `/notifications/unread-count` | 1 | `2.95 / 4.13 / 5.89` | **`2.25 / 3.13 / 3.19`** | `339.4 -> 443.8` | `33 -> 33` | `0%` |
| `/notifications/unread-count` | 10 | `18.10 / 20.07 / 20.61` | **`12.01 / 14.58 / 14.68`** | `548.2 -> 812.5` (`+48.2%`) | `33 -> 33` | `0%` |
| `/ai/conversations/:id` | 1 | `5.64 / 8.39 / 11.48` | **`3.66 / 4.73 / 5.11`** | `177.1 -> 273.5` (`+54.4%`) | **`34,824 -> 1,164`** (`br`) | `0%` |
| `/ai/conversations/:id` | 10 | `35.59 / 39.31 / 39.66` | **`29.52 / 36.59 / 37.03`** | `279.5 -> 337.0` (`+20.6%`) | `34,824 -> 1,164` | `0%` |

## 3. Process Memory & Bottleneck Analysis
- **Memory after benchmark run:** RSS `318.2 MB` → **`261.8 MB`** (`-17.7%`), Heap Used `127.8 MB` → **`93.8 MB`** (`-26.6%`).
- **Error Rate / Timeouts:** **`0%` errors, `0` timeouts** across every load tier (`1`, `5`, `10`, `25` VUs).
- **Primary Remaining Bottleneck:** Single-process Node event-loop CPU for Brotli compression at 25+ concurrent users on localhost loopback, and synchronous eligibility evaluation loop over all active schemes when catalog scales to `1,000+` schemes. Higher stress levels (`50`/`100`/`200` VUs) require multi-core/staging benchmarking (`Phase 09`).
