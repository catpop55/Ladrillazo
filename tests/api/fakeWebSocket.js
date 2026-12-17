// WebSocket falso para los tests: registra lo enviado y permite simular el servidor.
export class FakeWebSocket {
  static instances = [];

  constructor(url) {
    this.url = url;
    this.readyState = 0; // CONNECTING
    this.sent = [];
    this.closeCalled = false;
    FakeWebSocket.instances.push(this);
  }

  send(data) {
    this.sent.push(JSON.parse(data));
  }

  /** Como en un navegador, close() no dispara onclose al momento: lo hace fireClose(). */
  close() {
    this.closeCalled = true;
    this.readyState = 2; // CLOSING
  }

  // ---- control desde el test ----
  open() {
    this.readyState = 1;
    this.onopen?.();
  }

  receive(frame) {
    this.onmessage?.({ data: typeof frame === 'string' ? frame : JSON.stringify(frame) });
  }

  fireClose() {
    this.readyState = 3;
    this.onclose?.({});
  }

  lastSent() {
    return this.sent.at(-1);
  }

  static last() {
    return FakeWebSocket.instances.at(-1);
  }
}
