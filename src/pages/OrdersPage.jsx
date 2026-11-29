import { useCallback, useEffect, useState } from 'react';
import {
  FiCheck,
  FiCopy,
  FiCreditCard,
  FiDownload,
  FiPackage,
  FiRefreshCw,
  FiSearch,
  FiSend,
  FiTruck,
  FiX,
} from 'react-icons/fi';
import { adminApi } from '../api';
import { useInitialLoad } from '../hooks/useInitialLoad';
import '../shop.css';

const LIMIT = 50;

const FULFILLMENT = [
  { id: 'new', label: 'Noi' },
  { id: 'processing', label: 'În pregătire' },
  { id: 'shipped', label: 'Expediate' },
  { id: 'delivered', label: 'Livrate' },
  { id: 'cancelled', label: 'Anulate' },
];
const FULFILLMENT_LABEL = { new: 'Nouă', processing: 'În pregătire', shipped: 'Expediată', delivered: 'Livrată', cancelled: 'Anulată' };
const PDF_LABEL = { none: '–', pending: 'De trimis', sending: 'Se trimite', sent: 'Trimis pe email', failed: 'Eșuat' };

const lei = (bani) =>
  `${(Number(bani || 0) / 100).toLocaleString('ro-RO', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} lei`;

function fmtDate(value) {
  if (!value) return '–';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '–';
  return d.toLocaleString('ro-RO', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

const fullName = (o) => `${o.customer.lastName} ${o.customer.firstName}`.trim();
const addressLine = (a) =>
  a ? [a.address, a.city, a.county ? `jud. ${a.county}` : '', a.postalCode ? `cod ${a.postalCode}` : ''].filter(Boolean).join(', ') : '';
const itemsLine = (o) =>
  o.items.map((i) => `${i.title} (${i.format === 'pdf' ? 'PDF' : 'tipărită'}) × ${i.quantity}`).join('; ');
/** Suma pe care curierul o încasează la livrare (0 pentru plata cu cardul). */
const codAmount = (o) => (o.paymentMethod === 'ramburs' && o.paymentStatus === 'cod' ? o.totalBani : 0);

function PaymentBadge({ order }) {
  if (order.paymentMethod === 'ramburs') {
    return order.paymentStatus === 'paid' ? (
      <span className="shop-badge shop-badge--ok">Ramburs · încasat</span>
    ) : (
      <span className="shop-badge shop-badge--cod">Ramburs</span>
    );
  }
  const map = {
    paid: ['ok', 'Card · plătit'],
    pending: ['wait', 'Card · neplătit'],
    failed: ['bad', 'Card · eșuat'],
    expired: ['muted', 'Card · expirat'],
    refunded: ['bad', 'Card · rambursat'],
  };
  const [tone, label] = map[order.paymentStatus] || ['muted', order.paymentStatus];
  return <span className={`shop-badge shop-badge--${tone}`}>{label}</span>;
}

function toCsv(orders) {
  const head = [
    'Comanda', 'Data', 'Nume', 'Prenume', 'Telefon', 'Email', 'Judet livrare', 'Localitate livrare', 'Adresa livrare',
    'Cod postal livrare', 'Facturare nume', 'Facturare firma', 'Facturare CUI', 'Judet facturare', 'Localitate facturare',
    'Adresa facturare', 'Cod postal facturare', 'Produse', 'Nr. carti tiparite', 'Total (lei)', 'Plata', 'Ramburs de incasat (lei)',
    'Status', 'Curier', 'AWB', 'Observatii client',
  ];
  const rows = orders.map((o) => [
    o.publicId, fmtDate(o.createdAt), o.customer.lastName, o.customer.firstName, o.customer.phone, o.customer.email,
    o.shipping?.county, o.shipping?.city, o.shipping?.address, o.shipping?.postalCode,
    o.billing.name, o.billing.company, o.billing.cui, o.billing.county, o.billing.city, o.billing.address, o.billing.postalCode,
    itemsLine(o), o.items.filter((i) => i.format === 'fizic').reduce((s, i) => s + i.quantity, 0),
    (o.totalBani / 100).toFixed(2), o.paymentMethod === 'ramburs' ? 'Ramburs' : 'Card', (codAmount(o) / 100).toFixed(2),
    FULFILLMENT_LABEL[o.fulfillmentStatus], o.courier, o.awb, o.notes,
  ]);
  const cell = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`;
  return '﻿' + [head, ...rows].map((r) => r.map(cell).join(';')).join('\r\n');
}

function downloadCsv(orders) {
  const blob = new Blob([toCsv(orders)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `comenzi-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function OrdersPage() {
  const [tab, setTab] = useState('new');
  const [payment, setPayment] = useState('');
  const [type, setType] = useState('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ orders: [], total: 0, counts: {} });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    const id = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page: String(page), limit: String(LIMIT) };
      if (tab === 'unpaid') params.view = 'unpaid';
      else if (tab !== 'all') params.status = tab;
      if (payment) params.payment = payment;
      if (type) params.type = type;
      if (query) params.search = query;
      const res = await adminApi.shopOrders(params);
      setData(res);
      setError('');
    } catch (e) {
      setError(e?.message || 'Nu am putut încărca comenzile.');
    } finally {
      setLoading(false);
    }
  }, [tab, payment, type, query, page]);

  useInitialLoad(load);

  const replaceOrder = (order) => {
    setData((prev) => ({ ...prev, orders: prev.orders.map((o) => (o.id === order.id ? order : o)) }));
    setSelected((cur) => (cur && cur.id === order.id ? order : cur));
  };

  const quickStatus = async (order, fulfillmentStatus) => {
    try {
      const res = await adminApi.updateShopOrder(order.id, { fulfillmentStatus });
      replaceOrder(res.order);
      load(); // contoarele si lista tab-ului curent se schimba
    } catch (e) {
      setError(e?.message || 'Nu am putut schimba statusul.');
    }
  };

  const counts = data.counts || {};
  const totalPages = Math.max(1, Math.ceil((data.total || 0) / LIMIT));
  const tabs = [
    ...FULFILLMENT.map((f) => ({ ...f, count: counts[f.id] })),
    { id: 'all', label: 'Toate' },
    { id: 'unpaid', label: 'Plată neterminată', count: counts.unpaid, muted: true },
  ];

  return (
    <div className="page">
      <div className="page-header shop-header">
        <div>
          <h1>Comenzi</h1>
          <p>Comenzile de cărți de pe site. Apar aici după plata cu cardul sau imediat, dacă sunt ramburs.</p>
        </div>
        <div className="shop-header__actions">
          <button className="btn btn-ghost" onClick={load} disabled={loading}>
            <FiRefreshCw /> Reîncarcă
          </button>
          <button className="btn btn-primary" onClick={() => downloadCsv(data.orders)} disabled={!data.orders.length}>
            <FiDownload /> Export CSV (AWB)
          </button>
        </div>
      </div>

      <div className="shop-tabs" role="tablist" aria-label="Status comenzi">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={`shop-tab${tab === t.id ? ' shop-tab--active' : ''}${t.muted ? ' shop-tab--muted' : ''}`}
            onClick={() => {
              setTab(t.id);
              setPage(1);
            }}
          >
            {t.label}
            {t.count !== undefined ? <span className="shop-tab__count">{t.count}</span> : null}
          </button>
        ))}
      </div>

      <div className="toolbar">
        <label className="search-field">
          <FiSearch />
          <input
            aria-label="Caută comenzi"
            className="search-input"
            placeholder="Caută după nr. comandă, nume, telefon, email sau AWB…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <div className="filter-group">
          <label htmlFor="shop-payment">Plată</label>
          <select id="shop-payment" value={payment} onChange={(e) => { setPayment(e.target.value); setPage(1); }}>
            <option value="">Toate</option>
            <option value="card">Card</option>
            <option value="ramburs">Ramburs</option>
          </select>
        </div>
        <div className="filter-group">
          <label htmlFor="shop-type">Tip</label>
          <select id="shop-type" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
            <option value="">Toate</option>
            <option value="physical">Cu cărți tipărite</option>
            <option value="digital">Doar PDF</option>
          </select>
        </div>
        <span className="muted">{(data.total || 0).toLocaleString('ro-RO')} comenzi</span>
      </div>

      {error ? <div className="form-error">{error}</div> : null}

      {loading && !data.orders.length ? (
        <div className="page-loading">Se încarcă…</div>
      ) : (
        <div className="table-wrap">
          <table className="shop-table">
            <thead>
              <tr>
                <th>Comandă</th>
                <th>Client</th>
                <th>Ce a cumpărat</th>
                <th>Total</th>
                <th>Plată</th>
                <th>Status</th>
                <th aria-label="Acțiuni" />
              </tr>
            </thead>
            <tbody>
              {data.orders.map((o) => (
                <tr key={o.id}>
                  <td>
                    <div className="td-user">
                      <span className="td-user__name td-mono">{o.publicId}</span>
                      <span className="td-user__email">{fmtDate(o.createdAt)}</span>
                    </div>
                  </td>
                  <td>
                    <div className="td-user">
                      <span className="td-user__name">{fullName(o)}</span>
                      <span className="td-user__email">{o.customer.phone}</span>
                    </div>
                  </td>
                  <td className="shop-items-cell">
                    {o.items.map((i) => (
                      <div key={i.sku} className="shop-item-line">
                        <span className={`shop-format shop-format--${i.format}`}>{i.format === 'pdf' ? 'PDF' : 'Tipărită'}</span>
                        {i.title} <strong>× {i.quantity}</strong>
                      </div>
                    ))}
                  </td>
                  <td className="td-mono">{lei(o.totalBani)}</td>
                  <td>
                    <PaymentBadge order={o} />
                    {o.hasDigital && o.paymentStatus === 'paid' ? (
                      <div className={`shop-pdf-status shop-pdf-status--${o.pdf.status}`}>PDF: {PDF_LABEL[o.pdf.status]}</div>
                    ) : null}
                  </td>
                  <td>
                    <select
                      className="badge-select shop-status-select"
                      value={o.fulfillmentStatus}
                      onChange={(e) => quickStatus(o, e.target.value)}
                      aria-label={`Status comanda ${o.publicId}`}
                    >
                      {FULFILLMENT.map((f) => (
                        <option key={f.id} value={f.id}>{FULFILLMENT_LABEL[f.id]}</option>
                      ))}
                    </select>
                    {o.awb ? <div className="shop-awb">AWB {o.awb}</div> : null}
                  </td>
                  <td>
                    <button className="btn btn-ghost btn-sm" onClick={() => setSelected(o)}>
                      <FiPackage /> Detalii AWB
                    </button>
                  </td>
                </tr>
              ))}
              {!data.orders.length ? (
                <tr>
                  <td colSpan="7" className="td-empty">
                    {tab === 'unpaid' ? 'Nicio plată neterminată.' : 'Nu există comenzi aici.'}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 ? (
        <div className="pagination">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)}>← Înapoi</button>
          <span>Pagina {page} / {totalPages}</span>
          <button disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Înainte →</button>
        </div>
      ) : null}

      {selected ? (
        <OrderDialog
          order={selected}
          onClose={() => {
            setSelected(null);
            load();
          }}
          onChange={replaceOrder}
        />
      ) : null}
    </div>
  );
}

