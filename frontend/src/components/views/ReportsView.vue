<script lang="ts">
import { defineComponent } from "vue";

interface MoodStat {
  label: string;
  count: number;
  pct: number;
  barClass: string;
}

interface TagStat {
  tag: string;
  count: number;
}

export default defineComponent({
  data() {
    return {
      summary: [
        { label: "Entries this week", value: "12" },
        { label: "Entries this month", value: "47" },
        { label: "Current streak", value: "5 days" },
        { label: "Best mood", value: "Good" },
      ],
      moods: [
        { label: "Good", count: 18, pct: 60, barClass: "bg-emerald-500" },
        { label: "Okay", count: 9, pct: 30, barClass: "bg-amber-500" },
        { label: "Low", count: 3, pct: 10, barClass: "bg-rose-500" },
      ] as MoodStat[],
      tags: [
        { tag: "reading", count: 14 },
        { tag: "work", count: 11 },
        { tag: "walk", count: 8 },
        { tag: "music", count: 6 },
        { tag: "sleep", count: 5 },
      ] as TagStat[],
    };
  },
});
</script>

<template>
  <section class="mx-auto flex w-full max-w-4xl flex-col gap-8">
    <header>
      <h1 class="text-3xl font-bold text-slate-50">Reports</h1>
      <p class="mt-1 text-sm text-slate-400">
        Overview of the last 30 days
      </p>
    </header>

    <div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <div
        v-for="item in summary"
        :key="item.label"
        class="rounded-xl border border-slate-800 bg-slate-900/60 p-5"
      >
        <p class="text-xs font-semibold uppercase tracking-wider text-slate-500">
          {{ item.label }}
        </p>
        <p class="mt-2 text-2xl font-bold text-slate-50">{{ item.value }}</p>
      </div>
    </div>

    <div class="grid gap-6 lg:grid-cols-2">
      <div class="rounded-xl border border-slate-800 bg-slate-900/60 p-6">
        <h2 class="text-lg font-semibold text-slate-100">Mood breakdown</h2>
        <ul class="mt-5 space-y-4">
          <li v-for="mood in moods" :key="mood.label">
            <div class="mb-1 flex items-center justify-between text-sm">
              <span class="text-slate-400">{{ mood.label }}</span>
              <span class="text-slate-200">{{ mood.count }} entries</span>
            </div>
            <div class="h-2 rounded-full bg-slate-800">
              <div
                :class="mood.barClass"
                :style="{ width: `${mood.pct}%` }"
                class="h-2 rounded-full"
              ></div>
            </div>
          </li>
        </ul>
      </div>

      <div class="rounded-xl border border-slate-800 bg-slate-900/60 p-6">
        <h2 class="text-lg font-semibold text-slate-100">Top tags</h2>
        <ul class="mt-5 space-y-4">
          <li
            v-for="item in tags"
            :key="item.tag"
            class="flex items-center justify-between text-sm"
          >
            <span class="rounded-md bg-slate-800 px-2 py-0.5 text-slate-300">
              #{{ item.tag }}
            </span>
            <span class="text-slate-200">{{ item.count }} entries</span>
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>