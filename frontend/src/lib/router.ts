import { createRouter, createWebHashHistory } from "vue-router";
import JournalEntriesView from "../components/views/JournalEntriesView.vue";
import ReportsView from "../components/views/ReportsView.vue";
import FormConfigView from "../components/views/FormConfigView.vue";
import AccountSettingsView from "../components/views/AccountSettingsView.vue";

export const router = createRouter({
  // Hash history works on web and inside Capacitor's file:// webviews alike.
  history: createWebHashHistory(),
  routes: [
    { path: "/", redirect: "/entries" },
    { path: "/entries", name: "entries", component: JournalEntriesView },
    { path: "/reports", name: "reports", component: ReportsView },
    { path: "/config", name: "config", component: FormConfigView },
    { path: "/account", name: "account", component: AccountSettingsView },
  ],
});