/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { RefreshCw, ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AdminAccessPortal } from './components/AdminAccessPortal';
import { AuthPortal } from './components/AuthPortal';
import { BrandLogo } from './components/BrandLogo';
import { OrgDashboard } from './components/OrgDashboard';
import { PackagesView } from './components/PackagesView';
import { TopNav, type ActiveTab } from './components/TopNav';
import { VerifyPortal } from './components/VerifyPortal';
import { apiRequest, setAuthToken } from './lib/api';
import type { AuthUser, Organization, PackageTierId } from './types';

const ADMIN_PATH = '/admin-portal';
const ISSUER_PATH = '/issuer-portal';
const PACKAGES_PATH = '/packages';
const AUTH_PATH = '/auth';

function normalizePathname(): string {
  if (typeof window === 'undefined') return '/';
  const cleaned = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  return cleaned || '/';
}

function isOnAdminRoute(): boolean {
  return normalizePathname() === ADMIN_PATH;
}

function getInitialPublicTab(): ActiveTab {
  const path = normalizePathname();
  if (path === ISSUER_PATH) return 'issuer';
  if (path === PACKAGES_PATH) return 'packages';
  if (path === AUTH_PATH || path === '/login' || path === '/register') return 'auth';
  return 'verify';
}

function pathForTab(tab: ActiveTab): string {
  switch (tab) {
    case 'issuer':
      return ISSUER_PATH;
    case 'packages':
      return PACKAGES_PATH;
    case 'auth':
      return AUTH_PATH;
    default:
      return '/';
  }
}

