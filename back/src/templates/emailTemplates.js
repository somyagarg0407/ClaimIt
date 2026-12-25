/**
 * ClaimIt Transactional Email Templates
 *
 * Strictly aligned with ClaimIt's design tokens (front/tailwind.config.js):
 * - Outer Canvas (Warm Ivory): #F3EEE8
 * - Surface Card (Pure White): #FFFFFF
 * - Primary Brand Teal: #17645F
 * - Accent Teal: #114E4A / #3AA69D
 * - Soft Mint Surface: #F2F8F7 / #DCEEEB / Border #BEE0DB
 * - Nested Panel Surface: #FAF7F3 / Stone Border #E4DDD3
 * - Ink & Body Text: #000000 / #111827 / #374151 / #4B5563 / Muted #6B7280
 *
 * All templates render inline-styled HTML tables + Outlook/Gmail safe CTAs +
 * preheader text + clean plain-text alternatives without external assets or
 * marketing spam triggers.
 */

const EMAIL_THEME = {
  canvas: "#F3EEE8",
  surface: "#FFFFFF",
  surfaceMuted: "#FAF7F3",
  border: "#E4DDD3",
  tealPrimary: "#17645F",
  tealDark: "#114E4A",
  tealAccent: "#3AA69D",
  mintSoft: "#DCEEEB",
  mintTint: "#F2F8F7",
  mintBorder: "#BEE0DB",
  ink: "#000000",
  heading: "#111827",
  body: "#374151",
  bodySecondary: "#4B5563",
  muted: "#6B7280",
  white: "#FFFFFF",
  sansFont:
    "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif",
  monoFont: "ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace",
};

