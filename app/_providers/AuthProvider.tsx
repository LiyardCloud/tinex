'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, signOut as firebaseSignOut } from 'firebase/auth';
import { QueryClient } from '@tanstack/react-query';
import { unsubscribeThisDevice } from '@/hooks/data/push-device';
import { auth } from '@/lib/firebase';
import { BARE_PATHS } from '@/lib/nav';

interface AuthUser {
  uid: string;
  email: string;
  displayName?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  authLoading: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>(null!);

interface AuthProviderProps {
  children: React.ReactNode;
  queryClient: QueryClient;
}

export function AuthProvider({ children, queryClient }: AuthProviderProps) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (firebaseUser) {
        setUser({
          uid: firebaseUser.uid,
          email: firebaseUser.email || '',
          displayName: firebaseUser.displayName || undefined,
        });
      } else {
        setUser(null);
        // Signed-out Home goes to the landing; the landing and sign-in stay where they are.
        const path = window.location.pathname;
        if (path === '/') router.replace('/welcome');
        else if (!BARE_PATHS.includes(path)) router.push('/auth');
      }
      setAuthLoading(false);
    });

    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signOut = async () => {
    // This device stops getting the account's notifications (TNX-128); needs the session, so before signing out.
    await unsubscribeThisDevice();
    await firebaseSignOut(auth);
    // Clear all cached query data to prevent data leakage between users
    queryClient.clear();
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem('tinex-query-cache');
    }
    router.push('/auth');
  };

  return (
    <AuthContext.Provider value={{ user, authLoading, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
