import type { EnvironmentId, ThreadId, YokaiComputerControl } from "@hyakki/contracts";
import { squashAtomCommandFailure } from "@hyakki/client-runtime/state/runtime";
import { T, useGT } from "gt-react";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  GlobeIcon,
  MonitorIcon,
} from "lucide-react";
import { useEffect, useState } from "react";

import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Dialog, DialogPopup, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";

function ComputerError({ reason }: { reason: string }) {
  return (
    <p role="alert" className="text-xs text-destructive">
      {reason === "unsupported" ? (
        <T>Yokai computers are currently available on Linux hosts.</T>
      ) : reason === "missing-display" ? (
        <T>Install Xvfb on this environment to use a Yokai computer.</T>
      ) : reason === "missing-driver" ? (
        <T>Install cua-driver on this environment to use a Yokai computer.</T>
      ) : reason === "missing-browser" ? (
        <T>Install Chromium on this environment to open the Yokai browser.</T>
      ) : reason === "disabled" ? (
        <T>Enable computer and browser access in Rules and save your changes.</T>
      ) : (
        <T>Could not access this Yokai's computer. Check its permissions and try again.</T>
      )}
    </p>
  );
}

function failureReason(result: Parameters<typeof squashAtomCommandFailure>[0]): string {
  const error = squashAtomCommandFailure(result);
  return typeof error === "object" &&
    error !== null &&
    "reason" in error &&
    typeof error.reason === "string"
    ? error.reason
    : "unavailable";
}

function screenImage(result: unknown): string | null {
  if (
    typeof result !== "object" ||
    result === null ||
    !("content" in result) ||
    !Array.isArray(result.content)
  )
    return null;
  const image = result.content.find(
    (item: unknown) =>
      typeof item === "object" &&
      item !== null &&
      "type" in item &&
      item.type === "image" &&
      "mimeType" in item &&
      item.mimeType === "image/png" &&
      "data" in item &&
      typeof item.data === "string",
  );
  return image && typeof image.data === "string" ? image.data : null;
}

