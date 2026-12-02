import { auth } from '../firebase/config.ts';

/** Returns the current Firebase ID token as an Authorization header. */
export async function getFirebaseAuthHeaders(): Promise<{ Authorization: string }> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Guest session is not ready yet. Reload ARSEAR and try again.');
  }
  return { Authorization: 'Bearer ' + await user.getIdToken() };
}
