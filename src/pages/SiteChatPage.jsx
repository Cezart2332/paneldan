import { useCallback, useEffect, useRef, useState } from 'react';
import { FiCheckCircle, FiMail, FiRotateCcw, FiSearch, FiSend, FiTrash2 } from 'react-icons/fi';
import { adminApi } from '../api';
import { useInitialLoad } from '../hooks/useInitialLoad';
import '../site-chat.css';

const LIST_POLL_MS = 6000;
const THREAD_POLL_MS = 4000;

function fmtTime(value) {
  if (!value) return '';
  const d = new Date(value);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  return sameDay
    ? d.toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleString('ro-RO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export default function SiteChatPage() {
  const [filter, setFilter] = useState('open');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [list, setList] = useState({ conversations: [], unread: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // Conversatia aleasa ramane afisata si cand iese din filtrul curent (ex. dupa „Inchide”).
  const [picked, setPicked] = useState(null);

  useEffect(() => {
    const id = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(id);
  }, [search]);

  const loadList = useCallback(async () => {
    try {
      const params = {};
      if (filter !== 'all') params.status = filter;
      if (query) params.search = query;
      const res = await adminApi.siteChats(params);
      setList(res);
      setError('');
      // Bulina din meniu se actualizeaza imediat, nu la urmatoarea verificare.
      window.dispatchEvent(new CustomEvent('dfa:site-chat-unread', { detail: res.unread || 0 }));
    } catch (e) {
      setError(e?.message || 'Nu am putut încărca conversațiile.');
    } finally {
      setLoading(false);
    }
  }, [filter, query]);

  useInitialLoad(loadList);
  useEffect(() => {
    const id = setInterval(loadList, LIST_POLL_MS);
    return () => clearInterval(id);
  }, [loadList]);

  const selected = picked ? list.conversations.find((c) => c.id === picked.id) || picked : null;
  const selectedId = selected?.id ?? null;

  return (
    <div className="page">
      <div className="page-header">
        <h1>Chat site</h1>
        <p>
          Mesajele vizitatorilor de pe danfostanxios.ro. Cât timp panoul e deschis, pe site apari „Online acum”. Când nu ești în panou, primești mesajele pe email (SITE_CHAT_ADMIN_EMAIL).
          {list.unread ? ` ${list.unread} ${list.unread === 1 ? 'mesaj necitit' : 'mesaje necitite'}.` : ''}
        </p>
      </div>

      {error ? <div className="form-error">{error}</div> : null}

      <div className="sc-layout">
        <aside className="sc-list">
          <div className="sc-list__tools">
            <label className="search-field">
              <FiSearch />
              <input className="search-input" placeholder="Caută după nume sau email…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Caută conversații" />
            </label>
            <div className="sc-filter" role="tablist" aria-label="Filtru conversații">
              {[['open', 'Deschise'], ['closed', 'Închise'], ['all', 'Toate']].map(([id, label]) => (
                <button key={id} role="tab" aria-selected={filter === id} className={`sc-filter__btn${filter === id ? ' sc-filter__btn--active' : ''}`} onClick={() => setFilter(id)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          {loading ? (
            <div className="page-loading">Se încarcă…</div>
          ) : list.conversations.length ? (
            <ul className="sc-list__items">
              {list.conversations.map((c) => (
                <li key={c.id}>
                  <button className={`sc-item${c.id === selectedId ? ' sc-item--active' : ''}${c.unread ? ' sc-item--unread' : ''}`} onClick={() => setPicked(c)}>
                    <span className="sc-item__top">
                      <span className="sc-item__name">
                        {c.visitorOnline ? <span className="sc-dot" title="Pe site acum" /> : null}
                        {c.name}
                      </span>
                      <span className="sc-item__time">{fmtTime(c.lastMessageAt)}</span>
                    </span>
                    <span className="sc-item__preview">
                      {c.lastSender === 'admin' ? 'Tu: ' : ''}
                      {c.lastMessage}
                    </span>
                    {c.unread ? <span className="sc-item__badge">{c.unread}</span> : null}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="sc-empty">{filter === 'open' ? 'Nicio conversație deschisă.' : 'Nicio conversație.'}</p>
          )}
        </aside>

        <section className="sc-thread">
          {selected ? (
            <Thread key={selected.id} conversation={selected} onChanged={loadList} onDeleted={() => { setPicked(null); loadList(); }} />
          ) : (
            <p className="sc-empty sc-empty--center">Alege o conversație din stânga.</p>
          )}
        </section>
      </div>
    </div>
  );
}

function Thread({ conversation, onChanged, onDeleted }) {
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [status, setLocalStatus] = useState(conversation.status);
  const lastIdRef = useRef(0);
  const scrollRef = useRef(null);

  const merge = useCallback((incoming) => {
    if (!incoming.length) return;
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      const next = [...prev, ...incoming.filter((m) => !seen.has(m.id))].sort((a, b) => a.id - b.id);
      lastIdRef.current = next.at(-1)?.id ?? 0;
      return next;
    });
  }, []);

  const poll = useCallback(async () => {
    try {
      const res = await adminApi.siteChat(conversation.id, lastIdRef.current);
      if (res.messages.length) {
        merge(res.messages);
        onChanged(); // citirea schimbă contoarele din listă
      }
    } catch (e) {
      setError(e?.message || 'Nu am putut încărca mesajele.');
    }
  }, [conversation.id, merge, onChanged]);

  useInitialLoad(poll);
  useEffect(() => {
    const id = setInterval(poll, THREAD_POLL_MS);
    return () => clearInterval(id);
  }, [poll]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const send = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setError('');
    try {
      const res = await adminApi.siteChatReply(conversation.id, body);
      merge([res.message]);
      setDraft('');
      setLocalStatus('open');
      onChanged();
    } catch (e) {
      setError(e?.message || 'Mesajul nu a putut fi trimis.');
    } finally {
      setSending(false);
    }
  };

  const setStatus = async (next) => {
    try {
      await adminApi.siteChatStatus(conversation.id, next);
      setLocalStatus(next);
      onChanged();
    } catch (e) {
      setError(e?.message || 'Nu am putut schimba statusul.');
    }
  };

  const remove = async () => {
    if (!window.confirm(`Ștergi definitiv conversația cu ${conversation.name}? Mesajele nu mai pot fi recuperate.`)) return;
    try {
      await adminApi.deleteSiteChat(conversation.id);
      onDeleted();
    } catch (e) {
      setError(e?.message || 'Nu am putut șterge conversația.');
    }
  };

  return (
    <>
      <header className="sc-thread__head">
        <div>
          <h3>{conversation.name}</h3>
          <p className="muted">
            {conversation.email ? (
              <a className="contact-link" href={`mailto:${conversation.email}`}>
                <FiMail /> {conversation.email}
              </a>
            ) : (
              'fără email'
            )}
            {conversation.pageUrl ? ` · a scris de pe ${conversation.pageUrl}` : ''}
            {conversation.visitorOnline ? ' · pe site acum' : ''}
          </p>
        </div>
        <div className="sc-thread__actions">
          {status === 'open' ? (
            <button className="btn btn-ghost btn-sm" onClick={() => setStatus('closed')}>
              <FiCheckCircle /> Închide
            </button>
          ) : (
            <button className="btn btn-ghost btn-sm" onClick={() => setStatus('open')}>
              <FiRotateCcw /> Redeschide
            </button>
          )}
          <button className="btn btn-ghost btn-sm" onClick={remove} aria-label="Șterge conversația" title="Șterge conversația">
            <FiTrash2 />
          </button>
        </div>
      </header>

      <div className="sc-messages" ref={scrollRef} aria-live="polite">
        {messages.map((m) => (
          <div key={m.id} className={`sc-msg sc-msg--${m.sender}`}>
            <div className="sc-msg__bubble">
              <p>{m.body}</p>
              <span>{fmtTime(m.createdAt)}</span>
            </div>
          </div>
        ))}
      </div>

      {error ? <div className="form-error sc-error">{error}</div> : null}

      <div className="sc-reply">
        <textarea
          value={draft}
          rows={2}
          maxLength={2000}
          placeholder={conversation.email ? 'Scrie răspunsul… (dacă nu mai e pe site, îl primește și pe email)' : 'Scrie răspunsul…'}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          aria-label="Răspuns"
        />
        <button className="btn btn-primary" onClick={send} disabled={sending || !draft.trim()}>
          <FiSend /> {sending ? 'Se trimite…' : 'Trimite'}
        </button>
      </div>
    </>
  );
}
