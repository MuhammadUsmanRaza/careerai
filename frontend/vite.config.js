import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In development the React app runs on http://localhost:5173 and forwards every /api request to the
// Express API, so the browser sees one origin (the session cookie and CSRF token just work).
// In production `npm run build` writes frontend/dist, which Express serves itself.
const API_URL = process.env.API_URL || "http://127.0.0.1:5000";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { "/api": { target: API_URL, changeOrigin: false } },
  },
  build: { outDir: "dist", sourcemap: false, chunkSizeWarningLimit: 900 },
});
