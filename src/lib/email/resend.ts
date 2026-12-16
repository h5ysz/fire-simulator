export interface PasswordResetEmailInput {
  to: string;
  fullName: string;
  resetUrl: string;
  expiresMinutes: number;
}

export async function sendPasswordResetEmail(input: PasswordResetEmailInput) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) throw new Error("RESEND_API_KEY is not configured");

  const from = process.env.PASSWORD_RESET_FROM?.trim() || "GCC LAB <noreply@gccelab.com>";
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [input.to],
      subject: "Reset your GCC LAB account password",
      html: `
        <div style="font-family:Segoe UI,Arial,sans-serif;max-width:560px;margin:0 auto;color:#4a0f1e">
          <div style="background:#751928;padding:20px;color:#fff"><strong>GCC LAB</strong></div>
          <div style="border:1px solid #e6cfd5;padding:24px">
            <h2 style="margin-top:0">Password reset</h2>
            <p>Hello ${input.fullName},</p>
            <p>Use the secure link below to set a new password. It expires in ${input.expiresMinutes} minutes.</p>
            <p style="margin:24px 0"><a href="${input.resetUrl}" style="display:inline-block;background:#751928;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px">Reset password</a></p>
            <p style="font-size:12px;color:#806a70">If you did not request this, ignore this email.</p>
          </div>
        </div>`,
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "Email provider rejected the request");
    throw new Error(`Password reset email failed: ${detail.slice(0,300)}`);
  }
}
