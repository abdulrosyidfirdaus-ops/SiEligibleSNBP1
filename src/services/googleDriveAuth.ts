import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import { firebaseAuth } from '../firebase';

export const SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
] as const;

const appAuthProvider = new GoogleAuthProvider();
appAuthProvider.setCustomParameters({
  prompt: 'select_account',
});

const driveProvider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  driveProvider.addScope(scope);
}
driveProvider.setCustomParameters({
  prompt: 'select_account',
});

let isSigningIn = false;
// Access token Google Drive disimpan strictly di memori (tidak pernah di localStorage/sessionStorage).
let cachedAccessToken: string | null = null;

export const subscribeAppAuth = (
  onChange: (user: User | null) => void,
) => {
  return onAuthStateChanged(firebaseAuth, (user) => {
    if (!user) {
      cachedAccessToken = null;
    }
    onChange(user);
  });
};

export const signInWithGoogleAccount = async (): Promise<User> => {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(firebaseAuth, appAuthProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken && isSigningIn) {
      // Hanya simpan token jika scope drive sudah tersedia
    }
    return result.user;
  } finally {
    isSigningIn = false;
  }
};

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void,
) => {
  return onAuthStateChanged(firebaseAuth, (user: User | null) => {
    if (user && cachedAccessToken) {
      onAuthSuccess?.(user, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
};

export const googleSignIn = async (): Promise<{
  user: User;
  accessToken: string;
} | null> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(firebaseAuth, driveProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'Gagal mendapatkan akses Google Drive. Silakan coba masuk kembali.',
      );
    }

    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = (): string | null => {
  return cachedAccessToken;
};

export const clearAccessToken = (): void => {
  cachedAccessToken = null;
};

export const logout = async (): Promise<void> => {
  cachedAccessToken = null;
  await firebaseAuth.signOut();
};
