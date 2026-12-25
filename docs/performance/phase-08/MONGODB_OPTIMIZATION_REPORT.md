# MONGODB OPTIMIZATION REPORT — PHASE 08

## 1. Index Changes Implemented
| Model | Added / Updated Indexes | Retained Indexes | Redundant Prefixes Removed | Query Supported |
|---|---|---|---|---|
| **Scheme** | `{ "application.status": 1, createdAt: -1 }` | `_id` | None | `GET /api/schemes` active newest listing |
| **Scheme** | `{ "application.status": 1, "application.endDate": 1, "application.deadlineType": 1 }` | — | — | `getEligibleSchemes` & active-window filtering |
| **Scheme** | `{ "application.status": 1, category: 1, createdAt: -1 }` | — | — | Category discovery filter + newest sort |
| **Scheme** | `{ "application.status": 1, featured: 1, createdAt: -1 }` | — | — | Featured scheme filtering |
| **Scheme** | `{ "application.status": 1, "application.deadlineVerified": 1, "application.endDate": 1 }` | — | — | Scheduler deadline/extension sweeps |
| **Claim** | `{ user: 1, updatedAt: -1, _id: -1 }`, `{ status: 1, updatedAt: 1 }` | `{ user: 1, scheme: 1 }` (`unique`) | None | `getMyClaims` sorted list & scheduler follow-up sweep |
| **SavedScheme** | `{ user: 1, createdAt: -1, _id: -1 }` | `{ user: 1, scheme: 1 }` (`unique`) | None | `getSavedSchemes` sorted list |
| **Notification** | `{ user: 1, createdAt: -1, _id: -1, isDeleted: 1 }` (ESR), `{ user: 1, isRead: 1, isDeleted: 1 }`, `{ user: 1, claim: 1 }` | `{ user: 1, dedupeKey: 1 }` (`unique`), `{ user: 1, category: 1, createdAt: -1 }` | `user` single-field `index: true`, `isDeleted` single-field `index: true`, `{ user: 1, isRead: 1, createdAt: -1 }` | Paginated notification list (`SORT` eliminated), unread count, claim cleanup |
| **Conversation** | `{ user: 1, lastMessageAt: -1, updatedAt: -1, _id: -1 }` | `{ user: 1, _id: 1 }` | `user` & `lastMessageAt` single-field `index: true` | `listConversations` sorted without `SORT` |
| **ChatMessage** | `{ user: 1, conversation: 1, createdAt: -1, _id: -1 }` | `{ conversation: 1, createdAt: 1 }`, unique partial `clientMessageId` | `conversation` & `user` single-field `index: true` | `getConversationWithMessages` & context tail |
| **EmailDelivery** | `{ user: 1, notification: 1, status: 1 }` | `{ user: 1, dedupeKey: 1 }` (`unique`), `{ status: 1, nextRetryAt: 1 }` | `user` & `status` single-field `index: true` | Claim deletion pending-email cleanup |

## 2. Measured `.explain("executionStats")` Comparison (`200` Schemes Synthetic DB)
| Query | Before Stage | Before Docs / Keys | After Stage | After Docs / Keys | Result |
|---|---|---:|---|---:|---|
| `Scheme.find(Active,sort:createdAt:-1).limit(9)` | `SORT <- COLLSCAN` | `200` / `0` | **`LIMIT <- FETCH <- IXSCAN`** | **`9` / `9`** | **`-95.5%` docs scanned; `SORT` eliminated** |
| `Scheme.find(Active+endDate)` (Eligibility) | `COLLSCAN` | `200` / `0` | **`FETCH <- OR <- IXSCAN`** | **`132` / `140`** | **Index scan skips Closed schemes** |
| `Claim.find(user).sort(updatedAt:-1)` | `SORT <- FETCH <- IXSCAN` | `30` / `30` | **`FETCH <- IXSCAN`** | `30` / `30` | **`SORT` stage eliminated** |
| `SavedScheme.find(user).sort(createdAt:-1)` | `SORT <- FETCH <- IXSCAN` | `30` / `30` | **`FETCH <- IXSCAN`** | `30` / `30` | **`SORT` stage eliminated** |
| `Notification.find(user,!isDeleted).sort(createdAt:-1).limit(20)` | `SORT <- FETCH <- IXSCAN` | `100` / `100` | **`LIMIT <- FETCH <- IXSCAN`** | **`20` / `20`** | **`-80.0%` docs examined; `SORT` eliminated** |
| `ChatMessage.find(conv,user).sort(createdAt:-1,_id:-1).limit(100)` | `SORT <- FETCH <- IXSCAN` | `150` / `150` | **`LIMIT <- FETCH <- IXSCAN`** | **`100` / `100`** | **`-33.3%` docs examined; `SORT` eliminated** |
| `Notification.countDocuments(user,isRead:false,!isDeleted)` | `FETCH <- IXSCAN` | `66` / `66` | `FETCH <- IXSCAN` | `66` / `67` | Latency improved `-33.6%` (`18.1 -> 12.0 ms` @10 VUs); `$ne: true` prevents covered `COUNT_SCAN` |

## 3. Dataset Limitations
- Local benchmark used `200` cloned schemes (`20` Closed, `180` Active), `30` claims, `100` notifications, and `150` chat messages. Unanchored `$regex` searches (`GET /schemes?search=`) cannot use B-tree prefix indexes at `10,000+` scheme scale and remain a candidate for Atlas Text/Search indexing if the catalog scales substantially.
