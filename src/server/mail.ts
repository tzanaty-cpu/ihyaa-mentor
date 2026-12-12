import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { env } from "@/server/env";
import { logger } from "@/server/logger";

export type Mail = { to: string; subject: string; text: string; html: string };

/** Last messages sent with the console transport, for tests and local development. */
export const consoleOutbox: Mail[] = [];

let transport: Transporter | undefined;

export async function sendMail(mail: Mail): Promise<void> {
  const e = env();
  if (e.MAIL_TRANSPORT === "console") {
    consoleOutbox.push(mail);
    if (consoleOutbox.length > 50) consoleOutbox.shift();
    if (e.NODE_ENV === "development") console.warn(`\n[mail:console] to ${mail.to}\n${mail.text}\n`);
    return;
  }
  transport ??= nodemailer.createTransport(e.SMTP_URL);
  await transport.sendMail({ from: e.MAIL_FROM, ...mail });
  logger.info({ event: "mail.sent", subject: mail.subject }, "mail sent");
}
