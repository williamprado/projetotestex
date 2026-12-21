import React, { useMemo } from "react";
import moment from "moment";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";

import { getPlatformInfo } from "../../utils/socialPlatforms";
import {
  AnalyticsCard,
  BlockState,
  ChartTooltip,
  DAY_LABELS,
  KpiCard,
  formatCompact,
  formatDuration,
  formatNumber,
  useAnalyticsStyles,
} from "./shared";

// Análise do INBOX: o atendimento nas redes sociais — quanto chega, quanto
// sai, quanto tempo o cliente espera pela primeira resposta e em que horários
// a demanda aparece.

// Origem da mensagem conforme o hub classifica a conversa.
const SOURCE_LABELS = {
  human: "Atendente",
  workflow: "Automação",
  sequence: "Sequência",
  broadcast: "Disparo",
  comment_automation: "Automação de comentário",
  api: "API",
  contact: "Cliente",
  platform: "Plataforma",
};

// Faixas do tempo de resposta: verde é resposta rápida, vermelho é cliente
// esperando. As cores acompanham as faixas do gráfico de barras.
const BUCKET_COLORS = [
  "#00a884",
  "#4caf50",
  "#9ccc65",
  "#f5a623",
  "#fb8c00",
  "#ef5350",
  "#d32f2f",
];

