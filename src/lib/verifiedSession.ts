import type { Auth, User } from "firebase/auth";

// reload() updates the account, but a cached ID token can still say
// email_verified=false. Both Firestore and /api/media use the token.
export async function refreshVerifiedSession(auth: Auth, user: User): Promise<boolean> {
  await user.reload();
  if (auth.currentUser !== user) throw new Error("The signed-in account changed.");
  if (!user.emailVerified) return false;

  const { claims } = await user.getIdTokenResult(true);
  if (auth.currentUser !== user || claims.email_verified !== true) {
    throw new Error("The verified session is not ready yet.");
  }
  return true;
}
