const emailService = require("../services/email.service");
const { buildContactEmail } = require("../templates/emailTemplates");
const {
  sanitizeErrorForLog,
  forwardUnexpectedError,
} = require("../middlewares/errorHandler.middleware");

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_TOPICS = new Set([
  "General inquiry",
  "Bug report",
  "Feature suggestion",
  "Press / media",
  "Partnership",
  "Other",
]);

const submitContactForm = async (req, res, next) => {
  try {
    const { name, email, topic, message } = req.body || {};

    if (typeof name !== "string" || name.trim().length < 2 || name.trim().length > 100) {
      return res.status(400).json({
        success: false,
        message: "Please enter your name (2 to 100 characters).",
      });
    }

    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (!cleanEmail || !EMAIL_PATTERN.test(cleanEmail) || cleanEmail.length > 254) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address.",
      });
    }

    const cleanTopic =
      typeof topic === "string" && ALLOWED_TOPICS.has(topic.trim())
        ? topic.trim()
        : "General inquiry";

    if (
      typeof message !== "string" ||
      message.trim().length < 10 ||
      message.trim().length > 2000
    ) {
      return res.status(400).json({
        success: false,
        message: "Please enter a message (10 to 2000 characters).",
      });
    }

    if (!emailService.isEmailConfigured()) {
      return res.status(503).json({
        success: false,
        code: "EMAIL_NOT_CONFIGURED",
        message:
          "Contact email delivery is currently unavailable on the server. Please email claimit.india@gmail.com directly.",
      });
    }

    const cfg = emailService.resolveEmailConfig();
    const supportRecipient =
      process.env.CONTACT_TO_EMAIL || cfg.fromEmail || cfg.senderEmail;

    if (!supportRecipient || !EMAIL_PATTERN.test(supportRecipient)) {
      return res.status(503).json({
        success: false,
        code: "EMAIL_NOT_CONFIGURED",
        message:
          "Contact recipient email is not configured on the server. Please email claimit.india@gmail.com directly.",
      });
    }

    const mail = buildContactEmail({
      name: name.trim(),
      email: cleanEmail,
      topic: cleanTopic,
      message: message.trim(),
    });

    try {
      await emailService.sendMail({
        to: supportRecipient,
        replyTo: cleanEmail,
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
      });
    } catch (sendErr) {
      console.error(
        "[Contact] Failed to deliver contact inquiry:",
        sanitizeErrorForLog(sendErr)
      );
      return res.status(502).json({
        success: false,
        message:
          "We could not deliver your message right now. Please email claimit.india@gmail.com directly.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Your message has been sent. We'll respond within one business day.",
    });
  } catch (error) {
    return forwardUnexpectedError(error, req, res, next);
  }
};

module.exports = {
  submitContactForm,
};
