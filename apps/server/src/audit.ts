// Append-only audit trail of admin, device and system actions. Details hold ids and counts, never content.
import type { Sql } from './app.ts';

export type AuditEntry = {
  actor: 'owner' | 'device' | 'system';
  action: string;
  userId?: number | null;
  personId?: number | null;
  installationId?: number | null;
  details?: Record<string, unknown>;
};

export async function audit(sql: Sql, e: AuditEntry, { required = false } = {}) {
  const write = sql`insert into audit_log (actor, action, user_id, person_id, installation_id, details)
    values (${e.actor}, ${e.action}, ${e.userId ?? null}, ${e.personId ?? null}, ${e.installationId ?? null}, ${sql.json((e.details ?? {}) as any)})`;
  if (required) await write;
  else await write.catch((err) => console.error('audit write failed', err.message));
}
