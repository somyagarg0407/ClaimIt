import assert from "node:assert/strict";
import { createNotificationSyncController } from "./notificationHelpers.js";

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✓  ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`  ✗  ${name}`);
    console.error(`     ${err.message}`);
    failed += 1;
  }
}

console.log("\n--- PERF-02 Notification Sync & Deduplication Tests ---");

await test("1. Concurrent refreshUnreadCount calls deduplicate into 1 network request", async () => {
  let calls = 0;
  let clock = 1000;
  const ctrl = createNotificationSyncController({
    nowFn: () => clock,
    requestFn: async (ep) => {
      calls += 1;
      assert.equal(ep, "/notifications/unread-count");
      await new Promise((r) => setTimeout(r, 15));
      return { unreadCount: 4 };
    },
  });

  const [c1, c2, c3] = await Promise.all([
    ctrl.refreshUnreadCount("tok-1", { force: true }),
    ctrl.refreshUnreadCount("tok-1", { force: true }),
    ctrl.refreshUnreadCount("tok-1"),
  ]);
  assert.equal(calls, 1);
  assert.equal(c1, 4);
  assert.equal(c2, 4);
  assert.equal(c3, 4);
});

await test("2. Window focus within cooldown window skips redundant /unread-count request", async () => {
  let calls = 0;
  let clock = 10000;
  const ctrl = createNotificationSyncController({
    nowFn: () => clock,
    cooldownMs: 15000,
    requestFn: async () => {
      calls += 1;
      return { unreadCount: 2 };
    },
  });

  await ctrl.refreshUnreadCount("tok-1", { force: true });
  assert.equal(calls, 1);

  // Within 15s cooldown -> skipped
  clock += 5000;
  const cachedCount = await ctrl.refreshUnreadCount("tok-1");
  assert.equal(cachedCount, 2);
  assert.equal(calls, 1);

  // After 15s cooldown expires -> executes fresh fetch
  clock += 11000;
  await ctrl.refreshUnreadCount("tok-1");
  assert.equal(calls, 2);
});

await test("3. refreshNotifications calls only /notifications?limit=5&page=1 and updates unreadCount", async () => {
  const endpoints = [];
  let latestUnread = null;
  let latestRecent = null;
  const ctrl = createNotificationSyncController({
    onUnreadChange: (n) => {
      latestUnread = n;
    },
    onRecentChange: (list) => {
      latestRecent = list;
    },
    requestFn: async (ep) => {
      endpoints.push(ep);
      return {
        unreadCount: 7,
        notifications: [{ _id: "n1", title: "Reminder" }],
      };
    },
  });

  await ctrl.refreshNotifications("tok-1");
  assert.deepEqual(endpoints, ["/notifications?limit=5&page=1"]);
  assert.equal(latestUnread, 7);
  assert.equal(latestRecent.length, 1);
});

await test("4. setUnreadCount synchronizes cooldown timestamp and avoids follow-up re-fetch", async () => {
  let calls = 0;
  let clock = 50000;
  const ctrl = createNotificationSyncController({
    nowFn: () => clock,
    cooldownMs: 15000,
    requestFn: async () => {
      calls += 1;
      return { unreadCount: 9 };
    },
  });

  ctrl.setUnreadCount(3);
  assert.equal(ctrl.getUnreadCount(), 3);

  clock += 2000;
  const count = await ctrl.refreshUnreadCount("tok-1");
  assert.equal(count, 3);
  assert.equal(calls, 0);
});

await test("5. Missing token resets state cleanly without network requests", async () => {
  let calls = 0;
  const ctrl = createNotificationSyncController({
    requestFn: async () => {
      calls += 1;
      return {};
    },
  });

  ctrl.setUnreadCount(5);
  await ctrl.refreshNotifications(null);
  assert.equal(ctrl.getUnreadCount(), 0);
  assert.equal(calls, 0);
});

console.log(`\nPERF-02 Notification Dedupe tests complete: ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
