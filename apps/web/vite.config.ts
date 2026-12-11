/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: false,
    // React + Supabase somam ~150 kB comprimidos; o aviso padrão de 500 kB não ajuda aqui.
    chunkSizeWarningLimit: 600,
    // Bibliotecas num arquivo à parte: mudam pouco, então ficam no cache entre versões do app.
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'vendor', test: /node_modules/ }] } } }
  },
  // Datas dos testes seguem o fuso do dono, qualquer que seja a máquina.
  test: { env: { TZ: 'America/Sao_Paulo' } }
});
