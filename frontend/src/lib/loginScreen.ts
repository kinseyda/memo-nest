// Which panel the sign-in screen shows. Kept as pure decisions so the flow is
// easy to reason about and test without mounting the view.

export type AuthMode = "online" | "offline";

export type LoginScreen =
	| "onlineForm"
	| "offlineUnlock"
	| "offlineStart"
	| "webNeedsNetwork";

// The mode the screen opens on. A device with a saved account opens on the
// on-device path because unlocking is one tap. A request to sign in to a server
// (for example from Settings) opens on the server form instead.
export function initialAuthMode(input: {
	native: boolean;
	hasOfflineAccount: boolean;
	preferServerSignIn?: boolean;
}): AuthMode {
	if (!input.native) return "online";
	if (input.preferServerSignIn) return "online";
	return input.hasOfflineAccount ? "offline" : "online";
}

// Native screens follow the picked mode. A slow or failed connection check never
// moves the user to another tab.
export function loginScreenForNative(
	mode: AuthMode,
	hasOfflineAccount: boolean,
): LoginScreen {
	if (mode === "online") return "onlineForm";
	return hasOfflineAccount ? "offlineUnlock" : "offlineStart";
}

// The web client has no mode picker. It only offers the on-device path when the
// device has no network. An unreachable server keeps the server form visible so
// the user can correct the address.
export function loginScreenForWeb(input: {
	noNetwork: boolean;
	hasOfflineAccount: boolean;
	isLocalAccount: boolean;
}): LoginScreen {
	if (input.hasOfflineAccount && (input.noNetwork || input.isLocalAccount)) {
		return "offlineUnlock";
	}
	if (input.noNetwork) return "webNeedsNetwork";
	return "onlineForm";
}
