/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ShieldAlert } from 'lucide-react';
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

function isOnAdminRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.pathname.replace(/\/+$/, '').toLowerCase() === ADMIN_PATH;
}

export default function App() {
  const [adminRoute, setAdminRoute] = useState<boolean>(isOnAdminRoute);
  const [activeTab, setActiveTab] = useState<ActiveTab>('verify');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('login');
  const [preselectedTier, setPreselectedTier] = useState<PackageTierId>('Growth 100');

  useEffect(() => {
    const onPopState = () => {
      setAdminRoute(isOnAdminRoute());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateToPublic = (tab: ActiveTab, sectionId?: string) => {
    if (adminRoute) {
      window.history.pushState({}, '', '/');
      setAdminRoute(false);
    }
    setActiveTab(tab);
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
    setAuthToken(payload.token);
    setUser(payload.user);
    setOrganization(payload.organization);
    if (payload.user.role === 'System Administrator') {
      if (!isOnAdminRoute()) {
        window.history.pushState({}, '', ADMIN_PATH);
        setAdminRoute(true);
      }
    } else {
      if (isOnAdminRoute()) {
        window.history.pushState({}, '', '/');
        setAdminRoute(false);
      }
      setActiveTab('issuer');
    }
  };

  const handleSignOut = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // Clear in-memory token regardless of network outcome
    }
    setAuthToken(null);
    setUser(null);
    setOrganization(null);
    if (adminRoute) {
      window.history.pushState({}, '', '/');
      setAdminRoute(false);
    }
    setActiveTab('verify');
  };

  const handleSelectTierForRegistration = (tier: PackageTierId) => {
    setPreselectedTier(tier);
    setAuthInitialMode('register');
    navigateToPublic('auth');
  };

  const handleUpgradeOrgTier = async (tierId: PackageTierId) => {
    const res = await apiRequest<{ organization: Organization }>('/org/subscription', {
      method: 'POST',
      body: { packageTier: tierId },
    });
    setOrganization(res.organization);
  };

  // Dedicated unlisted Admin Portal route (/admin-portal)
  if (adminRoute) {
    return (
      <AdminAccessPortal
        user={user}
        onAuthenticated={handleAuthenticated}
        onSignOut={() => void handleSignOut()}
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
      if (user && activeTab === 'issuer') {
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
          isOrgAdmin={user?.role === 'Organization Administrator'}
          onOpenAuth={(mode = 'login') => {
            setAuthInitialMode(mode);
            navigateToPublic('auth');
          }}
          onSelectTierForRegistration={handleSelectTierForRegistration}
          onUpgradeOrgTier={handleUpgradeOrgTier}
        />
      );
    }

    if (activeTab === 'packages') {
      return (
        <PackagesView
          currentOrg={organization}
          isOrgAdmin={user?.role === 'Organization Administrator'}
          onSelectTierForRegistration={handleSelectTierForRegistration}
          onUpgradeOrgTier={handleUpgradeOrgTier}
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
      if (!user) {
        return (
          <AuthPortal
            initialMode="login"
            preselectedTier={preselectedTier}
            onAuthenticated={handleAuthenticated}
          />
        );
      }
      if (user.role === 'System Administrator') {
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
          user={user}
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
        user={user}
        onSignOut={() => void handleSignOut()}
      />

      <div className="flex-1">{renderMainContent()}</div>

      <footer className="no-print border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-4 px-4 py-6 sm:px-6 lg:px-8 text-xs text-slate-500">
          <div className="flex items-center gap-3">
            <BrandLogo />
            <span className="text-slate-300" aria-hidden="true">
              |
            </span>
            <span>Institutional Credential Verification Platform</span>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <button
              type="button"
              onClick={() => navigateToPublic('verify', 'verify-section')}
              className="hover:text-slate-900"
            >
              Verify Credential
            </button>
            <button
              type="button"
              onClick={() => navigateToPublic('verify', 'architecture-section')}
              className="hover:text-slate-900"
            >
              Trust Architecture
            </button>
            <button
              type="button"
              onClick={() => navigateToPublic('verify', 'packages-section')}
              className="hover:text-slate-900"
            >
              Quota Packages
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthInitialMode('register');
                navigateToPublic('auth');
              }}
              className="hover:text-slate-900"
            >
              Register Organization
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
