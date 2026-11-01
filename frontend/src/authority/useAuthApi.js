import { useMemo } from "react";
import axios from "axios";
import { useAuth } from "@clerk/react";
import { API } from "@/lib/api";

export function useAuthApi() {
  const { getToken } = useAuth();
  return useMemo(() => {
    const call = async (method, url, data, opts = {}) => {
      const token = await getToken();
      const r = await axios({ method, url: `${API}${url}`, data, headers: { Authorization: `Bearer ${token}` }, timeout: 30000, ...opts });
      return r.data;
    };
    return {
      get: (u, o) => call("get", u, undefined, o),
      post: (u, d) => call("post", u, d),
      patch: (u, d) => call("patch", u, d),
    };
  }, [getToken]);
}
