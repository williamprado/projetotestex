import React, { useCallback, useEffect, useState } from "react";
import { useHistory } from "react-router-dom";
import { toast } from "react-toastify";

import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  Divider,
  IconButton,
  LinearProgress,
  TextField,
  Typography,
} from "@mui/material";
import MenuItem from "@mui/material/MenuItem";
import CloseIcon from "@mui/icons-material/Close";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import LocalOfferIcon from "@mui/icons-material/LocalOffer";
import ViewKanbanIcon from "@mui/icons-material/ViewKanban";
import SmartToyIcon from "@mui/icons-material/SmartToy";
import LibraryBooksIcon from "@mui/icons-material/LibraryBooks";
import SettingsInputAntennaIcon from "@mui/icons-material/SettingsInputAntenna";
import ChatIcon from "@mui/icons-material/Chat";
import SendIcon from "@mui/icons-material/Send";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";

import api from "../../services/api";
import toastError from "../../errors/toastError";

// Configuração do ecossistema da empresa, assistida por IA.
//
// Quem assina um plano chega num painel vazio e precisa saber de antemão quais
// etiquetas fazem sentido no ramo dele, quantas etapas o funil tem e o que
// escrever no prompt do agente. A maioria não sabe, e o painel fica vazio.
//
// Aqui ele descreve a empresa em três telas, a IA propõe o conjunto inteiro, e
// ele APROVA antes de qualquer coisa ser criada. A revisão antes de aplicar é o
// ponto: desfazer um funil errado depois dá muito mais trabalho do que ler a
// proposta agora.

const PASSOS = [
  {
    id: "identidade",
    titulo: "A empresa",
    descricao: "É daqui que sai tudo o que a IA vai gerar e tudo o que os agentes vão dizer sobre vocês.",
    campos: [
      {
        name: "displayName",
        label: "Nome da empresa",
        placeholder: "Como você quer que apareça na conversa com o cliente",
      },
      {
        name: "niche",
        label: "Ramo",
        placeholder: "Ex.: clínica de estética, imobiliária, escritório de contabilidade",
      },
      {
        name: "description",
        label: "O que a empresa faz",
        placeholder:
          "Escreva como explicaria para alguém que nunca ouviu falar. Quanto mais concreto, melhor a proposta.",
        multiline: true,
        rows: 4,
      },
    ],
  },
  {
    id: "oferta",
    titulo: "A oferta",
    descricao: "O que vocês vendem, para quem, e o que faz o cliente escolher vocês.",
    campos: [
      {
        name: "products",
        label: "Produtos e serviços",
        placeholder: "Os principais. Se tiver faixa de preço que pode ser falada, diga aqui.",
        multiline: true,
        rows: 3,
      },
      {
        name: "targetAudience",
        label: "Quem vocês atendem",
        placeholder: "Ex.: mulheres de 30 a 55 anos na região metropolitana",
        multiline: true,
        rows: 2,
      },
      {
        name: "differentials",
        label: "Diferenciais",
        placeholder: "O que vocês têm que o concorrente não tem",
        multiline: true,
        rows: 2,
      },
    ],
  },
  {
    id: "contato",
    titulo: "Como encontrar vocês",
    descricao: "O agente usa isto para responder as perguntas mais frequentes de todas.",
    campos: [
      {
        name: "businessHours",
        label: "Horário de atendimento",
        placeholder: "Ex.: segunda a sexta das 9h às 18h, sábado até as 13h",
        multiline: true,
        rows: 2,
      },
      { name: "website", label: "Site", placeholder: "https://" },
      { name: "instagram", label: "Instagram", placeholder: "@perfil ou link", social: true },
      { name: "facebook", label: "Facebook", placeholder: "Link da página", social: true },
      {
        name: "toneOfVoice",
        label: "Tom de voz da marca",
        placeholder: "Ex.: próximo e acolhedor, sem formalidade excessiva",
      },
    ],
  },
  {
    id: "conhecimento",
    titulo: "O que o agente precisa saber",
    descricao:
      "Tabela de preços, política de troca, perguntas frequentes, link do catálogo. É daqui que sai a resposta que hoje o cliente só consegue com alguém do time.",
    conhecimento: true,
  },
];

