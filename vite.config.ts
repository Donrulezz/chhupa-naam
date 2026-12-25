import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // Link previews need a full address for the picture. Amplify sets AMPLIFY_APP_URL in production only.
    { name: 'app-url', transformIndexHtml: (html) => html.replaceAll('%APP_URL%', process.env.AMPLIFY_APP_URL ?? '') },
  ],
  // Amplify sets both for every build of an app with a backend. Neither is a secret: the key only
  // identifies the app, and row level security decides what a caller may see.
  define: {
    'import.meta.env.AMPLIFY_BACKEND_URL': JSON.stringify(process.env.AMPLIFY_BACKEND_URL ?? ''),
    'import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY': JSON.stringify(process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? ''),
  },
})
