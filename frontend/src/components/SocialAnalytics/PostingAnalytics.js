import React, { useMemo } from "react";
import moment from "moment";
import { Typography } from "@material-ui/core";
import {
  Bar,
  BarChart,
  CartesianGrid,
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
  formatNumber,
  formatPercent,
  useAnalyticsStyles,
} from "./shared";

// Análise das PUBLICAÇÕES: como o conteúdo publicado pelas contas da empresa
// se comportou no período — alcance, engajamento, melhor horário, frequência
// e evolução de seguidores.

const ENGAGEMENT_KEYS = ["likes", "comments", "shares", "saves"];

const sumEngagement = (metrics = {}) =>
  ENGAGEMENT_KEYS.reduce((acc, key) => acc + (Number(metrics[key]) || 0), 0);

// Os slots do melhor horário vêm em UTC com 0 = segunda-feira. Convertendo
// para o fuso do navegador o dia pode mudar junto com a hora — por isso a
// conversão passa por uma data real, e não por uma subtração de horas.
const toLocalSlot = (dayOfWeek, hourUtc) => {
  const reference = moment.utc().startOf("isoWeek").add(dayOfWeek, "days");
  reference.hour(hourUtc).minute(0).second(0);
  const local = reference.local();
  return { day: local.isoWeekday() - 1, hour: local.hour() };
};

const heatColor = (ratio) => {
  if (ratio <= 0) return "rgba(134,150,160,0.14)";
  const alpha = 0.18 + ratio * 0.82;
  return `rgba(0, 168, 132, ${alpha.toFixed(2)})`;
};

