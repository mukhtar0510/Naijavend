'use client';

import { useEffect, useState } from 'react';

// Live unread count for the dashboard "Notifications" nav item. Reads the
// seller-scoped count on mount, then refreshes every 30s, when the tab becomes
// visible again, and whenever the inbox dispatches 'seller-notifications-changed'
// (mark-read actions). Renders nothing while unknown or at zero.
export function UnreadBadge() {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const res = await fetch('/api/seller/notifications', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { unread?: number };
        if (!cancelled && typeof data.unread === 'number') setCount(data.unread);
      } catch {
        // Offline or signed out — keep the last known count.
      }
    }

    void load();
    const timer = window.setInterval(load, 30_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('seller-notifications-changed', load);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('seller-notifications-changed', load);
    };
  }, []);

  if (count <= 0) return null;
  return (
    <span className="dash-nav-badge" aria-label={`${count} unread notification${count === 1 ? '' : 's'}`}>
      {count > 99 ? '99+' : count}
    </span>
  );
}
