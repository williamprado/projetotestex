// At most one fetch at a time. An event received during a request invalidates
// that response and schedules one final read, so stale replies cannot win.
export const createSubscriptionLoader = (fetchValue, applyValue, applyError) => {
  let active = true, pending = false, queued = false, version = 0;
  const read = async () => {
    const request = version;
    pending = true;
    try {
      const value = await fetchValue();
      if (active && request === version) applyValue(value);
    } catch (error) {
      if (active && request === version) applyError(error);
    } finally {
      pending = false;
      if (active && queued) { queued = false; read(); }
    }
  };
  return {
    refresh() {
      if (!active) return;
      version++;
      if (pending) queued = true;
      else read();
    },
    dispose() { active = false; queued = false; version++; }
  };
};
