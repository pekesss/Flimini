import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules")) {
            if (id.includes("lucide-react")) return "vendor-icons";
            if (id.includes("react") || id.includes("scheduler")) return "vendor-react";
            return "vendor";
          }
          if (id.includes("/src/data/films.json") || id.includes("/src/data/gears.json")) {
            return "film-catalog";
          }
        },
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 15173,
    strictPort: true,
    watch: {
      ignored: ["**/core/**"],
    },
  },
});
