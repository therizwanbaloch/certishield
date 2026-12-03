import { ShieldCheck } from 'lucide-react';
import { useState } from 'react';

export const BRAND_LOGO_URL =
  '/assets/aistudio/WhatsApp_Image_2026-12-02_at_9.33.20_PM_bd04e3dc.jpeg';

interface BrandLogoProps {
  customLogoUrl?: string;
  size?: 'sm' | 'md';
  showWordmark?: boolean;
}

export function BrandLogo({
  customLogoUrl,
  size = 'md',
  showWordmark = true,
}: BrandLogoProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const logoSrc = customLogoUrl || BRAND_LOGO_URL;
  const imgSize = size === 'sm' ? 'h-6 w-6' : 'h-8 w-8';
  const textSize = size === 'sm' ? 'text-base' : 'text-lg';

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      {!imgFailed ? (
        <img
          src={logoSrc}
          alt="CertiShield emblem"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={`${imgSize} rounded-lg bg-white object-contain shrink-0`}
        />
      ) : (
        <span
          className={`${imgSize} inline-flex items-center justify-center rounded-lg bg-blue-700 text-white shrink-0`}
          aria-hidden="true"
        >
          <ShieldCheck className="h-4 w-4" />
        </span>
      )}
      {showWordmark && (
        <span className={`font-display ${textSize} font-bold tracking-tight text-slate-950`}>
          CertiShield
        </span>
      )}
    </span>
  );
}
