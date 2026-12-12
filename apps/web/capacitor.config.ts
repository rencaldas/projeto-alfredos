import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'dev.rencaldas.alfredos',
  appName: 'Alfredos',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    webContentsDebuggingEnabled: false
  },
  plugins: {
    SystemBars: { initialViewportFitValueHint: 'cover' },
    SplashScreen: {
      launchAutoHide: false,
      backgroundColor: '#1b2636',
      showSpinner: false
    }
  }
};

export default config;
