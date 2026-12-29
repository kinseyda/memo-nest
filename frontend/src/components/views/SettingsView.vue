<script lang="ts">
import { defineComponent } from "vue";
import {
	deleteServerAccount,
	getBackendUrl,
	getRecoveryCodes,
	signOutUser,
} from "@/lib/auth";
import { errorMessage, isFetchFailure } from "@/lib/errors";
import * as repository from "@/lib/repository";
import { clearOfflineAccount } from "@/lib/offlineAuth";
import { resetDeviceDataStore } from "@/lib/capacitorStore";
import { clearReminder } from "@/lib/reminders";
import { isNative } from "@/lib/platform";
import { getPref, getServerUrlSetting, setPref } from "@/lib/preferences";
import { reconnectToServer } from "@/lib/serverConfig";
import { clearTourSeen } from "@/lib/tutorial";
import { toast } from "vue-sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useFormConfigStore } from "@/stores/formConfig";
import { useSessionStore } from "@/stores/session";
import { useThemeStore } from "@/stores/theme";
import { useDebugModeStore } from "@/stores/debugMode";
import { useAnimationsStore } from "@/stores/animations";
import PageHeader from "@/components/PageHeader.vue";
import PageTransition from "@/components/PageTransition.vue";
import {
	FORM_SELECTION_MECHANISMS,
	FORM_SELECTION_PREF_KEY,
} from "@/components/journals/formSelection";
import ReminderSection from "@/components/settings/ReminderSection.vue";
import SettingsRow from "@/components/settings/SettingsRow.vue";
import SettingsSection from "@/components/settings/SettingsSection.vue";
import {
	MotionLi,
	MotionButton,
	HIDDEN,
	VISIBLE,
	SELECT_PRESS,
	SWATCH_SELECTED_SCALE,
	staggerTransition,
} from "@/lib/motion";
import type { Transition } from "@/lib/motion";

