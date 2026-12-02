'use client';

import { useMemo, useState } from 'react';
import { formatNaira } from '@idevtenancy/shared';

export type Buyer = { phone: string; name: string; orders: number; spent: number; last: string; first: string };
export type Segment = { id: string; label: string; description: string; people: Buyer[] };

// 0803 123 4567 / +234803… / 234803… → 2348031234567 for wa.me
function waNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('234')) return digits;
  if (digits.startsWith('0')) return `234${digits.slice(1)}`;
  return digits;
}

function waLink(phone: string, message: string): string {
  return `https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(message)}`;
}

export function MarketingClient({ storeName, storeSlug, segments }: { storeName: string; storeSlug: string; segments: Segment[] }) {
  const [segmentId, setSegmentId] = useState(segments[0]?.id ?? '');
  const [message, setMessage] = useState(
    `Hi {{name}}, it's ${storeName}. Thanks for shopping with us — here's what's new: https://kwaravend.ng/s/${storeSlug}`,
  );
  const [sent, setSent] = useState<Record<string, boolean>>({});

  const segment = segments.find((s) => s.id === segmentId) ?? segments[0];
  const audience = useMemo(() => segment?.people.slice(0, 40) ?? [], [segment]);

  function personalised(buyer: Buyer) {
    return message.replace(/\{\{name\}\}/g, buyer.name.split(/\s+/)[0] || 'there');
  }

  function downloadCsv() {
    if (!segment) return;
    const header = 'name,phone,orders,spent_naira,last_order\n';
    const body = segment.people
      .map((p) => [p.name.replace(/,/g, ' '), p.phone, p.orders, (p.spent / 100).toFixed(0), p.last.slice(0, 10)].join(','))
      .join('\n');
    const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kwaravend-${segment.id}-customers.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div style={{ display: 'grid', gap: 10 }}>
        {segments.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setSegmentId(s.id)}
            className="card"
            style={{
              textAlign: 'left',
              display: 'flex',
              gap: 12,
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              cursor: 'pointer',
              borderColor: s.id === segmentId ? 'var(--blue)' : undefined,
              color: 'inherit',
            }}
            aria-pressed={s.id === segmentId}
          >
            <span>
              <strong>{s.label}</strong>
              <span className="muted" style={{ display: 'block', fontSize: 13.5 }}>{s.description}</span>
            </span>
            <span className="badge badge-blue">{s.people.length}</span>
          </button>
        ))}
      </div>

      {segment && (
        <div className="card" style={{ display: 'grid', gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>Message to {segment.people.length} customer{segment.people.length === 1 ? '' : 's'}</h2>
          <div className="field">
            <label htmlFor="campaign-msg">Message</label>
            <textarea
              id="campaign-msg"
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={900}
            />
            <p className="hint" style={{ margin: '4px 0 0' }}>
              Use {'{{name}}'} and it becomes their first name. Keep it short and useful — this is a message from your
              shop, not spam.
            </p>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={downloadCsv}>
              Export {segment.people.length} as CSV
            </button>
            <span className="muted" style={{ fontSize: 13, alignSelf: 'center' }}>
              Sent from your own WhatsApp, {audience.length} at a time.
            </span>
          </div>

          <div style={{ display: 'grid', gap: 8 }}>
            {audience.map((buyer) => (
              <div
                key={buyer.phone}
                style={{ display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', borderTop: '1px solid var(--border)', paddingTop: 8 }}
              >
                <div>
                  <strong style={{ fontSize: 14.5 }}>{buyer.name}</strong>
                  <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                    {buyer.phone} · {buyer.orders} order{buyer.orders === 1 ? '' : 's'} · {formatNaira(buyer.spent)}
                  </p>
                </div>
                <a
                  className="btn btn-outline btn-sm"
                  href={waLink(buyer.phone, personalised(buyer))}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setSent((prev) => ({ ...prev, [buyer.phone]: true }))}
                >
                  {sent[buyer.phone] ? 'Send again' : 'Send on WhatsApp'}
                </a>
              </div>
            ))}
            {segment.people.length > audience.length && (
              <p className="hint" style={{ margin: 0 }}>
                Showing the {audience.length} most recent buyers out of {segment.people.length}. Export the CSV to reach
                everyone.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
