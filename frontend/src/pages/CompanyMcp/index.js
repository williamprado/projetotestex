import React, { useContext } from "react";
import { Typography } from "@material-ui/core";
import CompanyMcpSettings from "../../components/CompanyMcpSettings";
import ForbiddenPage from "../../components/ForbiddenPage";
import { AuthContext } from "../../context/Auth/AuthContext";

export default function CompanyMcp() {
  const { user } = useContext(AuthContext);
  if (!["admin", "super"].includes(user.profile)) return <ForbiddenPage />;
  return (
    <main
      style={{
        padding: 24,
        width: "100%",
        minWidth: 0,
        boxSizing: "border-box",
      }}
    >
      <Typography variant="h5" component="h1" style={{ marginBottom: 8 }}>
        MCP / IA externa
      </Typography>
      <Typography color="textSecondary" style={{ marginBottom: 24 }}>
        Integrações, permissões e execuções de assistentes externos.
      </Typography>
      <CompanyMcpSettings />
    </main>
  );
}
