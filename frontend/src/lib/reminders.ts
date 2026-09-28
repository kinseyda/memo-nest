import { App } from "@capacitor/app";
import type {
	LocalNotificationSchema,
	LocalNotificationsPlugin,
} from "@capacitor/local-notifications";
import { getPref, removePref, setPref } from "./preferences";
import { getPlatform, isNative } from "./platform";

// A once-a-day nudge to write today's journal entry, delivered by the OS
// scheduler rather than a server: there is no backend in the loop, so it fires
// with the app closed and the MemoNest server unreachable — which is the point
// for a self-hosted, offline-first app.
//
// Device-local, like the theme: a reminder is only meaningful on the device
// that reminds you, so it is stored in device preferences and never enters the
// synced FileStore. Nothing here touches shared/, the router, or the sync
// engine.

const SETTING_KEY = "dailyReminder";

// Notification ids are 32-bit ints on Android, so these stay small and fixed.
// Cancelling addresses an id rather than calling cancelAll() so that adding
// another kind of notification later cannot be undone by editing the reminder.
const REMINDER_ID = 1;
const TEST_ID = 2;

const CHANNEL_ID = "reminders";

// Android silently drops a notification whose channel does not exist, and it
// will not let a channel's importance or sound change once created, so these
// values are the one chance to get them right.
const CHANNEL_NAME = "Journal reminders";
const CHANNEL_DESCRIPTION = "A daily nudge to write your journal entry.";

// The notification text is captured when the reminder is scheduled, not when it
// fires, so it cannot depend on anything that changes in between (entry counts,
// today's date). Keep it static.
const NOTIFICATION_TITLE = "MemoNest";
const NOTIFICATION_BODY = "Time to write today's journal entry.";

// Offered when the user turns the reminder on for the first time.
export const DEFAULT_REMINDER_TIME = "20:00";

export interface DailyReminder {
	enabled: boolean;
	/** Local wall-clock time of day as "HH:MM" on a 24-hour clock. */
	time: string;
}

const DEFAULT_REMINDER: DailyReminder = {
	enabled: false,
	time: DEFAULT_REMINDER_TIME,
};

export type ReminderPermission =
	"granted" | "denied" | "prompt" | "unsupported";

// Android reports the state per app and it can change from system settings
// while MemoNest is running, so permission is always read live rather than
// cached.
export type ReminderScheduleOutcome =
	| { status: "scheduled" }
	| { status: "cancelled" }
	| { status: "unsupported" }
	| { status: "permission-denied" }
	| { status: "bridge-unavailable" }
	| { status: "failed"; reason: string };

// Sending one immediately never takes anything off the schedule, so the
// cancelled outcome is not part of it.
export type TestReminderOutcome = Exclude<
	ReminderScheduleOutcome,
	{ status: "cancelled" }
>;

// The plugin is loaded on demand so the web bundle never carries it, matching
// the reasoning behind the dynamic import in export.ts. Every entry point
// returns the unsupported branch on web rather than throwing, so callers can
// treat native as the only interesting case.
let cachedPlugin: LocalNotificationsPlugin | undefined;

// The plugin object is a Proxy that reports itself as thenable, so handing it
// back across an async boundary makes the runtime try to unwrap it: resolving
// any promise with it calls its `then`, which the proxy refuses. That surfaces
// as a stray "LocalNotifications.then() is not implemented" and, because it
// happens during resolution, it cannot be caught by the caller's try/catch — the
// awaiting code simply never continues. Returning a plain wrapper keeps the
// thenable out of the resolution path.
interface LoadedNotifications {
	plugin: LocalNotificationsPlugin;
}

async function notifications(): Promise<LoadedNotifications | undefined> {
	if (!isNative()) return undefined;
	try {
		cachedPlugin ??= (
			await withTimeout(import("@capacitor/local-notifications"), "import")
		).LocalNotifications;
		return cachedPlugin ? { plugin: cachedPlugin } : undefined;
	} catch {
		// An unloadable plugin is indistinguishable from an absent one as far as
		// the caller is concerned, and caching the failure would keep retrying.
		return undefined;
	}
}

