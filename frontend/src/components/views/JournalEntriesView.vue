<script lang="ts">
import { defineComponent } from "vue";

type Mood = "good" | "okay" | "low";

interface JournalEntry {
	id: string;
	date: string;
	mood: Mood;
	title: string;
	excerpt: string;
	tags: string[];
}

export default defineComponent({
	data() {
		return {
			entries: [
				{
					id: "1",
					date: "Sat, Aug 29",
					mood: "good" as Mood,
					title: "Morning reflection",
					excerpt:
						"Lucid morning, finished reading a chapter before coffee. The garden looks healthy.",
					tags: ["reading", "garden"],
				},
				{
					id: "2",
					date: "Fri, Aug 28",
					mood: "okay" as Mood,
					title: "Long commute",
					excerpt:
						"Heavy traffic but the podcast kept me going. Felt scattered at the end of the day.",
					tags: ["work", "podcast"],
				},
				{
					id: "3",
					date: "Thu, Aug 27",
					mood: "low" as Mood,
					title: "Sleepless night",
					excerpt:
						"Only a few hours of sleep. Afternoon walk helped a little.",
					tags: ["sleep", "walk"],
				},
				{
					id: "4",
					date: "Wed, Aug 26",
					mood: "good" as Mood,
					title: "Studio session",
					excerpt:
						"Recorded two solid takes and cleaned up the session folder afterwards.",
					tags: ["music", "creative"],
				},
			] as JournalEntry[],
		};
	},
});
</script>

<template>
	<section class="mx-auto flex w-full max-w-3xl flex-col gap-6">
		<header>
			<h1 class="text-3xl font-bold text-slate-50">Journal entries</h1>
			<p class="mt-1 text-sm text-slate-400">
				{{ entries.length }} entries in the last 7 days
			</p>
		</header>

		<div class="flex flex-col gap-4">
			<article v-for="entry in entries" :key="entry.id"
				class="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
				<div class="mb-3 flex items-center justify-between gap-4">
					<time class="text-xs font-semibold uppercase tracking-wider text-slate-500">
						{{ entry.date }}
					</time>
					<span :class="{
						'bg-emerald-500/15 text-emerald-400': entry.mood === 'good',
						'bg-amber-500/15 text-amber-400': entry.mood === 'okay',
						'bg-rose-500/15 text-rose-400': entry.mood === 'low',
					}" class="rounded-full px-2.5 py-0.5 text-xs font-medium capitalize">
						{{ entry.mood }}
					</span>
				</div>
				<h2 class="font-semibold text-slate-100">{{ entry.title }}</h2>
				<p class="mt-1 text-sm leading-relaxed text-slate-400">
					{{ entry.excerpt }}
				</p>
				<ul class="mt-3 flex flex-wrap gap-2" v-if="entry.tags.length">
					<li v-for="tag in entry.tags" :key="tag"
						class="rounded-md bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
						#{{ tag }}
					</li>
				</ul>
			</article>
		</div>
	</section>
</template>