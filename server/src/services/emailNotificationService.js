import nodemailer from 'nodemailer';
import User from '../models/User.js';
import Notification from '../models/Notification.js';
import { publicAppUrl } from '../config/publicUrl.js';

let transporter;
let warnedUnconfigured = false;

export function emailIsConfigured() {
  return Boolean(
    process.env.SMTP_HOST && process.env.SMTP_PORT && process.env.SMTP_USER &&
    process.env.SMTP_PASS && process.env.SMTP_FROM_EMAIL
  );
}

function getTransporter() {
  if (!emailIsConfigured()) return null;
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: process.env.SMTP_SECURE
        ? process.env.SMTP_SECURE.toLowerCase() === 'true'
        : port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000
    });
  }
  return transporter;
}

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));

function notificationUrl(notification) {
  const base = publicAppUrl();
  if (notification.driveId) return `${base}/portal/placement-drives?drive=${notification.driveId}`;
  if (notification.eventId) return `${base}/portal/calendar?event=${notification.eventId}`;
  return `${base}/portal/notifications`;
}

async function sendOne(transport, notification, user) {
  const url = notificationUrl(notification);
  const title = String(notification.title || 'Placement update');
  const message = String(notification.message || 'You have a new placement update.');
  const fromName = process.env.SMTP_FROM_NAME || 'OnCampus Placement Cell';
  const fromAddress = process.env.SMTP_FROM_EMAIL;
  await transport.sendMail({
    from: { name: fromName, address: fromAddress },
    to: user.email,
    replyTo: fromAddress,
    subject: `OnCampus: ${title}`,
    text: `${title}\n\n${message}\n\nOpen OnCampus: ${url}`,
    html: `<main style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#173348"><h2>${escapeHtml(title)}</h2><p>${escapeHtml(message).replace(/\n/g, '<br>')}</p><p><a href="${escapeHtml(url)}" style="display:inline-block;background:#022e4a;color:#fff;padding:11px 18px;border-radius:8px;text-decoration:none">Open OnCampus</a></p><p style="color:#667085;font-size:12px">Sent by ${escapeHtml(fromName)}</p></main>`
  });
}

/** Best-effort email delivery; SMTP errors never roll back in-app notifications. */
export async function deliverNotificationEmails(notifications = []) {
  if (!notifications.length) return { sent: 0, failed: 0, skipped: 0 };

  const transport = getTransporter();
  if (!transport) {
    if (!warnedUnconfigured) {
      console.info('[email] SMTP is not configured; outbound email is skipped.');
      warnedUnconfigured = true;
    }
    await Notification.updateMany(
      { _id: { $in: notifications.map((item) => item._id) } },
      { $set: { 'channels.email': 'SKIPPED' } }
    ).catch(() => {});
    return { sent: 0, failed: 0, skipped: notifications.length };
  }

  const userIds = [...new Set(notifications.map((item) => String(item.studentId)))];
  const users = await User.find({ _id: { $in: userIds } }).select('email name').lean();
  const userById = new Map(users.map((user) => [String(user._id), user]));
  const counts = { sent: 0, failed: 0, skipped: 0 };
  const work = notifications.map((notification) => async () => {
    const user = userById.get(String(notification.studentId));
    if (!user?.email) {
      counts.skipped += 1;
      await Notification.updateOne({ _id: notification._id }, { $set: { 'channels.email': 'SKIPPED' } }).catch(() => {});
      return;
    }
    try {
      await Notification.updateOne({ _id: notification._id }, { $set: { 'channels.email': 'PENDING' } });
      await sendOne(transport, notification, user);
      counts.sent += 1;
      await Notification.updateOne({ _id: notification._id }, { $set: { 'channels.email': 'SENT' } });
    } catch (error) {
      counts.failed += 1;
      console.error(`[email] could not send notification ${notification._id} to ${user.email}:`, error.message);
      await Notification.updateOne({ _id: notification._id }, { $set: { 'channels.email': 'FAILED' } }).catch(() => {});
    }
  });

  // Avoid opening an unbounded number of SMTP connections for a drive-wide announcement.
  for (let index = 0; index < work.length; index += 5) {
    await Promise.all(work.slice(index, index + 5).map((send) => send()));
  }
  return counts;
}
