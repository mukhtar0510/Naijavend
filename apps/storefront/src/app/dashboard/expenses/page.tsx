import { redirect } from 'next/navigation';
import { getSellerClient, getOwnStore } from '@/lib/auth';
import { redirectStaffToPos } from '@/lib/staff';
import { formatNaira } from '@idevtenancy/shared';
import { ExpenseManager, type ExpenseRow } from './ExpenseManager';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Expenses & profit' };

// Revenue comes from orders the seller has marked paid or fulfilled; expenses
// come from store_expenses. The difference is an ESTIMATE — money spent on stock
// that has not sold yet is already counted, and unpaid orders are not.
export default async function ExpensesPage() {
  const sb = await getSellerClient();
  if (!sb) redirect('/dashboard/signin');
  await redirectStaffToPos(sb); // money pages are owner-only
  const store = await getOwnStore<{ id: string; slug: string }>(sb, 'id, slug');
  if (!store) redirect('/dashboard/onboarding');
  const storeId = (store as { id: string }).id;

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const monthKey = monthStart.toISOString().slice(0, 10);

  const [{ data: expenseRows }, { data: orderRows }] = await Promise.all([
    sb
      .from('store_expenses')
      .select('id, title, category, amount_kobo, spent_on, note')
      .eq('store_id', storeId)
      .order('spent_on', { ascending: false })
      .limit(300),
    sb
      .from('orders')
      .select('total_kobo, created_at')
      .eq('store_id', storeId)
      .in('status', ['paid', 'fulfilled'])
      .limit(5000),
  ]);

  const expenses = (expenseRows ?? []) as unknown as ExpenseRow[];
  const orders = (orderRows ?? []) as unknown as Array<{ total_kobo: number; created_at: string }>;

  const expenseTotal = expenses.reduce((n, e) => n + e.amount_kobo, 0);
  const monthExpenses = expenses.filter((e) => e.spent_on >= monthKey).reduce((n, e) => n + e.amount_kobo, 0);
  const revenueTotal = orders.reduce((n, o) => n + (o.total_kobo ?? 0), 0);
  const monthRevenue = orders
    .filter((o) => o.created_at >= monthStart.toISOString())
    .reduce((n, o) => n + (o.total_kobo ?? 0), 0);

  const cards = [
    { label: 'This month — sales', value: monthRevenue, tone: 'var(--blue)' },
    { label: 'This month — expenses', value: monthExpenses, tone: '#b45309' },
    { label: 'This month — profit (estimate)', value: monthRevenue - monthExpenses, tone: '#15803d' },
    { label: 'All time — profit (estimate)', value: revenueTotal - expenseTotal, tone: 'var(--text)' },
  ];

  return (
    <main>
      <h1>Expenses &amp; profit</h1>
      <p className="muted">
        Record what you spend running the store and see what is actually left. Figures are estimates: sales count
        once you mark an order paid, and stock you have already bought is included whether or not it has sold.
      </p>

      <div className="dash-stat-grid" style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', marginBottom: 22 }}>
        {cards.map((c) => (
          <div className="card" key={c.label}>
            <p className="muted" style={{ margin: '0 0 6px', fontSize: 13.5 }}>{c.label}</p>
            <strong className="mono" style={{ fontSize: 21, color: c.tone }}>{formatNaira(c.value)}</strong>
          </div>
        ))}
      </div>

      <ExpenseManager initial={expenses} />

      <p className="hint" style={{ marginTop: 18 }}>
        Revenue for the period is {formatNaira(revenueTotal)} across {orders.length} paid order
        {orders.length === 1 ? '' : 's'}; recorded expenses are {formatNaira(expenseTotal)}.
      </p>
    </main>
  );
}
