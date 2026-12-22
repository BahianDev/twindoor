import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** Social previews need full addresses. GitHub Actions says which repository it publishes. */
function siteAddress(): string {
  const [owner, name] = (process.env.GITHUB_REPOSITORY ?? '').split('/')
  return process.env.SITE_URL ?? (name ? `https://${owner.toLowerCase()}.github.io/${name}/` : './')
}

const socialPreview: Plugin = {
  name: 'social-preview',
  transformIndexHtml: (html) => html.replace('%SITE%', siteAddress()),
}

// https://vite.dev/config/
export default defineConfig({
  // Relative paths, so the build also works from a subfolder such as GitHub Pages.
  base: './',
  // The Stellar SDK is most of it, and loads only after the landing page.
  build: { chunkSizeWarningLimit: 800 },
  plugins: [react(), socialPreview],
})
