'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Package, Search, Filter, Clock, CheckCircle2, AlertTriangle, XCircle, Receipt } from 'lucide-react';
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
  { key: 'all', label: 'All', color: 'slate' },
  { key: 'pending', label: 'Pending', color: 'amber' },
  { key: 'paid', label: 'Paid', color: 'emerald' },
  { key: 'fulfilled', label: 'Fulfilled', color: 'emerald' },
  { key: 'cancelled', label: 'Cancelled', color: 'red' },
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

function statusIcon(status: string) {
  switch (status) {
    case 'paid': return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />;
    case 'fulfilled': return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />;
    case 'pending': return <Clock className="h-3.5 w-3.5 text-amber-500" />;
    case 'cancelled': return <XCircle className="h-3.5 w-3.5 text-red-500" />;
    case 'refunded': return <AlertTriangle className="h-3.5 w-3.5 text-slate-400" />;
    default: return <Clock className="h-3.5 w-3.5 text-slate-400" />;
  }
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

  // Summary metrics
  const totalGmv = orders.reduce((sum, o) => sum + (o.total_kobo || 0), 0);
  const paidCount = orders.filter(o => o.status === 'paid' || o.status === 'fulfilled').length;
  const pendingCount = orders.filter(o => o.status === 'pending').length;

  return (
    <section aria-label="Platform orders" className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <span className="admin-eyebrow">Operations</span>
          <h2 className="text-2xl font-bold tracking-tight mt-1">Orders</h2>
          <p className="text-sm text-muted-foreground mt-1">
            Every order across the marketplace, newest first. Totals include delivery fee and discount.
          </p>
        </div>
        <Button variant="outline" size="icon" onClick={() => void load()} aria-label="Refresh orders" title="Refresh">
          <RefreshCw className="h-4 w-4" />
        </Button>
      </div>

      {/* Summary stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-xl border border-border/40 bg-gradient-to-br from-slate-50 to-white dark:from-slate-900 dark:to-slate-800 p-4">
          <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium mb-1">
            <Receipt className="h-3.5 w-3.5" />
            Total Orders
          </div>
          <div className="text-2xl font-bold">{count.toLocaleString()}</div>
        </div>
        <div className="rounded-xl border border-border/40 bg-gradient-to-br from-emerald-50 to-white dark:from-emerald-950/30 dark:to-slate-800 p-4">
          <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium mb-1">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
            Paid
          </div>
          <div className="text-2xl font-bold text-emerald-600">{paidCount.toLocaleString()}</div>
        </div>
        <div className="rounded-xl border border-border/40 bg-gradient-to-br from-amber-50 to-white dark:from-amber-950/30 dark:to-slate-800 p-4">
          <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium mb-1">
            <Clock className="h-3.5 w-3.5 text-amber-500" />
            Pending
          </div>
          <div className="text-2xl font-bold text-amber-600">{pendingCount.toLocaleString()}</div>
        </div>
        <div className="rounded-xl border border-border/40 bg-gradient-to-br from-blue-50 to-white dark:from-blue-950/30 dark:to-slate-800 p-4">
          <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium mb-1">
            <Package className="h-3.5 w-3.5 text-blue-500" />
            GMV (shown)
          </div>
          <div className="text-2xl font-bold text-blue-600">{money(totalGmv)}</div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <Tabs value={status} onValueChange={setStatus} className="w-auto">
          <TabsList className="bg-muted/50">
            {STATUS_TABS.map((t) => (
              <TabsTrigger key={t.key} value={t.key} className="text-xs font-medium">
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="relative flex-1 min-w-[200px] max-w-[320px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            type="search"
            className="h-9 pl-9"
            placeholder="Order code, phone or name"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search orders"
          />
        </div>
        <span className="ml-auto text-xs font-medium text-muted-foreground">{count.toLocaleString()} shown</span>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {loading && orders.length === 0 ? (
        <Card className="p-12 text-center text-sm text-muted-foreground">
          <RefreshCw className="h-6 w-6 animate-spin mx-auto mb-2 opacity-50" />
          Loading orders…
        </Card>
      ) : orders.length === 0 ? (
        <Card className="p-12 text-center text-sm text-muted-foreground">
          <Package className="h-8 w-8 mx-auto mb-2 opacity-40" />
          No orders match that filter yet.
        </Card>
      ) : (
        <Card className="overflow-hidden p-0">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-[120px]">Order</TableHead>
                <TableHead>Store</TableHead>
                <TableHead>Buyer</TableHead>
                <TableHead className="max-w-[200px]">Items</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-[140px]">Placed</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((o) => (
                <TableRow key={o.id}>
                  <TableCell className="font-mono text-xs font-medium">
                    {o.order_code ?? o.id.slice(0, 8)}
                  </TableCell>
                  <TableCell>
                    <a
                      className="font-semibold text-primary hover:underline"
                      href={`${process.env.NEXT_PUBLIC_MARKETPLACE_URL || 'https://kwaravend.ng'}/s/${o.stores?.slug ?? ''}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {o.stores?.name ?? 'Store'}
                    </a>
                  </TableCell>
                  <TableCell>
                    <span className="block font-semibold text-sm">{o.customer_name}</span>
                    <span className="block font-mono text-xs text-muted-foreground">{o.customer_phone}</span>
                  </TableCell>
                  <TableCell className="max-w-[200px]">
                    {o.items.slice(0, 2).map((i, idx) => (
                      <span key={idx} className="block text-xs text-muted-foreground">
                        {i.quantity}× {i.title}
                      </span>
                    ))}
                    {o.items.length > 2 && (
                      <span className="block text-xs text-muted-foreground">+{o.items.length - 2} more</span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right font-mono font-semibold">{money(o.total_kobo)}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1.5">
                      {statusIcon(o.status)}
                      <Badge variant={TONE[o.status] ?? 'secondary'}>{o.status}</Badge>
                    </div>
                    {o.payment_status && o.payment_status !== o.status && (
                      <span className="mt-1 block text-xs text-muted-foreground">{o.payment_status}</span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{when(o.created_at)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {count > orders.length && (
        <p className="text-xs text-muted-foreground text-center">
          Showing the latest {orders.length} of {count.toLocaleString()} matching orders.
        </p>
      )}
    </section>
  );
}
