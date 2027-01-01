import {Box, CircularProgress, Stack, Typography} from "@mui/material";
import {useQuery} from "@tanstack/react-query";
import {useParams} from "@tanstack/react-router";
import {Fragment, useMemo, useState} from "react";
import type {Current_Token_Datas_V2} from "~/types/aptos";
import {useGetTokenOwners} from "../../../api/hooks/useGetAccountTokens";
import HashButton, {HashType} from "../../../components/HashButton";
import ContentBox from "../../../components/IndividualPageContent/ContentBox";
import ContentRow from "../../../components/IndividualPageContent/ContentRow";
import IntegerValue from "../../../components/IndividualPageContent/ContentValue/IntegerValue";
import JsonViewCard from "../../../components/IndividualPageContent/JsonViewCard";
import {
  isValidIpfsUrl,
  toIpfsDisplayUrl,
  toIpfsUrl,
  toSafeExternalUrl,
} from "../../utils";

export const TOKEN_METADATA_TIMEOUT_MS = 8_000;
export const TOKEN_METADATA_STALE_TIME_MS = 10 * 60 * 1000;

function OwnersRow() {
  const params = useParams({strict: false}) as {tokenId?: string};
  const tokenId = params?.tokenId ?? "";
  const {data: owners} = useGetTokenOwners(tokenId);

  return (
    <ContentRow
      titleKey="fields.owners"
      value={
        <Stack direction="row" spacing={1}>
          {(owners ?? []).map((owner: {owner_address: string}) => (
            <HashButton
              key={owner.owner_address}
              hash={owner?.owner_address}
              type={HashType.ACCOUNT}
            />
          ))}
        </Stack>
      }
    />
  );
}

type OverviewTabProps = {
  data: Current_Token_Datas_V2;
};

// Image loading states
type ImageState = "loading" | "loaded" | "failed";

// Normalize a URL for loading (convert IPFS to gateway URL)
function getLoadUrl(url: string): string {
  if (!url) return url;
  return isValidIpfsUrl(url) ? toIpfsUrl(url) : url;
}

// Normalize a URL for display (show ipfs:// protocol)
function getDisplayUrl(url: string): string {
  if (!url) return url;
  return isValidIpfsUrl(url) ? toIpfsDisplayUrl(url) : url;
}

/**
 * Fetch external NFT `token_uri` metadata with an 8 s timeout and resolve the
 * displayable image URL. Returns `null` on HTTP 4xx/5xx or timeout so callers
 * do not re-request a failing/rate-limited host a second time via `<img src>`.
 */
export async function fetchTokenMetadataImageUrl(
  url: string,
  signal?: AbortSignal,
  timeoutMs: number = TOKEN_METADATA_TIMEOUT_MS,
): Promise<string | null> {
  if (!url) return null;

  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onParentAbort = () => controller.abort();

  if (signal) {
    if (signal.aborted) {
      clearTimeout(timeoutId);
      controller.abort();
    } else {
      signal.addEventListener("abort", onParentAbort, {once: true});
    }
  }

  try {
    const response = await fetch(url, {signal: controller.signal});
    if (!response.ok) {
      return null;
    }

    const contentType = response.headers.get("content-type")?.toLowerCase();
    if (contentType?.startsWith("image/")) {
      return url;
    }

    try {
      const metadata = (await response.json()) as {
        image?: unknown;
        animation_url?: unknown;
      } | null;
      if (metadata && typeof metadata === "object") {
        if (typeof metadata.image === "string" && metadata.image) {
          return getLoadUrl(metadata.image);
        }
        if (
          typeof metadata.animation_url === "string" &&
          metadata.animation_url
        ) {
          return getLoadUrl(metadata.animation_url);
        }
      }
      return url;
    } catch {
      // 2xx response was not valid JSON — fall back to loading as direct image.
      return url;
    }
  } catch (error) {
    if (signal?.aborted) {
      throw error;
    }
    if (timedOut || controller.signal.aborted) {
      return null;
    }
    // Cross-origin image hosts without CORS headers fail fetch() with TypeError
    // even when <img> can render them directly.
    return url;
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener("abort", onParentAbort);
  }
}

