import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          "vendor-react": ["react", "react-dom"],
          "vendor-icons": ["lucide-react"],
          "film-catalog": ["./src/data/films.json", "./src/data/gears.json"],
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
