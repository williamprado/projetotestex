import React from "react";
import { Box, Button, Chip, Table, TableBody, TableCell, TableHead, TableRow } from "@material-ui/core";
import { money } from "./billingView";

export default function PlansManagerList({ records, onSelect }) {
  return <Box overflow="auto"><Table size="small" aria-label="Planos cadastrados">
    <TableHead><TableRow>{["Plano", "Valor", "Recorrência", "Usuários", "Conexões", "Filas", "Visibilidade", "Ações"].map(label => <TableCell key={label}>{label}</TableCell>)}</TableRow></TableHead>
    <TableBody>{records.map(plan => <TableRow key={plan.id} hover>
      <TableCell><strong>{plan.name}</strong>{plan.firstMonthAmount != null && <Box color="text.secondary">Primeiro mês: {money(plan.firstMonthAmount)}</Box>}</TableCell>
      <TableCell>{money(plan.amount)}</TableCell><TableCell>{plan.recurrence || "Mensal"}</TableCell>
      <TableCell>{plan.users ?? 0}</TableCell><TableCell>{plan.connections ?? 0}</TableCell><TableCell>{plan.queues ?? 0}</TableCell>
      <TableCell><Chip size="small" label={plan.isPublic ? "Público" : "Privado"} /></TableCell>
      <TableCell><Button size="small" onClick={() => onSelect(plan)} aria-label={`Editar plano ${plan.name}`}>Editar</Button></TableCell>
    </TableRow>)}</TableBody>
  </Table></Box>;
}
