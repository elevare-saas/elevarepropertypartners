import {createContext} from 'react';

export type ToastKind = 'ok' | 'error' | 'info';
export interface ToastOptions {
  kind?: ToastKind;
  /* stays until closed; others auto-close */
  persist?: boolean;
  /* auto-close after this long instead of the default 5 s (e.g. a temporary password: time to copy it, but it
     doesn't stay on screen) */
  durationMs?: number;
}
export interface Toast {
  id: number;
  text: string;
  kind: ToastKind;
  persist: boolean;
  durationMs?: number;
}

export interface ToastValue {
  /* returns its id */
  show: (text: string, options?: ToastOptions) => number;
  success: (text: string, options?: Omit<ToastOptions, 'kind'>) => number;
  error: (text: string, options?: Omit<ToastOptions, 'kind'>) => number;
  dismiss: (id: number) => void;
}

export const ToastContext = createContext<ToastValue | null>(null);
