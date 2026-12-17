// Run with Node 22+ against the local Firebase Auth emulator:
// firebase emulators:exec --only auth --project demo-bau-connect "node --experimental-strip-types --test tests/verified-session.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { initializeApp, deleteApp } from "firebase/app";
import { applyActionCode, connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from "firebase/auth";
import { initializeApp as adminApp, deleteApp as deleteAdmin } from "firebase-admin/app";
import { getAuth as adminAuth } from "firebase-admin/auth";
import { refreshVerifiedSession } from "../src/lib/verifiedSession.ts";

const host = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host || "")) throw new Error("Local Auth emulator required");
const projectId = "demo-bau-connect";

for (const external of [false, true]) {
  test(external ? "verification in another browser" : "verification in the signup session", async (t) => {
    const name = randomUUID();
    const admin = adminApp({ projectId }, name);
    const client = initializeApp({ apiKey: "demo-key", projectId }, name);
    const auth = getAuth(client);
    connectAuthEmulator(auth, "http://" + host, { disableWarnings: true });
    const server = adminAuth(admin);
    const email = name + "@stu.bau.edu";
    const { user } = await createUserWithEmailAndPassword(auth, email, randomUUID());
    t.after(async () => {
      await server.deleteUser(user.uid);
      await Promise.all([deleteApp(client), deleteAdmin(admin)]);
    });
    assert.equal(await refreshVerifiedSession(auth, user), false);

    if (external) {
      await server.updateUser(user.uid, { emailVerified: true });
    } else {
      const link = await server.generateEmailVerificationLink(email);
      await applyActionCode(auth, new URL(link).searchParams.get("oobCode"));
    }
    // Reproduce the old behavior before exercising the fix.
    await user.reload();
    assert.equal(user.emailVerified, true);
    const stale = await server.verifyIdToken(await user.getIdToken(), true);
    assert.equal(stale.email_verified, false);

    assert.equal(await refreshVerifiedSession(auth, user), true);
    // Each parallel photo request uses getIdToken() without a force flag.
    await Promise.all(Array.from({ length: 6 }, async () => {
      const claims = await server.verifyIdToken(await user.getIdToken(), true);
      assert.equal(claims.uid, user.uid);
      assert.equal(claims.email_verified, true);
    }));
  });
}

test("a stale refreshed token or a changed account cannot authorize a profile", async () => {
  const user = {
    emailVerified: true,
    async reload() {},
    async getIdTokenResult(force) {
      assert.equal(force, true);
      return { claims: { email_verified: false } };
    },
  };
  const auth = { currentUser: user };
  await assert.rejects(refreshVerifiedSession(auth, user), /not ready/);
  user.getIdTokenResult = async () => {
    auth.currentUser = null;
    return { claims: { email_verified: true } };
  };
  await assert.rejects(refreshVerifiedSession(auth, user), /not ready/);
  await assert.rejects(refreshVerifiedSession(auth, user), /account changed/);
});
