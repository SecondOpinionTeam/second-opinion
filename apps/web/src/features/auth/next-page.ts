const pages = { ask: '/ask', apply: '/apply' } as const;

// The page that sent someone to sign in, if any. It is one of ours by name, never an address from the
// link, so nobody can make a link that leads from our sign-in to another website.
export function nextPage(): (typeof pages)[keyof typeof pages] | undefined {
  const name = new URLSearchParams(window.location.search).get('next');
  return name === 'ask' || name === 'apply' ? pages[name] : undefined;
}
