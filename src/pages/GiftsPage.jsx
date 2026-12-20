import { useCallback, useEffect, useRef, useState } from 'react';
import { FiSearch, FiSend } from 'react-icons/fi';
import { adminApi } from '../api';
import GiftHistory from '../components/GiftHistory';
import { PLANS, formatDays, people } from '../utils/gifts';
import '../gifts.css';

const DRAFT_KEY = 'gift_email_draft';
const PERIODS = [3, 7, 14, 30, 60, 90];
const SEGMENTS = [
  ['all', 'Toți fără abonament'],
  ['expired', 'Au avut abonament'],
  ['never', 'Nu au avut niciodată'],
];
const EMPTY_DRAFT = {
  subject: 'Un cadou pentru tine, {nume}',
  heading: 'Ți-am pregătit ceva, {nume}',
  body: 'Salut, {nume}!\n\n',
  buttonLabel: 'Activează abonamentul',
  plan: 'premium',
  days: 30,
  linkDays: 14,
};

// Textul scris nu se pierde dacă pagina se închide înainte de trimitere.
function readDraft() {
  try {
    return { ...EMPTY_DRAFT, ...JSON.parse(localStorage.getItem(DRAFT_KEY)) };
  } catch {
    return EMPTY_DRAFT;
  }
}

function Preview({ draft }) {
  const [preview, setPreview] = useState({ subject: '', html: '', error: '' });
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      adminApi
        .giftPreview(draft, controller.signal)
        .then((data) => setPreview({ ...data, error: '' }))
        .catch((e) => {
          if (!controller.signal.aborted) setPreview((current) => ({ ...current, error: e.message }));
        });
    }, 500);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [draft]);

  return (
    <section className="gift-preview" aria-label="Previzualizarea emailului">
      <p className="gift-preview__subject">
        <span className="muted">Subiect</span> {preview.subject || '…'}
      </p>
      {preview.error ? <p className="gift-preview__error" role="status">{preview.error}</p> : null}
      <iframe title="Cum arată emailul" sandbox="" srcDoc={preview.html} />
    </section>
  );
}

