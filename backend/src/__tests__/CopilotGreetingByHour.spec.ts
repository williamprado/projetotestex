import {
  periodOfDay,
  greetingFor,
  currentHourIn,
  SUPPORTED_LANGUAGES
} from "../services/AiCopilotService/AiCopilotIdentityService";

// A saudação por horário erra em silêncio: ninguém abre um chamado porque o
// assistente disse "boa noite" às seis da tarde. Estes testes travam as faixas
// e, principalmente, o fuso — o contêiner roda em UTC, então usar a hora local
// do servidor daria a saudação errada para o Brasil inteiro.

describe("saudação do Copiloto por horário", () => {
  it("separa as quatro faixas do dia", () => {
    expect(periodOfDay(0)).toBe("madrugada");
    expect(periodOfDay(4)).toBe("madrugada");
    expect(periodOfDay(5)).toBe("manha");
    expect(periodOfDay(11)).toBe("manha");
    expect(periodOfDay(12)).toBe("tarde");
    expect(periodOfDay(17)).toBe("tarde");
    expect(periodOfDay(18)).toBe("noite");
    expect(periodOfDay(23)).toBe("noite");
  });

  it("trata madrugada como faixa própria, não como noite", () => {
    // "Boa noite" às três da manhã soa como despedida, não como abertura.
    expect(periodOfDay(3)).not.toBe(periodOfDay(22));
  });

  it("lê a hora no fuso informado, não no do servidor", () => {
    const saoPaulo = currentHourIn("America/Sao_Paulo");
    const toquio = currentHourIn("Asia/Tokyo");

    expect(Number.isInteger(saoPaulo)).toBe(true);
    expect(saoPaulo).toBeGreaterThanOrEqual(0);
    expect(saoPaulo).toBeLessThanOrEqual(23);
    // Doze horas de diferença entre os dois fusos: se a função ignorasse o
    // parâmetro, os dois valores seriam iguais.
    expect(saoPaulo).not.toBe(toquio);
  });

  it("cai no fuso padrão quando recebe um fuso inválido", () => {
    const hour = currentHourIn("Fuso/Inexistente");
    expect(Number.isInteger(hour)).toBe(true);
    expect(hour).toBeGreaterThanOrEqual(0);
    expect(hour).toBeLessThanOrEqual(23);
  });

  it("devolve a saudação no idioma configurado", () => {
    const pt = greetingFor("pt-BR", "America/Sao_Paulo");
    const en = greetingFor("en-US", "America/Sao_Paulo");
    const es = greetingFor("es-ES", "America/Sao_Paulo");

    expect(typeof pt).toBe("string");
    expect(pt.length).toBeGreaterThan(0);
    expect(["bom dia", "boa tarde", "boa noite", "boa madrugada"]).toContain(pt);
    expect(pt).not.toBe(en);
    expect(es).not.toBe(en);
  });

  it("todo idioma oferecido tem saudação própria", () => {
    // Oferecer um idioma sem tradução entrega "bom dia" para quem escolheu
    // outro idioma, e o erro não aparece em lugar nenhum. Este teste é o que
    // impede a lista de crescer na frente das traduções.
    const emPortugues = greetingFor("pt-BR", "America/Sao_Paulo");

    const semTraducao = SUPPORTED_LANGUAGES.filter(
      item =>
        item.code !== "pt-BR" &&
        greetingFor(item.code, "America/Sao_Paulo") === emPortugues
    );

    expect(semTraducao.map(item => item.code)).toEqual([]);
  });

  it("oferece os três idiomas contratados", () => {
    expect(SUPPORTED_LANGUAGES.map(item => item.code)).toEqual([
      "pt-BR",
      "en-US",
      "es-ES"
    ]);
  });

  it("usa o idioma padrão quando o configurado não tem tradução", () => {
    const desconhecido = greetingFor("xx-XX", "America/Sao_Paulo");
    const padrao = greetingFor("pt-BR", "America/Sao_Paulo");
    expect(desconhecido).toBe(padrao);
  });
});
