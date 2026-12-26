/**
 * testEmailDelivery.js
 *
 * Manual post-merge verification script for sending controlled ClaimIt branded
 * test emails using the active backend `.env` Gmail API configuration.
 *
 * Usage (from back/):
 *   node src/scripts/testEmailDelivery.js --to recipient@example.com
 *
 * Never hardcodes credentials or logs GMAIL_CLIENT_SECRET / GMAIL_REFRESH_TOKEN.
 * Only verifies Gmail API submission (`messageId`); Inbox vs Spam
 * placement must be verified in the recipient mailbox.
 */

require("dotenv").config();

const emailService = require("../services/email.service");
const {
  buildRegistrationOtpEmail,
  buildVerificationEmail,
  buildPasswordResetEmail,
  buildNotificationEmail,
  buildContactEmail,
} = require("../templates/emailTemplates");

function parseArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx > -1 && idx + 1 < process.argv.length ? process.argv[idx + 1] : null;
}

async function main() {
  const to = (parseArg("--to") || "").trim();
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    console.error("Usage: node src/scripts/testEmailDelivery.js --to <recipient@example.com>");
    process.exit(1);
  }

  const diag = emailService.getDeliveryDiagnostics();
  console.log("Delivery diagnostics (safe/redacted):", JSON.stringify(diag, null, 2));

  if (!diag.configured) {
    console.error(
      "Gmail API is not configured in .env (missing or placeholder GMAIL_SENDER_EMAIL, GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, or GMAIL_REFRESH_TOKEN)."
    );
    process.exit(1);
  }

  const samples = [
    {
      name: "Registration OTP",
      payload: buildRegistrationOtpEmail({
        userName: "ClaimIt Tester",
        otp: "739204",
        expiresMinutes: 10,
      }),
    },
    {
      name: "Password Reset",
      payload: buildPasswordResetEmail({
        userName: "ClaimIt Tester",
        resetUrl: "/reset-password?token=sample_verification_check",
        expiresMinutes: 15,
      }),
    },
    {
      name: "Document Reminder",
      payload: buildNotificationEmail({
        userName: "ClaimIt Tester",
        schemeName: "Post Matric Scholarship (SC)",
        category: "Document Reminders",
        title: "Documents Pending",
        message:
          "Please prepare your required documents in ClaimIt My Claims.",
        actionLabel: "View My Application",
        actionUrl: "/my-claims",
      }),
    },
    {
      name: "Email Verification",
      payload: buildVerificationEmail({
        userName: "ClaimIt Tester",
        verifyUrl: "/verify-email?token=sample_verification_check",
      }),
    },
    {
      name: "Contact Notification",
      payload: buildContactEmail({
        name: "ClaimIt Tester",
        email: to,
        topic: "General inquiry",
        message: "Controlled ClaimIt contact template verification test.",
      }),
      replyTo: to,
    },
  ];

  for (const item of samples) {
    const result = await emailService.sendMail({
      to,
      replyTo: item.replyTo,
      subject: `[Template Test] ${item.payload.subject}`,
      html: item.payload.html,
      text: item.payload.text,
    });
    console.log(
      `✓ Submitted "${item.name}" -> messageId=${result.messageId || "n/a"} accepted=${(
        result.accepted || []
      ).join(",")}`
    );
  }

  console.log(
    "\nGmail API submission succeeded. Check the recipient Inbox and Spam/Promotions folders to verify placement."
  );
}

main().catch((err) => {
  console.error("Test email delivery failed:", err.message || err);
  process.exit(1);
});
