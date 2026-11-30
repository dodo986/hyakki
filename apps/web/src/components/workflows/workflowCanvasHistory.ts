type History<T> = { readonly past: ReadonlyArray<T>; readonly future: ReadonlyArray<T> };

export const canvasHistory = {
  empty: <T>(): History<T> => ({ past: [], future: [] }),
  record: <T>(history: History<T>, value: T): History<T> => ({
    past: [...history.past.slice(-99), value],
    future: [],
  }),
  undo: <T>(history: History<T>, current: T) => {
    const value = history.past.at(-1);
    if (value === undefined) return null;
    return {
      value,
      history: { past: history.past.slice(0, -1), future: [...history.future, current] },
    };
  },
  redo: <T>(history: History<T>, current: T) => {
    const value = history.future.at(-1);
    if (value === undefined) return null;
    return {
      value,
      history: { past: [...history.past, current], future: history.future.slice(0, -1) },
    };
  },
};
