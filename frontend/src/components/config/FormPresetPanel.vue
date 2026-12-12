<script lang="ts">
import { defineComponent } from "vue";
import type { PropType } from "vue";
import { Plus as PlusIcon } from "@lucide/vue";
import { Button } from "@/components/ui/button";
import FormIcon from "@/components/FormIcon.vue";
import { FORM_PRESETS } from "@/lib/formPresets";
import type { FormKind } from "@/lib/formConfig";
import type { FormPreset } from "@/lib/formPresets";

// The blank-form button plus the presets for the kind being edited. Shared by
// the overview's new-form panel and the fresh form's editor panel, so both
// offer exactly the same starting points.
export default defineComponent({
	name: "FormPresetPanel",
	components: { Button, FormIcon, PlusIcon },
	props: {
		kind: { type: String as PropType<FormKind>, required: true },
		// A fresh form borrows a layout into itself; from the overview a preset
		// adds a new form instead.
		variant: {
			type: String as PropType<"overview" | "editor">,
			default: "overview",
		},
	},
	emits: {
		create: (_presetKey: string | null) => true,
	},
	computed: {
		presets(): FormPreset[] {
			return FORM_PRESETS.filter((preset) => preset.kind === this.kind);
		},
		title(): string {
			return this.variant === "editor" ? "Start from a preset" : "New form";
		},
	},
});
</script>

<template>
	<div
		class="flex flex-col gap-3 rounded-xl border border-border bg-card p-5"
		:class="variant === 'editor' ? 'h-full' : ''"
	>
		<h2 class="heading">{{ title }}</h2>

		<Button class="w-full justify-start" size="sm" @click="$emit('create', null)">
			<PlusIcon />
			Blank form
		</Button>

		<hr class="border-border" />

		<span class="eyebrow shrink-0">Start from a preset</span>

		<!-- The preset list is capped and scrolls so a long catalogue cannot push
		     the panel (and the blank-form button above it) off screen. -->
		<ul class="flex max-h-72 flex-col overflow-y-auto">
			<li v-for="preset in presets" :key="preset.key">
				<button
					type="button"
					class="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
					@click="$emit('create', preset.key)"
				>
					<!-- Decorative: the name and description carry the meaning. -->
					<FormIcon
						:icon="preset.icon"
						class="size-4 shrink-0 text-muted-foreground"
					/>
					<span class="flex min-w-0 flex-1 flex-col">
						<span class="truncate text-sm font-semibold">{{ preset.name }}</span>
						<span class="text-xs text-muted-foreground">
							{{ preset.description }}
						</span>
					</span>
					<PlusIcon class="size-4 shrink-0 text-muted-foreground" />
				</button>
			</li>
		</ul>
	</div>
</template>
