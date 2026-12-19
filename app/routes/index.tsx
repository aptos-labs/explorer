import {Box, Button, Stack, Typography, useTheme} from "@mui/material";
import {createFileRoute} from "@tanstack/react-router";
import {useState} from "react";
import {PageMetadata} from "../components/hooks/usePageMetadata";
import {networkStatusPaletteKey} from "../components/layout/NetworkSelect";
import {useNetworkName} from "../global-config";
import {translateNetworkName, useTranslation} from "../i18n";
import HomeNetworkStrip from "../pages/Analytics/NetworkInfo/HomeNetworkStrip";
import SearchWithResults from "../pages/Search/SearchWithResults";
import {Link} from "../routing";
import {
  getHeroGridSx,
  getSubtleSurfaceBg,
  monoKicker,
  radii,
} from "../themes/tokens";

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>) => ({
    search: typeof search.search === "string" ? search.search : undefined,
  }),
  component: LandingPage,
});

const SEARCH_TITLE_MAX = 72;

function LandingPage() {
  const {search: initialSearch} = Route.useSearch();
  const [searching, setSearching] = useState(!!initialSearch);
  const {t} = useTranslation();
  const theme = useTheme();
  const networkName = useNetworkName();
  const statusKey = networkStatusPaletteKey(networkName);
  const dotColor =
    statusKey === "disabled"
      ? theme.palette.text.disabled
      : theme.palette[statusKey].main;

  const q = initialSearch?.trim() ?? "";
  const titleQuery =
    q.length > SEARCH_TITLE_MAX ? `${q.slice(0, SEARCH_TITLE_MAX)}…` : q;
  const descriptionQuery = q.length > 200 ? `${q.slice(0, 200)}…` : q;
  const title = q
    ? t("pages.home.searchDocumentTitle", {query: titleQuery})
    : t("pages.home.documentTitle");
  const description = q
    ? t("pages.home.searchMetaDescription", {query: descriptionQuery})
    : t("pages.home.metaDescription");

  return (
    <>
      <PageMetadata
        title={title}
        description={description}
        type="website"
        keywords={[
          "Aptos",
          "blockchain explorer",
          "transactions",
          "accounts",
          "blocks",
          "validators",
          "NFTs",
          "web3",
          ...(q ? ["search", "lookup"] : []),
        ]}
        canonicalPath="/"
        searchQuery={q || undefined}
      />
      <Box
        sx={{
          position: "relative",
          pt: {xs: 3, sm: 5, md: 6},
          pb: {xs: 4, md: 6},
        }}
      >
        <Box
          aria-hidden="true"
          sx={{
            position: "absolute",
            inset: "-2rem -50vw 0 -50vw",
            width: "100vw",
            left: "50%",
            transform: "translateX(-50%)",
            height: {xs: 380, md: 460},
            pointerEvents: "none",
            zIndex: 0,
            ...getHeroGridSx(theme),
          }}
        />
        <Box sx={{position: "relative", zIndex: 1}}>
          <Stack sx={{alignItems: "center", mb: 2.5}}>
            <Box
              sx={{
                display: "inline-flex",
                alignItems: "center",
                gap: 1,
                px: 1.5,
                py: 0.5,
                borderRadius: `${radii.pill}px`,
                border: `1px solid ${theme.palette.divider}`,
                backgroundColor: getSubtleSurfaceBg(theme.palette.mode),
              }}
            >
              <Box
                aria-hidden="true"
                sx={{
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  backgroundColor: dotColor,
                  flexShrink: 0,
                }}
              />
              <Typography
                component="span"
                sx={{
                  ...monoKicker,
                  color: "text.secondary",
                }}
              >
                {translateNetworkName(networkName, t)}
              </Typography>
            </Box>
          </Stack>
          <Typography
            variant="h1"
            sx={{
              mb: 1.75,
              textAlign: "center",
              fontSize: {xs: "2.5rem", sm: "3.25rem", md: "3.75rem"},
            }}
          >
            {t("chrome.appName")}
          </Typography>
          <Typography
            variant="body1"
            sx={{
              color: "text.secondary",
              mb: 4,
              textAlign: "center",
              maxWidth: 660,
              mx: "auto",
              fontSize: {xs: "0.975rem", sm: "1.0625rem"},
              lineHeight: 1.55,
            }}
          >
            {t("pages.home.subtitle")}
          </Typography>
          <Box sx={{maxWidth: 860, mx: "auto", mb: 4}}>
            <SearchWithResults
              initialQuery={initialSearch}
              onResultsChange={setSearching}
            />
          </Box>
          {!searching && (
            <>
              <HomeNetworkStrip />
              <Stack
                direction={{xs: "column", sm: "row"}}
                spacing={1.5}
                sx={{
                  justifyContent: "center",
                  alignItems: "center",
                }}
              >
                <Button component={Link} to="/transactions" variant="primary">
                  {t("pages.home.browseTransactions")}
                </Button>
                <Button
                  component={Link}
                  to="/blocks"
                  variant="outlined"
                  sx={{px: 2.5, py: 1.125, fontSize: "0.9375rem"}}
                >
                  {t("pages.home.viewLatestBlocks")}
                </Button>
                <Button
                  component={Link}
                  to="/analytics"
                  variant="outlined"
                  sx={{px: 2.5, py: 1.125, fontSize: "0.9375rem"}}
                >
                  {t("pages.home.openAnalytics")}
                </Button>
              </Stack>
            </>
          )}
        </Box>
      </Box>
    </>
  );
}
