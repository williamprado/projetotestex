import fs from "fs";
import path from "path";

// Nota interna vazando para o cliente já aconteceu: o tratamento vivia dentro
// do ramo do WhatsApp/Baileys, e os demais canais (Instagram, Facebook,
// WhatsApp oficial, e-mail, HTTP) despachavam sem olhar o campo. O cliente
// recebeu no direct do Instagram uma anotação que era da equipe.
//
// O teste trava a regra estrutural que impede a volta do problema: a nota
// interna é resolvida e encerrada ANTES de qualquer despacho de canal. Assim,
// um canal novo não precisa lembrar de tratar o caso — ele nunca é alcançado.
describe("mensagem privada (nota interna)", () => {
  const controller = fs.readFileSync(
    path.resolve(__dirname, "../controllers/MessageController.ts"),
    "utf8"
  );

  const guardIndex = controller.indexOf('if (isPrivate === "true") {');

  it("é tratada antes de qualquer despacho de canal", () => {
    expect(guardIndex).toBeGreaterThan(-1);

    // Primeiro serviço de envio que aparece depois do ponto onde a nota é
    // tratada. Todos precisam estar DEPOIS da guarda.
    const dispatchers = [
      "SendZernioTextMessageService",
      "SendZernioMediaMessageService",
      "SendWhatsAppMessage",
      "SendWhatsAppMedia",
      "SendTextOfficialService",
      "sendFaceMessage",
      "SendEmailMessageService",
      "sendUniversalMessage"
    ];

    dispatchers.forEach(dispatcher => {
      // Ignora a linha de import, que naturalmente vem antes de tudo.
      const callIndex = controller.indexOf(`await ${dispatcher}(`);
      if (callIndex === -1) return;
      expect(callIndex).toBeGreaterThan(guardIndex);
    });
  });

  it("encerra a requisição sem cair nos ramos de canal", () => {
    const guardBlock = controller.slice(guardIndex, guardIndex + 3500);

    // A guarda responde e sai: sem return, a execução seguiria para o
    // despacho e a nota chegaria ao cliente.
    expect(guardBlock).toContain("return res.send();");

    // E persiste como nota: fromMe, marcada como privada e sem contato
    // vinculado, igual ao que o WhatsApp já fazia.
    expect(guardBlock).toContain("isPrivate: true");
    expect(guardBlock).toContain("fromMe: true");
    expect(guardBlock).toContain("contactId: undefined");
  });

  it("não deixa nenhum ramo de canal condicionado a isPrivate", () => {
    // Depois da guarda, isPrivate nunca é "true". Um ramo de envio que ainda
    // teste o campo indica tratamento duplicado — foi essa duplicidade que
    // deixou o Instagram sem proteção.
    const afterGuard = controller.slice(guardIndex + 3500);
    expect(afterGuard).not.toContain('isPrivate === "true"');
  });
});
