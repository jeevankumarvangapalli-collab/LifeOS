import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import {
  buildFrontendSecurityHeaders,
  extractOrigin,
  toWebSocketOrigin,
} from './securityHeaders.ts'

function collectConnectOrigins(env: Record<string, string>): string[] {
  const origins: string[] = []
  const apiOrigin = extractOrigin(env.VITE_API_BASE_URL)
  if (apiOrigin) {
    origins.push(apiOrigin)
  }
  const supabaseOrigin = extractOrigin(env.VITE_SUPABASE_URL)
  if (supabaseOrigin && !supabaseOrigin.endsWith('.supabase.co')) {
    origins.push(supabaseOrigin)
    const wsOrigin = toWebSocketOrigin(supabaseOrigin)
    if (wsOrigin) {
      origins.push(wsOrigin)
    }
  }
  return origins
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, '')
  const extraConnectOrigins = collectConnectOrigins(env)

  return {
    plugins: [react()],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, 'src'),
        '@shared': path.resolve(import.meta.dirname, '../../shared'),
      },
    },
    server: {
      port: 5173,
      headers: buildFrontendSecurityHeaders({
        isDev: true,
        isHttpsProduction: false,
        extraConnectOrigins,
      }),
      fs: {
        allow: [
          path.resolve(import.meta.dirname, '.'),
          path.resolve(import.meta.dirname, '../../shared'),
        ],
      },
    },
    preview: {
      headers: buildFrontendSecurityHeaders({
        isDev: false,
        isHttpsProduction: false,
        extraConnectOrigins,
      }),
    },
  }
})
