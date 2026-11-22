<script lang="ts">
import { defineComponent } from "vue";
import type { PropType } from "vue";
import { Check } from "@lucide/vue";
import { Button } from "@/components/ui/button";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetTitle,
} from "@/components/ui/sheet";
import type { FormConfiguration } from "@shared/types";

// The chooser shown only when a journal has more than one form of a kind. It
// starts from the bottom edge so every row sits within thumb reach; picking a
// row emits the form and the caller performs the navigation.
export default defineComponent({
	name: "FormPickerSheet",
	components: {
		Button,
		Check,
		Sheet,
		SheetContent,
		SheetDescription,
		SheetFooter,
		SheetHeader,
		SheetTitle,
	},
	props: {
		open: { type: Boolean, default: false },
		entryType: {
			type: String as PropType<"daily" | "quick">,
			required: true,
		},
		forms: {
			type: Array as PropType<FormConfiguration[]>,
			default: () => [],
		},
		// Forms that already have a daily entry today. Only daily forms carry
		// the badge: several quick captures in a day are normal.
		filledFormIds: {
			type: Array as PropType<string[]>,
			default: () => [],
		},
	},
	emits: ["update:open", "select", "manage"],
	computed: {
		title(): string {
			return this.entryType === "daily"
				? "Which daily form?"
				: "Which quick form?";
		},
	},
	methods: {
		onOpenChange(open: boolean) {
			this.$emit("update:open", open);
		},
		isFilled(form: FormConfiguration): boolean {
			return (
				this.entryType === "daily" && this.filledFormIds.includes(form.id)
			);
		},
		choose(form: FormConfiguration) {
			this.$emit("select", form);
		},
		manage() {
			this.$emit("manage");
		},
	},
});
</script>

<template>
	<Sheet :open="open" @update:open="onOpenChange">
		<SheetContent side="bottom" class="gap-0 rounded-t-xl">
			<SheetHeader>
				<SheetTitle>{{ title }}</SheetTitle>
				<SheetDescription class="sr-only">
					Choose a form to fill in.
				</SheetDescription>
			</SheetHeader>

			<div class="flex flex-col gap-1 overflow-y-auto px-3 pb-2">
				<Button
					v-for="form in forms"
					:key="form.id"
					variant="ghost"
					class="h-auto w-full justify-between py-3"
					@click="choose(form)"
				>
					<span class="truncate">{{ form.name }}</span>
					<span
						v-if="isFilled(form)"
						class="flex shrink-0 items-center gap-1 text-xs text-muted-foreground"
					>
						<Check class="size-4" />
						Filled
					</span>
				</Button>
			</div>

			<SheetFooter class="border-t border-border">
				<Button variant="ghost" class="w-full" @click="manage">
					Manage forms
				</Button>
			</SheetFooter>
		</SheetContent>
	</Sheet>
</template>
