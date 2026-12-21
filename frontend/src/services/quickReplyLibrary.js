import api from "./api";

// Fetch every page so a migrated template never disappears behind the old 200/500 item limit.
export async function fetchQuickReplies() {
  const records = [];
  let pageNumber = 1,
    hasMore = true;
  while (hasMore) {
    const { data } = await api.get("/quick-replies", {
      params: { pageNumber, pageSize: 500, searchParam: "" },
    });
    const page = Array.isArray(data.records) ? data.records : [];
    records.push(...page);
    hasMore = Boolean(data.hasMore && page.length);
    pageNumber++;
  }
  return records;
}
export async function fetchQuickReplyLibrary() {
  const [groups, stages, replies] = await Promise.all([
    api.get("/quick-reply-groups"),
    api.get("/quick-reply-stages"),
    fetchQuickReplies(),
  ]);
  return { groups: groups.data, stages: stages.data, replies };
}
