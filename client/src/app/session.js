import { create } from 'zustand';

export const useSession = create((set) => ({
  token: sessionStorage.getItem('krikbuzz.token'),
  setToken(token) {
    if (token) sessionStorage.setItem('krikbuzz.token', token);
    else sessionStorage.removeItem('krikbuzz.token');
    set({ token });
  },
}));
