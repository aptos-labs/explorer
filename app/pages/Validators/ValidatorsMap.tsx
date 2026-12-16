import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import PublicOutlinedIcon from "@mui/icons-material/PublicOutlined";
import {
  Box,
  Button,
  CircularProgress,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import type React from "react";
import {useEffect, useState} from "react";
import {useGetEpochTime} from "../../api/hooks/useGetEpochTime";
import {useGetValidatorSet} from "../../api/hooks/useGetValidatorSet";
import type {ValidatorGeoGroup} from "../../api/hooks/useGetValidatorsGeoData";
import {useGetValidatorSetGeoData} from "../../api/hooks/useGetValidatorsGeoData";
import {useTranslation} from "../../i18n";
import MapMetrics from "./Components/MapMetrics";
import type {MapGroupBy} from "./types";

// Loading placeholder for the map
function MapLoading() {
  return (
    <Box
      sx={{
        width: "100%",
        height: 450,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <CircularProgress />
    </Box>
  );
}

// Client-only Map wrapper - prevents any SSR import of react-simple-maps
function ClientOnlyMap({
  validatorGeoGroups,
  groupBy,
}: {
  validatorGeoGroups: ValidatorGeoGroup[];
  groupBy: MapGroupBy;
}) {
  const [MapComponent, setMapComponent] = useState<React.ComponentType<{
    validatorGeoGroups: ValidatorGeoGroup[];
    groupBy: MapGroupBy;
  }> | null>(null);
  const [isClient, setIsClient] = useState(false);
  const [hasError, setHasError] = useState(false);
  const {t} = useTranslation();

  useEffect(() => {
    setIsClient(true);
  }, []);

  useEffect(() => {
    // Only import on client side after confirming we're in browser
    if (!isClient) return;

    // Use dynamic import to load the client-only Map component
    // MapImpl.tsx contains react-simple-maps which can't be imported during SSR
    const loadMap = async () => {
      try {
        const module = await import("./Components/MapImpl");
        setMapComponent(() => module.default);
      } catch (e) {
        console.error("Failed to load map component", e);
        setHasError(true);
      }
    };
    loadMap();
  }, [isClient]);

  if (hasError) {
    return (
      <Box
        sx={{
          width: "100%",
          height: 450,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Typography
          sx={{
            color: "text.secondary",
          }}
        >
          {t("common.failedToLoadMap")}
        </Typography>
      </Box>
    );
  }

  if (!MapComponent) {
    return <MapLoading />;
  }

  return (
    <MapComponent validatorGeoGroups={validatorGeoGroups} groupBy={groupBy} />
  );
}

export default function ValidatorsMap() {
  const {t} = useTranslation();
  const theme = useTheme();
  const isOnMobile = !useMediaQuery(theme.breakpoints.up("md"));
  const backgroundColor = theme.palette.background.paper;

  const {validatorGeoMetric, cityGroups, countryGroups} =
    useGetValidatorSetGeoData();
  const {curEpoch} = useGetEpochTime();
  const {totalVotingPower, numberOfActiveValidators} = useGetValidatorSet();

  const [groupBy, setGroupBy] = useState<MapGroupBy>("city");
  const [showMobileMap, setShowMobileMap] = useState(false);

  const handleGroupByChange = (
    _event: React.MouseEvent<HTMLElement>,
    newValue: MapGroupBy | null,
  ) => {
    if (newValue !== null) {
      setGroupBy(newValue);
    }
  };

  // Calculate isSkeletonLoading during render instead of using useEffect
  const isSkeletonLoading =
    !curEpoch || !totalVotingPower || !numberOfActiveValidators;

  const activeGroups = groupBy === "city" ? cityGroups : countryGroups;

  const toggle = (
    <Box
      sx={{
        display: "flex",
        justifyContent: isOnMobile ? "center" : "flex-end",
        px: 2,
        pt: 1,
      }}
    >
      <ToggleButtonGroup
        value={groupBy}
        exclusive
        onChange={handleGroupByChange}
        size="small"
        sx={{
          "& .MuiToggleButton-root": {
            textTransform: "none",
            fontSize: "0.75rem",
            px: 1.5,
            py: 0.25,
          },
        }}
      >
        <ToggleButton value="city">{t("common.byCity")}</ToggleButton>
        <ToggleButton value="country">{t("common.byCountry")}</ToggleButton>
      </ToggleButtonGroup>
    </Box>
  );

  return (
    <>
      {isOnMobile ? (
        <Stack
          direction="column"
          sx={{
            justifyContent: "space-between",
            marginY: 2,
            overflow: "hidden",
            backgroundColor: backgroundColor,
            borderRadius: 2,
          }}
        >
          <MapMetrics
            validatorGeoMetric={validatorGeoMetric}
            isOnMobile={isOnMobile}
            isSkeletonLoading={isSkeletonLoading}
          />
          <Box sx={{display: "flex", justifyContent: "center", pb: 1.5}}>
            <Button
              size="small"
              variant="text"
              onClick={() => setShowMobileMap((prev) => !prev)}
              aria-expanded={showMobileMap}
              startIcon={<PublicOutlinedIcon fontSize="small" />}
              endIcon={showMobileMap ? <ExpandLessIcon /> : <ExpandMoreIcon />}
              sx={{textTransform: "none"}}
            >
              {showMobileMap ? t("common.hide") : t("common.show")}
            </Button>
          </Box>
          {showMobileMap && (
            <>
              {toggle}
              <ClientOnlyMap
                validatorGeoGroups={activeGroups}
                groupBy={groupBy}
              />
            </>
          )}
        </Stack>
      ) : (
        <Stack
          direction="row"
          sx={{
            justifyContent: "space-between",
            marginY: 4,
            overflow: "hidden",
            backgroundColor: backgroundColor,
          }}
        >
          <MapMetrics
            validatorGeoMetric={validatorGeoMetric}
            isOnMobile={isOnMobile}
            isSkeletonLoading={isSkeletonLoading}
          />
          <Box sx={{flex: 1, position: "relative"}}>
            {toggle}
            <ClientOnlyMap
              validatorGeoGroups={activeGroups}
              groupBy={groupBy}
            />
          </Box>
        </Stack>
      )}
    </>
  );
}
