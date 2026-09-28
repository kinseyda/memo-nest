<script lang="ts">
import { defineComponent } from "vue";
import { toast } from "vue-sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import SettingsSection from "@/components/settings/SettingsSection.vue";
import { isNative } from "@/lib/platform";
import {
	DEFAULT_REMINDER_TIME,
	formatReminderTime,
	getReminder,
	getReminderPermission,
	nextReminderAt,
	parseTime,
	requestReminderPermission,
	saveReminder,
	sendTestReminder,
	type ReminderPermission,
} from "@/lib/reminders";

// The daily reminder is delivered by the OS scheduler on the device, so the
// whole section is native-only; web builds have no equivalent and would show a
// toggle that could not do anything.
const UNAVAILABLE_MESSAGE =
	"Notifications are unavailable in this build of the app. Reinstall or rebuild it, then try again.";

export default defineComponent({
	name: "ReminderSection",
	components: { Button, Input, Label, SettingsSection, Switch },
	data() {
		return {
			// Platform cannot change at runtime, so it is read once at
			// construction rather than reactively.
			native: isNative(),
			enabled: false,
			time: DEFAULT_REMINDER_TIME,
			permission: "prompt" as ReminderPermission,
			loading: true,
			saving: false,
			// Surfaced in the template as well as the toasts, so the reason is
			// still readable after the toast has gone.
			unavailableMessage: UNAVAILABLE_MESSAGE,
		};
	},
	async mounted() {
		if (!this.native) return;
		try {
			// Read live: the user can revoke the permission from system settings
			// while the app is running, and a cached value would go stale.
			this.permission = await getReminderPermission();
			const reminder = await getReminder();
			this.enabled = reminder.enabled;
			this.time = reminder.time;
		} finally {
			// Whatever went wrong above, the controls have to become usable: a
			// switch left disabled by a failed read is indistinguishable from a
			// broken one.
			this.loading = false;
		}
	},
	computed: {
		blocked(): boolean {
			return this.permission === "denied";
		},
		// The plugin is registered but the native side is not answering, so
		// nothing can be scheduled. This is a build problem, not a permission the
		// user can go and change, and saying so is the only useful thing to do.
		unavailable(): boolean {
			return this.permission === "unsupported";
		},
		nextReminderLabel(): string {
			if (!this.enabled) return "";
			const next = nextReminderAt(this.time);
			if (!next) return "";
			const day =
				next.toDateString() === new Date().toDateString()
					? "today"
					: "tomorrow";
			return `Next reminder: ${day} at ${formatReminderTime(this.time)}`;
		},
	},
	methods: {
		// The switch is rendered from `enabled`, which only advances once a
		// reminder is actually scheduled, so a refused permission snaps it back
		// rather than leaving a toggle that claims to be on.
		async toggle(next: boolean) {
			if (this.unavailable) {
				toast.error(UNAVAILABLE_MESSAGE);
				return;
			}
			this.saving = true;
			try {
				if (next && this.permission !== "granted") {
					// The prompt is only ever a consequence of the user asking for the
					// reminder, so it never appears anywhere else in the app.
					this.permission = await requestReminderPermission();
				}
				if (this.unavailable) {
					toast.error(UNAVAILABLE_MESSAGE);
					return;
				}
				if (next && this.permission !== "granted") {
					toast.error(
						"MemoNest is not allowed to send notifications. Turn them on in your device's notification settings for MemoNest, then try again.",
					);
					return;
				}
				await this.persist({ enabled: next, time: this.time });
				if (next) toast.success("Daily reminder on.");
			} finally {
				this.saving = false;
			}
		},
		// v-model has already stored the picked value by the time change fires,
		// which is why this reads `time` rather than the event.
		async commitTime() {
			if (!parseTime(this.time)) {
				// The picker was dismissed or left empty. Put back the time that is
				// actually scheduled instead of leaving a blank field.
				this.time = (await getReminder()).time;
				return;
			}
			this.saving = true;
			try {
				await this.persist({ enabled: this.enabled, time: this.time });
			} finally {
				this.saving = false;
			}
		},
		async persist(input: { enabled: boolean; time: string }) {
			const result = await saveReminder(input);
			this.enabled = result.reminder.enabled;
			this.time = result.reminder.time;
			if (result.outcome.status === "failed") {
				toast.error(
					`Could not schedule the reminder: ${result.outcome.reason}`,
				);
			}
			if (result.outcome.status === "bridge-unavailable") {
				this.permission = "unsupported";
				toast.error(UNAVAILABLE_MESSAGE);
			}
		},
		// An Android channel or status bar icon mistake is invisible until a
		// notification actually renders, so this exists to make the setup
		// verifiable without waiting for the real time of day.
		async sendTest() {
			const outcome = await sendTestReminder();
			if (outcome.status === "scheduled") {
				toast.success("Test notification sent.");
				return;
			}
			if (outcome.status === "permission-denied") {
				toast.error("Allow notifications for MemoNest first.");
				return;
			}
			if (outcome.status === "unsupported") {
				toast.error("Reminders are only available in the mobile app.");
				return;
			}
			if (outcome.status === "bridge-unavailable") {
				this.permission = "unsupported";
				toast.error(UNAVAILABLE_MESSAGE);
				return;
			}
			toast.error(`Could not send the test notification: ${outcome.reason}`);
		},
	},
});
</script>

<template>
	<SettingsSection
		v-if="native"
		title="Daily reminder"
		description="A notification at the same local time every day, delivered by your device. The choice is stored on this device and is not synced to your account."
	>
		<template #actions>
			<Button
				variant="outline-muted"
				size="sm"
				:disabled="saving"
				@click="sendTest"
			>
				Send a test
			</Button>
		</template>

		<p v-if="unavailable" class="text-xs text-destructive">
			{{ unavailableMessage }}
		</p>

		<div class="row-between">
			<Label for="daily-reminder">Remind me every day</Label>
			<Switch
				id="daily-reminder"
				:model-value="enabled"
				:disabled="loading || saving"
				@update:model-value="toggle"
			/>
		</div>

		<div v-if="enabled" class="flex flex-wrap items-center gap-x-4 gap-y-2">
			<div class="row-between gap-3">
				<Label for="daily-reminder-time">Reminder time</Label>
				<Input
					id="daily-reminder-time"
					v-model="time"
					type="time"
					class="w-32"
					:disabled="saving"
					@change="commitTime"
				/>
			</div>
			<p class="text-xs text-muted-foreground">{{ nextReminderLabel }}</p>
		</div>

		<p v-else-if="!loading" class="text-xs text-muted-foreground">
			Off. No reminders are scheduled.
		</p>

		<p v-if="blocked" class="text-xs text-destructive">
			Notifications are turned off for MemoNest. Turn them on in your device's
			notification settings for MemoNest, then switch the reminder on.
		</p>
	</SettingsSection>
</template>
