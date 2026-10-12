<script lang="ts">
import { defineComponent } from "vue";
import { toast } from "vue-sonner";
import PageHeader from "@/components/PageHeader.vue";
import EmptyState from "@/components/EmptyState.vue";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { errorMessage } from "@/lib/errors";
import { exportData as runExport } from "@/lib/export";
import PageTransition from "@/components/PageTransition.vue";
import type { ExportFormat } from "@shared/export";

// The formats an export can be written in, as the export dialog offers them.
// JSON (Direct) hands back the journal's records exactly as they are stored, in
// the app's own JSON format.
const EXPORT_FORMATS: { value: ExportFormat; label: string }[] = [
	{ value: "json-direct", label: "JSON (Direct)" },
];

// Parameters that have no control to bind yet, listed so the dialog's shape is
// settled before the parameters themselves are.
const PENDING_EXPORT_PARAMETERS = ["Date range", "Journals"];

export default defineComponent({
	name: "DataView",
	components: {
		Button,
		Dialog,
		DialogContent,
		DialogFooter,
		DialogHeader,
		DialogTitle,
		EmptyState,
		Label,
		PageHeader,
		Select,
		SelectContent,
		SelectItem,
		SelectTrigger,
		SelectValue,
		PageTransition,
	},
	data() {
		return {
			exportOpen: false,
			exporting: false,
			formatId: EXPORT_FORMATS[0].value,
		};
	},
	computed: {
		formats() {
			return EXPORT_FORMATS;
		},
		pendingParameters() {
			return PENDING_EXPORT_PARAMETERS;
		},
	},
	methods: {
		// The select value arrives as reka-ui's loose model value union; coerce
		// rather than fight the emitted type.
		setFormat(value: unknown) {
			if (typeof value === "string") this.formatId = value as ExportFormat;
		},
		// The server builds the archive, so the dialog's job is done once the file
		// is on its way; it stays open if the export failed, keeping the chosen
		// format in place for a retry.
		async exportData() {
			this.exporting = true;
			try {
				const result = await runExport(this.formatId);
				toast.success(
					result.status === "downloaded"
						? "Export downloaded."
						: `Export saved to ${result.path}.`,
				);
				this.exportOpen = false;
			} catch (error) {
				toast.error(`Could not export: ${errorMessage(error)}`);
			} finally {
				this.exporting = false;
			}
		},
	},
});
</script>

<template>
	<PageTransition class="page page--wide">
		<div class="flex flex-wrap items-start gap-3">
			<PageHeader title="Data" lead="Overview of the last 30 days" />

			<Button class="ml-auto" @click="exportOpen = true">Export</Button>
		</div>

		<EmptyState text="Data is not available yet." />

		<Dialog :open="exportOpen" @update:open="exportOpen = $event">
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Export</DialogTitle>
				</DialogHeader>

				<div class="space-y-4">
					<div class="row-between">
						<Label for="export-file-format">File format</Label>
						<div class="flex w-52 justify-end">
							<Select :model-value="formatId" @update:model-value="setFormat">
								<SelectTrigger id="export-file-format" class="w-full">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem
										v-for="format in formats"
										:key="format.value"
										:value="format.value"
									>
										{{ format.label }}
									</SelectItem>
								</SelectContent>
							</Select>
						</div>
					</div>

					<div
						v-for="parameter in pendingParameters"
						:key="parameter"
						class="row-between"
					>
						<span class="text-sm font-medium text-foreground">
							{{ parameter }}
						</span>
						<div class="flex w-52 justify-end">
							<span class="muted">—</span>
						</div>
					</div>
				</div>

				<DialogFooter>
					<Button type="button" :disabled="exporting" @click="exportData">
						{{ exporting ? "Exporting…" : "Export" }}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	</PageTransition>
</template>
