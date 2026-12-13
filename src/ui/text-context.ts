import { createContext, useContext } from 'react';
export type Translator = (key: string, fallback?: string) => string;
export const TextContext = createContext<Translator>((key, fallback) => fallback ?? key);
export function useText() { return useContext(TextContext); }
