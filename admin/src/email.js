import nodemailer from "nodemailer";

export function createEmailSender(config) {
  const mock = config.emailMode === "mock"
    || (!config.emailMode && config.nodeEnv !== "production");
  const smtp = config.emailMode === "smtp";
  const configured = mock || (smtp && Boolean(
    config.smtpHost
    && Number.isInteger(config.smtpPort)
    && config.smtpPort > 0
    && config.emailFrom
    && Boolean(config.smtpUser) === Boolean(config.smtpPass)
  ));
  const transporter = configured && smtp
    ? nodemailer.createTransport({
        host: config.smtpHost,
        port: config.smtpPort,
        secure: config.smtpSecure,
        ...(config.smtpUser ? { auth: { user: config.smtpUser, pass: config.smtpPass } } : {})
      })
    : null;

  return {
    isConfigured: () => configured,
    send: async ({ to, subject, text }) => {
      if (mock) return { mocked: true };
      if (!transporter) {
        throw new Error("SMTP email is not configured.");
      }
      await transporter.sendMail({ from: config.emailFrom, to, subject, text });
      return { mocked: false };
    }
  };
}