const PostingAnalytics = ({ loading, data }) => {
  const classes = useAnalyticsStyles();

  const summary = data?.summary || {};
  const totals = summary.totais || {};

  const dailySeries = useMemo(() => {
    const rows = data?.dailyMetrics?.data?.dailyData || [];
    return rows.map((row) => ({
      date: row.date,
      label: moment(row.date).format("DD/MM"),
      engajamento: sumEngagement(row.metrics),
      alcance: Number(row.metrics?.reach) || 0,
      impressoes: Number(row.metrics?.impressions) || 0,
      publicacoes: Number(row.postCount) || 0,
    }));
  }, [data]);

  const platformSeries = useMemo(() => {
    const rows = data?.dailyMetrics?.data?.platformBreakdown || [];
    return rows
      .map((row) => ({
        platform: row.platform,
        label: getPlatformInfo(row.platform).label,
        color: getPlatformInfo(row.platform).color,
        alcance: Number(row.reach) || 0,
        impressoes: Number(row.impressions) || 0,
        engajamento: sumEngagement(row),
        publicacoes: Number(row.postCount) || 0,
      }))
      .sort((a, b) => b.engajamento - a.engajamento);
  }, [data]);

  // Grade 7 dias x 24 horas no fuso local, normalizada pelo melhor slot.
  const heatmap = useMemo(() => {
    const slots = data?.bestTime?.data?.slots || [];
    if (!slots.length) return null;

    const grid = Array.from({ length: 7 }, () => Array(24).fill(0));
    let max = 0;

    slots.forEach((slot) => {
      const { day, hour } = toLocalSlot(
        Number(slot.day_of_week) || 0,
        Number(slot.hour) || 0
      );
      const value = Number(slot.avg_engagement) || 0;
      grid[day][hour] += value;
      if (grid[day][hour] > max) max = grid[day][hour];
    });

    const best = slots
      .map((slot) => ({
        ...toLocalSlot(Number(slot.day_of_week) || 0, Number(slot.hour) || 0),
        value: Number(slot.avg_engagement) || 0,
        posts: Number(slot.post_count) || 0,
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 3);

    return { grid, max, best };
  }, [data]);

  const followerSeries = useMemo(() => {
    const stats = data?.followers?.data?.stats || {};
    const accounts = data?.followers?.data?.accounts || [];
    const entries = Object.entries(stats).slice(0, 4);
    if (!entries.length) return null;

    const byDate = new Map();
    const lines = [];

    entries.forEach(([accountId, points], index) => {
      const account = accounts.find(
        (item) => String(item._id || item.id) === String(accountId)
      );
      const platform = String(account?.platform || "").toLowerCase();
      const info = getPlatformInfo(platform);
      const key = `serie${index}`;
      lines.push({
        key,
        name: account?.username || account?.name || info.label,
        color: info.color,
      });

      (points || []).forEach((point) => {
        const label = moment(point.date).format("DD/MM");
        const row = byDate.get(point.date) || { date: point.date, label };
        row[key] = Number(point.followers) || 0;
        byDate.set(point.date, row);
      });
    });

    const rows = Array.from(byDate.values()).sort((a, b) =>
      String(a.date).localeCompare(String(b.date))
    );

    return rows.length ? { rows, lines } : null;
  }, [data]);

  const topPosts = useMemo(() => {
    const posts = data?.posts?.data?.posts || [];
    return [...posts]
      .sort((a, b) => sumEngagement(b?.analytics) - sumEngagement(a?.analytics))
      .slice(0, 6);
  }, [data]);

  const frequency = data?.frequency?.data?.frequency || [];

  const totalFollowers = useMemo(() => {
    const accounts = data?.followers?.data?.accounts || [];
    const total = accounts.reduce(
      (acc, account) => acc + (Number(account.followerCount) || 0),
      0
    );
    return total || null;
  }, [data]);

  return (
    <>
      <div className={classes.kpiGrid}>
        <KpiCard
          label="Publicações"
          value={loading ? "—" : formatNumber(summary.totalPublicacoes || 0)}
          hint={summary.periodo}
        />
        <KpiCard
          label="Alcance"
          value={loading ? "—" : formatNumber(totals.alcance || 0)}
          hint="Contas únicas alcançadas"
        />
        <KpiCard
          label="Impressões"
          value={loading ? "—" : formatNumber(totals.impressoes || 0)}
          hint="Total de exibições"
        />
        <KpiCard
          label="Engajamento"
          value={loading ? "—" : formatNumber(summary.engajamentoTotal || 0)}
          hint="Curtidas + comentários + compart. + salvos"
        />
        <KpiCard
          label="Taxa de engajamento"
          value={
            loading
              ? "—"
              : summary.taxaEngajamentoPercentual === null ||
                summary.taxaEngajamentoPercentual === undefined
              ? "—"
              : formatPercent(summary.taxaEngajamentoPercentual)
          }
          hint="Interações sobre exibições"
        />
        <KpiCard
          label="Seguidores"
          value={loading ? "—" : totalFollowers ? formatNumber(totalFollowers) : "—"}
          hint="Somando as contas conectadas"
        />
      </div>

      <div className={classes.gridWide}>
        <AnalyticsCard
          title="Engajamento ao longo do tempo"
          subtitle="Interações, alcance e impressões por dia"
        >
          {loading || !dailySeries.length ? (
            <BlockState
              loading={loading}
              block={data?.dailyMetrics}
              emptyText="Ainda não há métricas diárias para este período."
            />
          ) : (
            <div style={{ width: "100%", height: 280 }}>
              <ResponsiveContainer>
                <LineChart data={dailySeries}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} minTickGap={18} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={formatCompact} />
                  <RechartsTooltip content={<ChartTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line
                    type="monotone"
                    dataKey="engajamento"
                    name="Engajamento"
                    stroke="#00a884"
                    strokeWidth={2.4}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="alcance"
                    name="Alcance"
                    stroke="#0a66c2"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="impressoes"
                    name="Impressões"
                    stroke="#f5a623"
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
          title="Desempenho por rede"
          subtitle="Engajamento e alcance em cada plataforma"
        >
          {loading || !platformSeries.length ? (
            <BlockState
              loading={loading}
              block={data?.dailyMetrics}
              emptyText="Nenhuma publicação com métricas no período."
            />
          ) : (
            <div style={{ width: "100%", height: 260 }}>
              <ResponsiveContainer>
                <BarChart data={platformSeries}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={formatCompact} />
                  <RechartsTooltip content={<ChartTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar
                    dataKey="engajamento"
                    name="Engajamento"
                    fill="#00a884"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="alcance"
                    name="Alcance"
                    fill="#0a66c2"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </AnalyticsCard>

        <AnalyticsCard
          title="Evolução de seguidores"
          subtitle="Seguidores por conta conectada"
          highlight={totalFollowers ? formatCompact(totalFollowers) : null}
        >
          {loading || !followerSeries ? (
            <BlockState
              loading={loading}
              block={data?.followers}
              emptyText="Ainda não há histórico de seguidores para estas contas."
            />
          ) : (
            <div style={{ width: "100%", height: 260 }}>
              <ResponsiveContainer>
                <LineChart data={followerSeries.rows}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} minTickGap={18} />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    tickFormatter={formatCompact}
                    domain={["auto", "auto"]}
                  />
                  <RechartsTooltip content={<ChartTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  {followerSeries.lines.map((line) => (
                    <Line
                      key={line.key}
                      type="monotone"
                      dataKey={line.key}
                      name={line.name}
                      stroke={line.color}
                      strokeWidth={2.2}
                      dot={false}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </AnalyticsCard>
      </div>

      <div className={classes.gridWide}>
        <AnalyticsCard
          title="Melhor horário para publicar"
          subtitle="Engajamento médio por dia e hora, no seu fuso horário"
          highlight={
            heatmap?.best?.length
              ? `${DAY_LABELS[heatmap.best[0].day]} ${String(
                  heatmap.best[0].hour
                ).padStart(2, "0")}h`
              : null
          }
        >
          {loading || !heatmap ? (
            <BlockState
              loading={loading}
              block={data?.bestTime}
              emptyText="Publique por algumas semanas para o sistema descobrir seus melhores horários."
            />
          ) : (
            <>
              <div className={classes.tableScroll}>
                <div style={{ minWidth: 520 }}>
                  {DAY_LABELS.map((day, dayIndex) => (
                    <div key={day} className={classes.heatmap} style={{ marginBottom: 2 }}>
                      <span className={classes.heatLabel}>{day}</span>
                      {heatmap.grid[dayIndex].map((value, hour) => (
                        <div
                          key={`${day}-${hour}`}
                          className={classes.heatCell}
                          style={{
                            background: heatColor(heatmap.max ? value / heatmap.max : 0),
                          }}
                          title={`${day} ${String(hour).padStart(2, "0")}h — engajamento médio ${formatNumber(
                            Math.round(value)
                          )}`}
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
              <div className={classes.legendRow}>
                Melhores horários:
                {heatmap.best.map((slot) => (
                  <strong key={`${slot.day}-${slot.hour}`}>
                    {DAY_LABELS[slot.day]} {String(slot.hour).padStart(2, "0")}h
                  </strong>
                ))}
              </div>
            </>
          )}
        </AnalyticsCard>
      </div>

      <div className={classes.grid}>
        <AnalyticsCard
          title="Publicações com melhor desempenho"
          subtitle="Ordenadas por total de interações"
        >
          {loading || !topPosts.length ? (
            <BlockState
              loading={loading}
              block={data?.posts}
              emptyText="Nenhuma publicação com métricas no período."
            />
          ) : (
            <div className={classes.tableScroll}>
              <table className={classes.table}>
                <thead>
                  <tr>
                    <th className={classes.th}>Publicação</th>
                    <th className={classes.th} style={{ textAlign: "right" }}>
                      Alcance
                    </th>
                    <th className={classes.th} style={{ textAlign: "right" }}>
                      Curtidas
                    </th>
                    <th className={classes.th} style={{ textAlign: "right" }}>
                      Coment.
                    </th>
                    <th className={classes.th} style={{ textAlign: "right" }}>
                      Interações
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {topPosts.map((post) => {
                    const info = getPlatformInfo(post.platform);
                    return (
                      <tr key={post._id || post.latePostId}>
                        <td className={classes.td}>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                            }}
                          >
                            {post.thumbnailUrl ? (
                              <img
                                src={post.thumbnailUrl}
                                alt=""
                                style={{
                                  width: 34,
                                  height: 34,
                                  borderRadius: 7,
                                  objectFit: "cover",
                                  flexShrink: 0,
                                }}
                              />
                            ) : (
                              <span
                                style={{
                                  width: 34,
                                  height: 34,
                                  borderRadius: 7,
                                  background: info.gradient,
                                  flexShrink: 0,
                                }}
                              />
                            )}
                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                  maxWidth: 240,
                                }}
                                title={post.content || ""}
                              >
                                {post.content || "(publicação apenas com mídia)"}
                              </div>
                              <div style={{ fontSize: 11.5, opacity: 0.65 }}>
                                {info.label}
                                {post.publishedAt
                                  ? ` · ${moment(post.publishedAt).format("DD/MM/YYYY")}`
                                  : ""}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className={classes.tdNum}>
                          {formatNumber(post?.analytics?.reach || 0)}
                        </td>
                        <td className={classes.tdNum}>
                          {formatNumber(post?.analytics?.likes || 0)}
                        </td>
                        <td className={classes.tdNum}>
                          {formatNumber(post?.analytics?.comments || 0)}
                        </td>
                        <td className={classes.tdNum}>
                          <strong>{formatNumber(sumEngagement(post?.analytics))}</strong>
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
          title="Frequência x engajamento"
          subtitle="Quantas publicações por semana rendem mais em cada rede"
        >
          {loading || !frequency.length ? (
            <BlockState
              loading={loading}
              block={data?.frequency}
              emptyText="Ainda não há semanas suficientes para comparar frequências."
            />
          ) : (
            <div className={classes.tableScroll}>
              <table className={classes.table}>
                <thead>
                  <tr>
                    <th className={classes.th}>Rede</th>
                    <th className={classes.th} style={{ textAlign: "right" }}>
                      Posts/semana
                    </th>
                    <th className={classes.th} style={{ textAlign: "right" }}>
                      Engaj. médio
                    </th>
                    <th className={classes.th} style={{ textAlign: "right" }}>
                      Taxa
                    </th>
                    <th className={classes.th} style={{ textAlign: "right" }}>
                      Semanas
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {frequency.map((row, index) => (
                    <tr key={`${row.platform}-${row.posts_per_week}-${index}`}>
                      <td className={classes.td}>
                        {getPlatformInfo(row.platform).label}
                      </td>
                      <td className={classes.tdNum}>{formatNumber(row.posts_per_week)}</td>
                      <td className={classes.tdNum}>
                        {formatNumber(Math.round(Number(row.avg_engagement) || 0))}
                      </td>
                      <td className={classes.tdNum}>
                        {formatPercent(row.avg_engagement_rate)}
                      </td>
                      <td className={classes.tdNum}>{formatNumber(row.weeks_count)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AnalyticsCard>
      </div>

      {!loading && data?.posts?.data?.hasAnalyticsAccess === false ? (
        <Typography className={classes.cardSubtitle} style={{ marginBottom: 12 }}>
          Algumas métricas avançadas dependem do pacote de análise do provedor de
          canais e podem aparecer vazias.
        </Typography>
      ) : null}
    </>
  );
};

export default PostingAnalytics;
