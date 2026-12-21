// AudioWorklet de captura: emite os frames Float32 do microfone para a thread
// principal, que converte para PCM Int16 LE e envia pelo DataChannel da WaCalls.
class CaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel && channel.length) {
      this.port.postMessage(channel.slice(0));
    }
    return true;
  }
}

registerProcessor("capture-processor", CaptureProcessor);
