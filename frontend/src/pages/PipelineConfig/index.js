import React, { useState, useEffect, useCallback } from "react";
import {
    makeStyles,
    Typography,
    Box,
    Paper,
    Button,
    IconButton,
    Dialog,
    TextField,
    Grid,
    Card,
    CardContent,
    Tooltip,
    DialogTitle,
    DialogContent,
    DialogActions,
    CircularProgress,
    Chip,
    Menu,
    MenuItem,
    Select,
    FormControl,
    InputLabel,
} from "@material-ui/core";
import {
    Add as AddIcon,
    Edit as EditIcon,
    Delete as DeleteIcon,
    DragIndicator as DragIcon,
    Settings as SettingsIcon,
    Timer as TimerIcon,
    Code as CodeIcon,
    Timeline as TimelineIcon
} from "@material-ui/icons";
import api from "../../services/api";
import { toast } from "react-toastify";
import { useHistory } from "react-router-dom";
import { DragDropContext, Droppable, Draggable } from "react-beautiful-dnd";
import ConfirmationModal from "../../components/ConfirmationModal";
import PipelineStageFormModal from "../../components/PipelineStageFormModal";
import ContextPageHeader from "../../components/ContextPageHeader";

const LEAD_STATUS_LABELS = {
    novo: "Novo",
    contactado: "Contactado",
    qualificado: "Qualificado",
    reuniao_agendada: "Reunião Agendada",
    nao_qualificado: "Não Qualificado",
    convertido: "Convertido",
    perdido: "Perdido",
};

const useStyles = makeStyles((theme) => ({
    container: {
        padding: theme.spacing(4),
        backgroundColor: "#f8fafc",
        minHeight: "100vh"
    },
    header: {
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: theme.spacing(4)
    },
    pipelineCard: {
        borderRadius: 16,
        border: "1px solid #e2e8f0",
        boxShadow: "0 4px 6px -1px rgba(0,0,0,0.1)",
        "&:hover": {
            transform: "translateY(-4px)",
            transition: "all 0.3s ease"
        }
    },
    stageItem: {
        display: "flex",
        alignItems: "center",
        padding: theme.spacing(2),
        backgroundColor: "#fff",
        borderRadius: 12,
        marginBottom: theme.spacing(1),
        border: "1px solid #e2e8f0",
        gap: theme.spacing(2)
    },
    colorDot: {
        width: 16,
        height: 16,
        borderRadius: "50%",
    }
}));

