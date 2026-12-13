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

module.exports = {
  escapeHtml,
  sanitizeHeaderText,
  resolveAbsoluteUrl,
  buildNotificationEmail,
  buildVerificationEmail,
};
