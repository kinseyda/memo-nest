<script setup lang="ts">
import { onMounted, ref } from "vue";
import { initAuth, keycloak } from "./lib/auth";
import { trpc } from "./lib/trpc";

type AuthState = "initializing" | "authenticated" | "error";

interface MePayload {
  id: string;
  username: string | null;
  email: string | null;
  fullName: string | null;
  realmRoles: string[];
  issuer: string | null;
  sessionExpiresAt: string | null;
}

const state = ref<AuthState>("initializing");
const me = ref<MePayload | null>(null);
const meError = ref<string | null>(null);

onMounted(async () => {
  try {
    const authenticated = await initAuth();
    state.value = authenticated ? "authenticated" : "error";
    if (authenticated) {
      await loadMe();
    }
  } catch (error) {
    console.error("Authentication initialization failed:", error);
    state.value = "error";
  }
});

async function loadMe() {
  meError.value = null;
  me.value = null;
  try {
    const result = await trpc.me.query();
    me.value = {
      id: result.id,
      username: result.username,
      email: result.email,
      fullName: result.fullName,
      realmRoles: [...result.realmRoles],
      issuer: result.issuer,
      sessionExpiresAt: result.sessionExpiresAt,
    };
  } catch (error) {
    console.error("Failed to load auth data:", error);
    meError.value =
      error instanceof Error ? error.message : String(error);
  }
}

async function tryAgain() {
  await keycloak.login();
}

const storeStatus = ref<"idle" | "loading" | "success" | "error">("idle");
const storeMessage = ref<string | null>(null);

async function storeJson() {
  storeStatus.value = "loading";
  storeMessage.value = null;
  try {
    await trpc.storeJson.mutate({
      fileName: "timestamp",
      data: { time: Date.now() },
    });
    storeStatus.value = "success";
    storeMessage.value = "Saved!";
  } catch (error) {
    storeStatus.value = "error";
    storeMessage.value = error instanceof Error ? error.message : String(error);
  }
}

function signOut() {
  void keycloak.logout({ redirectUri: window.location.origin });
}
</script>

<template>
  <main class="flex min-h-screen items-center justify-center bg-slate-950">
    <p v-if="state === 'initializing'" class="text-lg text-slate-400">
      Redirecting to sign-in…
    </p>

    <div
      v-else-if="state === 'error'"
      class="flex flex-col items-center gap-6 text-center"
    >
      <div>
        <h1 class="text-3xl font-bold text-slate-50">Sign-in failed</h1>
        <p class="mt-3 max-w-md text-slate-400">
          We could not authenticate you with the sign-in server. Please try
          again.
        </p>
      </div>
      <button
        class="rounded-lg bg-indigo-500 px-6 py-2.5 font-medium text-white transition hover:bg-indigo-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
        @click="tryAgain"
      >
        Try again
      </button>
    </div>

    <div v-else class="relative flex w-full flex-col items-center gap-8">
      <h1 class="text-4xl font-bold text-slate-50">Hello world</h1>

      <div
        v-if="me"
        class="w-full max-w-md rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-left"
      >
        <p class="mb-4 text-xs font-semibold uppercase tracking-wider text-emerald-400">
          Authenticated via Keycloak
        </p>
        <dl class="space-y-2 text-sm">
          <div class="flex justify-between gap-4" v-if="me.username">
            <dt class="text-slate-500">Username</dt>
            <dd class="text-slate-200">{{ me.username }}</dd>
          </div>
          <div class="flex justify-between gap-4" v-if="me.fullName">
            <dt class="text-slate-500">Name</dt>
            <dd class="text-slate-200">{{ me.fullName }}</dd>
          </div>
          <div class="flex justify-between gap-4" v-if="me.email">
            <dt class="text-slate-500">Email</dt>
            <dd class="text-slate-200">{{ me.email }}</dd>
          </div>
          <div class="flex justify-between gap-4">
            <dt class="text-slate-500">User ID</dt>
            <dd class="max-w-[16rem] truncate text-slate-200" :title="me.id">{{ me.id }}</dd>
          </div>
          <div class="flex justify-between gap-4" v-if="me.realmRoles.length">
            <dt class="text-slate-500">Realm roles</dt>
            <dd class="text-slate-200">{{ me.realmRoles.join(", ") }}</dd>
          </div>
          <div class="flex justify-between gap-4" v-if="me.sessionExpiresAt">
            <dt class="text-slate-500">Session expires</dt>
            <dd class="text-slate-200">{{ new Date(me.sessionExpiresAt).toLocaleTimeString() }}</dd>
          </div>
        </dl>
      </div>

      <p
        v-else-if="meError"
        class="rounded-lg border border-amber-700/50 bg-amber-950/40 px-4 py-3 text-sm text-amber-300"
      >
        Could not load auth data from the API: {{ meError }}
      </p>

      <div class="absolute right-6 bottom-6 flex items-center gap-3">
        <p
          v-if="storeMessage"
          :class="[
            'text-sm',
            storeStatus === 'success' ? 'text-emerald-400' : 'text-red-400',
          ]"
        >
          {{ storeMessage }}
        </p>
        <button
          class="rounded-lg bg-indigo-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-400 disabled:opacity-50"
          :disabled="storeStatus === 'loading'"
          @click="storeJson"
        >
          {{ storeStatus === "loading" ? "Saving…" : "Store timestamp" }}
        </button>
        <button
          class="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 transition hover:border-slate-500 hover:text-white"
          @click="signOut"
        >
          Sign out
        </button>
      </div>
    </div>
  </main>
</template>
