<script lang="ts">
import { defineComponent } from "vue";
import type { PropType } from "vue";
import { PlusIcon } from "@lucide/vue";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { FORM_ICONS } from "@/lib/formIcons";
import FormConfigGroup from "@/components/config/FormConfigGroup.vue";
import SortableList from "@/components/config/SortableList.vue";
import type { FieldGroup, FormConfiguration } from "@shared/types";

export default defineComponent({
	name: "FormConfigEditor",
	components: { Button, FormConfigGroup, Label, PlusIcon, SortableList },
	props: {
		// The config lives in a single object edited in place (including a
		// type switch on fields); options drafts are kept in optionTexts,
		// keyed by field id, and only folded into options on save.
		form: {
			type: Object as PropType<FormConfiguration>,
			required: true,
		},
		optionTexts: {
			type: Object as PropType<Record<string, string>>,
			required: true,
		},
	},
	computed: {
		// Exposed for the template, which cannot reference the imported registry directly.
		formIconEntries() {
			return FORM_ICONS;
		},
	},
	methods: {
		pickFormIcon(key: string) {
			this.form.icon = key;
		},
		isFormIconSelected(key: string): boolean {
			return this.form.icon === key;
		},
		addGroup() {
			this.form.groups.push({ id: crypto.randomUUID(), name: "", fields: [] });
		},
		removeGroup(group: FieldGroup) {
			const index = this.form.groups.findIndex((g) => g.id === group.id);
			if (index !== -1) this.form.groups.splice(index, 1);
		},
		groupLabel(group: FieldGroup): string {
			return group.name;
		},
	},
});
</script>

<template>
	<div class="flex flex-col gap-4">
		<div class="flex flex-col gap-1.5">
			<Label>Form icon</Label>
			<div class="grid grid-cols-8 gap-1">
				<Button
					v-for="entry in formIconEntries"
					:key="entry.key"
					type="button"
						size="icon"
						:variant="isFormIconSelected(entry.key) ? 'secondary' : 'ghost'"
						:aria-pressed="isFormIconSelected(entry.key)"
						:title="entry.label"
						:aria-label="entry.label"
						@click="pickFormIcon(entry.key)"
					>
						<component :is="entry.component" class="size-5" />
					</Button>
				</div>
		</div>
		<SortableList
			v-if="form.groups.length"
			:items="form.groups"
			noun="group"
			:label="groupLabel"
			class="flex flex-col gap-3"
		>
			<template #default="{ item, grip }">
				<FormConfigGroup
					:group="item"
					:option-texts="optionTexts"
					:grip="grip"
					@remove="removeGroup(item)"
				/>
			</template>
		</SortableList>

		<p v-else class="muted">
			No groups yet. Add a group to start building this form.
		</p>

		<Button variant="outline" class="self-start" @click="addGroup">
			<PlusIcon />
			Add group
		</Button>
	</div>
</template>
