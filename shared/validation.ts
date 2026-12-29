// Account input rules shared by the server and the auth screens, so the two
// sides cannot drift apart.

export const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/i;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const USERNAME_ERROR =
	"Username must be 3–32 characters and can only contain letters, numbers, dots, underscores, or dashes.";
export const EMAIL_ERROR = "Please enter a valid email address.";
export const PASSWORD_MISMATCH_ERROR = "Passwords do not match.";

export function usernameError(value: string): string | null {
	return USERNAME_PATTERN.test(value.trim()) ? null : USERNAME_ERROR;
}

// An empty email is allowed; only a filled-in value has to look like an address.
export function emailError(value: string): string | null {
	const email = value.trim();
	if (email.length === 0) return null;
	return EMAIL_PATTERN.test(email) ? null : EMAIL_ERROR;
}

export function confirmPasswordError(
	password: string,
	confirmPassword: string,
): string | null {
	return password === confirmPassword ? null : PASSWORD_MISMATCH_ERROR;
}