// A Capacitor plugin call is a promise over the native bridge, and when the
// native side is not there to answer — a build whose plugin never registered, a
// stale install, the web bundle opened inside a native webview — that promise
// never settles. Nothing rejects, so a plain try/catch cannot save the caller:
// an await on it hangs for the lifetime of the screen, which is what leaves the
// settings controls looking inert. Every call into the plugin is therefore
// bounded, and a timeout is reported as its own outcome so the UI can explain
// itself instead of silently doing nothing.
const BRIDGE_TIMEOUT_MS = 4000;

class BridgeTimeoutError extends Error {
	constructor(method: string) {
		super(`the notification bridge did not answer ${method}() in time`);
		this.name = "BridgeTimeoutError";
	}
}

function isBridgeTimeout(error: unknown): boolean {
	return error instanceof BridgeTimeoutError;
}

async function withTimeout<T>(
	operation: Promise<T>,
	method: string,
): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		const timer = setTimeout(
			() => reject(new BridgeTimeoutError(method)),
			BRIDGE_TIMEOUT_MS,
		);
		// The late settlement still needs clearing, or a rejected bridge call
		// that arrives after the timeout would surface as an unhandled rejection.
		operation.then(
			(value) => {
				clearTimeout(timer);
				resolve(value);
			},
			(error) => {
				clearTimeout(timer);
				reject(error);
			},
		);
	});
}

export function isReminderSupported(): boolean {
	return isNative();
}

// Preferences are stored as unvalidated JSON, so the shape is re-established
// on every read rather than trusted.
function normalize(stored: unknown): DailyReminder {
	if (typeof stored !== "object" || stored === null) return DEFAULT_REMINDER;
	const { enabled, time } = stored as Partial<DailyReminder>;
	return {
		enabled: enabled === true,
		time: parseTime(time) ?? DEFAULT_REMINDER_TIME,
	};
}

// "HH:MM" in 24-hour form, which is what <input type="time"> normalizes to.
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseTime(value: unknown): string | null {
	if (typeof value !== "string") return null;
	const match = TIME_PATTERN.exec(value.trim());
	return match ? `${match[1]}:${match[2]}` : null;
}

export async function getReminder(): Promise<DailyReminder> {
	return normalize(await getPref<unknown>(SETTING_KEY, null));
}

export async function getReminderPermission(): Promise<ReminderPermission> {
	const loaded = await notifications();
	if (!loaded) return "unsupported";
	const plugin = loaded.plugin;
	try {
		// checkPermissions() rather than requestPermissions(): reading the
		// current state must never be what pops a system dialog.
		const status = await withTimeout(
			plugin.checkPermissions(),
			"checkPermissions",
		);
		return normalizePermission(status.display);
	} catch (error) {
		// A bridge that will not answer is not a permission the user refused, and
		// reporting it as "denied" would tell them to go and fix a setting that
		// is already correct.
		return isBridgeTimeout(error) ? "unsupported" : "denied";
	}
}

// The prompt itself only makes sense as a direct result of the user turning the
// reminder on, so it is not part of the read path above.
export async function requestReminderPermission(): Promise<ReminderPermission> {
	const loaded = await notifications();
	if (!loaded) return "unsupported";
	const plugin = loaded.plugin;
	try {
		const status = await withTimeout(
			plugin.requestPermissions(),
			"requestPermissions",
		);
		return normalizePermission(status.display);
	} catch (error) {
		return isBridgeTimeout(error) ? "unsupported" : "denied";
	}
}

function normalizePermission(display: string | undefined): ReminderPermission {
	// Anything the OS reports that is not a decision maps to "prompt", so a
	// newly recognized status shows the enable affordance rather than
	// pretending the reminder is unusable.
	if (display === "granted") return "granted";
	if (display === "denied") return "denied";
	return "prompt";
}

