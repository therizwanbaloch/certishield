import { Check, ArrowRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import type { Organization, PackageTier, PackageTierId } from '../types';

interface PackagesViewProps {
  currentOrg: Organization | null;
  isOrgAdmin: boolean;
  onSelectTierForRegistration: (tier: PackageTierId) => void;
  onUpgradeOrgTier: (tier: PackageTierId) => Promise<void>;
}

export function PackagesView({
  currentOrg,
  isOrgAdmin,
  onSelectTierForRegistration,
  onUpgradeOrgTier,
}: PackagesViewProps) {
  const [packages, setPackages] = useState<PackageTier[]>([]);
  const [loading, setLoading] = useState(true);
  const [upgradingTier, setUpgradingTier] = useState<PackageTierId | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    apiRequest<{ packages: PackageTier[] }>('/packages')
      .then((res) => setPackages(res.packages))
      .finally(() => setLoading(false));
  }, []);

  const handleAction = async (tierId: PackageTierId) => {
    if (isOrgAdmin && currentOrg) {
      setUpgradingTier(tierId);
      setFeedback(null);
      try {
        await onUpgradeOrgTier(tierId);
        setFeedback({
          type: 'success',
          text: `Organization quota updated to ${tierId}. New capacity is active immediately.`,
        });
      } catch (err) {
        setFeedback({
          type: 'error',
          text: err instanceof Error ? err.message : 'Unable to switch package tier.',
        });
      } finally {
        setUpgradingTier(null);
      }
      return;
    }
    onSelectTierForRegistration(tierId);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-10">
      <div className="max-w-3xl">
        <p className="text-xs font-semibold tracking-wide text-blue-700">
          Subscription & Quota Tiers
        </p>
        <h1 className="mt-2 text-3xl sm:text-4xl font-bold tracking-tight text-slate-950 [text-wrap:balance]">
          Predictable credential capacity for every stage of issuance
        </h1>
        <p className="mt-3 text-base text-slate-600 leading-relaxed">
          All tiers include live QR verification, SHA-256 record fingerprinting, and append-only
          audit logs. Upgrade capacity or unlock batch CSV and partner API access at any time.
        </p>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-96 rounded-2xl border border-slate-200 bg-white animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
            {packages.map((tier) => {
              const isCurrent = currentOrg?.packageTier === tier.id;
              const isRecommended = tier.id === 'Growth 100';
              return (
                <div
                  key={tier.id}
                  className={`flex flex-col justify-between rounded-2xl border p-6 bg-white ${
                    isCurrent
                      ? 'border-blue-700 ring-1 ring-blue-700'
                      : isRecommended
                        ? 'border-slate-300'
                        : 'border-slate-200'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-lg font-bold text-slate-950">{tier.name}</h2>
                      {isCurrent ? (
                        <span className="text-xs font-semibold text-blue-700">Active Plan</span>
                      ) : isRecommended ? (
                        <span className="text-xs font-semibold text-slate-600">Most Popular</span>
                      ) : null}
                    </div>
                    <p className="mt-1.5 text-xs text-slate-600 min-h-[32px]">
                      {tier.targetAudience}
                    </p>

                    <div className="mt-5 pb-5 border-b border-slate-100">
                      <p className="text-2xl font-bold text-slate-950 tabular-nums">
                        {tier.priceLabel}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 tabular-nums">
                        {tier.quota.toLocaleString()} certificates capacity
                      </p>
                    </div>

                    <ul className="mt-5 space-y-2.5 text-xs text-slate-700">
                      {tier.highlights.map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <Check className="mt-0.5 h-3.5 w-3.5 text-blue-700 shrink-0" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    disabled={isCurrent || upgradingTier === tier.id}
                    onClick={() => void handleAction(tier.id)}
                    className={`mt-7 inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      isCurrent
                        ? 'border border-slate-200 bg-slate-100 text-slate-500 cursor-default'
                        : isRecommended || isOrgAdmin
                          ? 'bg-blue-700 text-white hover:bg-blue-800'
                          : 'border border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
                    }`}
                  >
                    <span>
                      {isCurrent
                        ? 'Current Organization Plan'
                        : upgradingTier === tier.id
                          ? 'Updating...'
                          : isOrgAdmin
                            ? `Switch to ${tier.name}`
                            : `Start with ${tier.name}`}
                    </span>
                    {!isCurrent && <ArrowRight className="h-3.5 w-3.5" />}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Concrete Limits Comparison Matrix */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-6 py-4">
              <h2 className="text-base font-bold text-slate-950">
                Tier Limits & Entitlement Matrix
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-6 py-3.5">Capability</th>
                    {packages.map((p) => (
                      <th key={p.id} className="px-6 py-3.5 tabular-nums">
                        {p.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                  <tr>
                    <td className="px-6 py-3.5 font-medium text-slate-900">Certificate Quota</td>
                    {packages.map((p) => (
                      <td key={p.id} className="px-6 py-3.5 font-mono tabular-nums">
                        {p.quota.toLocaleString()} records
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-6 py-3.5 font-medium text-slate-900">Operator Seats</td>
                    {packages.map((p) => (
                      <td key={p.id} className="px-6 py-3.5 tabular-nums">
                        {p.maxOperators === null ? 'Unlimited' : `${p.maxOperators} seats`}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-6 py-3.5 font-medium text-slate-900">Batch CSV Issuance</td>
                    {packages.map((p) => (
                      <td key={p.id} className="px-6 py-3.5">
                        {p.batchCsv ? 'Up to 250 rows / batch' : 'Single issuance only'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-6 py-3.5 font-medium text-slate-900">Partner REST API Key</td>
                    {packages.map((p) => (
                      <td key={p.id} className="px-6 py-3.5">
                        {p.partnerApi ? 'Included' : 'Not included'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-6 py-3.5 font-medium text-slate-900">Support SLA</td>
                    {packages.map((p) => (
                      <td key={p.id} className="px-6 py-3.5">
                        {p.supportLevel}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
