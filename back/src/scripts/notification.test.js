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
const SavedScheme = require("../models/SavedScheme.model");
const Claim = require("../models/Claim.model");
const Notification = require("../models/Notification.model");
const EmailDelivery = require("../models/EmailDelivery.model");
const SchedulerLock = require("../models/SchedulerLock.model");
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
  applyVerifiedSchemeDeadlineUpdate,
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
        deadlineType: "fixed",
        deadlineVerified: true,
        processingTime: "15 days",
        status: "Active",
      },
      sourceVerification: {
        verificationStatus: "verified",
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
        deadlineType: "fixed",
        deadlineVerified: true,
        status: "Active",
      },
      sourceVerification: {
        verificationStatus: "verified",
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
      const verifyRes = await api(baseUrl, "/auth/verify-email", {
        method: "POST",
        body: { token: rawToken },
      });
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

    await test("ENHANCED DEADLINE SUITE (2.12): Discover-only, Saved vs Claimed vs Both dedupe, 14/7/3/1d intervals, docs, terminal suppression, preferences, unverified/rolling filtering, extensions & lock", async () => {
      // Clear notifications & emails for clean isolated assertions
      await Notification.deleteMany({});
      await EmailDelivery.deleteMany({});
      await SchedulerLock.deleteMany({});
      sentEmails.length = 0;

      const baseNow = new Date("2026-12-22T03:00:00.000Z"); // 08:30 IST
      const addDays = (d) => new Date(baseNow.getTime() + d * 86400000);

      // Users with explicit preferences
      const uAllEnabled = await User.create({
        fullName: "Neha Enabled",
        email: "neha.deadline@example.com",
        password: "hash",
        emailVerified: true,
        notificationPreferences: {
          deadlineReminders: { inApp: true, email: true },
        },
      });
      const uNoEmail = await User.create({
        fullName: "Rohan NoEmail",
        email: "rohan.noemail@example.com",
        password: "hash",
        emailVerified: true,
        notificationPreferences: {
          deadlineReminders: { inApp: true, email: false },
        },
      });
      const uNoInApp = await User.create({
        fullName: "Meera EmailOnly",
        email: "meera.emailonly@example.com",
        password: "hash",
        emailVerified: true,
        notificationPreferences: {
          deadlineReminders: { inApp: false, email: true },
        },
      });

      const makeScheme = (overrides = {}) =>
        Scheme.create({
          name: overrides.name || "Verified Scheme",
          estimatedBenefit: "₹12,000",
          category: ["Education"],
          eligibility: {},
          requiredDocuments: overrides.requiredDocuments ?? ["Aadhaar", "Income Certificate"],
          application: {
            endDate: overrides.endDate,
            deadlineType: overrides.deadlineType ?? "fixed",
            deadlineVerified: overrides.deadlineVerified ?? true,
            status: overrides.status ?? "Active",
          },
          sourceVerification: {
            verificationStatus: overrides.verificationStatus ?? "verified",
          },
          description: { shortDescription: "Short", fullDescription: "Full" },
          department: "Test Ministry",
          officialLinks: {
            officialWebsite: "https://example.gov.in",
            applicationPortal: "https://example.gov.in",
          },
          tags: ["test"],
        });

      // Schemes covering all 4 intervals + invalid/unverified/rolling/discover-only
      const sDiscoverOnly = await makeScheme({ name: "Discover Only Scheme", endDate: addDays(3) });
      const s14d = await makeScheme({ name: "14d Saved Scheme", endDate: addDays(14) });
      const s7d = await makeScheme({ name: "7d Claim Pending Docs Scheme", endDate: addDays(7) });
      const s3dBoth = await makeScheme({ name: "3d Saved+Claimed Consolidated", endDate: addDays(3) });
      const s1dAllSubmitted = await makeScheme({ name: "1d All Docs Submitted Scheme", endDate: addDays(1) });
      const sUnverified = await makeScheme({
        name: "Unverified Synthetic 2027 Date",
        endDate: addDays(3),
        deadlineVerified: false,
      });
      const sRolling = await makeScheme({
        name: "Rolling Ongoing Scheme",
        endDate: addDays(3),
        deadlineType: "rolling",
        deadlineVerified: true,
      });
      const sNeedsReview = await makeScheme({
        name: "Needs Review Source Scheme",
        endDate: addDays(3),
        deadlineVerified: true,
        verificationStatus: "needs_review",
      });
      const sMissingDate = await makeScheme({
        name: "Missing EndDate Scheme",
        endDate: undefined,
      });
      const sTerminalOnly = await makeScheme({
        name: "Terminal Approved Claim Only Scheme",
        endDate: addDays(3),
      });
      const sSavedPlusApproved = await makeScheme({
        name: "Saved + Approved Claim Scheme",
        endDate: addDays(3),
      });
      const sSavedPlusRejected = await makeScheme({
        name: "Saved + Rejected Claim Scheme",
        endDate: addDays(7),
      });
      const sSavedPlusUnderReview = await makeScheme({
        name: "Saved + Under Review Claim Scheme",
        endDate: addDays(14),
      });
      const sPrefNoEmail = await makeScheme({ name: "Pref NoEmail 3d", endDate: addDays(3) });
      const sPrefNoInApp = await makeScheme({ name: "Pref NoInApp 3d", endDate: addDays(3) });
      const sRemovableSaved = await makeScheme({ name: "Removable Saved Scheme", endDate: addDays(7) });
      const sDowntimeCatchUp = await makeScheme({ name: "Downtime CatchUp Scheme", endDate: addDays(12) });

      // 1. Discover only: intentionally NO Claim or SavedScheme for sDiscoverOnly -> must never notify

      // 2. SavedScheme only (14d) -> should notify with /schemes/:id and NO pending docs checklist message
      await SavedScheme.create({ user: uAllEnabled._id, scheme: s14d._id });

      // 3. Claim only (7d) with 2 Not Prepared docs -> should mention 2 pending documents & /my-claims/:id
      const claim7d = await Claim.create({
        user: uAllEnabled._id,
        scheme: s7d._id,
        status: "Preparing Documents",
        documents: [
          { name: "Aadhaar", status: "Not Prepared" },
          { name: "Income Certificate", status: "Not Prepared" },
        ],
      });

      // 4. BOTH SavedScheme AND Active Claim (3d) -> ONE consolidated reminder (Claim context)
      await SavedScheme.create({ user: uAllEnabled._id, scheme: s3dBoth._id });
      const claim3dBoth = await Claim.create({
        user: uAllEnabled._id,
        scheme: s3dBoth._id,
        status: "Planning to Apply",
        documents: [
          { name: "Aadhaar", status: "Submitted" },
          { name: "Income Certificate", status: "Not Prepared" },
        ],
      });

      // 5. All docs Submitted (1d) -> MUST NOT mention pending documents
      await Claim.create({
        user: uAllEnabled._id,
        scheme: s1dAllSubmitted._id,
        status: "Ready to Submit",
        documents: [
          { name: "Aadhaar", status: "Submitted" },
          { name: "Income Certificate", status: "Submitted" },
        ],
      });

      // 6. Unverified, Rolling, NeedsReview, Missing -> even with SavedScheme + Claim, zero reminders
      await SavedScheme.create({ user: uAllEnabled._id, scheme: sUnverified._id });
      await SavedScheme.create({ user: uAllEnabled._id, scheme: sRolling._id });
      await SavedScheme.create({ user: uAllEnabled._id, scheme: sNeedsReview._id });
      await SavedScheme.create({ user: uAllEnabled._id, scheme: sMissingDate._id });

      // 7a. Terminal Claim ONLY (no SavedScheme) -> MUST NOT receive reminder
      await Claim.create({
        user: uAllEnabled._id,
        scheme: sTerminalOnly._id,
        status: "Approved",
        documents: [{ name: "Aadhaar", status: "Not Prepared" }],
      });

      // 7b. SavedScheme + Approved Claim -> saved-scheme reminder (NO claim context)
      await SavedScheme.create({ user: uAllEnabled._id, scheme: sSavedPlusApproved._id });
      await Claim.create({
        user: uAllEnabled._id,
        scheme: sSavedPlusApproved._id,
        status: "Approved",
        documents: [{ name: "Aadhaar", status: "Not Prepared" }],
      });

      // 7c. SavedScheme + Rejected Claim -> saved-scheme reminder (NO claim context)
      await SavedScheme.create({ user: uAllEnabled._id, scheme: sSavedPlusRejected._id });
      await Claim.create({
        user: uAllEnabled._id,
        scheme: sSavedPlusRejected._id,
        status: "Rejected",
        documents: [{ name: "Aadhaar", status: "Not Prepared" }],
      });

      // 7d. SavedScheme + Under Review Claim -> saved-scheme reminder (NO claim context)
      await SavedScheme.create({ user: uAllEnabled._id, scheme: sSavedPlusUnderReview._id });
      await Claim.create({
        user: uAllEnabled._id,
        scheme: sSavedPlusUnderReview._id,
        status: "Under Review",
        documents: [{ name: "Aadhaar", status: "Not Prepared" }],
      });

      // 8. User preferences (inApp-only & email-only)
      await SavedScheme.create({ user: uNoEmail._id, scheme: sPrefNoEmail._id });
      await SavedScheme.create({ user: uNoInApp._id, scheme: sPrefNoInApp._id });

      // 9. Downtime catch-up: user saved 16 days before deadline -> missed 14d -> catch up at 12d
      await SavedScheme.create({
        user: uAllEnabled._id,
        scheme: sDowntimeCatchUp._id,
        createdAt: new Date(baseNow.getTime() - 4 * 86400000),
      });

      // 10. Saved scheme then removed BEFORE scheduler runs -> zero notification
      await SavedScheme.create({ user: uAllEnabled._id, scheme: sRemovableSaved._id });
      await SavedScheme.deleteOne({ user: uAllEnabled._id, scheme: sRemovableSaved._id });

      // Execute scheduler + concurrent locked invocation
      const concurrentRuns = await Promise.all([
        runDeadlineRemindersJob(baseNow),
        runDeadlineRemindersJob(baseNow),
      ]);
      await waitTick(100);

      // Verify exactly one worker won SchedulerLock and the concurrent worker skipped cleanly
      const winner = concurrentRuns.find((r) => !r.skipped);
      const lockedWorker = concurrentRuns.find((r) => r.skipped);
      assert(winner && winner.notified >= 5);
      assert(lockedWorker && lockedWorker.reason === "locked");

      const uNotifs = await Notification.find({ user: uAllEnabled._id }).lean();

      // Discover-only, unverified, rolling, needs_review, missing, terminal-only, and removed -> 0 notifications
      const forbiddenSchemeIds = [
        sDiscoverOnly._id,
        sUnverified._id,
        sRolling._id,
        sNeedsReview._id,
        sMissingDate._id,
        sTerminalOnly._id,
        sRemovableSaved._id,
      ].map(String);
      for (const n of uNotifs) {
        assert(
          !forbiddenSchemeIds.includes(String(n.scheme)),
          `Unexpected notification for excluded scheme ${n.scheme}`
        );
      }

      // SavedScheme + Terminal Claims (Approved, Rejected, Under Review) -> 1 SavedScheme reminder each, ZERO claim/doc context
      for (const sTermSaved of [
        sSavedPlusApproved,
        sSavedPlusRejected,
        sSavedPlusUnderReview,
      ]) {
        const list = uNotifs.filter((n) => String(n.scheme) === String(sTermSaved._id));
        assert.strictEqual(list.length, 1);
        assert.strictEqual(list[0].claim, null);
        assert.strictEqual(list[0].actionUrl, `/schemes/${sTermSaved._id}`);
        assert(!/pending document/i.test(list[0].message));
        assert(list[0].message.includes("My Schemes"));
        const emailMatches = await EmailDelivery.find({
          user: uAllEnabled._id,
          dedupeKey: list[0].dedupeKey,
        });
        assert.strictEqual(emailMatches.length, 1);
      }

      // 14d SavedScheme reminder
      const n14 = uNotifs.filter((n) => String(n.scheme) === String(s14d._id));
      assert.strictEqual(n14.length, 1);
      assert(n14[0].message.includes("14 days left"));
      assert.strictEqual(n14[0].actionUrl, `/schemes/${s14d._id}`);
      assert(!/pending document/i.test(n14[0].message));

      // 7d Claim pending docs reminder
      const n7 = uNotifs.filter((n) => String(n.scheme) === String(s7d._id));
      assert.strictEqual(n7.length, 1);
      assert(n7[0].message.includes("7 days left"));
      assert(n7[0].message.includes("2 pending documents"));
      assert.strictEqual(n7[0].actionUrl, `/my-claims/${claim7d._id}`);

      // 3d Both Saved + Claim -> EXACTLY 1 consolidated notification + 1 email
      const n3Both = uNotifs.filter((n) => String(n.scheme) === String(s3dBoth._id));
      assert.strictEqual(n3Both.length, 1);
      assert(n3Both[0].message.includes("3 days left"));
      assert(n3Both[0].message.includes("1 pending document"));
      assert.strictEqual(n3Both[0].actionUrl, `/my-claims/${claim3dBoth._id}`);
      const bothEmails = await EmailDelivery.find({
        user: uAllEnabled._id,
        dedupeKey: n3Both[0].dedupeKey,
      });
      assert.strictEqual(bothEmails.length, 1);

      // 1d All Docs Submitted -> 1 day left + NO pending document text
      const n1 = uNotifs.filter((n) => String(n.scheme) === String(s1dAllSubmitted._id));
      assert.strictEqual(n1.length, 1);
      assert(n1[0].message.includes("Only 1 day left"));
      assert(!/pending document/i.test(n1[0].message));

      // Downtime catch-up (12d left for missed 14d milestone)
      const nCatch = uNotifs.filter((n) => String(n.scheme) === String(sDowntimeCatchUp._id));
      assert.strictEqual(nCatch.length, 1);
      assert(nCatch[0].message.includes("12 days left"));

      // Preference respect: uNoEmail gets in-app ONLY (0 emails); uNoInApp gets email ONLY (0 in-app)
      assert.strictEqual(
        await Notification.countDocuments({ user: uNoEmail._id }),
        1
      );
      assert.strictEqual(
        await EmailDelivery.countDocuments({ user: uNoEmail._id }),
        0
      );
      assert.strictEqual(
        await Notification.countDocuments({ user: uNoInApp._id }),
        0
      );
      assert.strictEqual(
        await EmailDelivery.countDocuments({ user: uNoInApp._id }),
        1
      );

      // Re-run with skipLock: true -> MUST produce 0 duplicate notifications/emails
      const rerun = await runDeadlineRemindersJob(baseNow, { skipLock: true });
      assert.strictEqual(rerun.notified, 0);

      // 15. Deadline Extension Detection & Notification
      // Reject unverified extension attempt first
      const rejectedExt = await applyVerifiedSchemeDeadlineUpdate(s3dBoth._id, {
        newEndDate: addDays(10),
        deadlineVerified: false,
      });
      assert.strictEqual(rejectedExt.updated, false);

      // Verified extension: s3dBoth extended from +3d to +10d
      const verifiedExt = await applyVerifiedSchemeDeadlineUpdate(s3dBoth._id, {
        newEndDate: addDays(10),
        deadlineVerified: true,
        deadlineType: "fixed",
        deadlineSource: "Official Circular Test",
        now: baseNow,
      });
      assert.strictEqual(verifiedExt.updated, true);
      assert.strictEqual(verifiedExt.extended, true);
      assert.strictEqual(verifiedExt.notifiedCount, 1);
      await waitTick(80);

      const extNotifs = await Notification.find({
        user: uAllEnabled._id,
        scheme: s3dBoth._id,
        title: "Application Deadline Extended",
      });
      assert.strictEqual(extNotifs.length, 1);
      assert(extNotifs[0].message.includes("extended from"));
      assert(extNotifs[0].actionUrl.includes(`/my-claims/${claim3dBoth._id}`));

      // Duplicate sweep for same extension does NOT duplicate extension notifications
      const sweepAgain = await runDeadlineRemindersJob(baseNow, { skipLock: true });
      assert.strictEqual(sweepAgain.extensionsNotified, 0);

      // Explicit invalid endDate unit check (Requirement 2.12 #8)
      const { isVerifiedSchemeDeadline } =
        require("../services/scheduler.service")._internal;
      assert.strictEqual(
        isVerifiedSchemeDeadline({
          application: {
            status: "Active",
            deadlineType: "fixed",
            deadlineVerified: true,
            endDate: "not-a-valid-date",
          },
        }).valid,
        false
      );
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
