import { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../api';
import { useInitialLoad } from '../hooks/useInitialLoad';
import { PLANS, formatDays, people } from '../utils/gifts';

const POLL_MS = 3000;
// Eticheta și culoarea folosite deja în panou pentru stări asemănătoare.
const STATUS = {
  queued: ['În așteptare', 'closed'],
  sending: ['Se trimite', 'in_progress'],
  sent: ['Trimis', 'new'],
  redeemed: ['Activat', 'resolved'],
  expired: ['Link expirat', 'closed'],
  failed: ['Netrimis', 'failed'],
  revoked: ['Retras', 'closed'],
};
const formatDate = (value) =>
  value ? new Date(value).toLocaleString('ro-RO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–';

function GiftItems({ campaignId, pending, onChanged }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(
    () =>
      adminApi
        .giftCampaign(campaignId)
        .then((data) => setItems(data.items))
        .catch((e) => setError(e.message)),
    [campaignId]
  );
  // `pending` scade pe măsură ce emailurile pleacă, deci lista se reîncarcă odată cu el.
  useEffect(() => {
    load();
  }, [load, pending]);

  const act = async (action, question) => {
    if (question && !window.confirm(question)) return;
    setError('');
    try {
      await action();
      await load();
      onChanged();
    } catch (e) {
      setError(e.message);
    }
  };

  if (!items) return <p className="muted">{error || 'Se încarcă…'}</p>;
  return (
    <>
      {error ? <div className="form-error" role="alert">{error}</div> : null}
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Persoană</th><th>Stare</th><th>Trimis</th><th>Activat</th><th>Acțiuni</th></tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const [label, badge] = STATUS[item.status];
              const canResend = ['sent', 'expired', 'failed', 'revoked'].includes(item.status);
              const canRevoke = ['queued', 'sent', 'failed'].includes(item.status);
              return (
                <tr key={item.id}>
                  <td>
                    <div className="td-user">
                      <span className="td-user__name">{item.name || `Cont #${item.userId}`}</span>
                      <span className="td-user__email">{item.email}</span>
                    </div>
                  </td>
                  <td>
                    <span className={`badge badge--${badge}`}>{label}</span>
                    {item.status === 'failed' && item.error ? <div className="books-error">{item.error}</div> : null}
                  </td>
                  <td className="td-date">{formatDate(item.sentAt)}</td>
                  <td className="td-date">{formatDate(item.redeemedAt)}</td>
                  <td>
                    <div className="gift-actions">
                      {canResend ? (
                        <button className="btn btn-sm" onClick={() => act(() => adminApi.resendGift(item.id), `Trimiți un link nou la ${item.email}? Cel vechi nu va mai funcționa.`)}>
                          Retrimite
                        </button>
                      ) : null}
                      {canRevoke ? (
                        <button className="btn btn-sm btn-ghost" onClick={() => act(() => adminApi.revokeGift(item.id), `Retragi cadoul pentru ${item.email}? Linkul nu va mai funcționa.`)}>
                          Retrage
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** Trimiterile anterioare și cine și-a activat cadoul. */
export default function GiftHistory({ revision }) {
  const [campaigns, setCampaigns] = useState(null);
  const [pause, setPause] = useState(null);
  const [error, setError] = useState('');
  const [continuing, setContinuing] = useState(false);
  const load = useCallback(
    () =>
      adminApi
        .giftCampaigns()
        .then((data) => {
          setCampaigns(data.campaigns);
          setPause(data.pause || null);
          setError('');
        })
        .catch((e) => setError(e.message)),
    []
  );
  useInitialLoad(load);
  useEffect(() => {
    if (revision) load();
  }, [revision, load]);

  const sending = Boolean(campaigns?.some((campaign) => campaign.pending > campaign.waiting));
  useEffect(() => {
    if (!sending) return undefined;
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [sending, load]);

  const sendRest = async () => {
    setContinuing(true);
    try {
      await adminApi.continueGifts();
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setContinuing(false);
    }
  };

  return (
    <section className="form-card">
      <h3>Trimiteri</h3>
      {error ? <div className="form-error" role="alert">{error}</div> : null}
      {pause ? (
        <div className="gift-pause" role="status">
          <span>
            <strong>Limita {pause.period === 'monthly' ? 'lunară' : 'zilnică'} de emailuri Resend a fost atinsă.</strong>{' '}
            {pause.waiting === 1 ? 'O persoană nu a primit încă emailul.' : `${people(pause.waiting)} nu au primit încă emailul.`}
          </span>
          <button className="btn btn-primary" onClick={sendRest} disabled={continuing}>
            {continuing ? 'Se pornește…' : 'Trimite restul'}
          </button>
        </div>
      ) : null}
      {campaigns?.length === 0 ? <p className="muted">Nu ai trimis încă niciun abonament cadou.</p> : null}
      {(campaigns || []).map((campaign) => (
        <details key={campaign.id} className="gift-campaign" name="gift-campaign">
          <summary>
            <span className="gift-campaign__title">{campaign.subject}</span>
            <span className="muted">
              {PLANS[campaign.plan]}, {formatDays(campaign.days)} · {formatDate(campaign.createdAt)}
            </span>
            <span className="gift-campaign__result">
              {campaign.pending
                ? campaign.pending > campaign.waiting
                  ? `Se trimite: ${campaign.total - campaign.pending} din ${campaign.total}`
                  : `${campaign.waiting} din ${campaign.total} în așteptare`
                : `${campaign.redeemed} din ${campaign.total} au activat${campaign.failed ? `, ${campaign.failed} netrimise` : ''}`}
            </span>
          </summary>
          <GiftItems campaignId={campaign.id} pending={campaign.pending} onChanged={load} />
        </details>
      ))}
    </section>
  );
}
