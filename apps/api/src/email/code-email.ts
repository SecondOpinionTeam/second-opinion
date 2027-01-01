import type { Email } from './mailer.js';

// The email with a sign-in code. The code is always six digits, so it is safe inside the HTML.
export function codeEmail(to: string, code: string): Email {
  const use = 'Type it on the Second Opinion page to sign in. It works for 10 minutes.';
  const warning = 'Never share this code. If you didn’t ask for it, you can ignore this email.';
  return {
    to,
    subject: `${code} is your Second Opinion code`,
    text: `Your code is ${code}\n\n${use}\n\n${warning}\n`,
    html: `<h1>Your code is ${code}</h1>\n<p>${use}</p>\n<p>${warning}</p>\n`,
  };
}
