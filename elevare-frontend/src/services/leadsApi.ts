/* Super Admin only (the "leads" page can't be granted to a role yet); the server enforces it */
import {request} from '@/lib/http';
import type {Lead, LeadStatus} from '@/types/admin';

const base = '/admin/leads';

export const leadsApi = {
  /* newest first; `before` (an ISO date) pages back through older ones */
  list: (q: {status?: LeadStatus; before?: string; limit?: number}, signal?: AbortSignal) => {
    const params = new URLSearchParams();
    if (q.status) params.set('status', q.status);
    if (q.before) params.set('before', q.before);
    if (q.limit) params.set('limit', String(q.limit));
    const qs = params.toString();
    return request<{leads: Lead[]}>(qs ? `${base}?${qs}` : base, {signal}).then(r => r.leads);
  },
  setStatus: (id: string, status: LeadStatus) =>
    request<{lead: Lead}>(`${base}/${encodeURIComponent(id)}`, {method: 'PATCH', body: {status}}).then(r => r.lead)
};