// Android 8+ needs the channel to exist before the first notification that
// names it, or the notification never appears. Guarded because createChannel
// is an Android-only call.
async function ensureChannel(plugin: LocalNotificationsPlugin): Promise<void> {
	if (getPlatform() !== "android") return;
	try {
		await withTimeout(
			plugin.createChannel({
				id: CHANNEL_ID,
				name: CHANNEL_NAME,
				description: CHANNEL_DESCRIPTION,
				importance: 3, // IMPORTANCE_DEFAULT: heads up, but not interruptive.
				visibility: 1, // VISIBILITY_PRIVATE: no content on the lock screen.
			}),
			"createChannel",
		);
	} catch {
		// A channel that already exists, a device that refuses to create one, and
		// a bridge that will not answer are all equally not worth failing a
		// schedule over: the schedule call that follows is what matters.
	}
}

function reminderNotification(
	reminder: DailyReminder,
): LocalNotificationSchema {
	const [hour, minute] = reminder.time.split(":").map(Number);
	return {
		id: REMINDER_ID,
		title: NOTIFICATION_TITLE,
		body: NOTIFICATION_BODY,
		schedule: {
			// A calendar trigger on hour/minute rather than a timestamp computed
			// here: the OS re-evaluates it against the device's current time zone,
			// so the reminder stays at the same local time across daylight saving
			// and across travel.
			on: { hour, minute },
			// Doze caps this at one delivery per nine minutes per app, which a
			// daily reminder never reaches.
			allowWhileIdle: true,
		},
		channelId: CHANNEL_ID,
		// Show it even when MemoNest happens to be open: on iOS the plugin
		// suppresses foreground notifications by default, and on Android this
		// raises it to a heads-up notification.
		foreground: true,
		// Deliberately inexact. An exact alarm needs a permission the user can
		// revoke, and revoking it makes Android delete every exact-alarm
		// notification this app has scheduled. A daily nudge is allowed to drift
		// by a few minutes; losing the reminder entirely is not a trade worth
		// making. Do not add SCHEDULE_EXACT_ALARM to the manifest to change this.
		isExactNotification: false,
	};
}

// Puts the OS schedule in line with the given reminder. Idempotent: the
// reminder's own notification is cancelled first, so rescheduling after an
// unchanged save is harmless.
export async function applyReminder(
	reminder: DailyReminder,
): Promise<ReminderScheduleOutcome> {
	const loaded = await notifications();
	if (!loaded) return { status: "unsupported" };
	const plugin = loaded.plugin;

	await cancelReminder(plugin);

	if (!reminder.enabled) return { status: "cancelled" };

	const permission = await getReminderPermission();
	if (permission === "unsupported") return { status: "bridge-unavailable" };
	if (permission !== "granted") return { status: "permission-denied" };

	await ensureChannel(plugin);
	try {
		await withTimeout(
			plugin.schedule({ notifications: [reminderNotification(reminder)] }),
			"schedule",
		);
		return { status: "scheduled" };
	} catch (error) {
		return isBridgeTimeout(error)
			? { status: "bridge-unavailable" }
			: {
					status: "failed",
					reason: error instanceof Error ? error.message : String(error),
				};
	}
}

async function cancelReminder(plugin: LocalNotificationsPlugin): Promise<void> {
	try {
		await withTimeout(
			plugin.cancel({ notifications: [{ id: REMINDER_ID }] }),
			"cancel",
		);
	} catch {
		// Cancelling something that was never scheduled is not an error worth
		// propagating; the schedule call that follows is what matters.
	}
}

// Persists the reminder and puts the OS schedule in line with it. An enabled
// reminder is only written once the schedule actually took, so a denied
// permission cannot leave a toggle that claims to be on while nothing is
// scheduled — which would otherwise be retried on every foreground forever.
export async function saveReminder(
	reminder: DailyReminder,
): Promise<{ reminder: DailyReminder; outcome: ReminderScheduleOutcome }> {
	const normalized = normalize({ ...reminder, time: parseTime(reminder.time) });
	const outcome = await applyReminder(normalized);
	if (normalized.enabled && outcome.status !== "scheduled") {
		return { reminder: await getReminder(), outcome };
	}
	await setPref(SETTING_KEY, normalized);
	return { reminder: normalized, outcome };
}

