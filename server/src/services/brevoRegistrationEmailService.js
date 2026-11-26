const BREVO_EMAIL_URL = "https://api.brevo.com/v3/smtp/email";

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[char]));
}

export async function sendRegistrationOtpBrevo(email, name, code) {
  const apiKey = process.env.BREVO_API_KEY;
  const fromEmail = process.env.SMTP_FROM_EMAIL;
  const fromName = process.env.SMTP_FROM_NAME || fromEmail;
  if (!apiKey || !fromEmail) {
    throw new Error("Brevo email is not configured. Set BREVO_API_KEY and SMTP_FROM_EMAIL.");
  }

  const safeName = escapeHtml(name);
  const response = await fetch(BREVO_EMAIL_URL, {
    method: "POST",
    headers: {
      "api-key": apiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      sender: { name: fromName, email: fromEmail },
      to: [{ email, name: String(name) }],
      subject: "Your OnCampus verification code",
      textContent: `Hi ${name},\n\nYour OnCampus email verification code is ${code}.\nIt expires in 5 minutes. Do not share this code with anyone.\n\nIf you did not request this, you can ignore this email.`,
      htmlContent: `<main style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#173348"><h2>Verify your OnCampus email</h2><p>Hi ${safeName},</p><p>Use this code to finish creating your student account:</p><p style="font-size:30px;font-weight:700;letter-spacing:8px;padding:16px;background:#f4f1ed;border-radius:10px;text-align:center">${code}</p><p>This code expires in <strong>5 minutes</strong>. Do not share it with anyone.</p><p style="color:#667085;font-size:12px">If you did not request this, you can ignore this email.</p></main>`,
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Brevo email API rejected the request (${response.status})${detail ? `: ${detail.slice(0, 500)}` : "."}`);
  }
}
