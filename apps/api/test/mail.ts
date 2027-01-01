import type { AddressInfo } from 'node:net';
import { createServer, type Socket } from 'node:net';

// A small stand-in for the email service. It keeps the emails instead of sending them. How it treats
// one depends on the start of the address:
//   refused...  says no, so the email is definitely not sent
//   lost...     breaks the connection after taking the email, so nobody can know
export async function startMail(port = 0) {
  const emails: { to: string; text: string }[] = [];
  const sockets = new Set<Socket>();

  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});
    let to = '';
    let content: string | null = null;
    let rest = '';
    const say = (line: string) => socket.write(`${line}\r\n`);
    say('220 ready');
    socket.on('data', (data) => {
      const lines = (rest + data).split('\r\n');
      rest = lines.pop() ?? '';
      for (const line of lines) {
        if (content !== null && line !== '.') {
          content += `${line}\n`;
        } else if (content !== null) {
          emails.push({ to, text: content });
          content = null;
          if (to.startsWith('lost')) socket.destroy();
          else say('250 saved');
        } else if (line.startsWith('RCPT TO:')) {
          to = line.slice('RCPT TO:<'.length, line.indexOf('>'));
          say(to.startsWith('refused') ? '550 no such person' : '250 fine');
        } else if (line === 'DATA') {
          content = '';
          say('354 go on');
        } else if (line === 'QUIT') {
          socket.end('221 bye\r\n');
        } else {
          say('250 fine');
        }
      }
    });
  });

  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  return {
    url: `smtp://127.0.0.1:${(server.address() as AddressInfo).port}`,
    emails,
    stop: () => {
      for (const socket of sockets) socket.destroy();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

// The browser tests run this file on its own: node mail.ts <port>
if (import.meta.main) await startMail(Number(process.argv[2]));
