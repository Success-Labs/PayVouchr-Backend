import twilio from 'twilio';
import nodemailer from 'nodemailer';
import { env } from '../config/env';
import { pool } from '../db/pool';
import { logger } from '../utils/logger';
import { NotificationChannel } from '../types';

interface SendNotificationInput {
  voucher_id: string;
  channel: NotificationChannel;
  recipient: string;
  code: string;
}

const smsMessage = (code: string) =>
  `You've received a Vouchr payment voucher! Redeem your code at https://vouchr.app/redeem\nCode: ${code}`;

const emailHtml = (code: string) => `
<h2>You've received a Vouchr payment voucher!</h2>
<p>Someone has sent you a payment voucher on the Stellar network.</p>
<p><strong>Voucher Code:</strong> <code style="font-size:1.4em">${code}</code></p>
<p><a href="https://vouchr.app/redeem?code=${code}">Click here to redeem</a></p>
<hr/>
<small>Powered by <a href="https://vouchr.app">Vouchr</a> — Offline-Friendly Payments on Stellar</small>
`;

export async function sendNotification(input: SendNotificationInput): Promise<void> {
  const { voucher_id, channel, recipient, code } = input;

  // Insert pending record
  const { rows } = await pool.query(
    `INSERT INTO notifications (voucher_id, channel, recipient) VALUES ($1, $2, $3) RETURNING id`,
    [voucher_id, channel, recipient],
  );
  const notifId: string = rows[0].id;

  try {
    if (channel === 'sms') {
      await sendSms(recipient, smsMessage(code));
    } else {
      await sendEmail(recipient, code);
    }

    await pool.query(
      `UPDATE notifications SET status = 'sent', sent_at = NOW() WHERE id = $1`,
      [notifId],
    );
    logger.info('Notification sent', { channel, recipient, voucher_id });
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    await pool.query(
      `UPDATE notifications SET status = 'failed', error = $2 WHERE id = $1`,
      [notifId, error],
    );
    logger.error('Notification failed', { channel, recipient, error });
    // Non-fatal — don't throw; voucher was already created
  }
}

async function sendSms(to: string, body: string): Promise<void> {
  if (!env.TWILIO_ACCOUNT_SID || !env.TWILIO_AUTH_TOKEN) {
    logger.warn('Twilio not configured — skipping SMS');
    return;
  }
  const client = twilio(env.TWILIO_ACCOUNT_SID, env.TWILIO_AUTH_TOKEN);
  await client.messages.create({ from: env.TWILIO_PHONE_NUMBER, to, body });
}

async function sendEmail(to: string, code: string): Promise<void> {
  if (!env.SMTP_HOST) {
    logger.warn('SMTP not configured — skipping email');
    return;
  }
  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
  });
  await transporter.sendMail({
    from: env.EMAIL_FROM,
    to,
    subject: "You've received a Vouchr payment voucher!",
    html: emailHtml(code),
  });
}