export default function App() {
  const [adminRoute, setAdminRoute] = useState<boolean>(isOnAdminRoute);
  const [activeTab, setActiveTab] = useState<ActiveTab>(getInitialPublicTab);
  const [adminUser, setAdminUser] = useState<AuthUser | null>(null);
  const [orgUser, setOrgUser] = useState<AuthUser | null>(null);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [hydratingSession, setHydratingSession] = useState(true);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>(() =>
    typeof window !== 'undefined' && normalizePathname() === '/register' ? 'register' : 'login'
  );
  const [preselectedTier, setPreselectedTier] = useState<PackageTierId>('Growth 100');
  const [homeResetNonce, setHomeResetNonce] = useState(0);

  useEffect(() => {
    const onPopState = () => {
      const nextIsAdmin = isOnAdminRoute();
      setAdminRoute(nextIsAdmin);
      if (!nextIsAdmin) {
        setActiveTab(getInitialPublicTab());
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Rehydrate isolated portal HttpOnly cookie sessions independently across page refreshes
  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<{ user: AuthUser; organization: Organization | null }>(
        '/auth/me?portal=organization'
      )
        .then((res) => {
          if (!active) return;
          if (res.user.role !== 'System Administrator') {
            setOrgUser(res.user);
            setOrganization(res.organization);
          }
        })
        .catch(() => {
          // No active organization session cookie
        }),
      apiRequest<{ user: AuthUser; organization: Organization | null }>('/auth/me?portal=admin')
        .then((res) => {
          if (!active) return;
          if (res.user.role === 'System Administrator') {
            setAdminUser(res.user);
          }
        })
        .catch(() => {
          // No active admin session cookie
        }),
    ]).finally(() => {
      if (active) setHydratingSession(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const navigateToPublic = (tab: ActiveTab, sectionId?: string) => {
    const targetPath = pathForTab(tab);
    const currentPath = normalizePathname();
    const hasSearchParams =
      typeof window !== 'undefined' && Boolean(window.location.search);

    if (adminRoute || currentPath !== targetPath || (tab === 'verify' && !sectionId && hasSearchParams)) {
      window.history.pushState({}, '', targetPath);
      setAdminRoute(false);
    }
    setActiveTab(tab);
    if (tab === 'verify' && !sectionId) {
      setHomeResetNonce((prev) => prev + 1);
    }
    if (sectionId) {
      setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleAuthenticated = (payload: {
    token: string;
    user: AuthUser;
    organization: Organization | null;
  }) => {
    if (payload.user.role === 'System Administrator') {
      setAuthToken(payload.token, 'admin');
      setAdminUser(payload.user);
      if (!isOnAdminRoute()) {
        window.history.pushState({}, '', ADMIN_PATH);
        setAdminRoute(true);
      }
    } else {
      setAuthToken(payload.token, 'organization');
      setOrgUser(payload.user);
      setOrganization(payload.organization);
      window.history.pushState({}, '', ISSUER_PATH);
      setAdminRoute(false);
      setActiveTab('issuer');
    }
  };

  const handleSignOut = async (scope: 'admin' | 'organization') => {
    try {
      await apiRequest(`/auth/logout?portal=${scope}`, { method: 'POST' });
    } catch {
      // Clear state regardless of network outcome
    }
    setAuthToken(null, scope);
    if (scope === 'admin') {
      setAdminUser(null);
    } else {
      setOrgUser(null);
      setOrganization(null);
    }
    window.history.pushState({}, '', '/');
    setAdminRoute(false);
    setActiveTab('verify');
    setHomeResetNonce((prev) => prev + 1);
  };

  const handleSelectTierForRegistration = (tier: PackageTierId) => {
    setPreselectedTier(tier);
    setAuthInitialMode('register');
    navigateToPublic('auth');
  };

  // Dedicated unlisted Admin Portal route (/admin-portal)
  if (adminRoute) {
    if (hydratingSession) {
      return (
        <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 text-slate-600 gap-3">
          <RefreshCw className="h-6 w-6 animate-spin text-blue-700" />
          <p className="text-xs font-medium">Restoring administrator session...</p>
        </div>
      );
    }
    return (
      <AdminAccessPortal
        user={adminUser}
        onAuthenticated={handleAuthenticated}
        onSignOut={() => void handleSignOut('admin')}
        onReturnPublic={() => navigateToPublic('verify')}
      />
    );
  }

  const handleTopNav = (tab: ActiveTab) => {
    if (tab === 'auth') {
      setAuthInitialMode('login');
      navigateToPublic('auth');
      return;
    }
    if (tab === 'architecture') {
      navigateToPublic('verify', 'architecture-section');
      return;
    }
    if (tab === 'packages') {
      if (orgUser && activeTab === 'issuer') {
        navigateToPublic('packages');
      } else {
        navigateToPublic('verify', 'packages-section');
      }
      return;
    }
    navigateToPublic(tab);
  };

  const renderMainContent = () => {
    if (activeTab === 'verify' || activeTab === 'architecture') {
      return (
        <VerifyPortal
          currentOrg={organization}
          isOrgAdmin={orgUser?.role === 'Organization Administrator'}
          homeResetNonce={homeResetNonce}
          onOpenAuth={(mode = 'login') => {
            setAuthInitialMode(mode);
            navigateToPublic('auth');
          }}
          onSelectTierForRegistration={handleSelectTierForRegistration}
          onOrganizationUpdated={setOrganization}
        />
      );
    }

    if (activeTab === 'packages') {
      return (
        <PackagesView
          currentOrg={organization}
          isOrgAdmin={orgUser?.role === 'Organization Administrator'}
          onSelectTierForRegistration={handleSelectTierForRegistration}
          onOrganizationUpdated={setOrganization}
        />
      );
    }

    if (activeTab === 'auth') {
      return (
        <AuthPortal
          initialMode={authInitialMode}
          preselectedTier={preselectedTier}
          onAuthenticated={handleAuthenticated}
        />
      );
    }

    if (activeTab === 'issuer') {
      if (hydratingSession) {
        return (
          <div className="mx-auto max-w-2xl px-4 py-20 flex flex-col items-center justify-center gap-3 text-slate-600">
            <RefreshCw className="h-6 w-6 animate-spin text-blue-700" />
            <p className="text-xs font-medium">Restoring organization session...</p>
          </div>
        );
      }
      if (!orgUser) {
        return (
          <AuthPortal
            initialMode="login"
            preselectedTier={preselectedTier}
            onAuthenticated={handleAuthenticated}
          />
        );
      }
      if (orgUser.role === 'System Administrator') {
        return (
          <div className="mx-auto max-w-2xl px-4 py-16 text-center space-y-4">
            <ShieldAlert className="mx-auto h-10 w-10 text-blue-700" />
            <h1 className="text-xl font-bold text-slate-950">
              Organization Issuer Portal Unavailable for System Accounts
            </h1>
            <p className="text-sm text-slate-600">
              Sign in with an Organization Administrator or Certificate Operator account to access
              the issuer workspace.
            </p>
          </div>
        );
      }
      return (
        <OrgDashboard
          user={orgUser}
          organization={organization}
          onOrganizationUpdated={setOrganization}
          onOpenPackagesPage={() => navigateToPublic('packages')}
        />
      );
    }

    return null;
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopNav
        activeTab={activeTab}
        onNavigate={handleTopNav}
        user={orgUser}
        onSignOut={() => void handleSignOut('organization')}
      />

      <div className="flex-1">{renderMainContent()}</div>

      <footer className="no-print border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col lg:flex-row items-start lg:items-center justify-between gap-6 px-4 py-8 sm:px-6 lg:px-8 text-xs text-slate-500">
          <div className="space-y-1.5">
            <div className="flex items-center gap-3">
              <BrandLogo size="sm" />
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="font-medium text-slate-700">Credential Verification Platform</span>
            </div>
            <p className="text-slate-500">
              Verify academic and professional credentials through a centralized digital registry.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-8">
            <div className="flex flex-wrap items-center gap-5">
              <button
                type="button"
                onClick={() => navigateToPublic('verify', 'verify-section')}
                className="hover:text-slate-950 whitespace-nowrap"
              >
                Verify Credential
              </button>
              <button
                type="button"
                onClick={() => navigateToPublic('verify', 'architecture-section')}
                className="hover:text-slate-950 whitespace-nowrap"
              >
                How It Works
              </button>
              <button
                type="button"
                onClick={() => navigateToPublic('verify', 'packages-section')}
                className="hover:text-slate-950 whitespace-nowrap"
              >
                Packages
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthInitialMode('register');
                  navigateToPublic('auth');
                }}
                className="hover:text-slate-950 whitespace-nowrap"
              >
                Register Institution
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthInitialMode('login');
                  navigateToPublic('auth');
                }}
                className="hover:text-slate-950 whitespace-nowrap"
              >
                Issuer Sign In
              </button>
            </div>
            <span className="text-slate-400 whitespace-nowrap">
              © 2026 CertiShield. All rights reserved.
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
