import { createApp } from "vue";
import { createPinia } from "pinia";
import App from "./App.vue";
import { router } from "./lib/router";
import "./style.css";

const pinia = createPinia();
const app = createApp(App);
app.use(pinia as any);
app.use(router);
app.mount("#app");
