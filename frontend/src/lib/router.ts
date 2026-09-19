import { createRouter, createWebHashHistory } from "vue-router";
import { doesSessionExist } from "./auth";
import { unlockLocalStore } from "./localApi";
import { useSessionStore } from "@/stores/session";
import JournalListView from "../components/views/JournalListView.vue";
import JournalDetailView from "../components/views/JournalDetailView.vue";
import JournalEntryDetail from "../components/views/JournalEntryDetail.vue";
import JournalFormView from "../components/views/JournalFormView.vue";
import ReportsView from "../components/views/ReportsView.vue";
import FormConfigView from "../components/views/FormConfigView.vue";
import AccountSettingsView from "../components/views/AccountSettingsView.vue";
import LoginView from "../components/views/LoginView.vue";
import SignUpView from "../components/views/SignUpView.vue";
import ForgotPasswordView from "../components/views/ForgotPasswordView.vue";
import ResetPasswordView from "../components/views/ResetPasswordView.vue";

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
    {
      path: "/sign-in",
      name: "signIn",
      component: LoginView,
      meta: { public: true },
    },
    {
      path: "/sign-up",
      name: "signUp",
      component: SignUpView,
      meta: { public: true },
    },
    {
      path: "/forgot-password",
      name: "forgotPassword",
      component: ForgotPasswordView,
      meta: { public: true },
    },
    {
      path: "/reset-password",
      name: "resetPassword",
      component: ResetPasswordView,
      meta: { public: true },
    },
  ],
});

router.beforeEach(async (to) => {
  const resetToken = new URLSearchParams(window.location.search).get("token");
  if (resetToken && to.name !== "resetPassword") {
    // Emailed reset links arrive as /reset-password?token=… in the real query
    // string (ignored by hash history), so route to the reset view. The search
    // is left untouched because supertokens-web-js reads the token from there.
    return { name: "resetPassword" };
  }

  let hasSession = false;
  try {
    hasSession = await doesSessionExist();
  } catch {
    hasSession = false;
  }

  // An offline unlock counts as signed-in for routing, so a device that was
  // unlocked offline is never kicked back to the login screen on navigation.
  const sessionStore = useSessionStore();
  const authorized = hasSession || sessionStore.isOfflineUnlocked;

  // A cold start with a live session but no cached offline account (fresh
  // install, or the offline account was cleared) leaves the local caller
  // detached; pin it to the session user before any view reads the store.
  if (hasSession) {
    await unlockLocalStore();
  }

  const isPublic = to.meta.public === true;
  if (isPublic) {
    if (authorized && to.name !== "resetPassword") {
      return { name: "entries" };
    }
    return true;
  }
  if (!authorized) {
    return { name: "signIn" };
  }
  return true;
});