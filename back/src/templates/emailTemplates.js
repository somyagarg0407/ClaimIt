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
}) {
  const safeName = escapeHtml(userName || "there");
  const safeTitle = escapeHtml(title);
  const safeMessage = escapeHtml(message);
  const safeCategory = escapeHtml(category || "Application Updates");
  const safeScheme = schemeName ? escapeHtml(schemeName) : "";
  const safeActionLabel = escapeHtml(actionLabel);
  const primaryHref = escapeHtml(resolveAbsoluteUrl(actionUrl));
  const trackerHref = escapeHtml(resolveAbsoluteUrl(trackerUrl));
  const settingsHref = escapeHtml(resolveAbsoluteUrl("/settings"));
  const safeReason = escapeHtml(
    reasonText ||
      "You received this email because you registered on ClaimIt and enabled email notifications for this category."
  );

  const cleanSubject = sanitizeHeaderText(
    subject || (schemeName ? `${title} — ${schemeName}` : title)
  );

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(cleanSubject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F5FBFD;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#F5FBFD;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background-color:#FFFFFF;border:1px solid #E5E7EB;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="background-color:#0077B6;padding:24px 28px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td>
                    <span style="font-size:20px;font-weight:700;color:#FFFFFF;letter-spacing:-0.02em;">ClaimIt</span>
                    <span style="display:block;font-size:12px;color:#CAF0F8;margin-top:4px;">Government Scheme Application Tracker</span>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;background-color:rgba(255,255,255,0.16);color:#FFFFFF;font-size:11px;font-weight:600;padding:5px 10px;border-radius:999px;">${safeCategory}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding:28px;">
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#374151;">Hi ${safeName},</p>

              ${
                safeScheme
                  ? `<div style="margin:0 0 16px;padding:10px 14px;background-color:#F5FBFD;border:1px solid #ADE8F4;border-radius:10px;">
                       <span style="display:block;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#023E8A;">Scheme</span>
                       <span style="display:block;font-size:14px;font-weight:600;color:#000000;margin-top:2px;">${safeScheme}</span>
                     </div>`
                  : ""
              }

              <h1 style="margin:0 0 10px;font-size:20px;line-height:1.35;font-weight:700;color:#000000;">${safeTitle}</h1>

              <p style="margin:0 0 24px;font-size:15px;line-height:1.65;color:#4B5563;">${safeMessage}</p>

              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 20px;">
                <tr>
                  <td style="border-radius:10px;background-color:#0077B6;">
                    <a href="${primaryHref}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 22px;font-size:14px;font-weight:600;color:#FFFFFF;text-decoration:none;">${safeActionLabel}</a>
                  </td>
                </tr>
              </table>

              <p style="margin:0;font-size:13px;line-height:1.6;color:#6B7280;">
                Open your full <a href="${trackerHref}" target="_blank" rel="noopener noreferrer" style="color:#0077B6;font-weight:600;text-decoration:underline;">ClaimIt Application Tracker</a> to manage checklists, notes, and status updates.
              </p>
            </td>
          </tr>

          <tr>
            <td style="padding:18px 28px;background-color:#F9FAFB;border-top:1px solid #F3F4F6;">
              <p style="margin:0 0 6px;font-size:12px;line-height:1.5;color:#6B7280;">${safeReason}</p>
              <p style="margin:0;font-size:12px;line-height:1.5;color:#6B7280;">
                Manage your notification preferences anytime in <a href="${settingsHref}" target="_blank" rel="noopener noreferrer" style="color:#0077B6;text-decoration:underline;">Account Settings</a>. ClaimIt never asks for Aadhaar numbers, passwords, or sensitive documents via email.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textParts = [
    `Hi ${userName || "there"},`,
    schemeName ? `Scheme: ${schemeName}` : null,
    `${title}`,
    `${message}`,
    `${actionLabel}: ${resolveAbsoluteUrl(actionUrl)}`,
    `My Claims Tracker: ${resolveAbsoluteUrl(trackerUrl)}`,
    `---`,
    reasonText ||
      "You received this email because you registered on ClaimIt and enabled email notifications for this category.",
    `Manage preferences: ${resolveAbsoluteUrl("/settings")}`,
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
    category: "System Notifications",
    title: "Verify your email address",
    message:
      "Confirm your registered email address to receive application tracking reminders, document checklist updates, and scheme deadline alerts from ClaimIt.",
    actionLabel: "Verify Email Address",
    actionUrl: verifyUrl,
    trackerUrl: "/my-claims",
    subject: "Verify your email address — ClaimIt",
    reasonText:
      "You received this email because an account was registered or updated with this email address on ClaimIt.",
  });
}

