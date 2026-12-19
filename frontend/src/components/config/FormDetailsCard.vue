<script lang="ts">
import { defineComponent } from "vue";
import type { PropType } from "vue";
import FormIcon from "@/components/FormIcon.vue";
import FormIconGrid from "@/components/config/FormIconGrid.vue";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { FormConfiguration } from "@shared/types";

// The form's name and icon. The desktop editor shows it as a card at the top
// of the outline; the mobile details screen renders the same fields as a full
// screen, with the current choice previewed above them.
export default defineComponent({
	name: "FormDetailsCard",
	components: { FormIcon, FormIconGrid, Input, Label },
	props: {
		form: {
			type: Object as PropType<FormConfiguration>,
			required: true,
		},
		variant: {
			type: String as PropType<"card" | "screen">,
			default: "card",
		},
		// Scopes the input id so the desktop card and the mobile screen never
		// share one.
		idPrefix: { type: String, default: "desktop" },
	},
	computed: {
		nameId(): string {
			return `form-name-${this.form.id}-${this.idPrefix}`;
		},
	},
	methods: {
		pickIcon(key: string) {
			this.form.icon = key;
		},
	},
});
</script>

<template>
	<div
		:class="
			variant === 'card'
				? 'flex flex-col gap-4 rounded-xl border border-border bg-card p-5'
				: 'flex flex-col gap-4'
		"
	>
		<h2 class="heading">Form details</h2>

		<div
			v-if="variant === 'screen'"
			class="flex items-center gap-3 rounded-lg border border-border bg-muted/40 p-3"
		>
			<div
				class="grid size-9 shrink-0 place-items-center rounded-lg bg-background"
			>
				<FormIcon :icon="form.icon" class="size-4 text-muted-foreground" />
			</div>
			<span class="truncate text-sm font-semibold">
				{{ form.name.trim() || "Untitled form" }}
			</span>
		</div>

		<div class="flex flex-col gap-1.5">
			<Label
				:for="nameId"
				class="px-0.5 text-xs leading-none font-medium text-muted-foreground"
				>Form name</Label
			>
			<Input
				:id="nameId"
				v-model="form.name"
				type="text"
				maxlength="1024"
				placeholder="e.g. Morning check-in"
			/>
		</div>

		<div class="flex flex-col gap-1.5">
			<span
				class="px-0.5 text-xs leading-none font-medium text-muted-foreground"
				>Form icon</span
			>
			<FormIconGrid :model-value="form.icon" @update:model-value="pickIcon" />
		</div>
	</div>
</template>
