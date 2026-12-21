import { restoreAvailableKnowledgeReferences, sanitizePromptVersionSnapshot } from "../services/PromptServices/PromptVersionSnapshot";

describe("Prompt version snapshot sanitizer", () => {
  it("keeps safe configuration while excluding credentials and document payloads", () => {
    const snapshot = sanitizePromptVersionSnapshot({
      prompt: {
        name: "Atendimento", prompt: "manual text is stored separately", apiKey: "secret-key",
        voiceKey: "voice-secret", provider: "openai", model: "gpt", maxTokens: 500,
        config: { toolPermissionMode: "explicit", apiToken: "do-not-save", nested: { guidance: "safe", documentBody: "private text" } },
        knowledgeBase: [{ id: 4, type: "pdf", title: "Catálogo", content: "private document", bytes: [1, 2, 3] }]
      },
      toolsEnabled: ["send_product", "send_product"],
      knowledgeReferences: [{ id: 4, type: "pdf", title: "Catálogo", filename: "catalog.pdf", content: "private document", url: "https://user:pass@example.com/catalog?token=secret#part" }],
      managedChannelTypes: ["whatsapp", "unknown"],
      bindings: [{ channelType: "whatsapp", whatsappId: 12, isActive: true, events: ["message_received"], allowedContacts: ["+5511999999999"] }]
    });

    const serialized = JSON.stringify(snapshot);
    expect(snapshot.prompt.provider).toBe("openai");
    expect(snapshot.toolsEnabled).toEqual(["send_product"]);
    expect(snapshot.knowledgeReferences[0].url).toBe("https://example.com/catalog");
    expect(snapshot.bindings[0]).not.toHaveProperty("allowedContacts");
    expect(serialized).not.toContain("secret-key");
    expect(serialized).not.toContain("voice-secret");
    expect(serialized).not.toContain("private document");
    expect(serialized).not.toContain("do-not-save");
    expect(serialized).not.toContain("token=secret");
  });

  it("returns null for absent legacy snapshots and does not synthesize configuration", () => {
    expect(sanitizePromptVersionSnapshot(null)).toBeNull();
  });

  it("restores only private knowledge references still present on the same prompt", () => {
    const snapshot = sanitizePromptVersionSnapshot({
      knowledgeReferences: [
        { id: "pdf-1", type: "pdf", title: "Catálogo", content: "must not be stored" },
        { id: "link-2", type: "link", title: "FAQ", url: "https://example.com/faq" },
        { id: "removed-3", type: "text", title: "Removed" }
      ]
    });
    const current = [
      { id: "pdf-1", type: "image", title: "Mesmo id, tipo diferente", path: "company/7/image.webp" },
      { id: "link-2", type: "link", title: "FAQ", url: "https://example.com/faq" },
      { id: "other-4", type: "text", title: "Not in version", content: "current only" }
    ];

    const restored = restoreAvailableKnowledgeReferences(snapshot, current);

    expect(restored).toEqual({ knowledgeBase: current.slice(1, 2), requested: 3, restored: 1, omitted: 2 });
    expect(JSON.stringify(snapshot)).not.toContain("must not be stored");
    expect(restored?.knowledgeBase).not.toContain(current[2]);
  });

  it("does not fabricate a knowledge base for legacy snapshots without references", () => {
    expect(restoreAvailableKnowledgeReferences({ schemaVersion: 1 }, [{ id: "current" }])).toBeNull();
  });
});
