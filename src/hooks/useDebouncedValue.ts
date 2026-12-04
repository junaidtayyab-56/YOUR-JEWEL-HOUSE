import { useEffect, useState } from "react";

/**
 * Returns a copy of `value` that only updates after it has stopped
 * changing for `delay` ms — used for search inputs so the product
 * query does not refetch on every keystroke.
 */
export function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(t);
  }, [value, delay]);
  return debounced;
}
