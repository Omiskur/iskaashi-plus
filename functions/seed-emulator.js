"use strict";

const projectId = "demo-iskaashi";
if (process.env.GCLOUD_PROJECT && process.env.GCLOUD_PROJECT !== projectId) {
  throw new Error(`Refusing to seed non-local project ${process.env.GCLOUD_PROJECT}.`);
}

process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099";
process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8081";
process.env.FIREBASE_STORAGE_EMULATOR_HOST = "127.0.0.1:9199";
const admin = require("firebase-admin");
admin.initializeApp({ projectId, storageBucket: `${projectId}.firebasestorage.app` });

const db = admin.firestore();
const auth = admin.auth();
const testAccounts = [
  {
    email: "admin@example.test",
    password: "AdminLocal123!",
    profile: { name: "Maamule Tijaabo", role: "admin", roles: ["admin"], accountStatus: "active" },
  },
  {
    email: "member@example.test",
    password: "MemberLocal123!",
    profile: {
      name: "Xubin Tijaabo",
      role: "member",
      roles: ["member"],
      accountStatus: "active",
      applicationStatus: "approved",
      phone: "252615555555",
      memberId: "local-member",
    },
  },
];

async function seedAccount({ email, password, profile }) {
  let user;
  try { user = await auth.getUserByEmail(email); }
  catch (error) {
    if (error.code !== "auth/user-not-found") throw error;
    user = await auth.createUser({ email, password, displayName: profile.name });
  }
  await auth.updateUser(user.uid, { password, displayName: profile.name, disabled: false });
  await db.doc(`users/${user.uid}`).set({ ...profile, email }, { merge: true });
  console.log(`Seeded ${email}`);
}

(async () => {
  await Promise.all(testAccounts.map(seedAccount));
  await Promise.all([
    db.doc("settings/main").set({
      org: "Iskaashi Local",
      cur: "$",
      dueAmt: 0,
      dueDate: "",
      pStart: "",
      authMode: "phone",
      theme: "teal",
      chatBackground: "paper",
      chatWallpaper: null,
    }, { merge: true }),
    db.doc("publicConfig/membership").set({ authMode: "phone" }, { merge: true }),
    db.doc("members/local-member").set({ name: "Xubin Tijaabo", family: "Tijaabo", membershipStatus: "active" }, { merge: true }),
  ]);
  console.log(`Local test accounts ready for ${projectId}. These records exist only in the emulators.`);
})().catch((error) => {
  console.error("Could not seed Firebase emulators:", error.message);
  process.exitCode = 1;
});
