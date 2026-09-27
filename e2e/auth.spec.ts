import { expect, type Page, test } from "@playwright/test";

const signInUrl = /\/#\/sign-in$/;
const entriesUrl = /\/#\/entries$/;
const settingsUrl = /\/#\/settings$/;

async function signIn(page: Page, username: string, password: string) {
	await page.goto("/");
	await expect(page).toHaveURL(signInUrl);
	await page.fill("#email", username);
	await page.fill("#password", password);
	await page.click('button[type="submit"]');
}

// The nav carries routes only, so anything account-specific is reached through
// Settings.
async function openSettings(page: Page) {
	await page.getByRole("link", { name: "Settings" }).click();
	await expect(page).toHaveURL(settingsUrl);
}

// The signed-in username is a read-only label/value row, so the row is picked
// out by its label before its value is checked.
async function expectAccountName(page: Page, name: string) {
	await openSettings(page);
	const nameRow = page
		.locator(".panel")
		.filter({ has: page.getByText("Name", { exact: true }) });
	await expect(nameRow).toHaveText(new RegExp(name));
}

async function signOutFromSettings(page: Page) {
	await page.getByRole("button", { name: "Sign out" }).click();
	await expect(page).toHaveURL(signInUrl);
}

async function signOut(page: Page) {
	await openSettings(page);
	await signOutFromSettings(page);
}

test("unauthenticated visitors are redirected to the sign-in screen", async ({
	page,
}) => {
	await page.goto("/");
	await expect(page).toHaveURL(signInUrl);
	await expect(page.getByRole("heading", { name: "MemoNest" })).toBeVisible();
	await expect(page.getByLabel("Username")).toBeVisible();
});

test("wrong credentials show an error and stay on the sign-in screen", async ({
	page,
}) => {
	await signIn(page, "demo", "wrong-password");
	await expect(page.getByText(/wrong email or password/i)).toBeVisible();
	await expect(page).toHaveURL(signInUrl);
});

test("demo user signs in and sees their username from the API", async ({
	page,
}) => {
	await signIn(page, "demo", "demopassword1");
	await expect(page).toHaveURL(entriesUrl);
	await expect(page.getByRole("heading", { name: "Journals" })).toBeVisible();
	await expectAccountName(page, "demo");
});

test("signing out returns to the sign-in screen", async ({ page }) => {
	await signIn(page, "demo", "demopassword1");
	await expect(page).toHaveURL(entriesUrl);
	await signOut(page);
	await expect(page.getByLabel("Username")).toBeVisible();
});

test("a user can create an account with just a username and sign in again", async ({
	page,
}) => {
	const username = `tester${Date.now()}`;
	await page.goto("/#/sign-up");
	await page.fill("#username", username);
	await page.fill("#password", "sup3rsecret");
	await page.fill("#confirm-password", "sup3rsecret");
	await page.click('button[type="submit"]');
	await expect(page).toHaveURL(entriesUrl);
	await expectAccountName(page, username);

	// Signing back in with the username round-trips through the API.
	await signOut(page);
	await signIn(page, username, "sup3rsecret");
	await expect(page).toHaveURL(entriesUrl);
});

test("a username-only account can reset its password with a recovery code", async ({
	page,
}) => {
	// Sign in as demo and generate a set of recovery codes.
	await signIn(page, "demo", "demopassword1");
	await expect(page).toHaveURL(entriesUrl);
	await openSettings(page);

	await page.getByRole("button", { name: /generate codes/i }).click();
	const codeItems = page.locator(".recovery-code");
	await expect(codeItems.first()).toBeVisible();
	const codes = await codeItems.allTextContents();
	expect(codes.length).toBeGreaterThanOrEqual(2);

	// Sign out, then verify a recovery code unlocks a password change.
	await signOutFromSettings(page);
	await page.goto("/#/forgot-password");
	await page.getByRole("button", { name: "Recovery code" }).click();
	await page.fill("#recovery-username", "demo");
	await page.fill("#recovery-code", codes[0]);
	await page.fill("#recovery-password", "demopassword2");
	await page.fill("#recovery-confirm-password", "demopassword2");
	await page.click('button[type="submit"]');

	// The new password works; the old one no longer does.
	await signIn(page, "demo", "demopassword2");
	await expect(page).toHaveURL(entriesUrl);
	await signOut(page);
	await signIn(page, "demo", "demopassword1");
	await expect(page.getByText(/wrong email or password/i)).toBeVisible();

	// A used code is single-use: it cannot reset the password a second time.
	await page.goto("/#/forgot-password");
	await page.getByRole("button", { name: "Recovery code" }).click();
	await page.fill("#recovery-username", "demo");
	await page.fill("#recovery-code", codes[0]);
	await page.fill("#recovery-password", "demopassword3");
	await page.fill("#recovery-confirm-password", "demopassword3");
	await page.click('button[type="submit"]');
	await expect(
		page.getByText(/invalid recovery code or username/i),
	).toBeVisible();

	// Restore demo's original password so later runs start from a known state.
	await page.goto("/#/forgot-password");
	await page.getByRole("button", { name: "Recovery code" }).click();
	await page.fill("#recovery-username", "demo");
	await page.fill("#recovery-code", codes[1]);
	await page.fill("#recovery-password", "demopassword1");
	await page.fill("#recovery-confirm-password", "demopassword1");
	await page.click('button[type="submit"]');
	await signIn(page, "demo", "demopassword1");
	await expect(page).toHaveURL(entriesUrl);
});
