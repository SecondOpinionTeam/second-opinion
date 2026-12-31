const key = 'second-opinion-code-step';
// As long as a code works. The same time is in supabase/config.toml.
const tenMinutes = 10 * 60_000;

type CodeStep = {
  start: 'sign-in' | 'create';
  name: string;
  agreed: boolean;
  // Where the code went, when, and when another one is allowed.
  sent: { to: string; at: number; nextAt: number };
};

// Remembers that this tab is waiting for a code, so loading the page again doesn't lose it. Phones
// do that by themselves when someone goes to read their email. Never holds the code itself.
export function rememberCodeStep(step: CodeStep) {
  try {
    sessionStorage.setItem(key, JSON.stringify(step));
  } catch {
    // The browser doesn't allow it. Signing in still works without.
  }
}

export function forgetCodeStep() {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // Nothing was remembered.
  }
}

export function readCodeStep(): CodeStep | null {
  try {
    const step: CodeStep | null = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (step && Date.now() - step.sent.at < tenMinutes) return step;
  } catch {
    // It can't be read, so start again.
  }
  forgetCodeStep();
  return null;
}
