import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import path from "node:path"

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(__dirname, "frontend/src") } },
  build: {
    outDir: "static/assets",
    emptyOutDir: true,
    rollupOptions: {
      input: "frontend/src/main.tsx",
      output: { entryFileNames: "app.js", assetFileNames: "app.[ext]" },
    },
  },
})
