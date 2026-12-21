const DEFAULT_MAX_MEDIA_BYTES = 10 * 1024 * 1024;

/** Collects an async media stream while enforcing its byte budget in memory. */
const readBoundedMediaStream = async (
  stream: AsyncIterable<Uint8Array>,
  maxBytes = DEFAULT_MAX_MEDIA_BYTES
): Promise<Buffer> => {
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
    throw new RangeError("Limite de mídia inválido.");
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of stream) {
    const buffer = Buffer.from(chunk);
    totalBytes += buffer.length;
    if (totalBytes > maxBytes) {
      throw new RangeError("A mídia excede o limite permitido.");
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks, totalBytes);
};

export default readBoundedMediaStream;
