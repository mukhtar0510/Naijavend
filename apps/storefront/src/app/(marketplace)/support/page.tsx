import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertTriangle, Bug, LifeBuoy, Mail, MessageCircle, ShieldCheck, ThumbsDown } from 'lucide-react';

import { BRAND } from '@idevtenancy/shared';
import { ScrollProgress } from '@/components/brand/Motion';
import { ComplaintsForm } from '@/components/brand/ComplaintsForm';

export const metadata: Metadata = {
  title: 'Complaints & support',
  description:
    'Report a problem, dispute an order, or flag a bug on Kwaravend. Buyers and sellers can tell us what went wrong — every report reaches the Kwaravend team.',
  alternates: { canonical: '/support' },
};

const WHAT = [
  { icon: ThumbsDown, title: 'A complaint', body: 'A product or seller did not meet what was promised.' },
  { icon: AlertTriangle, title: 'A dispute', body: 'An order or payment went wrong and needs a decision.' },
  { icon: Bug, title: 'A bug', body: 'Something on Kwaravend is broken or behaving oddly.' },
];

export default function SupportPage() {
  return (
    <main className="brand">
      <ScrollProgress />

      {/* ------------------------------- Hero ------------------------------- */}
      <section className="brand-hero">
        <div className="brand-hero-grid" aria-hidden />
        <div className="relative mx-auto w-full max-w-6xl px-5 pb-10 pt-14 sm:px-7 lg:pb-12">
          <div className="flex flex-wrap items-center gap-3">
            <span className="brand-eyebrow">
              <span className="brand-eyebrow-dot" aria-hidden>
                <LifeBuoy size={11} />
              </span>
              Support
            </span>
            <Link href="/faq" className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold no-underline">
              Or read the FAQ
            </Link>
          </div>

          <h1 className="mb-3 mt-5 max-w-[20ch] font-heading text-[clamp(32px,5vw,52px)] font-extrabold leading-[1.0] tracking-[-0.045em] text-foreground">
            Tell us what <span className="brand-grad">went wrong.</span>
          </h1>
          <p className="m-0 max-w-[56ch] text-[15.5px] leading-relaxed text-muted-foreground">
            Buyers and sellers can report a problem here. Your message lands in the Kwaravend admin console and goes
            straight to our team — no account needed to send it.
          </p>

          <div className="support-kinds">
            {WHAT.map(({ icon: Icon, title, body }) => (
              <div key={title} className="support-kind">
                <span className="support-kind-ico" aria-hidden>
                  <Icon size={17} />
                </span>
                <strong>{title}</strong>
                <small>{body}</small>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------- Form ------------------------------- */}
      <section className="mx-auto w-full max-w-3xl px-5 py-12 sm:px-7">
        <div className="support-card">
          <div className="brand-eyebrow" style={{ marginBottom: 6 }}>
            <span className="brand-eyebrow-dot" aria-hidden>
              <ShieldCheck size={11} />
            </span>
            Send a report
          </div>
          <h2 className="mb-2 font-heading text-[clamp(22px,3vw,28px)] font-extrabold tracking-[-0.03em]">
            Complaints, disputes &amp; bugs
          </h2>
          <p className="mb-6 max-w-[54ch] text-[14px] leading-relaxed text-muted-foreground">
            The more detail you give — order number, what happened, what you would like — the faster we can act.
          </p>
          <ComplaintsForm />
        </div>
      </section>

      {/* ---------------------------- Direct contact ---------------------------- */}
      <section className="mx-auto w-full max-w-5xl px-5 pb-16 sm:px-7">
        <div className="support-links">
          <a href={`mailto:${BRAND.supportEmail}`} className="support-link">
            <Mail size={18} aria-hidden />
            <strong>Email us</strong>
            <small>{BRAND.supportEmail}</small>
          </a>
          <Link href="/faq" className="support-link">
            <MessageCircle size={18} aria-hidden />
            <strong>Help centre</strong>
            <small>Answers to the common questions</small>
          </Link>
          <Link href="/legal/terms" className="support-link">
            <ShieldCheck size={18} aria-hidden />
            <strong>Your rights</strong>
            <small>How disputes and refunds are handled</small>
          </Link>
        </div>
      </section>
    </main>
  );
}
