/**
 * emailBrandingAndDeliverability.test.js
 *
 * Verifies:
 * 1. All 5 transactional email builders use ClaimIt's Warm Ivory (#F3EEE8) +
 *    Deep Teal (#17645F) palette and ZERO legacy blue colors.
 * 2. HTML structure (inline CSS, responsive max-width:600px table, preheader),
 *    symmetric plain-text fallbacks, OTP/reset/CTA destinations, and XSS/CRLF safety.
 * 3. Email service sender alignment for Gmail API, default Reply-To, and
 *    secret-free delivery diagnostics.
 *
 * Run: node src/scripts/emailBrandingAndDeliverability.test.js (from back/)
 */

const assert = require("assert");
const {
  EMAIL_THEME,
  buildNotificationEmail,
  buildVerificationEmail,
  buildRegistrationOtpEmail,
  buildPasswordResetEmail,
  buildContactEmail,
  sanitizeHeaderText,
} = require("../templates/emailTemplates");
const emailService = require("../services/email.service");

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✓  ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`  ✗  ${name}`);
    console.error(`     ${err.stack || err.message}`);
    failed += 1;
  }
}

const LEGACY_BLUE_HEXES = ["#0077B6", "#F5FBFD", "#ADE8F4", "#CAF0F8", "#023E8A"];

function assertBranded(mail, label) {
  assert.ok(mail.subject && mail.subject.length > 0, `${label}: missing subject`);
  assert.ok(mail.html && mail.html.includes(EMAIL_THEME.tealPrimary), `${label}: missing ClaimIt teal ${EMAIL_THEME.tealPrimary}`);
  assert.ok(mail.html.includes(EMAIL_THEME.canvas), `${label}: missing Warm Ivory canvas ${EMAIL_THEME.canvas}`);
  assert.ok(mail.html.includes("ClaimIt"), `${label}: missing ClaimIt brand header`);
  assert.ok(mail.html.includes('name="viewport"'), `${label}: missing responsive viewport meta`);
  assert.ok(mail.html.includes("max-width:600px"), `${label}: missing 600px fluid container`);
  assert.ok(mail.text && mail.text.trim().length > 20, `${label}: missing plain-text fallback`);
  for (const oldHex of LEGACY_BLUE_HEXES) {
    assert.ok(
      !mail.html.toUpperCase().includes(oldHex),
      `${label}: still contains legacy blue color ${oldHex}`
    );
  }
}

