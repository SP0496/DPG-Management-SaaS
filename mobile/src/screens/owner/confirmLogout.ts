import { createContext } from 'react';

// Both entry points share the workspace dialog so Back and Cancel dismiss the same state.
export const LogoutPrompt = createContext<() => void>(() => {});
