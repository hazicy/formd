import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "codemirror", test: /node_modules[\\/](@codemirror|@lezer)/ },
            {
              name: "markdown",
              test: /node_modules[\\/](react-markdown|remark-|rehype-|unified|mdast-|hast-|micromark|unist-)/,
            },
            { name: "yjs", test: /node_modules[\\/](yjs|lib0)/ },
            { name: "ui", test: /node_modules[\\/](lucide-react|@base-ui|@headless-tree)/ },
            { name: "react", test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
});
