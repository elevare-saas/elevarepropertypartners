/* Leads: the enquiries the website records when a visitor sends a message about a home (WhatsApp or Copy).
   Super Admins only (backend/src/routes/leads.ts); newest first, filtered by status, older ones page in. */
import {useState} from 'react';
import {Alert, Badge, Btn, Card, Select} from '@/components/admin/kit';
import {useSearchParam} from '@/hooks/useRouter';
import {cx, thb, when} from '@/lib/format';
import {errorMessage} from '@/lib/http';
import type {Lead, LeadStatus} from '@/types/admin';
import {useLeads} from '@/pages/admin-dashboard/hooks/useLeads';

const STATUSES: LeadStatus[] = ['new', 'contacted', 'closed'];
const STATUS_LABEL: Record<LeadStatus, string> = {new: 'New', contacted: 'Contacted', closed: 'Closed'};
const CHANNEL_LABEL: Record<string, string> = {whatsapp: 'WhatsApp', copy: 'Copied message'};
const isStatus = (v: string | null): v is LeadStatus => STATUSES.includes(v as LeadStatus);

export default function LeadsPanel() {
  const [param, setParam] = useSearchParam('leadStatus');
  const status = isStatus(param) ? param : undefined;
  const {leads, error, loading, reload, more, loadOlder, loadingMore, setStatus} = useLeads(status);

  return (
    <section className="grid gap-[22px]">
      <div className="flex items-end justify-between gap-[16px] flex-wrap">
        <div>
          <h1 className="text-[clamp(32px,5vw,44px)]">Leads</h1>
          <p className="text-muted m-0 mt-[4px] text-[14px]">
            Enquiries from the website, newest first: recorded when a visitor sends their message on WhatsApp or copies
            it. The conversation itself happens on WhatsApp.
          </p>
        </div>
        <div className="flex gap-[8px] items-center">
          <Select
            value={status ?? 'all'}
            onChange={e => setParam(e.target.value === 'all' ? null : e.target.value)}
            aria-label="Status"
            className="w-auto"
          >
            <option value="all">Every status</option>
            {STATUSES.map(s => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </Select>
          <Btn size="sm" onClick={reload} disabled={loading}>
            {loading && leads ? 'Refreshing…' : 'Refresh'}
          </Btn>
        </div>
      </div>

      {error && <Alert>{errorMessage(error)}</Alert>}
      {!leads && !error && <p className="text-muted">Loading leads…</p>}
      {leads && !leads.length && (
        <Card className="p-[28px] text-center text-muted">
          {status ? `No ${STATUS_LABEL[status].toLowerCase()} leads.` : 'No leads yet.'}
        </Card>
      )}

      <ul className="list-none m-0 p-0 grid gap-[10px]">
        {leads?.map(l => (
          <li key={l._id}>
            <LeadCard lead={l} onStatus={next => setStatus(l, next)} />
          </li>
        ))}
      </ul>

      {more && (
        <Btn className="justify-self-center" disabled={loadingMore} onClick={() => void loadOlder()}>
          {loadingMore ? 'Loading…' : 'Load older leads'}
        </Btn>
      )}
    </section>
  );
}

function LeadCard({lead: l, onStatus}: {lead: Lead; onStatus: (s: LeadStatus) => Promise<void>}) {
  const [saving, setSaving] = useState(false);
  const homes = l.listings?.length ? l.listings : l.listing ? [{name: l.listing, ref_code: l.listing_ref}] : [];
  const facts = [
    l.mode && (l.mode === 'buy' ? 'To buy' : 'To rent'),
    l.area && l.area !== 'any' && l.area,
    typeof l.budget_thb === 'number' && `budget ${thb(l.budget_thb)}${l.mode === 'buy' ? '' : '/mo'}`,
    l.viewing && [l.viewing, l.day, l.time].filter(Boolean).join(' ')
  ].filter(Boolean);

  return (
    <Card className={cx('p-[14px] grid gap-[8px]', l.status === 'new' && 'border-violet')}>
      <div className="flex items-center gap-[8px] flex-wrap">
        <b className="text-[15px]">{l.name || 'No name given'}</b>
        {l.contact && <span className="text-[13px] text-muted">{l.contact}</span>}
        {l.channel && <Badge tone="violet">{CHANNEL_LABEL[l.channel] ?? l.channel}</Badge>}
        {l.ref && (
          <span className="font-mono text-[12px] text-faint" title="Reference code on the visitor’s message">
            {l.ref}
          </span>
        )}
        <Select
          value={l.status}
          disabled={saving}
          aria-label="Lead status"
          className="ml-auto w-auto py-[6px] text-[13px]"
          onChange={async e => {
            setSaving(true);
            await onStatus(e.target.value as LeadStatus);
            setSaving(false);
          }}
        >
          {STATUSES.map(s => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </Select>
      </div>
      {!!homes.length && (
        <div className="text-[13.5px] grid gap-[2px]">
          {homes.map((h, i) => (
            <span key={i}>
              {h.ref_code && (
                <span className="font-mono text-[12px] font-semibold bg-surface-2 border border-line rounded-[6px] py-[1px] px-[6px] mr-[6px]">
                  {h.ref_code}
                </span>
              )}
              {h.name ?? 'Unknown home'}
            </span>
          ))}
        </div>
      )}
      {!!facts.length && <div className="text-[13px] text-muted">{facts.join(' · ')}</div>}
      <div className="text-[12px] text-faint">
        Received {when(l.receivedAt)}
        {l.updatedAt ? ` · updated ${when(l.updatedAt)}${l.updatedBy ? ` by ${l.updatedBy}` : ''}` : ''}
      </div>
      {l.message && (
        <details className="text-[13px]">
          <summary className="cursor-pointer text-muted hover:text-ink">Their message</summary>
          <p className="m-0 mt-[8px] whitespace-pre-wrap text-ink bg-surface-2 border border-line rounded-[10px] p-[12px]">
            {l.message}
          </p>
        </details>
      )}
    </Card>
  );
}
