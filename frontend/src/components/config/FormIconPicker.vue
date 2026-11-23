<script lang="ts">
import { defineComponent } from "vue";
import type { PropType } from "vue";
import { ChevronDown } from "@lucide/vue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import FormIcon from "@/components/FormIcon.vue";
import { FORM_ICONS, resolveFormIconEntry } from "@/lib/formIcons";
import type { FormIconEntry } from "@/lib/formIcons";

// Every search term has to appear in the entry's key or label, so terms
// narrow the grid instead of only reordering it.
function matchesTerms(entry: FormIconEntry, terms: string[]): boolean {
	const key = entry.key.toLowerCase();
	const label = entry.label.toLowerCase();
	return terms.every((term) => key.includes(term) || label.includes(term));
}

// Picks a form's icon from the curated registry. The registry is expected to
// grow, so the grid lives behind a search box in a dialog rather than inline
// in the form editor, where every option would compete with the fields.
export default defineComponent({
	name: "FormIconPicker",
	components: {
		Button,
		ChevronDown,
		Dialog,
		DialogContent,
		DialogDescription,
		DialogHeader,
		DialogTitle,
		DialogTrigger,
		FormIcon,
		Input,
	},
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
		return {
			open: false,
			query: "",
		};
	},
	computed: {
		icons(): FormIconEntry[] {
			return FORM_ICONS;
		},
		// The trigger names the current choice, so an unknown or missing key
		// reads as the icon that actually renders.
		selected(): FormIconEntry {
			return resolveFormIconEntry(this.modelValue);
		},
		terms(): string[] {
			return this.query.toLowerCase().split(/\s+/).filter(Boolean);
		},
		filteredIcons(): FormIconEntry[] {
			if (this.terms.length === 0) return FORM_ICONS;
			return FORM_ICONS.filter((entry) => matchesTerms(entry, this.terms));
		},
	},
	watch: {
		open(isOpen: boolean) {
			// Each open starts from the whole set instead of the last search.
			if (isOpen) this.query = "";
		},
	},
	methods: {
		pick(entry: FormIconEntry) {
			this.$emit("update:modelValue", entry.key);
			this.open = false;
		},
		isSelected(key: string): boolean {
			return this.modelValue === key;
		},
	},
});
</script>

<template>
	<Dialog :open="open" @update:open="open = $event">
		<DialogTrigger as-child>
			<Button type="button" variant="outline" class="w-full justify-start">
				<FormIcon :icon="modelValue" class="size-4" />
				<span class="min-w-0 flex-1 truncate text-left">
					{{ selected.label }}
				</span>
				<ChevronDown class="size-4 shrink-0 opacity-50" />
			</Button>
		</DialogTrigger>

		<DialogContent>
			<DialogHeader>
				<DialogTitle>Choose form icon</DialogTitle>
				<DialogDescription>
					Search by name, then pick the icon that reads best for this form.
				</DialogDescription>
			</DialogHeader>

			<Input
				v-model="query"
				type="search"
				placeholder="Search icons…"
				autocomplete="off"
				aria-label="Search icons"
				@keydown.enter.prevent
			/>

			<!-- A long registry scrolls inside the dialog instead of growing it
			     past the viewport. -->
			<div
				v-if="filteredIcons.length"
				class="grid max-h-72 grid-cols-6 gap-1 overflow-y-auto p-1 sm:grid-cols-8"
			>
				<Button
					v-for="entry in filteredIcons"
					:key="entry.key"
					type="button"
					size="icon"
					:variant="isSelected(entry.key) ? 'secondary' : 'ghost'"
					:aria-pressed="isSelected(entry.key)"
					:title="entry.label"
					:aria-label="entry.label"
					@click="pick(entry)"
				>
					<component :is="entry.component" class="size-5" />
				</Button>
			</div>
			<p v-else class="py-6 text-center text-sm text-muted-foreground">
				No icons match “{{ query.trim() }}”.
			</p>

			<p class="text-center text-xs text-muted-foreground">
				{{ filteredIcons.length }} of {{ icons.length }} icons
			</p>
		</DialogContent>
	</Dialog>
</template>
