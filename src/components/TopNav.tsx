import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import type { AuthUser } from '../types';
import { BrandLogo } from './BrandLogo';

export type ActiveTab = 'verify' | 'architecture' | 'packages' | 'issuer' | 'auth';

interface TopNavProps {
  activeTab: ActiveTab;
  onNavigate: (tab: ActiveTab) => void;
  user: AuthUser | null;
  onSignOut: () => void;
}

export function TopNav({ activeTab, onNavigate, user, onSignOut }: TopNavProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: Array<{ id: ActiveTab; label: string }> = [
    { id: 'verify', label: 'Verify' },
    { id: 'architecture', label: 'How It Works' },
    { id: 'packages', label: 'Packages' },
    { id: 'issuer', label: 'Issuer Portal' },
  ];

  const handleNav = (tab: ActiveTab) => {
    setMobileOpen(false);
    onNavigate(tab);
  };

  return (
    <header className="no-print sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6 lg:px-8">
        {/* Zone 1: Brand Mark + Wordmark */}
        <button
          type="button"
          onClick={() => handleNav('verify')}
          aria-label="CertiShield homepage"
          className="cursor-pointer rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        >
          <BrandLogo />
        </button>

        {/* Zone 2: 4 Single-line Public Navigation Links */}
        <nav className="hidden md:flex items-center gap-8" aria-label="Primary Navigation">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 pb-0.5 border-b-2 ${
                  active
                    ? 'border-blue-700 text-slate-950'
                    : 'border-transparent text-slate-600 hover:text-slate-950'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="hidden md:flex items-center gap-3 shrink-0">
          {user ? (
            <button
              type="button"
              onClick={onSignOut}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Sign Out
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleNav('auth')}
              className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
          className="md:hidden rounded-lg p-2 text-slate-700 hover:bg-slate-100"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-3 md:hidden">
          <div className="flex flex-col gap-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`rounded-lg px-3 py-2.5 text-left text-sm font-medium ${
                  activeTab === item.id
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {item.label}
              </button>
            ))}
            <div className="mt-2 pt-2 border-t border-slate-100">
              {user ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onSignOut();
                  }}
                  className="w-full rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-800"
                >
                  Sign Out ({user.email})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleNav('auth')}
                  className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white"
                >
                  Issuer Sign In / Register
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
