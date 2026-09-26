import {
	BiometricAuth,
	BiometryError,
	BiometryErrorType,
} from "@aparajita/capacitor-biometric-auth";
import { getPref, removePref, setPref } from "./preferences";
import type { MePayload } from "@shared/router";

const OFFLINE_ACCOUNT_KEY = "offline";

// Non-secret account metadata permitting offline unlock. The user id plus a
// couple of display strings are the only thing ever stored, so the offline
// gate never touches credentials. A "local" account was created entirely on
// this device and only exists there until it is attached to a server; a
// "server" account belongs to a MemoNest backend user.
export interface OfflineAccount {
	userId: string;
	kind: "local" | "server";
	username: string | null;
	displayName: string | null;
	createdAt: number;
}

function normalizeAccount(account: OfflineAccount): OfflineAccount {
	// Records written before accounts carried a kind are always server accounts.
	if (account.kind === "local") return account;
	return { ...account, kind: "server" };
}

// Offline "login" is a device unlock, not an auth event: only non-secret
// metadata (never any password material) is cached, and access is granted by
// the device owner satisfying biometrics or the device PIN/passcode/pattern.

export async function saveOfflineAccount(
	me: MePayload,
): Promise<OfflineAccount> {
	const account: OfflineAccount = {
		userId: me.id,
		kind: "server",
		username: me.username,
		displayName: me.fullName,
		createdAt: Date.now(),
	};
	await setPref(OFFLINE_ACCOUNT_KEY, account);
	return account;
}

export async function getOfflineAccount(): Promise<OfflineAccount | undefined> {
	const account = await getPref<OfflineAccount | undefined>(
		OFFLINE_ACCOUNT_KEY,
		undefined,
	);
	return account ? normalizeAccount(account) : undefined;
}

export async function clearOfflineAccount(): Promise<void> {
	await removePref(OFFLINE_ACCOUNT_KEY);
}

// Creates a device-local account: a fresh id on this device and no server
// involvement. Only non-secret metadata is stored; the caller must gate the
// first entry with promptDeviceAuth() just like any later unlock, so a local
// account is never reachable without satisfying the device's own lock.
export async function createLocalAccount(input: {
	displayName?: string;
}): Promise<OfflineAccount> {
	const displayName = input.displayName?.trim();
	const account: OfflineAccount = {
		userId: crypto.randomUUID(),
		kind: "local",
		username: null,
		displayName: displayName && displayName.length > 0 ? displayName : null,
		createdAt: Date.now(),
	};
	await setPref(OFFLINE_ACCOUNT_KEY, account);
	return account;
}

// Why a device prompt failed, so the UI can tell the user what to fix instead
// of a blanket "could not unlock".
export type UnlockFailureKind =
	| "pluginUnavailable" // no Capacitor biometric plugin (plain web build)
	| "notAvailable" // no biometry enrolled and no device screen lock at all
	| "noBiometry" // biometry not enrolled; device credential unavailable
	| "deviceNotSecure" // device has no PIN/pattern/passcode set
	| "cancelled"
	| "lockout" // too many failed attempts; system rate-limited us
	| "failed";

export type UnlockResult =
	{ ok: true } | { ok: false; kind: UnlockFailureKind };

function classifyBiometryError(error: unknown): UnlockFailureKind {
	if (error instanceof BiometryError) {
		switch (error.code) {
			case BiometryErrorType.userCancel:
			case BiometryErrorType.systemCancel:
			case BiometryErrorType.appCancel:
			case BiometryErrorType.userFallback:
				return "cancelled";
			case BiometryErrorType.biometryLockout:
				return "lockout";
			case BiometryErrorType.biometryNotAvailable:
			case BiometryErrorType.biometryNotEnrolled:
				return "noBiometry";
			case BiometryErrorType.noDeviceCredential:
			case BiometryErrorType.passcodeNotSet:
				return "deviceNotSecure";
			default:
				return "failed";
		}
	}
	return "failed";
}

// Prompts for device authentication and resolves only with the user having
// satisfied it. All failure modes (nothing to authenticate with, cancellation,
// lockout, plugin unavailable) resolve with a reason for the UI.
export async function promptDeviceAuth(): Promise<UnlockResult> {
	let biometry;
	try {
		biometry = await BiometricAuth.checkBiometry();
	} catch {
		// Plugin not registered (e.g. a web build outside Capacitor).
		return { ok: false, kind: "pluginUnavailable" };
	}
	if (!biometry.isAvailable && !biometry.deviceIsSecure) {
		return { ok: false, kind: "notAvailable" };
	}
	try {
		await BiometricAuth.authenticate({
			reason: "Unlock MemoNest offline",
			cancelTitle: "Cancel",
			allowDeviceCredential: true,
			iosFallbackTitle: "Use passcode",
			androidTitle: "Unlock MemoNest",
			androidSubtitle: "Verify your identity to open your journal offline",
		});
		return { ok: true };
	} catch (error) {
		return { ok: false, kind: classifyBiometryError(error) };
	}
}