function buildPasswordResetEmail({ userName, resetUrl, expiresMinutes = 15 }) {
  const safeName = escapeHtml(userName || "there");
  const safeHref = escapeHtml(resolveAbsoluteUrl(resetUrl));
  const absoluteUrl = resolveAbsoluteUrl(resetUrl);
  const safeMinutes = Number(expiresMinutes) || 15;
  const cleanSubject = sanitizeHeaderText("Reset Your Password — ClaimIt");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(cleanSubject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F3EEE8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#F3EEE8;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:580px;background-color:#FFFFFF;border:1px solid #E4DDD3;border-radius:18px;overflow:hidden;">
          <tr>
            <td style="background-color:#17645F;padding:24px 28px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td>
                    <span style="font-size:21px;font-weight:700;color:#FFFFFF;letter-spacing:-0.02em;">ClaimIt</span>
                    <span style="display:block;font-size:12px;color:#DCEEEB;margin-top:4px;">Government Benefits Discovery &amp; Eligibility Platform</span>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;background-color:rgba(255,255,255,0.16);color:#FFFFFF;font-size:11px;font-weight:600;padding:5px 10px;border-radius:999px;">Account Security</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding:28px;">
              <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#374151;">Hi ${safeName},</p>

              <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;font-weight:700;color:#000000;">Reset Your Password</h1>

              <p style="margin:0 0 22px;font-size:15px;line-height:1.65;color:#4B5563;">
                We received a request to reset the password for your ClaimIt account. Tap the button below to choose a new password.
              </p>

              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 22px;">
                <tr>
                  <td style="border-radius:12px;background-color:#17645F;">
                    <a href="${safeHref}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:600;color:#FFFFFF;text-decoration:none;">Reset Password</a>
                  </td>
                </tr>
              </table>

              <div style="margin:0 0 20px;padding:12px 14px;background-color:#FAF7F3;border:1px solid #E4DDD3;border-radius:12px;">
                <p style="margin:0;font-size:13px;line-height:1.55;color:#374151;">
                  <strong style="color:#17645F;">Expires in ${safeMinutes} minutes:</strong> For your protection, this single-use reset link expires automatically after ${safeMinutes} minutes.
                </p>
              </div>

              <p style="margin:0 0 8px;font-size:12px;font-weight:600;color:#6B7280;">
                If the button doesn&apos;t open, copy and paste this link into your browser:
              </p>
              <p style="margin:0 0 22px;font-size:12px;line-height:1.5;word-break:break-all;color:#17645F;">
                <a href="${safeHref}" target="_blank" rel="noopener noreferrer" style="color:#17645F;text-decoration:underline;">${safeHref}</a>
              </p>

              <p style="margin:0;font-size:13px;line-height:1.6;color:#6B7280;">
                Didn&apos;t request a password reset? You can safely ignore this email — your password will stay unchanged, and no one can access your account without opening this link.
              </p>
            </td>
          </tr>

          <tr>
            <td style="padding:18px 28px;background-color:#FAF7F3;border-top:1px solid #E4DDD3;">
              <p style="margin:0;font-size:12px;line-height:1.5;color:#6B7280;">
                ClaimIt never asks for your password, OTP, or Aadhaar details via email or phone.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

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
  const safeMessage = escapeHtml(String(message || "").trim()).replace(/\r?\n/g, "<br/>");
  const cleanSubject = sanitizeHeaderText(
    `[ClaimIt Contact] ${topic || "General inquiry"} — ${name || email}`
  );

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(cleanSubject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F3EEE8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#F3EEE8;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:580px;background-color:#FFFFFF;border:1px solid #E4DDD3;border-radius:18px;overflow:hidden;">
          <tr>
            <td style="background-color:#17645F;padding:22px 28px;">
              <span style="font-size:20px;font-weight:700;color:#FFFFFF;">ClaimIt Support</span>
              <span style="display:block;font-size:12px;color:#DCEEEB;margin-top:4px;">New Contact Inquiry</span>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <p style="margin:0 0 8px;font-size:13px;color:#6B7280;"><strong>Topic:</strong> ${safeTopic}</p>
              <p style="margin:0 0 8px;font-size:13px;color:#6B7280;"><strong>From:</strong> ${safeName} (${safeEmail})</p>
              <div style="margin:16px 0 0;padding:14px 16px;background-color:#FAF7F3;border:1px solid #E4DDD3;border-radius:12px;font-size:14px;line-height:1.65;color:#111827;">
                ${safeMessage}
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    `New ClaimIt Contact Inquiry`,
    `Topic: ${sanitizeHeaderText(topic || "General inquiry")}`,
    `From: ${sanitizeHeaderText(name || "ClaimIt Visitor")} <${sanitizeHeaderText(email || "")}>`,
    `---`,
    String(message || "").trim(),
  ].join("\n");

  return {
    subject: cleanSubject,
    html,
    text,
  };
}

function buildRegistrationOtpEmail({
  userName,
  otp,
  expiresMinutes = 10,
}) {
  const safeName = escapeHtml(userName || "there");
  const safeOtp = escapeHtml(String(otp || "").trim());
  const safeMinutes = Number(expiresMinutes) || 10;
  const cleanSubject = sanitizeHeaderText(
    "Verify your email address — ClaimIt OTP"
  );

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(cleanSubject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F3EEE8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#F3EEE8;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:580px;background-color:#FFFFFF;border:1px solid #E4DDD3;border-radius:18px;overflow:hidden;">
          <tr>
            <td style="background-color:#17645F;padding:24px 28px;">
              <span style="font-size:20px;font-weight:700;color:#FFFFFF;letter-spacing:-0.02em;">ClaimIt</span>
              <span style="display:block;font-size:12px;color:#DCEEEB;margin-top:4px;">Account Email Verification</span>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#374151;">Hi ${safeName},</p>
              <h1 style="margin:0 0 10px;font-size:21px;line-height:1.35;font-weight:700;color:#111827;">Verify Your Email Address</h1>
              <p style="margin:0 0 20px;font-size:14px;line-height:1.65;color:#4B5563;">
                Enter the 6-digit verification code below to complete your ClaimIt registration.
              </p>
              <div style="margin:0 0 20px;padding:18px 20px;background-color:#FAF7F3;border:1px solid #D5E8E5;border-radius:14px;text-align:center;">
                <span style="display:inline-block;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:32px;font-weight:700;letter-spacing:0.32em;color:#17645F;">${safeOtp}</span>
              </div>
              <p style="margin:0 0 10px;font-size:13px;line-height:1.6;color:#374151;">
                This code expires in <strong>${safeMinutes} minutes</strong> and can only be used once.
              </p>
              <p style="margin:0;font-size:13px;line-height:1.6;color:#6B7280;">
                If you did not create a ClaimIt account, please ignore this email or change your password if concerned.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background-color:#FAF7F3;border-top:1px solid #E4DDD3;">
              <p style="margin:0;font-size:12px;line-height:1.5;color:#6B7280;">
                Never share your verification code with anyone. ClaimIt support will never ask for this code.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    `Hi ${userName || "there"},`,
    "Verify Your Email Address — ClaimIt",
    `Your 6-digit verification code is: ${String(otp || "").trim()}`,
    `This code expires in ${safeMinutes} minutes and can only be used once.`,
    "If you did not create a ClaimIt account, you can safely ignore this email.",
  ].join("\n\n");

  return {
    subject: cleanSubject,
    html,
    text,
  };
}

module.exports = {
  escapeHtml,
  sanitizeHeaderText,
  resolveAbsoluteUrl,
  buildNotificationEmail,
  buildVerificationEmail,
  buildRegistrationOtpEmail,
  buildPasswordResetEmail,
  buildContactEmail,
};
