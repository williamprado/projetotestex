import React, { useState, useEffect, useContext, useRef, useCallback } from "react";
import { useParams, useHistory } from "react-router-dom";

import clsx from "clsx";

import { makeStyles, Paper } from "@material-ui/core";

import ContactDrawer from "../ContactDrawer";
import MessageInput from "../MessageInput";
import TicketHeader from "../TicketHeader";
import TicketInfo from "../TicketInfo";
import TicketActionButtons from "../TicketActionButtonsCustom";
import MessagesList from "../MessagesList";
import api from "../../services/api";
import { ReplyMessageProvider } from "../../context/ReplyingMessage/ReplyingMessageContext";
import { ForwardMessageProvider } from "../../context/ForwarMessage/ForwardMessageContext";

import toastError from "../../errors/toastError";
import { AuthContext } from "../../context/Auth/AuthContext";
import { TagsContainer } from "../TagsContainer";
import { isNil } from 'lodash';
import { EditMessageProvider } from "../../context/EditingMessage/EditingMessageContext";
import { TicketsContext } from "../../context/Tickets/TicketsContext";
import { useSocket } from "../../context/SocketContext";

const drawerWidth = 320;

const useStyles = makeStyles((theme) => ({
  root: {
    display: "flex",
    height: "100%",
    position: "relative",
    overflow: "hidden",
  },

  mainWrapper: {
    flex: 1,
    height: "100%",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    borderTopLeftRadius: 0,
    borderBottomLeftRadius: 0,
    borderLeft: "0",
    marginRight: -drawerWidth,
    transition: theme.transitions.create("margin", {
      easing: theme.transitions.easing.sharp,
      duration: theme.transitions.duration.leavingScreen,
    }),
  },

  mainWrapperShift: {
    borderTopRightRadius: 0,
    borderBottomRightRadius: 0,
    transition: theme.transitions.create("margin", {
      easing: theme.transitions.easing.easeOut,
      duration: theme.transitions.duration.enteringScreen,
    }),
    marginRight: 0,
  },
}));

const Ticket = () => {
  const { ticketId } = useParams();
  const history = useHistory();
  const classes = useStyles();

  const { user } = useContext(AuthContext);
  const { isConnected, on, emit } = useSocket();
  const { setTabOpen } = useContext(TicketsContext);


  const [drawerOpen, setDrawerOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [contact, setContact] = useState({});
  const [ticket, setTicket] = useState({});
  const [dragDropFiles, setDragDropFiles] = useState([]);
  const { companyId } = user;
  const [notificameHub, setNotificameHub] = useState(false);
  const pendingDeleteTimeoutRef = useRef(null);

  useEffect(() => {
    let isActive = true;

    if (isNil(ticketId) || ticketId === "undefined") {
      setLoading(false);
      return () => {
        isActive = false;
      };
    }

    setLoading(true);

    const fetchTicket = async () => {
      try {
        const { data } = await api.get("/tickets/u/" + ticketId);

        if (!isActive) return;

        setContact(data.contact);
        // setWhatsapp(data.whatsapp);
        // setQueueId(data.queueId);
        setNotificameHub(data.whatsapp.notificameHub);
        setTicket(data);
        if (["pending", "open", "group"].includes(data.status)) {
          setTabOpen(data.status);
        }
        setLoading(false);
      } catch (err) {
        if (!isActive) return;

        history.push("/tickets");
        setLoading(false);
        toastError(err);
      }
    };

    fetchTicket();

    return () => {
      isActive = false;
    };
  }, [ticketId, user, history, setTabOpen]);

  useEffect(() => {
    if (!isConnected || !user.companyId || !ticket?.id) {
      return;
    }

    const companyId = user.companyId;

    const onConnectTicket = () => {
      emit("joinChatBox", `${ticket.id}`);
    }

    // Se já está conectado, entra na sala imediatamente
    onConnectTicket();

    const clearPendingDelete = () => {
      if (pendingDeleteTimeoutRef.current) {
        clearTimeout(pendingDeleteTimeoutRef.current);
        pendingDeleteTimeoutRef.current = null;
      }
    };

    const onCompanyTicket = (data) => {
      if (
        (data.action === "update" || data.action === "accept") &&
        data.ticket?.id === ticket?.id
      ) {
        clearPendingDelete();
        setTicket(data.ticket);
        if (data.ticket.contact) {
          setContact(data.ticket.contact);
        }
        if (["pending", "open", "group"].includes(data.ticket.status)) {
          setTabOpen(data.ticket.status);
        }
      }

      if (data.action === "delete" && data.ticketId === ticket?.id) {
        clearPendingDelete();
        pendingDeleteTimeoutRef.current = setTimeout(() => {
          history.push("/tickets");
        }, 800);
      }
    };

    const onCompanyContactTicket = (data) => {
      if (data.action === "update") {
        setContact((prevState) => {
          if (prevState.id === data.contact?.id) {
            return { ...prevState, ...data.contact };
          }
          return prevState;
        });
      }
    };

    const cleanupTicket = on(`company-${companyId}-ticket`, onCompanyTicket);
    const cleanupContact = on(`company-${companyId}-contact`, onCompanyContactTicket);

    return () => {
      clearPendingDelete();
      emit("joinChatBoxLeave", `${ticket.id}`);
      cleanupTicket();
      cleanupContact();
    };
  }, [isConnected, on, emit, ticketId, ticket?.id, history, user.companyId, setTabOpen]);

  const handleDrawerOpen = useCallback(() => {
    setDrawerOpen(true);
  }, []);

  const handleDrawerClose = useCallback(() => {
    setDrawerOpen(false);
  }, []);

  const renderMessagesList = () => {
    return (
      <>
        <MessagesList
          isGroup={ticket.isGroup}
          onDrop={setDragDropFiles}
          whatsappId={ticket.whatsappId}
          queueId={ticket.queueId}
          channel={ticket.channel}
        >
        </MessagesList>
        <MessageInput
          ticketId={ticket.id}
          ticketStatus={ticket.status}
          ticketChannel={ticket.channel}
          notificameHub={notificameHub}
          droppedFiles={dragDropFiles}
          contactId={contact.id}
          ticket={ticket}
        />
      </>
    );
  };


  return (
    <div className={classes.root} id="drawer-container">
      <Paper
        variant="outlined"
        elevation={0}
        className={clsx(classes.mainWrapper, {
          [classes.mainWrapperShift]: drawerOpen,
        })}
      >
        {/* <div id="TicketHeader"> */}
        <TicketHeader loading={loading}>
          {ticket.contact !== undefined && (
            <div id="TicketHeader">
              <TicketInfo
                contact={contact}
                ticket={ticket}
                onClick={handleDrawerOpen}
              />
            </div>
          )}
          <TicketActionButtons
            ticket={ticket}
          />
        </TicketHeader>
        {/* </div> */}
        {/* <Paper>
          <TagsContainer contact={contact} />
        </Paper> */}
        <ReplyMessageProvider>
          <ForwardMessageProvider>
            <EditMessageProvider>
              {renderMessagesList()}
            </EditMessageProvider>
          </ForwardMessageProvider>
        </ReplyMessageProvider>
      </Paper>

      <ContactDrawer
        open={drawerOpen}
        handleDrawerClose={handleDrawerClose}
        contact={contact}
        loading={loading}
        ticket={ticket}
      />

    </div>
  );
};

export default Ticket;
