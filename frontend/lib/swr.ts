import { type Middleware, type SWRConfiguration, useSWRConfig } from "swr";
import { useLayoutEffect } from "react";
import { sendGetRequest } from "./api";

export const swrConfig: SWRConfiguration = {
  provider: () => new Map(),
  fetcher: sendGetRequest,
  revalidateOnFocus: false,
  revalidateOnReconnect: false,
  shouldRetryOnError: false
};

// SWR normally defers a cached request until the next frame. Keep stale actions disabled from the first paint.
export const revalidateBeforePaint: Middleware = (useSWRNext) => (
  function useRevalidateBeforePaint(key, fetcher, config) {
    const { cache } = useSWRConfig();
    const query = useSWRNext(key, fetcher, { ...config, revalidateIfStale: false });
    const { mutate } = query;

    useLayoutEffect(() => {
      if(typeof key !== "string") return;
      const cached = cache.get(key);
      if(cached?.data !== undefined && !cached.isValidating) mutate();
    }, [cache, key, mutate]);

    return query;
  }
);
