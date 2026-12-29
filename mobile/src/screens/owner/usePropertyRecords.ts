import { useEffect, useState } from 'react';
import type { PaginationMeta } from '../../context/PortalDataContext';
import type { PagedResponse } from '../../types/domain';

// Read a complete local snapshot without changing another tab's search or page.
export function usePropertyRecords<T extends {id: string}>(
  propertyId: string | undefined, items: T[], meta: PaginationMeta | undefined,
  search: (params: {propertyId: string; page: number; size: number}) => Promise<PagedResponse<T>>,
) {
  const needsFetch = Boolean(propertyId && (meta?.hasNext || meta?.filtered));
  const [attempt, setAttempt] = useState(0);
  const [snapshot, setSnapshot] = useState<{source:T[]; propertyId:string; records?:T[]}>();
  useEffect(() => {
    if (!needsFetch || !propertyId) return;
    let active = true;
    setSnapshot(undefined);
    async function load(id:string) {
      const rows = new Map<string,T>();
      let pages = 1;
      for (let start = 0; active && start < pages;) {
        const group = await Promise.all(Array.from({length: Math.min(3, pages - start)}, (_, i) =>
          search({propertyId:id, page:start + i, size:100})));
        if (!active) return;
        for (const [offset, result] of group.entries()) {
          if (result.page !== start + offset) throw new Error('Unexpected page');
          if (result.hasNext && result.page + 1 >= result.totalPages) throw new Error('Inconsistent pagination');
          for (const item of result.items) rows.set(item.id, item);
          pages = result.hasNext ? result.totalPages : result.page + 1;
          if (!result.hasNext) break;
        }
        start += group.length;
      }
      if (active) setSnapshot({source:items, propertyId:id, records:[...rows.values()]});
    }
    load(propertyId).catch(() => {
      if (active) setSnapshot({source:items, propertyId});
    });
    return () => { active = false; };
  }, [items, propertyId, needsFetch, search, attempt]);

  const current = needsFetch && snapshot?.propertyId === propertyId && snapshot?.source === items ? snapshot : undefined;
  return {
    records: current?.records ?? items,
    loading: needsFetch && !current,
    failed: Boolean(current && !current.records),
    retry: () => setAttempt(n => n + 1),
  };
}
