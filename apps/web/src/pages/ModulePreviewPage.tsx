import { Link } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, Layers, ShieldCheck } from 'lucide-react'
import type { ModuleRoadmapInfo } from '@shared/types'
import { APP_INFO, DEVELOPMENT_PHASES, SMART_PLANNER_RULES } from '@shared/constants'
import { Card, CardHeader } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { AppIcon } from '@/components/ui/Icon'
import { useAuth } from '@/context/AuthContext'
import { WEB_ENV } from '@/config/env'

interface ModulePreviewPageProps {
  module: ModuleRoadmapInfo
}

export function ModulePreviewPage({ module }: ModulePreviewPageProps) {
  const { user, profile, profileError, isConfigured } = useAuth()
  return (
    <div className="roadmap-shell">
      <Card accent className="hero-card">
        <div className="hero-copy">
          <div className="hero-eyebrow">
            <Badge tone="primary">{module.phaseLabel}</Badge>
            <Badge tone="amber">Not implemented in Phase 1</Badge>
          </div>
          <h1 className="hero-title" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span
              className="card-icon-badge"
              style={{ width: 40, height: 40, borderRadius: 12 }}
            >
              <AppIcon name={module.iconName} size={20} />
            </span>
            {module.label}
          </h1>
          <p className="hero-subtitle">{module.summary}</p>
          <div className="hero-actions">
            <Link to="/" className="btn btn-primary btn-sm">
              <ArrowLeft size={14} aria-hidden="true" />
              Back to Dashboard
            </Link>
          </div>
        </div>
      </Card>

      <div className="roadmap-grid">
        <Card>
          <CardHeader
            title="Planned Capabilities"
            subtitle={`Scheduled for ${module.phaseLabel}`}
            icon={<Layers size={16} />}
          />
          <ul className="feature-checklist">
            {module.plannedFeatures.map((feature) => (
              <li key={feature}>
                <CheckCircle2
                  size={16}
                  style={{ color: 'var(--accent-emerald)', flexShrink: 0, marginTop: 2 }}
                  aria-hidden="true"
                />
                <span>{feature}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardHeader
            title="Architecture Note"
            subtitle="Why this view is intentionally honest"
            icon={<ShieldCheck size={16} />}
          />
          <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            {module.architectureNote}
          </p>

          {module.id === 'planner' ? (
            <div style={{ marginTop: 14 }}>
              <div className="nav-section-label" style={{ padding: '0 0 8px' }}>
                Smart Planner Rules
              </div>
              <ul className="feature-checklist">
                {SMART_PLANNER_RULES.map((rule) => (
                  <li key={rule}>
                    <span className="legend-dot" style={{ backgroundColor: '#7c8cff', marginTop: 7 }} aria-hidden="true" />
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Card>
      </div>

      {module.id === 'settings' ? (
        <>
          <Card>
            <CardHeader
              title="About Life OS"
              subtitle={APP_INFO.fullName}
            />
            <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              {APP_INFO.tagline}
            </p>
            <div className="config-table" style={{ marginTop: 14 }}>
              <div className="config-row">
                <span className="config-key">Developer</span>
                <span className="config-val">{APP_INFO.credit}</span>
              </div>
              <div className="config-row">
                <span className="config-key">Current milestone</span>
                <span className="config-val">{APP_INFO.currentPhaseLabel}</span>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Phase 1 Runtime Configuration"
              subtitle="Live values read from environment configuration"
            />
            <div className="config-table">
              <div className="config-row">
                <span className="config-key">Environment mode</span>
                <span className="config-val">{WEB_ENV.appEnv}</span>
              </div>
              <div className="config-row">
                <span className="config-key">
                  FastAPI backend URL (<code>VITE_API_BASE_URL</code>)
                </span>
                <span className="config-val">
                  {WEB_ENV.isApiConfigured ? WEB_ENV.apiBaseUrl : 'Not configured (Phase 3)'}
                </span>
              </div>
              <div className="config-row">
                <span className="config-key">Supabase Auth client</span>
                <span className="config-val">
                  {isConfigured ? 'Configured (public key)' : 'Not configured (.env.local)'}
                </span>
              </div>
              <div className="config-row">
                <span className="config-key">Authenticated session</span>
                <span className="config-val">
                  {user ? `Signed in (${user.email ?? 'user'})` : 'Not signed in'}
                </span>
              </div>
              <div className="config-row">
                <span className="config-key">Profile RPC (<code>public.ensure_profile</code>)</span>
                <span className="config-val">
                  {profile
                    ? `Initialized (${profile.display_name})`
                    : profileError
                      ? 'Error — verify migration 001'
                      : 'Pending'}
                </span>
              </div>
              <div className="config-row">
                <span className="config-key">Google OAuth provider</span>
                <span className="config-val">Requires Supabase provider setup</span>
              </div>
              <div className="config-row">
                <span className="config-key">Android app (React Native + Expo APK)</span>
                <span className="config-val">Not started (Phase 2 &amp; Phase 8)</span>
              </div>
            </div>
          </Card>
        </>
      ) : null}

      <Card>
        <CardHeader
          title="Life OS Delivery Roadmap"
          subtitle="Incremental phased implementation"
        />
        <div className="config-table">
          {DEVELOPMENT_PHASES.map((phase) => (
            <div key={phase.number} className="config-row">
              <span className="config-key">
                <strong style={{ color: 'var(--text-primary)', marginRight: 8 }}>
                  Phase {phase.number}:
                </strong>
                {phase.title}
              </span>
              <Badge tone={phase.status === 'active' ? 'emerald' : 'neutral'}>
                {phase.status === 'active' ? 'Active' : 'Planned'}
              </Badge>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
