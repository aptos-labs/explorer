import {type UseQueryResult, useQuery} from "@tanstack/react-query";
import {orderBy} from "es-toolkit";
import type {Types} from "~/types/aptos";
import {useAptosClientV2, useNetworkValue} from "../../global-config";
import {type ResponseError, ResponseErrorType} from "../client";
import {accountResourceQueryOptions} from "../queries";

export type ModuleMetadata = {
  name: string;
  source: string;
};

export type UpgradePolicy = {
  // 0 is arbitrary, i.e. publisher can upgrade anyway they want, they need to migrate the data manually
  // 1 is compatible
  // 2 is immutable
  policy: number;
};

export type PackageMetadata = {
  name: string;
  modules: ModuleMetadata[];
  upgrade_policy: UpgradePolicy;
  // The numbers of times this module has been upgraded. Also serves as the on-chain version.
  upgrade_number: string;
  // The source digest of the sources in the package. This is constructed by first building the
  // sha256 of each individual source, than sorting them alphabetically, and sha256 them again.
  source_digest: string;
  // Move.toml file
  manifest: string;
};

export function useGetAccountResource(
  address: string | undefined,
  resource: string,
  ledgerVersion?: number,
  options?: {retry?: number | boolean; enabled?: boolean},
): UseQueryResult<Types.MoveResource, ResponseError> {
  const networkValue = useNetworkValue();
  const aptosClient = useAptosClientV2();

  return useQuery({
    ...accountResourceQueryOptions(
      address ?? "",
      resource,
      aptosClient,
      networkValue,
      ledgerVersion,
    ),
    ...(options?.retry !== undefined ? {retry: options.retry} : {}),
    enabled: Boolean(address) && (options?.enabled ?? true),
  });
}

export type AccountPackagesQuery = {
  packages: PackageMetadata[];
  isPending: boolean;
  isError: boolean;
  error: ResponseError | null;
  isFetched: boolean;
};

/**
 * Maps the PackageRegistry resource query into packages tab state.
 *
 * When the resource is missing (HTTP 404 → `NOT_FOUND`), `packages` is empty,
 * `isError` is false, and `error` is null — use `isFetched` to distinguish
 * “loaded, no registry” from still loading. Other errors are forwarded.
 *
 * @internal Exported for unit tests.
 */
export function mapRegistryQueryToAccountPackages(
  registryQuery: Pick<
    UseQueryResult<Types.MoveResource, ResponseError>,
    "data" | "isPending" | "isError" | "error" | "isFetched"
  >,
): AccountPackagesQuery {
  const isRegistryNotFound =
    registryQuery.isError &&
    registryQuery.error?.type === ResponseErrorType.NOT_FOUND;

  const registryData = registryQuery.data?.data as {
    packages?: PackageMetadata[];
  };

  const packages: PackageMetadata[] =
    registryData?.packages?.map((pkg): PackageMetadata => {
      const sortedModules = orderBy(pkg.modules, ["name"], ["asc"]);
      return {
        name: pkg.name,
        modules: sortedModules,
        upgrade_policy: pkg.upgrade_policy,
        upgrade_number: pkg.upgrade_number,
        source_digest: pkg.source_digest,
        manifest: pkg.manifest,
      };
    }) || [];

  return {
    packages: isRegistryNotFound ? [] : orderBy(packages, ["name"], ["asc"]),
    isPending: registryQuery.isPending,
    isError: isRegistryNotFound ? false : registryQuery.isError,
    error: isRegistryNotFound ? null : (registryQuery.error ?? null),
    isFetched: registryQuery.isFetched,
  };
}

/** Package metadata from `0x1::code::PackageRegistry` (see `mapRegistryQueryToAccountPackages`). */
export function useGetAccountPackages(
  address: string,
  ledgerVersion?: number,
): AccountPackagesQuery {
  const registryQuery = useGetAccountResource(
    address,
    "0x1::code::PackageRegistry",
    ledgerVersion,
  );

  return mapRegistryQueryToAccountPackages(registryQuery);
}
