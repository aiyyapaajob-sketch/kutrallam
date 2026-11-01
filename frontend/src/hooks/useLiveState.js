import { useCallback, useEffect, useRef, useState } from "react";

// Real-time via Server-Sent Events, with polling as a fallback. `live` turns false on any failure or staleness.
export function useLiveState(fetcher, { pollMs = 8000, staleMs = 20000, streamUrl } = {}) {
  const [data, setData] = useState(null);
  const [lastSync, setLastSync] = useState(null);
  const [failing, setFailing] = useState(false);
  const [now, setNow] = useState(Date.now());
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const refresh = useCallback(async () => {
    try {
      const d = await fetcherRef.current();
      setData(d);
      setLastSync(Date.now());
      setFailing(false);
      return d;
    } catch (e) {
      setFailing(true);
      return null;
    }
  }, []);

  useEffect(() => {
    refresh();
    const poll = setInterval(refresh, pollMs);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    const onOnline = () => refresh();
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onOnline);
    return () => {
      clearInterval(poll);
      clearInterval(clock);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onOnline);
    };
  }, [refresh, pollMs]);

  useEffect(() => {
    if (!streamUrl || !window.EventSource) {
      return undefined;
    }
    const es = new EventSource(streamUrl);
    es.onmessage = () => refresh();
    return () => es.close();
  }, [streamUrl, refresh]);

  const live = Boolean(lastSync) && !failing && now - lastSync < staleMs;
  return { data, lastSync, live, failing, refresh, now };
}
