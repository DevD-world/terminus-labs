// src/lib/firebase.js
import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import { getStorage } from 'firebase/storage';
// Replace these with your actual Firebase project config
const firebaseConfig = {
  apiKey: "AIzaSyD1c8eX08n7bF5gf0UjMo_I1p_TKO5Twu0",
  authDomain: "terminus-labs-2c7e2.firebaseapp.com",
  projectId: "terminus-labs-2c7e2",
  storageBucket: "terminus-labs-2c7e2.firebasestorage.app",
  messagingSenderId: "658908666612",
  appId: "1:658908666612:web:759a527aa2c809f61e1ca1",
  measurementId: "G-KYDE4LQTHL"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Firestore (The Database)
export const db = getFirestore(app);
export const auth = getAuth(app);
export const storage = getStorage(app);

// --- 2. THE SECONDARY APP (Creates employees silently) ---
// By giving it a name ("SecondaryApp"), Firebase treats it separately
const secondaryApp = initializeApp(firebaseConfig, "SecondaryApp");
export const secondaryAuth = getAuth(secondaryApp);