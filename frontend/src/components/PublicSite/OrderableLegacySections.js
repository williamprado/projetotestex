import React from "react";
import { IconButton, Typography } from "@material-ui/core";
import DragIndicatorIcon from "@material-ui/icons/DragIndicator";
import ArrowUpwardIcon from "@material-ui/icons/ArrowUpward";
import ArrowDownwardIcon from "@material-ui/icons/ArrowDownward";
import { DragDropContext, Draggable, Droppable } from "react-beautiful-dnd";
import { legacySectionLabels, normalizedLegacyOrder, moveLegacySection } from "./legacySectionOrder";

export default function OrderableLegacySections({ order, onChange, disabled, children }) {
  const items = React.Children.toArray(children);
  const ids = normalizedLegacyOrder(order).filter(id => items.some(item => item.props["data-section-id"] === id));
  const move = (from, to) => {
    if (!disabled && from !== to) onChange(moveLegacySection(ids, from, to));
  };
  return <div>
    <Typography variant="body2" color="textSecondary" style={{ marginBottom: 12 }}>
      Arraste os pontos ou use as setas para organizar as seções. Salve para aplicar à página. Marca, topo e rodapé permanecem fixos.
    </Typography>
    <DragDropContext onDragEnd={({ source, destination }) => { if (destination) move(source.index, destination.index); }}>
      <Droppable droppableId="legacy-page-sections">
        {provided => <div ref={provided.innerRef} {...provided.droppableProps}>
          {ids.map((id, index) => <Draggable key={id} draggableId={`landing-section:${id}`} index={index} isDragDisabled={disabled}>
            {drag => <div ref={drag.innerRef} {...drag.draggableProps} style={{ ...drag.draggableProps.style, display: "flex", gap: 8, alignItems: "flex-start", marginBottom: 16 }} data-testid={`section-order-${id}`}>
              <span {...drag.dragHandleProps} aria-label={`Arrastar ${legacySectionLabels[id]}`} style={{ display: "inline-flex", padding: "14px 0", color: "#64748b", cursor: disabled ? "default" : "grab", flexShrink: 0 }}><DragIndicatorIcon fontSize="small" /></span>
              <div style={{ flex: 1, minWidth: 0 }}>{items.find(item => item.props["data-section-id"] === id)}</div>
              <div style={{ display: "flex", flexDirection: "column", flexShrink: 0 }}>
                <IconButton size="small" disabled={disabled || index === 0} aria-label={`Mover ${legacySectionLabels[id]} para cima`} onClick={() => move(index, index - 1)}><ArrowUpwardIcon fontSize="small" /></IconButton>
                <IconButton size="small" disabled={disabled || index === ids.length - 1} aria-label={`Mover ${legacySectionLabels[id]} para baixo`} onClick={() => move(index, index + 1)}><ArrowDownwardIcon fontSize="small" /></IconButton>
              </div>
            </div>}
          </Draggable>)}
          {provided.placeholder}
        </div>}
      </Droppable>
    </DragDropContext>
  </div>;
}
