import { useCallback, useState } from 'react';
import { FiAlertTriangle, FiCheckCircle } from 'react-icons/fi';
import { adminApi } from '../api';
import { useInitialLoad } from '../hooks/useInitialLoad';
import '../shop.css';

const FORMAT_LABEL = { fizic: 'Carte tipărită', pdf: 'PDF (pe email)' };
const numberText = (v) => (v === null || v === undefined ? '' : String(v).replace('.', ','));
const parseLei = (text) => {
  const clean = String(text ?? '').trim().replace(/\s/g, '').replace(',', '.');
  if (!clean) return null;
  const n = Number(clean);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};

export default function PricesPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await adminApi.shopProducts());
      setError('');
    } catch (e) {
      setError(e?.message || 'Nu am putut încărca prețurile.');
    } finally {
      setLoading(false);
    }
  }, []);

  useInitialLoad(load);

  if (loading) return <div className="page-loading">Se încarcă…</div>;

  return (
    <div className="page">
      <div className="page-header">
        <h1>Prețuri cărți</h1>
        <p>Prețurile de pe site, cu TVA. Modificările apar pe site în câteva minute; comenzile noi folosesc imediat prețul nou.</p>
      </div>

      {error ? <div className="form-error">{error}</div> : null}

      {data ? (
        <div className={`shop-stripe-status${data.stripeConfigured ? '' : ' shop-stripe-status--off'}`}>
          {data.stripeConfigured ? <FiCheckCircle /> : <FiAlertTriangle />}
          {data.stripeConfigured
            ? 'Plata cu cardul (Stripe) este activă.'
            : 'Plata cu cardul nu este configurată pe server (lipsește STRIPE_SECRET_KEY). Pe site merge doar rambursul.'}
        </div>
      ) : null}

      <div className="table-wrap">
        <table className="shop-table">
          <thead>
            <tr>
              <th>Produs</th>
              <th>Format</th>
              <th>Preț (lei)</th>
              <th>Preț vechi, tăiat (lei)</th>
              <th>Pe site</th>
              <th aria-label="Salvare" />
            </tr>
          </thead>
          <tbody>
            {(data?.products || []).map((p) => (
              <ProductRow key={p.sku} product={p} onSaved={(product) => setData((d) => ({ ...d, products: d.products.map((x) => (x.sku === product.sku ? product : x)) }))} />
            ))}
          </tbody>
        </table>
      </div>

      {data ? <CodFeeCard value={data.settings.codFee} onSaved={(settings) => setData((d) => ({ ...d, settings }))} /> : null}
    </div>
  );
}

function ProductRow({ product, onSaved }) {
  const [price, setPrice] = useState(numberText(product.price));
  const [compareAt, setCompareAt] = useState(numberText(product.compareAt));
  const [active, setActive] = useState(product.active);
  const [state, setState] = useState({ saving: false, error: '', saved: false });

  const parsedPrice = parseLei(price);
  const parsedCompare = parseLei(compareAt);
  const dirty = parsedPrice !== product.price || (parsedCompare ?? null) !== (product.compareAt ?? null) || active !== product.active;
  const invalid = parsedPrice === null || Number.isNaN(parsedPrice) || parsedPrice < 2 || Number.isNaN(parsedCompare);

  const save = async () => {
    if (invalid) {
      setState({ saving: false, error: 'Prețul trebuie să fie de cel puțin 2 lei.', saved: false });
      return;
    }
    setState({ saving: true, error: '', saved: false });
    try {
      const res = await adminApi.updateShopProduct(product.sku, { price: parsedPrice, compareAt: parsedCompare, active });
      onSaved(res.product);
      setPrice(numberText(res.product.price));
      setCompareAt(numberText(res.product.compareAt));
      setState({ saving: false, error: '', saved: true });
    } catch (e) {
      setState({ saving: false, error: e?.message || 'Nu am putut salva.', saved: false });
    }
  };

  return (
    <tr>
      <td>
        <div className="td-user">
          <span className="td-user__name">{product.title}</span>
          <span className="td-user__email td-mono">{product.sku}</span>
        </div>
      </td>
      <td>
        <span className={`shop-format shop-format--${product.format}`}>{FORMAT_LABEL[product.format]}</span>
      </td>
      <td>
        <input
          className="shop-price-input"
          inputMode="decimal"
          value={price}
          onChange={(e) => { setPrice(e.target.value); setState((s) => ({ ...s, saved: false })); }}
          onKeyDown={(e) => e.key === 'Enter' && dirty && save()}
          aria-label={`Preț ${product.title} ${FORMAT_LABEL[product.format]}`}
        />
      </td>
      <td>
        <input
          className="shop-price-input"
          inputMode="decimal"
          value={compareAt}
          placeholder="fără"
          onChange={(e) => { setCompareAt(e.target.value); setState((s) => ({ ...s, saved: false })); }}
          onKeyDown={(e) => e.key === 'Enter' && dirty && save()}
          aria-label={`Preț vechi ${product.title} ${FORMAT_LABEL[product.format]}`}
        />
      </td>
      <td>
        <label className="toggle-label">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          {active ? 'Se vinde' : 'Ascuns'}
        </label>
      </td>
      <td>
        <button className="btn btn-primary btn-sm" onClick={save} disabled={!dirty || state.saving}>
          {state.saving ? 'Se salvează…' : 'Salvează'}
        </button>
        {state.saved && !dirty ? <span className="shop-saved"><FiCheckCircle /> Salvat</span> : null}
        {state.error ? <div className="shop-row-error">{state.error}</div> : null}
      </td>
    </tr>
  );
}

function CodFeeCard({ value, onSaved }) {
  const [fee, setFee] = useState(numberText(value));
  const [state, setState] = useState({ saving: false, error: '', saved: false });
  const parsed = parseLei(fee);

  const save = async (e) => {
    e.preventDefault();
    if (parsed === null || Number.isNaN(parsed) || parsed < 0) {
      setState({ saving: false, error: 'Scrie o sumă validă (0 = fără taxă).', saved: false });
      return;
    }
    setState({ saving: true, error: '', saved: false });
    try {
      const res = await adminApi.updateShopSettings({ codFee: parsed });
      onSaved(res.settings);
      setState({ saving: false, error: '', saved: true });
    } catch (err) {
      setState({ saving: false, error: err?.message || 'Nu am putut salva.', saved: false });
    }
  };

  return (
    <form className="form-card shop-cod-card" onSubmit={save}>
      <h3>Taxă ramburs</h3>
      <p className="form-hint">Se adaugă la comenzile plătite ramburs. Comenzile plătite cu cardul au livrare gratuită.</p>
      <div className="shop-cod-card__row">
        <input className="shop-price-input" inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} aria-label="Taxă ramburs în lei" />
        <span>lei</span>
        <button className="btn btn-primary btn-sm" disabled={state.saving || parsed === value}>
          {state.saving ? 'Se salvează…' : 'Salvează'}
        </button>
        {state.saved && parsed === value ? <span className="shop-saved"><FiCheckCircle /> Salvat</span> : null}
      </div>
      {state.error ? <div className="shop-row-error">{state.error}</div> : null}
    </form>
  );
}
