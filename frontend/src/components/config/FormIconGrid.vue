<script lang="ts">
import { defineComponent } from "vue";
import type { PropType } from "vue";
import { Input } from "@/components/ui/input";
import { FORM_ICONS } from "@/lib/formIcons";
import type { FormIconEntry } from "@/lib/formIcons";

// Every search term has to appear in the entry's key or label, so terms
// narrow the grid instead of only reordering it.
function matchesTerms(entry: FormIconEntry, terms: string[]): boolean {
	const key = entry.key.toLowerCase();
	const label = entry.label.toLowerCase();
	return terms.every((term) => key.includes(term) || label.includes(term));
}

// The icon picker's search and grid, inline in the details card/screen so no
// dialog is ever nested inside the configurator.
export default defineComponent({
	name: "FormIconGrid",
	components: { Input },
	props: {
		modelValue: {
			type: String as PropType<string | undefined>,
			default: undefined,
		},
	},
	emits: {
		"update:modelValue": (_key: string) => true,
	},
	data() {
		return { query: "" };
	},
	computed: {
		terms(): string[] {
			return this.query.toLowerCase().split(/\s+/).filter(Boolean);
		},
		filteredIcons(): FormIconEntry[] {
			if (this.terms.length === 0) return FORM_ICONS;
			return FORM_ICONS.filter((entry) => matchesTerms(entry, this.terms));
		},
	},
	methods: {
		pick(entry: FormIconEntry) {
			this.$emit("update:modelValue", entry.key);
		},
		isSelected(key: string): boolean {
			return this.modelValue === key;
		},
	},
});
</script>

<template>
	<div class="flex flex-col gap-2">
		<Input
			v-model="query"
			type="search"
			placeholder="Search icons…"
			autocomplete="off"
			aria-label="Search icons"
			@keydown.enter.prevent
		/>

		<!-- A long registry scrolls inside the grid instead of growing the
		     details card past the form it sits above. -->
		<div
			v-if="filteredIcons.length"
			class="grid max-h-44 grid-cols-6 gap-2 overflow-y-auto p-0.5"
		>
			<button
				v-for="entry in filteredIcons"
				:key="entry.key"
				type="button"
				class="grid h-11 place-items-center rounded-lg border transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
				:class="
					isSelected(entry.key)
						? 'border-primary bg-accent text-accent-foreground'
						: 'border-transparent bg-muted/60 text-muted-foreground hover:bg-accent/60 hover:text-foreground'
				"
				:aria-pressed="isSelected(entry.key)"
				:title="entry.label"
				:aria-label="entry.label"
				@click="pick(entry)"
			>
				<component :is="entry.component" class="size-5" />
			</button>
		</div>
		<p v-else class="py-4 text-center text-xs text-muted-foreground">
			No icons match “{{ query.trim() }}”.
		</p>
	</div>
</template>
