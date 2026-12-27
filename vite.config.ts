import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cloudflare } from "@cloudflare/vite-plugin";
import { VitePWA } from "vite-plugin-pwa";
import { getWorkerAssetsDir } from "@cloudflare/build-output-utils";

export default defineConfig({
  plugins: [
    react(),
    cloudflare(),
    VitePWA({
      // The Cloudflare plugin moves client assets into cf's Build Output after
      // this plugin resolves, so ask the Build Output spec where they go.
      integration: {
        configureOptions(config, options) {
          options.outDir = getWorkerAssetsDir(config.root);
        },
      },
      injectRegister: false,
      registerType: "autoUpdate",
      manifest: {
        name: "Spoonworld",
        short_name: "Spoonworld",
        description: "A tiny world, by the spoonful.",
        start_url: "/",
        scope: "/",
        display: "standalone",
        background_color: "#f7f3e9",
        theme_color: "#f7f3e9",
        icons: [
          { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html}"],
      },
    }),
  ],
  build: {
    chunkSizeWarningLimit: 1600,
    rolldownOptions: {
      output: {
        codeSplitting: { groups: [{ name: "phaser", test: /[\\/]node_modules[\\/]phaser[\\/]/ }] },
      },
    },
  },
});
