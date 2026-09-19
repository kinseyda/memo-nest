import { defineConfig } from "vitepress";

export default defineConfig({
  lang: "en-US",
  title: "MemoNest",
  description: "Self-hostable journaling application - documentation.",

  // GitHub Pages project-site path (https://kinseyda.github.io/memo-nest/).
  // If the repo is renamed or the site is self-hosted at the domain root,
  // change this (e.g. to "/") and rebuild.
  base: "/memo-nest/",

  themeConfig: {
    nav: [
      { text: "Getting Started", link: "/getting-started/" },
      { text: "Architecture", link: "/architecture/" },
      { text: "API", link: "/api/" },
      { text: "Development", link: "/development/" },
      { text: "ADRs", link: "/adr/" },
    ],

    sidebar: [
      {
        text: "MemoNest",
        items: [
          { text: "Overview", link: "/" },
          { text: "Getting Started", link: "/getting-started/" },
          { text: "Architecture", link: "/architecture/" },
          { text: "API", link: "/api/" },
          { text: "Development", link: "/development/" },
          { text: "Architecture Decision Records", link: "/adr/" },
        ],
      },
    ],
  },
});