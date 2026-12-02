'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type Order = {
  id: string;
  order_code: string | null;
  created_at: string;
  status: string;
  payment_status: string | null;
  total_kobo: number;
  customer_name: string;
  customer_phone: string;
  stores: { name: string; slug: string } | null;
  items: Array<{ title: string; quantity: number; unitPriceKobo: number }>;
};

const STATUS_TABS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'paid', label: 'Paid' },
  { key: 'fulfilled', label: 'Fulfilled' },
  { key: 'cancelled', label: 'Cancelled' },
];

const TONE: Record<string, BadgeProps['variant']> = {
  paid: 'success',
  fulfilled: 'success',
  pending: 'warning',
  cancelled: 'danger',
  refunded: 'secondary',
};

const money = (kobo: number) => `₦${(kobo / 100).toLocaleString('en-NG', { maximumFractionDigits: 0 })}`;

function when(iso: string) {
  return new Date(iso).toLocaleString('en-NG', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function OrdersBoard() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [count, setCount] = useState(0);
  const [status, setStatus] = useState('all');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (status !== 'all') params.set('status', status);
      if (q.trim()) params.set('q', q.trim());
      const res = await fetch(`/api/admin/orders?${params}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Could not load orders.');
      setOrders(body.orders ?? []);
      setCount(body.count ?? 0);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [status, q]);

  useEffect(() => {
    const t = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  return (
    <section aria-label="Platform orders">
      <div className="admin-section-head">
        <div>
          <span className="admin-eyebrow">Operations</span>
          <h2>Orders</h2>
          <p className="admin-section-sub">
            Every order across the marketplace, newest first. Totals are what the buyer was charged, delivery fee and
            discount included.
          </p>
        </div>
        <Button variant="outline" size="icon" onClick={() => void load()} aria-label="Refresh orders" title="Refresh">
          <RefreshCw className="h-4 w-4" />
        </Button>
      </div>

      <div className="mb-3.5 flex flex-wrap items-center gap-2.5">
        <Tabs value={status} onValueChange={setStatus}>
          <TabsList>
            {STATUS_TABS.map((t) => (
              <TabsTrigger key={t.key} value={t.key}>
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <Input
          type="search"
          className="h-8 max-w-[300px] flex-1 basis-[220px]"
          placeholder="Order code, phone or name"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search orders"
        />
        <span className="ml-auto text-[11.5px] font-bold text-muted-foreground">{count.toLocaleString()} shown</span>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {loading && orders.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">Loading orders…</Card>
      ) : orders.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">No orders match that filter yet.</Card>
      ) : (
        <Card className="overflow-hidden p-0">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Order</TableHead>
                <TableHead>Store</TableHead>
                <TableHead>Buyer</TableHead>
                <TableHead>Items</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Placed</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((o) => (
                <TableRow key={o.id}>
                  <TableCell className="font-mono text-xs">{o.order_code ?? o.id.slice(0, 8)}</TableCell>
                  <TableCell>
                    <a
                      className="font-semibold hover:text-primary"
                      href={`${process.env.NEXT_PUBLIC_MARKETPLACE_URL || 'https://kwaravend.ng'}/s/${o.stores?.slug ?? ''}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {o.stores?.name ?? 'Store'}
                    </a>
                  </TableCell>
                  <TableCell>
                    <span className="block font-semibold">{o.customer_name}</span>
                    <span className="block font-mono text-[11.5px] text-muted-foreground">{o.customer_phone}</span>
                  </TableCell>
                  <TableCell>
                    {o.items.slice(0, 2).map((i, idx) => (
                      <span key={idx} className="block text-[11.5px] text-muted-foreground">
                        {i.quantity}× {i.title}
                      </span>
                    ))}
                    {o.items.length > 2 && (
                      <span className="block text-[11.5px] text-muted-foreground">+{o.items.length - 2} more</span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right font-mono">{money(o.total_kobo)}</TableCell>
                  <TableCell>
                    <Badge variant={TONE[o.status] ?? 'secondary'}>{o.status}</Badge>
                    {o.payment_status && o.payment_status !== o.status && (
                      <span className="mt-1 block text-[11.5px] text-muted-foreground">{o.payment_status}</span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-[11.5px] text-muted-foreground">{when(o.created_at)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {count > orders.length && (
        <p className="mt-3 text-[11.5px] text-muted-foreground">
          Showing the latest {orders.length} of {count.toLocaleString()} matching orders.
        </p>
      )}
    </section>
  );
}
