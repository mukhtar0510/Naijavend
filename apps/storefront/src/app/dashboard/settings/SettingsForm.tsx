'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { MapEmbed } from '@/components/MapEmbed';
import { CategoryPicker } from '@/components/CategoryPicker';
import { FEATURES } from '@/lib/flags';
import { BUSINESS_DAYS, categoryLabel, type BusinessHours } from '@idevtenancy/shared';
import { CategoryIcon } from '@/lib/categories';
import { ZONE_LANDMARKS, customZonesOf, zonesOf } from '@/lib/deliveryZones';

interface StoreSettings {
  name: string;
  slug: string;
  category: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  whatsapp_number: string;
  social_links: Record<string, string>;
  business_hours: BusinessHours | null;
  announcement: string | null;
  delivery_info: string | null;
  delivery_options: (Record<string, { enabled: boolean; fee_kobo: number }> & { zones?: Record<string, { enabled: boolean; fee_kobo: number }> }) | null;
  is_dropshipper: boolean;
  dropship_info: string | null;
}

const DAY_LABELS: Record<(typeof BUSINESS_DAYS)[number], string> = {
  mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday',
};

const SOCIAL_FIELDS: Array<{ key: string; label: string; placeholder: string }> = [
  { key: 'instagram', label: 'Instagram', placeholder: 'kwarafashions' },
  { key: 'twitter', label: 'X (Twitter)', placeholder: 'kwarafashions' },
  { key: 'facebook', label: 'Facebook', placeholder: 'kwarafashions' },
  { key: 'tiktok', label: 'TikTok', placeholder: 'kwarafashions' },
  { key: 'youtube', label: 'YouTube', placeholder: '@kwarafashions' },
];

const DELIVERY_METHODS: Array<{ key: string; label: string; hint: string }> = [
  { key: 'pickup', label: 'Pickup', hint: 'Customer collects from your shop' },
  { key: 'rider', label: 'Same-city rider', hint: 'Dispatch within your city' },
  { key: 'courier', label: 'Courier', hint: 'GIG, Fez or similar, within Ilorin' },
];

function feeNairaInput(kobo: number): string {
  return kobo === 0 ? '' : String(Math.round(kobo / 100));
}

interface WhatsAppSettings {
  businessNumber: string;
  greetingMessage: string;
  catalogEnabled: boolean;
}

