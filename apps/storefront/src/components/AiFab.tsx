'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AiMark } from './AiMark';

/**
 * Floating AI launcher, mounted once in the root layout so it follows the
 * visitor across the whole marketplace.
 *
 * The back control lives in each dashboard's header, so the one floating action
 * is the assistant. It picks its destination from the seller hint cookie: a
 * signed-in seller lands in AI Studio, everyone else in the buyer assistant.
 * Hidden on the assistant pages themselves (so it never covers its own
 * composer), on sign-in screens, and where staff are sent instead of AI Studio.
 */
const HIDDEN_PREFIXES = [
  '/dashboard/ai',
  '/account/ai',
  '/dashboard/pos',
  '/dashboard/signin',
  '/account/signin',
  '/admin',
];

export function AiFab({ href, label = 'Ask Kwaravend AI' }: { href?: string; label?: string }) {
  const pathname = usePathname();
  const [isSeller, setIsSeller] = useState(false);

  // Non-httpOnly hint cookie set with the seller session; reading it after mount
  // keeps the server and client markup identical.
  useEffect(() => {
    setIsSeller(
      document.cookie.split('; ').some((c) => c === 'idev_seller_hint=1'),
    );
  }, []);

  if (HIDDEN_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return null;
  }

  const target = href ?? (isSeller ? '/dashboard/ai' : '/account/ai');

  return (
    <Link href={target} className="ai-fab" aria-label={label} title={label}>
      <AiMark size={30} className="ai-fab-mark" />
      <span className="ai-fab-label">AI</span>
    </Link>
  );
}
