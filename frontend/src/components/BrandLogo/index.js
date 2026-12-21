import React, { useState } from "react";
import { useTheme } from "@material-ui/core/styles";

// Branding stays empty until a configured logo is available, including on reload.
const BrandLogo = ({ variant = "auto", alt = "Logo", ...props }) => {
  const theme = useTheme();
  const [failedSource, setFailedSource] = useState(null);
  const mode = variant === "auto" ? theme.mode || theme.palette?.type : variant;
  const source = mode === "dark"
    ? theme.calculatedLogoDark?.() || theme.appLogoDark || theme.appLogoLight
    : theme.calculatedLogoLight?.() || theme.appLogoLight || theme.appLogoDark;

  if (!source || source === failedSource) return null;

  return <img {...props} src={source} alt={alt} onError={() => setFailedSource(source)} />;
};

export default BrandLogo;