// Canais que aceitam agente de IA. O tipo do vínculo vem da conexão: um canal
// do hub com plataforma "whatsapp" é o WhatsApp API oficial, que tem tipo
// próprio e não se confunde com a conexão da Baileys.
const resolveChannelType = (connection) => {
  const channel = String(connection?.channel || "").toLowerCase();
  const isHub = connection?.provider === "zernio" || Boolean(connection?.zernioAccountId);

  if (channel === "instagram") return "instagram";
  if (channel === "facebook") return "facebook";
  if (channel === "whatsapp_oficial") return "whatsapp_official";
  if (channel === "whatsapp" || !channel) return isHub ? "whatsapp_official" : "whatsapp";
  return null;
};

const VAZIO = {
  displayName: "",
  niche: "",
  description: "",
  products: "",
  targetAudience: "",
  differentials: "",
  businessHours: "",
  website: "",
  toneOfVoice: "",
  instagram: "",
  facebook: "",
};

const CompanyEcosystemModal = ({ open, onClose, onApplied }) => {
  const history = useHistory();

  const [loading, setLoading] = useState(true);
  const [index, setIndex] = useState(0);
  const [form, setForm] = useState(VAZIO);
  const [channels, setChannels] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [applying, setApplying] = useState(false);
  const [blueprint, setBlueprint] = useState(null);
  const [applied, setApplied] = useState(null);

  // Conhecimento cadastrado no assistente: vai junto na criação do agente, em
  // vez de o gestor ter que abrir o agente depois e cadastrar tudo de novo.
  const [conhecimento, setConhecimento] = useState([]);
  const [novoConhecimento, setNovoConhecimento] = useState({ title: "", url: "", content: "" });

  // Canal do agente. Escolher aqui é o que faz a operação começar a andar: sem
  // vínculo, o agente fica criado e mudo, e ninguém entende por quê.
  const [conexoes, setConexoes] = useState([]);
  const [canalEscolhido, setCanalEscolhido] = useState("");

  // Tela de teste antes de criar: é a única chance de ver o agente falando
  // antes de ele existir no painel.
  const [testMessages, setTestMessages] = useState([]);
  const [testInput, setTestInput] = useState("");
  const [testLoading, setTestLoading] = useState(false);

  const carregar = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/company-profile");
      const profile = data?.profile || {};
      setForm({
        ...VAZIO,
        displayName: profile.displayName || "",
        niche: profile.niche || "",
        description: profile.description || "",
        products: profile.products || "",
        targetAudience: profile.targetAudience || "",
        differentials: profile.differentials || "",
        businessHours: profile.businessHours || "",
        website: profile.website || "",
        toneOfVoice: profile.toneOfVoice || "",
        instagram: profile.socialLinks?.instagram || "",
        facebook: profile.socialLinks?.facebook || "",
      });
      setChannels(data?.channels || null);

      // Espelha as contas do hub antes de listar: a conexão do Instagram e do
      // Facebook só nascia no primeiro webhook de mensagem, e até lá a lista
      // mostrava apenas o WhatsApp.
      await api.post("/channel-hub/sync-connections").catch(() => undefined);
      const { data: conns } = await api.get("/whatsapp", { params: { session: 0 } });
      setConexoes(
        (Array.isArray(conns) ? conns : []).filter((item) => Boolean(resolveChannelType(item)))
      );
    } catch (err) {
      toastError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setIndex(0);
    setBlueprint(null);
    setApplied(null);
    setTestMessages([]);
    setTestInput("");
    setCanalEscolhido("");
    carregar();
  }, [open, carregar]);

  // O perfil vai inteiro em cada chamada. O servidor o salva antes de gerar:
  // sem isso, quem fechasse a tela depois de ver a proposta perderia tudo o
  // que digitou.
  const perfilDoFormulario = () => ({
    displayName: form.displayName,
    niche: form.niche,
    description: form.description,
    products: form.products,
    targetAudience: form.targetAudience,
    differentials: form.differentials,
    businessHours: form.businessHours,
    website: form.website,
    toneOfVoice: form.toneOfVoice,
    socialLinks: { instagram: form.instagram, facebook: form.facebook },
  });

  const gerar = async () => {
    if (!form.niche.trim() && !form.description.trim()) {
      toast.warn("Diga pelo menos o ramo ou o que a empresa faz.");
      return;
    }
    setGenerating(true);
    try {
      const { data } = await api.post("/company-profile/blueprint", {
        profile: perfilDoFormulario(),
      });
      setBlueprint(data?.blueprint || null);
      setIndex(PASSOS.length);
    } catch (err) {
      toastError(err);
    } finally {
      setGenerating(false);
    }
  };

  // A identificação do agente sai do que o gestor já escreveu aqui. Sem isto a
  // aba Identificação do agente gerado abriria em branco, e ele teria que
  // redigitar nome, ramo, produtos e horário que acabou de informar.
  const identidadeDoAgente = () => ({
    agentName: blueprint?.agent?.name || "",
    companyName: form.displayName || "",
    industry: form.niche || "",
    language: "Portugues brasileiro",
    communicationTone: form.toneOfVoice || "",
    businessDescription: form.description || "",
    productsOrServices: form.products || "",
    openingHours: form.businessHours || "",
  });

  const aplicar = async () => {
    setApplying(true);
    try {
      const conexao = conexoes.find((item) => String(item.id) === String(canalEscolhido));
      const { data } = await api.post("/company-profile/apply", {
        blueprint,
        knowledgeBase: conhecimento,
        identity: identidadeDoAgente(),
        channelBinding: conexao
          ? { whatsappId: conexao.id, channelType: resolveChannelType(conexao) }
          : null,
      });
      setApplied(data?.result || null);
      setIndex(PASSOS.length + 2);
      onApplied?.(data?.result);
    } catch (err) {
      toastError(err);
    } finally {
      setApplying(false);
    }
  };

  const adicionarConhecimento = () => {
    const title = novoConhecimento.title.trim();
    const url = novoConhecimento.url.trim();
    const content = novoConhecimento.content.trim();

    if (!url && !content) {
      toast.warn("Escreva a informação ou informe um link.");
      return;
    }

    setConhecimento((prev) => [
      ...prev,
      {
        id: `wizard-${Date.now()}`,
        type: url ? "link" : "text",
        title: title || (url ? "Link" : "Anotação"),
        ...(url ? { url } : { content }),
      },
    ]);
    setNovoConhecimento({ title: "", url: "", content: "" });
  };

  // Teste contra o prompt PROPOSTO, sem nada criado ainda. É o mesmo endpoint
  // que a tela do agente usa.
  const enviarTeste = async () => {
    const mensagem = testInput.trim();
    if (!mensagem || !blueprint?.agent?.prompt) return;

    setTestMessages((prev) => [...prev, { role: "user", content: mensagem }]);
    setTestInput("");
    setTestLoading(true);

    try {
      const { data } = await api.post("/prompt/test", {
        prompt: blueprint.agent.prompt,
        message: mensagem,
        temperature: 0.7,
        maxTokens: 500,
        aiUsageMode: "system",
        context: testMessages.map((item) => ({ role: item.role, content: item.content })),
      });
      setTestMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: data?.reply || "Não consegui gerar uma resposta agora.",
        },
      ]);
    } catch (err) {
      toastError(err);
    } finally {
      setTestLoading(false);
    }
  };

  const salvarSemGerar = async () => {
    try {
      await api.put("/company-profile", perfilDoFormulario());
      toast.success("Perfil da empresa salvo.");
      onClose?.();
    } catch (err) {
      toastError(err);
    }
  };

  const naRevisao = index === PASSOS.length;
  const noTeste = index === PASSOS.length + 1;
  const noFim = index === PASSOS.length + 2;
  const passo = PASSOS[index];
  const progresso = Math.round(((index + 1) / (PASSOS.length + 3)) * 100);

  const setCampo = (name, value) =>
    setForm((prev) => ({ ...prev, [name]: value }));

  const irPara = (rota) => {
    onClose?.();
    history.push(rota);
  };

  return (
    <Dialog
      open={open}
      onClose={generating || applying ? undefined : onClose}
      maxWidth="md"
      fullWidth
    >
      <Box
        sx={{
          background: "linear-gradient(120deg, #0b6b52 0%, #00a884 100%)",
          color: "#fff",
          p: 2.5,
          position: "relative",
        }}
      >
        <Typography variant="h6" fontWeight={700}>
          Montar sua operação com IA
        </Typography>
        <Typography variant="body2" sx={{ opacity: 0.9 }}>
          Descreva a empresa e a IA propõe as etiquetas, o funil de vendas e o
          agente de atendimento. Você aprova antes de qualquer coisa ser criada.
        </Typography>
        <IconButton
          onClick={onClose}
          disabled={generating || applying}
          sx={{ position: "absolute", top: 10, right: 10, color: "#fff" }}
        >
          <CloseIcon />
        </IconButton>
      </Box>

      <LinearProgress variant="determinate" value={noFim ? 100 : progresso} sx={{ height: 4 }} />

      <DialogContent sx={{ minHeight: 380, p: 3 }}>
        {loading ? (
          <Box display="flex" justifyContent="center" p={6}>
            <CircularProgress size={28} />
          </Box>
        ) : noFim ? (
          <Box>
            <Box display="flex" alignItems="center" gap={1} mb={1}>
              <CheckCircleIcon sx={{ color: "#00a884" }} />
              <Typography variant="subtitle1" fontWeight={700}>
                Operação criada
              </Typography>
            </Box>

            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Está tudo no painel e pode ser editado a qualquer momento.
            </Typography>

            <Box sx={{ display: "flex", flexDirection: "column", gap: 1, mb: 3 }}>
              <Typography variant="body2">
                <strong>{applied?.tags?.length || 0}</strong> etiqueta(s) criada(s)
              </Typography>
              <Typography variant="body2">
                Funil: <strong>{applied?.pipeline?.name || "não criado"}</strong>
              </Typography>
              <Typography variant="body2">
                Agente: <strong>{applied?.agent?.name || "não criado"}</strong>
              </Typography>
              {applied?.skipped?.length > 0 && (
                <Typography variant="caption" color="text.secondary">
                  Pulados por já existirem: {applied.skipped.join("; ")}
                </Typography>
              )}
            </Box>

            <Divider sx={{ my: 2 }} />

            {applied?.channel ? (
              <>
                <Typography variant="subtitle2" fontWeight={700}>
                  O agente já está atendendo
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  Ele foi vinculado ao canal que você escolheu e responde a partir
                  da próxima mensagem que chegar. Para pausá-lo, desligue o vínculo
                  na aba Canais do agente.
                </Typography>
              </>
            ) : (
              <>
                <Typography variant="subtitle2" fontWeight={700}>
                  Falta conectar um canal
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  O agente foi criado desligado: leia o prompt dele antes de
                  colocá-lo para atender cliente de verdade.
                  {channels?.whatsapp
                    ? ` Você já tem ${channels.whatsapp} conexão(ões) cadastrada(s).`
                    : ""}
                </Typography>
              </>
            )}

            <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
              <Button variant="outlined" onClick={() => irPara("/connections")}>
                Conectar WhatsApp
              </Button>
              <Button variant="outlined" onClick={() => irPara("/social-media")}>
                Conectar Instagram e Facebook
              </Button>
              <Button variant="outlined" onClick={() => irPara("/prompts")}>
                Revisar o agente
              </Button>
            </Box>
          </Box>
        ) : naRevisao ? (
          <Box>
            <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 0.5 }}>
              Confira antes de criar
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Nada foi criado ainda. Se algo aqui não combina com a sua operação,
              volte e ajuste a descrição: é mais rápido do que arrumar depois.
            </Typography>

            <Box display="flex" alignItems="center" gap={1} mb={1}>
              <LocalOfferIcon fontSize="small" sx={{ color: "#7c3aed" }} />
              <Typography variant="subtitle2" fontWeight={700}>
                Etiquetas ({blueprint?.tags?.length || 0})
              </Typography>
            </Box>
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mb: 2 }}>
              {(blueprint?.tags || []).map((tag) => (
                <Chip
                  key={tag.name}
                  label={tag.name}
                  title={tag.reason}
                  sx={{ bgcolor: tag.color, color: "#fff", fontWeight: 600 }}
                />
              ))}
            </Box>

            <Box display="flex" alignItems="center" gap={1} mb={1}>
              <ViewKanbanIcon fontSize="small" sx={{ color: "#0891b2" }} />
              <Typography variant="subtitle2" fontWeight={700}>
                Funil: {blueprint?.pipeline?.name}
              </Typography>
            </Box>
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mb: 2 }}>
              {(blueprint?.pipeline?.stages || []).map((stage, i) => (
                <Chip
                  key={stage.name}
                  variant="outlined"
                  label={`${i + 1}. ${stage.name} · ${stage.probability}%`}
                />
              ))}
            </Box>

            <Box display="flex" alignItems="center" gap={1} mb={1}>
              <SmartToyIcon fontSize="small" sx={{ color: "#00a884" }} />
              <Typography variant="subtitle2" fontWeight={700}>
                Agente: {blueprint?.agent?.name}
              </Typography>
            </Box>
            <TextField
              multiline
              fullWidth
              minRows={8}
              maxRows={14}
              value={blueprint?.agent?.prompt || ""}
              onChange={(e) =>
                setBlueprint((prev) => ({
                  ...prev,
                  agent: { ...prev.agent, prompt: e.target.value },
                }))
              }
              variant="outlined"
            />

            <Box display="flex" alignItems="center" gap={1} mt={2} mb={1}>
              <SettingsInputAntennaIcon fontSize="small" sx={{ color: "#0b6b52" }} />
              <Typography variant="subtitle2" fontWeight={700}>
                Canal de atendimento
              </Typography>
            </Box>
            <TextField
              select
              fullWidth
              size="small"
              variant="outlined"
              value={canalEscolhido}
              onChange={(e) => setCanalEscolhido(e.target.value)}
              helperText={
                conexoes.length
                  ? "O agente passa a responder neste canal assim que for criado. Deixe em branco para criá-lo desligado e ligar depois."
                  : "Nenhum canal conectado ainda. O agente será criado desligado e você liga depois, em Conexões."
              }
              disabled={!conexoes.length}
            >
              <MenuItem value="">Criar desligado (ligo depois)</MenuItem>
              {conexoes.map((conexao) => (
                <MenuItem key={conexao.id} value={String(conexao.id)}>
                  {conexao.name}
                </MenuItem>
              ))}
            </TextField>

            {conhecimento.length > 0 && (
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 2 }}>
                {conhecimento.length} item(ns) de conhecimento serão cadastrados junto com
                os dados da empresa.
              </Typography>
            )}
          </Box>
        ) : noTeste ? (
          <Box sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
            <Box display="flex" alignItems="center" gap={1} mb={0.5}>
              <ChatIcon fontSize="small" sx={{ color: "#00a884" }} />
              <Typography variant="subtitle1" fontWeight={700}>
                Converse com ele antes de criar
              </Typography>
            </Box>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Nada foi criado ainda e nenhum cliente recebe nada daqui. Pergunte o
              que um cliente perguntaria: preço, horário, se atende sua região. Se a
              resposta não servir, volte e ajuste o prompt.
            </Typography>

            <Box
              sx={{
                flex: 1,
                minHeight: 220,
                maxHeight: 300,
                overflowY: "auto",
                p: 1.5,
                mb: 1.5,
                borderRadius: 2,
                bgcolor: "action.hover",
              }}
            >
              {testMessages.length === 0 && (
                <Typography variant="body2" color="text.secondary">
                  Mande a primeira mensagem para ver como ele responde.
                </Typography>
              )}
              {testMessages.map((item, i) => (
                <Box
                  key={`${item.role}-${i}`}
                  sx={{
                    display: "flex",
                    justifyContent: item.role === "user" ? "flex-end" : "flex-start",
                    mb: 1,
                  }}
                >
                  <Box
                    sx={{
                      maxWidth: "80%",
                      px: 1.5,
                      py: 1,
                      borderRadius: 2,
                      whiteSpace: "pre-wrap",
                      bgcolor: item.role === "user" ? "#d9fdd3" : "background.paper",
                      color: "text.primary",
                      border: "1px solid",
                      borderColor: "divider",
                    }}
                  >
                    <Typography variant="body2">{item.content}</Typography>
                  </Box>
                </Box>
              ))}
              {testLoading && (
                <Box display="flex" alignItems="center" gap={1}>
                  <CircularProgress size={14} />
                  <Typography variant="caption" color="text.secondary">
                    Pensando...
                  </Typography>
                </Box>
              )}
            </Box>

            <Box display="flex" gap={1}>
              <TextField
                fullWidth
                size="small"
                variant="outlined"
                placeholder="Digite como se fosse o cliente..."
                value={testInput}
                onChange={(e) => setTestInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    enviarTeste();
                  }
                }}
                disabled={testLoading}
              />
              <IconButton
                color="primary"
                onClick={enviarTeste}
                disabled={testLoading || !testInput.trim()}
              >
                <SendIcon />
              </IconButton>
            </Box>
          </Box>
        ) : (
          <Box>
            <Box display="flex" alignItems="center" gap={1} mb={0.5}>
              <Chip size="small" label={`${index + 1} de ${PASSOS.length}`} sx={{ fontWeight: 700 }} />
              <Typography variant="overline" color="text.secondary">
                {passo.titulo}
              </Typography>
            </Box>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              {passo.descricao}
            </Typography>

            {passo.conhecimento ? (
              <Box>
                <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
                  <TextField
                    label="Título"
                    placeholder="Ex.: Tabela de preços, Política de cancelamento"
                    value={novoConhecimento.title}
                    onChange={(e) =>
                      setNovoConhecimento((prev) => ({ ...prev, title: e.target.value }))
                    }
                    fullWidth
                    variant="outlined"
                    size="small"
                  />
                  <TextField
                    label="A informação"
                    placeholder="Escreva aqui o que o agente precisa saber. Quanto mais concreto (valores, prazos, condições), menos ele inventa."
                    value={novoConhecimento.content}
                    onChange={(e) =>
                      setNovoConhecimento((prev) => ({ ...prev, content: e.target.value }))
                    }
                    multiline
                    minRows={3}
                    fullWidth
                    variant="outlined"
                    size="small"
                    disabled={Boolean(novoConhecimento.url.trim())}
                  />
                  <TextField
                    label="ou um link para a IA ler"
                    placeholder="https://"
                    value={novoConhecimento.url}
                    onChange={(e) =>
                      setNovoConhecimento((prev) => ({ ...prev, url: e.target.value }))
                    }
                    fullWidth
                    variant="outlined"
                    size="small"
                  />
                  <Box>
                    <Button
                      variant="outlined"
                      startIcon={<LibraryBooksIcon />}
                      onClick={adicionarConhecimento}
                    >
                      Adicionar
                    </Button>
                  </Box>
                </Box>

                <Divider sx={{ my: 2 }} />

                {conhecimento.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    Nada cadastrado ainda. Você pode pular esta etapa: os dados da
                    empresa que você já preencheu entram na base do agente de
                    qualquer forma.
                  </Typography>
                ) : (
                  <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                    {conhecimento.map((item, i) => (
                      <Box
                        key={item.id}
                        sx={{
                          display: "flex",
                          alignItems: "center",
                          gap: 1,
                          p: 1,
                          border: "1px solid",
                          borderColor: "divider",
                          borderRadius: 1,
                        }}
                      >
                        <LibraryBooksIcon fontSize="small" color="primary" />
                        <Box sx={{ minWidth: 0, flex: 1 }}>
                          <Typography variant="body2" fontWeight={600} noWrap>
                            {item.title}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" noWrap>
                            {item.url || item.content}
                          </Typography>
                        </Box>
                        <IconButton
                          size="small"
                          onClick={() =>
                            setConhecimento((prev) => prev.filter((_, idx) => idx !== i))
                          }
                        >
                          <DeleteOutlineIcon fontSize="small" />
                        </IconButton>
                      </Box>
                    ))}
                  </Box>
                )}
              </Box>
            ) : (
              <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
                {passo.campos.map((campo) => (
                  <TextField
                    key={campo.name}
                    label={campo.label}
                    placeholder={campo.placeholder}
                    value={form[campo.name] || ""}
                    onChange={(e) => setCampo(campo.name, e.target.value)}
                    multiline={Boolean(campo.multiline)}
                    minRows={campo.rows || 1}
                    fullWidth
                    variant="outlined"
                    size="small"
                  />
                ))}
              </Box>
            )}
          </Box>
        )}
      </DialogContent>

      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          p: 2,
          borderTop: "1px solid",
          borderColor: "divider",
        }}
      >
        {!noFim && (
          <Button
            startIcon={<ArrowBackIcon />}
            disabled={index === 0 || generating || applying}
            onClick={() => setIndex((prev) => prev - 1)}
          >
            Voltar
          </Button>
        )}

        <Box sx={{ ml: "auto", display: "flex", gap: 1 }}>
          {noFim ? (
            <Button variant="contained" onClick={onClose}>
              Concluir
            </Button>
          ) : noTeste ? (
            <>
              <Button onClick={() => setIndex(PASSOS.length)} disabled={applying}>
                Ajustar o prompt
              </Button>
              <Button
                variant="contained"
                onClick={aplicar}
                disabled={applying || !blueprint}
                startIcon={
                  applying ? <CircularProgress size={16} color="inherit" /> : null
                }
              >
                Criar tudo
              </Button>
            </>
          ) : naRevisao ? (
            <>
              <Button onClick={gerar} disabled={generating || applying}>
                Gerar de novo
              </Button>
              {/* O teste vem ANTES de criar: é a unica chance de ver o agente
                  falando enquanto ainda da para mudar tudo sem custo. */}
              <Button
                variant="contained"
                endIcon={<ArrowForwardIcon />}
                onClick={() => setIndex(PASSOS.length + 1)}
                disabled={generating || applying || !blueprint}
              >
                Testar o agente
              </Button>
            </>
          ) : index === PASSOS.length - 1 ? (
            <>
              {/* Salvar sem gerar existe porque o perfil vale por si: ele
                  alimenta o agente e o Copiloto mesmo que a empresa não queira
                  que a IA crie funil nenhum. */}
              <Button onClick={salvarSemGerar} disabled={generating}>
                Só salvar o perfil
              </Button>
              <Button
                variant="contained"
                onClick={gerar}
                disabled={generating || loading}
                startIcon={
                  generating ? (
                    <CircularProgress size={16} color="inherit" />
                  ) : (
                    <AutoAwesomeIcon />
                  )
                }
              >
                {generating ? "Montando..." : "Gerar minha operação"}
              </Button>
            </>
          ) : (
            <Button
              variant="contained"
              endIcon={<ArrowForwardIcon />}
              onClick={() => setIndex((prev) => prev + 1)}
              disabled={loading}
            >
              Continuar
            </Button>
          )}
        </Box>
      </Box>
    </Dialog>
  );
};

export default CompanyEcosystemModal;
