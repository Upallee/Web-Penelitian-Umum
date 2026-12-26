/**
 * Transactional email helper via Brevo REST API (zero external dependencies).
 * Requires BREVO_API_KEY and BREVO_SENDER_EMAIL in production.
 */

const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';

export async function sendTransactionalEmail({ toEmail, toName = '', subject, htmlContent }) {
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  const senderEmail = (process.env.BREVO_SENDER_EMAIL || 'noreply@agronote.app').trim();
  const senderName = (process.env.BREVO_SENDER_NAME || 'AgroNote').trim();

  if (!apiKey) {
    return { sent: false, reason: 'BREVO_API_KEY not configured' };
  }

  const res = await fetch(BREVO_ENDPOINT, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'api-key': apiKey,
    },
    body: JSON.stringify({
      sender: { name: senderName, email: senderEmail },
      to: [{ email: toEmail, name: toName || toEmail }],
      subject,
      htmlContent,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Brevo error (${res.status}): ${errText}`);
  }

  const data = await res.json().catch(() => ({}));
  return { sent: true, messageId: data.messageId || null };
}

export async function sendPasswordResetOtp({ email, name, otp }) {
  const safeName = name || email;
  return sendTransactionalEmail({
    toEmail: email,
    toName: safeName,
    subject: 'Kode Reset Password AgroNote',
    htmlContent: `
      <div style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;padding:20px;color:#0F2A24;">
        <h2 style="margin:0 0 12px;">Reset Password AgroNote</h2>
        <p>Halo <strong>${safeName}</strong>,</p>
        <p>Gunakan kode OTP berikut untuk mengatur ulang password akun Anda (berlaku 15 menit):</p>
        <div style="font-size:28px;font-weight:800;letter-spacing:6px;padding:14px 18px;background:#F2EEE3;border-radius:10px;text-align:center;margin:16px 0;">
          ${otp}
        </div>
        <p style="font-size:12px;color:#516860;">Abaikan email ini jika Anda tidak meminta reset password.</p>
      </div>
    `,
  });
}

export async function sendProPurchaseReceipt({ email, name, code, plan, expiresAt }) {
  const safeName = name || email;
  const planLabel = plan === 'pro_per_project'
    ? 'AgroNote Pro (Per-Proyek)'
    : plan === 'pro_12m'
      ? 'AgroNote Pro Unlimited (12 Bulan)'
      : 'AgroNote Pro Unlimited (6 Bulan)';

  return sendTransactionalEmail({
    toEmail: email,
    toName: safeName,
    subject: `Bukti Pembelian & Lisensi ${planLabel}`,
    htmlContent: `
      <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;padding:20px;color:#0F2A24;">
        <h2 style="margin:0 0 12px;">Terima Kasih Telah Upgrade ke AgroNote Pro</h2>
        <p>Halo <strong>${safeName}</strong>,</p>
        <p>Pembelian Anda telah terkonfirmasi. Berikut detail lisensi Anda:</p>
        <table style="width:100%;border-collapse:collapse;margin:14px 0;font-size:14px;">
          <tr><td style="padding:6px 0;color:#516860;">Paket</td><td style="padding:6px 0;font-weight:700;">${planLabel}</td></tr>
          <tr><td style="padding:6px 0;color:#516860;">Kode Lisensi</td><td style="padding:6px 0;font-weight:800;font-family:monospace;">${code}</td></tr>
          <tr><td style="padding:6px 0;color:#516860;">Berlaku Hingga</td><td style="padding:6px 0;">${expiresAt || 'Permanen (1 Proyek)'}</td></tr>
        </table>
        <p style="font-size:13px;">Buka aplikasi AgroNote → <strong>Akun &amp; Backup → Status Pro</strong>, lalu masukkan kode di atas jika belum aktif otomatis.</p>
      </div>
    `,
  });
}
