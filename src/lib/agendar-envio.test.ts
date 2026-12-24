import { afterEach, beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { agendarEnvio } from "./agendar-envio";

describe("envio do quadro ao sair do app", () => {
  let doc: EventTarget & { visibilityState: string };
  let win: EventTarget;
  let envios = 0;
  const enviar = () => void envios++;
  const esconder = () => {
    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
  };

  beforeEach(() => {
    envios = 0;
    doc = Object.assign(new EventTarget(), { visibilityState: "visible" });
    win = new EventTarget();
    Object.assign(globalThis, { document: doc, window: win });
    mock.timers.enable({ apis: ["setTimeout"] });
  });
  afterEach(() => {
    mock.timers.reset();
    Reflect.deleteProperty(globalThis, "document");
    Reflect.deleteProperty(globalThis, "window");
  });

  test("com o app aberto, espera antes de enviar", () => {
    agendarEnvio(enviar, 1200);
    mock.timers.tick(1199);
    assert.equal(envios, 0);
    mock.timers.tick(1);
    assert.equal(envios, 1);
  });

  test("fechar o app envia na hora, e uma vez só", () => {
    agendarEnvio(enviar, 1200);
    esconder();
    assert.equal(envios, 1);
    win.dispatchEvent(new Event("pagehide"));
    mock.timers.tick(5000);
    assert.equal(envios, 1);
  });

  test("fechar a página de vez também envia", () => {
    agendarEnvio(enviar, 1200);
    win.dispatchEvent(new Event("pagehide"));
    assert.equal(envios, 1);
  });

  test("mudança feita com o app já escondido não espera", () => {
    esconder();
    agendarEnvio(enviar, 1200);
    mock.timers.tick(0);
    assert.equal(envios, 1);
  });

  test("voltar pro app não adianta o envio", () => {
    agendarEnvio(enviar, 1200);
    doc.dispatchEvent(new Event("visibilitychange"));
    assert.equal(envios, 0);
  });

  test("cancelado não envia mais, nem ao fechar", () => {
    agendarEnvio(enviar, 1200)();
    esconder();
    win.dispatchEvent(new Event("pagehide"));
    mock.timers.tick(5000);
    assert.equal(envios, 0);
  });
});
