import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { RemotePairing } from "./src/features/settings/RemotePairing";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const api = vi.hoisted(() => ({ checkRemote: vi.fn(), createPairCode: vi.fn(), handlers: new Map<string, (data: unknown) => void>() }));
vi.mock("./src/features/settings/pairApi", () => api);
vi.mock("./src/lib/events", () => ({ events: () => ({
  on(type: string, fn: (data: unknown) => void) { api.handlers.set(type, fn); return () => api.handlers.delete(type); },
}) }));

const address = "https://tv.example.org";
let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement("div");
  root = createRoot(host);
  api.checkRemote.mockResolvedValue({ state: "ready", remoteUrl: address });
  api.createPairCode.mockResolvedValue({ id: "ticket", code: "123456", expiresAt: new Date(Date.now() + 600000).toISOString() });
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.clearAllMocks();
});

async function mount(here = false) {
  await act(async () => root.render(<RemotePairing address={address} here={here} />));
}
async function issue() {
  await act(async () => host.querySelector<HTMLButtonElement>(".primary")!.click());
}

test("the remote check binds the result to the current address and requires sign-in", async () => {
  api.checkRemote.mockResolvedValueOnce({ state: "ready", remoteUrl: "https://other.example.org" });
  await mount();
  expect(host.querySelector(".primary")).toBeNull();
  api.checkRemote.mockResolvedValueOnce({ state: "unprotected", remoteUrl: address });
  await act(async () => host.querySelector("button")!.click());
  expect(host.textContent).toContain("does not require sign-in");
  expect(host.querySelector(".primary")).toBeNull();
  await act(async () => host.querySelector("button")!.click());
  await issue();
  expect(api.createPairCode).toHaveBeenCalledWith({ scopes: ["watch"] });
  expect(host.querySelector("svg")).not.toBeNull();
  expect(host.textContent).toContain("123 456");
  act(() => { api.handlers.get("pair.claimed")?.({ id: "other" }); });
  expect(host.textContent).toContain("123 456");
  act(() => { api.handlers.get("pair.claimed")?.({ id: "ticket" }); });
  expect(host.textContent).toContain("Screen connected");
  expect(host.textContent).not.toContain("123 456");
  expect(host.querySelector("svg")).toBeNull();
});

test("a remote admin can issue a watch code without calling the home-only check and it expires", async () => {
  await mount(true);
  expect(api.checkRemote).not.toHaveBeenCalled();
  await issue();
  act(() => vi.advanceTimersByTime(600000));
  expect(host.textContent).toContain("expired");
  expect(host.querySelector("svg")).toBeNull();
});

test("the owner can wait out a pairing limit and retry without reloading", async () => {
  api.createPairCode.mockRejectedValueOnce(Object.assign(new Error(), { status: 429 }));
  await mount();
  await issue();
  expect(host.textContent).toContain("Wait a few minutes");
  expect(host.querySelector("svg")).toBeNull();
  await issue();
  expect(host.textContent).not.toContain("Wait a few minutes");
  expect(host.querySelector("svg")).not.toBeNull();
});
