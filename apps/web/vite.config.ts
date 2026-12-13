/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const appVersion = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version as string;
const git = (args: string) => { try { return execSync(`git ${args}`, { encoding: 'utf8' }).trim(); } catch { return ''; } };
const appBuild = git('rev-list --count HEAD') || '0';
const appCommit = git('rev-parse --short HEAD');

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __APP_BUILD__: JSON.stringify(appBuild),
    __APP_COMMIT__: JSON.stringify(appCommit)
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 600,
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'vendor', test: /node_modules/ }] } } }
  },
  test: { env: { TZ: 'America/Sao_Paulo' } }
});
