'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Sparkles } from 'lucide-react';

/**
 * Floating AI launcher for the seller studio and the buyer account.
 *
 * It replaces the old floating "back to marketplace" pill: the back control
 * now lives in each dashboard's header where it is easier to reach, and the
 * one floating action is the assistant both sellers and buyers actually use.
 * Hidden on the assistant page itself so it never covers its own composer.
 */
export function AiFab({ href, label = 'Ask AI' }: { href: string; label?: string }) {
  const pathname = usePathname();
  if (pathname === href) return null;

  return (
    <Link href={href} className="ai-fab" aria-label={label} title={label}>
      <Sparkles size={21} aria-hidden />
      <span className="ai-fab-label">AI</span>
    </Link>
  );
}