export default defineComponent({
	name: "SettingsView",
	components: {
		Button,
		Input,
		Label,
		Switch,
		Select,
		SelectContent,
		SelectItem,
		SelectTrigger,
		SelectValue,
		AlertDialog,
		AlertDialogAction,
		AlertDialogCancel,
		AlertDialogContent,
		AlertDialogDescription,
		AlertDialogFooter,
		AlertDialogHeader,
		AlertDialogTitle,
		AlertDialogTrigger,
		PageHeader,
		PageTransition,
		ReminderSection,
		SettingsRow,
		SettingsSection,
		MotionLi,
		MotionButton,
	},
	data() {
		return {
			username: null as string | null,
			email: null as string | null,
			codes: null as string[] | null,
			generating: false,
			resetting: false,
			serverUrl: getBackendUrl(),
			serverUrlLoading: true,
			savingServerUrl: false,
			formSelectionId: FORM_SELECTION_MECHANISMS[0].id,
			themeStore: useThemeStore(),
			sessionStore: useSessionStore(),
			formConfigStore: useFormConfigStore(),
			debugStore: useDebugModeStore(),
			animationsStore: useAnimationsStore(),
		};
	},
	async mounted() {
		// The theme picker is the only consumer of the sampled palettes, and
		// sampling them forces a style recalculation per theme.
		this.themeStore.ensureThemeColors();
		try {
			const me = await repository.getMe();
			this.username = me.username;
			this.email = me.email;
		} catch {
			// The header shows who is signed in; settings stay usable without it.
		}
		void this.restoreFormSelection();
		if (isNative()) {
			try {
				// Read the stored address rather than the live backend URL so the
				// field shows the choice as saved, on a device that never picked one.
				this.serverUrl = (await getServerUrlSetting()) ?? getBackendUrl();
			} finally {
				// The live URL is already a usable value, so a failed read must not
				// leave the field disabled.
				this.serverUrlLoading = false;
			}
		}
	},
	computed: {
		hidden() {
			return HIDDEN;
		},
		visible() {
			return VISIBLE;
		},
		// Press feedback matching the other selectable surfaces (cards, entry
		// tiles): a slight compress on the springier press transition so it
		// keeps up with the finger. Hover is a CSS highlight rather than a
		// scale, so every selectable surface shares one hover language.
		swatchPress() {
			return SELECT_PRESS;
		},
		// A device-local account has no server identity and no credentials to
		// sign out of; server-only features are hidden for it.
		isLocalAccount(): boolean {
			return this.sessionStore.isLocalAccount;
		},
		accountName(): string {
			return (
				this.username ?? this.sessionStore.offlineAccount?.displayName ?? "—"
			);
		},
		resetDescription(): string {
			return this.isLocalAccount
				? "Wipes the journal data stored on this device. This cannot be undone."
				: "Wipes the journal data stored on this device and permanently deletes the linked server account, including its journal data, recovery codes, and sessions. This cannot be undone.";
		},
		native(): boolean {
			return isNative();
		},
		formSelectionOptions() {
			return FORM_SELECTION_MECHANISMS;
		},
	},
	methods: {
		// The swatch's slot in the stagger sequence. Routed through the seam's
		// helper so every staggered surface advances at the same rhythm and a
		// disabled-animations user gets the root's instant swap.
		swatchTransition(index: number): Transition | undefined {
			return staggerTransition(index);
		},
		// The selected swatch stays slightly enlarged as its active marker.
		swatchPose(themeId: string) {
			return {
				scale: themeId === this.themeStore.themeId ? SWATCH_SELECTED_SCALE : 1,
			};
		},
		// The store tracks the negative (disabled) state, so the positive toggle
		// flips it on the way in.
		setAnimationsEnabled(enabled: boolean): void {
			this.animationsStore.set(!enabled);
		},
		// Restore the persisted form selection mechanism the user last picked.
		async restoreFormSelection() {
			this.formSelectionId = await getPref(
				FORM_SELECTION_PREF_KEY,
				FORM_SELECTION_MECHANISMS[0].id,
			);
		},
		// The select value arrives as reka-ui's loose model value union; coerce
		// rather than fight the emitted type.
		async changeFormSelection(value: unknown) {
			if (typeof value !== "string") return;
			this.formSelectionId = value;
			await setPref(FORM_SELECTION_PREF_KEY, value);
		},
		async generate() {
			this.generating = true;
			try {
				this.codes = await getRecoveryCodes();
				toast.success(
					this.codes && this.codes.length > 0
						? "New recovery codes generated."
						: "No recovery codes were generated.",
				);
			} catch (error) {
				const message = errorMessage(error);
				toast.error(`Could not generate recovery codes: ${message}`);
			} finally {
				this.generating = false;
			}
		},
		// Signing out ends the session, not the device's copy of the journal: the
		// envelopes stay on disk and so does the offline record, so the journal is
		// still reachable with the device lock. Signing back in overwrites the
		// record with whichever account authenticates. Only the debug reset, which
		// wipes the data as well, drops it.
		async signOut() {
			// The server round trip ends the SuperTokens session, but the store
			// stays "signedIn" — and the router keeps authorizing navigation —
			// for as long as it is awaited. Clear the local state and leave the
			// protected shell first; the request runs in the background, and a
			// failure is harmless because the device is already locked.
			void signOutUser().catch(() => {});
			this.sessionStore.lockOffline();
			await this.$router.push({ name: "signIn" });
			toast.success("Signed out. Unlock this device to read your journal.");
		},
		connectToServer() {
			// The router guard bounces public routes off an offline-unlocked
			// device; request the connect screen explicitly so it renders.
			this.sessionStore.requestServerSignIn();
			this.$router.push({ name: "connectServer" });
		},
		// Pointing the app at another instance tests the address, stores it, and
		// restarts, because SuperTokens freezes its API host at init and a
		// session only carries over to a server that issued it. Anything still
		// needed is re-fetched on the next boot, so the reconnect can end in a
		// sign-in.
		async saveServerUrl() {
			this.savingServerUrl = true;
			try {
				const result = await reconnectToServer(this.serverUrl);
				if (result.status === "invalid" || result.status === "unreachable") {
					toast.error(result.error);
					return;
				}
				// A reload unloads the page, so a success toast here would only
				// ever be seen when the restart did not happen (alongside the
				// watchdog error) — saying nothing then keeps the failure clear.
				if (result.status === "unchanged") {
					toast.success("Server address saved.");
				}
			} finally {
				this.savingServerUrl = false;
			}
		},
		// Enabling is a one-way gate; the alert dialog confirms the opt-in.
		enableDebugMode() {
			this.debugStore.set(true);
			toast.success("Debug mode enabled.");
		},
		// Turning it off is safe, so it happens straight away.
		disableDebugMode() {
			this.debugStore.set(false);
			toast.success("Debug mode disabled.");
		},
		// Replaying clears the seen flag and opens the Journals list, where the
		// tour starts on its own.
		async replayTutorial() {
			await clearTourSeen();
			await this.$router.push({ name: "entries", query: { all: "1" } });
		},
		// Debug-only factory reset: wipe this device's journal data directory
		// and, when signed into a server account, delete that account (and its
		// server-side data) entirely. Ends on the sign-in screen.
		async resetData() {
			this.resetting = true;
			try {
				if (isNative()) {
					try {
						await resetDeviceDataStore();
						// The reminder is a device preference, so it lives outside the
						// journal data directory this call wipes. Left alone, a reset
						// device would still be carrying a scheduled notification.
						await clearReminder();
					} catch (error) {
						// The device's copy of the journal survived, so nothing was
						// erased; the account stays so the reset can be retried.
						toast.error(`Reset failed: ${errorMessage(error)}`);
						return;
					}
				}
				// Deleting the account needs the server, and an unreachable one must
				// not keep the journal alive on this device: the erase below runs
				// either way, and the toast names the account left behind.
				let accountError: string | null = null;
				if (!this.sessionStore.isLocalAccount) {
					try {
						await deleteServerAccount();
					} catch (error) {
						accountError = (
							isFetchFailure(error)
								? "The server could not be reached"
								: errorMessage(error)
						).replace(/\.$/, "");
					}
				}
				// The tokens are orphaned whether or not a server account existed;
				// ignore sign-out failures (the account may already be gone, and
				// the link may be down).
				try {
					await signOutUser();
				} catch {
					// Dropping local state below is what actually matters.
				}
				await clearOfflineAccount();
				this.sessionStore.clearAccount();
				// Nothing the device remembered about the erased journals may
				// survive: the configuration store's cached list would otherwise
				// re-show journals that no longer exist to the next account.
				this.formConfigStore.clear();
				await clearTourSeen();
				await this.$router.push({ name: "signIn" });
				if (accountError) {
					toast.warning(
						`Data erased and signed out. The server account was not deleted: ${accountError}.`,
					);
				} else {
					toast.success("Data reset. The app is back to a fresh state.");
				}
			} finally {
				this.resetting = false;
			}
		},
	},
});
</script>

