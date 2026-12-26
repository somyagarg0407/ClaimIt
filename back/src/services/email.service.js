const { sanitizeHeaderText } = require("../templates/emailTemplates");
const gmailEmailProvider = require("./providers/gmailEmail.provider");

let customTestProvider = null;

function resolveEmailConfig(env = process.env) {
  return gmailEmailProvider.resolveGmailApiConfig(env);
}

function isEmailConfigured(env = process.env) {
  if (customTestProvider) return true;
  return resolveEmailConfig(env).configured;
}

function setTransporterForTesting(providerOrTransporter) {
  customTestProvider = providerOrTransporter || null;
}

function setProviderForTesting(provider) {
  setTransporterForTesting(provider);
}

function resetTransporter() {
  customTestProvider = null;
  gmailEmailProvider.resetProviderState();
}

function resetProvider() {
  resetTransporter();
}

function formatFromHeader(fromName, fromEmail) {
  const cleanName = sanitizeHeaderText(fromName).replace(/"/g, "");
  return cleanName ? `"${cleanName}" <${fromEmail}>` : fromEmail;
}

async function sendMail({ to, subject, html, text, replyTo }) {
  const cleanTo = sanitizeHeaderText(to).toLowerCase();
  if (!cleanTo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo)) {
    throw new Error("Invalid recipient email address.");
  }

  const cleanSubject = sanitizeHeaderText(subject);
  if (!cleanSubject) {
    throw new Error("Email subject is required.");
  }

  let cleanReplyTo;
  if (replyTo) {
    const candidateReply = sanitizeHeaderText(replyTo).toLowerCase();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidateReply)) {
      cleanReplyTo = candidateReply;
    }
  }

  const cfg = resolveEmailConfig();
  const fromEmail = sanitizeHeaderText(
    cfg.fromEmail || cfg.senderEmail || "no-reply@claimit.local"
  ).toLowerCase();
  const fromHeader = formatFromHeader(cfg.fromName, fromEmail);
  const effectiveReplyTo =
    cleanReplyTo ||
    (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromEmail) ? fromEmail : undefined);

  if (customTestProvider) {
    const info = await customTestProvider.sendMail({
      from: fromHeader,
      to: cleanTo,
      ...(effectiveReplyTo ? { replyTo: effectiveReplyTo } : {}),
      subject: cleanSubject,
      html,
      text,
    });

    return {
      messageId: info?.messageId || "",
      accepted: info?.accepted || [cleanTo],
    };
  }

  return gmailEmailProvider.sendMail({
    to: cleanTo,
    replyTo: effectiveReplyTo,
    subject: cleanSubject,
    html,
    text,
  });
}

function getDeliveryDiagnostics() {
  const cfg = resolveEmailConfig();
  const clientUrl = (process.env.CLIENT_URL || "http://localhost:5173").trim();
  const clientIsHttps = /^https:\/\//i.test(clientUrl);

  return {
    configured: isEmailConfigured(),
    provider: cfg.provider,
    scope: cfg.scope,
    gmailSenderAligned: cfg.senderAligned,
    timeoutMs: cfg.timeoutMs,
    clientUrl,
    clientIsHttps,
    hasCustomTestTransporter: Boolean(customTestProvider),
  };
}

module.exports = {
  resolveEmailConfig,
  isEmailConfigured,
  getDeliveryDiagnostics,
  sendMail,
  setTransporterForTesting,
  setProviderForTesting,
  resetTransporter,
  resetProvider,
  setFetchForTesting: gmailEmailProvider.setFetchForTesting,
};
