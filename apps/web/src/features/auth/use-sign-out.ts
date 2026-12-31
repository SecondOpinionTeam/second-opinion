import { forgetDraft } from '../ask/draft';
import { accounts } from './accounts';
import { useForm } from './use-form';

export function useSignOut() {
  const { busy, errors, run } = useForm<'form'>();
  const signOut = () =>
    run({}, 'form', async () => {
      // Only this browser. Other devices stay signed in.
      const { error } = await accounts().signOut({ scope: 'local' });
      if (error) throw error;
      forgetDraft();
      // Loads the page completely, so nothing private stays in memory for the next person.
      window.location.replace('/');
    });
  return { signOut, busy, error: errors.form };
}
