import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useHistory, useLocation } from "react-router-dom";
import {
  makeStyles,
  AppBar,
  Toolbar,
  Typography,
  IconButton,
  Menu,
  MenuItem,
  Avatar,
  Box,
  useTheme,
  useMediaQuery,
  Drawer,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Divider,
  Chip,
  Badge,
  Tooltip,
  Collapse,
} from "@material-ui/core";

// Ícones
import DashboardIcon from "@material-ui/icons/Dashboard";
import PeopleIcon from "@material-ui/icons/People";
import WhatsAppIcon from "@material-ui/icons/WhatsApp";
import ContactsIcon from "@material-ui/icons/Contacts";
import DeviceHubIcon from "@material-ui/icons/DeviceHub";
import GroupIcon from "@material-ui/icons/Group";
import GroupWorkIcon from "@material-ui/icons/GroupWork";
import SmartToyIcon from "@material-ui/icons/Android";
import ViewListIcon from "@material-ui/icons/ViewList";
import AnnouncementIcon from "@material-ui/icons/Announcement";
import BuildIcon from "@material-ui/icons/Build";
import BusinessIcon from "@material-ui/icons/Business";
import BusinessCenterIcon from "@material-ui/icons/BusinessCenter";
import PersonAddIcon from "@material-ui/icons/PersonAdd";
import ExpandMoreIcon from "@material-ui/icons/ExpandMore";
import ExpandLessIcon from "@material-ui/icons/ExpandLess";
import NotificationsIcon from "@material-ui/icons/Notifications";
import VolumeUpIcon from "@material-ui/icons/VolumeUp";
import RefreshIcon from "@material-ui/icons/Refresh";
import SyncIcon from "@material-ui/icons/Sync";
import ArrowBackIcon from "@material-ui/icons/ArrowBack";
import CachedIcon from "@material-ui/icons/Cached";
import NotificationsActiveIcon from "@material-ui/icons/NotificationsActive";
import ExitToAppIcon from "@material-ui/icons/ExitToApp";
import AccountCircleIcon from "@material-ui/icons/AccountCircle";
import PersonIcon from "@material-ui/icons/Person";
import Brightness4Icon from "@material-ui/icons/Brightness4";
import Brightness7Icon from "@material-ui/icons/Brightness7";
import PsychologyIcon from "@mui/icons-material/Psychology";
import PeopleOutlineIcon from "@mui/icons-material/PeopleOutline";
import BusinessCenterOutlinedIcon from "@mui/icons-material/BusinessCenterOutlined";
import LocalAtmIcon from "@mui/icons-material/LocalAtm";
import PlayCircleOutlineIcon from "@mui/icons-material/PlayCircleOutline";
import ViewKanbanIcon from "@mui/icons-material/ViewKanban";
import BuildCircleIcon from "@mui/icons-material/BuildCircle";
import HelpOutlineIcon from "@material-ui/icons/HelpOutline";
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import LabelOutlinedIcon from "@mui/icons-material/LabelOutlined";
import FolderSpecialIcon from "@mui/icons-material/FolderSpecial";
import CloudUploadOutlinedIcon from "@mui/icons-material/CloudUploadOutlined";
import CampaignOutlinedIcon from "@mui/icons-material/CampaignOutlined";
import DynamicFeedOutlinedIcon from "@mui/icons-material/DynamicFeedOutlined";
import AccountTreeIcon from "@mui/icons-material/AccountTree";
import ListAltIcon from "@material-ui/icons/ListAlt";
import ScheduleIcon from "@material-ui/icons/Schedule";
import TuneIcon from "@material-ui/icons/Tune";
import MenuIcon from "@material-ui/icons/Menu";
import CloseIcon from "@material-ui/icons/Close";
import AttachMoneyIcon from "@material-ui/icons/AttachMoney";
import FolderIcon from "@material-ui/icons/Folder";
import ShareIcon from "@material-ui/icons/Share";
import ChatIcon from "@material-ui/icons/Chat";
import ExtensionIcon from "@material-ui/icons/Extension";
import FlashOnIcon from "@material-ui/icons/FlashOn";
import SimCardIcon from "@mui/icons-material/SimCard";
import QuestionAnswerIcon from "@material-ui/icons/QuestionAnswer";
import AttachFileIcon from "@material-ui/icons/AttachFile";
import VideoLibraryIcon from "@material-ui/icons/VideoLibrary";
import PhotoIcon from "@material-ui/icons/Photo";
import PlayCircleFilledIcon from "@material-ui/icons/PlayCircleFilled";
import QueueIcon from "@material-ui/icons/Queue";
import PhoneIcon from "@material-ui/icons/Phone";
import LabelIcon from "@material-ui/icons/Label";
import TrendingUpIcon from "@material-ui/icons/TrendingUp";
import AssignmentIcon from "@material-ui/icons/Assignment";
import DescriptionIcon from "@material-ui/icons/Description";
import DragIndicatorIcon from "@material-ui/icons/DragIndicator";
import { DragDropContext, Draggable, Droppable } from "react-beautiful-dnd";
import { toast } from "react-toastify";

import { AuthContext } from "../context/Auth/AuthContext";
import { usePlanPermissions } from "../context/PlanPermissionsContext";
import { useWorkspacePreferences } from "../context/WorkspacePreferencesContext";
import NotificationsVolume from "../components/NotificationsVolume";
import NotificationCenter from "../components/NotificationCenter";
import UserModal from "../components/UserModal";
import ProductivityTimer from "./ProductivityTimer";
import { getBackendUrl } from "../config";
import { i18n } from "../translate/i18n";
import f002Image from "../assets/f002.png";
import BrandLogo from "../components/BrandLogo";
import ColorModeContext from "./themeContext";
import { useSystemAlert } from "../components/SystemAlert";
import SendIcon from "@material-ui/icons/Send";
import QuickSendModal from "../components/QuickSendModal";
import RefreshOptionsModal from "../components/RefreshOptionsModal";
import WhatsAppWarmupModal from "../components/WhatsAppWarmupModal";
import EcosystemInvite from "../components/EcosystemInvite";
import WebphoneSidePanel from "../components/WebphoneSidePanel";
import { applySidebarDrag, buildSidebarGroups, cloneDefaultSidebarLayout, flattenNavigationLeaves, hydrateSidebarLayout } from "../utils/sidebarLayout";
import { WORKSPACE_MENU_OPTIONS } from "../constants/workspaceMenuOptions";

const backendUrl = getBackendUrl();

const collapsedDrawerWidth = 72;
const expandedDrawerWidth = 220;

