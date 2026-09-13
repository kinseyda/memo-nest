import { createApp } from "vue";
import { createPinia } from "pinia";
import App from "./App.vue";
import { router } from "./lib/router";
import { initAuth } from "./lib/auth";
import "./style.css";

async function bootstrap() {
  // SuperTokens must be initialised before the router guard reads sessions.
  try {
    await initAuth();
  } catch (error) {
    console.error("SuperTokens initialisation failed:", error);
  }

  const pinia = createPinia();
  const app = createApp(App);
  app.use(pinia as any);
  app.use(router);
  app.mount("#app");
}

void bootstrap();