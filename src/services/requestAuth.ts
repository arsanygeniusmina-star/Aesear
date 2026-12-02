import { auth } from '../firebase/config.ts';

/** Returns the current Firebase ID token as an Authorization header. */
export async function getFirebaseAuthHeaders(): Promise<{ Authorization: string }> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in to ARSEAR before using its AI and voice services.');
  }
  return { Authorization: 'Bearer ' + await user.getIdToken() };
}
