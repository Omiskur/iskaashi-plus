// Paste your Firebase web app config here (Firebase console > Project settings > Your apps).
// These values identify the project; they are not secrets. Access is enforced by firestore.rules.
export const firebaseConfig = {
  apiKey: "AIzaSyBnPflKw5a4tmZxBRBy-tlW4zoN-kTw5H8",
  authDomain: "iskaashi-app.firebaseapp.com",
  projectId: "iskaashi-app",
  storageBucket: "iskaashi-app.firebasestorage.app",
  messagingSenderId: "1016077819627",
  appId: "1:1016077819627:web:44bee6788250e7499ce8ae",
};
// Region of your Cloud Functions (see functions/index.js setGlobalOptions).
// Optional but recommended before public donations: reCAPTCHA v3 site key for Firebase App Check (then set ENFORCE_APP_CHECK=true for the functions).
export const appCheckSiteKey = "";
export const functionsRegion = "europe-west1";
