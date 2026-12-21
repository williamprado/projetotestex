import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import WorkspaceMenuSettings from "../index";
import { DEFAULT_WORKSPACE_MENU_LAYOUT, WORKSPACE_MENU_OPTIONS } from "../../../constants/workspaceMenuOptions";

const mockPreferences = {};
const mockMenuOptions = WORKSPACE_MENU_OPTIONS;
const mockSidebarOrder = { version: 2, groups: DEFAULT_WORKSPACE_MENU_LAYOUT };
const mockSavePreferences = jest.fn(() => Promise.resolve());
const mockSaveSidebarOrder = jest.fn(value => Promise.resolve(value));
const mockResetSidebarOrder = jest.fn(() => Promise.resolve([]));

jest.mock("../../../context/WorkspacePreferencesContext", () => ({
  useWorkspacePreferences: () => ({
    preferences: mockPreferences, menuOptions: mockMenuOptions,
    sidebarOrder: mockSidebarOrder,
    savePreferences: mockSavePreferences, saveSidebarOrder: mockSaveSidebarOrder, resetSidebarOrder: mockResetSidebarOrder
  })
}));
jest.mock("react-beautiful-dnd", () => ({
  DragDropContext: ({ children }) => <div>{children}</div>,
  Droppable: ({ children }) => children({ innerRef: () => {}, droppableProps: {}, placeholder: null }),
  Draggable: ({ children }) => children({ innerRef: () => {}, draggableProps: {}, dragHandleProps: {} })
}));

describe("WorkspaceMenuSettings", () => {
  beforeEach(() => jest.clearAllMocks());
  it("renders the nine real groups and uses one save action for visibility and layout", async () => {
    render(<WorkspaceMenuSettings />);
    const groupNames = screen.getAllByLabelText("Nome do grupo");
    expect(groupNames).toHaveLength(9);
    expect(groupNames.map(input => input.value)).toEqual(expect.arrayContaining(["🏠 Início", "⚙️ Sistema"]));
    expect(screen.getAllByText("Salvar")).toHaveLength(1);
    fireEvent.click(screen.getByText("Salvar"));
    await waitFor(() => expect(mockSavePreferences).toHaveBeenCalledTimes(1));
    expect(mockSaveSidebarOrder).toHaveBeenCalledTimes(1);
  });
  it("keeps protected menus enabled when disabling all and restores defaults", async () => {
    render(<WorkspaceMenuSettings />);
    fireEvent.click(screen.getByText("Desativar todos"));
    fireEvent.click(screen.getByText("Salvar"));
    await waitFor(() => expect(mockSavePreferences).toHaveBeenCalled());
    expect(mockSavePreferences.mock.calls[0][0]["personalizacao-menus"]).toBe(true);
    fireEvent.click(screen.getByText("Restaurar padrão"));
    await waitFor(() => expect(mockResetSidebarOrder).toHaveBeenCalledTimes(1));
  });
});
