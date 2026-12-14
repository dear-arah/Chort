import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { RecoveryView } from '../components/RecoveryView';
import type { SqlDriver } from '../db/driver';
import { ChortDbError } from '../db/errors';
import { defaultResetDeps, openChortDatabase, resetChortDatabase, type ChortDatabase } from '../db/open';
import { logger } from '../security/logger';

interface Controls {
  /** Deletes Chort's database and key, then reopens a fresh empty index. */
  reset(): Promise<void>;
}

const DbContext = createContext<SqlDriver | null>(null);
const ControlsContext = createContext<Controls | null>(null);

type State = { kind: 'opening' } | { kind: 'ready'; handle: ChortDatabase } | { kind: 'error'; code: string };

export function DatabaseProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ kind: 'opening' });

  const open = useCallback(async () => {
    setState({ kind: 'opening' });
    try {
      setState({ kind: 'ready', handle: await openChortDatabase() });
    } catch (e) {
      const code = e instanceof ChortDbError ? e.code : 'OPEN_FAILED';
      logger.error('db_open_failed');
      setState({ kind: 'error', code });
    }
  }, []);

  useEffect(() => {
    open();
  }, [open]);

  const reset = useCallback(async () => {
    const close = state.kind === 'ready' ? state.handle.close : async () => {};
    try {
      await resetChortDatabase(defaultResetDeps(close));
    } catch (e) {
      setState({ kind: 'error', code: e instanceof ChortDbError ? e.code : 'RESET_FAILED' });
      return;
    }
    await open();
  }, [state, open]);

  if (state.kind === 'opening') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }
  if (state.kind === 'error') return <RecoveryView code={state.code} onReset={reset} onRetry={open} />;
  return (
    <DbContext.Provider value={state.handle.db}>
      <ControlsContext.Provider value={{ reset }}>{children}</ControlsContext.Provider>
    </DbContext.Provider>
  );
}

export function useDb(): SqlDriver {
  const db = useContext(DbContext);
  if (!db) throw new Error('useDb outside DatabaseProvider');
  return db;
}

export function useDatabaseControls(): Controls {
  const c = useContext(ControlsContext);
  if (!c) throw new Error('useDatabaseControls outside DatabaseProvider');
  return c;
}