export function YokaiComputer({
  environmentId,
  yokaiId,
  yokaiName,
  threadId,
  enabled,
  browserEnabled,
  canOperate,
}: {
  environmentId: EnvironmentId;
  yokaiId: string;
  yokaiName: string;
  threadId: ThreadId;
  enabled: boolean;
  browserEnabled: boolean;
  canOperate: boolean;
}) {
  const gt = useGT();
  const control = useAtomCommand(serverEnvironment.yokaiComputerControl, { reportFailure: false });
  const [screen, setScreen] = useState<string | null>(null);
  const [started, setStarted] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [disconnected, setDisconnected] = useState(false);
  const [text, setText] = useState("");
  // oxlint-disable-next-line hyakki/no-unreasoned-state-sync -- Refresh the external computer while its viewer is open.
  useEffect(() => {
    if (!viewerOpen || !enabled || !canOperate || busy) return;
    let active = true;
    const refreshScreen = () => {
      void control({
        environmentId,
        input: { yokaiId, threadId, action: { kind: "screen" } },
      }).then((result) => {
        if (!active) return;
        if (result._tag !== "Success") {
          setDisconnected(true);
          return;
        }
        const image = screenImage(result.value);
        if (image) {
          setDisconnected(false);
          setScreen((current) => (current === image ? current : image));
        } else setDisconnected(true);
      });
    };
    const firstRefresh = window.setTimeout(refreshScreen, 1200);
    const timer = window.setInterval(refreshScreen, 5000);
    return () => {
      active = false;
      window.clearTimeout(firstRefresh);
      window.clearInterval(timer);
    };
  }, [viewerOpen, enabled, canOperate, busy, control, environmentId, yokaiId, threadId]);
  const send = async (action: YokaiComputerControl, refresh = true) => {
    setBusy(true);
    setError(null);
    const call = (next: YokaiComputerControl) =>
      control({ environmentId, input: { yokaiId, threadId, action: next } });
    const result = await call(action);
    if (result._tag !== "Success") {
      const reason = failureReason(result);
      if (action.kind === "screen") setDisconnected(true);
      if (action.kind === "open-browser" && reason === "missing-browser") {
        setStarted(true);
        const snapshot = await call({ kind: "screen" });
        if (snapshot._tag === "Success") setScreen(screenImage(snapshot.value));
      }
      setError(reason);
      setBusy(false);
      return false;
    }
    if (action.kind === "close") {
      setDisconnected(false);
      setScreen(null);
      setStarted(false);
      setViewerOpen(false);
    } else if (refresh) {
      setStarted(true);
      const snapshot = action.kind === "screen" ? result : await call({ kind: "screen" });
      const image = snapshot._tag === "Success" ? screenImage(snapshot.value) : null;
      if (image) {
        setDisconnected(false);
        setScreen(image);
        if (action.kind === "open" || action.kind === "open-browser") setViewerOpen(true);
      } else {
        setDisconnected(true);
        setError(snapshot._tag === "Failure" ? failureReason(snapshot) : "unavailable");
      }
    }
    setBusy(false);
    return true;
  };
  const sendText = async (pressEnter: boolean) => {
    if (!enabled || !canOperate || busy) return;
    const sent = text;
    if (sent) {
      const ok = await send({ kind: "type", text: sent }, !pressEnter);
      if (!ok) return;
      setText((current) => (current === sent ? "" : current));
    }
    if (pressEnter) await send({ kind: "key", key: "Enter" });
  };
  return (
    <details
      className="group rounded-lg border border-border text-sm"
      onToggle={(event) => {
        if (!event.currentTarget.open || !enabled || !canOperate || busy || started) return;
        setBusy(true);
        void control({
          environmentId,
          input: { yokaiId, threadId, action: { kind: "screen" } },
        }).then((result) => {
          if (result._tag === "Success") {
            const image = screenImage(result.value);
            if (image) {
              setScreen(image);
              setStarted(true);
            }
          }
          setBusy(false);
        });
      }}
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-3 font-medium hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
        <MonitorIcon className="size-4 shrink-0 text-muted-foreground" />
        <T>Computer</T>
        <ChevronRightIcon className="ml-auto size-4 text-muted-foreground transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none" />
      </summary>
      <div className="space-y-3 border-t border-border p-3">
        {!enabled ? (
          <p className="text-xs text-muted-foreground">
            <T>Enable computer access in Rules and save to use this Yokai's computer.</T>
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={!enabled || !canOperate || busy}
            onClick={() => {
              if (started && screen) setViewerOpen(true);
              else void send({ kind: "open" });
            }}
          >
            {started && screen ? <T>Show computer</T> : <T>Open computer</T>}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!enabled || !browserEnabled || !canOperate || busy}
            onClick={() => void send({ kind: "open-browser" })}
          >
            <T>Open browser</T>
          </Button>
          {started ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={!canOperate || busy}
              onClick={() => void send({ kind: "close" })}
            >
              <T>Close computer</T>
            </Button>
          ) : null}
        </div>
        <Dialog open={viewerOpen && screen !== null} onOpenChange={setViewerOpen}>
          <DialogPopup
            className="scrollbar-gutter-both max-h-[calc(100dvh-2rem)] w-[min(96vw,1024px)] max-w-5xl overflow-y-auto"
            bottomStickOnMobile={false}
            aboveSidebar
          >
            <div className="space-y-3 p-4">
              <div className="flex items-center justify-between gap-3 pr-10">
                <DialogTitle>{gt("{name}'s computer", { name: yokaiName })}</DialogTitle>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!enabled || !browserEnabled || !canOperate || busy}
                  onClick={() => void send({ kind: "open-browser" })}
                >
                  <GlobeIcon />
                  <T>Open browser</T>
                </Button>
              </div>
              {screen ? (
                <>
                  {disconnected ? (
                    <div
                      role="status"
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-3 py-2"
                    >
                      <span className="text-sm text-muted-foreground">
                        <T>Computer connection lost. The image may be out of date.</T>
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!enabled || !canOperate || busy}
                        onClick={() => void send({ kind: "open" })}
                      >
                        <T>Reconnect</T>
                      </Button>
                    </div>
                  ) : null}
                  <button
                    type="button"
                    className="mx-auto block w-fit max-w-full overflow-hidden rounded-md border border-border bg-black text-left focus-visible:outline-2 focus-visible:outline-ring"
                    disabled={!canOperate || busy}
                    aria-label={gt("Click the Yokai computer screen")}
                    onClick={(event) => {
                      if (event.detail === 0) return;
                      const rect = event.currentTarget
                        .querySelector("img")
                        ?.getBoundingClientRect();
                      if (!rect || rect.width === 0 || rect.height === 0) return;
                      const x = Math.max(
                        0,
                        Math.min(
                          1279,
                          Math.floor(((event.clientX - rect.left) * 1280) / rect.width),
                        ),
                      );
                      const y = Math.max(
                        0,
                        Math.min(799, Math.floor(((event.clientY - rect.top) * 800) / rect.height)),
                      );
                      void send({ kind: "click", x, y });
                    }}
                  >
                    <img
                      className="block h-auto max-h-[60dvh] max-w-full"
                      src={`data:image/png;base64,${screen}`}
                      alt={gt("Yokai computer screen")}
                    />
                  </button>
                  <div className="flex gap-2">
                    <Input
                      size="sm"
                      value={text}
                      onChange={(event) => setText(event.currentTarget.value)}
                      onKeyDown={(event) => {
                        if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                        event.preventDefault();
                        void sendText(true);
                      }}
                      placeholder={gt("Type on the computer · Enter to send")}
                      aria-label={gt("Type on the computer")}
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!text || !enabled || !canOperate || busy}
                      onClick={() => void sendText(false)}
                    >
                      <T>Type</T>
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={!canOperate || busy}
                      onClick={() => void send({ kind: "key", key: "Tab" })}
                    >
                      <T>Tab</T>
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={!canOperate || busy}
                      onClick={() => void send({ kind: "key", key: "Backspace" })}
                    >
                      <T>Backspace</T>
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={!canOperate || busy}
                      onClick={() => void send({ kind: "key", key: "Enter" })}
                    >
                      <T>Press Enter</T>
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={gt("Scroll up")}
                      title={gt("Scroll up")}
                      disabled={!canOperate || busy}
                      onClick={() => void send({ kind: "scroll", direction: "up", amount: 3 })}
                    >
                      <ChevronUpIcon />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={gt("Scroll down")}
                      title={gt("Scroll down")}
                      disabled={!canOperate || busy}
                      onClick={() => void send({ kind: "scroll", direction: "down", amount: 3 })}
                    >
                      <ChevronDownIcon />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={!canOperate || busy}
                      onClick={() => void send({ kind: "screen" })}
                    >
                      <T>Refresh screen</T>
                    </Button>
                  </div>
                  {error ? <ComputerError reason={error} /> : null}
                </>
              ) : null}
            </div>
          </DialogPopup>
        </Dialog>
        {error ? <ComputerError reason={error} /> : null}
      </div>
    </details>
  );
}
