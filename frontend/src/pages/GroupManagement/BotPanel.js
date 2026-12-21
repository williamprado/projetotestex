import React, { useEffect, useState } from "react";
import { Accordion, AccordionDetails, AccordionSummary, Box, Button, Checkbox, FormControlLabel, MenuItem, Paper, TextField, Typography } from "@material-ui/core";
import { toast } from "react-toastify";
import api from "../../services/api";
import { directoryId, normalizeBotGroupIds, botGroupsForConnection, botGroupSelection } from "./botGroups";
const tools = {
  menu: "Menu",
  grupos: "Listar grupos",
  status: "Consultar grupo",
  membros: "Consultar membros",
  nome: "Alterar nome",
  descricao: "Alterar descrição",
  remover: "Remover participante",
  promover: "Promover administrador",
  rebaixar: "Rebaixar administrador",
  abrir: "Abrir grupo",
  fechar: "Fechar grupo",
  link: "Consultar convite",
  marcar: "Mencionar membros",
  historico: "Consultar histórico",
  agendar: "Agendar mensagem"
};
const rules = {
  link: "Links",
  sticker: "Figurinhas",
  audio: "Áudios",
  image: "Imagens",
  video: "Vídeos",
  document: "Documentos",
  contact: "Contatos",
  location: "Localização",
  poll: "Enquetes",
  event: "Eventos",
  product: "Produtos",
  payment: "Pagamentos"
};
const defaults = {
  ai_enabled: false,
  ai_in_groups: false,
  ai_tools: Object.keys(tools),
  capture_trigger: "first_message",
  pipeline_id: null,
  stage_id: null,
  moderation: {
    enabled: false,
    rules: [],
    threshold: 3
  },
  public_menu: true,
  denied_reply: "Você não tem autorização para acessar o menu administrativo."
};
const templates = [{
  keyword: "/menu",
  text: "Bem-vindo! Use /regras para conhecer as regras e /suporte para solicitar orientação. A administração é restrita aos números autorizados."
}, {
  keyword: "/regras",
  text: "Respeite os participantes e as regras de conteúdo configuradas pela administração. Infrações são contabilizadas separadamente por categoria."
}, {
  keyword: "/suporte",
  text: "Solicite orientação a um administrador deste grupo."
}];
const empty = {
  whatsapp_id: "",
  enabled: false,
  allowed_numbers: [],
  group_ids: [],
  allow_changes: false,
  welcome_text: "",
  capture_leads: false,
  replies: templates,
  options: defaults
};
const mergeOptions = value => ({
  ...defaults,
  ...(value || {}),
  moderation: {
    ...defaults.moderation,
    ...(value?.moderation || {})
  }
});
const normalize = data => ({
  ...empty,
  ...data,
  group_ids: normalizeBotGroupIds(data.group_ids || []),
  options: mergeOptions(data.options)
});
const menuProps = {
  PaperProps: {
    style: {
      maxHeight: 320,
      maxWidth: "calc(100vw - 40px)"
    }
  },
  anchorOrigin: {
    vertical: "bottom",
    horizontal: "left"
  },
  getContentAnchorEl: null
};
const Section = ({
  title,
  children,
  expanded
}) => <Accordion defaultExpanded={expanded}><AccordionSummary><Typography variant="subtitle1">{title}</Typography></AccordionSummary><AccordionDetails style={{
    display: "flex",
    flexDirection: "column",
    gap: 16,
    width: "100%",
    boxSizing: "border-box"
  }}>{children}</AccordionDetails></Accordion>;
