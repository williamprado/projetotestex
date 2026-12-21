import { phoneNumberMatches as numberMatches } from "../helpers/phoneNumberMatch";

// O Copiloto recusava o número do próprio dono e nunca respondia. A lista
// guardava 55 77 9 8827-2902 e o WhatsApp entregava 55 77 8827-2902: o nono
// dígito entra depois do DDD, e a comparação por final de número não alcança
// diferença no meio. Este teste fixa os pares que precisam casar.
describe("autorização de número do Copiloto por canal", () => {
  it("casa o mesmo celular com e sem o nono dígito", () => {
    // Caso real do relato: salvo com 9, recebido sem 9.
    expect(numberMatches("5577988272902", "557788272902")).toBe(true);
    expect(numberMatches("557788272902", "5577988272902")).toBe(true);
  });

  it("casa com e sem código do país", () => {
    expect(numberMatches("77988272902", "5577988272902")).toBe(true);
    expect(numberMatches("5577988272902", "77988272902")).toBe(true);
    expect(numberMatches("7788272902", "5577988272902")).toBe(true);
  });

  it("aceita o número escrito com máscara", () => {
    expect(numberMatches("+55 (77) 98827-2902", "557788272902")).toBe(true);
  });

  it("não casa números diferentes", () => {
    expect(numberMatches("5577988272902", "5511988272902")).toBe(false);
    expect(numberMatches("5577988272902", "5577988272903")).toBe(false);
    expect(numberMatches("5577988272902", "")).toBe(false);
    expect(numberMatches("", "557788272902")).toBe(false);
  });

  it("não confunde DDDs diferentes que terminam igual", () => {
    // 11 e 77 com o mesmo final: a comparação por sufixo antiga deixava passar.
    expect(numberMatches("5511988272902", "5577988272902")).toBe(false);
  });
});
