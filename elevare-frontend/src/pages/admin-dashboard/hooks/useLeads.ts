import {useCallback, useState} from 'react';
import {useQuery} from '@/hooks/useQuery';
import {useToast} from '@/hooks/useToast';
import {errorMessage} from '@/lib/http';
import {leadsApi} from '@/services/leadsApi';
import type {Lead, LeadStatus} from '@/types/admin';

export const LEADS_PAGE = 50;

/* the newest leads (optionally of one status), "Load older" for more, and status changes */
export function useLeads(status: LeadStatus | undefined) {
  const toast = useToast();
  const {data, error, loading, reload, setData} = useQuery(`admin-leads:${status ?? 'all'}`, signal =>
    leadsApi.list({status, limit: LEADS_PAGE}, signal)
  );
  /* the last lead when an older page came back short (nothing older): hides "Load older" until the list changes */
  const [endedAt, setEndedAt] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const loadOlder = useCallback(async () => {
    const last = data?.[data.length - 1];
    if (!last) return;
    setLoadingMore(true);
    try {
      const older = await leadsApi.list({status, before: last.receivedAt, limit: LEADS_PAGE});
      setData(list => [...(list ?? []), ...older.filter(o => !list?.some(l => l._id === o._id))]);
      if (older.length < LEADS_PAGE) setEndedAt((older[older.length - 1] ?? last)._id);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setLoadingMore(false);
    }
  }, [data, status, setData, toast]);

  const setStatus = useCallback(
    async (lead: Lead, next: LeadStatus) => {
      try {
        const saved = await leadsApi.setStatus(lead._id, next);
        /* with a status filter, a lead that no longer matches leaves the list */
        setData(list =>
          status && saved.status !== status
            ? list?.filter(l => l._id !== saved._id)
            : list?.map(l => (l._id === saved._id ? saved : l))
        );
        toast.success(`Lead marked “${next}”.`);
      } catch (e) {
        toast.error(errorMessage(e));
      }
    },
    [status, setData, toast]
  );

  const more = !!data && data.length >= LEADS_PAGE && data[data.length - 1]._id !== endedAt;
  return {leads: data, error, loading, reload, more, loadOlder, loadingMore, setStatus};
}
