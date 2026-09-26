<script lang="ts">
import { defineComponent } from "vue";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isNative } from "@/lib/platform";

// Native-only server selector for the auth screens. The web build is always
// served by the instance it talks to, so there is nothing to configure there;
// on Android/iOS the field lets the user point the app at an external/backup
// MemoNest instance before their first sign-in (the value is persisted and
// applied on the next boot in main.ts).
export default defineComponent({
	name: "ServerAddressField",
	components: { Input, Label },
	props: {
		modelValue: { type: String, required: true },
		disabled: { type: Boolean, default: false },
	},
	emits: ["update:modelValue"],
	data() {
		return { native: isNative() };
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
	},
});
</script>

<template>
	<div v-if="native">
		<Label for="server-url" class="mb-2 block">Server address</Label>
		<Input
			id="server-url"
			v-model="value"
			type="url"
			inputmode="url"
			autocapitalize="off"
			spellcheck="false"
			autocomplete="url"
			placeholder="http://192.168.1.10:3000"
			:disabled="disabled"
		/>
		<p class="mt-1 text-xs text-muted-foreground">
			The MemoNest instance this device connects to. Saving a new address
			reconnects the app to that server.
		</p>
	</div>
</template>
