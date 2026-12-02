'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';

/**
 * Header back control for the dashboards. Uses browser history when there is
 * somewhere to return to (e.g. the seller came from the marketplace) and falls
 * back to the marketplace home on a fresh tab, so it is never a dead button.
 */
export function HeaderBack({
  fallbackHref = '/home',
  label = 'Go back',
  className = '',
}: {
  fallbackHref?: string;
  label?: string;
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [canGoBack, setCanGoBack] = useState(false);

  useEffect(() => {
    setCanGoBack(window.history.length > 1);
  }, [pathname]);

  if (canGoBack) {
    return (
      <button
        type="button"
        className={`header-back ${className}`.trim()}
        onClick={() => router.back()}
        aria-label={label}
        title={label}
      >
        <ArrowLeft size={18} aria-hidden />
      </button>
    );
  }

  return (
    <Link href={fallbackHref} className={`header-back ${className}`.trim()} aria-label={label} title={label}>
      <ArrowLeft size={18} aria-hidden />
    </Link>
  );
}
