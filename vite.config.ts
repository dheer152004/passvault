import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: true, // allow external access
    port: parseInt(process.env.PORT || "3000", 10),
    allowedHosts: [
      "passvault-wii6.onrender.com",
      ...(process.env.VITE_HOST ? [process.env.VITE_HOST] : []),
    ],
  },
  preview: {
    host: true,
    port: parseInt(process.env.PORT || "3000", 10),
    allowedHosts: [
      "passvault-wii6.onrender.com",
      ...(process.env.VITE_HOST ? [process.env.VITE_HOST] : []),
    ],
  },
  plugins: [
    react(),
    mode === "development" && componentTagger()
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));