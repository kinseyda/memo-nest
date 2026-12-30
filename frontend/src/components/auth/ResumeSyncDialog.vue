<script lang="ts">
import { defineComponent } from "vue";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ArrowLeftIcon } from "@lucide/vue";
import { toast } from "vue-sonner";
import FormFieldGroup from "@/components/forms/FormFieldGroup.vue";
import { signInUser, signInErrorText } from "@/lib/auth";
import { errorMessage, isNetworkFailure } from "@/lib/errors";
import { saveSignedInIdentity } from "@/lib/offlineAuth";
import { syncEngine } from "@/lib/sync";
import { useConnectivityStore } from "@/stores/connectivity";
import { useSessionStore } from "@/stores/session";

// Re-authenticates a server account whose journal is already on this device, so
// the sync engine has a session to work with again. The device lock got the
// user into their journal; it cannot stand in for the password server-side, so
// the password is asked for here and the sync resumes on success.
//
// The username is fixed rather than editable: the journal waiting to be synced
// belongs to the cached account, and authenticating as anybody else would push
// that journal into their account. Switching accounts is what the sign-in
// screen is for.
export default defineComponent({
	name: "ResumeSyncDialog",
	components: {
		ArrowLeftIcon,
		Button,
		Dialog,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle,
		FormFieldGroup,
		Input,
	},
	props: {
		open: { type: Boolean, default: false },
	},
	emits: ["update:open"],
	data() {
		return {
			username: "",
			password: "",
			submitting: false,
			connectivity: useConnectivityStore(),
			sessionStore: useSessionStore(),
		};
	},
	computed: {
		account(): { username: string | null } | null {
			return this.sessionStore.offlineAccount;
		},
		canSubmit(): boolean {
			return (
				this.username.trim().length > 0 &&
				this.password.length > 0 &&
				!this.submitting
			);
		},
	},
	watch: {
		open(isOpen: boolean) {
			if (!isOpen) return;
			// Refill from the cached account each time, and drop any password left
			// in the field by a previous failed attempt.
			this.username = this.account?.username ?? "";
			this.password = "";
		},
	},
	methods: {
		setOpen(open: boolean) {
			this.$emit("update:open", open);
		},
		// Changing the server address means going to the sign-in screen, which is
		// the one that carries the field. Asking for it explicitly is also what
		// puts that screen on its Online tab: the guard would otherwise bounce an
		// offline-unlocked device straight back to the journal, and the mode it
		// opens on follows the same request.
		async changeServer() {
			this.sessionStore.requestServerSignIn();
			this.setOpen(false);
			await this.$router.push({ name: "signIn" });
		},
		async submit() {
			if (!this.canSubmit) return;
			this.submitting = true;
			try {
				const result = await signInUser(this.username.trim(), this.password);
				if (result.status !== "OK") {
					// Kept open with the password cleared so the next attempt is a
					// single field, and the queued writes stay untouched either way.
					toast.error(signInErrorText(result));
					this.password = "";
					return;
				}
				// The session exists again, so the record is refreshed from it (the
				// profile fetch is what fills in a display name) and the router
				// guard is told this device is signed in rather than merely
				// unlocked, so a later navigation does not probe a session it now
				// has.
				this.connectivity.markOnline();
				this.sessionStore.noteSignedIn();
				try {
					this.sessionStore.rememberOfflineAccount(
						await saveSignedInIdentity({
							userId: result.user.id,
							username: this.username.trim(),
						}),
					);
				} catch (error) {
					console.error("Could not persist offline account:", error);
				}
				this.setOpen(false);
				await syncEngine.syncNow();
			} catch (error) {
				const hint = isNetworkFailure(error)
					? " (check the server address)"
					: "";
				toast.error(`Could not sign in: ${errorMessage(error)}${hint}`);
				this.password = "";
			} finally {
				this.submitting = false;
			}
		},
	},
});
</script>

<template>
	<Dialog :open="open" @update:open="setOpen">
		<DialogContent>
			<DialogHeader>
				<DialogTitle>Sign in to sync</DialogTitle>
				<DialogDescription>
					Your journal is on this device and your changes are waiting to be sent.
					Enter your password to send them to your account and get anything new.
				</DialogDescription>
			</DialogHeader>

			<form class="space-y-4" @submit.prevent="submit">
				<FormFieldGroup label="Username" for="resume-sync-username">
					<template #default="{ inputId }">
						<Input
							:id="inputId"
							v-model="username"
							type="text"
							autocomplete="username"
							readonly
							:disabled="submitting"
						/>
					</template>
				</FormFieldGroup>
				<FormFieldGroup label="Password" for="resume-sync-password">
					<template #default="{ inputId }">
						<Input
							:id="inputId"
							v-model="password"
							type="password"
							autocomplete="current-password"
							required
							:disabled="submitting"
						/>
					</template>
				</FormFieldGroup>

				<DialogFooter>
					<Button
						type="button"
						variant="outline"
						:disabled="submitting"
						@click="setOpen(false)"
					>
						Not now
					</Button>
					<Button type="submit" :disabled="!canSubmit">
						{{ submitting ? "Signing in…" : "Sign in and sync" }}
					</Button>
				</DialogFooter>

				<!-- Away from the sync path entirely, onto the screen that can
				     change the host. -->
				<Button
					type="button"
					variant="ghost"
					class="w-full"
					:disabled="submitting"
					@click="changeServer"
				>
					<ArrowLeftIcon class="size-4" />
					Sign out and change server
				</Button>
			</form>
		</DialogContent>
	</Dialog>
</template>
