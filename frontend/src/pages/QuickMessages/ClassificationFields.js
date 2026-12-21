import React from "react";
import { TextField, MenuItem, Box } from "@material-ui/core";

export const LOOSE = "loose";
export const classificationPayload = (value) => ({
  groupId: value.groupId === LOOSE ? null : Number(value.groupId),
  stageId: value.groupId === LOOSE ? null : Number(value.stageId),
});
export const validClassification = (value) =>
  value.groupId === LOOSE || (Boolean(value.groupId) && Boolean(value.stageId));
export default function ClassificationFields({
  groups,
  stages,
  value,
  onChange,
  excludeGroup,
  excludeStage,
  disabled,
}) {
  return (
    <Box style={{ display: "grid", gap: 16 }}>
      <TextField
        select
        fullWidth
        variant="outlined"
        size="small"
        id="quick-reply-destination-funnel"
        label="Funil"
        value={value.groupId}
        disabled={disabled}
        onChange={(e) => onChange({ groupId: e.target.value, stageId: "" })}
      >
        <MenuItem value="" disabled>
          Selecione um destino
        </MenuItem>
        <MenuItem value={LOOSE}>Respostas avulsas</MenuItem>
        {groups
          .filter((g) => g.id !== excludeGroup)
          .map((g) => (
            <MenuItem value={g.id} key={g.id}>
              {g.name}
            </MenuItem>
          ))}
      </TextField>
      {value.groupId && value.groupId !== LOOSE && (
        <TextField
          select
          fullWidth
          variant="outlined"
          size="small"
          id="quick-reply-destination-stage"
          label="Etapa"
          value={value.stageId}
          disabled={disabled}
          onChange={(e) => onChange({ ...value, stageId: e.target.value })}
        >
          <MenuItem value="" disabled>
            Selecione uma etapa
          </MenuItem>
          {stages
            .filter(
              (s) =>
                String(s.groupId) === String(value.groupId) &&
                s.id !== excludeStage
            )
            .map((s) => (
              <MenuItem key={s.id} value={s.id}>
                {s.name}
              </MenuItem>
            ))}
        </TextField>
      )}
    </Box>
  );
}
