import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { APP_NAVIGATION } from '@shared/constants'
import { ErrorBoundary } from '@/components/ui/ErrorBoundary'
import { ProtectedRoute } from '@/components/auth/ProtectedRoute'
import { AppShell } from '@/components/layout/AppShell'
import { AuthProvider } from '@/context/AuthContext'
import { DashboardProvider } from '@/context/DashboardContext'
import { DashboardPage } from '@/pages/DashboardPage'

const TasksPage = lazy(() =>
  import('@/pages/TasksPage').then((m) => ({ default: m.TasksPage })),
)
const SmartPlannerPage = lazy(() =>
  import('@/pages/SmartPlannerPage').then((m) => ({ default: m.SmartPlannerPage })),
)
const ModulePreviewPage = lazy(() =>
  import('@/pages/ModulePreviewPage').then((m) => ({ default: m.ModulePreviewPage })),
)
const LoginPage = lazy(() =>
  import('@/pages/LoginPage').then((m) => ({ default: m.LoginPage })),
)
const SignupPage = lazy(() =>
  import('@/pages/SignupPage').then((m) => ({ default: m.SignupPage })),
)
const AuthCallbackPage = lazy(() =>
  import('@/pages/AuthCallbackPage').then((m) => ({ default: m.AuthCallbackPage })),
)
const NotFoundPage = lazy(() =>
  import('@/pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })),
)

function RouteFallback() {
  return (
    <div className="auth-loading-screen" role="status" aria-live="polite">
      <Loader2
        size={22}
        className="auth-spinner"
        style={{ color: 'var(--accent-primary)' }}
        aria-hidden="true"
      />
      <span>Loading view…</span>
    </div>
  )
}

export function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <DashboardProvider>
          <BrowserRouter>
            <Suspense fallback={<RouteFallback />}>
              <Routes>
                {/* Public authentication routes */}
                <Route path="/login" element={<LoginPage />} />
                <Route path="/signup" element={<SignupPage />} />
                <Route path="/auth/callback" element={<AuthCallbackPage />} />

                {/* Protected Life OS application routes */}
                <Route
                  path="/*"
                  element={
                    <ProtectedRoute>
                      <AppShell>
                        <Suspense fallback={<RouteFallback />}>
                          <Routes>
                            <Route path="/" element={<DashboardPage />} />
                            <Route path="/tasks" element={<TasksPage />} />
                            <Route path="/planner" element={<SmartPlannerPage />} />
                            {APP_NAVIGATION.filter(
                              (item) =>
                                item.id !== 'dashboard' &&
                                item.id !== 'tasks' &&
                                item.id !== 'planner',
                            ).map((module) => (
                              <Route
                                key={module.id}
                                path={module.path}
                                element={<ModulePreviewPage module={module} />}
                              />
                            ))}
                            <Route path="*" element={<NotFoundPage />} />
                          </Routes>
                        </Suspense>
                      </AppShell>
                    </ProtectedRoute>
                  }
                />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </DashboardProvider>
      </AuthProvider>
    </ErrorBoundary>
  )
}

export default App