function escapeHtml(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeHeaderText(value) {
  if (value === null || value === undefined) return "";
  return String(value).replace(/[\r\n\0]+/g, " ").trim();
}

function getClientUrl() {
  return (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/+$/, "");
}

function resolveAbsoluteUrl(pathOrUrl) {
  const base = getClientUrl();
  if (!pathOrUrl) return `${base}/my-claims`;
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const normalizedPath = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
  return `${base}${normalizedPath}`;
}

function renderActionButton(label, href) {
  const safeLabel = escapeHtml(label);
  const safeHref = escapeHtml(href);

  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 20px;">
  <tr>
    <td align="center" bgcolor="${EMAIL_THEME.tealPrimary}" style="border-radius:10px;background-color:${EMAIL_THEME.tealPrimary};">
      <a href="${safeHref}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 24px;font-family:${EMAIL_THEME.sansFont};font-size:14px;font-weight:600;line-height:1.2;color:${EMAIL_THEME.white};text-decoration:none;border-radius:10px;">${safeLabel}</a>
    </td>
  </tr>
</table>`;
}

function renderBrandedEmailShell({
  subject,
  preheader = "",
  subtitle = "Government Benefits Discovery & Eligibility",
  badge = "Account Notification",
  bodyHtml,
  footerHtml,
}) {
  const safeSubject = escapeHtml(sanitizeHeaderText(subject));
  const safePreheader = escapeHtml(sanitizeHeaderText(preheader));
  const safeSubtitle = escapeHtml(sanitizeHeaderText(subtitle));
  const safeBadge = escapeHtml(sanitizeHeaderText(badge));

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title>${safeSubject}</title>
</head>
<body style="margin:0;padding:0;background-color:${EMAIL_THEME.canvas};font-family:${EMAIL_THEME.sansFont};color:${EMAIL_THEME.heading};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
  ${
    safePreheader
      ? `<div style="display:none;font-size:1px;color:${EMAIL_THEME.canvas};line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;">${safePreheader}</div>`
      : ""
  }
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="${EMAIL_THEME.canvas}" style="background-color:${EMAIL_THEME.canvas};padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="${EMAIL_THEME.surface}" style="max-width:600px;background-color:${EMAIL_THEME.surface};border:1px solid ${EMAIL_THEME.border};border-radius:16px;overflow:hidden;">
          <tr>
            <td bgcolor="${EMAIL_THEME.tealPrimary}" style="background-color:${EMAIL_THEME.tealPrimary};padding:22px 28px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td valign="middle">
                    <span style="font-family:${EMAIL_THEME.sansFont};font-size:21px;font-weight:700;color:${EMAIL_THEME.white};letter-spacing:-0.02em;line-height:1.2;">ClaimIt</span>
                    <span style="display:block;font-family:${EMAIL_THEME.sansFont};font-size:12px;color:${EMAIL_THEME.mintSoft};margin-top:4px;line-height:1.4;">${safeSubtitle}</span>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;background-color:${EMAIL_THEME.tealDark};border:1px solid ${EMAIL_THEME.tealAccent};color:${EMAIL_THEME.white};font-family:${EMAIL_THEME.sansFont};font-size:11px;font-weight:600;padding:5px 11px;border-radius:999px;white-space:nowrap;">${safeBadge}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding:28px;font-family:${EMAIL_THEME.sansFont};color:${EMAIL_THEME.heading};">
              ${bodyHtml}
            </td>
          </tr>

          <tr>
            <td bgcolor="${EMAIL_THEME.surfaceMuted}" style="padding:18px 28px;background-color:${EMAIL_THEME.surfaceMuted};border-top:1px solid ${EMAIL_THEME.border};font-family:${EMAIL_THEME.sansFont};">
              ${footerHtml}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildNotificationEmail({
  userName,
  schemeName,
  category,
  title,
  message,
  actionLabel = "View My Application",
  actionUrl = "/my-claims",
  trackerUrl = "/my-claims",
  subject,
  reasonText,
  showTrackerLink = true,
  showSettingsLink = true,
}) {
  const safeName = escapeHtml(userName || "there");
  const safeTitle = escapeHtml(title);
  const safeMessage = escapeHtml(message);
  const safeCategory = sanitizeHeaderText(category || "Application Updates");
  const safeScheme = schemeName ? escapeHtml(schemeName) : "";
  const primaryHref = resolveAbsoluteUrl(actionUrl);
  const trackerHref = resolveAbsoluteUrl(trackerUrl);
  const settingsHref = resolveAbsoluteUrl("/settings");
  const safeReason = escapeHtml(
    reasonText ||
      "You received this email because you registered on ClaimIt and enabled email notifications for this category."
  );

  const cleanSubject = sanitizeHeaderText(
    subject || (schemeName ? `${title} — ${schemeName}` : title)
  );

  const bodyHtml = `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${EMAIL_THEME.body};">Hi ${safeName},</p>
${
  safeScheme
    ? `<div style="margin:0 0 18px;padding:12px 16px;background-color:${EMAIL_THEME.mintTint};border:1px solid ${EMAIL_THEME.mintBorder};border-radius:12px;">
  <span style="display:block;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:${EMAIL_THEME.tealPrimary};">Scheme</span>
  <span style="display:block;font-size:14px;font-weight:600;color:${EMAIL_THEME.heading};margin-top:3px;">${safeScheme}</span>
</div>`
    : ""
}
<h1 style="margin:0 0 10px;font-size:21px;line-height:1.35;font-weight:700;color:${EMAIL_THEME.ink};">${safeTitle}</h1>
<p style="margin:0 0 22px;font-size:15px;line-height:1.65;color:${EMAIL_THEME.bodySecondary};">${safeMessage}</p>
${renderActionButton(actionLabel, primaryHref)}
${
  showTrackerLink
    ? `<p style="margin:0;font-size:13px;line-height:1.6;color:${EMAIL_THEME.muted};">
  Open your <a href="${escapeHtml(trackerHref)}" target="_blank" rel="noopener noreferrer" style="color:${EMAIL_THEME.tealPrimary};font-weight:600;text-decoration:underline;">ClaimIt Application Tracker</a> to manage checklists, notes, and status updates.
</p>`
    : `<p style="margin:0 0 6px;font-size:12px;font-weight:600;color:${EMAIL_THEME.muted};">If the button does not open, copy this link into your browser:</p>
<p style="margin:0;font-size:12px;line-height:1.5;word-break:break-all;color:${EMAIL_THEME.tealPrimary};">
  <a href="${escapeHtml(primaryHref)}" target="_blank" rel="noopener noreferrer" style="color:${EMAIL_THEME.tealPrimary};text-decoration:underline;">${escapeHtml(primaryHref)}</a>
</p>`
}`;

  const footerHtml = `<p style="margin:0 0 6px;font-size:12px;line-height:1.55;color:${EMAIL_THEME.muted};">${safeReason}</p>
<p style="margin:0;font-size:12px;line-height:1.55;color:${EMAIL_THEME.muted};">
  ${
    showSettingsLink
      ? `Manage notification preferences anytime in <a href="${escapeHtml(settingsHref)}" target="_blank" rel="noopener noreferrer" style="color:${EMAIL_THEME.tealPrimary};font-weight:600;text-decoration:underline;">Account Settings</a>. `
      : ""
  }ClaimIt never asks for Aadhaar numbers, passwords, or sensitive documents via email.
</p>`;

  const html = renderBrandedEmailShell({
    subject: cleanSubject,
    preheader: `${title}${schemeName ? ` — ${schemeName}` : ""}`,
    subtitle: "Government Scheme Application Tracker",
    badge: safeCategory,
    bodyHtml,
    footerHtml,
  });

  const textParts = [
    `Hi ${userName || "there"},`,
    schemeName ? `Scheme: ${schemeName}` : null,
    `${title}`,
    `${message}`,
    `${actionLabel}: ${primaryHref}`,
    showTrackerLink ? `My Claims Tracker: ${trackerHref}` : null,
    "---",
    reasonText ||
      "You received this email because you registered on ClaimIt and enabled email notifications for this category.",
    showSettingsLink ? `Manage preferences: ${settingsHref}` : null,
  ].filter(Boolean);

  return {
    subject: cleanSubject,
    html,
    text: textParts.join("\n\n"),
  };
}

function buildVerificationEmail({ userName, verifyUrl }) {
  return buildNotificationEmail({
    userName,
    category: "Email Verification",
    title: "Verify your email address",
    message:
      "Confirm your registered email address to receive application tracking reminders, document checklist updates, and scheme deadline alerts from ClaimIt.",
    actionLabel: "Verify Email Address",
    actionUrl: verifyUrl,
    trackerUrl: "/my-claims",
    subject: "Verify your email address — ClaimIt",
    reasonText:
      "You received this email because an account was registered or updated with this email address on ClaimIt.",
    showTrackerLink: false,
    showSettingsLink: false,
  });
}

function buildPasswordResetEmail({ userName, resetUrl, expiresMinutes = 15 }) {
  const safeName = escapeHtml(userName || "there");
  const absoluteUrl = resolveAbsoluteUrl(resetUrl);
  const safeHref = escapeHtml(absoluteUrl);
  const safeMinutes = Number(expiresMinutes) || 15;
  const cleanSubject = sanitizeHeaderText("Reset Your Password — ClaimIt");

  const bodyHtml = `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${EMAIL_THEME.body};">Hi ${safeName},</p>
<h1 style="margin:0 0 10px;font-size:21px;line-height:1.35;font-weight:700;color:${EMAIL_THEME.ink};">Reset Your Password</h1>
<p style="margin:0 0 22px;font-size:15px;line-height:1.65;color:${EMAIL_THEME.bodySecondary};">
  We received a request to reset the password for your ClaimIt account. Select the button below to choose a new password.
</p>
${renderActionButton("Reset Password", absoluteUrl)}
<div style="margin:0 0 20px;padding:12px 16px;background-color:${EMAIL_THEME.mintTint};border:1px solid ${EMAIL_THEME.mintBorder};border-radius:12px;">
  <p style="margin:0;font-size:13px;line-height:1.55;color:${EMAIL_THEME.body};">
    <strong style="color:${EMAIL_THEME.tealPrimary};">Expires in ${safeMinutes} minutes:</strong> This single-use link expires automatically after ${safeMinutes} minutes.
  </p>
</div>
<p style="margin:0 0 6px;font-size:12px;font-weight:600;color:${EMAIL_THEME.muted};">
  If the button does not open, copy and paste this link into your browser:
</p>
<p style="margin:0 0 20px;font-size:12px;line-height:1.5;word-break:break-all;color:${EMAIL_THEME.tealPrimary};">
  <a href="${safeHref}" target="_blank" rel="noopener noreferrer" style="color:${EMAIL_THEME.tealPrimary};text-decoration:underline;">${safeHref}</a>
</p>
<p style="margin:0;font-size:13px;line-height:1.6;color:${EMAIL_THEME.muted};">
  If you did not request a password reset, you can safely ignore this email and your password will remain unchanged.
</p>`;

  const footerHtml = `<p style="margin:0;font-size:12px;line-height:1.55;color:${EMAIL_THEME.muted};">
  You received this security email in response to a password reset request for your ClaimIt account. ClaimIt never asks for your password, OTP, or Aadhaar details via email.
</p>`;

  const html = renderBrandedEmailShell({
    subject: cleanSubject,
    preheader: `Use this single-use link within ${safeMinutes} minutes to reset your ClaimIt password.`,
    subtitle: "Government Benefits Discovery & Eligibility",
    badge: "Account Security",
    bodyHtml,
    footerHtml,
  });

  const text = [
    `Hi ${userName || "there"},`,
    "Reset Your Password — ClaimIt",
    "We received a request to reset your ClaimIt account password. Open the link below to create a new password:",
    absoluteUrl,
    `This single-use link expires in ${safeMinutes} minutes.`,
    "If you did not request a password reset, you can safely ignore this email and your password will remain unchanged.",
  ].join("\n\n");

  return {
    subject: cleanSubject,
    html,
    text,
  };
}

function buildContactEmail({ name, email, topic, message }) {
  const safeName = escapeHtml(sanitizeHeaderText(name || "ClaimIt Visitor"));
  const safeEmail = escapeHtml(sanitizeHeaderText(email || ""));
  const safeTopic = escapeHtml(sanitizeHeaderText(topic || "General inquiry"));
  const safeMessage = escapeHtml(String(message || "").trim()).replace(
    /\r?\n/g,
    "<br/>"
  );
  const cleanSubject = sanitizeHeaderText(
    `[ClaimIt Contact] ${topic || "General inquiry"} — ${name || email}`
  );

  const bodyHtml = `<h1 style="margin:0 0 12px;font-size:20px;line-height:1.35;font-weight:700;color:${EMAIL_THEME.ink};">New Support Message</h1>
<div style="margin:0 0 16px;padding:12px 16px;background-color:${EMAIL_THEME.mintTint};border:1px solid ${EMAIL_THEME.mintBorder};border-radius:12px;">
  <p style="margin:0 0 6px;font-size:13px;line-height:1.5;color:${EMAIL_THEME.body};"><strong style="color:${EMAIL_THEME.tealPrimary};">Topic:</strong> ${safeTopic}</p>
  <p style="margin:0;font-size:13px;line-height:1.5;color:${EMAIL_THEME.body};"><strong style="color:${EMAIL_THEME.tealPrimary};">From:</strong> ${safeName} (${safeEmail})</p>
</div>
<div style="padding:16px;background-color:${EMAIL_THEME.surfaceMuted};border:1px solid ${EMAIL_THEME.border};border-radius:12px;font-size:14px;line-height:1.65;color:${EMAIL_THEME.heading};">
  ${safeMessage}
</div>`;

  const footerHtml = `<p style="margin:0;font-size:12px;line-height:1.55;color:${EMAIL_THEME.muted};">
  Submitted via the ClaimIt Contact page. Replying directly will address ${safeEmail || "the sender"}.
</p>`;

  const html = renderBrandedEmailShell({
    subject: cleanSubject,
    preheader: `${topic || "General inquiry"} from ${name || email}`,
    subtitle: "Support Inquiry Delivery",
    badge: "Contact Form",
    bodyHtml,
    footerHtml,
  });

  const text = [
    "New ClaimIt Contact Inquiry",
    `Topic: ${sanitizeHeaderText(topic || "General inquiry")}`,
    `From: ${sanitizeHeaderText(name || "ClaimIt Visitor")} <${sanitizeHeaderText(
      email || ""
    )}>`,
    "---",
    String(message || "").trim(),
  ].join("\n");

  return {
    subject: cleanSubject,
    html,
    text,
  };
}

function buildOtpEmailContent({
  userName,
  otp,
  expiresMinutes = 10,
  subject,
  preheader,
  subtitle,
  badge,
  heading,
  introHtml,
  introText,
  ignoreNote,
}) {
  const safeName = escapeHtml(userName || "there");
  const safeOtp = escapeHtml(String(otp || "").trim());
  const safeMinutes = Number(expiresMinutes) || 10;
  const cleanSubject = sanitizeHeaderText(subject);

  const bodyHtml = `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${EMAIL_THEME.body};">Hi ${safeName},</p>
<h1 style="margin:0 0 10px;font-size:21px;line-height:1.35;font-weight:700;color:${EMAIL_THEME.ink};">${escapeHtml(heading)}</h1>
<p style="margin:0 0 20px;font-size:15px;line-height:1.65;color:${EMAIL_THEME.bodySecondary};">
  ${introHtml}
</p>
<div style="margin:0 0 20px;padding:18px 20px;background-color:${EMAIL_THEME.mintTint};border:1px solid ${EMAIL_THEME.mintBorder};border-radius:14px;text-align:center;">
  <span style="display:inline-block;font-family:${EMAIL_THEME.monoFont};font-size:32px;font-weight:700;letter-spacing:0.32em;color:${EMAIL_THEME.tealPrimary};">${safeOtp}</span>
</div>
<div style="margin:0 0 18px;padding:12px 16px;background-color:${EMAIL_THEME.surfaceMuted};border:1px solid ${EMAIL_THEME.border};border-radius:12px;">
  <p style="margin:0;font-size:13px;line-height:1.55;color:${EMAIL_THEME.body};">
    <strong style="color:${EMAIL_THEME.tealPrimary};">Expires in ${safeMinutes} minutes:</strong> This code is valid for a single verification attempt and cannot be reused.
  </p>
</div>
<p style="margin:0;font-size:13px;line-height:1.6;color:${EMAIL_THEME.muted};">
  ${escapeHtml(ignoreNote)}
</p>`;

  const footerHtml = `<p style="margin:0;font-size:12px;line-height:1.55;color:${EMAIL_THEME.muted};">
  Never share your verification code with anyone. ClaimIt support will never ask you for this OTP or your password.
</p>`;

  const html = renderBrandedEmailShell({
    subject: cleanSubject,
    preheader,
    subtitle,
    badge,
    bodyHtml,
    footerHtml,
  });

  const text = [
    `Hi ${userName || "there"},`,
    `${heading} — ClaimIt`,
    introText,
    `Your 6-digit verification code is: ${String(otp || "").trim()}`,
    `This code expires in ${safeMinutes} minutes and can only be used once.`,
    ignoreNote,
  ].join("\n\n");

  return {
    subject: cleanSubject,
    html,
    text,
  };
}

function buildRegistrationOtpEmail({ userName, otp, expiresMinutes = 10 }) {
  const safeMinutes = Number(expiresMinutes) || 10;
  return buildOtpEmailContent({
    userName,
    otp,
    expiresMinutes: safeMinutes,
    subject: "Verify your email address — ClaimIt OTP",
    preheader: `Your ClaimIt verification code is valid for ${safeMinutes} minutes.`,
    subtitle: "Account Email Verification",
    badge: "Email OTP",
    heading: "Verify Your Email Address",
    introHtml:
      "Enter this 6-digit verification code on ClaimIt to confirm your email address and activate your account.",
    introText:
      "Enter this 6-digit verification code on ClaimIt to confirm your email address and activate your account.",
    ignoreNote:
      "If you did not create a ClaimIt account, you can safely ignore this email.",
  });
}

function buildEmailChangeOtpEmail({ userName, newEmail, otp, expiresMinutes = 10 }) {
  const safeMinutes = Number(expiresMinutes) || 10;
  const safeNewEmail = escapeHtml(sanitizeHeaderText(newEmail || ""));
  const cleanNewEmail = sanitizeHeaderText(newEmail || "");
  return buildOtpEmailContent({
    userName,
    otp,
    expiresMinutes: safeMinutes,
    subject: "Confirm your new email address — ClaimIt OTP",
    preheader: `Your ClaimIt email-change verification code is valid for ${safeMinutes} minutes.`,
    subtitle: "Email Change Verification",
    badge: "Security OTP",
    heading: "Confirm Your New Email Address",
    introHtml: `Enter this 6-digit verification code on ClaimIt to confirm changing your account email to <strong>${safeNewEmail}</strong>.`,
    introText: `Enter this 6-digit verification code on ClaimIt to confirm changing your account email to ${cleanNewEmail}.`,
    ignoreNote:
      "If you did not request this email change, you can safely ignore this email — your existing email address remains unchanged.",
  });
}

module.exports = {
  EMAIL_THEME,
  escapeHtml,
  sanitizeHeaderText,
  resolveAbsoluteUrl,
  renderBrandedEmailShell,
  buildNotificationEmail,
  buildVerificationEmail,
  buildRegistrationOtpEmail,
  buildEmailChangeOtpEmail,
  buildPasswordResetEmail,
  buildContactEmail,
};
