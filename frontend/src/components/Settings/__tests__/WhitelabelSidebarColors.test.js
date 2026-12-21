import React from "react";
import { render, screen } from "@testing-library/react";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";
import Whitelabel from "../Whitelabel";
import ColorModeContext from "../../../layout/themeContext";

jest.mock("../../../hooks/useAuth.js/index.js", () => () => ({ getCurrentUserInfo: () => Promise.resolve({ super: false }) }));
jest.mock("../../../hooks/useSettings", () => () => ({ update: jest.fn().mockResolvedValue({}) }));
jest.mock("../../OnlyForSuperUser", () => ({ yes }) => yes());
jest.mock("../../../services/api", () => ({ __esModule: true, default: { post: jest.fn(), put: jest.fn(), get: jest.fn().mockResolvedValue({ data: [] }) } }));

it("renders the real Whitelabel controls with persisted sidebar colors", async () => {
  render(<ThemeProvider theme={createTheme({ calculatedLogoLight: () => "", calculatedLogoDark: () => "" })}>
    <ColorModeContext.Provider value={{ colorMode: { setThemeColor: jest.fn() } }}>
      <Whitelabel settings={[{ key: "sidebarGroupBackgroundColor", value: "#123456" }, { key: "sidebarSubmenuBackgroundColor", value: "#ABCDEF" }]} />
    </ColorModeContext.Provider>
  </ThemeProvider>);
  expect((await screen.findByLabelText("Grupos do menu — modo claro")).value).toBe("#EAF2FF");
  expect(screen.getByLabelText("Grupos do menu — modo escuro").value).toBe("#123456");
  expect(screen.getByLabelText("Submenus — modo claro").value).toBe("#ABCDEF");
  expect(screen.getByLabelText("Submenus — modo escuro").value).toBe("#1E1F20");
  expect(screen.getByLabelText("Fundo da barra lateral — modo claro").value).toBe("#F9FAFB");
  expect(screen.getByLabelText("Fundo da barra lateral — modo escuro").value).toBe("#1E1F20");
  expect(screen.getByLabelText("Restaurar Cor dos botões — modo claro")).not.toBeNull();
});
