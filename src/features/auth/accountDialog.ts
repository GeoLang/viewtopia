import { create } from 'zustand';

export type SignInView = 'login' | 'register' | 'forgot-password';
export type AccountTab = 'account' | 'organization' | 'access-tokens';

export type AccountDialog =
  | { kind: 'sign-in'; view: SignInView; notice?: string; offersConnection?: boolean }
  | { kind: 'finish-sign-on'; code: string; verifier: string }
  | { kind: 'offer-connection' }
  | { kind: 'connect-sign-on'; code: string; verifier: string }
  | { kind: 'password-reset'; token: string }
  | { kind: 'invitation'; token: string }
  | { kind: 'account'; tab: AccountTab };

interface AccountDialogState {
  dialog: AccountDialog | null;
  open: (dialog: AccountDialog) => void;
  close: () => void;
}

export const useAccountDialogStore = create<AccountDialogState>((set) => ({
  dialog: null,
  open: (dialog) => set({ dialog }),
  close: () => set({ dialog: null }),
}));

export function openLogin(): void {
  useAccountDialogStore.getState().open({ kind: 'sign-in', view: 'login' });
}