export default function BotPanel({
  connections,
  groups,
  canEdit
}) {
  // Keep the initial state slots stable for the focused component regression harness.
  const [form, setForm] = useState(empty);
  const [numbers, setNumbers] = useState("");
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [pipelines, setPipelines] = useState([]);
  const [stages, setStages] = useState([]);
  const [crmLoading, setCrmLoading] = useState(false);
  const [crmError, setCrmError] = useState("");
  const [savedBot, setSavedBot] = useState(null);
  const options = mergeOptions(form.options);
  const change = (key, value) => setForm(current => ({
    ...current,
    [key]: value
  }));
  const option = (key, value) => setForm(current => ({
    ...current,
    options: {
      ...mergeOptions(current.options),
      [key]: value
    }
  }));
  const load = async () => {
    setLoading(true);
    setFailed(false);
    try {
      const {
        data
      } = await api.get("/group-management/bot");
      setForm(data ? normalize(data) : empty);
      setSavedBot(data);
      setNumbers((data?.allowed_numbers || []).join("\n"));
    } catch (_) {
      setFailed(true);
      toast.error("Não foi possível carregar a configuração do bot.");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    if (canEdit) load();else setLoading(false);
  }, [canEdit]);
  useEffect(() => {
    if (!canEdit || !form.capture_leads) return;
    let active = true;
    setCrmLoading(true);
    setCrmError("");
    const getCrm = async () => {
      try {
        const {
          data
        } = await api.get("/pipelines");
        if (!active) return;
        setPipelines(Array.isArray(data) ? data : data?.pipelines || []);
        if (options.pipeline_id) {
          const response = await api.get(`/pipelines/${options.pipeline_id}/board`);
          if (active) setStages(response.data?.stages || response.data?.columns || []);
        } else setStages([]);
      } catch (_) {
        if (active) {
          setCrmError("Não foi possível carregar funis e etapas. Tente novamente reabrindo esta aba.");
          setStages([]);
        }
      } finally {
        if (active) setCrmLoading(false);
      }
    };
    getCrm();
    return () => {
      active = false;
    };
  }, [canEdit, form.capture_leads, options.pipeline_id]);
  const save = async () => {
    setBusy(true);
    try {
      if (form.capture_leads && (crmLoading || crmError)) throw new Error("Aguarde o carregamento válido dos funis antes de salvar.");
      if (form.capture_leads && options.pipeline_id && !stages.some(stage => Number(stage.id) === Number(options.stage_id))) throw new Error("Selecione uma etapa válida do funil.");
      const {
        data
      } = await api.put("/group-management/bot", {
        ...form,
        options,
        whatsapp_id: Number(form.whatsapp_id),
        group_ids: botGroupSelection(form.group_ids, groups, form.whatsapp_id),
        allowed_numbers: numbers.split(/[\n,;]+/).map(value => value.trim()).filter(Boolean)
      });
      setForm(normalize(data));
      setSavedBot(data);
      setNumbers(data.allowed_numbers.join("\n"));
      toast.success("Configuração do bot salva.");
    } catch (error) {
      toast.error(error?.response?.data?.error || error.message || "Não foi possível salvar o bot.");
    } finally {
      setBusy(false);
    }
  };
  const disable = async () => {
    setBusy(true);
    try {
      const { data } = await api.post("/group-management/bot/disable", { whatsapp_id: Number(form.whatsapp_id) });
      setSavedBot(data);
      setForm(normalize(data));
      setNumbers((data.allowed_numbers || []).join("\n"));
      toast.success("Bot desativado nesta conexão. Configurações preservadas.");
    } catch (error) {
      toast.error(error?.response?.data?.error || "Não foi possível desativar o bot.");
    } finally { setBusy(false); }
  };
  const toggle = (key, label, checked, onChange, disabled = false) => <FormControlLabel key={key} label={label} control={<Checkbox checked={Boolean(checked)} disabled={busy || disabled} onChange={(_, value) => onChange(value)} />} />;
  if (!canEdit) return <Paper style={{
    padding: 20
  }}>A configuração do bot é restrita aos administradores da empresa.</Paper>;
  if (loading) return <Typography>Carregando configuração...</Typography>;
  if (failed) return <Button onClick={load}>Tentar carregar novamente</Button>;
  const groupOptions = botGroupsForConnection(groups, form.whatsapp_id);
  const shownGroups = groupOptions.filter(group => !search || String(group.subject || "").toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")) || form.group_ids.includes(directoryId(group.groupId)));
  const connection = connections.find(item => Number(item.id) === Number(form.whatsapp_id));
  return <Paper variant="outlined" style={{
    padding: 16,
    minWidth: 0
  }}>
    <Typography variant="h6">Bot e administração</Typography>
    <Typography variant="body2">Configure conexão, permissões, IA e moderação. Somente administradores autorizados podem executar ferramentas administrativas.</Typography>
    <Box style={{
      marginTop: 16
    }}>
      <Section title="Conexão e grupos gerenciados" expanded>
        <TextField select id="group-bot-connection" label="Conexão WhatsApp do bot" value={form.whatsapp_id} disabled={busy} SelectProps={{
          MenuProps: menuProps
        }} onChange={event => {
          setForm(current => ({
            ...current,
            whatsapp_id: event.target.value,
            group_ids: []
          }));
          setSearch("");
        }}>
          {connections.map(item => <MenuItem key={item.id} value={item.id}>{item.name} · {item.status}{item.allowGroup === false ? " · grupos desativados" : ""}</MenuItem>)}
        </TextField>
        {connection?.allowGroup === false && <Typography color="error">Habilite grupos na configuração deste canal antes de ativar o bot.</Typography>}
        <TextField id="group-bot-admin-numbers" label="Números administradores autorizados" multiline minRows={2} value={numbers} disabled={busy} onChange={event => setNumbers(event.target.value)} helperText="Um por linha, com país e DDD. Brasil: inclua 55 (ex.: 5577999999999). Máximo de 20; não use nomes ou IDs LID." />
        <TextField label="Buscar nos grupos desta conexão" value={search} disabled={busy} onChange={event => setSearch(event.target.value)} />
        <TextField select id="group-bot-groups" label="Grupos gerenciados" value={form.group_ids} disabled={busy} SelectProps={{
          multiple: true,
          MenuProps: menuProps,
          renderValue: values => `${values.length} grupo(s) selecionado(s)`
        }} onChange={event => {
          try {
            change("group_ids", normalizeBotGroupIds(event.target.value));
          } catch (error) {
            toast.error(error.message);
          }
        }} helperText="Até 100 grupos da conexão. Pesquise acima; grupos selecionados permanecem na lista. Clique fora ou pressione Esc para fechar.">
          {shownGroups.map(group => <MenuItem style={{
            whiteSpace: "normal",
            overflowWrap: "anywhere",
            maxWidth: 600
          }} key={group.groupId || group.id} value={directoryId(group.groupId) || ""} disabled={directoryId(group.groupId) === null}><Checkbox checked={form.group_ids.includes(directoryId(group.groupId))} tabIndex={-1} />{group.subject} · {directoryId(group.groupId) === null ? "Sincronização necessária" : `ID ${directoryId(group.groupId)}`}</MenuItem>)}
        </TextField>
        {!groupOptions.length && <Typography variant="caption">Sincronize os grupos desta conexão na aba Grupos.</Typography>}
        {toggle("enabled", "Ativar bot nesta conexão", form.enabled, value => change("enabled", value), connection?.allowGroup === false)}
        {toggle("changes", "Permitir alterações administrativas", form.allow_changes, value => change("allow_changes", value))}
        <Typography variant="caption">O número conectado precisa ser administrador para moderar o grupo. Remoção manual exige confirmação; o próprio bot e administradores autorizados são protegidos.</Typography>
      </Section>
      <Section title="Assistente de IA e ferramentas">
        {toggle("ai", "Usar IA configurada pelo Super Admin", options.ai_enabled, value => option("ai_enabled", value))}
        {toggle("aiGroups", "Permitir que administradores chamem a IA dentro do grupo", options.ai_in_groups, value => option("ai_in_groups", value))}
        <Typography variant="body2">A IA reutiliza o provedor global e o controle de consumo da empresa. As ferramentas abaixo delimitam suas ações; permissões do WhatsApp continuam obrigatórias.</Typography>
        <Box display="flex" flexWrap="wrap">{Object.entries(tools).map(([key, label]) => toggle(key, label, options.ai_tools.includes(key), value => option("ai_tools", value ? [...options.ai_tools, key] : options.ai_tools.filter(tool => tool !== key))))}</Box>
        <Typography variant="caption">Recursos de downloads, edição de mídia e provedores externos não são habilitados por esta seleção. Consulte o catálogo de ferramentas suportadas; não são executados comandos arbitrários.</Typography>
      </Section>
      <Section title="Boas-vindas e CRM">
        <TextField select label="Quando processar participante" value={options.capture_trigger} disabled={busy} onChange={event => option("capture_trigger", event.target.value)}><MenuItem value="first_message">Primeira mensagem</MenuItem><MenuItem value="join">Entrada no grupo</MenuItem><MenuItem value="both">Entrada ou primeira mensagem</MenuItem></TextField>
        <TextField id="group-bot-welcome" label="Mensagem de boas-vindas" multiline minRows={2} value={form.welcome_text} disabled={busy} onChange={event => change("welcome_text", event.target.value)} helperText="Opcional. Variáveis: {nome} e {grupo}. Eventos de entrada dependem do recebimento pela conexão ativa; eventos antigos não são reprocessados." />
        {toggle("capture", "Vincular participante ao CRM", form.capture_leads, value => change("capture_leads", value))}
        {form.capture_leads && <>
          <TextField select label="Funil de destino" value={options.pipeline_id || ""} disabled={busy || crmLoading || Boolean(crmError)} onChange={event => setForm(current => ({
            ...current,
            options: {
              ...mergeOptions(current.options),
              pipeline_id: Number(event.target.value) || null,
              stage_id: null
            }
          }))}><MenuItem value="">Somente contato/lead, sem oportunidade</MenuItem>{pipelines.map(pipeline => <MenuItem key={pipeline.id} value={pipeline.id}>{pipeline.name}</MenuItem>)}</TextField>
          {options.pipeline_id && <TextField select label="Etapa de destino" value={options.stage_id || ""} disabled={busy || crmLoading || Boolean(crmError)} onChange={event => option("stage_id", Number(event.target.value) || null)}><MenuItem value="">Selecione a etapa</MenuItem>{stages.map(stage => <MenuItem key={stage.id} value={stage.id}>{stage.name || stage.title}</MenuItem>)}</TextField>}
          {crmLoading && <Typography variant="caption">Carregando funis e etapas...</Typography>}{crmError && <Typography color="error">{crmError}</Typography>}
          <Typography variant="caption">Reutiliza contatos e oportunidades da empresa; não envia marketing privado. A etapa deve pertencer ao funil selecionado.</Typography>
        </>}
      </Section>
      <Section title="Moderação por categoria">
        {toggle("moderate", "Ativar moderação automática", options.moderation.enabled, value => option("moderation", {
          ...options.moderation,
          enabled: value
        }))}
        <Typography variant="body2">Selecione os conteúdos proibidos. Cada participante tem contador separado por grupo e categoria. Na terceira infração da mesma categoria, o bot tenta remover o participante; falhas de permissão não são tratadas como remoção concluída. Categorias especiais dependem de o conector informar o tipo real da mensagem; conteúdo não identificado não gera infração.</Typography>
        <Box display="flex" flexWrap="wrap">{Object.entries(rules).map(([key, label]) => toggle(`rule-${key}`, label, options.moderation.rules.includes(key), value => option("moderation", {
            ...options.moderation,
            rules: value ? [...options.moderation.rules, key] : options.moderation.rules.filter(rule => rule !== key),
            threshold: 3
          })))}</Box>
        <Typography variant="caption">Links, áudio e figurinhas não somam entre si. Administradores e o próprio bot são protegidos. A classificação depende do tipo de evento entregue pelo provedor.</Typography>
      </Section>
      <Section title="Menu público e respostas prontas">
        {toggle("menu", "Disponibilizar menu público", options.public_menu, value => option("public_menu", value))}
        <TextField label="Resposta de acesso negado" multiline value={options.denied_reply} disabled={busy} onChange={event => option("denied_reply", event.target.value)} />
        <Button disabled={busy} onClick={() => change("replies", [...form.replies, ...templates.filter(template => !form.replies.some(reply => reply.keyword.toLowerCase() === template.keyword))].slice(0, 20))}>Adicionar respostas padrão sem substituir as atuais</Button>
        {form.replies.map((reply, index) => <Box key={index} display="flex" flexWrap="wrap" style={{
          gap: 8
        }}><TextField id={`group-bot-keyword-${index}`} label={`Palavra-chave ${index + 1}`} value={reply.keyword} disabled={busy} onChange={event => change("replies", form.replies.map((item, position) => position === index ? {
            ...item,
            keyword: event.target.value
          } : item))} /><TextField id={`group-bot-reply-${index}`} label={`Resposta ${index + 1}`} multiline value={reply.text} disabled={busy} style={{
            flexGrow: 1
          }} onChange={event => change("replies", form.replies.map((item, position) => position === index ? {
            ...item,
            text: event.target.value
          } : item))} /><Button disabled={busy} color="secondary" onClick={() => change("replies", form.replies.filter((_, position) => position !== index))}>Remover resposta</Button></Box>)}
        <Button disabled={busy || form.replies.length >= 20} onClick={() => change("replies", [...form.replies, {
          keyword: "",
          text: ""
        }])}>Adicionar resposta</Button>
      </Section>
      <Paper variant="outlined" style={{
        padding: 12,
        marginTop: 16
      }}><Typography variant="subtitle2">Como administrar</Typography><Typography variant="body2">Envie /grupo pelo privado ao número da conexão usando um número autorizado. Use /grupo grupos para consultar os IDs. Com IA habilitada, solicite o menu e descreva a tarefa. A autorização é validada antes da IA.</Typography></Paper>
      <Button id="group-bot-disable" variant="outlined" color="secondary" style={{ marginTop: 16, marginRight: 12 }} disabled={busy || !savedBot?.enabled || Number(savedBot.whatsapp_id) !== Number(form.whatsapp_id)} onClick={disable}>Desativar bot nesta conexão</Button>
      <Button style={{
        marginTop: 16
      }} variant="contained" color="primary" disabled={busy || form.capture_leads && (crmLoading || Boolean(crmError))} onClick={save}>{busy ? "Salvando..." : "Salvar configuração do bot"}</Button>
    </Box>
  </Paper>;
}
