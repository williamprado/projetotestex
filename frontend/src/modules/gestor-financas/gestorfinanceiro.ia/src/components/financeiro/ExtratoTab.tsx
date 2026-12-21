import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import type { Transacao } from "@/hooks/useTransacoes";
import { isCurrentMonth } from "@/lib/timezone";

// Aba "Extrato" do núcleo Financeiro: todas as movimentações (entradas e
// saídas) em ordem cronológica com saldo acumulado, como um extrato
// bancário. O saldo acumulado considera TODO o histórico, mesmo quando a
// lista está filtrada pelo mês atual.

interface Props {
  transacoes: Transacao[];
  loading?: boolean;
  timezone: string;
  monthLabel: string;
}

const formatBRL = (value: number) =>
  (value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const formatDate = (value: string) => {
  if (!value) return "";
  const [y, m, d] = String(value).split("T")[0].split("-");
  return `${d}/${m}/${y}`;
};

export const ExtratoTab = ({ transacoes, loading, timezone, monthLabel }: Props) => {
  const [scope, setScope] = useState<"mes" | "todos">("mes");

  const linhas = useMemo(() => {
    const ordenadas = [...transacoes].sort((a, b) => {
      const byDate = String(a.data).localeCompare(String(b.data));
      if (byDate !== 0) return byDate;
      return String(a.created_at || "").localeCompare(String(b.created_at || ""));
    });
    let saldo = 0;
    const comSaldo = ordenadas.map((t) => {
      const valor = Number(t.valor || 0);
      saldo += t.tipo === "receita" ? valor : -valor;
      return { ...t, saldoAcumulado: saldo };
    });
    const filtradas = scope === "mes" ? comSaldo.filter((t) => isCurrentMonth(t.data, timezone)) : comSaldo;
    return filtradas.reverse();
  }, [transacoes, scope, timezone]);

  const entradas = linhas.filter((t) => t.tipo === "receita").reduce((acc, t) => acc + Number(t.valor || 0), 0);
  const saidas = linhas.filter((t) => t.tipo === "despesa").reduce((acc, t) => acc + Number(t.valor || 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg md:text-xl font-bold text-gray-900">
            Extrato {scope === "mes" ? `de ${monthLabel}` : "de todo o período"}
          </h2>
          <p className="text-sm text-gray-600">
            Entradas <span className="text-green-700 font-semibold">{formatBRL(entradas)}</span> · Saídas{" "}
            <span className="text-red-600 font-semibold">{formatBRL(saidas)}</span> · Resultado{" "}
            <span className={`font-semibold ${entradas - saidas >= 0 ? "text-blue-700" : "text-orange-600"}`}>
              {formatBRL(entradas - saidas)}
            </span>
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-gray-200 overflow-hidden">
          <button
            type="button"
            className={`px-3 py-1.5 text-sm ${scope === "mes" ? "bg-wa-green text-white" : "bg-white text-gray-700"}`}
            onClick={() => setScope("mes")}
          >
            Mês atual
          </button>
          <button
            type="button"
            className={`px-3 py-1.5 text-sm ${scope === "todos" ? "bg-wa-green text-white" : "bg-white text-gray-700"}`}
            onClick={() => setScope("todos")}
          >
            Todo o período
          </button>
        </div>
      </div>

      <Card className="overflow-x-auto">
        {loading ? (
          <div className="p-6 text-sm text-gray-500 text-center">Carregando...</div>
        ) : linhas.length === 0 ? (
          <div className="p-8 text-sm text-gray-500 text-center">Nenhuma movimentação {scope === "mes" ? "neste mês" : "registrada"}.</div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-gray-600 text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-3">Data</th>
                <th className="text-left px-4 py-3">Descrição</th>
                <th className="text-left px-4 py-3">Categoria</th>
                <th className="text-left px-4 py-3">Tipo</th>
                <th className="text-right px-4 py-3">Valor</th>
                <th className="text-right px-4 py-3">Saldo</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((t) => (
                <tr key={`${t.tipo}-${t.id}`} className="border-t border-gray-100 hover:bg-gray-50">
                  <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{formatDate(t.data)}</td>
                  <td className="px-4 py-3 font-medium text-gray-900">{t.descricao}</td>
                  <td className="px-4 py-3 text-gray-600">{t.categorias?.nome || "Sem categoria"}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                        t.tipo === "receita" ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"
                      }`}
                    >
                      {t.tipo === "receita" ? "Entrada" : "Saída"}
                    </span>
                  </td>
                  <td className={`px-4 py-3 text-right font-semibold ${t.tipo === "receita" ? "text-green-700" : "text-red-600"}`}>
                    {t.tipo === "receita" ? "+ " : "- "}
                    {formatBRL(Number(t.valor || 0))}
                  </td>
                  <td className={`px-4 py-3 text-right font-bold ${t.saldoAcumulado >= 0 ? "text-gray-900" : "text-orange-600"}`}>
                    {formatBRL(t.saldoAcumulado)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
};

export default ExtratoTab;
