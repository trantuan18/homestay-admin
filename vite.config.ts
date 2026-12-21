import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const apiUrl = env.VITE_API_URL || "http://localhost:3000";
  const productionApi = "https://homstay-server.onrender.com";
  if (process.env.VERCEL_ENV === "production" && apiUrl !== productionApi) {
    throw new Error("Vercel production must use the production API URL");
  }
  if (mode === "development" && apiUrl === productionApi) {
    throw new Error("Use a development API URL when running the local frontend");
  }

  return {
    plugins: [react()],
    server: {
      proxy: {
        "/api": {
          target: apiUrl,
          changeOrigin: true,
        },
      },
    },
  };
});
