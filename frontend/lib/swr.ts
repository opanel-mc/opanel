import type { SWRConfiguration } from "swr";
import { sendGetRequest } from "./api";

export const swrConfig: SWRConfiguration = {
  provider: () => new Map(),
  fetcher: sendGetRequest,
  revalidateOnFocus: false,
  revalidateOnReconnect: false,
  shouldRetryOnError: false
};
