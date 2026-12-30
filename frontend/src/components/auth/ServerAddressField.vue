<script lang="ts">
import { defineComponent } from "vue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorMessage } from "@/lib/errors";
import { isNative } from "@/lib/platform";
import {
	isCurrentServerUrl,
	reconnectToServer,
} from "@/lib/serverConfig";
import { toast } from "vue-sonner";

// Native-only server selector for the auth screens. The web build is always
// served by the instance it talks to, so there is nothing to configure there;
// on Android/iOS the field lets the user point the app at an external/backup
// MemoNest instance before signing in. Switching servers is an explicit
// Connect action: it validates and tests the address, then restarts the app
// against it (the value is persisted and applied on the next boot in main.ts).
export default defineComponent({
	name: "ServerAddressField",
	components: { Button, Input, Label },
	props: {
		modelValue: { type: String, required: true },
		disabled: { type: Boolean, default: false },
	},
	emits: ["update:modelValue"],
	data() {
		return { native: isNative(), reconnecting: false };
	},
	computed: {
		value: {
			get(): string {
				return this.modelValue;
			},
			set(value: string) {
				this.$emit("update:modelValue", value);
			},
		},
		// The Connect button only appears when the typed address differs from
		// the server the app is currently running against.
		needsConnect(): boolean {
			return !isCurrentServerUrl(this.modelValue);
		},
	},
	methods: {
		async reconnect() {
			this.reconnecting = true;
			let restarting = false;
			try {
				const result = await reconnectToServer(this.modelValue);
				if (result.status === "restarting") {
					restarting = true;
				} else if (
					result.status === "invalid" ||
					result.status === "unreachable"
				) {
					toast.error(result.error);
				}
			} catch (error) {
				toast.error(`Could not change the server: ${errorMessage(error)}`);
			} finally {
				// A restart unloads the page; keep the button disabled until then.
				if (!restarting) this.reconnecting = false;
			}
		},
	},
});
</script>

<template>
	<div v-if="native">
		<Label for="server-url" class="mb-2 block">Server address</Label>
		<div class="flex gap-2">
			<Input
				id="server-url"
				v-model="value"
				type="url"
				inputmode="url"
				autocapitalize="off"
				spellcheck="false"
				autocomplete="url"
				placeholder="https://journal.example.com"
				class="flex-1"
				:disabled="disabled || reconnecting"
			/>
			<Button
				v-if="needsConnect"
				type="button"
				variant="outline-muted"
				:disabled="disabled || reconnecting"
				@click="reconnect"
			>
				{{ reconnecting ? "Connecting…" : "Connect" }}
			</Button>
		</div>
		<p class="mt-1 text-xs text-muted-foreground">
			Enter a new address, then select Connect. The app restarts and connects
			to that server.
		</p>
	</div>
</template>
