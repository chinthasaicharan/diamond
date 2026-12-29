import { defineConfig } from 'vite'

export default defineConfig({
  base: '/',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    target: 'es2020',
  },
  server: {
    host: true,          // listen on 0.0.0.0 so other machines can connect
    port: 3000,
    strictPort: true,
    allowedHosts: true,  // accept any Host header (hostname access on the LAN)
  },
  preview: {
    host: true,
    port: 3000,
    strictPort: true,
    allowedHosts: true,
  },
})
