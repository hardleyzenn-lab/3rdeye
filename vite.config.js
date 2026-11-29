import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

const sourceDirectory = fileURLToPath(new URL("./src", import.meta.url));
const adminDirectory = fileURLToPath(new URL("./admin", import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, adminDirectory, "");
  const port = process.env.PORT || env.PORT || "3000";
  const productionBase = process.env.VITE_BASE_PATH || env.VITE_BASE_PATH || "/3rdeye/";

  return {
    base: mode === "production" ? productionBase : "/",
    plugins: [react()],
    resolve: {
      alias: {
        "@": sourceDirectory
      }
    },
    server: {
      proxy: {
        "/api": `http://localhost:${port}`,
        "/admin": `http://localhost:${port}`
      }
    }
  };
});
