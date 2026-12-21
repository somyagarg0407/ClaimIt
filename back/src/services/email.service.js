const nodemailer = require("nodemailer");
const { sanitizeHeaderText } = require("../templates/emailTemplates");

let cachedTransporter = null;
let customTestTransporter = null;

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
  const user = process.env.SMTP_USER || "";
  const pass = process.env.SMTP_PASS || "";
  const fromEmail = process.env.EMAIL_FROM || user || "";
  const fromName = sanitizeHeaderText(process.env.EMAIL_FROM_NAME || "ClaimIt");

  return {
    provider,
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

  cachedTransporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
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
  const fromEmail = sanitizeHeaderText(cfg.fromEmail || "no-reply@claimit.local");
  const fromHeader = cfg.fromName
    ? `"${cfg.fromName.replace(/"/g, "")}" <${fromEmail}>`
    : fromEmail;

  const info = await transporter.sendMail({
    from: fromHeader,
    to: cleanTo,
    ...(cleanReplyTo ? { replyTo: cleanReplyTo } : {}),
    subject: cleanSubject,
    html,
    text,
  });

  return {
    messageId: info?.messageId || "",
    accepted: info?.accepted || [cleanTo],
  };
}

module.exports = {
  resolveSmtpConfig,
  isEmailConfigured,
  sendMail,
  setTransporterForTesting,
  resetTransporter,
};
