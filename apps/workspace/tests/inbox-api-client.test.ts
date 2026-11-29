import { DukaApiClient } from "@duka/api-client";
import { expect, it, vi } from "vitest";

it("uses the existing API client authentication, encoding, and no-store policy", async () => {
  const fetchImpl = vi.fn().mockResolvedValue(Response.json({ threads: [] }));
  const client = new DukaApiClient({ baseUrl: "https://api.example", fetchImpl, getAccessToken: async () => "access", requestIdFactory: () => "request-123" });
  await client.inboxOperation("workspace/a", ["threads", "thread/a"], "GET", undefined, "?view=mine");
  expect(fetchImpl.mock.calls[0][0]).toBe("https://api.example/v1/workspaces/workspace%2Fa/inbox/threads/thread%2Fa?view=mine");
  expect(fetchImpl.mock.calls[0][1]).toMatchObject({ method: "GET", cache: "no-store", headers: { Authorization: "Bearer access", "x-request-id": "request-123" } });
});
it("does not retry an inbox mutation and preserves its version and request ID", async () => {
  const fetchImpl = vi.fn().mockResolvedValue(Response.json({ detail: "Ownership changed" }, { status: 409 }));
  const client = new DukaApiClient({ baseUrl: "https://api.example", fetchImpl });
  const body = { action: "reply", ownership_version: 3, request_id: "request-1", text: "Hello" };
  await expect(client.inboxOperation("workspace-a", ["threads", "thread-1", "actions"], "POST", body)).rejects.toMatchObject({ status: 409 });
  expect(fetchImpl).toHaveBeenCalledOnce();
  expect(fetchImpl.mock.calls[0][1]).toMatchObject({ body: JSON.stringify(body) });
});
