const nodemailer = require("nodemailer");
const { sanitizeHeaderText } = require("../templates/emailTemplates");

let cachedTransporter = null;
let customTestTransporter = null;

const DEFAULT_SMTP_TIMEOUT_MS = 10000;

function parsePositiveInt(rawValue, fallback) {
  const parsed = Number(rawValue);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function resolveSmtpConfig() {
  const provider = (process.env.EMAIL_PROVIDER || "brevo").toLowerCase();

  let defaultHost = "";
  let defaultPort = 587;

  if (provider === "brevo") {
    defaultHost = "smtp-relay.brevo.com";
    defaultPort = 587;
  } else if (provider === "gmail") {
    defaultHost = "smtp.gmail.com";
    defaultPort = 587;
  }

  const host = process.env.SMTP_HOST || defaultHost;
  const port = Number(process.env.SMTP_PORT || defaultPort);
  const user = (process.env.SMTP_USER || "").trim();
  const pass = process.env.SMTP_PASS || "";
  const isGmailSmtp =
    provider === "gmail" || host.toLowerCase().includes("gmail.com");

  const rawFromEmail = (process.env.EMAIL_FROM || "").trim();
  const isPlaceholderFrom =
    !rawFromEmail ||
    /@yourdomain\.com$/i.test(rawFromEmail) ||
    /\.local$/i.test(rawFromEmail);

  const fromEmail =
    isGmailSmtp && user && isPlaceholderFrom ? user : rawFromEmail || user || "";
  const fromName = sanitizeHeaderText(process.env.EMAIL_FROM_NAME || "ClaimIt");

  return {
    provider,
    isGmailSmtp,
    host,
    port,
    secure: port === 465,
    user,
    pass,
    fromEmail,
    fromName,
  };
}

function isEmailConfigured() {
  if (customTestTransporter) return true;
  const cfg = resolveSmtpConfig();
  return Boolean(cfg.host && cfg.port && cfg.user && cfg.pass && cfg.fromEmail);
}

function getTransporter() {
  if (customTestTransporter) return customTestTransporter;
  if (cachedTransporter) return cachedTransporter;

  const cfg = resolveSmtpConfig();
  if (!cfg.host || !cfg.user || !cfg.pass) {
    return null;
  }

  const timeoutMs = parsePositiveInt(
    process.env.SMTP_TIMEOUT_MS,
    DEFAULT_SMTP_TIMEOUT_MS
  );
  cachedTransporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    connectionTimeout: timeoutMs,
    greetingTimeout: timeoutMs,
    socketTimeout: timeoutMs * 2,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
  });

  return cachedTransporter;
}

function setTransporterForTesting(transporter) {
  customTestTransporter = transporter;
}

function resetTransporter() {
  customTestTransporter = null;
  cachedTransporter = null;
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

  const transporter = getTransporter();
  if (!transporter) {
    throw new Error(
      "Email provider is not configured (missing SMTP_HOST, SMTP_USER, or SMTP_PASS)."
    );
  }

  const cfg = resolveSmtpConfig();
  const fromEmail = sanitizeHeaderText(cfg.fromEmail || cfg.user || "no-reply@claimit.local");
  const fromHeader = cfg.fromName
    ? `"${cfg.fromName.replace(/"/g, "")}" <${fromEmail}>`
    : fromEmail;

  const effectiveReplyTo = cleanReplyTo || (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromEmail) ? fromEmail : undefined);

  if (
    cfg.isGmailSmtp &&
    cfg.user &&
    fromEmail &&
    cfg.user.toLowerCase() !== fromEmail.toLowerCase()
  ) {
    console.warn(
      "[EmailService] EMAIL_FROM differs from authenticated Gmail SMTP_USER; Gmail may rewrite From or flag alignment."
    );
  }

  const info = await transporter.sendMail({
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

function getDeliveryDiagnostics() {
  const cfg = resolveSmtpConfig();
  const clientUrl = (process.env.CLIENT_URL || "http://localhost:5173").trim();
  const clientIsHttps = /^https:\/\//i.test(clientUrl);
  const gmailSenderAligned =
    !cfg.isGmailSmtp ||
    !cfg.user ||
    !cfg.fromEmail ||
    cfg.user.toLowerCase() === cfg.fromEmail.toLowerCase();

  return {
    configured: isEmailConfigured(),
    provider: cfg.provider,
    isGmailSmtp: cfg.isGmailSmtp,
    gmailSenderAligned,
    clientUrl,
    clientIsHttps,
    hasCustomTestTransporter: Boolean(customTestTransporter),
  };
}

module.exports = {
  resolveSmtpConfig,
  isEmailConfigured,
  getDeliveryDiagnostics,
  sendMail,
  setTransporterForTesting,
  resetTransporter,
};
