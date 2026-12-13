import { defineConfig } from 'vite';
// During `npm run dev`, API calls go to the local server (`npm start`, port 3000)
export default defineConfig({
  server: { proxy: { '/api': 'http://localhost:3000', '/actions.json': 'http://localhost:3000' } },
});
