import React from "react";
import {
  Box,
  Paper,
  Typography,
  IconButton,
  Button,
  Chip,
  Tooltip,
} from "@material-ui/core";
import Add from "@material-ui/icons/Add";
import Edit from "@material-ui/icons/Edit";
import DeleteOutline from "@material-ui/icons/DeleteOutline";
import ArrowBack from "@material-ui/icons/ArrowBack";
import ArrowForward from "@material-ui/icons/ArrowForward";
import MoreVert from "@material-ui/icons/MoreVert";
import AttachFile from "@material-ui/icons/AttachFile";
import DragIndicator from "@material-ui/icons/DragIndicator";
import { DragDropContext, Droppable, Draggable } from "react-beautiful-dnd";

export default function FunnelBoard({
  columns,
  replies,
  classes,
  disabled,
  onDragEnd,
  onCreate,
  onEditStage,
  onDeleteStage,
  onOrderStage,
  onMenu,
  busy,
}) {
  return (
    <DragDropContext onDragEnd={onDragEnd}>
      <Box
        className={classes.boardWrapper}
        aria-label="Quadro de respostas rápidas"
      >
        <Droppable
          droppableId="stage-board"
          direction="horizontal"
          type="STAGE"
        >
          {(provided) => (
            <div
              className={classes.board}
              ref={provided.innerRef}
              {...provided.droppableProps}
            >
              {columns.map((column, index) => {
                const cards = replies
                  .filter((r) =>
                    column.virtual ? !r.groupId : r.stageId === column.id
                  )
                  .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
                return (
                  <Draggable
                    key={column.id}
                    draggableId={`stage-${column.id}`}
                    index={index}
                    isDragDisabled={disabled || busy || column.virtual}
                  >
                    {(stageProvided) => (
                      <div
                        className={classes.columnShell}
                        ref={stageProvided.innerRef}
                        {...stageProvided.draggableProps}
                      >
                        <Paper className={classes.column} elevation={0}>
                          <div className={classes.columnHeader}>
                            <div className={classes.columnHeaderTop}>
                              {!column.virtual && (
                                <span
                                  {...stageProvided.dragHandleProps}
                                  className={classes.dragHandle}
                                >
                                  <DragIndicator />
                                </span>
                              )}
                              <Typography
                                component="h2"
                                variant="subtitle1"
                                className={classes.columnTitleWrap}
                              >
                                {column.name}
                              </Typography>
                              <Chip
                                label={cards.length}
                                size="small"
                                className={classes.countChip}
                              />
                            </div>
                            <Typography variant="caption" color="textSecondary">
                              {column.description ||
                                "Modelos de respostas para esta etapa."}
                            </Typography>
                            <Box
                              display="flex"
                              alignItems="center"
                              flexWrap="wrap"
                            >
                              <Button
                                size="small"
                                startIcon={<Add />}
                                disabled={busy}
                                onClick={() => onCreate(column)}
                              >
                                Resposta
                              </Button>
                              {!column.virtual && (
                                <>
                                  <Tooltip title="Editar etapa">
                                    <span>
                                      <IconButton
                                        size="small"
                                        aria-label={`Editar ${column.name}`}
                                        disabled={busy}
                                        onClick={() => onEditStage(column)}
                                      >
                                        <Edit fontSize="small" />
                                      </IconButton>
                                    </span>
                                  </Tooltip>
                                  <Tooltip title="Excluir etapa e escolher destino">
                                    <span>
                                      <IconButton
                                        size="small"
                                        aria-label={`Excluir ${column.name}`}
                                        disabled={busy}
                                        onClick={() => onDeleteStage(column)}
                                      >
                                        <DeleteOutline fontSize="small" />
                                      </IconButton>
                                    </span>
                                  </Tooltip>
                                  <Tooltip title="Etapa anterior">
                                    <span>
                                      <IconButton
                                        size="small"
                                        aria-label={`Mover ${column.name} para esquerda`}
                                        disabled={
                                          busy || disabled || index === 0
                                        }
                                        onClick={() =>
                                          onOrderStage(index, index - 1)
                                        }
                                      >
                                        <ArrowBack fontSize="small" />
                                      </IconButton>
                                    </span>
                                  </Tooltip>
                                  <Tooltip title="Próxima etapa">
                                    <span>
                                      <IconButton
                                        size="small"
                                        aria-label={`Mover ${column.name} para direita`}
                                        disabled={
                                          busy ||
                                          disabled ||
                                          index === columns.length - 1
                                        }
                                        onClick={() =>
                                          onOrderStage(index, index + 1)
                                        }
                                      >
                                        <ArrowForward fontSize="small" />
                                      </IconButton>
                                    </span>
                                  </Tooltip>
                                </>
                              )}
                            </Box>
                          </div>
                          <Droppable
                            droppableId={String(column.id)}
                            type="REPLY"
                            isDropDisabled={disabled || busy}
                          >
                            {(replyProvided) => (
                              <div
                                className={classes.columnBody}
                                ref={replyProvided.innerRef}
                                {...replyProvided.droppableProps}
                              >
                                {!cards.length && (
                                  <div className={classes.emptyColumn}>
                                    Nenhuma resposta nesta área. Adicione um
                                    modelo ou mova uma resposta para cá.
                                  </div>
                                )}
                                {cards.map((reply, i) => (
                                  <Draggable
                                    key={reply.id}
                                    draggableId={`reply-${reply.id}`}
                                    index={i}
                                    isDragDisabled={disabled || busy}
                                  >
                                    {(drag) => (
                                      <div
                                        ref={drag.innerRef}
                                        {...drag.draggableProps}
                                        {...drag.dragHandleProps}
                                      >
                                        <Paper
                                          className={classes.card}
                                          elevation={0}
                                        >
                                          <div className={classes.cardTop}>
                                            <Chip
                                              label={`/${reply.shortcut}`}
                                              size="small"
                                              className={classes.shortcutChip}
                                            />
                                            <Box flex={1} />
                                            <IconButton
                                              size="small"
                                              aria-label={`Ações da resposta /${reply.shortcut}`}
                                              disabled={busy}
                                              onClick={(e) => onMenu(e, reply)}
                                            >
                                              <MoreVert fontSize="small" />
                                            </IconButton>
                                          </div>
                                          <Typography
                                            className={classes.cardMessage}
                                          >
                                            {reply.message ||
                                              "Resposta com mídia, sem texto."}
                                          </Typography>
                                          <Box mt={1}>
                                            {reply.mediaUrl ? (
                                              <Chip
                                                size="small"
                                                icon={<AttachFile />}
                                                label={
                                                  reply.mediaName ||
                                                  "Mídia vinculada"
                                                }
                                                className={
                                                  classes.cardMediaChip
                                                }
                                              />
                                            ) : (
                                              <Typography
                                                variant="caption"
                                                color="textSecondary"
                                              >
                                                {reply.interactiveType &&
                                                reply.interactiveType !== "text"
                                                  ? "Mensagem interativa"
                                                  : "Texto"}
                                              </Typography>
                                            )}
                                          </Box>
                                        </Paper>
                                      </div>
                                    )}
                                  </Draggable>
                                ))}
                                {replyProvided.placeholder}
                              </div>
                            )}
                          </Droppable>
                        </Paper>
                      </div>
                    )}
                  </Draggable>
                );
              })}
              {provided.placeholder}
            </div>
          )}
        </Droppable>
      </Box>
    </DragDropContext>
  );
}
