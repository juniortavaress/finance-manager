import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Local a API e' chamada pelo mesmo endereco do site, como na Vercel (vercel.json).
  server: {
    proxy: {
      '/api': 'http://localhost:5000',
    },
  },
})
