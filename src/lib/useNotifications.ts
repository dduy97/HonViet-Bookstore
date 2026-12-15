import { useEffect } from 'react';
import { useStore } from '../context/StoreContext';
import { useApi } from './useApi';
import { api } from './api';

export interface AccountNotice {
  id: string;
  kind: string;
  title: string;
  body: string;
  href: string;
  createdAt: string;
  readAt: string | null;
}
export function useNotifications() {
  const { user, authLoading } = useStore();
  const result = useApi<{ userId: string; items: AccountNotice[]; unread: number }>(
    !authLoading && user ? '/account/notifications?scope=' + encodeURIComponent(user.id) : null,
  );
  const { reload } = result;
  useEffect(() => {
    if (!user || authLoading) return;
    const refresh = () => {
      if (!document.hidden) reload();
    };
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    window.addEventListener('honviet:notifications', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('honviet:notifications', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [user?.id, authLoading, reload]);
  return {
    ...result,
    data: !authLoading && user && result.data?.userId === user.id ? result.data : null,
  };
}
export async function markNotificationsRead(ids: string[]) {
  if (!ids.length) return;
  await api('/account/notifications/read', { method: 'POST', body: JSON.stringify({ ids }) });
  window.dispatchEvent(new Event('honviet:notifications'));
}
