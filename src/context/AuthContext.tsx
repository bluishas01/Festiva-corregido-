import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType, getAuthHeaders } from '../lib/firebase';
import type { AccountType, UserProfile } from '../types/festiva';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  isAdminServerVerified: boolean;
  signInWithGoogle: (options?: { accountType?: AccountType; city?: string }) => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (params: {
    displayName: string;
    email: string;
    password: string;
    accountType: AccountType;
    city: string;
  }) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  updateUserProfile: (data: Partial<Pick<UserProfile, 'displayName' | 'phone' | 'city' | 'state' | 'accountType'>>) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAdminServerVerified, setIsAdminServerVerified] = useState(false);

  const syncUserProfile = useCallback(async (firebaseUser: User) => {
    if (!firebaseUser.emailVerified) {
      setProfile(null);
      return;
    }

    const userPath = `users/${firebaseUser.uid}`;
    const userRef = doc(db, 'users', firebaseUser.uid);

    try {
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        setProfile(snap.data() as UserProfile);
      } else {
        const pendingCity =
          sessionStorage.getItem('festiva_pending_city') ||
          localStorage.getItem('festiva_pending_city') ||
          'Acámbaro';
        const pendingType =
          ((sessionStorage.getItem('festiva_pending_accountType') ||
            localStorage.getItem('festiva_pending_accountType')) as AccountType | null) || 'client';
        const newProfile: Record<string, unknown> = {
          uid: firebaseUser.uid,
          displayName: (firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Usuario').slice(0, 100),
          email: (firebaseUser.email || '').slice(0, 160),
          phone: '',
          city: pendingCity.slice(0, 80),
          state: 'Guanajuato',
          accountType: pendingType,
          photoURL: (firebaseUser.photoURL || '').slice(0, 500),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(userRef, newProfile);
        sessionStorage.removeItem('festiva_pending_city');
        sessionStorage.removeItem('festiva_pending_accountType');
        localStorage.removeItem('festiva_pending_city');
        localStorage.removeItem('festiva_pending_accountType');
        const createdSnap = await getDoc(userRef);
        if (createdSnap.exists()) {
          setProfile(createdSnap.data() as UserProfile);
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, userPath);
    }
  }, []);

  const verifyAdminOnServer = useCallback(async (firebaseUser: User | null) => {
    if (!firebaseUser || !firebaseUser.emailVerified) {
      setIsAdminServerVerified(false);
      return;
    }
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/verify', { headers });
      if (res.ok) {
        const data = (await res.json()) as { authorized?: boolean };
        setIsAdminServerVerified(Boolean(data.authorized));
      } else {
        setIsAdminServerVerified(false);
      }
    } catch {
      setIsAdminServerVerified(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        await syncUserProfile(firebaseUser);
        await verifyAdminOnServer(firebaseUser);
      } else {
        setProfile(null);
        setIsAdminServerVerified(false);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, [syncUserProfile, verifyAdminOnServer]);

  const signInWithGoogle = async (options?: { accountType?: AccountType; city?: string }) => {
    if (options?.accountType) {
      sessionStorage.setItem('festiva_pending_accountType', options.accountType);
      localStorage.setItem('festiva_pending_accountType', options.accountType);
    }
    if (options?.city) {
      sessionStorage.setItem('festiva_pending_city', options.city);
      localStorage.setItem('festiva_pending_city', options.city);
    }
    await signInWithPopup(auth, googleProvider);
  };

  const signInWithEmail = async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  };

  const registerWithEmail = async (params: {
    displayName: string;
    email: string;
    password: string;
    accountType: AccountType;
    city: string;
  }) => {
    const cleanCity = params.city || 'Acámbaro';
    sessionStorage.setItem('festiva_pending_city', cleanCity);
    sessionStorage.setItem('festiva_pending_accountType', params.accountType);
    localStorage.setItem('festiva_pending_city', cleanCity);
    localStorage.setItem('festiva_pending_accountType', params.accountType);
    const cred = await createUserWithEmailAndPassword(auth, params.email.trim(), params.password);
    await updateProfile(cred.user, { displayName: params.displayName.trim() });
    await sendEmailVerification(cred.user);
  };

  const sendPasswordReset = async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  };

  const resendVerificationEmail = async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const refreshVerificationStatus = async () => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    const refreshed = auth.currentUser;
    if (refreshed.emailVerified) {
      setUser(refreshed);
      await syncUserProfile(refreshed);
      await verifyAdminOnServer(refreshed);
      return true;
    }
    return false;
  };

  const updateUserProfile = async (
    data: Partial<Pick<UserProfile, 'displayName' | 'phone' | 'city' | 'state' | 'accountType'>>
  ) => {
    if (!user) return;
    const userPath = `users/${user.uid}`;
    const userRef = doc(db, 'users', user.uid);
    const payload = {
      displayName: (data.displayName ?? profile?.displayName ?? user.displayName ?? 'Usuario').trim().slice(0, 100),
      phone: (data.phone ?? profile?.phone ?? '').trim().slice(0, 30),
      city: (data.city ?? profile?.city ?? 'Acámbaro').trim().slice(0, 80),
      state: (data.state ?? profile?.state ?? 'Guanajuato').trim().slice(0, 80),
      accountType: data.accountType ?? profile?.accountType ?? 'client',
      updatedAt: serverTimestamp(),
    };
    try {
      await updateDoc(userRef, payload);
      setProfile((prev) => (prev ? { ...prev, ...payload } : null));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    }
  };

  const logout = async () => {
    await signOut(auth);
    setProfile(null);
    setIsAdminServerVerified(false);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        isAdminServerVerified,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        sendPasswordReset,
        resendVerificationEmail,
        refreshVerificationStatus,
        updateUserProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe usarse dentro de AuthProvider.');
  }
  return ctx;
}
