import { expect, type Page, test } from "@playwright/test";

const keycloakAuthUrl = /realms\/memo-nest\/protocol\/openid-connect\/auth/;

async function login(page: Page, username: string, password: string) {
  await page.goto("/");
  await page.fill("#username", username);
  await page.fill("#password", password);
  await page.click("#kc-login");
}

test("unauthenticated visitors are redirected to Keycloak", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(keycloakAuthUrl);
  await expect(page.locator("#kc-form-login")).toBeVisible();
});

test("wrong credentials show an error and stay on the login page", async ({ page }) => {
  await login(page, "demo", "wrong-password");
  await expect(page.getByText(/invalid username or password/i)).toBeVisible();
  await expect(page.locator("#username")).toBeVisible();
});

test("demo user logs in and sees their auth data from the API", async ({ page }) => {
  await login(page, "demo", "demopassword");
  await expect(page.getByRole("heading", { name: "Hello world" })).toBeVisible();
  await expect(page.getByText(/authenticated via keycloak/i)).toBeVisible();
  await expect(page.getByText("demo", { exact: true })).toBeVisible();
  await expect(page.getByText(/demo@memo-nest\.local/)).toBeVisible();
});

test("signing out returns to the Keycloak login screen", async ({ page }) => {
  await login(page, "demo", "demopassword");
  await expect(page.getByRole("heading", { name: "Hello world" })).toBeVisible();
  await page.getByRole("button", { name: /sign out/i }).click();
  await expect(page).toHaveURL(keycloakAuthUrl);
  await expect(page.locator("#kc-form-login")).toBeVisible();
});
