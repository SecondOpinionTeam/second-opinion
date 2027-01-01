// The page that sent someone to sign in, if any. It is one of ours by name, never an address from the
// link, so nobody can make a link that leads from our sign-in to another website.
export function nextPage(): '/ask' | undefined {
  return new URLSearchParams(window.location.search).get('next') === 'ask' ? '/ask' : undefined;
}