// Used by the debug factory reset: drops both the stored preference and the
// scheduled notification, so a wiped device does not carry on reminding.
export async function clearReminder(): Promise<void> {
	const loaded = await notifications();
	if (loaded) await cancelReminder(loaded.plugin);
	await removePref(SETTING_KEY);
}

// Fires one notification immediately under its own id, so the channel, the
// status bar drawable and the permission can all be checked without waiting
// until the reminder is actually due. Not persisted.
export async function sendTestReminder(): Promise<TestReminderOutcome> {
	const loaded = await notifications();
	if (!loaded) return { status: "unsupported" };
	const plugin = loaded.plugin;
	const permission = await getReminderPermission();
	if (permission === "unsupported") return { status: "bridge-unavailable" };
	if (permission !== "granted") return { status: "permission-denied" };
	await ensureChannel(plugin);
	try {
		await withTimeout(
			plugin.schedule({
				notifications: [
					{
						id: TEST_ID,
						title: NOTIFICATION_TITLE,
						body: NOTIFICATION_BODY,
						channelId: CHANNEL_ID,
						foreground: true,
						isExactNotification: false,
					},
				],
			}),
			"schedule",
		);
		return { status: "scheduled" };
	} catch (error) {
		return isBridgeTimeout(error)
			? { status: "bridge-unavailable" }
			: {
					status: "failed",
					reason: error instanceof Error ? error.message : String(error),
				};
	}
}

// The stored preference is the user's intent; the OS's pending list is the
// reality, and the two drift apart on their own — the user can revoke
// notification permission or silence the channel from system settings, and the
// OS can clear app data. So a stored reminder that is enabled but missing from
// the pending list is rescheduled rather than trusted.
async function reconcile(): Promise<void> {
	const loaded = await notifications();
	if (!loaded) return;
	const plugin = loaded.plugin;
	try {
		const reminder = await getReminder();
		if (!reminder.enabled) return;
		const { notifications: pending } = await withTimeout(
			plugin.getPending(),
			"getPending",
		);
		if (pending.some((item) => item.id === REMINDER_ID)) return;
		await applyReminder(reminder);
	} catch {
		// Reconciling is opportunistic; a failure here must not surface as a
		// boot error, and the next foreground retries it.
	}
}

// Called once at boot. Also re-reconciles on every foreground, which is where a
// permission change made outside the app becomes visible.
export async function wireReminders(): Promise<void> {
	if (!isNative()) return;
	await reconcile();
	await App.addListener("appStateChange", ({ isActive }) => {
		if (isActive) void reconcile();
	});
}

// Formats a stored "HH:MM" for display, e.g. "8:00 PM". The app is English-only
// (see the Language row in SettingsView), so a fixed format is enough and keeps
// this off Intl, whose output varies by webview.
export function formatReminderTime(time: string): string {
	const parsed = parseTime(time);
	if (!parsed) return DEFAULT_REMINDER_TIME;
	const [hour, minute] = parsed.split(":").map(Number);
	const suffix = hour < 12 ? "AM" : "PM";
	const displayHour = hour % 12 === 0 ? 12 : hour % 12;
	return `${displayHour}:${String(minute).padStart(2, "0")} ${suffix}`;
}

// The next date/time the stored reminder is due, for the "Next reminder" line.
// Mirrors the OS trigger: today's time if it is still ahead, otherwise
// tomorrow's.
export function nextReminderAt(time: string): Date | null {
	const parsed = parseTime(time);
	if (!parsed) return null;
	const [hour, minute] = parsed.split(":").map(Number);
	const next = new Date();
	next.setHours(hour, minute, 0, 0);
	if (next.getTime() <= Date.now()) next.setDate(next.getDate() + 1);
	return next;
}