<template>
	<PageTransition class="page">
		<PageHeader title="Settings" />

		<div class="flex flex-col gap-8">
			<section
				aria-labelledby="settings-group-account"
				class="flex flex-col gap-4"
			>
				<h2 id="settings-group-account" class="eyebrow">Account</h2>
				<SettingsRow label="Name">{{ accountName }}</SettingsRow>
				<SettingsRow label="Email">{{ email ?? "—" }}</SettingsRow>
				<SettingsRow label="Account type">
					{{ isLocalAccount ? "Local (this device only)" : "Server account" }}
				</SettingsRow>

				<SettingsSection
					v-if="native"
					title="Server"
					description="The MemoNest instance this device connects to. Saving a different address reconnects the app to it, so the app restarts and asks you to sign in again."
				>
					<template #actions>
						<Button
							variant="outline-muted"
							:disabled="serverUrlLoading || savingServerUrl"
							@click="saveServerUrl"
						>
							{{ savingServerUrl ? "Saving…" : "Save address" }}
						</Button>
					</template>

					<div>
						<Label for="settings-server-url" class="mb-2 block">
							Server address
						</Label>
						<Input
							id="settings-server-url"
							v-model="serverUrl"
							type="url"
							inputmode="url"
							autocapitalize="off"
							spellcheck="false"
							autocomplete="off"
							placeholder="https://journal.example.com"
							:disabled="serverUrlLoading || savingServerUrl"
							@keyup.enter="saveServerUrl"
						/>
					</div>
				</SettingsSection>

				<SettingsSection
					v-if="!isLocalAccount"
					title="Recovery codes"
					description="One-time codes that can reset your password if you ever forget it. Generating a new set invalidates the previous one. They are shown only once — store them somewhere safe."
				>
					<template #actions>
						<Button
							variant="outline-muted"
							:disabled="generating"
							@click="generate"
						>
							{{ generating ? "Generating…" : "Generate codes" }}
						</Button>
					</template>

					<ul v-if="codes" class="space-y-1">
						<li v-for="code in codes" :key="code" class="recovery-code">
							{{ code }}
						</li>
					</ul>
					<p v-else class="text-xs text-muted-foreground">
						No recovery codes set up yet.
					</p>
				</SettingsSection>

				<SettingsSection
					v-if="isLocalAccount"
					title="Link to a server account"
					description="Your journal currently exists only on this device. Linking it to a MemoNest server account copies your entries into that account and keeps them in sync from then on. Signing in (or creating an account) on the next screen performs the link."
				>
					<template #actions>
						<Button @click="connectToServer">Connect to a server</Button>
					</template>
				</SettingsSection>
			</section>

			<section
				aria-labelledby="settings-group-behaviour"
				class="flex flex-col gap-4"
			>
				<h2 id="settings-group-behaviour" class="eyebrow">Behaviour</h2>
				<SettingsRow label="Language">English</SettingsRow>

				<ReminderSection />

				<SettingsSection
					title="Tutorial"
					description="Show the welcome tour again. It points out the main parts of MemoNest and what you can change."
				>
					<template #actions>
						<Button variant="outline-muted" @click="replayTutorial">
							Show tutorial again
						</Button>
					</template>
				</SettingsSection>

				<SettingsSection
					title="Form selection mechanism"
					description="The chooser shown when an entry kind has more than one form. The choice is stored on this device and is not synced to your account."
				>
					<Select
						:model-value="formSelectionId"
						@update:model-value="changeFormSelection"
					>
						<SelectTrigger class="w-full" aria-label="Form selection mechanism">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem
								v-for="mechanism in formSelectionOptions"
								:key="mechanism.id"
								:value="mechanism.id"
							>
								{{ mechanism.label }}
							</SelectItem>
						</SelectContent>
					</Select>
				</SettingsSection>

				<SettingsSection
					title="Debug mode"
					description="Turns on diagnostic logging and developer information. The choice is stored on this device and is not synced to your account."
				>
					<template #actions>
						<div v-if="debugStore.enabled">
							<Button variant="outline-muted" @click="disableDebugMode">
								Disable debug mode
							</Button>
						</div>
						<AlertDialog v-else>
							<AlertDialogTrigger as-child>
								<Button variant="outline-muted">Enable debug mode</Button>
							</AlertDialogTrigger>
							<AlertDialogContent>
								<AlertDialogHeader>
									<AlertDialogTitle>Enable debug mode?</AlertDialogTitle>
									<AlertDialogDescription>
										Debug mode adds buttons for testing that may affect your
										data.
									</AlertDialogDescription>
								</AlertDialogHeader>
								<AlertDialogFooter>
									<AlertDialogCancel>Cancel</AlertDialogCancel>
									<AlertDialogAction @click="enableDebugMode">
										Enable debug mode
									</AlertDialogAction>
								</AlertDialogFooter>
							</AlertDialogContent>
						</AlertDialog>
					</template>
				</SettingsSection>
			</section>

			<section
				aria-labelledby="settings-group-display"
				class="flex flex-col gap-4"
			>
				<h2 id="settings-group-display" class="eyebrow">Display</h2>
				<SettingsSection
					title="Theme"
					description="Pick how MemoNest looks. The choice is stored on this device and is not synced to your account."
				>
					<ul class="grid grid-cols-2 gap-3 sm:grid-cols-3">
						<MotionLi
							v-for="(theme, index) in themeStore.themeOptions"
							:key="theme.id"
							:initial="hidden"
							:animate="visible"
							:transition="swatchTransition(index)"
						>
							<MotionButton
								type="button"
								class="w-full rounded-lg border p-3 text-left transition-[background-color,border-color,box-shadow] duration-150"
								:class="
									theme.id === themeStore.themeId
										? 'border-ring bg-accent/40 ring-2 ring-ring/50'
										: 'border-border hover:border-primary/50 hover:bg-accent/30 hover:shadow-sm'
								"
								:animate="swatchPose(theme.id)"
								:while-press="swatchPress"
								:aria-pressed="theme.id === themeStore.themeId"
								@click="themeStore.select(theme.id)"
							>
								<span
									class="mb-2 flex h-8 items-end gap-1 rounded-md border border-border p-1"
									:style="{ backgroundColor: theme.colors?.background }"
								>
									<span
										class="h-2 w-6 rounded-sm"
										:style="{ backgroundColor: theme.colors?.primary }"
									/>
									<span
										class="h-1.5 w-6 rounded-sm"
										:style="{
											backgroundColor: theme.colors?.primary,
											opacity: 0.4,
										}"
									/>
								</span>
								<span class="block text-sm font-medium text-foreground">
									{{ theme.id }}
								</span>
							</MotionButton>
						</MotionLi>
					</ul>
				</SettingsSection>

				<SettingsSection
					title="Animations"
					description="Turns on entrance animations and other decorative motion. The choice is stored on this device and is not synced to your account."
				>
					<div class="row-between">
						<Label for="enable-animations">Enable animations</Label>
						<Switch
							id="enable-animations"
							:model-value="!animationsStore.disabled"
							@update:model-value="setAnimationsEnabled"
						/>
					</div>
				</SettingsSection>
			</section>

			<section
				aria-labelledby="settings-group-danger"
				class="flex flex-col gap-4"
			>
				<h2 id="settings-group-danger" class="eyebrow text-destructive">
					Danger Zone
				</h2>
				<SettingsSection
					v-if="debugStore.enabled"
					title="Reset app data"
					:description="resetDescription"
				>
					<template #actions>
						<AlertDialog>
							<AlertDialogTrigger as-child>
								<Button variant="destructive" :disabled="resetting">
									{{ resetting ? "Resetting…" : "Reset data and account" }}
								</Button>
							</AlertDialogTrigger>
							<AlertDialogContent>
								<AlertDialogHeader>
									<AlertDialogTitle>Reset all data?</AlertDialogTitle>
									<AlertDialogDescription>
										{{ resetDescription }}
									</AlertDialogDescription>
								</AlertDialogHeader>
								<AlertDialogFooter>
									<AlertDialogCancel>Cancel</AlertDialogCancel>
									<AlertDialogAction @click="resetData">
										Reset everything
									</AlertDialogAction>
								</AlertDialogFooter>
							</AlertDialogContent>
						</AlertDialog>
					</template>
				</SettingsSection>

				<SettingsSection
					title="Sign out"
					:description="
						isLocalAccount
							? 'Locks this device out of your local journal. You unlock again with your screen lock.'
							: 'Sign out of MemoNest on this device.'
					"
				>
					<template #actions>
						<Button variant="destructive" @click="signOut()"> Sign out </Button>
					</template>
				</SettingsSection>
			</section>
		</div>
	</PageTransition>
</template>
