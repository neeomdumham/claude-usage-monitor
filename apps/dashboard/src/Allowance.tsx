import { useEffect, useId, useRef, useState, type Ref } from 'react';
import { Meter } from './Meter.tsx';
import { ago, call, formatDateTime, isUnlabeled, pace, until, type AccountCard, type AccountEstimates, type Meter as Reading, type Overview } from './lib.ts';
import { Loading } from './ui.tsx';

const columns = 'grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.15fr)] md:items-center';
const statuses = [
  { label: 'Limit reached', color: 'text-limit' },
  { label: 'Projected to run out before reset', color: 'text-ahead' },
  { label: 'Check readings', color: 'text-muted' },
  { label: 'Current readings', color: 'text-fill' },
];

function readingState(reading: Reading | undefined, now: number) {
  if (!reading || reading.expired || reading.resetsAt <= now || reading.stale) return 2;
  if (reading.usedPercentage >= 100) return 0;
  return pace(reading, now)?.hitsLimitAt ? 1 : 3;
}

export function Allowance({ data, accountId, teamId }: { data: Overview; accountId: string; teamId: string }) {
  const now = Date.now() / 1000;
  const [expanded, setExpanded] = useState(accountId);
  const target = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (accountId) target.current?.focus(); }, [accountId]);

  const rows = data.accounts.map((card) => {
    const five = data.meters.find((m) => m.accountId === card.id && m.meterKey === 'five_hour');
    const week = data.meters.find((m) => m.accountId === card.id && m.meterKey === 'seven_day');
    const fiveState = readingState(five, now), weekState = readingState(week, now);
    const status = Math.min(fiveState, weekState);
    const affected = status === 3 ? '' : fiveState === weekState ? 'Both windows' : fiveState < weekState ? '5-hour allowance' : 'Weekly allowance';
    return { card, five, week, status, affected };
  }).sort((a, b) => a.status - b.status || a.card.label.localeCompare(b.card.label));

  if (!rows.length) return (
    <p className="border-y border-rule py-5 text-sm text-muted">No Claude accounts in this view. Accounts appear when a device reports its Claude account. <a href="#/accounts" className="font-medium text-ink underline">View Claude accounts</a></p>
  );

  return (
    <div className="border-y border-rule">
      <div className={`hidden bg-band px-4 py-2.5 text-xs font-medium text-muted md:grid ${columns}`} aria-hidden="true">
        <span>Account</span><span>5-hour allowance</span><span>Weekly allowance</span><span>Status</span>
      </div>
      <ul className="divide-y divide-rule border-rule md:border-t" role="list">
        {rows.map(({ card, five, week, status, affected }) => {
          const id = String(card.id ?? 'none');
          return <AccountRow key={id} card={card} five={five} week={week} status={statuses[status]} affected={affected}
            open={expanded === id} onToggle={() => setExpanded(expanded === id ? '' : id)}
            target={accountId === id ? target : undefined} tz={data.policy.data.displayTimezone} now={now} teamId={teamId} />;
        })}
      </ul>
    </div>
  );
}

function AccountRow({ card, five, week, status, affected, open, onToggle, target, tz, now, teamId }: {
  card: AccountCard; five?: Reading; week?: Reading; status: typeof statuses[number]; affected: string;
  open: boolean; onToggle: () => void; target?: Ref<HTMLButtonElement>; tz: string; now: number; teamId: string;
}) {
  const details = useId();
  return (
    <li>
      <div className={`grid ${columns} px-1 py-4 md:px-4`}>
        <div className="col-span-2 min-w-0 md:col-span-1">
          <h2 className="wrap-break-word text-base font-semibold leading-tight">{card.label}</h2>
          <p className="mt-0.5 text-xs text-muted">{card.teamName ?? (card.id === null ? 'Account unknown' : 'Shared')}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <button ref={target} type="button" aria-expanded={open} aria-controls={details} onClick={onToggle}
              className="inline-flex min-h-8 scroll-mt-32 items-center gap-1.5 font-medium text-ink underline-offset-4 hover:underline">
              <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" className={open ? 'rotate-90' : ''}><path d="m6 4 4 4-4 4" /></svg>
              {open ? 'Hide allowance details' : 'View allowance details'}<span className="sr-only"> for {card.label}</span>
            </button>
            {isUnlabeled(card.label) && <a href="#/accounts" className="underline underline-offset-4">Name account</a>}
          </div>
        </div>
        <WindowReading label="5-hour allowance" reading={five} tz={tz} now={now} />
        <WindowReading label="Weekly allowance" reading={week} tz={tz} now={now} />
        <div className="col-span-2 min-w-0 md:col-span-1">
          <span className="sr-only">Status </span>
          <p className={`text-sm font-medium ${status.color}`}>{status.label}</p>
          {affected && <p className="mt-1 text-xs text-muted">{affected}</p>}
        </div>
      </div>
      <div id={details} hidden={!open} className="px-1 pb-5 md:px-4">
        {open && (
          <>
            <div className="grid gap-4 md:grid-cols-2">
              {five && <Meter m={five} tz={tz} />}
              {week && <Meter m={week} tz={tz} />}
            </div>
            {!five && !week && <p className="text-sm text-muted">Readings appear after a device uses Claude Code on this account.</p>}
            {((five && !five.expired) || (week && !week.expired)) && (
              <Estimates key={`${teamId}:${five?.observedAt}:${week?.observedAt}`} card={card} teamId={teamId} />
            )}
          </>
        )}
      </div>
    </li>
  );
}

