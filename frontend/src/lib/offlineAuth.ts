import { BiometricAuth, BiometryError, BiometryErrorType } from "@aparajita/capacitor-biometric-auth";
import { getPref, removePref, setPref } from "./preferences";
import type { MePayload } from "../../../shared/router";

const OFFLINE_ACCOUNT_KEY = "offline";

// Non-secret account metadata permitting offline unlock. The server user id
// plus a couple of display strings are the only thing ever stored, so the
// offline gate never touches credentials.
export interface OfflineAccount {
	userId: string;
	username: string | null;
	displayName: string | null;
	createdAt: number;
}

// Offline "login" is a device unlock, not an auth event: only non-secret
// metadata (never any password material) is cached, and access is granted by
// the device owner satisfying biometrics or the device PIN/passcode/pattern.

export async function saveOfflineAccount(me: MePayload): Promise<void> {
	await setPref(OFFLINE_ACCOUNT_KEY, {
		userId: me.id,
		username: me.username,
		displayName: me.fullName,
		createdAt: Date.now(),
	});
}

export async function getOfflineAccount(): Promise<OfflineAccount | undefined> {
	return getPref<OfflineAccount | undefined>(OFFLINE_ACCOUNT_KEY, undefined);
}

export async function clearOfflineAccount(): Promise<void> {
	await removePref(OFFLINE_ACCOUNT_KEY);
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

export type UnlockResult = { ok: true } | { ok: false; kind: UnlockFailureKind };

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