import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Webhook } from 'standardwebhooks';

// A small stand-in for the accounts service, because the checks on GitHub don't run Supabase.
// It has the same addresses and answers as the real one, but the code is always this.
export const testCode = '123456';
export const hookSecret = Buffer.from('test-secret-of-at-least-32-characters').toString('base64');

// What the real one sends to our backend when someone asks for a code.
export function codeMessage(email: string, kind = 'magiclink', signedAt = new Date()) {
  const body = JSON.stringify({
    user: { id: randomUUID(), email },
    email_data: { token: testCode, email_action_type: kind },
  });
  const id = randomUUID();
  const headers = {
    'Content-Type': 'application/json',
    'webhook-id': id,
    'webhook-timestamp': String(Math.floor(signedAt.getTime() / 1000)),
    'webhook-signature': new Webhook(hookSecret).sign(id, signedAt, body),
  };
  return { body, headers };
}

async function read(request: IncomingMessage) {
  let text = '';
  for await (const chunk of request) text += chunk;
  return text ? JSON.parse(text) : {};
}

export async function startAccounts(port = 0, backend = '') {
  const people = new Map<string, string>();
  const signIns = new Map<string, { id: string; email: string }>();

  function signIn(email: string) {
    const id = people.get(email) ?? randomUUID();
    people.set(email, id);
    const token = `test.${randomUUID()}.token`;
    signIns.set(token, { id, email });
    return { id, token };
  }

  const server = createServer(async (request, response) => {
    const answer = (status: number, body: unknown = {}) => {
      response.writeHead(status, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(body));
    };
    const refuse = (code: string) => answer(403, { code: 403, error_code: code, msg: code });
    const { pathname } = new URL(request.url ?? '/', 'http://accounts');
    const token = request.headers.authorization?.replace('Bearer ', '') ?? '';

    if (pathname === '/auth/v1/otp') {
      const { email } = await read(request);
      const message = codeMessage(email, people.has(email) ? 'magiclink' : 'signup');
      const reply = await fetch(`${backend}/v1/hooks/send-email`, { method: 'POST', ...message });
      const { error } = await reply.json();
      if (!error) return answer(200);
      return answer(error.http_code, { code: error.http_code, msg: error.message });
    }
    if (pathname === '/auth/v1/verify') {
      const { email, token: code } = await read(request);
      if (code !== testCode) return refuse('otp_expired');
      const signedIn = signIn(email);
      return answer(200, {
        access_token: signedIn.token,
        refresh_token: randomUUID(),
        token_type: 'bearer',
        expires_in: 3600,
        user: { id: signedIn.id, email },
      });
    }
    const person = signIns.get(token);
    if (!person) return refuse('session_not_found');
    if (pathname === '/auth/v1/user') return answer(200, person);
    if (pathname === '/auth/v1/logout') {
      signIns.delete(token);
      response.writeHead(204).end();
      return;
    }
    answer(404);
  });

  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    signIn,
    signOut: (token: string) => signIns.delete(token),
    stop: () => {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

// The browser tests run this file on its own: node accounts.ts <port> <address of the backend>
if (import.meta.main) await startAccounts(Number(process.argv[2]), process.argv[3]);
