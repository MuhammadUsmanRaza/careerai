import { useCallback, useEffect, useState } from "react";
import { api } from "../api/client";

/**
 * Load JSON from the API: const { data, error, loading, reload, setData } = useApi("/dashboard").
 * Reloads whenever the path or the params change. Pass path = null to skip loading.
 */
export function useApi(path, params) {
  const key = JSON.stringify(params || {});
  const [state, setState] = useState({ data: null, error: null, loading: Boolean(path) });

  const load = useCallback(async (silent = false) => {
    if (!path) return null;
    if (!silent) setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await api.get(path, JSON.parse(key));
      setState({ data, error: null, loading: false });
      return data;
    } catch (error) {
      setState({ data: null, error, loading: false });
      return null;
    }
  }, [path, key]);

  useEffect(() => { load(); }, [load]);

  const setData = useCallback((update) => {
    setState((s) => ({ ...s, data: typeof update === "function" ? update(s.data) : update }));
  }, []);

  return { ...state, reload: () => load(true), setData };
}
