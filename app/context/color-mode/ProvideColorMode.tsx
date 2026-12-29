import {ThemeProvider} from "@mui/material/styles";
import type React from "react";
import {createContext, useContext, useEffect, useMemo} from "react";
import useProvideColorMode, {
  type ColorModeContext,
} from "./ProvideColorMode.State";

interface ProvideColorModeProps {
  children: React.ReactNode;
  waitForContentHydration?: boolean;
}

const colorModeContext = createContext<ColorModeContext | null>(null);
const contentHydrationContext = createContext<(() => void) | null>(null);
const themeContext = createContext<
  ReturnType<typeof useProvideColorMode>["theme"] | null
>(null);

export const ProvideColorMode: React.FC<ProvideColorModeProps> = ({
  children,
  waitForContentHydration = false,
}: ProvideColorModeProps) => {
  const {toggleColorMode, notifyContentHydrated, theme} = useProvideColorMode(
    waitForContentHydration,
  );

  // Memoize the context value to prevent unnecessary re-renders
  const colorModeValue = useMemo(() => ({toggleColorMode}), [toggleColorMode]);

  return (
    <colorModeContext.Provider value={colorModeValue}>
      <contentHydrationContext.Provider value={notifyContentHydrated}>
        <themeContext.Provider value={theme}>
          <ThemeProvider theme={theme}>{children}</ThemeProvider>
        </themeContext.Provider>
      </contentHydrationContext.Provider>
    </colorModeContext.Provider>
  );
};

/**
 * Placed alongside `<Outlet />` inside its `<Suspense>` boundary so
 * `ProvideColorMode` waits for lazy SSR route chunks to finish hydrating in
 * `SSR_DEFAULT_MODE` before switching to a saved light preference.
 */
export const ColorModeHydrationGate: React.FC = () => {
  const notifyContentHydrated = useContext(contentHydrationContext);

  useEffect(() => {
    notifyContentHydrated?.();
  }, [notifyContentHydrated]);

  return null;
};

export const useColorMode = (): ColorModeContext => {
  const context = useContext(colorModeContext);
  if (!context) {
    throw new Error("useColorMode must be used within a ColorModeContext");
  }
  return context;
};

/**
 * Hook to get only the theme
 * Component will only re-render when theme changes
 */
export const useThemeFromContext = () => {
  const context = useContext(themeContext);
  if (!context) {
    throw new Error("useThemeFromContext must be used within a ThemeContext");
  }
  return context;
};