const InboxAnalytics = ({ loading, data }) => {
  const classes = useAnalyticsStyles();

  const summary = data?.summary || {};
  const resumo = summary.resumo || {};
  const tempo = summary.tempoResposta || {};

  const timeseries = useMemo(() => {
    const rows = data?.volume?.data?.timeseries || [];
    return rows.map((row) => ({
      label: moment(row.date).format("DD/MM"),
      recebidas: Number(row.received) || 0,
      enviadas: Number(row.sent) || 0,
      lidas: Number(row.read) || 0,
    }));
  }, [data]);

  const byPlatform = useMemo(() => {
    const rows = data?.volume?.data?.byPlatform || [];
    return rows
      .map((row) => ({
        label: getPlatformInfo(row.platform).label,
        recebidas: Number(row.received) || 0,
        enviadas: Number(row.sent) || 0,
      }))
      .sort(
        (a, b) => b.recebidas + b.enviadas - (a.recebidas + a.enviadas)
      );
  }, [data]);

  const histogram = useMemo(() => {
    const rows = data?.responseTime?.data?.histogram || [];
    const total = rows.reduce((acc, row) => acc + (Number(row.count) || 0), 0);
    return rows.map((row, index) => ({
      label: row.bucket,
      quantidade: Number(row.count) || 0,
      percentual: total
        ? Math.round(((Number(row.count) || 0) / total) * 100)
        : 0,
      color: BUCKET_COLORS[index] || "#8696a0",
    }));
  }, [data]);

  const heatmap = useMemo(() => {
    const buckets = data?.heatmap?.data?.buckets || [];
    if (!buckets.length) return null;

    const grid = Array.from({ length: 7 }, () => Array(24).fill(0));
    let max = 0;

    buckets.forEach((bucket) => {
      // dow vem 1=segunda .. 7=domingo; o índice da grade começa em 0=segunda
      const day = Math.min(6, Math.max(0, (Number(bucket.dow) || 1) - 1));
      const hour = Math.min(23, Math.max(0, Number(bucket.hour) || 0));
      const value = Number(bucket.received) || 0;
      grid[day][hour] += value;
      if (grid[day][hour] > max) max = grid[day][hour];
    });

    return { grid, max };
  }, [data]);

  const topAccounts = data?.topAccounts?.data?.accounts || [];
  const sources = data?.sourceBreakdown?.data?.sources || [];

  const semResposta = Math.max(
    0,
    Number(resumo.conversas || 0) - Number(tempo.amostra || 0)
  );

  return (
    <>
      <div className={classes.kpiGrid}>
        <KpiCard
          label="Recebidas"
          value={loading ? "—" : formatNumber(resumo.recebidas || 0)}
          hint="Mensagens dos clientes"
        />
        <KpiCard
          label="Enviadas"
          value={loading ? "—" : formatNumber(resumo.enviadas || 0)}
          hint="Respostas da sua equipe"
        />
        <KpiCard
          label="Lidas"
          value={loading ? "—" : formatNumber(resumo.lidas || 0)}
          hint="Confirmações de leitura"
        />
        <KpiCard
          label="Falhas"
          value={loading ? "—" : formatNumber(resumo.falhas || 0)}
          hint="Mensagens não entregues"
        />
        <KpiCard
          label="Conversas"
          value={loading ? "—" : formatNumber(resumo.conversas || 0)}
          hint={
            semResposta
              ? `${formatNumber(semResposta)} ainda sem resposta`
              : "Todas com resposta"
          }
        />
        <KpiCard
          label="Tempo de resposta"
          value={loading ? "—" : formatDuration(tempo.medianaSegundos)}
          hint="Mediana até a primeira resposta"
        />
      </div>

      <div className={classes.gridWide}>
        <AnalyticsCard
          title="Mensagens ao longo do tempo"
          subtitle="Recebidas, enviadas e lidas por dia"
        >
          {loading || !timeseries.length ? (
            <BlockState
              loading={loading}
              block={data?.volume}
              emptyText="Nenhuma mensagem registrada neste período."
            />
          ) : (
            <div style={{ width: "100%", height: 280 }}>
              <ResponsiveContainer>
                <LineChart data={timeseries}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} minTickGap={18} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={formatCompact} />
                  <RechartsTooltip content={<ChartTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line
                    type="monotone"
                    dataKey="recebidas"
                    name="Recebidas"
                    stroke="#0a66c2"
                    strokeWidth={2.4}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="enviadas"
                    name="Enviadas"
                    stroke="#00a884"
                    strokeWidth={2.4}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="lidas"
                    name="Lidas"
                    stroke="#7e57c2"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </AnalyticsCard>
      </div>

      <div className={classes.grid}>
        <AnalyticsCard
          title="Mensagens por canal"
          subtitle="Volume recebido e enviado em cada rede"
        >
          {loading || !byPlatform.length ? (
            <BlockState
              loading={loading}
              block={data?.volume}
              emptyText="Nenhum canal com movimento neste período."
            />
          ) : (
            <div style={{ width: "100%", height: 260 }}>
              <ResponsiveContainer>
                <BarChart data={byPlatform}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={formatCompact} />
                  <RechartsTooltip content={<ChartTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar
                    dataKey="recebidas"
                    name="Recebidas"
                    stackId="volume"
                    fill="#0a66c2"
                    radius={[0, 0, 0, 0]}
                  />
                  <Bar
                    dataKey="enviadas"
                    name="Enviadas"
                    stackId="volume"
                    fill="#00a884"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </AnalyticsCard>

        <AnalyticsCard
          title="Tempo até a primeira resposta"
          subtitle={
            tempo.amostra
              ? `${formatNumber(tempo.amostra)} conversa(s) respondida(s)`
              : "Quanto o cliente espera pela primeira resposta"
          }
          highlight={loading ? null : formatDuration(tempo.medianaSegundos)}
        >
          {loading || !histogram.length ? (
            <BlockState
              loading={loading}
              block={data?.responseTime}
              emptyText="Ainda não há respostas suficientes para medir o tempo."
            />
          ) : (
            <>
              <div style={{ width: "100%", height: 230 }}>
                <ResponsiveContainer>
                  <BarChart data={histogram}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={formatCompact} />
                    <RechartsTooltip content={<ChartTooltip />} />
                    <Bar dataKey="quantidade" name="Conversas" radius={[6, 6, 0, 0]}>
                      {histogram.map((row) => (
                        <Cell key={row.label} fill={row.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className={classes.legendRow}>
                <span>
                  Média {formatDuration(tempo.medioSegundos)} · 90% em até{" "}
                  {formatDuration(tempo.p90Segundos)}
                </span>
              </div>
            </>
          )}
        </AnalyticsCard>
      </div>

      <div className={classes.gridWide}>
        <AnalyticsCard
          title="Horários de maior demanda"
          subtitle="Mensagens recebidas por dia da semana e hora"
        >
          {loading || !heatmap ? (
            <BlockState
              loading={loading}
              block={data?.heatmap}
              emptyText="Sem volume suficiente para desenhar o mapa de horários."
            />
          ) : (
            <div className={classes.tableScroll}>
              <div style={{ minWidth: 520 }}>
                {DAY_LABELS.map((day, dayIndex) => (
                  <div
                    key={day}
                    className={classes.heatmap}
                    style={{ marginBottom: 2 }}
                  >
                    <span className={classes.heatLabel}>{day}</span>
                    {heatmap.grid[dayIndex].map((value, hour) => (
                      <div
                        key={`${day}-${hour}`}
                        className={classes.heatCell}
                        style={{
                          background: value
                            ? `rgba(10, 102, 194, ${(
                                0.18 +
                                (heatmap.max ? value / heatmap.max : 0) * 0.82
                              ).toFixed(2)})`
                            : "rgba(134,150,160,0.14)",
                        }}
                        title={`${day} ${String(hour).padStart(
                          2,
                          "0"
                        )}h — ${formatNumber(value)} mensagem(ns)`}
                      />
                    ))}
                  </div>
                ))}
                <div className={classes.heatAxis}>
                  <span />
                  {Array.from({ length: 24 }, (_, hour) => (
                    <span key={hour} style={{ textAlign: "center" }}>
                      {hour % 3 === 0 ? hour : ""}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}
        </AnalyticsCard>
      </div>

      <div className={classes.grid}>
        <AnalyticsCard
          title="Contas mais movimentadas"
          subtitle="Volume e tempo de resposta por conta conectada"
        >
          {loading || !topAccounts.length ? (
            <BlockState
              loading={loading}
              block={data?.topAccounts}
              emptyText="Nenhuma conta com mensagens neste período."
            />
          ) : (
            <div className={classes.tableScroll}>
              <table className={classes.table}>
                <thead>
                  <tr>
                    <th className={classes.th}>Conta</th>
                    <th className={classes.th} style={{ textAlign: "right" }}>
                      Recebidas
                    </th>
                    <th className={classes.th} style={{ textAlign: "right" }}>
                      Enviadas
                    </th>
                    <th className={classes.th} style={{ textAlign: "right" }}>
                      Conversas
                    </th>
                    <th className={classes.th} style={{ textAlign: "right" }}>
                      Resposta
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {topAccounts.map((account) => {
                    const info = getPlatformInfo(account.platform);
                    return (
                      <tr key={account.accountId}>
                        <td className={classes.td}>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                            }}
                          >
                            <span
                              style={{
                                width: 10,
                                height: 10,
                                borderRadius: "50%",
                                background: info.color,
                                flexShrink: 0,
                              }}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                  maxWidth: 200,
                                }}
                              >
                                {account.username ||
                                  account.displayName ||
                                  info.label}
                              </div>
                              <div style={{ fontSize: 11.5, opacity: 0.65 }}>
                                {info.label}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className={classes.tdNum}>
                          {formatNumber(account.received)}
                        </td>
                        <td className={classes.tdNum}>
                          {formatNumber(account.sent)}
                        </td>
                        <td className={classes.tdNum}>
                          {formatNumber(account.conversations)}
                        </td>
                        <td className={classes.tdNum}>
                          {account.repliedCount
                            ? formatDuration(account.medianResponseSeconds)
                            : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </AnalyticsCard>

        <AnalyticsCard
          title="Origem das mensagens"
          subtitle="O que veio de atendente, automação e disparo"
        >
          {loading || !sources.length ? (
            <BlockState
              loading={loading}
              block={data?.sourceBreakdown}
              emptyText="Sem classificação de origem neste período."
            />
          ) : (
            <div className={classes.tableScroll}>
              <table className={classes.table}>
                <thead>
                  <tr>
                    <th className={classes.th}>Origem</th>
                    <th className={classes.th} style={{ textAlign: "right" }}>
                      Recebidas
                    </th>
                    <th className={classes.th} style={{ textAlign: "right" }}>
                      Enviadas
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sources.map((row) => (
                    <tr key={row.source}>
                      <td className={classes.td}>
                        {SOURCE_LABELS[row.source] || row.source || "—"}
                      </td>
                      <td className={classes.tdNum}>
                        {formatNumber(row.received)}
                      </td>
                      <td className={classes.tdNum}>{formatNumber(row.sent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AnalyticsCard>
      </div>
    </>
  );
};

export default InboxAnalytics;
