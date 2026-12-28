<script lang="ts">
import { defineComponent } from "vue";
import type { PropType } from "vue";
import { Layers as LayersIcon, Plus as PlusIcon } from "@lucide/vue";
import { Button } from "@/components/ui/button";
import FormConfigGroup from "@/components/config/FormConfigGroup.vue";
import SortableList from "@/components/config/SortableList.vue";
import type { FieldGroup, FormConfiguration } from "@shared/types";
import { randomUUID } from "@shared/uuid";

// The form's outline: its groups in order, each with its compact field rows.
// Groups and fields are edited in place, like the rest of the configurator.
export default defineComponent({
	name: "FormConfigEditor",
	components: { Button, FormConfigGroup, LayersIcon, PlusIcon, SortableList },
	props: {
		form: {
			type: Object as PropType<FormConfiguration>,
			required: true,
		},
		selectedFieldId: {
			type: String as PropType<string | null>,
			default: null,
		},
	},
	emits: ["select-field"],
	methods: {
		addGroup() {
			this.form.groups.push({
				id: randomUUID(),
				name: "",
				fields: [],
			});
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
	<div class="flex flex-col gap-5">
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
					:selected-field-id="selectedFieldId"
					:grip="grip"
					@remove="removeGroup(item)"
					@select-field="$emit('select-field', $event)"
				/>
			</template>
		</SortableList>

		<!-- Empty forms cannot be saved, so the empty state is the first step
		     rather than an error. -->
		<div
			v-else
			class="flex flex-col items-center gap-3 rounded-xl border border-border bg-card px-8 py-10 text-center"
		>
			<div class="grid size-12 place-items-center rounded-xl bg-muted">
				<LayersIcon class="size-5 text-muted-foreground" />
			</div>
			<p class="heading">No groups yet</p>
			<Button variant="outline" size="sm" @click="addGroup">
				<PlusIcon />
				Add first group
			</Button>
		</div>

		<Button
			v-if="form.groups.length"
			variant="outline"
			class="w-full border-dashed text-muted-foreground"
			@click="addGroup"
		>
			<PlusIcon />
			Add group
		</Button>
	</div>
</template>
