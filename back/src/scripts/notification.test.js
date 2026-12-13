/**
 * notification.test.js
 *
 * Comprehensive unit + integration tests for ClaimIt's In-App + Email Notification System:
 * Covers TEST 1 through TEST 10, email verification, preferences persistence,
 * HTML email templates, header injection safety, pagination, filtering,
 * deadline scheduler, follow-up scheduler, and limited email retries.
 *
 * Run: node src/scripts/notification.test.js (from back/)
 */

const assert = require("assert");
const http = require("http");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

const { resolveSafeTestMongoUri } = require("./testDbGuard");

process.env.JWT_SECRET = process.env.JWT_SECRET || "claimit_test_jwt_secret";
process.env.CLIENT_URL = "http://localhost:5173";
const TEST_MONGO_URI = resolveSafeTestMongoUri(
  "mongodb://127.0.0.1:27017/claimit_test_notifications"
);

const app = require("../app");
const User = require("../models/User.model");
const Scheme = require("../models/Scheme.model");
const Claim = require("../models/Claim.model");
const Notification = require("../models/Notification.model");
const EmailDelivery = require("../models/EmailDelivery.model");
const {
  buildNotificationEmail,
  sanitizeHeaderText,
} = require("../templates/emailTemplates");
const emailService = require("../services/email.service");
const {
  attemptEmailDelivery,
  processPendingEmailRetries,
} = require("../services/notification.service");
const {
  runDeadlineRemindersJob,
  runFollowUpRemindersJob,
} = require("../services/scheduler.service");
const {
  _internal: { createEmailVerificationToken },
} = require("../controllers/auth.controller");

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✓  ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗  ${name}`);
    console.error(`       ${err.stack || err.message}`);
    failed++;
  }
}

async function api(baseUrl, path, { method = "GET", token, body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

function waitTick(ms = 60) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run() {
  console.log("\n--- UNIT TESTS: Email Templates & Security ---");

  await test("T-Template-1: HTML email escapes user/scheme inputs and includes ClaimIt branding & CTA", () => {
    const out = buildNotificationEmail({
      userName: 'Aarav <script>alert("xss")</script>',
      schemeName: "PM-KISAN & Support",
      category: "Document Reminders",
      title: "Documents Pending",
      message: "You still have 2 documents to prepare.",
      actionLabel: "View My Application",
      actionUrl: "/my-claims/abc123",
      subject: "Documents Pending\r\nBcc: attacker@evil.com",
    });

    assert(!out.subject.includes("\r") && !out.subject.includes("\n"));
    assert(!out.html.includes("<script>"));
    assert(out.html.includes("ClaimIt"));
    assert(out.html.includes("PM-KISAN &amp; Support"));
    assert(out.html.includes("http://localhost:5173/my-claims/abc123"));
    assert(out.html.includes("View My Application"));
  });

  await test("T-Template-2: sanitizeHeaderText strips CRLF injection attempts", () => {
    assert.strictEqual(
      sanitizeHeaderText("Hello\r\nBcc: evil@example.com\n"),
      "Hello Bcc: evil@example.com"
    );
  });

  console.log("\n--- INTEGRATION TESTS: Notifications, Email, Preferences & Scheduler ---");

  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.dropDatabase();

  const sentEmails = [];
  let failEmailSending = false;

  emailService.setTransporterForTesting({
    sendMail: async (mailOptions) => {
      if (failEmailSending) {
        throw new Error("Simulated SMTP connection timeout");
      }
      sentEmails.push(mailOptions);
      return {
        messageId: `<mock-${sentEmails.length}@claimit.test>`,
        accepted: [mailOptions.to],
      };
    },
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api`;

  try {
    // Setup users: Verified User A, Unverified User C, Other User B
    const { rawToken, tokenHash, expiresAt } = createEmailVerificationToken();

    const userA = await User.create({
      fullName: "Verified Citizen",
      email: "verified@example.com",
      password: "hashedpassword",
      emailVerified: false,
      emailVerificationTokenHash: tokenHash,
      emailVerificationExpiresAt: expiresAt,
    });

    const userB = await User.create({
      fullName: "Other User",
      email: "other@example.com",
      password: "hashedpassword",
      emailVerified: true,
    });

    const userC = await User.create({
      fullName: "Unverified User",
      email: "unverified@example.com",
      password: "hashedpassword",
      emailVerified: false,
    });

    const tokenA = jwt.sign({ _id: userA._id }, process.env.JWT_SECRET, {
      expiresIn: "1h",
    });
    const tokenB = jwt.sign({ _id: userB._id }, process.env.JWT_SECRET, {
      expiresIn: "1h",
    });
    const tokenC = jwt.sign({ _id: userC._id }, process.env.JWT_SECRET, {
      expiresIn: "1h",
    });

    const now = new Date();
    const threeDaysFromNow = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
    const expiredDate = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);

    const scheme1 = await Scheme.create({
      name: "PM-KISAN Test Scheme",
      estimatedBenefit: "₹6,000/yr",
      category: ["Farmers"],
      eligibility: {},
      requiredDocuments: ["Aadhaar Card", "Land Record", "Bank Passbook"],
      application: {
        endDate: threeDaysFromNow,
        processingTime: "15 days",
        status: "Active",
      },
      description: { shortDescription: "Short", fullDescription: "Full" },
      department: "Ministry of Agriculture",
      officialLinks: {
        officialWebsite: "https://pmkisan.gov.in",
        applicationPortal: "https://pmkisan.gov.in",
      },
      tags: ["farmers"],
    });

    const schemeExpired = await Scheme.create({
      name: "Expired Deadline Scheme",
      estimatedBenefit: "₹5,000",
      category: ["Education"],
      eligibility: {},
      requiredDocuments: [],
      application: {
        endDate: expiredDate,
        status: "Active",
      },
      description: { shortDescription: "Short", fullDescription: "Full" },
      department: "Ministry of Education",
      officialLinks: {
        officialWebsite: "https://example.gov.in",
        applicationPortal: "https://example.gov.in",
      },
      tags: ["education"],
    });

    await test("Verify email flow marks user emailVerified = true", async () => {
      const verifyRes = await api(
        baseUrl,
        `/auth/verify-email?token=${encodeURIComponent(rawToken)}`
      );
      assert.strictEqual(verifyRes.status, 200);
      assert.strictEqual(verifyRes.data.emailVerified, true);

      const refreshed = await User.findById(userA._id);
      assert.strictEqual(refreshed.emailVerified, true);
    });

    let claimA = null;

    await test("TEST 1 & 2: Start tracking scheme -> claim created, in-app + email sent, and pending docs (3) reminder created", async () => {
      const beforeEmails = sentEmails.length;
      const createRes = await api(baseUrl, "/claims", {
        method: "POST",
        token: tokenA,
        body: { schemeId: scheme1._id },
      });
      assert.strictEqual(createRes.status, 201);
      claimA = createRes.data.claim;

      await waitTick(100);

      const notifRes = await api(baseUrl, "/notifications", { token: tokenA });
      assert.strictEqual(notifRes.status, 200);
      assert.strictEqual(notifRes.data.unreadCount, 2);

      const titles = notifRes.data.notifications.map((n) => n.title);
      assert(titles.includes(`You're now tracking ${scheme1.name}`));
      assert(titles.includes("Documents Pending"));

      const pendingNotif = notifRes.data.notifications.find(
        (n) => n.title === "Documents Pending"
      );
      assert(pendingNotif.message.includes("3 documents"));

      // Emails sent to verified registered email
      assert.strictEqual(sentEmails.length, beforeEmails + 2);
      assert(sentEmails.every((m) => m.to === "verified@example.com"));
    });

    await test("Unverified user does NOT receive email notifications (in-app only)", async () => {
      const beforeEmails = sentEmails.length;
      const res = await api(baseUrl, "/claims", {
        method: "POST",
        token: tokenC,
        body: { schemeId: scheme1._id },
      });
      assert.strictEqual(res.status, 201);

      await waitTick(80);
      assert.strictEqual(sentEmails.length, beforeEmails);

      const notifRes = await api(baseUrl, "/notifications", { token: tokenC });
      assert.strictEqual(notifRes.data.unreadCount, 2);
    });

    await test("TEST 3: Marking 1 of 3 docs Ready updates checklist without spamming notifications", async () => {
      const beforeNotifs = await Notification.countDocuments({ user: userA._id });
      const doc1 = claimA.documents[0];

      const res = await api(
        baseUrl,
        `/claims/${claimA._id}/documents/${doc1._id}`,
        {
          method: "PATCH",
          token: tokenA,
          body: { status: "Ready" },
        }
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.claim.documents[0].status, "Ready");

      const afterNotifs = await Notification.countDocuments({ user: userA._id });
      assert.strictEqual(afterNotifs, beforeNotifs);
    });

    await test("TEST 4: Marking remaining docs Ready triggers checklist completion notification", async () => {
      const doc2 = claimA.documents[1];
      const doc3 = claimA.documents[2];

      await api(baseUrl, `/claims/${claimA._id}/documents/${doc2._id}`, {
        method: "PATCH",
        token: tokenA,
        body: { status: "Ready" },
      });

      const res3 = await api(
        baseUrl,
        `/claims/${claimA._id}/documents/${doc3._id}`,
        {
          method: "PATCH",
          token: tokenA,
          body: { status: "Ready" },
        }
      );
      assert.strictEqual(res3.status, 200);

      await waitTick(80);

      const notifRes = await api(baseUrl, "/notifications", { token: tokenA });
      const completeNotif = notifRes.data.notifications.find(
        (n) => n.title === "Your document checklist is complete."
      );
      assert(completeNotif, "Expected checklist completion notification");
      assert(
        completeNotif.message.toLowerCase().includes("does not submit"),
        "Expected clear note that ready does not mean submitted"
      );
    });

    await test("TEST 6: Deadline 3 days away sends exactly one reminder & ignores expired/submitted", async () => {
      // Create claim on expired scheme for userA to verify expired deadlines are ignored
      await api(baseUrl, "/claims", {
        method: "POST",
        token: tokenA,
        body: { schemeId: schemeExpired._id },
      });

      const run1 = await runDeadlineRemindersJob(now, { skipLock: true });
      assert(run1.notified >= 1);

      await waitTick(80);

      const deadlineNotifs1 = await Notification.find({
        user: userA._id,
        category: "Deadline Reminders",
      });
      assert.strictEqual(deadlineNotifs1.length, 1);
      assert.strictEqual(deadlineNotifs1[0].title, "Application Deadline Approaching");

      // Re-run scheduler -> must NOT duplicate
      const run2 = await runDeadlineRemindersJob(now, { skipLock: true });
      assert.strictEqual(run2.notified, 0);

      const deadlineNotifs2 = await Notification.find({
        user: userA._id,
        category: "Deadline Reminders",
      });
      assert.strictEqual(deadlineNotifs2.length, 1);
    });

    await test("TEST 5: Marking application Submitted without Application ID generates status + missing ID notifications", async () => {
      const res = await api(baseUrl, `/claims/${claimA._id}/status`, {
        method: "PATCH",
        token: tokenA,
        body: { status: "Application Submitted" },
      });
      assert.strictEqual(res.status, 200);

      await waitTick(80);

      const notifRes = await api(baseUrl, "/notifications", { token: tokenA });
      const titles = notifRes.data.notifications.map((n) => n.title);
      assert(titles.includes("Application Status Updated"));
      assert(titles.includes("Don't forget your application reference number."));
    });

    await test("Follow-up scheduler notifies stale Application Submitted claims once per 7-day bucket", async () => {
      const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
      await Claim.updateOne(
        { _id: claimA._id },
        { $set: { updatedAt: eightDaysAgo } },
        { timestamps: false }
      );

      const r1 = await runFollowUpRemindersJob(new Date(), { skipLock: true });
      assert(r1.notified >= 1);

      const r2 = await runFollowUpRemindersJob(new Date(), { skipLock: true });
      assert.strictEqual(r2.notified, 0);

      const followUps = await Notification.find({
        user: userA._id,
        category: "Follow-up Reminders",
      });
      assert.strictEqual(followUps.length, 1);
    });

    await test("TEST 7 & Settings Persistence: Disabling email continues in-app without queuing email", async () => {
      const prefRes = await api(baseUrl, "/users/preferences", {
        method: "PATCH",
        token: tokenA,
        body: {
          notificationPreferences: {
            applicationUpdates: { inApp: true, email: false },
          },
        },
      });
      assert.strictEqual(prefRes.status, 200);
      assert.strictEqual(
        prefRes.data.notificationPreferences.applicationUpdates.email,
        false
      );

      const getPref = await api(baseUrl, "/users/preferences", { token: tokenA });
      assert.strictEqual(
        getPref.data.notificationPreferences.applicationUpdates.email,
        false
      );

      const beforeDeliveries = await EmailDelivery.countDocuments({ user: userA._id });
      const beforeNotifs = await Notification.countDocuments({ user: userA._id });

      const statusRes = await api(baseUrl, `/claims/${claimA._id}/status`, {
        method: "PATCH",
        token: tokenA,
        body: { status: "Under Review" },
      });
      assert.strictEqual(statusRes.status, 200);

      await waitTick(80);

      const afterNotifs = await Notification.countDocuments({ user: userA._id });
      const afterDeliveries = await EmailDelivery.countDocuments({ user: userA._id });

      assert.strictEqual(afterNotifs, beforeNotifs + 1);
      assert.strictEqual(afterDeliveries, beforeDeliveries);
    });

    await test("TEST 8: Email provider failure does not break claim update & records limited retries", async () => {
      // Re-enable email for applicationUpdates
      await api(baseUrl, "/users/preferences", {
        method: "PATCH",
        token: tokenA,
        body: {
          notificationPreferences: {
            applicationUpdates: { inApp: true, email: true },
          },
        },
      });

      failEmailSending = true;

      const statusRes = await api(baseUrl, `/claims/${claimA._id}/status`, {
        method: "PATCH",
        token: tokenA,
        body: { status: "Approved" },
      });
      // Claim update MUST succeed even when SMTP fails
      assert.strictEqual(statusRes.status, 200);
      assert.strictEqual(statusRes.data.claim.status, "Approved");

      await waitTick(100);

      const failedDelivery = await EmailDelivery.findOne({
        user: userA._id,
        subject: /Approved/,
      });
      assert(failedDelivery, "Expected EmailDelivery record to exist");
      assert.strictEqual(failedDelivery.attemptCount, 1);
      assert.strictEqual(failedDelivery.status, "Pending");
      assert(failedDelivery.lastError.includes("Simulated SMTP"));
      assert(failedDelivery.nextRetryAt !== null);

      // Force nextRetryAt to past and run retry sweep -> attempt 2
      failedDelivery.nextRetryAt = new Date(Date.now() - 1000);
      await failedDelivery.save();
      await processPendingEmailRetries(new Date());

      const afterRetry2 = await EmailDelivery.findById(failedDelivery._id);
      assert.strictEqual(afterRetry2.attemptCount, 2);
      assert.strictEqual(afterRetry2.status, "Pending");

      // Attempt 3 (maxAttempts = 3) -> transitions to permanent Failed and stops retrying
      afterRetry2.nextRetryAt = new Date(Date.now() - 1000);
      await afterRetry2.save();
      await processPendingEmailRetries(new Date());

      const afterRetry3 = await EmailDelivery.findById(failedDelivery._id);
      assert.strictEqual(afterRetry3.attemptCount, 3);
      assert.strictEqual(afterRetry3.status, "Failed");
      assert.strictEqual(afterRetry3.nextRetryAt, null);

      // Ensure no duplicate in-app notification was created on retries
      const approvedNotifs = await Notification.find({
        user: userA._id,
        message: /Approved/i,
      });
      assert.strictEqual(approvedNotifs.length, 1);

      failEmailSending = false;
    });

    await test("TEST 9: Marking notification as read decreases unread count + pagination & filtering work", async () => {
      const listRes = await api(baseUrl, "/notifications?filter=unread&limit=2&page=1", {
        token: tokenA,
      });
      assert.strictEqual(listRes.status, 200);
      assert.strictEqual(listRes.data.notifications.length, 2);
      assert(listRes.data.pagination.totalPages >= 2);

      const initialUnread = listRes.data.unreadCount;
      const targetId = listRes.data.notifications[0]._id;

      const readRes = await api(baseUrl, `/notifications/${targetId}/read`, {
        method: "PATCH",
        token: tokenA,
      });
      assert.strictEqual(readRes.status, 200);
      assert.strictEqual(readRes.data.unreadCount, initialUnread - 1);

      const readFilter = await api(baseUrl, "/notifications?filter=read", {
        token: tokenA,
      });
      assert.strictEqual(readFilter.status, 200);
      assert(readFilter.data.notifications.some((n) => n._id === targetId));
    });

    await test("TEST 10: User B cannot access, mark read, or delete User A's notification (403)", async () => {
      const listA = await api(baseUrl, "/notifications", { token: tokenA });
      const notifId = listA.data.notifications[0]._id;

      const markB = await api(baseUrl, `/notifications/${notifId}/read`, {
        method: "PATCH",
        token: tokenB,
      });
      assert.strictEqual(markB.status, 403);

      const delB = await api(baseUrl, `/notifications/${notifId}`, {
        method: "DELETE",
        token: tokenB,
      });
      assert.strictEqual(delB.status, 403);
    });

    await test("Mark-all read and clear-read work cleanly", async () => {
      const markAll = await api(baseUrl, "/notifications/read-all", {
        method: "PATCH",
        token: tokenA,
      });
      assert.strictEqual(markAll.status, 200);
      assert.strictEqual(markAll.data.unreadCount, 0);

      const clearRead = await api(baseUrl, "/notifications/clear-read", {
        method: "DELETE",
        token: tokenA,
      });
      assert.strictEqual(clearRead.status, 200);
      assert(clearRead.data.deletedCount > 0);

      const remaining = await api(baseUrl, "/notifications", { token: tokenA });
      assert.strictEqual(remaining.data.totalCount, 0);
    });
  } finally {
    emailService.resetTransporter();
    await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }

  console.log("\n" + "=".repeat(50));
  console.log(`Notification Tests Results: ${passed} passed, ${failed} failed`);
  console.log("=".repeat(50) + "\n");

  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