function WindowReading({ label, reading, tz, now }: { label: string; reading?: Reading; tz: string; now: number }) {
  const reset = reading ? new Date(reading.resetsAt * 1000).toISOString() : '';
  const expired = reading && (reading.expired || reading.resetsAt <= now);
  return (
    <div className="min-w-0 text-sm">
      <p className="mb-1 text-xs font-medium text-muted md:sr-only">{label}</p>
      {!reading ? <p className="text-muted">No reading yet</p> : expired ? (
        <>
          <p className="font-medium">Awaiting a new reading</p>
          <p className="mt-1 text-xs text-muted">Reset <time dateTime={reset}>{formatDateTime(reset, tz)}</time></p>
        </>
      ) : (
        <>
          <p><strong className="text-xl font-semibold tabular-nums">{Math.round(reading.usedPercentage)}%</strong> <span className="text-muted">used</span></p>
          <p className="mt-0.5 text-xs text-muted">Resets in {until(reading.resetsAt, now)}</p>
          <time className="block text-xs text-muted" dateTime={reset}>{formatDateTime(reset, tz)}</time>
          {reading.stale && <p className="mt-1 text-xs text-ahead">Last read {ago(reading.observedAt, now * 1000)}</p>}
        </>
      )}
    </div>
  );
}

function Estimates({ card, teamId }: { card: AccountCard; teamId: string }) {
  const [estimates, setEstimates] = useState<AccountEstimates | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(15_000)]);
    const query = teamId ? `?teamId=${encodeURIComponent(teamId)}` : '';
    call<AccountEstimates>(`/api/dashboard/accounts/${card.id ?? 'none'}/estimates${query}`, 'GET', undefined, signal)
      .then((r) => { if (r.status === 200 && r.data) setEstimates(r.data); else setFailed(true); })
      .catch(() => { if (!abort.signal.aborted) setFailed(true); });
    return () => abort.abort();
  }, [card.id, teamId, attempt]);

  if (!estimates) return <div className="mt-3"><Loading label="Loading contribution estimates…" error={failed ? 'Could not load contribution estimates.' : undefined}
    retry={() => { setFailed(false); setAttempt((n) => n + 1); }} /></div>;
  const { people, otherTeams } = estimates;
  if (!people.length && !otherTeams) return null;
  const pts = (n: number) => `≈${n < 1 && n > 0 ? '<1' : Math.round(n)} pts`;
  return (
    <div className="mt-3">
      <ul aria-label={`Estimated points per person on ${card.label}`} className="flex flex-wrap gap-x-6 gap-y-1.5 text-sm">
        {people.map((p) => (
          <li key={p.personId ?? p.name}>
            {p.personId ? <a className="font-medium hover:underline" href={`#/people/${p.personId}`}>{p.name}</a> : <span className="font-medium">{p.name}</span>}
            <span className="ml-1.5 text-muted">
              {[p.ptsWeek !== null && `${pts(p.ptsWeek)} this week`, p.pts5h !== null && `${pts(p.pts5h)} in 5h`].filter(Boolean).join(', ')}
            </span>
          </li>
        ))}
        {otherTeams && <li className="text-muted">Other teams <span>{pts(otherTeams.ptsWeek)} this week</span></li>}
      </ul>
      <p className="mt-1 text-xs text-muted">Estimated from each person’s share of this account’s API-price usage. Claude reports allowance for the whole account.</p>
    </div>
  );
}
