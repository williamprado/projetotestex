import React, { useState, useEffect, useRef } from "react";
import { parseISO, format } from "date-fns";
import * as Yup from "yup";
import { Formik, FieldArray, Form, Field } from "formik";
import { toast } from "react-toastify";
import { Slide } from "@mui/material";

import {
  Box,
  Button,
  Drawer,
  TextField,
  Typography,
  CircularProgress,
  IconButton,
  Switch,
  Stack,
  Avatar,
  Chip,
  Divider,
  Grid,
  InputAdornment,
  Tooltip,
  Dialog,
  DialogContent,
} from "@mui/material";

import {
  green,
  orange,
  red,
  blue,
  purple,
  teal,
  indigo,
} from "@mui/material/colors";
import {
  Add as AddIcon,
  Save as SaveIcon,
  Cancel as CancelIcon,
  DeleteOutline as DeleteOutlineIcon,
  Person as PersonIcon,
  Phone as PhoneIcon,
  Email as EmailIcon,
  SmartToy as BotIcon,
  WhatsApp as WhatsAppIcon,
  Info as InfoIcon,
  Palette as PaletteIcon,
  Refresh as RefreshIcon,
  Download as DownloadIcon,
  Close as CloseIcon,
} from "@mui/icons-material";

import { i18n } from "../../translate/i18n";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import { downloadMedia, sanitizeFileName } from "../../utils/mediaUrl";
import { TagsContainer } from "../TagsContainer";

// Transition component for slide up effect
const Transition = React.forwardRef(function Transition(props, ref) {
  return <Slide direction="up" ref={ref} {...props} />;
});

const ContactSchema = Yup.object().shape({
  name: Yup.string()
    .min(2, "Curto!")
    .max(250, "Longo!")
    .required("Obrigatótio"),
  number: Yup.string()
    .nullable()
    .transform((value) => (value === "" ? null : value))
    .min(8, "Curto!")
    .max(50, "Longo!"),
  email: Yup.string()
    .nullable()
    .transform((value) => (value === "" ? null : value))
    .email("Email Inválido"),
  cpfCnpj: Yup.string()
    .nullable()
    .transform((value) => (value === "" ? null : value))
    .max(32, "Muito longo"),
  address: Yup.string()
    .nullable()
    .transform((value) => (value === "" ? null : value))
    .max(255, "Muito longo"),
  info: Yup.string()
    .nullable()
    .transform((value) => (value === "" ? null : value)),
  lid: Yup.string()
    .nullable()
    .transform((value) => (value === "" ? null : value))
    .max(64, "Muito longo"),
});

const getRandomGradient = () => {
  const gradients = [
    `linear-gradient(135deg, ${indigo[500]}, ${teal[500]})`,
    `linear-gradient(135deg, ${purple[500]}, ${blue[500]})`,
    `linear-gradient(135deg, ${teal[500]}, ${green[500]})`,
    `linear-gradient(135deg, ${orange[500]}, ${red[500]})`,
  ];
  return gradients[Math.floor(Math.random() * gradients.length)];
};

const isTempNumber = (value) =>
  typeof value === "string" &&
  (value.startsWith("lid-") || value.startsWith("temp-"));

