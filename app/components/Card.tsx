import type {BoxProps} from "@mui/material";
import type React from "react";
import {useContext} from "react";
import {StyleContext} from "../pages/Analytics/NetworkInfo/NetworkInfo";
import Surface from "./ui/Surface";

interface CardProps extends BoxProps {
  children: React.ReactNode;
}

export function CardWithStyle({children, ...props}: CardProps) {
  const style = useContext(StyleContext);

  return style === "default" ? (
    <Card {...props}>{children}</Card>
  ) : (
    <CardOutline {...props}>{children}</CardOutline>
  );
}

export function Card({children, sx, ...props}: CardProps) {
  return (
    <Surface
      variant="default"
      padding="md"
      {...props}
      sx={[
        {
          height: "100%",
          width: "100%",
        },
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
    >
      {children}
    </Surface>
  );
}

export function CardOutline({children, sx, ...props}: CardProps) {
  return (
    <Surface
      variant="default"
      padding="md"
      {...props}
      sx={[
        {
          height: "100%",
          width: "100%",
        },
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
    >
      {children}
    </Surface>
  );
}