export function SettingsForm({ store, whatsapp }: { store: StoreSettings; whatsapp: WhatsAppSettings | null }) {
  const router = useRouter();
  const [category, setCategory] = useState(store.category);
  const [address, setAddress] = useState(store.address);
  const [lat, setLat] = useState(store.latitude?.toString() ?? '');
  const [lng, setLng] = useState(store.longitude?.toString() ?? '');
  const [whatsappNumber, setWhatsappNumber] = useState(store.whatsapp_number || whatsapp?.businessNumber || '');
  const [greeting, setGreeting] = useState(whatsapp?.greetingMessage ?? '');
  const [catalog, setCatalog] = useState(whatsapp?.catalogEnabled ?? false);
  const [socials, setSocials] = useState<Record<string, string>>(store.social_links ?? {});
  const [hours, setHours] = useState<BusinessHours>(store.business_hours ?? {});
  const [announcement, setAnnouncement] = useState(store.announcement ?? '');
  const [deliveryInfo, setDeliveryInfo] = useState(store.delivery_info ?? '');
  // Structured delivery options: fee in NAIRA while editing, converted to kobo on save.
  const [deliveryOpts, setDeliveryOpts] = useState<Record<string, { enabled: boolean; feeNaira: string }>>(() => {
    const out: Record<string, { enabled: boolean; feeNaira: string }> = {};
    for (const m of DELIVERY_METHODS) {
      const o = store.delivery_options?.[m.key];
      out[m.key] = { enabled: o?.enabled ?? false, feeNaira: feeNairaInput(o?.fee_kobo ?? 0) };
    }
    return out;
  });
  // Campus / landmark delivery zones (fee in naira while editing).
  const [zones, setZones] = useState<Record<string, { enabled: boolean; feeNaira: string }>>(() => {
    const saved = zonesOf(store.delivery_options);
    return Object.fromEntries(
      ZONE_LANDMARKS.map((l) => [l.id, { enabled: saved[l.id]?.enabled ?? false, feeNaira: feeNairaInput(saved[l.id]?.fee_kobo ?? 0) }]),
    );
  });
  // The seller's own zones (Tanke, GRA, Airport road…): name + fee, then saved
  // into the same zones map so checkout, discount codes and orders all agree.
  const [customZones, setCustomZones] = useState<Array<{ id: string; label: string; feeNaira: string }>>(() =>
    customZonesOf(store.delivery_options).map((z) => ({ id: z.id, label: z.label, feeNaira: feeNairaInput(z.fee_kobo) })),
  );
  const [isDropshipper, setIsDropshipper] = useState(store.is_dropshipper);
  const [dropshipInfo, setDropshipInfo] = useState(store.dropship_info ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          address,
          latitude: lat === '' ? null : Number(lat),
          longitude: lng === '' ? null : Number(lng),
          whatsappNumber,
          greetingMessage: greeting,
          catalogEnabled: catalog,
          socialLinks: socials,
          announcement,
          deliveryInfo,
          deliveryOptions: {
            ...Object.fromEntries(
              DELIVERY_METHODS.filter((m) => deliveryOpts[m.key].enabled).map((m) => [
                m.key,
                { enabled: true, fee_kobo: Math.max(0, Math.round((Number(deliveryOpts[m.key].feeNaira) || 0) * 100)) },
              ])
            ),
            zones: {
              ...Object.fromEntries(
                Object.entries(zones)
                  .filter(([, z]) => z.enabled)
                  .map(([id, z]) => [id, { enabled: true, fee_kobo: Math.max(0, Math.round((Number(z.feeNaira) || 0) * 100)) }])
              ),
              ...Object.fromEntries(
                customZones
                  .filter((z) => z.label.trim())
                  .map((z) => [z.id, { enabled: true, fee_kobo: Math.max(0, Math.round((Number(z.feeNaira) || 0) * 100)) }])
              ),
            },
            zone_labels: Object.fromEntries(
              customZones.filter((z) => z.label.trim()).map((z) => [z.id, z.label.trim()])
            ),
          },
          businessHours: hours,
          isDropshipper,
          dropshipInfo,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Could not save settings.');
      setMessage('Settings saved.');
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function useMyLocation() {
    if (!navigator.geolocation) {
      setError('Your browser does not support location sharing.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(6));
        setLng(pos.coords.longitude.toFixed(6));
      },
      () => setError('Could not get your location — enter coordinates manually.')
    );
  }

  const latNum = Number(lat);
  const lngNum = Number(lng);
  const hasPin = Number.isFinite(latNum) && Number.isFinite(lngNum) && lat.length > 0 && lng.length > 0;

  return (
    <form onSubmit={save}>
      {message && <div className="alert alert-success">{message}</div>}
      {error && <div className="alert alert-error">{error}</div>}

      <div className="card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: 18 }}>Store category</h2>
        <p className="hint" style={{ marginTop: 0 }}>
          Where you show up on the marketplace — discover filters, rankings and the map.
          Currently: <span className="badge"><CategoryIcon category={category} /> {categoryLabel(category)}</span>
        </p>
        <CategoryPicker value={category} onChange={setCategory} />
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: 18 }}>Location</h2>
        <div className="field">
          <label htmlFor="addr">Address</label>
          <input id="addr" type="text" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="12 Ibrahim Taiwo Road, Tanke, Ilorin" maxLength={300} />
        </div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div className="field" style={{ flex: 1, minWidth: 140 }}>
            <label htmlFor="lat">Latitude</label>
            <input id="lat" type="text" value={lat} onChange={(e) => setLat(e.target.value)} placeholder="6.4969" />
          </div>
          <div className="field" style={{ flex: 1, minWidth: 140 }}>
            <label htmlFor="lng">Longitude</label>
            <input id="lng" type="text" value={lng} onChange={(e) => setLng(e.target.value)} placeholder="3.3561" />
          </div>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={useMyLocation}>
          Use my current location
        </button>
        {hasPin && (
          <div style={{ marginTop: 16 }}>
            <MapEmbed latitude={latNum} longitude={lngNum} name={store.name} />
          </div>
        )}
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: 18 }}>Social links</h2>
        <p className="hint" style={{ marginTop: 0 }}>
          Shown as brand icons on your store site — just enter your handle, we build the link.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '0 14px' }}>
          {SOCIAL_FIELDS.map((f) => (
            <div className="field" key={f.key}>
              <label htmlFor={`soc-${f.key}`}>{f.label}</label>
              <input
                id={`soc-${f.key}`}
                type="text"
                value={socials[f.key] ?? ''}
                onChange={(e) => setSocials((prev) => ({ ...prev, [f.key]: e.target.value }))}
                placeholder={f.placeholder}
                maxLength={120}
              />
            </div>
          ))}
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: 18 }}>Business hours</h2>
        <p className="hint" style={{ marginTop: 0 }}>
          Shown as a live "Open now / Closed" badge on your store site.
        </p>
        <div style={{ display: 'grid', gap: 8 }}>
          {BUSINESS_DAYS.map((day) => {
            const range = hours[day] ?? null;
            const open = Boolean(range);
            return (
              <div key={day} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', width: 150, fontSize: 14 }}>
                  <input
                    type="checkbox"
                    checked={open}
                    onChange={() =>
                      setHours((prev) => {
                        const next = { ...prev };
                        next[day] = next[day] ? null : ['09:00', '18:00'];
                        return next;
                      })
                    }
                    style={{ width: 'auto' }}
                  />
                  {DAY_LABELS[day]}
                </label>
                {open && range ? (
                  <span style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 14 }}>
                    <input
                      type="time"
                      aria-label={`${DAY_LABELS[day]} opens`}
                      value={range[0]}
                      onChange={(e) => setHours((prev) => ({ ...prev, [day]: [e.target.value, prev[day]?.[1] ?? '18:00'] }))}
                      style={{ width: 110 }}
                    />
                    –
                    <input
                      type="time"
                      aria-label={`${DAY_LABELS[day]} closes`}
                      value={range[1]}
                      onChange={(e) => setHours((prev) => ({ ...prev, [day]: [prev[day]?.[0] ?? '09:00', e.target.value] }))}
                      style={{ width: 110 }}
                    />
                  </span>
                ) : (
                  <span className="muted" style={{ fontSize: 13.5 }}>Closed</span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: 18 }}>Announcement bar</h2>
        <p className="hint" style={{ marginTop: 0 }}>
          A short promo line shown at the very top of your store site. Leave empty to hide.
        </p>
        <div className="field">
          <input
            type="text"
            value={announcement}
            onChange={(e) => setAnnouncement(e.target.value)}
            maxLength={140}
            placeholder="Free delivery in Tanke this week! "
          />
        </div>
        <h2 style={{ fontSize: 18 }}>Delivery & pickup</h2>
        <div className="field">
          <textarea
            value={deliveryInfo}
            onChange={(e) => setDeliveryInfo(e.target.value)}
            maxLength={400}
            rows={3}
            placeholder="We deliver across Ilorin — ₦1,500 flat. Pickup at our Tanke shop Mon–Sat, 9am–6pm."
          />
          <p className="hint">Areas, fees and pickup options — shown in your store&apos;s contact section.</p>
        </div>
        <div className="field">
          <label>Checkout delivery options</label>
          <p className="hint" style={{ marginTop: 0 }}>
            Turn on the ways customers can receive orders. The fee you set is added at checkout — shown before payment.
          </p>
          <div style={{ display: 'grid', gap: 10 }}>
            {DELIVERY_METHODS.map((m) => (
              <div
                key={m.key}
                className="card"
                style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}
              >
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', flex: 1, minWidth: 200 }}>
                  <input
                    type="checkbox"
                    checked={deliveryOpts[m.key].enabled}
                    onChange={(e) =>
                      setDeliveryOpts((prev) => ({ ...prev, [m.key]: { ...prev[m.key], enabled: e.target.checked } }))
                    }
                    style={{ width: 'auto' }}
                  />
                  <span>
                    <strong style={{ fontSize: 14 }}>{m.label}</strong>
                    <br />
                    <span className="hint">{m.hint}</span>
                  </span>
                </label>
                {deliveryOpts[m.key].enabled && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13.5 }}>
                    Fee ₦
                    <input
                      type="number"
                      min={0}
                      max={1_000_000}
                      value={deliveryOpts[m.key].feeNaira}
                      onChange={(e) =>
                        setDeliveryOpts((prev) => ({ ...prev, [m.key]: { ...prev[m.key], feeNaira: e.target.value } }))
                      }
                      style={{ width: 110 }}
                      placeholder="0"
                    />
                    <span className="hint">(0 = free)</span>
                  </label>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: 18 }}>Campus &amp; landmark delivery zones</h2>
        <p className="hint" style={{ marginTop: 0 }}>
          Deliver to universities, malls and markets at your own fee. Buyers pick the zone at checkout, and you can
          make discount codes that only work for one zone (Listings &gt; Discount codes).
        </p>
        <div className="zone-grid">
          {ZONE_LANDMARKS.map((l) => {
            const z = zones[l.id];
            return (
              <div key={l.id} className={`zone-row${z.enabled ? ' is-on' : ''}`}>
                <label className="zone-toggle">
                  <input
                    type="checkbox"
                    checked={z.enabled}
                    onChange={(e) => setZones((prev) => ({ ...prev, [l.id]: { ...prev[l.id], enabled: e.target.checked } }))}
                    style={{ width: 'auto' }}
                  />
                  <span>
                    <strong>{l.short ?? l.name}</strong>
                    <em>
                      {l.place}
                      {l.precision === 'town' ? ' (approximate location)' : ''}
                    </em>
                  </span>
                </label>
                {z.enabled && (
                  <label className="zone-fee">
                    Fee ₦
                    <input
                      type="number"
                      min={0}
                      max={1_000_000}
                      value={z.feeNaira}
                      onChange={(e) => setZones((prev) => ({ ...prev, [l.id]: { ...prev[l.id], feeNaira: e.target.value } }))}
                      placeholder="0"
                    />
                  </label>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: 18 }}>My own delivery zones</h2>
        <p className="hint" style={{ marginTop: 0 }}>
          Deliver to areas that aren&apos;t on the list — name the place your buyers know (Tanke, GRA, Airport road) and
          set the fee. These appear at checkout beside the landmark zones, and discount codes can be limited to one.
        </p>
        {customZones.length === 0 ? (
          <p className="muted" style={{ marginTop: 0 }}>No zones of your own yet.</p>
        ) : (
          <div style={{ display: 'grid', gap: 8, marginBottom: 10 }}>
            {customZones.map((z, i) => (
              <div key={z.id} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <div className="field" style={{ flex: '1 1 200px', margin: 0 }}>
                  <label htmlFor={`cz-${z.id}`}>Area name</label>
                  <input
                    id={`cz-${z.id}`}
                    type="text"
                    maxLength={60}
                    value={z.label}
                    placeholder={i === 0 ? 'Tanke' : 'GRA'}
                    onChange={(e) =>
                      setCustomZones((prev) => prev.map((row) => (row.id === z.id ? { ...row, label: e.target.value } : row)))
                    }
                  />
                </div>
                <div className="field" style={{ flex: '0 0 140px', margin: 0 }}>
                  <label htmlFor={`cf-${z.id}`}>Fee (₦)</label>
                  <input
                    id={`cf-${z.id}`}
                    type="number"
                    min={0}
                    max={1_000_000}
                    value={z.feeNaira}
                    placeholder="0"
                    onChange={(e) =>
                      setCustomZones((prev) => prev.map((row) => (row.id === z.id ? { ...row, feeNaira: e.target.value } : row)))
                    }
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setCustomZones((prev) => prev.filter((row) => row.id !== z.id))}
                  aria-label={`Remove ${z.label || 'zone'}`}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={() =>
            setCustomZones((prev) => [
              ...prev,
              { id: `c_${Math.random().toString(36).slice(2, 10)}`, label: '', feeNaira: '' },
            ])
          }
        >
          Add a zone
        </button>
      </div>

      {FEATURES.dropshipperMode && (
      <div className="card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: 18 }}>Dropshipper</h2>
        <p className="hint" style={{ marginTop: 0 }}>
          Sell products that ship from a supplier (local or abroad)? Turn this on to get a
          verified <strong>Dropshipper</strong> tag on your store and marketplace cards, plus a
          dedicated shipping-times card on your store site. You don&apos;t need a shop address: leave
          the location above empty and your store simply won&apos;t show a map.
        </p>
        <div className="field">
          <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={isDropshipper}
              onChange={(e) => setIsDropshipper(e.target.checked)}
              style={{ width: 'auto' }}
            />
            I'm a dropshipper
          </label>
        </div>
        {isDropshipper && (
          <div className="field">
            <label htmlFor="dropship">Supplier base &amp; shipping times</label>
            <textarea
              id="dropship"
              value={dropshipInfo}
              onChange={(e) => setDropshipInfo(e.target.value)}
              maxLength={400}
              rows={3}
              placeholder="Orders ship from our Ilorin fulfilment partner in 1–2 days; international items arrive in 7–14 days. Tracking sent on WhatsApp."
            />
            <p className="hint">Be upfront about delivery windows — it builds trust and reduces refund requests.</p>
          </div>
        )}
      </div>
      )}

      <div className="card">
        <h2 style={{ fontSize: 18 }}>WhatsApp</h2>
        <div className="field">
          <label htmlFor="wa">WhatsApp business number</label>
          <input id="wa" type="tel" value={whatsappNumber} onChange={(e) => setWhatsappNumber(e.target.value)} placeholder="+2348012345678" />
          <p className="hint">Customers see a "Chat on WhatsApp" button with a pre-filled message — not a bot.</p>
        </div>
        <div className="field">
          <label htmlFor="greet">Pre-filled greeting (optional)</label>
          <textarea id="greet" value={greeting} onChange={(e) => setGreeting(e.target.value)} maxLength={300} placeholder="Hello! I found your store on Kwaravend and I'm interested in…" />
        </div>
        <div className="field">
          <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input type="checkbox" checked={catalog} onChange={(e) => setCatalog(e.target.checked)} style={{ width: 'auto' }} />
            Show WhatsApp catalog link on my store page
          </label>
        </div>
      </div>

      <button className="btn btn-primary" type="submit" disabled={busy} style={{ marginTop: 16 }}>
        {busy ? 'Saving…' : 'Save settings'}
      </button>
    </form>
  );
}