function CopyRow({ label, value, strong }) {
  const [copied, setCopied] = useState(false);
  if (!value) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(String(value));
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      /* clipboard indisponibil */
    }
  };
  return (
    <div className="shop-copy-row">
      <dt>{label}</dt>
      <dd className={strong ? 'shop-copy-row__strong' : undefined}>{value}</dd>
      <button type="button" className="shop-copy-btn" onClick={copy} aria-label={`Copiază ${label}`} title="Copiază">
        {copied ? <FiCheck /> : <FiCopy />}
      </button>
    </div>
  );
}

function OrderDialog({ order, onClose, onChange }) {
  const [awb, setAwb] = useState(order.awb || '');
  const [courier, setCourier] = useState(order.courier || '');
  const [adminNotes, setAdminNotes] = useState(order.adminNotes || '');
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const save = async (extra = {}) => {
    setSaving(true);
    setMessage({ type: '', text: '' });
    try {
      const res = await adminApi.updateShopOrder(order.id, { awb, courier, adminNotes, ...extra });
      onChange(res.order);
      setMessage({ type: 'success', text: 'Salvat.' });
    } catch (e) {
      setMessage({ type: 'error', text: e?.message || 'Nu am putut salva.' });
    } finally {
      setSaving(false);
    }
  };

  const resendPdf = async () => {
    if (!window.confirm(`Retrimiți PDF-urile pe ${order.customer.email}?`)) return;
    setSending(true);
    setMessage({ type: '', text: '' });
    try {
      const res = await adminApi.resendShopPdf(order.id);
      onChange(res.order);
      setMessage({ type: 'success', text: 'PDF-urile au fost trimise.' });
    } catch (e) {
      setMessage({ type: 'error', text: e?.message || 'Trimiterea a eșuat.' });
    } finally {
      setSending(false);
    }
  };

  const physical = order.items.filter((i) => i.format === 'fizic');
  const billingSame = order.billing.sameAsShipping;
  const billingAddress = addressLine(order.billing);

  return (
    <div className="modal-overlay" onClick={onClose} role="presentation">
      <div className="modal shop-modal" role="dialog" aria-modal="true" aria-labelledby="shop-order-title" onClick={(e) => e.stopPropagation()}>
        <div className="shop-modal__head">
          <div>
            <h3 id="shop-order-title">Comanda {order.publicId}</h3>
            <p className="muted">{fmtDate(order.createdAt)} · {FULFILLMENT_LABEL[order.fulfillmentStatus]}</p>
          </div>
          <button className="shop-copy-btn" onClick={onClose} aria-label="Închide">
            <FiX />
          </button>
        </div>

        <div className={`shop-pay-banner shop-pay-banner--${order.paymentMethod}`}>
          {order.paymentMethod === 'ramburs' ? <FiTruck /> : <FiCreditCard />}
          <div>
            <strong>
              {order.paymentMethod === 'ramburs'
                ? order.paymentStatus === 'paid'
                  ? 'Ramburs · banii au fost încasați'
                  : `Ramburs · curierul încasează ${lei(order.totalBani)}`
                : order.paymentStatus === 'paid'
                  ? 'Plătit cu cardul (Stripe) · nu se încasează nimic la livrare'
                  : `Card · ${order.paymentStatus}`}
            </strong>
            {order.paidAt ? <span>Plătit la {fmtDate(order.paidAt)}</span> : null}
          </div>
        </div>

        <section className="shop-section">
          <h4>Ce a cumpărat</h4>
          <ul className="shop-lines">
            {order.items.map((i) => (
              <li key={i.sku}>
                <span>
                  <span className={`shop-format shop-format--${i.format}`}>{i.format === 'pdf' ? 'PDF' : 'Tipărită'}</span>
                  {i.title} × {i.quantity}
                </span>
                <span className="td-mono">{lei(i.unitPriceBani * i.quantity)}</span>
              </li>
            ))}
            {order.shippingFeeBani ? (
              <li className="muted">
                <span>Taxă ramburs</span>
                <span className="td-mono">{lei(order.shippingFeeBani)}</span>
              </li>
            ) : null}
            <li className="shop-lines__total">
              <span>Total</span>
              <span className="td-mono">{lei(order.totalBani)}</span>
            </li>
          </ul>
        </section>

        {order.hasPhysical ? (
          <section className="shop-section">
            <h4>Date pentru AWB</h4>
            <dl className="shop-copy-list">
              <CopyRow label="Nume și prenume" value={fullName(order)} strong />
              <CopyRow label="Telefon" value={order.customer.phone} strong />
              <CopyRow label="Email" value={order.customer.email} />
              <CopyRow label="Județ" value={order.shipping?.county} />
              <CopyRow label="Localitate" value={order.shipping?.city} />
              <CopyRow label="Adresă livrare" value={order.shipping?.address} strong />
              <CopyRow label="Cod poștal" value={order.shipping?.postalCode} />
              <CopyRow label="Conținut" value={physical.map((i) => `${i.title} × ${i.quantity}`).join(', ')} />
              <CopyRow label="Ramburs (lei)" value={codAmount(order) ? (codAmount(order) / 100).toFixed(2) : 'Fără ramburs'} strong />
            </dl>
            {order.notes ? <p className="shop-note"><strong>Observații client:</strong> {order.notes}</p> : null}
          </section>
        ) : (
          <section className="shop-section">
            <h4>Client</h4>
            <dl className="shop-copy-list">
              <CopyRow label="Nume și prenume" value={fullName(order)} strong />
              <CopyRow label="Telefon" value={order.customer.phone} />
              <CopyRow label="Email" value={order.customer.email} strong />
            </dl>
          </section>
        )}

        <section className="shop-section">
          <h4>Facturare {billingSame ? <span className="muted">(aceeași cu livrarea)</span> : null}</h4>
          <dl className="shop-copy-list">
            <CopyRow label="Nume" value={order.billing.name} />
            <CopyRow label="Firmă" value={order.billing.company} />
            <CopyRow label="CUI" value={order.billing.cui} />
            <CopyRow label="Adresă facturare" value={billingAddress} />
          </dl>
        </section>

        {order.hasDigital ? (
          <section className="shop-section">
            <h4>PDF pe email</h4>
            <p className={`shop-pdf-status shop-pdf-status--${order.pdf.status}`}>
              {PDF_LABEL[order.pdf.status]}
              {order.pdf.sentAt ? ` · ${fmtDate(order.pdf.sentAt)}` : ''}
              {order.pdf.attempts ? ` · ${order.pdf.attempts} ${order.pdf.attempts === 1 ? 'încercare' : 'încercări'}` : ''}
            </p>
            {order.pdf.error && order.pdf.status === 'failed' ? <p className="form-hint">{order.pdf.error}</p> : null}
            {order.paymentStatus === 'paid' ? (
              <button className="btn btn-ghost btn-sm" onClick={resendPdf} disabled={sending}>
                <FiSend /> {sending ? 'Se trimite…' : order.pdf.status === 'sent' ? 'Retrimite PDF-urile' : 'Trimite PDF-urile'}
              </button>
            ) : null}
          </section>
        ) : null}

        <section className="shop-section">
          <h4>Expediere</h4>
          <div className="form-row">
            <div className="form-group">
              <label htmlFor="shop-courier">Curier</label>
              <input id="shop-courier" value={courier} onChange={(e) => setCourier(e.target.value)} placeholder="ex. FAN Courier, Sameday" />
            </div>
            <div className="form-group">
              <label htmlFor="shop-awb">Număr AWB</label>
              <input id="shop-awb" value={awb} onChange={(e) => setAwb(e.target.value)} placeholder="ex. 2345678901" />
            </div>
          </div>
          <div className="form-group">
            <label htmlFor="shop-notes">Note interne</label>
            <textarea id="shop-notes" rows={2} value={adminNotes} onChange={(e) => setAdminNotes(e.target.value)} />
          </div>
        </section>

        {message.text ? <div className={message.type === 'error' ? 'form-error' : 'form-success'}>{message.text}</div> : null}

        <div className="modal-actions shop-modal__actions">
          <button className="btn btn-primary" onClick={() => save()} disabled={saving}>
            Salvează
          </button>
          {order.hasPhysical && order.fulfillmentStatus !== 'shipped' && order.fulfillmentStatus !== 'delivered' ? (
            <button className="btn btn-ghost" onClick={() => save({ fulfillmentStatus: 'shipped' })} disabled={saving || !awb.trim()} title={!awb.trim() ? 'Completează AWB-ul' : undefined}>
              <FiTruck /> Salvează și marchează expediată
            </button>
          ) : null}
          {order.paymentMethod === 'ramburs' && order.paymentStatus === 'cod' ? (
            <button className="btn btn-ghost" onClick={() => save({ paymentStatus: 'paid', fulfillmentStatus: 'delivered' })} disabled={saving}>
              <FiCheck /> Livrată, ramburs încasat
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