const useStyles = makeStyles((theme) => ({
  root: {
    display: "flex",
    height: "100vh",
    backgroundColor: theme.palette.bgDefault || theme.palette.background.default,
  },
  // Header Styles - Fundo transparente
  appBar: (props) => ({
    backgroundColor: "transparent !important",
    background: "transparent !important",
    color: "#3b82f6",
    boxShadow: "none !important",
    borderBottom: "none",
    zIndex: theme.zIndex.drawer + 1,
    marginLeft: props.drawerWidth,
    width: `calc(100% - ${props.drawerWidth}px)`,
    transition: "margin-left 0.2s ease, width 0.2s ease",
    [theme.breakpoints.down("md")]: {
      marginLeft: 0,
      width: "100%",
    },
  }),
  toolbar: {
    minHeight: "64px",
    padding: "0 24px",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerLeft: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    flex: 1,
    minWidth: 0,
  },
  menuButton: (props) => ({
    display: "none",
    color: "#3b82f6",
    [theme.breakpoints.down("md")]: {
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      width: "40px",
      height: "40px",
      borderRadius: "50%",
      backgroundColor: props.primaryColor || "#3b82f6",
      "& .MuiSvgIcon-root": {
        fontSize: "20px",
        color: "#ffffff",
      },
    },
  }),
  hamburgerButton: (props) => ({
    width: "40px",
    height: "40px",
    borderRadius: "50%",
    color: "#ffffff",
    backgroundColor: props.primaryColor || "#3b82f6",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    transition: "all 0.2s ease",
    "& .MuiSvgIcon-root": {
      fontSize: "20px",
      color: "#ffffff",
    },
    "&:hover": {
      backgroundColor: props.primaryColor || "#2563eb",
      filter: "brightness(0.9)",
      transform: "scale(1.05)",
    },
    [theme.breakpoints.down("md")]: {
      display: "none",
    },
  }),
  topMenuToggleBtn: {
    width: "40px",
    height: "40px",
    borderRadius: "50%",
    color: theme.palette.text.primary,
    backgroundColor: theme.palette.bgHover,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    transition: "all 0.2s ease",
    "& .MuiSvgIcon-root": {
      fontSize: "20px",
      color: theme.palette.text.primary,
    },
    "&:hover": {
      backgroundColor: theme.palette.bgActive,
      transform: "scale(1.05)",
    },
    "&:focus-visible": {
      outline: `2px solid ${theme.palette.primary.main}`,
      outlineOffset: "2px",
    },
    [theme.breakpoints.down("md")]: {
      display: "none",
    },
  },
  quickNavRow: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    flex: 1,
    minWidth: 0,
    overflowX: "auto",
    overflowY: "hidden",
    flexWrap: "nowrap",
    scrollbarWidth: "none",
    "&::-webkit-scrollbar": {
      display: "none",
    },
    [theme.breakpoints.down("sm")]: {
      display: "none",
    },
  },
  quickNavBtn: (props) => ({
    backgroundColor: props.primaryColor || theme.palette.quickNavBg,
    color: theme.palette.quickNavText,
    borderRadius: "8px",
    padding: "0 10px",
    minWidth: "84px",
    height: "34px",
    fontSize: "11px",
    fontWeight: 600,
    textTransform: "none",
    letterSpacing: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "6px",
    whiteSpace: "nowrap",
    flexShrink: 0,
    lineHeight: 1,
    transition: "all 0.2s ease",
    border: `1px solid ${theme.palette.type === "dark" ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.08)"}`,
    cursor: "pointer",
    "&:hover": {
      backgroundColor: props.primaryColor || theme.palette.quickNavHover,
      filter: "brightness(0.85)",
      transform: "translateY(-1px)",
      boxShadow: "0 2px 8px rgba(0,0,0,0.35)",
    },
    "&.quickNavActive": {
      backgroundColor: props.primaryColor || (theme.palette.type === "dark" ? "#0f172a" : "#000000"),
      filter: "brightness(0.7)",
      border: "1px solid rgba(255,255,255,0.18)",
      boxShadow: "0 0 0 2px rgba(255,255,255,0.08)",
    },
  }),
  mobileLogo: {
    display: "none",
    [theme.breakpoints.down("sm")]: {
      display: "flex",
      alignItems: "center",
      height: "40px",
      "& img": {
        height: "36px",
        width: "auto",
      },
    },
  },
  headerRight: {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: "8px",
    height: "100%",
    flexShrink: 0,
  },
  iconButton: (props) => ({
    width: "40px",
    height: "40px",
    borderRadius: "50%",
    color: "#ffffff",
    backgroundColor: props.primaryColor || "#3b82f6",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    transition: "all 0.2s ease",
    "& .MuiSvgIcon-root": {
      fontSize: "20px",
      color: "#ffffff",
    },
    "&:hover": {
      backgroundColor: props.primaryColor || "#2563eb",
      filter: "brightness(0.9)",
      transform: "scale(1.05)",
    },
  }),
  avatar: (props) => ({
    width: "40px",
    height: "40px",
    cursor: "pointer",
    border: "2px solid #e5e7eb",
    backgroundColor: props.primaryColor || "#3b82f6",
    transition: "all 0.2s ease",
    "&:hover": {
      borderColor: props.primaryColor || "#3b82f6",
      transform: "scale(1.05)",
    },
  }),
  // Sidebar follows the authenticated workspace theme.
  drawer: (props) => ({
    width: props.drawerWidth,
    flexShrink: 0,
    [theme.breakpoints.down("md")]: {
      display: "none",
    },
  }),
  drawerPaper: (props) => ({
    width: props.drawerWidth,
    backgroundColor: theme.palette.sidebarBackground || "#f9fafb",
    borderRight: "none",
    borderTopRightRadius: 18,
    borderBottomRightRadius: 0,
    overflowX: "hidden",
    overflowY: "auto",
    scrollbarWidth: "none",
    transition: "width 0.2s ease, background-color 0.3s ease",
    [theme.breakpoints.down("md")]: {
      borderTopRightRadius: 0,
      borderBottomRightRadius: 0,
    },
    "&::-webkit-scrollbar": {
      display: "none",
    },
  }),
  mobileDrawer: {
    [theme.breakpoints.up("lg")]: {
      display: "none",
    },
  },
  drawerHeader: (props) => ({
    display: "flex",
    alignItems: "center",
    justifyContent: props.drawerWidth > collapsedDrawerWidth ? "flex-start" : "center",
    padding: props.drawerWidth > collapsedDrawerWidth ? "16px 12px" : "16px 0",
    minHeight: "64px",
    width: "100%",
    boxSizing: "border-box",
    backgroundColor: theme.palette.sidebarBackground || "#f9fafb",
  }),
  logo: (props) => ({
    display: "flex",
    alignItems: "center",
    justifyContent: props.drawerWidth > collapsedDrawerWidth ? "flex-start" : "center",
    cursor: "pointer",
    width: "100%",
  }),
  logoIcon: (props) => ({
    fontSize: props.drawerWidth > collapsedDrawerWidth ? "36px" : "32px",
    color: "#3b82f6",
    transition: "font-size 0.2s ease",
  }),
  logoText: {
    display: "none",
  },
  companyLogo: (props) => ({
    height: "36px",
    width: props.drawerWidth > collapsedDrawerWidth ? "160px" : "36px",
    objectFit: "contain",
    borderRadius: "8px",
    transition: "width 0.2s ease",
  }),
  faviconLogo: {
    height: "32px",
    width: "32px",
    objectFit: "contain",
    borderRadius: "6px",
  },
  sidebarContent: (props) => ({
    flex: 1,
    overflowY: "auto",
    overflowX: "hidden",
    padding: props.drawerWidth > collapsedDrawerWidth ? "12px 8px" : "8px 0",
    width: "100%",
    boxSizing: "border-box",
    scrollbarWidth: "none",
    "&::-webkit-scrollbar": {
      display: "none",
    },
  }),
  menuSectionLabel: (props) => ({
    display: props.drawerWidth > collapsedDrawerWidth ? "flex" : "none",
    alignItems: "center",
    gap: "6px",
    fontSize: "0.68rem",
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    color: theme.palette.text.secondary,
    margin: "12px 16px 4px",
  }),
  menuGroupHeader: (props) => ({
    display: props.drawerWidth > collapsedDrawerWidth ? "flex" : "none",
    alignItems: "center",
    gap: 6,
    minHeight: 36,
    padding: "8px 10px",
    margin: "10px 2px 5px",
    borderRadius: 8,
    backgroundColor: theme.palette.sidebarGroupBackground || "#065183",
    color: theme.palette.sidebarGroupText || "#FFFFFF",
    fontSize: "14px",
    fontWeight: 600,
    lineHeight: 1.35,
    whiteSpace: "normal",
    overflowWrap: "anywhere",
    boxSizing: "border-box",
  }),
  menuList: (props) => ({
    padding: 0,
    display: "flex",
    flexDirection: "column",
    alignItems: props.drawerWidth > collapsedDrawerWidth ? "stretch" : "center",
    gap: "4px",
  }),
  menuItem: (props) => ({
    padding: props.drawerWidth > collapsedDrawerWidth ? "10px 14px" : "12px",
    margin: "0",
    borderRadius: "12px",
    transition: "all 0.2s ease",
    minHeight: "auto",
    width: props.drawerWidth > collapsedDrawerWidth ? "100%" : "48px",
    height: "48px",
    display: "flex",
    alignItems: "center",
    justifyContent: props.drawerWidth > collapsedDrawerWidth ? "flex-start" : "center",
    gap: props.drawerWidth > collapsedDrawerWidth ? "12px" : 0,
    "&:hover": {
      backgroundColor: theme.palette.action.hover,
      "& .MuiListItemIcon-root": {
        color: theme.palette.primary.main,
      },
    },
    "&.active": {
      backgroundColor: theme.palette.action.selected,
      "& .MuiListItemIcon-root": {
        color: theme.palette.primary.main,
      },
    },
  }),
  sidebarDroppable: {
    display: "flex",
    flexDirection: "column",
    alignItems: "inherit",
    gap: "inherit",
    width: "100%",
  },
  draggableMenuItem: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    alignItems: "inherit",
    width: "100%",
    borderRadius: "12px",
    outline: "none",
    "&:hover $menuDragHandle": {
      opacity: 0.55,
    },
    "&.dragging": {
      backgroundColor: "rgba(59, 130, 246, 0.28)",
      boxShadow: "0 12px 28px rgba(0, 0, 0, 0.35)",
      "& $menuDragHandle": {
        opacity: 0.95,
      },
    },
  },
  menuDragHandle: {
    position: "absolute",
    right: 6,
    top: 15,
    display: "flex",
    color: theme.palette.text.secondary,
    opacity: 0.35,
    transition: "opacity 0.15s ease",
    pointerEvents: "auto",
    cursor: "grab",
    "& .MuiSvgIcon-root": {
      fontSize: "18px",
    },
  },
  menuDragHandleGroup: {
    right: 30,
  },
  kanbanMenuItem: {
    "&:hover": {
      backgroundColor: "rgba(31, 157, 85, 0.14)",
      "& .MuiListItemIcon-root": {
        color: "#ffffff",
      },
    },
    "&.Mui-focusVisible": {
      backgroundColor: "rgba(31, 157, 85, 0.2)",
      boxShadow: "0 0 0 2px rgba(31, 157, 85, 0.35)",
    },
  },
  kanbanMenuItemActive: {
    background: "linear-gradient(135deg, rgba(31, 157, 85, 0.4) 0%, rgba(21, 128, 61, 0.5) 100%)",
    border: "1px solid rgba(34, 197, 94, 0.55)",
    "& .MuiListItemIcon-root": {
      color: "#ffffff",
    },
  },
  menuIcon: (props) => ({
    minWidth: props.drawerWidth > collapsedDrawerWidth ? "auto" : "initial",
    color: theme.palette.text.secondary,
    margin: props.drawerWidth > collapsedDrawerWidth ? "0 0 0 4px" : 0,
    "& .MuiSvgIcon-root": {
      fontSize: "22px",
    },
  }),
  menuText: (props) => ({
    display: props.drawerWidth > collapsedDrawerWidth ? "block" : "none",
    color: theme.palette.text.primary,
    fontSize: "12px",
    fontWeight: 500,
    letterSpacing: "0.2px",
  }),
  badge: {
    "& .MuiBadge-badge": {
      backgroundColor: "#ef4444",
      color: "#ffffff",
      fontSize: "10px",
      minWidth: "16px",
      height: "16px",
      top: "4px",
      right: "4px",
    },
  },
  menuDivider: (props) => ({
    width: props.drawerWidth > collapsedDrawerWidth ? "80%" : "32px",
    height: "1px",
    backgroundColor: theme.palette.divider,
    margin: props.drawerWidth > collapsedDrawerWidth ? "12px auto" : "8px auto",
  }),
  submenuParent: (props) => ({
    padding: props.drawerWidth > collapsedDrawerWidth ? "10px 14px" : "12px",
    margin: "0",
    borderRadius: "12px",
    transition: "all 0.2s ease",
    minHeight: "auto",
    width: props.drawerWidth > collapsedDrawerWidth ? "100%" : "48px",
    height: "48px",
    display: "flex",
    alignItems: "center",
    justifyContent: props.drawerWidth > collapsedDrawerWidth ? "flex-start" : "center",
    gap: props.drawerWidth > collapsedDrawerWidth ? "12px" : 0,
    cursor: "pointer",
    "&:hover": {
      backgroundColor: theme.palette.action.hover,
      "& .MuiListItemIcon-root": {
        color: theme.palette.primary.main,
      },
    },
    "&.active": {
      backgroundColor: theme.palette.action.selected,
    },
  }),
  submenuExpandIcon: (props) => ({
    color: theme.palette.text.secondary,
    fontSize: "18px",
    marginLeft: "auto",
    display: props.drawerWidth > collapsedDrawerWidth ? "block" : "none",
    transition: "transform 0.2s ease",
  }),
  submenuList: (props) => ({
    paddingLeft: props.drawerWidth > collapsedDrawerWidth ? "20px" : 0,
    paddingTop: 0,
    paddingBottom: 0,
  }),
  submenuItem: (props) => ({
    backgroundColor: theme.palette.sidebarSubmenuBackground || "#1E1F20",
    color: theme.palette.sidebarSubmenuText || "#FFFFFF",
    padding: props.drawerWidth > collapsedDrawerWidth ? "6px 14px 6px 16px" : "8px",
    margin: "0",
    borderRadius: "8px",
    transition: "all 0.2s ease",
    minHeight: "auto",
    width: props.drawerWidth > collapsedDrawerWidth ? "100%" : "40px",
    height: "36px",
    display: "flex",
    alignItems: "center",
    justifyContent: props.drawerWidth > collapsedDrawerWidth ? "flex-start" : "center",
    "&:hover": {
      backgroundColor: theme.palette.action.hover,
    },
    "&.active": {
      backgroundColor: "transparent",
    },
  }),
  submenuText: (props) => ({
    display: props.drawerWidth > collapsedDrawerWidth ? "block" : "none",
    color: theme.palette.sidebarSubmenuText || "#FFFFFF",
    fontSize: "12px",
    fontWeight: 400,
    letterSpacing: "0.2px",
  }),
  submenuTextActive: {
    position: "relative",
    "&::after": {
      content: '""',
      position: "absolute",
      bottom: -2,
      left: 0,
      width: "20px",
      height: "2px",
      backgroundColor: theme.palette.primary.main,
      borderRadius: "1px",
    },
  },
  // Content Styles
  content: (props) => ({
    flex: 1,
    overflow: "auto",
    marginTop: props.shouldHideLayout ? 0 : (props.topMenuVisible ? "112px" : "64px"),
    backgroundColor: theme.palette.bgDefault || theme.palette.background.default,
    height: props.shouldHideLayout ? "100vh" : (props.topMenuVisible ? "calc(100vh - 112px)" : "calc(100vh - 64px)"),
    transition: "margin-top 0.25s ease, height 0.25s ease",
    [theme.breakpoints.down("md")]: {
      marginTop: props.shouldHideLayout ? 0 : "64px",
      height: props.shouldHideLayout ? "100vh" : "calc(100vh - 64px)",
    },
    [theme.breakpoints.down("sm")]: {
      marginTop: props.shouldHideLayout ? 0 : "64px",
      height: props.shouldHideLayout ? "100vh" : "calc(100vh - 64px - 70px)",
    },
  }),
  // Mobile Bottom Navigation
  mobileBottomNav: {
    display: "none",
    [theme.breakpoints.down("sm")]: {
      display: "flex",
      position: "fixed",
      bottom: 0,
      left: 0,
      right: 0,
      height: "70px",
      backgroundColor: theme.palette.background.paper,
      borderTop: `1px solid ${theme.palette.borderDefault}`,
      justifyContent: "space-around",
      alignItems: "center",
      zIndex: theme.zIndex.drawer + 2,
      padding: "0 8px",
      paddingBottom: "env(safe-area-inset-bottom)",
      boxShadow: "0 -4px 20px rgba(0, 0, 0, 0.08)",
    },
  },
  mobileNavItem: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    padding: "8px 12px",
    borderRadius: "12px",
    cursor: "pointer",
    transition: "all 0.2s ease",
    color: theme.palette.text.primary,
    minWidth: "56px",
    "&:hover": {
      backgroundColor: theme.palette.bgHover,
    },
    "&.active": {
      color: theme.palette.primary.main,
      backgroundColor: theme.palette.bgActive,
      "& $mobileNavIcon": {
        color: "#3b82f6",
      },
      "& $mobileNavLabel": {
        color: "#3b82f6",
        fontWeight: 600,
      },
    },
  },
  mobileNavIcon: {
    fontSize: "24px",
    marginBottom: "2px",
  },
  mobileNavLabel: {
    fontSize: "10px",
    fontWeight: 500,
    textAlign: "center",
    lineHeight: 1.2,
  },
  mobileNavHamburgerBtn: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    padding: "8px 12px",
    borderRadius: "12px",
    cursor: "pointer",
    transition: "all 0.2s ease",
    color: theme.palette.text.primary,
    minWidth: "56px",
    "&:hover": {
      backgroundColor: theme.palette.bgHover,
    },
    "&.active": {
      color: theme.palette.primary.main,
      backgroundColor: theme.palette.bgActive,
    },
  },
  mobileNavHamburgerIcon: {
    fontSize: "24px",
    marginBottom: "2px",
  },
  mobileNavDrawer: {
    "& .MuiDrawer-paper": {
      borderTopLeftRadius: "16px",
      borderTopRightRadius: "16px",
      maxHeight: "70vh",
      padding: "0 0 env(safe-area-inset-bottom)",
    },
  },
  mobileNavDrawerHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "16px 16px 8px",
    borderBottom: `1px solid ${theme.palette.borderDefault}`,
  },
  mobileNavDrawerTitle: {
    fontWeight: 600,
    fontSize: "15px",
    color: theme.palette.text.primary,
  },
  mobileNavDrawerSearch: {
    padding: "10px 12px 0",
    "& input": {
      width: "100%",
      boxSizing: "border-box",
      padding: "9px 12px",
      fontSize: 14,
      borderRadius: 10,
      border: `1px solid ${theme.palette.borderDefault}`,
      backgroundColor: theme.palette.bgHover,
      color: theme.palette.text.primary,
      outline: "none",
      "&:focus": {
        borderColor: theme.palette.primary.main,
      },
    },
  },
  mobileNavDrawerGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(4, 1fr)",
    gap: "8px",
    padding: "12px",
    overflowY: "auto",
  },
  mobileNavDrawerItem: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    padding: "12px 8px",
    borderRadius: "12px",
    cursor: "pointer",
    transition: "all 0.2s ease",
    color: theme.palette.text.secondary,
    gap: "6px",
    "&:hover": {
      backgroundColor: theme.palette.bgHover,
      color: theme.palette.primary.main,
    },
    "&.active": {
      backgroundColor: theme.palette.bgActive,
      color: theme.palette.primary.main,
    },
  },
  mobileNavDrawerItemLabel: {
    fontSize: "11px",
    fontWeight: 500,
    textAlign: "center",
    lineHeight: 1.2,
  },
  contentWithMobileNav: {
    // A altura do conteúdo já desconta os 70px da barra inferior. O antigo
    // padding de 80px somava a mesma reserva duas vezes: as páginas ficavam
    // com uma faixa inútil embaixo e, nas que se dimensionam pela viewport,
    // o fim da página saía da área visível. Aqui fica só a folga da barra de
    // gestos do aparelho.
    [theme.breakpoints.down("sm")]: {
      paddingBottom: "env(safe-area-inset-bottom)",
    },
  },
  contentInsideTicket: {
    overflow: "hidden !important",
    [theme.breakpoints.down("sm")]: {
      height: "calc(100vh - 64px) !important",
      overflow: "hidden !important",
    },
  },
  hideOnMobile: {
    [theme.breakpoints.down("sm")]: {
      display: "none !important",
    },
  },
  mobileSearchBtn: (props) => ({
    display: "none",
    [theme.breakpoints.down("sm")]: {
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      width: "40px",
      height: "40px",
      borderRadius: "50%",
      backgroundColor: props.primaryColor || "#3b82f6",
      "& .MuiSvgIcon-root": {
        fontSize: "20px",
        color: "#ffffff",
      },
    },
  }),
  hideOnSmMobile: {
    [theme.breakpoints.down("sm")]: {
      display: "none !important",
    },
  },
  // Menu Dropdown
  dropdownMenu: {
    marginTop: "8px",
    "& .MuiPaper-root": {
      borderRadius: "12px",
      boxShadow: "0 10px 25px rgba(0, 0, 0, 0.15)",
      border: `1px solid ${theme.palette.dropdownBorder || theme.palette.borderDefault}`,
      backgroundColor: theme.palette.dropdownBg || theme.palette.background.paper,
    },
  },
  dropdownItem: {
    padding: "12px 16px",
    fontSize: "14px",
    color: theme.palette.dropdownText || theme.palette.text.primary,
    "&:hover": {
      backgroundColor: theme.palette.dropdownHover || theme.palette.bgHover,
    },
  },
  dropdownIcon: {
    minWidth: "36px",
    color: theme.palette.dropdownMuted || theme.palette.text.secondary,
  },
  divider: {
    margin: "8px 0",
    backgroundColor: theme.palette.dropdownBorder || theme.palette.divider,
  },
  // Estilos do Banner IA SDR
  aiSdrBanner: {
    margin: "16px 12px 20px 12px",
    padding: "0",
    background: "#2a2a2a",
    borderRadius: "12px",
    color: "white",
    boxShadow: "0 4px 16px rgba(0, 0, 0, 0.2)",
    position: "relative",
    overflow: "hidden",
  },
  bannerContent: {
    padding: "16px",
    position: "relative",
    zIndex: 2,
  },
  bannerTitle: {
    fontSize: "14px",
    fontWeight: "600",
    color: "white !important",
    marginBottom: "4px",
    lineHeight: "1.3",
  },
  bannerSubtitle: {
    fontSize: "11px",
    color: "rgba(255, 255, 255, 0.7) !important",
    lineHeight: "1.4",
    fontWeight: "400",
    marginBottom: "12px",
  },
  bannerImage: {
    width: "100%",
    height: "120px",
    backgroundImage: `url(${f002Image})`,
    backgroundSize: "cover",
    backgroundPosition: "center",
    borderRadius: "8px",
    marginBottom: "12px",
    position: "relative",
    "&::after": {
      content: '""',
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      background: "linear-gradient(to top, rgba(0,0,0,0.3), transparent)",
      borderRadius: "8px",
    },
  },
  bannerButton: {
    width: "100%",
    padding: "10px 16px",
    background: "#ffffff",
    border: "none",
    borderRadius: "8px",
    color: "#2a2a2a",
    fontSize: "12px",
    fontWeight: "600",
    cursor: "pointer",
    transition: "all 0.2s ease",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "6px",
    "&:hover": {
      background: "#f0f0f0",
      transform: "translateY(-1px)",
    },
  },
}));

