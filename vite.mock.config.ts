/**
 * Dev server for the isolated test stand: the real app against an in-memory
 * Supabase stand-in with synthetic data. `npm run dev:mock` → http://localhost:5199
 */
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { mockSupabase, MOCK_PREFIX } from './e2e/mock/mockSupabasePlugin'

const PORT = 5199

export default defineConfig({
  // No .env file is read, so real project keys can never reach this stand.
  envDir: path.resolve(__dirname, './e2e/mock'),
  define: {
    global: 'globalThis',
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(`http://localhost:${PORT}${MOCK_PREFIX}`),
    'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify('mock-anon-key'),
  },
  plugins: [mockSupabase(), react()],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
    dedupe: ['react', 'react-dom', 'react/jsx-runtime'],
  },
  cacheDir: path.resolve(__dirname, './node_modules/.vite-mock'),
  server: { port: PORT, strictPort: true },
})