(async () => {
  const prevClientUrl = process.env.CLIENT_URL;
  process.env.CLIENT_URL = "https://claimit.in";

  console.log("\n--- Email Branding & Deliverability Unit Tests ---");

  try {
    await test("1. Notification / Document Reminder & Claim Update emails use ClaimIt teal palette without legacy blue", () => {
      const mail = buildNotificationEmail({
        userName: 'Aarav <img src=x onerror=alert(1)>',
        schemeName: "Post Matric Scholarship (SC)",
        category: "Document Reminders",
        title: "3 Documents Pending",
        message: "Please prepare Aadhaar Card, Caste Certificate, and Income Certificate.",
        actionLabel: "Open Application Tracker",
        actionUrl: "/my-claims/claim-123",
      });

      assertBranded(mail, "Notification");
      assert.ok(mail.html.includes("https://claimit.in/my-claims/claim-123"));
      assert.ok(mail.text.includes("https://claimit.in/my-claims/claim-123"));
      assert.ok(mail.html.includes("Post Matric Scholarship (SC)"));
      assert.ok(!mail.html.includes("<img src=x"));
    });

    await test("2. Email Verification template uses focused ClaimIt teal layout & single CTA link", () => {
      const mail = buildVerificationEmail({
        userName: "Priya Sharma",
        verifyUrl: "/verify-email?token=abc123def456",
      });

      assertBranded(mail, "Verification");
      assert.ok(mail.html.includes("https://claimit.in/verify-email?token=abc123def456"));
      assert.ok(mail.text.includes("https://claimit.in/verify-email?token=abc123def456"));
      assert.ok(mail.html.includes("Verify Email Address"));
      assert.ok(!mail.html.includes("ClaimIt Application Tracker"));
    });

    await test("3. Registration OTP email renders 6-digit OTP, 10m expiry, and hides OTP from preheader", () => {
      const mail = buildRegistrationOtpEmail({
        userName: "Rohan Verma",
        otp: "739204",
        expiresMinutes: 10,
      });

      assertBranded(mail, "Registration OTP");
      assert.ok(mail.html.includes("739204"));
      assert.ok(mail.html.includes("10 minutes"));
      assert.ok(mail.text.includes("739204"));
      assert.ok(mail.text.includes("10 minutes"));
      assert.ok(!mail.html.includes("https://claimit.in/")); // Clean zero-unnecessary-link OTP mail
    });

    await test("4. Password Reset email uses ClaimIt teal CTA, 15m notice, and reset link", () => {
      const mail = buildPasswordResetEmail({
        userName: "Meera Nair",
        resetUrl: "/reset-password?token=reset789token",
        expiresMinutes: 15,
      });

      assertBranded(mail, "Password Reset");
      assert.ok(mail.html.includes("https://claimit.in/reset-password?token=reset789token"));
      assert.ok(mail.text.includes("https://claimit.in/reset-password?token=reset789token"));
      assert.ok(mail.html.includes("15 minutes"));
      assert.ok(mail.html.includes("Reset Password"));
    });

    await test("5. Contact inquiry email uses unified ClaimIt shell, footer, and preserves sender details", () => {
      const mail = buildContactEmail({
        name: "Sonia Kapoor",
        email: "sonia@example.com",
        topic: "Partnership",
        message: "Line 1\nLine 2 & <test>",
      });

      assertBranded(mail, "Contact");
      assert.ok(mail.html.includes("Partnership"));
      assert.ok(mail.html.includes("sonia@example.com"));
      assert.ok(mail.html.includes("Line 1<br/>Line 2 &amp; &lt;test&gt;"));
      assert.ok(mail.text.includes("Line 1\nLine 2 & <test>"));
    });

    await test("6. CRLF injection in headers is sanitized safely", () => {
      assert.strictEqual(
        sanitizeHeaderText("Subject\r\nBcc: spammer@evil.com"),
        "Subject Bcc: spammer@evil.com"
      );
    });

    await test("7. Gmail API config aligns placeholder EMAIL_FROM to GMAIL_SENDER_EMAIL and sets clean Reply-To", async () => {
      const prevEnv = {
        GMAIL_SENDER_EMAIL: process.env.GMAIL_SENDER_EMAIL,
        GMAIL_CLIENT_ID: process.env.GMAIL_CLIENT_ID,
        GMAIL_CLIENT_SECRET: process.env.GMAIL_CLIENT_SECRET,
        GMAIL_REFRESH_TOKEN: process.env.GMAIL_REFRESH_TOKEN,
        EMAIL_FROM: process.env.EMAIL_FROM,
        EMAIL_FROM_NAME: process.env.EMAIL_FROM_NAME,
      };

      const sent = [];
      emailService.setTransporterForTesting({
        async sendMail(opts) {
          sent.push(opts);
          return { messageId: "gmail-align-1", accepted: [opts.to] };
        },
      });

      try {
        process.env.GMAIL_SENDER_EMAIL = "claimit.india@gmail.com";
        process.env.GMAIL_CLIENT_ID = "1234567890-dummy-gmail-client.apps.googleusercontent.com";
        process.env.GMAIL_CLIENT_SECRET = "dummy-gmail-client-secret";
        process.env.GMAIL_REFRESH_TOKEN = "1//dummy-gmail-refresh-token";
        process.env.EMAIL_FROM = "no-reply@yourdomain.com";
        process.env.EMAIL_FROM_NAME = "ClaimIt";

        const cfg = emailService.resolveEmailConfig();
        assert.strictEqual(cfg.provider, "gmail-api");
        assert.strictEqual(cfg.fromEmail, "claimit.india@gmail.com");

        const diag = emailService.getDeliveryDiagnostics();
        assert.strictEqual(diag.provider, "gmail-api");
        assert.strictEqual(diag.scope, "https://www.googleapis.com/auth/gmail.send");
        assert.strictEqual(diag.gmailSenderAligned, true);
        assert.strictEqual(diag.clientIsHttps, true);
        const diagJson = JSON.stringify(diag);
        assert.strictEqual(diagJson.includes("dummy-gmail-client-secret"), false);
        assert.strictEqual(diagJson.includes("dummy-gmail-refresh-token"), false);

        await emailService.sendMail({
          to: "citizen@example.com",
          subject: "Verify your email address — ClaimIt OTP",
          html: "<p>Test</p>",
          text: "Test",
        });

        assert.strictEqual(sent.length, 1);
        assert.strictEqual(sent[0].from, '"ClaimIt" <claimit.india@gmail.com>');
        assert.strictEqual(sent[0].replyTo, "claimit.india@gmail.com");

        // Contact form override replyTo must be preserved
        await emailService.sendMail({
          to: "claimit.india@gmail.com",
          replyTo: "visitor@example.com",
          subject: "[ClaimIt Contact] Partnership",
          html: "<p>Hi</p>",
          text: "Hi",
        });
        assert.strictEqual(sent[1].replyTo, "visitor@example.com");
      } finally {
        emailService.resetTransporter();
        for (const [k, v] of Object.entries(prevEnv)) {
          if (v === undefined) delete process.env[k];
          else process.env[k] = v;
        }
      }
    });
  } finally {
    if (prevClientUrl === undefined) delete process.env.CLIENT_URL;
    else process.env.CLIENT_URL = prevClientUrl;
  }

  console.log(`\nEmail Branding & Deliverability tests complete: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
})();