// ── Ordem pessoal do menu lateral ────────────────────────────────────────
// Chave estável de cada item do menu lateral: menuKey quando existe, senão o
// título sem acentos (ex.: "CRM Kanban" -> "crm-kanban"). É o que fica salvo
// na ordem personalizada do usuário.
const slugifyMenuTitle = (title = "") =>
  String(title)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");


const LoggedInLayout = ({ children }) => {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const [sidebarPinned, setSidebarPinned] = useState(() => {
    return localStorage.getItem("sidebarPinned") === "true";
  });
  const [drawerExpanded, setDrawerExpanded] = useState(() => !isMobile || sidebarPinned);
  const drawerWidth = isMobile
    ? expandedDrawerWidth
    : drawerExpanded
      ? expandedDrawerWidth
      : collapsedDrawerWidth;
  const showMenuLabels = drawerWidth > collapsedDrawerWidth || isMobile;
  const primaryColor = theme.palette.primary.main || "#3b82f6";
  const history = useHistory();
  const location = useLocation();

  const { user, handleLogout, loading, isMobileSession } = useContext(AuthContext);
  const { isMenuVisible, sidebarOrder, saveSidebarOrder } = useWorkspacePreferences();
  const isAdmin = user?.profile === "admin";
  const isSuperAdmin = Boolean(user?.super) || (isAdmin && user?.companyId === 1);
  const { toggleColorMode, mode: colorMode } = useContext(ColorModeContext);
  const {
    planActive,
    loading: planLoading,
    gestor_financeiro_ia,
    propostas,
    followUps,
    webphone,
    copiloto,
  } = usePlanPermissions();
  const { showAlert } = useSystemAlert();

  // Verificar se está no modo mobile app (via URL params)
  const urlParams = new URLSearchParams(location.search);
  const mobileApp = urlParams.get('mobileApp') === 'true';
  const hideHeader = urlParams.get('hideHeader') === 'true';
  const hideMenu = urlParams.get('hideMenu') === 'true';

  // Detectar se está na página atendimentomobile
  const isAtendimentosMobilePage = location.pathname.startsWith("/atendimentomobile");

  // Ocultar layout completamente se estiver na página atendimentomobile
  const shouldHideLayout = isAtendimentosMobilePage;

  // A barra de atalhos do topo foi removida; o conteudo fica logo abaixo
  // do cabecalho de 64px.
  const topMenuVisible = false;

  const classes = useStyles({
    theme,
    drawerWidth,
    drawerExpanded,
    isMobileSession,
    primaryColor: theme?.palette?.primary?.main || "#3b82f6",
    shouldHideLayout,
    topMenuVisible,
  });

  const [anchorEl, setAnchorEl] = useState(null);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [profileUrl, setProfileUrl] = useState(null);
  const [volume, setVolume] = useState(localStorage.getItem("volume") || 1);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [quickSendOpen, setQuickSendOpen] = useState(false);
  const [refreshModalOpen, setRefreshModalOpen] = useState(false);
  const [warmupModalOpen, setWarmupModalOpen] = useState(false);
  const [mobileNavMenuOpen, setMobileNavMenuOpen] = useState(false);
  const [mobileMenuSearch, setMobileMenuSearch] = useState("");

  const mainRef = useRef(null);

  useEffect(() => {
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
    }
  }, [location.pathname]);

  useEffect(() => {
    if (sidebarPinned) {
      setDrawerExpanded(true);
    } else {
      setDrawerExpanded(!isMobile);
    }
  }, [isMobile, sidebarPinned]);

  const handleToggleSidebarPin = () => {
    const newValue = !sidebarPinned;
    setSidebarPinned(newValue);
    localStorage.setItem("sidebarPinned", String(newValue));
    setDrawerExpanded(newValue || !isMobile);
  };

  useEffect(() => {
    if (user?.profileImage) {
      const nextUrl = `${backendUrl}/public/company${user.companyId}/user/${user.profileImage}`;
      setProfileUrl((current) => (current !== nextUrl ? nextUrl : current));
    } else {
      setProfileUrl((current) => (current !== null ? null : current));
    }
  }, [user?.profileImage, user?.companyId]);

  // BLOQUEIO PARA PLANOS VENCIDOS
  useEffect(() => {
    // Se ainda está carregando informações do plano, não faz nada
    if (planLoading || loading) return;

    // Se o plano não está ativo (vencido) e a empresa não está ativa, e não está na página financeiro
    if (!planActive && user?.super !== true && user?.profile !== "super" && location.pathname !== "/financeiro") {
      // Redireciona para a página financeiro
      history.push("/financeiro");

      // Mostra alerta sobre o bloqueio
      showAlert({
        type: "warning",
        title: "Assinatura indisponível",
        message: "Consulte a situação da sua assinatura ou entre em contato com o suporte.",
        confirmText: "Entendi",
      });
    }
  }, [planActive, planLoading, loading, location.pathname, history, user?.super, user?.profile]);

  const handleUserMenuClick = (event) => {
    setAnchorEl(event.currentTarget);
    setUserMenuOpen(true);
  };

  const handleUserMenuClose = () => {
    setAnchorEl(null);
    setUserMenuOpen(false);
  };

  const handleOpenUserModal = () => {
    setUserModalOpen(true);
    setUserMenuOpen(false);
  };

  const handleLogoutClick = () => {
    handleLogout();
  };

  // O botao de atualizar abre um modal com duas opcoes: recarregar normal ou
  // recarregar limpando o cache do navegador (equivalente ao Ctrl + F5), para
  // quando uma versao nova do sistema nao aparece por causa do cache.
  const handleRefreshPage = () => {
    setRefreshModalOpen(true);
  };

  const handleDrawerToggle = () => {
    setMobileOpen(!mobileOpen);
  };

  const isActivePath = (path) => {
    return location.pathname === path || location.pathname.startsWith(path + "/");
  };

  const isQuickNavItemActive = (item) => {
    if (Array.isArray(item.activePaths) && item.activePaths.length > 0) {
      return item.activePaths.some((path) => isActivePath(path));
    }

    return isActivePath(item.path);
  };

  const menuTitleKeyMap = {
    Dashboard: "dashboard",
    Relatórios: "relatorios",
    Disparos: "disparos",
    Campanhas: "campanhas",
    "Chat Agendamento": "chat-agendamento",
    "Gestão de Grupos": "gestao-grupos",
    Compromissos: "compromissos",
    Tutoriais: "tutoriais",
    Conversas: "conversas",
    Chamadas: "chamadas",
    Suporte: "suporte",
    "Copiloto IA": "copiloto-ia",
    "Agentes": "agente-ia",
    "Agentes IA": "agente-ia",
    "Base de conhecimento": "base-conhecimento",
    "Performance da IA": "performance-ia",
    Postagens: "postagens",
    "CRM Kanban": "crm-kanban",
    Etiquetas: "etiquetas",
    Contatos: "contatos",
    Leads: "leads",
    Clientes: "clientes",
    "Follow-ups": "follow-ups",
    Canais: "canais",
    Produtos: "produtos",
    Propostas: "propostas",
    Agenda: "agenda",
    Projetos: "projetos",
    Tarefas: "tarefas",
    Filas: "departamentos",
    "Gestor Financeiro IA": "gestor-financeiro-ia",
    Faturas: "faturas",
    Financeiro: "financeiro",
    Assinatura: "financeiro",
    "SMTP (E-mail)": "smtp",
    Banners: "banners",
    "Créditos de IA": "creditos-ia",
    Integrações: "integracoes",
    Ferramentas: "ferramentas",
    "Meta Ads": "meta-ads",
    "Google Ads": "google-ads",
    Configurações: "configuracoes",
    "MCP / IA externa": "mcp-ia-externa",
    "Personalização de menus": "personalizacao-menus",
    "Campos do card do lead": "personalizacao-lead",
    "SIP / Webphone": "sip-webphone",
    Documentação: "documentacao",
    Usuários: "usuarios",
    "Respostas rápidas": "respostas-rapidas",
    "Biblioteca de Mídia": "biblioteca-midia",
    Automações: "automacoes",
  };

  const isNavigationItemVisible = useCallback(
    (item) => {
      const key = item?.menuKey || menuTitleKeyMap[item?.title];
      return isMenuVisible(key);
    },
    [isMenuVisible]
  );

  // Detectar se está dentro de uma conversa de ticket (para ocultar menu mobile e header)
  const isInsideTicketConversation =
    /\/tickets\/[a-zA-Z0-9-]+$/i.test(location.pathname) ||
    /\/atendimentos\/[a-zA-Z0-9-]+$/i.test(location.pathname);

  // Detectar se está no Flow Builder (para ocultar menu lateral)
  const isFlowBuilderPage =
    location.pathname.startsWith("/flowbuilder/") &&
    location.pathname !== "/flowbuilder" &&
    location.pathname !== "/flowbuilder/";

  const menuGroups = useMemo(
    () => [
      { title: "Guia de configuração", path: "/guia-configuracao", icon: <PlayCircleOutlineIcon />, menuKey: "guia-configuracao", disabled: !planActive && location.pathname !== "/financeiro" },
      // Dashboard acima de Conversas (Relatórios vive DENTRO dele, no botão
      // do cabeçalho do Painel)
      {
        title: "Dashboard",
        path: "/painel",
        icon: <DashboardIcon />,
        menuKey: "dashboard",
        disabled: !planActive && location.pathname !== "/financeiro",
      },
      { title: "Relatórios", path: "/relatorios", icon: <ListAltIcon />, menuKey: "relatorios", disabled: !planActive && location.pathname !== "/financeiro" },
      // ── Conversas (grupo compacto: Conversas + Chamadas) ─────────────
      { title: "Conversas", path: "/atendimentos", icon: <ChatIcon />, menuKey: "conversas", disabled: !planActive && location.pathname !== "/financeiro" },
      ...(webphone ? [{ title: "Chamadas", path: "/chamadas", icon: <PhoneIcon />, menuKey: "chamadas", featureKey: "webphone", disabled: !planActive && location.pathname !== "/financeiro" }] : []),
      { title: "Disparos de Campanhas", path: "/campanhas", icon: <SendIcon />, menuKey: "disparos", disabled: !planActive && location.pathname !== "/financeiro" },
      { title: "Construtor de Fluxo", path: "/flowbuilders", icon: <AccountTreeIcon />, menuKey: "construtor-fluxo", disabled: !planActive && location.pathname !== "/financeiro" },
      // ── Itens absolutos ──────────────────────────────────────────────
      { title: "Agentes IA", path: "/agentes", icon: <PsychologyIcon />, menuKey: "agente-ia", disabled: !planActive && location.pathname !== "/financeiro" },
      ...(copiloto ? [{ title: "Copiloto IA", path: "/copiloto", icon: <PsychologyIcon />, menuKey: "copiloto-ia", featureKey: "copiloto", disabled: !planActive && location.pathname !== "/financeiro" }] : []),
      ...(webphone ? [{ title: "Base de conhecimento", path: "/chamadas/base-conhecimento", icon: <FolderSpecialIcon />, menuKey: "base-conhecimento", featureKey: "webphone", disabled: !planActive && location.pathname !== "/financeiro" }] : []),
      { title: "Performance da IA", path: "/relatorios", icon: <TrendingUpIcon />, menuKey: "performance-ia", disabled: !planActive && location.pathname !== "/financeiro" },
      { title: "Postagens", path: "/postagens", icon: <DynamicFeedOutlinedIcon />, menuKey: "postagens", disabled: !planActive && location.pathname !== "/financeiro" },
      { title: "CRM Kanban", path: "/kanban", icon: <ViewKanbanIcon />, disabled: !planActive && location.pathname !== "/financeiro" },
      { title: "Etiquetas", path: "/etiquetas", icon: <LabelIcon />, disabled: !planActive && location.pathname !== "/financeiro" },
      // Contatos, Leads e Clientes saíram do menu do desktop: agora ficam na
      // barra de módulos do CRM Kanban. No mobile essa barra não existe, então
      // os itens seguem no menu.
      ...(isMobile ? [{ title: "Contatos", path: "/contatos", icon: <ContactsIcon />, disabled: !planActive && location.pathname !== "/financeiro" }] : []),
      ...(isMobile ? [{ title: "Leads", path: "/leads", icon: <PeopleOutlineIcon />, disabled: !planActive && location.pathname !== "/financeiro" }] : []),
      ...(isMobile ? [{ title: "Clientes", path: "/clientes", icon: <BusinessCenterIcon />, disabled: !planActive && location.pathname !== "/financeiro" }] : []),
      { title: "Usuários", path: "/users", icon: <GroupIcon />, disabled: !planActive && location.pathname !== "/financeiro", adminOnly: true },
      // "Gestão de Grupos" e "Chat Agendamento" saíram do menu no desktop:
      // agora ficam no rail lateral da tela de conversas e abrem na área de
      // conversa. No mobile o rail não existe, então o item segue no menu.
      ...(isMobile ? [{ title: "Gestão de Grupos", path: "/group-management", icon: <GroupWorkIcon />, disabled: !planActive && location.pathname !== "/financeiro", adminOnly: true }] : []),
      { title: "Automações", path: "/automations", icon: <FlashOnIcon />, menuKey: "automacoes", disabled: !planActive && location.pathname !== "/financeiro" },
      ...(followUps ? [{ title: "Follow-ups", path: "/follow-ups", icon: <ScheduleIcon />, disabled: !planActive && location.pathname !== "/financeiro" }] : []),
      ...(user?.super ? [{ title: "Suporte", path: "/support-channels", icon: <HelpOutlineIcon />, supportManagerOnly: true }] : []),
      { title: "Canais", path: "/canais", icon: <DeviceHubIcon />, disabled: !planActive && location.pathname !== "/financeiro" },
      ...(isMobile ? [{ title: "Chat Agendamento", path: "/lembretes", icon: <ScheduleIcon />, menuKey: "chat-agendamento", disabled: !planActive && location.pathname !== "/financeiro" }] : []),
      // "Respostas rápidas" e "Biblioteca de Mídia" saíram do menu do desktop:
      // agora ficam na barra de módulos da tela de conversas. No mobile não
      // existe essa barra, então os itens seguem no menu.
      ...(isMobile ? [{ title: "Respostas rápidas", path: "/quick-messages", icon: <QuestionAnswerIcon />, disabled: !planActive && location.pathname !== "/financeiro" }] : []),
      ...(isMobile ? [{ title: "Biblioteca de Mídia", path: "/media-drive", icon: <VideoLibraryIcon />, disabled: !planActive && location.pathname !== "/financeiro" }] : []),

      { title: "Produtos", path: "/produtos", icon: <ExtensionIcon />, disabled: !planActive && location.pathname !== "/financeiro" },
      // "Serviços" foi fundido em Produtos (tipo Serviço) — módulo extinto do menu
      // Propostas também foi para a barra do CRM Kanban no desktop.
      ...(propostas && isMobile ? [{ title: "Propostas", path: "/propostas", icon: <DescriptionIcon />, disabled: !planActive && location.pathname !== "/financeiro" }] : []),
      { title: "Compromissos", path: "/appointments", icon: <CalendarMonthIcon />, menuKey: "compromissos", disabled: !planActive && location.pathname !== "/financeiro" },
      { title: "Agenda", path: "/user-schedules", icon: <CalendarMonthIcon />, disabled: !planActive && location.pathname !== "/financeiro" },
      { title: "Projetos", path: "/projects", icon: <FolderIcon />, disabled: !planActive && location.pathname !== "/financeiro" },
      // Tarefas saiu do grupo Gestão no desktop: abre pela barra do CRM Kanban.
      ...(isMobile ? [{ title: "Tarefas", path: "/crm/tasks", icon: <AssignmentIcon />, disabled: !planActive && location.pathname !== "/financeiro" }] : []),
      { title: "Filas", path: "/departamentos", icon: <BusinessIcon />, disabled: !planActive && location.pathname !== "/financeiro" },
      {
        title: "Aquecimento",
        path: "/aquecimento-whatsapp",
        icon: (
          <span style={{ fontSize: 20, lineHeight: 1 }} role="img" aria-label="Aquecimento">
            {String.fromCodePoint(0x1f525)}
          </span>
        ),
        menuKey: "aquecimento",
        disabled: !planActive && location.pathname !== "/financeiro",
      },
      { title: "Chips", path: "/chips", icon: <SimCardIcon />, menuKey: "chips", disabled: !planActive && location.pathname !== "/financeiro" },
      { title: "Campanhas por Frase", path: "/phrase-lists", icon: <CampaignOutlinedIcon />, menuKey: "campanhas", disabled: !planActive && location.pathname !== "/financeiro" },
      ...(gestor_financeiro_ia ? [{
        title: "Gestor Financeiro IA",
        path: "/gestor-financas/gestor-financeiro-ia",
        icon: <LocalAtmIcon />,
        disabled: !planActive && location.pathname !== "/financeiro",
      }] : []),
      { title: "Faturas", path: "/faturas", icon: <LocalAtmIcon />, disabled: !planActive && location.pathname !== "/financeiro" },
      { title: "Assinatura", path: "/financeiro", menuKey: "financeiro", icon: <AttachMoneyIcon />, disabled: !planActive && location.pathname !== "/financeiro", adminOnly: true },
      { title: "Créditos de IA", path: "/comprar-creditos", icon: <FlashOnIcon />, disabled: !planActive && location.pathname !== "/financeiro", adminOnly: true },
      { title: "Gateways de Pagamento", path: "/payment-settings", icon: <TuneIcon />, disabled: !planActive && location.pathname !== "/financeiro", adminOnly: true },
      { title: "Documentação", path: "/messages-api", icon: <HelpOutlineIcon />, disabled: !planActive && location.pathname !== "/financeiro" },
      {
        title: "Gestor Finanças",
        icon: <LocalAtmIcon />,
        disabled: !planActive && location.pathname !== "/financeiro",
        children: [
          { title: "Gestor Financeiro IA", path: "/gestor-financas/gestor-financeiro-ia" },
        ],
      },
      // ── Grupos mantidos ──────────────────────────────────────────────
      {
        title: "Automação",
        icon: <SmartToyIcon />,
        disabled: !planActive && location.pathname !== "/financeiro",
        children: [
          { title: "Integrações", path: "/integracao" },
          { title: "Ferramentas", path: "/ferramentas" },
          { title: "Meta Ads", path: "/ad-tracking/meta", menuKey: "meta-ads" },
          { title: "Google Ads", path: "/ad-tracking/google", menuKey: "google-ads" },
        ],
      },
      {
        title: "Sistema",
        icon: <BuildIcon />,
        disabled: !planActive && location.pathname !== "/financeiro",
        children: [
          { title: "Configurações", path: "/settings" },
          { title: "MCP / IA externa", path: "/mcp", menuKey: "mcp-ia-externa", adminOnly: true },
          { title: "SMTP (E-mail)", path: "/smtp" },
          { title: "Personalização de menus", path: "/workspace/menu-settings", menuKey: "personalizacao-menus" },
          { title: "Campos do card do lead", path: "/crm/lead-field-settings", menuKey: "personalizacao-lead" },
          { title: "SIP / Webphone", path: "/sip-settings", featureKey: "webphone" },
          { title: "Banners", path: "/slider-banners", superAdmin: true },
          { title: "Conteúdos do guia", path: "/tutorial-videos", menuKey: "video-tutorial", superAdmin: true },
        ],
      },
    ],
    [planActive, location.pathname, gestor_financeiro_ia, propostas, followUps, webphone, copiloto, user?.super, isMobile]
  );

  const superAdminMenuGroups = useMemo(
    () => [
      {
        title: "Sistema",
        icon: <BuildIcon />,
        children: [
          { title: "Empresas", path: "/settings?tab=companies", activePath: "/settings", activeSearch: "tab=companies", menuKey: "admin-empresas" },
          { title: "Planos", path: "/settings?tab=plans", activePath: "/settings", activeSearch: "tab=plans", menuKey: "admin-planos" },
          { title: "IA", path: "/admin/ai-settings", menuKey: "admin-ia" },
          { title: "APIs", path: "/admin/api-settings", menuKey: "admin-apis" },
          { title: "Whitelabel", path: "/settings?tab=whitelabel", activePath: "/settings", activeSearch: "tab=whitelabel", menuKey: "admin-whitelabel" },
          { title: "Cadastro", path: "/settings?tab=cadastro", activePath: "/settings", activeSearch: "tab=cadastro", menuKey: "admin-cadastro" },
          { title: "Loja de Créditos", path: "/admin/loja-creditos", menuKey: "admin-loja-creditos" },
          { title: "Páginas de Conversão", path: "/admin/pagina-vendas", menuKey: "admin-pagina-vendas" },
          { title: "Página de Suporte", path: "/admin/pagina-suporte", menuKey: "admin-pagina-suporte" },
          { title: "Webhook", path: "/admin/webhook", menuKey: "admin-webhook" },
          { title: "API Canais", path: "/admin/api-canais", menuKey: "admin-api-canais" },
          { title: "Configurações", path: "/settings?tab=options", activePath: "/settings", activeSearch: "tab=options" },
          { title: "Personalização de menus", path: "/workspace/menu-settings", menuKey: "personalizacao-menus" },
          { title: "Campos do card do lead", path: "/crm/lead-field-settings", menuKey: "personalizacao-lead" },
          { title: "MCP / IA externa", path: "/mcp", menuKey: "mcp-ia-externa", adminOnly: true },
          { title: "SMTP (E-mail)", path: "/smtp" },
          { title: "SIP / Webphone", path: "/sip-settings", featureKey: "webphone" },
          { title: "Banners", path: "/slider-banners" },
          { title: "Conteúdos do guia", path: "/tutorial-videos", menuKey: "video-tutorial" },
        ],
      },
      {
        title: "Ferramentas",
        icon: <SmartToyIcon />,
        children: [
          { title: "Automações", path: "/automations" },
          { title: "Documentação", path: "/messages-api" },
        ],
      },
    ],
    []
  );

  const filteredMenuGroups = useMemo(() => {
    const applyPlanVisibility = (group) => {
      if (!group) return null;

      if (group.title === "Gestor Finanças") {
        return null;
      }

      if (group.featureKey === "webphone" && !webphone) {
        return null;
      }

      if (group.children) {
        const children = group.children.filter((child) => child && !(child.featureKey === "webphone" && !webphone) && isNavigationItemVisible(child));
        if (!children.length) return null;
        return { ...group, children };
      }

      return isNavigationItemVisible(group) ? group : null;
    };

    if (isSuperAdmin) {
      // Superadmin: ferramentas administrativas + TODAS as ferramentas do
      // usuário comum (CRM, Kanban, chamadas, chat, cobranças etc.), ambas
      // personalizáveis em Personalização de Menus (grupo "Superadmin"
      // controla as administrativas; os demais grupos, as comuns).
      const adminGroups = superAdminMenuGroups
        // "Ferramentas" (Automações/Documentação) já existe no menu comum
        .filter((group) => group.title !== "Ferramentas")
        .map(applyPlanVisibility)
        .filter(Boolean);

      const commonGroups = menuGroups
        .filter(Boolean)
        // O grupo "Sistema" comum é substituído pela versão do superadmin
        .filter((group) => group.title !== "Sistema")
        .map((group) => {
          const visibleGroup = applyPlanVisibility(group);
          if (!visibleGroup) return null;
          if (!visibleGroup.children) return visibleGroup;
          // Itens marcados superAdmin já estão nos grupos administrativos
          const children = visibleGroup.children.filter((child) => !child.superAdmin);
          return children.length ? { ...visibleGroup, children } : null;
        })
        .filter(Boolean);

      return [...adminGroups, ...commonGroups];
    }

    if (isAdmin) {
      // Admin normal: ocultar itens superAdmin
      return menuGroups
        .filter(Boolean)
        .map((group) => {
          const visibleGroup = applyPlanVisibility(group);
          if (!visibleGroup) return null;
          if (!visibleGroup.children) return visibleGroup;
          const filtered = visibleGroup.children.filter((child) => !child.superAdmin);
          return filtered.length ? { ...visibleGroup, children: filtered } : null;
        })
        .filter(Boolean);
    }

    // Para usuários comuns: Mostrar tudo, exceto grupo "Sistema" e itens adminOnly
    return menuGroups
      .filter((group) => group && !group.adminOnly)
      .map((group) => {
        const visibleGroup = applyPlanVisibility(group);
        if (!visibleGroup) return null;
        if (!visibleGroup.children) return visibleGroup;
        const filtered = visibleGroup.children.filter((child) => {
          if (child?.supportManagerOnly && !user?.super) return false;
          if (!child || child.path === "/users" || child.adminOnly) return false;
          if (visibleGroup.title === "Sistema") {
            return child.path === "/workspace/menu-settings" || child.path === "/crm/lead-field-settings";
          }
          return true;
        });
        return filtered.length ? { ...visibleGroup, children: filtered } : null;
      })
      .filter(Boolean);
  }, [isAdmin, isSuperAdmin, menuGroups, superAdminMenuGroups, webphone, isNavigationItemVisible, user?.profile]);

  const sidebarDraggingRef = useRef(false);

  const sidebarLeaves = useMemo(() => flattenNavigationLeaves(
    filteredMenuGroups,
    item => item.menuKey || menuTitleKeyMap[item.title] || slugifyMenuTitle(item.title)
  ), [filteredMenuGroups]);
  const effectiveSidebarLayout = useMemo(
    () => sidebarOrder?.version === 2 && Array.isArray(sidebarOrder.groups)
      ? hydrateSidebarLayout(sidebarOrder, WORKSPACE_MENU_OPTIONS.map(item => item.key)) : cloneDefaultSidebarLayout(),
    [sidebarOrder]
  );
  const groupedSidebarItems = useMemo(
    () => buildSidebarGroups(effectiveSidebarLayout, sidebarLeaves),
    [effectiveSidebarLayout, sidebarLeaves]
  );

  const handleSidebarDragEnd = useCallback(result => {
    sidebarDraggingRef.current = false;
    const next = applySidebarDrag(effectiveSidebarLayout, result);
    if (next === effectiveSidebarLayout) return;
    saveSidebarOrder(next).catch(() => toast.error("Não foi possível salvar a ordem do menu."));
  }, [effectiveSidebarLayout, saveSidebarOrder]);

  // Barra inferior do mobile: as mesmas ferramentas do menu superior da web.
  // Rótulos curtos porque no celular cabem seis colunas, não seis palavras.
  // Respeita a mesma visibilidade por plano/permissão do menu superior — uma
  // ferramenta escondida na web não pode aparecer aqui.
  const mobileToolItems = useMemo(
    () =>
      [
        { key: "disparos", label: "Disparos", path: "/campanhas", icon: <SendIcon className={classes.mobileNavIcon} /> },
        { key: "agente-ia", label: "Agente IA", path: "/agentes", activePaths: ["/agentes", "/prompts"], icon: <PsychologyIcon className={classes.mobileNavIcon} /> },
        { key: "construtor-fluxo", label: "Fluxos", path: "/flowbuilders", activePaths: ["/flowbuilders", "/flowbuilder"], icon: <AccountTreeIcon className={classes.mobileNavIcon} /> },
        { key: "compromissos", label: "Agenda", path: "/appointments", icon: <CalendarMonthIcon className={classes.mobileNavIcon} /> },
      ].filter((item) => isMenuVisible(item.key)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isMenuVisible, classes.mobileNavIcon]
  );

  // O botão de menu fica no meio da barra: metade das ferramentas de cada lado.
  const mobileToolsSplit = Math.floor(mobileToolItems.length / 2);

  // Menu do celular espelhando o menu lateral da web: mesma lista, mesma
  // filtragem de plano e permissão. Antes era uma lista fixa de 16 atalhos que
  // envelhecia a cada módulo novo — Postagens, Automações, Follow-ups e vários
  // outros nunca chegaram nela.
  const mobileMenuEntries = useMemo(() => {
    const entries = [];

    sidebarLeaves.forEach((group) => {
      if (group.children) {
        group.children.forEach((child) => {
          if (child?.path) {
            entries.push({ path: child.path, label: child.title, icon: group.icon });
          }
        });
        return;
      }
      if (group?.path) {
        entries.push({ path: group.path, label: group.title, icon: group.icon });
      }
    });

    const seen = new Set();
    return entries.filter((entry) => {
      if (seen.has(entry.path)) return false;
      seen.add(entry.path);
      return true;
    });
  }, [sidebarLeaves]);

  // Com o menu completo da web, a lista passa de trinta itens. A busca evita
  // que achar um módulo no celular vire rolagem numa grade de ícones.
  const mobileMenuVisibleEntries = useMemo(() => {
    const term = mobileMenuSearch.trim().toLowerCase();
    if (!term) return mobileMenuEntries;
    return mobileMenuEntries.filter((entry) =>
      String(entry.label || "").toLowerCase().includes(term)
    );
  }, [mobileMenuEntries, mobileMenuSearch]);

  const renderMobileNavTool = (item) => (
    <div
      key={item.key}
      className={`${classes.mobileNavItem} ${isQuickNavItemActive(item) ? "active" : ""}`}
      onClick={() => history.push(item.path)}
    >
      {item.icon}
      <span className={classes.mobileNavLabel}>{item.label}</span>
    </div>
  );


  const [openMenus, setOpenMenus] = useState({});
  const [openSidebarSections, setOpenSidebarSections] = useState({});

  const toggleMenu = (title) => {
    setOpenMenus((prev) => ({ ...prev, [title]: !prev[title] }));
  };

  const getMenuTarget = useCallback((item) => {
    const [pathOnly, searchOnly = ""] = item.path.split("?");
    return {
      path: item.activePath || pathOnly,
      search: item.activeSearch || searchOnly,
    };
  }, []);

  const isMenuTargetActive = useCallback((item, exact = false) => {
    const target = getMenuTarget(item);
    const pathMatches = exact
      ? location.pathname === target.path
      : location.pathname === target.path || location.pathname.startsWith(target.path + "/");
    const searchMatches = target.search
      ? location.search.replace(/^\?/, "") === target.search
      : true;
    return pathMatches && searchMatches;
  }, [getMenuTarget, location.pathname, location.search]);

  // Auto-expand the menu group that contains the current path
  useEffect(() => {
    filteredMenuGroups.forEach((group) => {
      if (group.children) {
        const hasActivePath = group.children.some((child) => isMenuTargetActive(child, child.exact));
        if (hasActivePath) {
          setOpenMenus((prev) => ({ ...prev, [group.title]: true }));
        }
      }
    });
  }, [filteredMenuGroups, isMenuTargetActive]);

  const MenuItemWithTooltip = ({ path, icon, title, exact = false, disabled = false }) => {
    const menuItem = { path };
    const target = getMenuTarget(menuItem);
    const isActive = isMenuTargetActive(menuItem, exact);

    const handleClick = (event) => {
      if (disabled) {
        event.preventDefault();
        // Mostra alerta ao tentar acessar com plano vencido
        showAlert({
          type: "warning",
          title: "Acesso Bloqueado",
          message: "Seu plano está vencido. Para acessar esta funcionalidade, por favor, regularize seu pagamento na página Assinatura.",
          confirmText: "Entendi",
        });
        return;
      }
      if (!isActive) {
        history.push(path);
      }
      // Auto-close mobile sidebar after navigation
      if (isMobile) setMobileOpen(false);
    };

    const item = (
      <ListItem
        button
        disabled={disabled}
        onClick={handleClick}
        className={`${classes.menuItem} ${target.path === "/kanban" ? classes.kanbanMenuItem : ""} ${isActive ? "active" : ""} ${target.path === "/kanban" && isActive ? classes.kanbanMenuItemActive : ""}`}
      >
        <ListItemIcon className={classes.menuIcon}>{icon}</ListItemIcon>
        {showMenuLabels && (
          <ListItemText
            primary={title}
            classes={{ primary: classes.menuText }}
          />
        )}
      </ListItem>
    );

    if (showMenuLabels) {
      return item;
    }

    return (
      <Tooltip title={title} placement="right" arrow>
        {item}
      </Tooltip>
    );
  };

  // Renderiza um item do menu lateral (com ou sem submenu). A key fica por
  // conta de quem chama (lista fixa ou Draggable).
  const renderSidebarGroup = (group) => {
    // Item sem submenu (ex: Kanban)
    if (!group.children) {
      return (
        <MenuItemWithTooltip
          path={group.path}
          icon={group.icon}
          title={group.title}
          disabled={group.disabled}
        />
      );
    }

    // Item com submenu
    const isOpen = openMenus[group.title] || false;
    const hasActivePath = group.children.some((child) => isMenuTargetActive(child, child.exact));

    const parentItem = (
      <ListItem
        button
        onClick={() => {
          if (group.disabled) {
            showAlert({
              type: "warning",
              title: "Acesso Bloqueado",
              message: "Seu plano está vencido. Para acessar esta funcionalidade, por favor, regularize seu pagamento na página Assinatura.",
              confirmText: "Entendi",
            });
            return;
          }
          toggleMenu(group.title);
        }}
        className={`${classes.submenuParent} ${hasActivePath ? "active" : ""}`}
        disabled={group.disabled}
      >
        <ListItemIcon className={classes.menuIcon}>{group.icon}</ListItemIcon>
        {showMenuLabels && (
          <>
            <ListItemText
              primary={group.title}
              classes={{ primary: classes.menuText }}
            />
            {isOpen ? (
              <ExpandLessIcon className={classes.submenuExpandIcon} />
            ) : (
              <ExpandMoreIcon className={classes.submenuExpandIcon} />
            )}
          </>
        )}
      </ListItem>
    );

    return (
      <div>
        {showMenuLabels ? (
          parentItem
        ) : (
          <Tooltip title={group.title} placement="right" arrow>
            {parentItem}
          </Tooltip>
        )}
        <Collapse in={isOpen && showMenuLabels} timeout="auto" unmountOnExit>
          <List component="div" disablePadding className={classes.submenuList}>
            {group.children.map((child) => {
              const isChildActive = isMenuTargetActive(child, child.exact);

              return (
                <ListItem
                  button
                  key={child.path}
                  onClick={() => {
                    if (!isChildActive) history.push(child.path);
                    if (isMobile) setMobileOpen(false);
                  }}
                  className={`${classes.submenuItem} ${isChildActive ? "active" : ""}`}
                >
                  <ListItemText
                    primary={child.title}
                    classes={{ primary: `${classes.submenuText} ${isChildActive ? classes.submenuTextActive : ""}` }}
                  />
                </ListItem>
              );
            })}
          </List>
        </Collapse>
      </div>
    );
  };

  // Conteúdo do drawer como função de render (não como componente inline):
  // um componente declarado dentro do layout seria um tipo novo a cada
  // render e remontaria o menu inteiro, o que cancelaria um arrasto em curso.
  // "variant" separa os ids do drag-and-drop do drawer desktop e do mobile.
  const renderDrawerContent = (variant) => (
    <div>
      <div className={classes.drawerHeader}>
        <Tooltip title="Painel" placement="right">
          <div className={classes.logo} onClick={() => history.push("/painel")}>
            {showMenuLabels ? (
              <BrandLogo className={classes.companyLogo} />
            ) : (
              theme.appLogoFavicon ? (
                <img
                  src={theme.appLogoFavicon}
                  alt="Favicon"
                  className={classes.faviconLogo}
                />
              ) : (
                <DashboardIcon className={classes.logoIcon} />
              )
            )}
          </div>
        </Tooltip>
      </div>

      <ProductivityTimer userId={user?.id} collapsed={!showMenuLabels} />

      <div className={classes.sidebarContent}>
        <List className={classes.menuList}>
          <DragDropContext onDragStart={() => { sidebarDraggingRef.current = true; }} onDragEnd={handleSidebarDragEnd}>
            <Droppable droppableId="groups" type="GROUP">
              {groupsProvided => <div ref={groupsProvided.innerRef} {...groupsProvided.droppableProps}>
                {groupedSidebarItems.map((section, sectionIndex) => {
                  const sectionOpen = openSidebarSections[section.id] !== false;
                  return <Draggable draggableId={`group:${section.id}`} index={sectionIndex} key={section.id} isDragDisabled={isMobile || !showMenuLabels}>
                    {sectionProvided => <div ref={sectionProvided.innerRef} {...sectionProvided.draggableProps}>
                      {showMenuLabels && <div className={classes.menuGroupHeader} data-testid="sidebar-group-header">
                        <button type="button" onClick={() => setOpenSidebarSections(previous => ({ ...previous, [section.id]: !sectionOpen }))} aria-expanded={sectionOpen} style={{ all: "unset", cursor: "pointer", flex: 1 }}>{section.title}</button>
                        {!isMobile && <span {...sectionProvided.dragHandleProps} aria-label={`Arrastar grupo ${section.title}`}><DragIndicatorIcon fontSize="small" /></span>}
                      </div>}
                      <Collapse in={!showMenuLabels || sectionOpen} timeout="auto">
                        <Droppable droppableId={`items:${section.id}`} type="ITEM">
                          {itemsProvided => <div ref={itemsProvided.innerRef} {...itemsProvided.droppableProps} style={{ minHeight: 4 }}>
                            {section.entries.map((entry, entryIndex) => <Draggable draggableId={entry.sidebarKey} index={entryIndex} key={entry.sidebarKey} isDragDisabled={isMobile || !showMenuLabels}>
                              {entryProvided => <div ref={entryProvided.innerRef} {...entryProvided.draggableProps} style={{ position: "relative" }}>
                                {renderSidebarGroup(entry)}
                                {showMenuLabels && !isMobile && <span className={classes.menuDragHandle} {...entryProvided.dragHandleProps} aria-label={`Arrastar ${entry.title}`}><DragIndicatorIcon /></span>}
                              </div>}
                            </Draggable>)}
                            {itemsProvided.placeholder}
                          </div>}
                        </Droppable>
                      </Collapse>
                    </div>}
                  </Draggable>;
                })}{groupsProvided.placeholder}
              </div>}
            </Droppable>
          </DragDropContext>
          <div className={classes.menuSectionLabel}>Version 2.0</div>
        </List>
      </div>
    </div>
  );

  return (
    <div className={classes.root}>
      <WebphoneSidePanel />
      {/* Sidebar Desktop - Ocultar se estiver no modo mobile app */}
      {!shouldHideLayout && (
        <Drawer
          className={classes.drawer}
          variant="permanent"
          onMouseEnter={() => {
            if (!isMobile && !sidebarPinned) setDrawerExpanded(true);
          }}
          onMouseLeave={() => {
            if (sidebarDraggingRef.current) return;
            if (!isMobile && !sidebarPinned) setDrawerExpanded(false);
          }}
          classes={{
            paper: classes.drawerPaper,
          }}
        >
          {renderDrawerContent("desktop")}
        </Drawer>
      )}

      {/* Sidebar Mobile - Ocultar se estiver no modo mobile app */}
      {!shouldHideLayout && (
        <Drawer
          className={classes.mobileDrawer}
          variant="temporary"
          open={mobileOpen}
          onClose={handleDrawerToggle}
          ModalProps={{
            keepMounted: true,
          }}
          classes={{
            paper: classes.drawerPaper,
          }}
        >
          {renderDrawerContent("mobile")}
        </Drawer>
      )}

      {/* Header - Ocultar se estiver no modo mobile app */}
      {!shouldHideLayout && (
        <AppBar position="fixed" color="transparent" elevation={0} className={classes.appBar}>
          <Toolbar className={classes.toolbar}>
            {/* Seção Esquerda */}
            <div className={classes.headerLeft}>
              {/* Back Button - Visível apenas no Flow Builder */}
              {isFlowBuilderPage && (
                <IconButton
                  className={classes.menuButton}
                  onClick={() => history.push("/flowbuilders")}
                  edge="start"
                  title="Voltar para lista de fluxos"
                >
                  <ArrowBackIcon />
                </IconButton>
              )}

              {/* Menu Button Mobile - renderizado condicionalmente via isMobile */}
              {!isFlowBuilderPage && isMobile && (
                <IconButton
                  onClick={handleDrawerToggle}
                  edge="start"
                  style={{
                    width: "40px",
                    height: "40px",
                    borderRadius: "50%",
                    backgroundColor: primaryColor,
                    color: "#ffffff",
                    padding: 0,
                    flexShrink: 0,
                  }}
                >
                  <MenuIcon style={{ fontSize: "22px", color: "#ffffff" }} />
                </IconButton>
              )}

              {/* Hamburger Button - Desktop (sidebar toggle) */}
              {!isFlowBuilderPage && !isMobile && (
                <IconButton
                  className={classes.hamburgerButton}
                  onClick={handleToggleSidebarPin}
                  title={sidebarPinned ? "Recolher menu" : "Fixar menu aberto"}
                >
                  <MenuIcon style={{ fontSize: 22 }} />
                </IconButton>
              )}

              {/* Logo - Visível apenas no mobile */}
              <div className={classes.mobileLogo}>
                <BrandLogo />
              </div>
            </div>

            {/* Seção Direita */}
            <div className={classes.headerRight}>
              {/* Botão Refresh - Oculto no mobile */}
              {!isMobile && (
                <IconButton
                  className={classes.iconButton}
                  onClick={handleRefreshPage}
                  title="Atualizar"
                >
                  <CachedIcon />
                </IconButton>
              )}

              {/* ── Botão Quick Send (Mensagem Rápida) ─────────────────── */}
              <Tooltip title="Mensagem Rápida">
                <IconButton
                  id="quick-send-header-btn"
                  className={classes.iconButton}
                  onClick={() => setQuickSendOpen(true)}
                  style={{
                    background: 'linear-gradient(135deg, #075E54, #25D366)',
                    position: 'relative',
                  }}
                >
                  <SendIcon style={{ fontSize: 18 }} />
                </IconButton>
              </Tooltip>

              {/* Central de Notificações */}
              {!isMobile && (
                <div className={classes.iconButton}>
                  <NotificationCenter />
                </div>
              )}

              {/* Volume - Oculto no mobile */}
              {!isMobile && (
                <div className={classes.iconButton}>
                  <NotificationsVolume setVolume={setVolume} volume={volume} />
                </div>
              )}

              {/* Avatar do Usuário */}
              <Avatar
                className={classes.avatar}
                src={profileUrl}
                onClick={handleUserMenuClick}
              >
                {!profileUrl && <PersonIcon />}
              </Avatar>
            </div>
          </Toolbar>
        </AppBar>
      )}

      {/* Menu do Usuário - Ocultar se estiver no modo mobile app */}
      {!shouldHideLayout && (
        <Menu
          anchorEl={anchorEl}
          open={userMenuOpen}
          onClose={handleUserMenuClose}
          anchorOrigin={{
            vertical: "bottom",
            horizontal: "right",
          }}
          transformOrigin={{
            vertical: "top",
            horizontal: "right",
          }}
          className={classes.dropdownMenu}
        >
          <MenuItem onClick={handleOpenUserModal} className={classes.dropdownItem}>
            <ListItemIcon className={classes.dropdownIcon}>
              <AccountCircleIcon />
            </ListItemIcon>
            <ListItemText primary="Meu Perfil" />
          </MenuItem>

          <MenuItem
            onClick={() => { toggleColorMode(); handleUserMenuClose(); }}
            className={classes.dropdownItem}
          >
            <ListItemIcon className={classes.dropdownIcon}>
              {colorMode === "dark" ? <Brightness7Icon /> : <Brightness4Icon />}
            </ListItemIcon>
            <ListItemText primary={colorMode === "dark" ? "Modo Claro" : "Modo Escuro"} />
          </MenuItem>

          <Divider className={classes.divider} />

          <MenuItem onClick={handleLogoutClick} className={classes.dropdownItem}>
            <ListItemIcon className={classes.dropdownIcon}>
              <ExitToAppIcon />
            </ListItemIcon>
            <ListItemText primary={isMobileSession ? "Sair do app" : "Sair"} />
          </MenuItem>
        </Menu>
      )}

      {/* Modal do Usuário - Ocultar se estiver no modo mobile app */}
      {!shouldHideLayout && userModalOpen && (
        <UserModal
          open={userModalOpen}
          onClose={() => setUserModalOpen(false)}
          onImageUpdate={(newProfileUrl) => setProfileUrl(newProfileUrl)}
          userId={user?.id}
        />
      )}

      {/* ── Modal de Atualização (recarregar / limpar cache) ─────── */}
      <RefreshOptionsModal
        open={refreshModalOpen}
        onClose={() => setRefreshModalOpen(false)}
      />

      {/* ── Modal de Mensagem Rápida ─────────────────────────────── */}
      <QuickSendModal
        open={quickSendOpen}
        onClose={() => setQuickSendOpen(false)}
      />

      {/* ── Modal de Aquecimento do WhatsApp ──────────────────────── */}
      <WhatsAppWarmupModal
        open={warmupModalOpen}
        onClose={() => setWarmupModalOpen(false)}
      />

      {/* Convite para montar a operacao com IA no primeiro acesso. Ele mesmo
          decide se aparece (consulta /company-profile/status) e nao aparece
          nunca mais depois de fechado. */}
      <EcosystemInvite />

      {/* Conteúdo Principal */}
      <main ref={mainRef} className={`${classes.content} ${!isInsideTicketConversation && !isFlowBuilderPage && !isAtendimentosMobilePage ? classes.contentWithMobileNav : ""} ${isInsideTicketConversation ? classes.contentInsideTicket : ""}`}>
        {children}
      </main>


      {/* Menu Mobile Fixo - Oculto no desktop, dentro de conversa de ticket, no Flow Builder e na página atendimentomobile */}
      {!isInsideTicketConversation && !isFlowBuilderPage && !isAtendimentosMobilePage && (
        <div className={classes.mobileBottomNav}>
          {/* Ferramentas à esquerda do menu */}
          {mobileToolItems.slice(0, mobileToolsSplit).map(renderMobileNavTool)}

          {/* Menu, no meio da barra: é a porta para todo o resto do sistema */}
          <div
            className={`${classes.mobileNavHamburgerBtn} ${mobileNavMenuOpen ? "active" : ""}`}
            onClick={() => setMobileNavMenuOpen(true)}
          >
            <MenuIcon className={classes.mobileNavHamburgerIcon} />
            <span className={classes.mobileNavLabel}>Menu</span>
          </div>

          {/* Ferramentas à direita do menu */}
          {mobileToolItems.slice(mobileToolsSplit).map(renderMobileNavTool)}
        </div>
      )}

      {/* Drawer do Menu de Navegação Mobile */}
      <Drawer
        anchor="bottom"
        open={mobileNavMenuOpen}
        onClose={() => { setMobileNavMenuOpen(false); setMobileMenuSearch(""); }}
        className={classes.mobileNavDrawer}
      >
        <div className={classes.mobileNavDrawerHeader}>
          <span className={classes.mobileNavDrawerTitle}>Navegação</span>
          <IconButton size="small" onClick={() => setMobileNavMenuOpen(false)}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </div>
        <div className={classes.mobileNavDrawerSearch}>
          <input
            type="text"
            value={mobileMenuSearch}
            onChange={(e) => setMobileMenuSearch(e.target.value)}
            placeholder="Buscar módulo..."
            aria-label="Buscar módulo"
          />
        </div>
        <div className={classes.mobileNavDrawerGrid}>
          {mobileMenuVisibleEntries.map((item) => (
            <div
              key={item.path}
              className={`${classes.mobileNavDrawerItem} ${isActivePath(item.path) ? "active" : ""}`}
              onClick={() => { history.push(item.path); setMobileNavMenuOpen(false); setMobileMenuSearch(""); }}
            >
              {item.icon}
              <span className={classes.mobileNavDrawerItemLabel}>{item.label}</span>
            </div>
          ))}
        </div>
      </Drawer>
    </div>
  );
};

export default LoggedInLayout;
