import type { CapacitorConfig } from '@capacitor/cli';

// App Android: a mesma interface web, empacotada pelo Capacitor.
// A interface roda em https://localhost dentro do app e fala direto com o Supabase.
const config: CapacitorConfig = {
  appId: 'dev.rencaldas.alfredos',
  appName: 'Alfredos',
  webDir: 'dist',
  android: {
    // Sem conteúdo misto e sem depuração do WebView no APK de produção.
    allowMixedContent: false,
    webContentsDebuggingEnabled: false
  },
  plugins: {
    // A página usa viewport-fit=cover: o conteúdo vai até as bordas e o CSS respeita as barras.
    SystemBars: { initialViewportFitValueHint: 'cover' },
    SplashScreen: {
      launchAutoHide: false,
      backgroundColor: '#1b2636',
      showSpinner: false
    }
  }
};

export default config;
