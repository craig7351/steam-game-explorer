import {defineConfig} from "vite";

export default defineConfig({
  server: {
    host: "127.0.0.1",
    proxy: {
      "/api": "http://127.0.0.1:18865",
      "/cache": "http://127.0.0.1:18865",
    },
    fs: {allow: ["."]},
  },
});
