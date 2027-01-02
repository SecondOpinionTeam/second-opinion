import { GoTrueClient, type Session } from '@supabase/auth-js';
import { useEffect, useState } from 'react';
import { BackendError, callBackend } from '../../lib/backend';
import { forgetDraft } from '../ask/draft';
import { forgetRole } from './role';

let client: GoTrueClient | undefined;

// The accounts service (Supabase). It sends the codes, and it remembers the sign-in in this
// browser, renews it and tells the other tabs when it changes.
export function accounts(): GoTrueClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('The website was built without its accounts settings');
  if (client) return client;
  client = new GoTrueClient({
    url: `${url}/auth/v1`,
    headers: { apikey: key },
    storageKey: 'second-opinion-sign-in',
    detectSessionInUrl: false,
  });
  // Runs in every open tab, whichever one signed out.
  client.onAuthStateChange((event) => {
    if (event !== 'SIGNED_OUT') return;
    forgetRole();
    forgetDraft();
  });
  return client;
}

// Null means signed out.
export function useSession(): Session | null | 'loading' {
  const [session, setSession] = useState<Session | null | 'loading'>('loading');
  useEffect(() => {
    const { data } = accounts().onAuthStateChange((_event, now) => setSession(now));
    return () => data.subscription.unsubscribe();
  }, []);
  return session;
}

// Like callBackend, but for private addresses: it also proves who is asking.
export async function callPrivate<T>(
  path: `/v1/${string}`,
  schema: { parse(data: unknown): T },
  init: RequestInit = {},
): Promise<T> {
  const { data, error } = await accounts().getSession();
  if (error) throw error;
  if (!data.session) throw new BackendError('UNAUTHENTICATED');
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${data.session.access_token}`);
  try {
    return await callBackend(path, schema, { ...init, headers });
  } catch (problem) {
    // The sign-in ended somewhere else, so forget it here too.
    if (problem instanceof BackendError && problem.code === 'UNAUTHENTICATED') {
      await accounts().signOut({ scope: 'local' });
    }
    throw problem;
  }
}