function Recipients({ selection, onChange, revision }) {
  const [segment, setSegment] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ items: [], total: 0, pageSize: 50 });
  const [state, setState] = useState({ loading: true, error: '' });

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setState({ loading: true, error: '' });
      adminApi
        .giftRecipients({ segment, search, page: String(page) }, controller.signal)
        .then((data) => {
          setResult(data);
          setState({ loading: false, error: '' });
        })
        .catch((e) => {
          if (!controller.signal.aborted) setState({ loading: false, error: e.message });
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [segment, search, page, revision]);

  // Altă listă înseamnă altă alegere pentru „toți”; persoanele bifate una câte una rămân.
  const changeFilter = (apply) => {
    apply();
    setPage(1);
    if (selection.all) onChange({ all: false, ids: new Map() });
  };
  const toggle = (user) => {
    const ids = new Map(selection.ids);
    if (!ids.delete(user.id)) ids.set(user.id, user.email);
    onChange({ all: false, ids });
  };
  const pages = Math.max(1, Math.ceil(result.total / result.pageSize));

  return (
    <div className="form-card">
      <h3>Cui trimiți</h3>
      <p className="form-hint gift-hint">
        Apar doar conturile fără abonament activ. Cele în perioada de probă pot primi cadoul, iar cele dezabonate de la oferte lipsesc.
      </p>
      <div className="toolbar">
        <label className="search-field">
          <FiSearch />
          <input
            className="search-input"
            aria-label="Caută destinatari"
            placeholder="Caută după nume sau email…"
            value={search}
            onChange={(e) => changeFilter(() => setSearch(e.target.value))}
          />
        </label>
        <div className="filter-group">
          <label htmlFor="gift-segment">Arată</label>
          <select id="gift-segment" value={segment} onChange={(e) => changeFilter(() => setSegment(e.target.value))}>
            {SEGMENTS.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        <label className="gift-check">
          <input
            type="checkbox"
            checked={selection.all}
            disabled={!result.total}
            onChange={(e) =>
              onChange(
                e.target.checked
                  ? { all: true, segment, search, total: result.total, ids: new Map() }
                  : { all: false, ids: new Map() }
              )
            }
          />
          Toți cei {result.total.toLocaleString('ro-RO')} din listă
        </label>
      </div>
      {state.error ? <div className="form-error" role="alert">{state.error}</div> : null}
      <div className="table-wrap" aria-busy={state.loading}>
        <table>
          <thead>
            <tr>
              <th><span className="sr-only">Alege</span></th>
              <th>Utilizator</th>
              <th>Abonament</th>
              <th>Ultimul cadou trimis</th>
            </tr>
          </thead>
          <tbody>
            {result.items.map((user) => (
              <tr key={user.id}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Alege ${user.email}`}
                    checked={selection.all || selection.ids.has(user.id)}
                    disabled={selection.all}
                    onChange={() => toggle(user)}
                  />
                </td>
                <td>
                  <div className="td-user">
                    <span className="td-user__name">{user.name || `Cont #${user.id}`}</span>
                    <span className="td-user__email">{user.email}</span>
                  </div>
                </td>
                <td>{user.hadPaid ? 'A expirat' : 'Nu a avut'}</td>
                <td className="td-date">{user.lastGiftAt ? new Date(user.lastGiftAt).toLocaleDateString('ro-RO') : '–'}</td>
              </tr>
            ))}
            {!result.items.length ? (
              <tr>
                <td colSpan={4} className="td-empty">{state.loading ? 'Se încarcă…' : 'Niciun cont fără abonament pentru filtrele alese.'}</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <div className="pagination">
        <button disabled={page <= 1 || state.loading} onClick={() => setPage(page - 1)}>← Înapoi</button>
        <span>Pagina {page} / {pages}</span>
        <button disabled={page >= pages || state.loading} onClick={() => setPage(page + 1)}>Înainte →</button>
      </div>
    </div>
  );
}

export default function GiftsPage() {
  const [draft, setDraft] = useState(readDraft);
  const [selection, setSelection] = useState({ all: false, ids: new Map() });
  const [testEmail, setTestEmail] = useState('');
  const [busy, setBusy] = useState('');
  const [feedback, setFeedback] = useState({ error: '', notice: '' });
  const [revision, setRevision] = useState(0);
  const operation = useRef(null);

  useEffect(() => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  }, [draft]);

  const set = (field) => (event) => setDraft((current) => ({ ...current, [field]: event.target.value }));
  const gift = { ...draft, days: Number(draft.days), linkDays: Number(draft.linkDays) };
  const count = selection.all ? selection.total : selection.ids.size;
  const ready = count > 0 && draft.subject.trim() && draft.heading.trim() && draft.body.trim() && gift.days >= 1;

  const run = useCallback(async (kind, action) => {
    setBusy(kind);
    setFeedback({ error: '', notice: '' });
    try {
      setFeedback({ error: '', notice: await action() });
    } catch (e) {
      setFeedback({ error: e.message, notice: '' });
    } finally {
      setBusy('');
    }
  }, []);

  const sendTest = () =>
    run('test', async () => {
      await adminApi.giftTest({ ...gift, email: testEmail.trim() });
      return `Am trimis un test la ${testEmail.trim()}. Butonul din el nu activează nimic.`;
    });

  const send = () => {
    const text = `Trimiți ${formatDays(gift.days)} de ${PLANS[gift.plan]} la ${people(count)}? Emailurile nu pot fi oprite după trimitere.`;
    if (!window.confirm(text)) return;
    const recipients = selection.all
      ? { all: true, segment: selection.segment, search: selection.search }
      : { userIds: [...selection.ids.keys()] };
    const payload = { ...gift, recipients };
    const fingerprint = JSON.stringify(payload);
    // O reîncercare după un răspuns pierdut nu trimite emailul de două ori.
    if (operation.current?.fingerprint !== fingerprint) operation.current = { fingerprint, id: crypto.randomUUID() };
    run('send', async () => {
      const { total } = await adminApi.sendGifts({ ...payload, operationId: operation.current.id });
      operation.current = null;
      setSelection({ all: false, ids: new Map() });
      setRevision((value) => value + 1);
      return `Se trimite la ${people(total)}. Urmărești mai jos cine a activat cadoul.`;
    });
  };

  return (
    <div className="page">
      <div className="page-header">
        <h1>Abonamente cadou</h1>
        <p>Oferă acces gratuit prin email. Fiecare persoană primește un link doar pentru contul ei, de folosit o singură dată.</p>
      </div>

      <div className="gift-editor">
        <div className="form-card">
          <h3>Emailul</h3>
          <div className="form-group">
            <label htmlFor="gift-subject">Subiect</label>
            <input id="gift-subject" maxLength={150} value={draft.subject} onChange={set('subject')} />
          </div>
          <div className="form-group">
            <label htmlFor="gift-heading">Titlul din email</label>
            <input id="gift-heading" maxLength={120} value={draft.heading} onChange={set('heading')} />
          </div>
          <div className="form-group">
            <label htmlFor="gift-body">Mesajul tău</label>
            <textarea id="gift-body" rows={11} maxLength={5000} value={draft.body} onChange={set('body')} />
            <span className="form-hint">
              Se completează singure: <code>{'{nume}'}</code>, <code>{'{abonament}'}</code>, <code>{'{perioada}'}</code>. Pentru text îngroșat scrie <code>**așa**</code>. Semnătura „Cu calm, Dan” este deja în email.
            </span>
          </div>
          <div className="gift-fields">
            <div className="form-group">
              <label htmlFor="gift-plan">Abonament</label>
              <select id="gift-plan" value={draft.plan} onChange={set('plan')}>
                {Object.entries(PLANS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label htmlFor="gift-days">Zile de acces</label>
              <input id="gift-days" type="number" min="1" max="365" list="gift-periods" value={draft.days} onChange={set('days')} />
              <datalist id="gift-periods">{PERIODS.map((days) => <option key={days} value={days} />)}</datalist>
            </div>
            <div className="form-group">
              <label htmlFor="gift-link-days">Linkul expiră după (zile)</label>
              <input id="gift-link-days" type="number" min="1" max="90" value={draft.linkDays} onChange={set('linkDays')} />
            </div>
            <div className="form-group">
              <label htmlFor="gift-button">Textul butonului</label>
              <input id="gift-button" maxLength={40} value={draft.buttonLabel} onChange={set('buttonLabel')} />
            </div>
          </div>
          <form
            className="gift-test"
            onSubmit={(event) => {
              event.preventDefault();
              sendTest();
            }}
          >
            <div className="form-group">
              <label htmlFor="gift-test-email">Trimite-ți un test</label>
              <input id="gift-test-email" type="email" required placeholder="adresa ta de email" value={testEmail} onChange={(e) => setTestEmail(e.target.value)} />
            </div>
            <button className="btn" disabled={Boolean(busy)}>{busy === 'test' ? 'Se trimite…' : 'Trimite testul'}</button>
          </form>
        </div>
        <Preview draft={draft} />
      </div>

      <Recipients selection={selection} onChange={setSelection} revision={revision} />

      <div className="gift-send">
        <div>
          {feedback.error ? <p className="gift-send__error" role="alert">{feedback.error}</p> : null}
          {feedback.notice ? <p role="status">{feedback.notice}</p> : null}
          {!feedback.error && !feedback.notice ? (
            <p className="muted">{count ? `${formatDays(gift.days)} de ${PLANS[gift.plan]} pentru ${people(count)}.` : 'Alege cel puțin o persoană din listă.'}</p>
          ) : null}
        </div>
        <button className="btn btn-primary" disabled={!ready || Boolean(busy)} onClick={send}>
          <FiSend /> {busy === 'send' ? 'Se pregătește…' : count ? `Trimite la ${people(count)}` : 'Trimite'}
        </button>
      </div>

      <GiftHistory revision={revision} />
    </div>
  );
}
