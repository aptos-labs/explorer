import {type BoxProps, Stack} from "@mui/material";
import type * as React from "react";
import Surface from "../ui/Surface";

interface ContentBoxProps extends BoxProps {
  children: React.ReactNode;
}

export default function ContentBox({children, sx, ...props}: ContentBoxProps) {
  return (
    <Surface
      variant="default"
      padding="lg"
      {...props}
      sx={[
        {
          marginTop: 3,
          overflowWrap: "break-word",
          wordBreak: "break-word",
          minWidth: 0,
        },
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
    >
      <Stack direction="column" spacing={4}>
        {children}
      </Stack>
    </Surface>
  );
}
