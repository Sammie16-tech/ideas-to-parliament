import nodemailer from "nodemailer";

function getTransporter() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT ?? "587");
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;
  if (!host || !user || !pass || !Number.isInteger(port)) return null;
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });
}

export async function sendVerificationEmail(to: string, verificationUrl: string) {
  const transporter = getTransporter();
  if (!transporter) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("SMTP settings are required to send account verification email.");
    }
    return verificationUrl;
  }
  await transporter.sendMail({
    from: process.env.EMAIL_FROM ?? "Ideas to Parliament <no-reply@ideas-to-parliament.co.ke>",
    to,
    subject: "Verify your Ideas to Parliament account",
    text: `Verify your email address using this link: ${verificationUrl}\n\nIf you did not create this account, ignore this email.`,
    html: `<p>Verify your email address to activate your account.</p><p><a href="${verificationUrl}">Verify email address</a></p><p>If you did not create this account, ignore this email.</p>`,
  });
  return null;
}

export async function sendPasswordResetEmail(to: string, resetUrl: string) {
  const transporter = getTransporter();
  if (!transporter) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("SMTP settings are required to send password reset email.");
    }
    return resetUrl;
  }
  await transporter.sendMail({
    from: process.env.EMAIL_FROM ?? "Ideas to Parliament <no-reply@ideas-to-parliament.co.ke>",
    to,
    subject: "Reset your Ideas to Parliament password",
    text: `Use this one-time link to reset your password: ${resetUrl}\n\nThis link expires in 30 minutes. If you did not request a reset, ignore this email.`,
    html: `<p>Use this one-time link to reset your password.</p><p><a href="${resetUrl}">Reset password</a></p><p>This link expires in 30 minutes. If you did not request a reset, ignore this email.</p>`,
  });
  return null;
}

export async function sendStaffInvitationEmail(to: string, invitationUrl: string) {
  const transporter = getTransporter();
  if (!transporter) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("SMTP settings are required to send staff invitations.");
    }
    return invitationUrl;
  }
  await transporter.sendMail({
    from: process.env.EMAIL_FROM ?? "Ideas to Parliament <no-reply@ideas-to-parliament.co.ke>",
    to,
    subject: "Set up your Ideas to Parliament staff account",
    text: `Use this one-time link to set your password and activate your staff account: ${invitationUrl}\n\nIf you were not expecting this invitation, ignore this email.`,
    html: `<p>Use this one-time link to set your password and activate your staff account.</p><p><a href="${invitationUrl}">Set up staff account</a></p><p>If you were not expecting this invitation, ignore this email.</p>`,
  });
  return null;
}
