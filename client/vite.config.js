import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Proxying /api and /socket.io to the Express server keeps everything on
// one origin (http://localhost:5173) during dev, which is what lets the
// httpOnly session cookie work without dealing with cross-site cookie
// rules. In production, put both behind the same reverse proxy/domain for
// the same reason (or switch to a cross-site cookie strategy deliberately).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": { target: "http://localhost:4000", changeOrigin: true },
      "/socket.io": { target: "http://localhost:4000", changeOrigin: true, ws: true },
    },
  },
});