// TODO: add more contents
export default function OverviewTab({data}: OverviewTabProps) {
  const [imageLoad, setImageLoad] = useState<{
    url: string | null;
    state: ImageState;
  }>({url: null, state: "loading"});

  const rawUrl = data?.token_uri ?? "";
  const metadataLoadUrl = getLoadUrl(rawUrl);
  const metadataDisplayUrl = getDisplayUrl(rawUrl);
  // token_uri is attacker-controlled on-chain data: only load/link http(s).
  // isValidUrl alone would also pass javascript:/data: scheme URIs.
  const safeMetadataLoadUrl = toSafeExternalUrl(metadataLoadUrl);

  // Check if URL looks like it could be a direct image
  const looksLikeDirectImage = useMemo(
    () =>
      Boolean(
        safeMetadataLoadUrl &&
          (safeMetadataLoadUrl.endsWith(".png") ||
            safeMetadataLoadUrl.endsWith(".jpg") ||
            safeMetadataLoadUrl.endsWith(".jpeg") ||
            safeMetadataLoadUrl.endsWith(".gif") ||
            safeMetadataLoadUrl.endsWith(".webp") ||
            safeMetadataLoadUrl.endsWith(".svg")),
      ),
    [safeMetadataLoadUrl],
  );

  const shouldFetchMetadata =
    !looksLikeDirectImage && Boolean(safeMetadataLoadUrl);

  const metadataQuery = useQuery<string | null>({
    queryKey: ["tokenMetadataImage", safeMetadataLoadUrl],
    queryFn: ({signal}) =>
      fetchTokenMetadataImageUrl(safeMetadataLoadUrl ?? "", signal),
    enabled: shouldFetchMetadata,
    staleTime: TOKEN_METADATA_STALE_TIME_MS,
    gcTime: 30 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const isLoadingMetadata = shouldFetchMetadata && metadataQuery.isLoading;

  // For direct images, use URL directly; for metadata URLs, use fetched URL
  const resolvedImageUrl = looksLikeDirectImage
    ? safeMetadataLoadUrl
    : (metadataQuery.data ?? null);
  // The fetched metadata JSON is attacker-hosted, so its image field is too
  const safeResolvedImageUrl = toSafeExternalUrl(resolvedImageUrl ?? "");

  const imageState: ImageState =
    imageLoad.url === safeResolvedImageUrl ? imageLoad.state : "loading";

  const showImage = safeResolvedImageUrl !== null && imageState !== "failed";

  return (
    <Box
      sx={{
        marginBottom: 3,
      }}
    >
      <ContentBox>
        <ContentRow titleKey="fields.tokenName" value={data?.token_name} />
        <OwnersRow />
        <ContentRow
          titleKey="fields.collectionName"
          value={data?.current_collection?.collection_name}
        />
        <ContentRow
          titleKey="fields.creator"
          value={
            <HashButton
              hash={data?.current_collection?.creator_address ?? ""}
              type={HashType.ACCOUNT}
            />
          }
        />
        <ContentRow
          titleKey="fields.metadata"
          value={
            <Stack spacing={1}>
              {/* Always show the display URL first (ipfs:// for IPFS links) */}
              {metadataDisplayUrl && (
                <Typography
                  component="div"
                  sx={{
                    fontSize: "0.8rem",
                    wordBreak: "break-all",
                  }}
                >
                  {safeMetadataLoadUrl ? (
                    <a
                      href={safeMetadataLoadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{color: "inherit"}}
                    >
                      {metadataDisplayUrl}
                    </a>
                  ) : (
                    metadataDisplayUrl
                  )}
                </Typography>
              )}
              {/* Show loading spinner while fetching metadata */}
              {isLoadingMetadata && (
                <Box sx={{display: "flex", alignItems: "center", gap: 1}}>
                  <CircularProgress size={16} />
                  <Typography
                    sx={{
                      fontSize: "0.75rem",
                      color: "text.secondary",
                    }}
                  >
                    Loading metadata...
                  </Typography>
                </Box>
              )}
              {/* Show image once resolved */}
              {showImage && !isLoadingMetadata && (
                <Box
                  sx={{
                    visibility: imageState === "loaded" ? "visible" : "hidden",
                    height: imageState === "loaded" ? "auto" : 0,
                    overflow: "hidden",
                  }}
                >
                  <a
                    href={safeResolvedImageUrl ?? undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <img
                      src={safeResolvedImageUrl ?? undefined}
                      alt={data?.token_name}
                      width={150}
                      onLoad={() =>
                        setImageLoad({
                          url: safeResolvedImageUrl,
                          state: "loaded",
                        })
                      }
                      onError={() =>
                        setImageLoad({
                          url: safeResolvedImageUrl,
                          state: "failed",
                        })
                      }
                    />
                  </a>
                </Box>
              )}
            </Stack>
          }
        />
      </ContentBox>
      <ContentBox>
        {data.token_standard === "v2" ? (
          <Fragment>
            <ContentRow
              titleKey="fields.collectionId"
              value={
                <HashButton
                  hash={data?.current_collection?.collection_id ?? ""}
                  type={HashType.OBJECT}
                />
              }
            />

            <ContentRow
              titleKey="fields.tokenId"
              value={
                <HashButton
                  hash={data?.token_data_id ?? ""}
                  type={HashType.OBJECT}
                />
              }
            />
          </Fragment>
        ) : null}
        {data?.largest_property_version_v1 != null && (
          <ContentRow
            titleKey="fields.largestPropertyVersion"
            value={<IntegerValue value={data?.largest_property_version_v1} />}
          />
        )}
        <ContentRow
          titleKey="fields.supply"
          value={
            <IntegerValue value={data?.current_collection?.current_supply} />
          }
        />
        <ContentRow
          titleKey="fields.maximum"
          value={<IntegerValue value={data?.current_collection?.max_supply} />}
        />
        <ContentRow
          titleKey="fields.tokenProperties"
          value={
            <JsonViewCard data={data?.token_properties} collapsedByDefault />
          }
        />
        {data?.last_transaction_version && (
          <ContentRow
            titleKey="fields.lastTransaction"
            value={
              <HashButton
                hash={data?.last_transaction_version.toString()}
                type={HashType.TRANSACTION}
              />
            }
          />
        )}
      </ContentBox>
    </Box>
  );
}
