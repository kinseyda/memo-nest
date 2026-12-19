// Sends password reset emails through the Resend HTTP API. Each deployment
// supplies its own API key and verified sender domain.

const RESEND_API_URL = "https://api.resend.com/emails";

export function isEmailResetConfigured(): boolean {
	return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

export async function sendPasswordResetEmail(
	to: string,
	resetLink: string,
): Promise<void> {
	const apiKey = process.env.RESEND_API_KEY;
	const from = process.env.EMAIL_FROM;
	if (!apiKey || !from) {
		return;
	}
	const response = await fetch(RESEND_API_URL, {
		method: "POST",
		headers: {
			Authorization: `Bearer ${apiKey}`,
			"Content-Type": "application/json",
		},
		body: JSON.stringify({
			from,
			to: [to],
			subject: "Reset your MemoNest password",
			text: `Use this link to reset your MemoNest password:\n\n${resetLink}\n\nIf you did not ask for this, ignore this email.`,
		}),
		signal: AbortSignal.timeout(10_000),
	});
	if (!response.ok) {
		console.error(`[auth] Resend error: HTTP ${response.status}`);
	}
}
