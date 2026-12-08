import { ArrowRight, Check, Globe, ShieldCheck, Smartphone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import type {
  Organization,
  PackageTier,
  PackageTierId,
  PublicPaymentMethodsResponse,
} from '../types';
import { CheckoutModal } from './CheckoutModal';

interface PackagesViewProps {
  currentOrg: Organization | null;
  isOrgAdmin: boolean;
  onSelectTierForRegistration: (tier: PackageTierId) => void;
  onOrganizationUpdated: (org: Organization) => void;
}

export function PackagesView({
  currentOrg,
  isOrgAdmin,
  onSelectTierForRegistration,
  onOrganizationUpdated,
}: PackagesViewProps) {
  const [packages, setPackages] = useState<PackageTier[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PublicPaymentMethodsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkoutTier, setCheckoutTier] = useState<PackageTierId | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    Promise.all([
      apiRequest<{ packages: PackageTier[] }>('/packages'),
      apiRequest<PublicPaymentMethodsResponse>('/payments/methods').catch(() => null),
    ])
      .then(([pkgRes, payRes]) => {
        setPackages(pkgRes.packages);
        if (payRes) setPaymentMethods(payRes);
      })
      .finally(() => setLoading(false));
  }, []);

  const handleAction = (tier: PackageTier) => {
    setFeedback(null);
    if (isOrgAdmin && currentOrg) {
      if (tier.priceMonthly <= 0) {
        return;
      }
      setCheckoutTier(tier.id);
      return;
    }
    onSelectTierForRegistration(tier.id);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-10">
      <div className="max-w-3xl">
        <p className="text-xs font-semibold tracking-wide text-blue-700">
          Packages &amp; Pricing
        </p>
        <h1 className="mt-2 text-3xl sm:text-4xl font-bold tracking-tight text-slate-950 [text-wrap:balance]">
          Plans Designed for Every Institution
        </h1>
        <p className="mt-3 text-base text-slate-600 leading-relaxed">
          Choose a package based on your institution&apos;s certificate issuance requirements.
          Start with 20 free certificate credits and upgrade whenever you need additional capacity.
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
              const isCurrent =
                currentOrg?.packageTier === tier.id ||
                (tier.isUnlimited && Boolean(currentOrg?.isUnlimited));
              const isRecommended = tier.id === 'Growth 100';
              const isFreeTrial = tier.priceMonthly <= 0;
              const disabledForSignedInOrg = Boolean(isOrgAdmin && currentOrg && isFreeTrial);

              let buttonLabel =
                tier.priceMonthly <= 0
                  ? 'Start Free'
                  : tier.isUnlimited
                    ? 'Choose Enterprise'
                    : `Choose ${tier.name}`;
              if (isOrgAdmin && currentOrg) {
                if (isFreeTrial) {
                  buttonLabel = isCurrent ? 'Free Trial Active' : 'Starter Trial Used';
                } else if (tier.isUnlimited && currentOrg.isUnlimited) {
                  buttonLabel = 'Renew / Extend Unlimited';
                } else if (isCurrent) {
                  buttonLabel = `Buy +${tier.quota} Credits`;
                } else if (tier.isUnlimited) {
                  buttonLabel = 'Upgrade to Unlimited';
                } else {
                  buttonLabel = `Buy ${tier.name} ($${tier.priceMonthly})`;
                }
              }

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
                        <span className="text-xs font-semibold text-blue-700">Current Tier</span>
                      ) : isRecommended ? (
                        <span className="text-xs font-semibold text-slate-600">Most Popular</span>
                      ) : tier.isUnlimited ? (
                        <span className="text-xs font-semibold text-emerald-700">Unlimited</span>
                      ) : null}
                    </div>
                    <p className="mt-1.5 text-xs text-slate-600 min-h-[32px]">
                      {tier.targetAudience}
                    </p>

                    <div className="mt-5 pb-5 border-b border-slate-100">
                      <p className="text-2xl font-bold text-slate-950 tabular-nums">
                        {tier.priceMonthly > 0 ? `$${tier.priceMonthly} USD` : 'Free'}
                      </p>
                      {tier.pricePkr > 0 && (
                        <p className="mt-1 text-xs text-slate-500 tabular-nums">
                          PKR {tier.pricePkr.toLocaleString()}
                        </p>
                      )}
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
                    disabled={disabledForSignedInOrg}
                    onClick={() => handleAction(tier)}
                    className={`mt-7 inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      disabledForSignedInOrg
                        ? 'border border-slate-200 bg-slate-100 text-slate-500 cursor-default'
                        : isRecommended || (isOrgAdmin && currentOrg)
                          ? 'bg-blue-700 text-white hover:bg-blue-800'
                          : 'border border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
                    }`}
                  >
                    <span>{buttonLabel}</span>
                    {!disabledForSignedInOrg && <ArrowRight className="h-3.5 w-3.5" />}
                  </button>
                </div>
              );
            })}
          </div>

          {!isOrgAdmin && (
            <p className="text-xs text-slate-500">
              <strong className="font-semibold text-slate-700">Note:</strong> All newly registered
              institutions start with the free Starter 20 plan after approval. Paid packages can be
              purchased later through the Issuer Billing section.
            </p>
          )}

          {/* Package Comparison Matrix */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-6 py-4">
              <p className="text-xs font-semibold tracking-wide text-blue-700">
                Package Comparison
              </p>
              <h2 className="mt-0.5 text-base font-bold text-slate-950">
                Compare Package Features
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-6 py-3.5">Feature</th>
                    {packages.map((p) => (
                      <th key={p.id} className="px-6 py-3.5 tabular-nums">
                        {p.isUnlimited ? 'Enterprise' : p.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                  <tr>
                    <td className="px-6 py-3.5 font-medium text-slate-900">
                      Certificate Credits
                    </td>
                    {packages.map((p) => (
                      <td key={p.id} className="px-6 py-3.5 font-mono tabular-nums">
                        {p.isUnlimited ? 'Unlimited' : p.quota.toLocaleString()}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-6 py-3.5 font-medium text-slate-900">Operator Seats</td>
                    {packages.map((p) => (
                      <td key={p.id} className="px-6 py-3.5 tabular-nums">
                        {p.maxOperators === null ? 'Unlimited' : p.maxOperators}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-6 py-3.5 font-medium text-slate-900">Batch CSV Issuance</td>
                    {packages.map((p) => (
                      <td key={p.id} className="px-6 py-3.5">
                        {p.batchCsv ? 'Yes' : 'No'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-6 py-3.5 font-medium text-slate-900">Maximum Batch Size</td>
                    {packages.map((p) => (
                      <td key={p.id} className="px-6 py-3.5 tabular-nums">
                        {p.batchCsv ? '250' : '—'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-6 py-3.5 font-medium text-slate-900">Partner REST API</td>
                    {packages.map((p) => (
                      <td key={p.id} className="px-6 py-3.5">
                        {p.partnerApi ? 'Yes' : 'No'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-6 py-3.5 font-medium text-slate-900">Support</td>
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

          {/* Supported Payment Channels Summary (No Private QR or Contact Details Exposed Publicly) */}
          {paymentMethods && (paymentMethods.paddleEnabled || paymentMethods.localTransfersEnabled) && (
            <div className="border-t border-slate-200 pt-10 space-y-6">
              <div>
                <p className="text-xs font-semibold tracking-wide text-blue-700">
                  Payment Methods
                </p>
                <h2 className="mt-1 text-lg font-bold text-slate-950">
                  Secure &amp; Convenient Payments
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  Purchase additional certificate credits through the available payment methods in
                  your authenticated Issuer Billing section.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {paymentMethods.paddleEnabled && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-5 space-y-2">
                    <div className="flex items-center gap-2 text-slate-950">
                      <Globe className="h-4 w-4 text-blue-700 shrink-0" />
                      <h3 className="text-sm font-bold">International Payments</h3>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Pay using supported international payment methods through Paddle, including
                      Visa, Mastercard, PayPal, Apple Pay, and Google Pay, where available.
                    </p>
                  </div>
                )}

                {paymentMethods.localTransfersEnabled && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-5 space-y-2">
                    <div className="flex items-center gap-2 text-slate-950">
                      <Smartphone className="h-4 w-4 text-blue-700 shrink-0" />
                      <h3 className="text-sm font-bold">Local Payments</h3>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {paymentMethods.localProviderLabels.length > 0
                        ? `Pay through supported local wallet and bank transfer options, including ${paymentMethods.localProviderLabels.join(', ')}. `
                        : 'Pay through supported local wallet and bank transfer options. '}
                      Additional payment methods may be requested through the billing system.
                    </p>
                    <p className="inline-flex items-center gap-1.5 pt-1 text-[11px] font-semibold text-slate-700">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                      <span>Payment account details and QR codes are available after institution sign-in.</span>
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {checkoutTier && currentOrg && (
        <CheckoutModal
          initialTierId={checkoutTier}
          packages={packages}
          organization={currentOrg}
          onClose={() => setCheckoutTier(null)}
          onOrganizationUpdated={(updated) => {
            onOrganizationUpdated(updated);
            setFeedback({
              type: 'success',
              text: updated.isUnlimited
                ? `${updated.name} now has Enterprise Unlimited credits active.`
                : `${updated.name} credits updated (${Math.max(
                    0,
                    updated.certificateQuota - updated.certificatesUsed
                  ).toLocaleString()} remaining).`,
            });
          }}
          onOrderSubmitted={(order) => {
            if (order.status === 'Pending Verification') {
              setFeedback({
                type: 'success',
                text: `Payment ${order.orderRef} submitted for admin verification. Credits will activate once verified.`,
              });
            }
          }}
        />
      )}
    </div>
  );
}
