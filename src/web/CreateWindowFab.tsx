import { useState } from "react";
import { isStreamUrl } from "../shared/workspaceValidation";
import { TextField } from "./components/TextField";
import { Plus } from "lucide-react";
import { DialogTrigger, Popover, Dialog } from "react-aria-components";
import { Button } from "./components/Button";
import { UrlComboBox } from "./components/UrlComboBox";
import { Modal } from "./components/Modal";
import { SessionPicker } from "./SessionPicker";
import { recordVisit } from "./lib/iframeUrlHistory";
import { normalizeUrl } from "./lib/normalizeUrl";

interface CreateWindowFabProps {
  onCreateUrlWindow: (url: string, kind: "iframe" | "stream") => void;
  onCreateTerminalWindow: (sessionId?: string) => void;
  windowTitles?: Map<string, string>;
}

export function CreateWindowFab({
  onCreateUrlWindow,
  onCreateTerminalWindow,
  windowTitles = new Map(),
}: CreateWindowFabProps) {
  const [kind, setKind] = useState<"iframe" | "stream" | null>(null);
  const [url, setUrl] = useState("");
  const [sessionPickerOpen, setSessionPickerOpen] = useState(false);

  const handleOk = () => {
    if (!kind || (kind === "stream" && !isStreamUrl(url.trim()))) return;
    const normalized = kind === "stream" ? url.trim() : normalizeUrl(url);
    if (!normalized) return;
    if (kind === "iframe") recordVisit(normalized);
    onCreateUrlWindow(normalized, kind);
    setKind(null);
    setUrl("");
  };

  const handleCancel = () => {
    setKind(null);
    setUrl("");
  };

  return (
    <>
      <DialogTrigger>
        <Button
          data-tutorial="create-window"
          variant="primary"
          aria-label="create window"
          className="absolute bottom-[152px] right-4 w-9 h-9 leading-none z-10"
          style={{
            borderRadius: "50%",
            padding: 0,
            color: "var(--color-ink)",
          }}
        >
          <Plus size={20} aria-hidden />
        </Button>
        <Popover
          placement="top end"
          className="bg-surface-dark-elevated border border-white/15 rounded-[6px] p-1 outline-none z-20"
        >
          <Dialog aria-labelledby="new-window-title" className="outline-none flex flex-col gap-0.5">
            {({ close }) => (
              <>
                <h2
                  id="new-window-title"
                  className="text-[11px] font-mono text-on-dark-weak uppercase tracking-wider mb-1 px-3"
                >
                  New window
                </h2>
                <Button
                  variant="ghost"
                  className="w-full"
                  style={{
                    justifyContent: "flex-start",
                    padding: "6px 12px",
                  }}
                  onPress={() => {
                    close();
                    setSessionPickerOpen(true);
                  }}
                >
                  Terminal
                </Button>
                <Button
                  variant="ghost"
                  className="w-full"
                  style={{
                    justifyContent: "flex-start",
                    padding: "6px 12px",
                  }}
                  onPress={() => {
                    close();
                    setKind("iframe");
                  }}
                >
                  iframe
                </Button>
                <Button
                  variant="ghost"
                  style={{ justifyContent: "flex-start", padding: "6px 12px" }}
                  onPress={() => {
                    close();
                    setKind("stream");
                  }}
                >
                  Stream
                </Button>
              </>
            )}
          </Dialog>
        </Popover>
      </DialogTrigger>

      <Modal isOpen={kind !== null} onClose={handleCancel} ariaLabelledby="url-modal-title">
        <h2
          id="url-modal-title"
          className="text-[11px] font-mono text-on-dark-weak uppercase tracking-wider mb-2"
        >
          New {kind} window
        </h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleOk();
          }}
          className="flex flex-col gap-4"
        >
          {kind === "stream" ? (
            <TextField
              label="NDJSON or SSE URL"
              value={url}
              onChange={setUrl}
              autoFocus
              isRequired
            />
          ) : (
            <UrlComboBox label="URL" value={url} onChange={setUrl} autoFocus />
          )}
          {kind === "stream" && url && !isStreamUrl(url.trim()) && (
            <span className="text-error text-xs">
              Enter an HTTP or HTTPS URL without credentials
            </span>
          )}
          <div className="flex gap-2 justify-end">
            <Button type="button" variant="secondary" onPress={handleCancel}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              OK
            </Button>
          </div>
        </form>
      </Modal>
      <SessionPicker
        isOpen={sessionPickerOpen}
        onClose={() => setSessionPickerOpen(false)}
        onAttach={(id) => onCreateTerminalWindow(id)}
        windowTitles={windowTitles}
      />
    </>
  );
}
