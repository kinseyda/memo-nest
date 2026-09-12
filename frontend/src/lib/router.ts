import { createRouter, createWebHashHistory } from "vue-router";
import JournalListView from "../components/views/JournalListView.vue";
import JournalDetailView from "../components/views/JournalDetailView.vue";
import JournalEntryDetail from "../components/views/JournalEntryDetail.vue";
import JournalFormView from "../components/views/JournalFormView.vue";
import ReportsView from "../components/views/ReportsView.vue";
import FormConfigView from "../components/views/FormConfigView.vue";
import AccountSettingsView from "../components/views/AccountSettingsView.vue";

export const router = createRouter({
  // Hash history works on web and inside Capacitor's file:// webviews alike.
  history: createWebHashHistory(),
  routes: [
    { path: "/", redirect: "/entries" },
    { path: "/entries", name: "entries", component: JournalListView },
    {
      path: "/entries/:journalId",
      name: "journalEntries",
      component: JournalDetailView,
      props: true,
    },
    {
      path: "/entries/:journalId/:dayRecordId",
      name: "journalEntryDetail",
      component: JournalEntryDetail,
      props: true,
    },
    {
      path: "/entries/:journalId/form/:entryType",
      name: "journalForm",
      component: JournalFormView,
      props: true,
    },
    { path: "/reports", name: "reports", component: ReportsView },
    { path: "/config", name: "config", component: FormConfigView },
    { path: "/account", name: "account", component: AccountSettingsView },
  ],
});