const PipelineConfig = () => {
    const classes = useStyles();
    const history = useHistory();
    const [pipelines, setPipelines] = useState([]);
    const [selectedPipeline, setSelectedPipeline] = useState(null);
    const [loading, setLoading] = useState(true);
    const [modalOpen, setModalOpen] = useState(false);
    const [pipelineModalOpen, setPipelineModalOpen] = useState(false);
    const [newPipelineName, setNewPipelineName] = useState("");
    const [isEditingPipeline, setIsEditingPipeline] = useState(false);
    const [pipelineMenuAnchorEl, setPipelineMenuAnchorEl] = useState(null);
    const [menuPipeline, setMenuPipeline] = useState(null);
    const [editingStage, setEditingStage] = useState(null);
    const [stageConfirmModalOpen, setStageConfirmModalOpen] = useState(false);
    const [stageToDelete, setStageToDelete] = useState(null);
    const [moveStageDialogOpen, setMoveStageDialogOpen] = useState(false);
    const [stageDeleteCounts, setStageDeleteCounts] = useState({ opportunities: 0, leads: 0 });
    const [targetStageId, setTargetStageId] = useState("");


    useEffect(() => {
        fetchPipelines();
    }, []);

    const fetchPipelines = async () => {
        try {
            const { data } = await api.get("/pipelines");
            setPipelines(data);
        } catch (err) {
            toast.error("Erro ao carregar pipelines");
        } finally {
            setLoading(false);
        }
    };

    const handleOnDragEnd = async (result) => {
        if (!result.destination) return;

        const items = Array.from(selectedPipeline.stages);
        const [reorderedItem] = items.splice(result.source.index, 1);
        items.splice(result.destination.index, 0, reorderedItem);

        // Update sequence locally
        const updatedStages = items.map((stage, index) => ({ ...stage, order: index }));
        setSelectedPipeline({ ...selectedPipeline, stages: updatedStages });

        // Save to DB
        try {
            await api.put(`/pipelines/${selectedPipeline.id}/stages/sort`, {
                stages: updatedStages.map(s => ({ id: s.id, order: s.order }))
            });
            toast.success("Ordem atualizada");
        } catch (err) {
            toast.error("Erro ao salvar ordem");
        }
    };

    // Após salvar pelo modal compartilhado: recarrega a listagem e mantém o
    // funil selecionado atualizado, para a etapa aparecer na hora.
    const handleStageSaved = async () => {
        fetchPipelines();
        if (selectedPipeline) {
            const { data } = await api.get("/pipelines");
            const currentUpdated = data.find(p => p.id === selectedPipeline.id);
            if (currentUpdated) {
                setSelectedPipeline(currentUpdated);
            }
        }
    };

    const handleMigrateLegacy = async () => {
        try {
            await api.post("/migrate-kanban");
            toast.success("Migração concluída com sucesso!");
            fetchPipelines();
        } catch (err) {
            toast.error("Erro ao migrar dados.");
        }
    };

    const handleOpenPipelineMenu = (e, pipe) => {
        e.stopPropagation();
        setPipelineMenuAnchorEl(e.currentTarget);
        setMenuPipeline(pipe);
    };

    const handleClosePipelineMenu = () => {
        setPipelineMenuAnchorEl(null);
        // menuPipeline is intentionally kept so handleSavePipeline can use its id for PUT
    };

    const handleEditPipelineAction = () => {
        setNewPipelineName(menuPipeline.name);
        setIsEditingPipeline(true);
        setPipelineModalOpen(true);
        handleClosePipelineMenu();
    };

    const [confirmModalOpen, setConfirmModalOpen] = useState(false);
    const [pipelineToDelete, setPipelineToDelete] = useState(null);

    const handleDeletePipelineAction = () => {
        setPipelineToDelete(menuPipeline);
        setConfirmModalOpen(true);
        handleClosePipelineMenu();
    };

    const handleConfirmDeletePipeline = async () => {
        try {
            await api.delete(`/pipelines/${pipelineToDelete.id}`);
            toast.success("Funil excluído com sucesso!");
            fetchPipelines();
        } catch (err) {
            toast.error(err.response?.data?.error || "Erro ao excluir funil.");
        } finally {
            setConfirmModalOpen(false);
            setPipelineToDelete(null);
        }
    };

    const handleDeleteStageAction = (stage) => {
        setStageToDelete(stage);
        setStageConfirmModalOpen(true);
    };

    const refreshStagesAfterDelete = (deletedStageId) => {
        const updatedStages = selectedPipeline.stages.filter(s => s.id !== deletedStageId);
        const reorderedStages = updatedStages.map((stage, index) => ({ ...stage, order: index }));
        setSelectedPipeline({ ...selectedPipeline, stages: reorderedStages });
        setPipelines(pipelines.map(p => p.id === selectedPipeline.id ? { ...p, stages: reorderedStages } : p));
    };

    const handleConfirmDeleteStage = async () => {
        if (!stageToDelete) return;
        try {
            await api.delete(`/pipelines/stages/${stageToDelete.id}`);
            toast.success("Etapa excluída com sucesso!");
            refreshStagesAfterDelete(stageToDelete.id);
            setStageConfirmModalOpen(false);
            setStageToDelete(null);
        } catch (err) {
            const data = err.response?.data;

            // Estágio já não existe → atualizar tela
            if (err.response?.status === 404) {
                toast.info("Esta etapa já não existe. A tela foi atualizada.");
                setStageConfirmModalOpen(false);
                setStageToDelete(null);
                fetchPipelines();
                return;
            }

            // Há contatos vinculados → abrir fluxo de mover para outro estágio
            if (data?.requiresTargetStage) {
                setStageDeleteCounts(data.counts || { opportunities: 0, leads: 0 });
                setTargetStageId("");
                setStageConfirmModalOpen(false);
                setMoveStageDialogOpen(true);
                return;
            }

            toast.error(data?.error || "Erro ao excluir etapa.");
            setStageConfirmModalOpen(false);
            setStageToDelete(null);
        }
    };

    const handleCloseMoveStageDialog = () => {
        setMoveStageDialogOpen(false);
        setStageToDelete(null);
        setTargetStageId("");
    };

    const handleConfirmMoveAndDelete = async () => {
        if (!stageToDelete) return;
        if (!targetStageId) {
            toast.warning("Escolha uma etapa de destino.");
            return;
        }
        try {
            await api.delete(`/pipelines/stages/${stageToDelete.id}`, {
                data: { targetStageId }
            });
            toast.success("Etapa excluída e registros movidos com sucesso.");
            refreshStagesAfterDelete(stageToDelete.id);
            handleCloseMoveStageDialog();
        } catch (err) {
            const data = err.response?.data;
            if (err.response?.status === 404) {
                toast.info("Esta etapa já não existe. A tela foi atualizada.");
                handleCloseMoveStageDialog();
                fetchPipelines();
                return;
            }
            toast.error(data?.error || "Erro ao mover e excluir etapa.");
        }
    };

    const handleOpenCreatePipeline = () => {
        setNewPipelineName("");
        setIsEditingPipeline(false);
        setMenuPipeline(null);
        setPipelineModalOpen(true);
    };

    const handleSavePipeline = async () => {
        if (!newPipelineName.trim()) {
            return toast.error("Por favor, digite um nome para o funil.");
        }
        try {
            if (isEditingPipeline && menuPipeline) {
                await api.put(`/pipelines/${menuPipeline.id}`, { name: newPipelineName });
                toast.success("Funil atualizado com sucesso!");
                setPipelines(pipelines.map(p => p.id === menuPipeline.id ? { ...p, name: newPipelineName } : p));
                if (selectedPipeline && selectedPipeline.id === menuPipeline.id) {
                    setSelectedPipeline({ ...selectedPipeline, name: newPipelineName });
                }
            } else {
                await api.post("/pipelines", { name: newPipelineName });
                toast.success("Funil criado com sucesso!");
                fetchPipelines();
            }
            setPipelineModalOpen(false);
            setNewPipelineName("");
            setIsEditingPipeline(false);
            setMenuPipeline(null);
        } catch (err) {
            toast.error("Erro ao salvar funil.");
        }
    };

    if (loading) return <Box display="flex" justifyContent="center" mt={10}><CircularProgress /></Box>;

    return (
        <Box className={classes.container}>
            <ContextPageHeader
                title="Configuração de Funil"
                subtitle="Estruture pipelines, etapas e regras do CRM"
                fallbackTo="/kanban"
            />

            {!selectedPipeline && (
                <Box display="flex" justifyContent="space-between" alignItems="center" mb={3}>
                    <Box display="flex" gap={1}>
                        <Tooltip title="Webhooks CRM">
                            <Button
                                variant="outlined"
                                size="small"
                                startIcon={<CodeIcon style={{ fontSize: 15 }} />}
                                onClick={() => history.push({ pathname: "/crm-webhooks", state: { from: history.location.pathname } })}
                                style={{ borderRadius: 12 }}
                            >
                                Webhooks
                            </Button>
                        </Tooltip>
                    </Box>
                    <Button
                        variant="contained"
                        color="primary"
                        startIcon={<AddIcon />}
                        onClick={handleOpenCreatePipeline}
                        style={{ borderRadius: 12 }}
                    >
                        Novo Funil
                    </Button>
                </Box>
            )}

            {!selectedPipeline ? (
                <Grid container spacing={4}>
                    {pipelines.length > 0 ? pipelines.map(pipe => (
                        <Grid item xs={12} md={4} key={pipe.id}>
                            <Card className={classes.pipelineCard} onClick={() => setSelectedPipeline(pipe)} style={{ cursor: "pointer" }}>
                                <CardContent>
                                    <Box display="flex" justifyContent="space-between" alignItems="center">
                                        <Typography variant="h6" style={{ fontWeight: 700 }}>
                                            {pipe.name}
                                            <Typography component="span" variant="caption" color="textSecondary" style={{ marginLeft: 8, fontWeight: 500 }}>
                                                | ID: {pipe.id}
                                            </Typography>
                                        </Typography>
                                        <IconButton size="small" onClick={(e) => handleOpenPipelineMenu(e, pipe)}>
                                            <SettingsIcon color="action" />
                                        </IconButton>
                                    </Box>
                                    <Typography variant="body2" color="textSecondary" style={{ marginTop: 8 }}>{pipe.stages?.length || 0} etapas configuradas</Typography>
                                    {pipe.isDefault && <Chip label="Padrão" size="small" color="primary" style={{ marginTop: 12 }} />}
                                </CardContent>
                            </Card>
                        </Grid>
                    )) : (
                        <Grid item xs={12}>
                            <Paper style={{ padding: 40, textAlign: "center", borderRadius: 16 }}>
                                <Typography variant="h6">Nenhum funil encontrado.</Typography>
                                <Typography color="textSecondary" style={{ marginTop: 8 }}>Você ainda não possui funis configurados. Clique em "Novo Funil" para criar seu primeiro funil.</Typography>
                            </Paper>
                        </Grid>
                    )}
                </Grid>
            ) : (
                <Box>
                    <Box mb={4} display="flex" alignItems="center" gap={2}>
                        <Button onClick={() => setSelectedPipeline(null)}>← Voltar para listagem</Button>
                        <Typography variant="h5" style={{ fontWeight: 800 }}>
                            Configurando Etapas: {selectedPipeline.name}
                            <Typography component="span" variant="h6" color="textSecondary" style={{ marginLeft: 8, fontWeight: 500 }}>
                                | ID: {selectedPipeline.id}
                            </Typography>
                        </Typography>
                    </Box>

                    <Paper style={{ padding: 24, borderRadius: 16 }}>
                        <Box mb={3} display="flex" justifyContent="space-between">
                            <Typography variant="h6">Sequência do Funil</Typography>
                            <Button variant="outlined" startIcon={<AddIcon />} onClick={() => { 
                                setEditingStage(null);
                                setModalOpen(true);
                            }}>Adicionar Etapa</Button>
                        </Box>

                        <DragDropContext onDragEnd={handleOnDragEnd}>
                            <Droppable droppableId="stages">
                                {(provided) => (
                                    <div {...provided.droppableProps} ref={provided.innerRef}>
                                        {selectedPipeline.stages.map((stage, index) => (
                                            <Draggable key={stage.id} draggableId={stage.id.toString()} index={index}>
                                                {(provided) => (
                                                    <div className={classes.stageItem} ref={provided.innerRef} {...provided.draggableProps}>
                                                        <div {...provided.dragHandleProps}><DragIcon color="action" /></div>
                                                        <div className={classes.colorDot} style={{ backgroundColor: stage.color || "#ccc" }} />
                                                        <Box flex={1}>
                                                            <Box display="flex" alignItems="center" gap={1}>
                                                                <Typography style={{ fontWeight: 700 }}>{stage.name}</Typography>
                                                                <Typography variant="caption" color="textSecondary" style={{ fontSize: "0.8rem" }}>
                                                                    | ID: {stage.id}
                                                                </Typography>
                                                            </Box>
                                                            <Box display="flex" gap={2} mt={0.5} flexWrap="wrap" alignItems="center">
                                                                <Typography variant="caption" color="textSecondary">
                                                                    <TimerIcon style={{ fontSize: 12, verticalAlign: "middle", marginRight: 4 }} />
                                                                    SLA: {stage.slaDays || 2} dias
                                                                </Typography>
                                                                <Typography variant="caption" color="textSecondary">
                                                                    Probabilidade: {stage.probability}%
                                                                </Typography>
                                                                {stage.linkedStatus && (
                                                                    <Chip
                                                                        size="small"
                                                                        label={`→ ${LEAD_STATUS_LABELS[stage.linkedStatus] || stage.linkedStatus}`}
                                                                        style={{ height: 16, fontSize: "0.65rem", backgroundColor: "#e3f2fd", color: "#1565c0" }}
                                                                    />
                                                                )}
                                                            </Box>
                                                        </Box>
                                                        <Box>
                                                            <IconButton size="small" onClick={() => { 
                                                                setEditingStage(stage); 
                                                                setModalOpen(true); 
                                                            }}><EditIcon /></IconButton>
                                                            <IconButton size="small" color="secondary" onClick={() => handleDeleteStageAction(stage)}><DeleteIcon /></IconButton>
                                                        </Box>
                                                    </div>
                                                )}
                                            </Draggable>
                                        ))}
                                        {provided.placeholder}
                                    </div>
                                )}
                            </Droppable>
                        </DragDropContext>
                    </Paper>
                </Box>
            )}

            <Menu
                anchorEl={pipelineMenuAnchorEl}
                keepMounted
                open={Boolean(pipelineMenuAnchorEl)}
                onClose={handleClosePipelineMenu}
                PaperProps={{ style: { borderRadius: 12 } }}
            >
                <MenuItem onClick={() => { handleClosePipelineMenu(); setSelectedPipeline(menuPipeline); }}>
                    Configurar etapas
                </MenuItem>
                <MenuItem onClick={handleEditPipelineAction}>
                    Editar nome do funil
                </MenuItem>
                <MenuItem onClick={handleDeletePipelineAction} style={{ color: "red" }}>
                    Excluir funil
                </MenuItem>
            </Menu>

            <ConfirmationModal
                title={`Excluir Funil ${pipelineToDelete?.name}?`}
                open={confirmModalOpen}
                onClose={() => setConfirmModalOpen(false)}
                onConfirm={handleConfirmDeletePipeline}
            >
                Tem certeza que deseja excluir o funil <b>{pipelineToDelete?.name}</b>?<br /><br />
                <b>Atenção:</b> Você não poderá excluir casos existam oportunidades atualmente neste funil.
            </ConfirmationModal>

            <ConfirmationModal
                title={`Excluir Etapa ${stageToDelete?.name}?`}
                open={stageConfirmModalOpen}
                onClose={() => setStageConfirmModalOpen(false)}
                onConfirm={handleConfirmDeleteStage}
            >
                Tem certeza que deseja excluir a etapa <b>{stageToDelete?.name}</b>? Esta ação não pode ser desfeita.<br /><br />
                <b>Atenção:</b> Se houver oportunidades ou leads vinculados, você poderá escolher para qual etapa movê-los antes da exclusão.
            </ConfirmationModal>

            <Dialog open={moveStageDialogOpen} onClose={handleCloseMoveStageDialog} maxWidth="sm" fullWidth>
                <DialogTitle>Mover registros antes de excluir</DialogTitle>
                <DialogContent dividers>
                    <Typography gutterBottom>
                        A etapa <b>{stageToDelete?.name}</b> possui:
                    </Typography>
                    <ul>
                        <li>{stageDeleteCounts.opportunities} oportunidade(s)</li>
                        <li>{stageDeleteCounts.leads} lead(s)</li>
                    </ul>
                    <Typography gutterBottom>
                        Escolha para qual etapa deseja mover esses registros antes de excluir.
                    </Typography>
                    <FormControl fullWidth variant="outlined" margin="normal">
                        <InputLabel>Etapa de destino</InputLabel>
                        <Select
                            value={targetStageId}
                            onChange={(e) => setTargetStageId(e.target.value)}
                            label="Etapa de destino"
                        >
                            {(selectedPipeline?.stages || [])
                                .filter(s => s.id !== stageToDelete?.id)
                                .map(s => (
                                    <MenuItem key={s.id} value={s.id}>{s.name}</MenuItem>
                                ))}
                        </Select>
                    </FormControl>
                </DialogContent>
                <DialogActions>
                    <Button onClick={handleCloseMoveStageDialog}>Cancelar</Button>
                    <Button
                        color="secondary"
                        variant="contained"
                        onClick={handleConfirmMoveAndDelete}
                        disabled={!targetStageId}
                    >
                        Mover e excluir
                    </Button>
                </DialogActions>
            </Dialog>

            <PipelineStageFormModal
                open={modalOpen}
                onClose={() => setModalOpen(false)}
                stage={editingStage}
                pipelineId={selectedPipeline?.id}
                order={selectedPipeline?.stages?.length || 0}
                onSaved={handleStageSaved}
            />

            <Dialog open={pipelineModalOpen} onClose={() => setPipelineModalOpen(false)} maxWidth="xs" fullWidth>
                <DialogTitle>{isEditingPipeline ? "Editar Nome do Funil" : "Novo Funil"}</DialogTitle>
                <DialogContent>
                    <Box display="flex" flexDirection="column" gap={2} pt={1}>
                        <TextField
                            label="Nome do Funil"
                            fullWidth
                            variant="outlined"
                            value={newPipelineName}
                            onChange={(e) => setNewPipelineName(e.target.value)}
                        />
                    </Box>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setPipelineModalOpen(false)}>Cancelar</Button>
                    <Button color="primary" variant="contained" onClick={handleSavePipeline}>Salvar</Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
};

export default PipelineConfig;
