// Complete every request before reconciling the UI. Never retry mutations automatically.
export async function runTicketBatch(ids, operation, concurrency = 3) {
  const uniqueIds = [...new Set(ids)];
  const results = new Array(uniqueIds.length);
  let next = 0;
  const worker = async () => {
    while (next < uniqueIds.length) {
      const index = next++;
      const id = uniqueIds[index];
      try {
        results[index] = { id, value: await operation(id), success: true };
      } catch (error) {
        results[index] = { id, error, success: false };
      }
    }
  };
  await Promise.all(
    Array.from(
      {
        length: Math.min(
          uniqueIds.length,
          Math.max(1, Math.floor(concurrency) || 1)
        )
      },
      worker
    )
  );
  return {
    succeeded: results.filter((result) => result.success),
    failed: results.filter((result) => !result.success)
  };
}