const ContactModal = ({ open, onClose, contactId, initialValues, onSave }) => {
  const isMounted = useRef(true);
  const [gradient] = useState(getRandomGradient());
  const drawerTopOffset = "112px";

  const initialState = {
    name: "",
    number: "",
    email: "",
    disableBot: false,
    lgpdAcceptedAt: "",
    cpfCnpj: "",
    address: "",
    info: "",
    birthday: "",
    anniversary: "",
    acceptAudioMessage: true,
    active: true,
    channel: "whatsapp",
    lid: "",
  };

  const [contact, setContact] = useState(initialState);
  const [disableBot, setDisableBot] = useState(false);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [refreshingPicture, setRefreshingPicture] = useState(false);
  // Foto ampliada: clique no avatar abre um sub-modal com a imagem grande e
  // botão para baixar. O download passa pelo proxy de mídia quando a foto
  // está num CDN externo (Instagram/WhatsApp), que bloqueia fetch direto.
  const [pictureOpen, setPictureOpen] = useState(false);
  const [downloadingPicture, setDownloadingPicture] = useState(false);

  useEffect(() => {
    return () => {
      isMounted.current = false;
    };
  }, []);

  useEffect(() => {
    const fetchContact = async () => {
      if (initialValues) {
        setContact((prevState) => ({
          ...prevState,
          ...initialValues,
        }));
      }

      if (!contactId) return;

      try {
        const { data } = await api.get(`/contacts/${contactId}`);
        if (isMounted.current) {
          setContact(data);
          setDisableBot(data.disableBot);
        }
      } catch (err) {
        toastError(err);
      }
    };

    fetchContact();
  }, [contactId, open, initialValues]);

  const handleClose = () => {
    onClose();
    setContact(initialState);
  };

  // Atualização manual da foto. A busca automática só acontece quando o contato
  // nasce: se ela falhou naquele instante, ou se a pessoa trocou de foto
  // depois, este botão é o único caminho para o usuário.
  const contactPictureUrl = contact?.urlPicture || "";

  const handleDownloadPicture = async () => {
    if (!contactPictureUrl || downloadingPicture) {
      if (!contactPictureUrl) toast.error("Este contato não possui foto para baixar.");
      return;
    }
    setDownloadingPicture(true);
    const safeName = sanitizeFileName(contact?.name || contact?.number || "contato");
    try {
      await downloadMedia(contactPictureUrl, `${safeName}.jpg`);
      toast.success("Foto do contato baixada.");
    } catch (err) {
      console.error("Erro ao baixar foto do contato:", err);
      toast.error("Não foi possível baixar a foto do contato.");
    } finally {
      setDownloadingPicture(false);
    }
  };

  const handleRefreshPicture = async () => {
    if (!contactId || refreshingPicture) return;
    setRefreshingPicture(true);
    try {
      const { data } = await api.put(`/contacts/${contactId}/profile-pic`);
      setContact((prev) => ({
        ...prev,
        profilePicUrl: data?.profilePicUrl || prev.profilePicUrl,
        urlPicture: data?.urlPicture || prev.urlPicture,
      }));
      toast.success("Foto do contato atualizada.");
    } catch (err) {
      toastError(err);
    } finally {
      setRefreshingPicture(false);
    }
  };

  const handleSaveContact = async (values) => {
    try {
      if (contactId) {
        await api.put(`/contacts/${contactId}`, { ...values, disableBot });
        handleClose();
      } else {
        const { data } = await api.post("/contacts", { ...values, disableBot });
        if (onSave) onSave(data);
        handleClose();
      }
      toast.success(i18n.t("contactModal.success"));
    } catch (err) {
      toastError(err);
    }
  };

  const handleUploadFiles = async (event) => {
    try {
      if (!contactId) return;
      const files = event.target.files;
      if (!files || files.length === 0) return;

      const formData = new FormData();
      Array.from(files).forEach((file) => {
        formData.append("files", file);
      });
      formData.append("typeArch", "contacts");
      formData.append("fileId", String(contactId));

      setUploadingFiles(true);
      const { data } = await api.post(`/contacts/${contactId}/files`, formData);

      setContact((prev) => ({
        ...prev,
        files: data.files,
      }));
      toast.success("Arquivos enviados com sucesso");
      event.target.value = "";
    } catch (err) {
      toastError(err);
    } finally {
      setUploadingFiles(false);
    }
  };

  const handleDownloadFile = async (file) => {
    if (!contact || !contact.companyId) return;
    const baseURL = api.defaults?.baseURL || "";
    const url = `${baseURL}/public/company${contact.companyId}/contacts/${contact.id}/${file.filename}`;
    try {
      await downloadMedia(url, file.originalName || file.filename);
      toast.success("Arquivo baixado.");
    } catch (err) {
      console.error("Erro ao baixar arquivo do contato:", err);
      toast.error("Não foi possível baixar o arquivo.");
    }
  };

  const handleDeleteFile = async (file) => {
    try {
      if (!contactId) return;
      const { data } = await api.delete(`/contacts/${contactId}/files`, {
        data: { filename: file.filename },
      });

      setContact((prev) => ({
        ...prev,
        files: data.files,
      }));
      toast.success("Arquivo removido com sucesso");
    } catch (err) {
      toastError(err);
    }
  };

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={handleClose}
      TransitionComponent={Slide}
      transitionDuration={{ enter: 300, exit: 200 }}
      sx={{
        '& .MuiBackdrop-root': {
          top: { xs: 0, md: drawerTopOffset },
        },
        '& .MuiDrawer-paper': {
          top: { xs: 0, md: drawerTopOffset },
          height: { xs: "100dvh", md: `calc(100dvh - ${drawerTopOffset})` },
          width: { xs: "100vw", sm: "440px", md: "420px" },
          maxWidth: '100vw',
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          backgroundColor: '#ffffff',
          boxShadow: '-4px 0px 20px rgba(0, 0, 0, 0.15)',
          borderTopLeftRadius: { xs: 0, md: "14px" },
        },
      }}
    >
      {/* Header do Drawer */}
      <Box
        sx={{
          backgroundColor: 'var(--color-primary)',
          color: 'var(--btn-primary-text, #fff)',
          padding: '14px 18px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          position: 'sticky',
          top: 0,
          zIndex: 1,
        }}
      >
        <Box display="flex" alignItems="center">
          {/* A foto do contato fica aqui, e não um ícone genérico: é o que
              permite o usuário ver na hora se a atualização deu certo. */}
          <Box sx={{ position: "relative", mr: 2 }}>
            <Tooltip title={contactPictureUrl ? "Ver foto ampliada" : ""}>
              <Avatar
                src={contactPictureUrl || undefined}
                onClick={() => contactPictureUrl && setPictureOpen(true)}
                sx={{
                  bgcolor: "rgba(255,255,255,0.2)",
                  width: 48,
                  height: 48,
                  cursor: contactPictureUrl ? "zoom-in" : "default",
                  transition: "transform 0.15s",
                  "&:hover": contactPictureUrl ? { transform: "scale(1.06)" } : undefined,
                }}
              >
                <PersonIcon />
              </Avatar>
            </Tooltip>
            {contactId && (
              <Tooltip
                title={
                  refreshingPicture
                    ? "Buscando a foto no canal..."
                    : "Atualizar a foto do contato pelo canal de origem"
                }
              >
                {/* span: o Tooltip precisa de um filho que receba evento, e
                    botão desabilitado não recebe. */}
                <span>
                  <IconButton
                    size="small"
                    onClick={handleRefreshPicture}
                    disabled={refreshingPicture}
                    sx={{
                      position: "absolute",
                      right: -6,
                      bottom: -6,
                      width: 24,
                      height: 24,
                      color: "var(--color-primary, #0b6b52)",
                      backgroundColor: "#fff",
                      boxShadow: "0 2px 6px rgba(0,0,0,0.25)",
                      "&:hover": { backgroundColor: "#f1f5f4" },
                      "&.Mui-disabled": { backgroundColor: "#fff", opacity: 0.8 },
                    }}
                  >
                    {refreshingPicture ? (
                      <CircularProgress size={13} color="inherit" />
                    ) : (
                      <RefreshIcon sx={{ fontSize: 15 }} />
                    )}
                  </IconButton>
                </span>
              </Tooltip>
            )}
          </Box>
          <Box>
            <Typography variant="h6" fontWeight="bold">
              {contactId
                ? i18n.t("contactModal.title.edit")
                : i18n.t("contactModal.title.add")}
            </Typography>
            <Chip
              label={contactId ? "Edição" : "Criação"}
              size="small"
              sx={{
                bgcolor: "rgba(255,255,255,0.2)",
                color: "white",
                fontWeight: "bold",
                mt: 0.5,
              }}
            />
          </Box>
        </Box>
        <IconButton
          onClick={handleClose}
          sx={{
            color: 'white',
            '&:hover': {
              backgroundColor: 'rgba(255,255,255,0.1)',
            },
          }}
        >
          <CancelIcon />
        </IconButton>
      </Box>

      {/* Conteúdo do Drawer */}
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          overflow: 'auto',
          backgroundColor: '#f8fafc',
        }}
      >
        <Formik
          initialValues={contact}
          enableReinitialize
          validationSchema={ContactSchema}
          onSubmit={(values, actions) => {
            handleSaveContact(values);
            actions.setSubmitting(false);
          }}
        >
          {({ values, errors, touched, isSubmitting, setFieldValue }) => (
            <Form>
              <Box sx={{ p: 2 }}>
                <Typography
                  variant="subtitle1"
                  gutterBottom
                  sx={{
                    color: "var(--color-primary)",
                    fontWeight: "bold",
                    display: "flex",
                    alignItems: "center",
                    mb: 2,
                  }}
                >
                  <PaletteIcon sx={{ mr: 1, fontSize: "1.2rem" }} />
                  {i18n.t("contactModal.form.mainInfo")}
                </Typography>

                <Grid container spacing={3}>
                  <Grid item xs={12} md={6}>
                    <Field
                      as={TextField}
                      label={i18n.t("contactModal.form.name")}
                      name="name"
                      fullWidth
                      autoFocus
                      error={touched.name && Boolean(errors.name)}
                      helperText={touched.name && errors.name}
                      variant="filled"
                      InputProps={{
                        startAdornment: (
                          <InputAdornment position="start">
                            <PersonIcon color="primary" />
                          </InputAdornment>
                        ),
                      }}
                      sx={{
                        "& .MuiFilledInput-root": {
                          bgcolor: "rgba(233, 236, 239, 0.4)",
                          borderRadius: "8px",
                          "&:hover": {
                            bgcolor: "rgba(233, 236, 239, 0.6)",
                          },
                          "&.Mui-focused": {
                            bgcolor: "rgba(233, 236, 239, 0.8)",
                          },
                        },
                      }}
                    />
                  </Grid>

                  {contactId && (
                    <Grid item xs={12}>
                      <Box
                        sx={{
                          mt: 1,
                          p: 2,
                          bgcolor: "rgba(233, 236, 239, 0.4)",
                          borderRadius: "8px",
                        }}
                      >
                        <Typography variant="subtitle1" sx={{ mb: 1 }}>
                          Arquivos do contato
                        </Typography>
                        {Array.isArray(contact.files) && contact.files.length > 0 ? (
                          contact.files.map((file, index) => (
                            <Box
                              key={index}
                              sx={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                mb: 0.5,
                              }}
                            >
                              <Typography variant="body2">
                                {file.originalName || file.filename}
                              </Typography>
                              <Box sx={{ display: "flex", gap: 1 }}>
                                <Button
                                  variant="outlined"
                                  size="small"
                                  onClick={() => handleDownloadFile(file)}
                                >
                                  Baixar
                                </Button>
                                <Button
                                  variant="outlined"
                                  size="small"
                                  color="secondary"
                                  onClick={() => handleDeleteFile(file)}
                                >
                                  Excluir
                                </Button>
                              </Box>
                            </Box>
                          ))
                        ) : (
                          <Typography variant="body2" color="textSecondary">
                            Nenhum arquivo enviado.
                          </Typography>
                        )}

                        <Box sx={{ mt: 2 }}>
                          <Button
                            variant="contained"
                            component="label"
                            disabled={uploadingFiles}
                            startIcon={<SaveIcon />}
                            style={{
                              color: "var(--btn-primary-text, #fff)",
                              backgroundColor: "var(--btn-primary-bg, var(--color-primary))",
                              boxShadow: "none",
                              borderRadius: "5px",
                              fontSize: "12px",
                            }}
                          >
                            {uploadingFiles ? "Enviando..." : "Enviar arquivos"}
                            <input
                              type="file"
                              multiple
                              hidden
                              onChange={handleUploadFiles}
                            />
                          </Button>
                        </Box>
                      </Box>
                    </Grid>
                  )}

                  <Grid item xs={12} md={6}>
                    <Field
                      as={TextField}
                      label="CPF/CNPJ"
                      name="cpfCnpj"
                      fullWidth
                      error={touched.cpfCnpj && Boolean(errors.cpfCnpj)}
                      helperText={touched.cpfCnpj && errors.cpfCnpj}
                      variant="filled"
                      sx={{
                        "& .MuiFilledInput-root": {
                          bgcolor: "rgba(233, 236, 239, 0.4)",
                          borderRadius: "8px",
                          "&:hover": {
                            bgcolor: "rgba(233, 236, 239, 0.6)",
                          },
                          "&.Mui-focused": {
                            bgcolor: "rgba(233, 236, 239, 0.8)",
                          },
                        },
                      }}
                    />
                  </Grid>

                  <Grid item xs={12} md={6}>
                    <Field
                      as={TextField}
                      label="Endereço"
                      name="address"
                      fullWidth
                      error={touched.address && Boolean(errors.address)}
                      helperText={touched.address && errors.address}
                      variant="filled"
                      sx={{
                        "& .MuiFilledInput-root": {
                          bgcolor: "rgba(233, 236, 239, 0.4)",
                          borderRadius: "8px",
                          "&:hover": {
                            bgcolor: "rgba(233, 236, 239, 0.6)",
                          },
                          "&.Mui-focused": {
                            bgcolor: "rgba(233, 236, 239, 0.8)",
                          },
                        },
                      }}
                    />
                  </Grid>

                  <Grid item xs={12} md={6}>
                    <Field
                      as={TextField}
                      type="date"
                      label="Aniversário"
                      name="birthday"
                      fullWidth
                      InputLabelProps={{ shrink: true }}
                      variant="filled"
                      sx={{
                        "& .MuiFilledInput-root": {
                          bgcolor: "rgba(233, 236, 239, 0.4)",
                          borderRadius: "8px",
                          minHeight: 56,
                        },
                        "& input": {
                          minWidth: 0,
                        },
                      }}
                    />
                  </Grid>

                  <Grid item xs={12} md={6}>
                    <Field
                      as={TextField}
                      type="date"
                      label="Data comemorativa"
                      name="anniversary"
                      fullWidth
                      InputLabelProps={{ shrink: true }}
                      variant="filled"
                      sx={{
                        "& .MuiFilledInput-root": {
                          bgcolor: "rgba(233, 236, 239, 0.4)",
                          borderRadius: "8px",
                          minHeight: 56,
                        },
                        "& input": {
                          minWidth: 0,
                        },
                      }}
                    />
                  </Grid>

                  <Grid item xs={12}>
                    <Field
                      as={TextField}
                      label="Observações"
                      name="info"
                      fullWidth
                      multiline
                      minRows={3}
                      variant="filled"
                      sx={{
                        "& .MuiFilledInput-root": {
                          bgcolor: "rgba(233, 236, 239, 0.4)",
                          borderRadius: "8px",
                        },
                      }}
                    />
                  </Grid>

                  <Grid item xs={12} md={6}>
                    <Field
                      as={TextField}
                      label={i18n.t("contactModal.form.number")}
                      name="number"
                      fullWidth
                      error={touched.number && Boolean(errors.number)}
                      helperText={
                        isTempNumber(values.number)
                          ? "Ainda aguardando o número real deste contato"
                          : touched.number && errors.number
                      }
                      value={isTempNumber(values.number) ? "" : values.number}
                      variant="filled"
                      placeholder="Código do país + DDD + número"
                      InputProps={{
                        startAdornment: (
                          <InputAdornment position="start">
                            <PhoneIcon color="primary" />
                          </InputAdornment>
                        ),
                      }}
                      sx={{
                        "& .MuiFilledInput-root": {
                          bgcolor: "rgba(233, 236, 239, 0.4)",
                          borderRadius: "8px",
                          "&:hover": {
                            bgcolor: "rgba(233, 236, 239, 0.6)",
                          },
                          "&.Mui-focused": {
                            bgcolor: "rgba(233, 236, 239, 0.8)",
                          },
                        },
                      }}
                    />
                  </Grid>

                  <Grid item xs={12} md={6}>
                    <Field
                      as={TextField}
                      label="@lid"
                      name="lid"
                      fullWidth
                      InputProps={{
                        readOnly: true,
                        startAdornment: (
                          <InputAdornment position="start">
                            <InfoIcon color="primary" />
                          </InputAdornment>
                        ),
                      }}
                      helperText={
                        values.lid
                          ? "Identificador temporário recebido do WhatsApp"
                          : "Nenhum LID vinculado"
                      }
                      variant="filled"
                      sx={{
                        "& .MuiFilledInput-root": {
                          bgcolor: "rgba(233, 236, 239, 0.2)",
                          borderRadius: "8px",
                          "&:hover": {
                            bgcolor: "rgba(233, 236, 239, 0.3)",
                          },
                          "&.Mui-focused": {
                            bgcolor: "rgba(233, 236, 239, 0.4)",
                          },
                        },
                      }}
                    />
                  </Grid>

                  <Grid item xs={12} md={6}>
                    <Field
                      as={TextField}
                      label={i18n.t("contactModal.form.email")}
                      name="email"
                      fullWidth
                      error={touched.email && Boolean(errors.email)}
                      helperText={touched.email && errors.email}
                      variant="filled"
                      placeholder="email@example.com"
                      InputProps={{
                        startAdornment: (
                          <InputAdornment position="start">
                            <EmailIcon color="primary" />
                          </InputAdornment>
                        ),
                      }}
                      sx={{
                        "& .MuiFilledInput-root": {
                          bgcolor: "rgba(233, 236, 239, 0.4)",
                          borderRadius: "8px",
                          "&:hover": {
                            bgcolor: "rgba(233, 236, 239, 0.6)",
                          },
                          "&.Mui-focused": {
                            bgcolor: "rgba(233, 236, 239, 0.8)",
                          },
                        },
                      }}
                    />
                  </Grid>

                  <Grid item xs={12}>
                    <TagsContainer contact={contact} />
                  </Grid>
                </Grid>

                <Box
                  sx={{
                    mt: 3,
                    p: 2,
                    bgcolor: "rgba(233, 236, 239, 0.4)",
                    borderRadius: "8px",
                  }}
                >
                  <Stack
                    direction="row"
                    alignItems="center"
                    justifyContent="space-between"
                  >
                    <Box display="flex" alignItems="center">
                      <BotIcon
                        sx={{
                          color: disableBot ? red[500] : green[500],
                          mr: 1,
                        }}
                      />
                      <Typography variant="subtitle1">
                        {i18n.t("contactModal.form.chatBotContact")}
                      </Typography>
                      <Tooltip title="Habilitar/desabilitar interações do chatbot para este contato">
                        <InfoIcon
                          sx={{ ml: 1, color: "text.secondary", fontSize: "1rem" }}
                        />
                      </Tooltip>
                    </Box>
                    <Switch
                      size="medium"
                      checked={disableBot}
                      onChange={() => setDisableBot(!disableBot)}
                      color={disableBot ? "error" : "success"}
                      sx={{
                        "& .MuiSwitch-thumb": {
                          boxShadow: "0 2px 4px rgba(0,0,0,0.2)",
                        },
                        "& .MuiSwitch-track": {
                          bgcolor: disableBot ? red[300] : green[300],
                        },
                      }}
                    />
                  </Stack>
                </Box>

                <Box
                  sx={{
                    mt: 3,
                    p: 2,
                    bgcolor: "rgba(233, 236, 239, 0.4)",
                    borderRadius: "8px",
                  }}
                >
                  <Stack
                    direction="row"
                    alignItems="center"
                    justifyContent="space-between"
                  >
                    <Box display="flex" alignItems="center">
                      <Typography variant="subtitle1">Áudio permitido</Typography>
                    </Box>
                    <Switch
                      size="medium"
                      checked={values.acceptAudioMessage}
                      onChange={() =>
                        setFieldValue(
                          "acceptAudioMessage",
                          !values.acceptAudioMessage
                        )
                      }
                      color={values.acceptAudioMessage ? "success" : "error"}
                    />
                  </Stack>
                </Box>

                <Box
                  sx={{
                    mt: 3,
                    p: 2,
                    bgcolor: "rgba(233, 236, 239, 0.4)",
                    borderRadius: "8px",
                  }}
                >
                  <Stack
                    direction="row"
                    alignItems="center"
                    justifyContent="space-between"
                  >
                    <Box display="flex" alignItems="center">
                      <Typography variant="subtitle1">Contato ativo</Typography>
                    </Box>
                    <Switch
                      size="medium"
                      checked={values.active}
                      onChange={() => setFieldValue("active", !values.active)}
                      color={values.active ? "success" : "error"}
                    />
                  </Stack>
                </Box>

                <Box
                  sx={{
                    mt: 3,
                    p: 2,
                    bgcolor: "rgba(233, 236, 239, 0.4)",
                    borderRadius: "8px",
                  }}
                >
                  <Typography
                    variant="subtitle1"
                    sx={{ mb: 1, display: "flex", alignItems: "center" }}
                  >
                    <WhatsAppIcon
                      sx={{
                        color: green[500],
                        mr: 1,
                      }}
                    />
                    {i18n.t("contactModal.form.whatsapp")}
                    <Chip
                      label={
                        contact?.whatsapp ? contact?.whatsapp.name : "Not linked"
                      }
                      size="small"
                      sx={{ ml: 1 }}
                      color={contact?.whatsapp ? "success" : "default"}
                    />
                  </Typography>

                  <Typography
                    variant="subtitle1"
                    sx={{ display: "flex", alignItems: "center" }}
                  >
                    <InfoIcon
                      sx={{
                        color: "var(--color-primary)",
                        mr: 1,
                      }}
                    />
                    {i18n.t("contactModal.form.termsLGDP")}
                    <Chip
                      label={
                        contact?.lgpdAcceptedAt
                          ? format(
                              new Date(contact?.lgpdAcceptedAt),
                              "dd/MM/yyyy 'às' HH:mm"
                            )
                          : "Não Informado"
                      }
                      size="small"
                      sx={{ ml: 1 }}
                      color={contact?.lgpdAcceptedAt ? "primary" : "default"}
                    />
                  </Typography>
                </Box>

                <FieldArray name="extraInfo">
                  {({ push, remove }) => (
                    <>
                      <Typography
                        variant="subtitle1"
                        gutterBottom
                        sx={{
                          mt: 3,
                          color: "var(--color-primary)",
                          fontWeight: "bold",
                          display: "flex",
                          alignItems: "center",
                        }}
                      >
                        <AddIcon sx={{ mr: 1, fontSize: "1.2rem" }} />
                        {i18n.t("contactModal.form.extraInfo")}
                      </Typography>

                      {values.extraInfo &&
                        values.extraInfo.map((info, index) => (
                          <Stack
                            key={index}
                            direction="row"
                            spacing={2}
                            alignItems="center"
                            mt={2}
                          >
                            <Field
                              as={TextField}
                              label={i18n.t("contactModal.form.extraName")}
                              name={`extraInfo[${index}].name`}
                              fullWidth
                              variant="filled"
                              sx={{
                                "& .MuiFilledInput-root": {
                                  bgcolor: "rgba(233, 236, 239, 0.4)",
                                  borderRadius: "8px",
                                },
                              }}
                            />
                            <Field
                              as={TextField}
                              label={i18n.t("contactModal.form.extraValue")}
                              name={`extraInfo[${index}].value`}
                              fullWidth
                              variant="filled"
                              sx={{
                                "& .MuiFilledInput-root": {
                                  bgcolor: "rgba(233, 236, 239, 0.4)",
                                  borderRadius: "8px",
                                },
                              }}
                            />
                            <IconButton
                              onClick={() => remove(index)}
                              style={{
                              backgroundColor: "#FF6B6B",
                              borderRadius: "10px",
                              padding: "8px"
                              }}
                            >
                              <DeleteOutlineIcon style={{ color: "#fff" }} />
                            </IconButton>
                          </Stack>
                        ))}

                      <Button
                        startIcon={<AddIcon />}
                        onClick={() => push({ name: "", value: "" })}
                        variant="contained"
                        style={{
                        color: "white",
                        backgroundColor: "#FFA500",
                        boxShadow: "none",
                        borderRadius: "5px",
                        fontSize: "12px",
                       }}
                      >
                        {i18n.t("contactModal.buttons.addExtraInfo")}
                      </Button>
                    </>
                  )}
                </FieldArray>
              </Box>

              <Divider sx={{ my: 1 }} />

              {/* Footer Fixo do Drawer */}
              <Box
                sx={{
                  position: 'sticky',
                  bottom: 0,
                  backgroundColor: '#ffffff',
                  borderTop: '1px solid #e0e0e0',
                  padding: '12px 16px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 2,
                }}
              >
                <Button
                  onClick={handleClose}
                  startIcon={<CancelIcon />}
                  variant="contained"
                  sx={{
                    flex: 1,
                    color: "white",
                    backgroundColor: "#db6565",
                    boxShadow: "none",
                    borderRadius: "8px",
                    fontSize: "14px",
                    height: "44px",
                    '&:hover': {
                      backgroundColor: "#c55555",
                    },
                  }}
                >
                  {i18n.t("contactModal.buttons.cancel")}
                </Button>
                <Button
                  type="submit"
                  startIcon={<SaveIcon />}
                  disabled={isSubmitting}
                  variant="contained"
                  sx={{
                    flex: 1,
                    color: "var(--btn-primary-text, #fff)",
                    backgroundColor: "var(--btn-primary-bg, var(--color-primary))",
                    boxShadow: "none",
                    borderRadius: "8px",
                    fontSize: "14px",
                    height: "44px",
                    '&:hover': {
                      backgroundColor: "var(--btn-primary-bg, var(--color-primary))",
                      filter: "brightness(0.88)",
                    },
                    '&:disabled': {
                      opacity: 0.5,
                    },
                  }}
                >
                  {contactId
                    ? i18n.t("contactModal.buttons.okEdit")
                    : i18n.t("contactModal.buttons.okAdd")}
                  {isSubmitting && (
                    <CircularProgress
                      size={20}
                      sx={{ color: "white", ml: 1 }}
                    />
                  )}
                </Button>
              </Box>
            </Form>
          )}
        </Formik>
      </Box>
          {/* Sub-modal: foto do contato ampliada + download */}
      <Dialog
        open={pictureOpen}
        onClose={() => setPictureOpen(false)}
        maxWidth="md"
        PaperProps={{
          sx: {
            backgroundColor: "#111",
            borderRadius: 3,
            overflow: "hidden",
            m: 1,
          },
        }}
        BackdropProps={{ sx: { backgroundColor: "rgba(0,0,0,0.85)" } }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            px: 2,
            py: 1,
            color: "#fff",
            gap: 1,
          }}
        >
          <Typography variant="subtitle1" sx={{ fontWeight: 700, flex: 1 }} noWrap>
            {contact?.name || contact?.number || "Foto do contato"}
          </Typography>
          <Tooltip title="Baixar foto">
            <span>
              <IconButton
                onClick={handleDownloadPicture}
                disabled={downloadingPicture || !contactPictureUrl}
                sx={{ color: "#fff" }}
              >
                {downloadingPicture ? (
                  <CircularProgress size={18} color="inherit" />
                ) : (
                  <DownloadIcon />
                )}
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Fechar">
            <IconButton onClick={() => setPictureOpen(false)} sx={{ color: "#fff" }}>
              <CloseIcon />
            </IconButton>
          </Tooltip>
        </Box>
        <DialogContent
          sx={{
            p: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "#000",
          }}
        >
          {contactPictureUrl && (
            <img
              src={contactPictureUrl}
              alt={contact?.name || "Foto do contato"}
              style={{
                maxWidth: "min(90vw, 900px)",
                maxHeight: "75vh",
                objectFit: "contain",
                display: "block",
              }}
            />
          )}
        </DialogContent>
        <Box sx={{ px: 2, py: 1.5, display: "flex", justifyContent: "center", gap: 1 }}>
          <Button
            variant="contained"
            startIcon={downloadingPicture ? <CircularProgress size={16} color="inherit" /> : <DownloadIcon />}
            onClick={handleDownloadPicture}
            disabled={downloadingPicture || !contactPictureUrl}
            sx={{ textTransform: "none", fontWeight: 700 }}
          >
            Baixar imagem
          </Button>
        </Box>
      </Dialog>
    </Drawer>
  );
};

export default ContactModal;
