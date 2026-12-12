import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'id.namustore.mobile',
  appName: 'Namu Store',
  webDir: 'dist',
  android: {
    // Aset web dilayani dari https://localhost oleh WebView.
    allowMixedContent: false,
  },
}

export default config
