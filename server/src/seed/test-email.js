import 'dotenv/config';
import nodemailer from 'nodemailer';

const recipient = String(process.argv[2] || '').trim();
const required = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM_EMAIL'];
const missing = required.filter((key) => !process.env[key]);

if (missing.length) {
  console.error(`[email:test] Missing settings in server/.env: ${missing.join(', ')}`);
  process.exit(1);
}
if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(recipient)) {
  console.error('Usage: npm run email:test -- student@example.com');
  process.exit(1);
}

const port = Number(process.env.SMTP_PORT);
const transport = nodemailer.createTransport({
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

try {
  await transport.verify();
  console.log('[email:test] SMTP login succeeded. Sending one test email...');
  await transport.sendMail({
    from: { name: process.env.SMTP_FROM_NAME || 'OnCampus Placement Cell', address: process.env.SMTP_FROM_EMAIL },
    to: recipient,
    subject: 'OnCampus email setup test',
    text: 'This confirms that the OnCampus placement-cell email account can send messages.'
  });
  console.log(`[email:test] Test email sent to ${recipient}. Check Inbox and Spam.`);
} catch (error) {
  console.error(`[email:test] Could not send: ${error.message}`);
  process.exitCode = 1;
} finally {
  transport.close();
}
