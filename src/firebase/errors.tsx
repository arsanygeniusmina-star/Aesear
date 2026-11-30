import React from 'react';
import { auth, FIREBASE_DATABASE_ID, FIREBASE_PROJECT_ID } from './config.ts';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class FirebaseErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  render() {
    if (!this.state.error) {
      return this.props.children;
    }

    let parsed: FirestoreErrorInfo | null = null;
    try {
      parsed = JSON.parse(this.state.error.message) as FirestoreErrorInfo;
    } catch {
      parsed = null;
    }

    const rawMessage = parsed?.error || this.state.error.message;
    const isQuotaError = rawMessage.includes(
      "Quota exceeded for quota metric 'Free daily read units per project (free tier database)'"
    );
    const quotaLink = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/firestore/databases/${FIREBASE_DATABASE_ID}/data?openUpgradeDialog=true`;

    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#0B0E14] p-6 text-center text-slate-100">
        <div className="w-full max-w-lg rounded-2xl border border-rose-500/40 bg-[#131822] p-6">
          <h1 className="text-lg font-semibold text-rose-200">
            Database Access Error
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-300">
            {isQuotaError
              ? 'Daily free-tier Firestore read quota was exceeded. Quota resets tomorrow, or you can review your database plan in Firebase Console.'
              : rawMessage}
          </p>
          {parsed?.path && (
            <p className="mt-2 font-mono text-[11px] text-slate-400">
              Operation: {parsed.operationType} · Path: {parsed.path}
            </p>
          )}
          {isQuotaError && (
            <p className="mt-3 break-all font-mono text-[11px] text-cyan-300">
              {quotaLink}
            </p>
          )}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 min-h-[44px] rounded-xl bg-cyan-500 px-5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
          >
            Reload Application
          </button>
        </div>
      </div>
    );
  }
}
