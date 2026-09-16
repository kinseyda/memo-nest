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
  <section class="page page--wide">
    <header>
      <h1 class="page-title">Reports</h1>
      <p class="page-lead">
        Overview of the last 30 days
      </p>
    </header>

    <div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <div
        v-for="item in summary"
        :key="item.label"
        class="panel"
      >
        <p class="eyebrow">
          {{ item.label }}
        </p>
        <p class="mt-2 text-2xl font-bold text-foreground">{{ item.value }}</p>
      </div>
    </div>

    <div class="grid gap-6 lg:grid-cols-2">
      <div class="panel p-6">
        <h2 class="heading text-lg">Mood breakdown</h2>
        <ul class="mt-5 space-y-4">
          <li v-for="mood in moods" :key="mood.label">
            <div class="mb-1 flex items-center justify-between text-sm">
              <span class="text-muted-foreground">{{ mood.label }}</span>
              <span class="text-foreground">{{ mood.count }} entries</span>
            </div>
            <div class="h-2 rounded-full bg-muted">
              <div
                :class="mood.barClass"
                :style="{ width: `${mood.pct}%` }"
                class="h-2 rounded-full"
              ></div>
            </div>
          </li>
        </ul>
      </div>

      <div class="panel p-6">
        <h2 class="heading text-lg">Top tags</h2>
        <ul class="mt-5 space-y-4">
          <li
            v-for="item in tags"
            :key="item.tag"
            class="flex items-center justify-between text-sm"
          >
            <span class="rounded-md bg-muted px-2 py-0.5 text-muted-foreground">
              #{{ item.tag }}
            </span>
            <span class="text-foreground">{{ item.count }} entries</span>
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>