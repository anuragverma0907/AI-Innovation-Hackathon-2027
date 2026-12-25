import { createServer } from "vite";
import react from "@vitejs/plugin-react";

const server = await createServer({
  configFile: false,
  plugins: [react()],
  root: process.cwd(),
  server: {
    host: "0.0.0.0",
    proxy: { "/api": "http://localhost:5000" }
  }
});

await server.listen();
server.printUrls();
