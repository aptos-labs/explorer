import {useQuery} from "@tanstack/react-query";
import {useNetworkValue} from "../../global-config";
import type {ResponseError} from "../client";

export function useGetProfile(
  address: string,
  options?: {retry?: number | boolean},
) {
  const networkValue = useNetworkValue();

  const result = useQuery<
    {name?: string; bio?: string; avatar_url?: string},
    ResponseError
  >({
    queryKey: ["aptidProfile", {address}, networkValue],
    queryFn: () => {
      return fetch(`https://aptid.xyz/api/profile/bio?address=${address}`).then(
        (res) => res.json(),
      );
    },
    enabled: !!address,
    staleTime: 10 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: options?.retry ?? false,
  });

  return result;
}
