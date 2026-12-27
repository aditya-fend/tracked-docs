import Link from "next/link";
import { useState, type FormEvent } from "react";
import type { LinkMeta } from "@/lib/links";
import { formatDateTime } from "@/lib/format";

type Props = {
  documentId: string;
  initialLinks: LinkMeta[];
};

type OneTimeLink = {
  url: string;
  kind: "created" | "rotated";
};

const STATUS_STYLES: Record<LinkMeta["status"], string> = {
  active: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  expired: "bg-amber-50 text-amber-800 ring-amber-200",
  revoked: "bg-slate-100 text-slate-700 ring-slate-200",
};

export default function LinkManager({ documentId, initialLinks }: Props) {
  const [links, setLinks] = useState(initialLinks);
  const [expiresAt, setExpiresAt] = useState("");
  const [passcode, setPasscode] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [oneTime, setOneTime] = useState<OneTimeLink | null>(null);
  const [copyMessage, setCopyMessage] = useState<string | null>(null);
  const [busyLinkId, setBusyLinkId] = useState<string | null>(null);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setOneTime(null);
    setCopyMessage(null);

    if (passcode.length > 0 && (passcode.length < 4 || passcode.length > 32)) {
      setError("Passcode must be between 4 and 32 characters.");
      return;
    }
    if (expiresAt) {
      const parsed = new Date(expiresAt);
      if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
        setError("Expiry must be in the future.");
        return;
      }
    }

    setCreating(true);
    try {
      const response = await fetch(`/api/documents/${documentId}/links`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
          passcode: passcode.length > 0 ? passcode : null,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        link?: LinkMeta;
        path?: string;
        error?: string;
      };
      if (!response.ok || !data.link || !data.path) {
        const code = data.error;
        if (code === "invalid_expiry") {
          setError("Expiry must be in the future.");
        } else if (code === "invalid_passcode") {
          setError("Passcode must be between 4 and 32 characters.");
        } else {
          setError("Could not create the link. Please try again.");
        }
        return;
      }
      setLinks((current) => [data.link as LinkMeta, ...current]);
      setOneTime({
        url: `${window.location.origin}${data.path}`,
        kind: "created",
      });
      setExpiresAt("");
      setPasscode("");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setCreating(false);
    }
  }

  async function handleRotate(linkId: string) {
    setError(null);
    setCopyMessage(null);
    setBusyLinkId(linkId);
    try {
      const response = await fetch(`/api/links/${linkId}/rotate`, {
        method: "POST",
      });
      const data = (await response.json().catch(() => ({}))) as {
        link?: LinkMeta;
        path?: string;
      };
      if (!response.ok || !data.link || !data.path) {
        setError("Could not rotate this link. It may no longer be active.");
        return;
      }
      setLinks((current) =>
        current.map((item) => (item.id === linkId ? (data.link as LinkMeta) : item)),
      );
      setOneTime({
        url: `${window.location.origin}${data.path}`,
        kind: "rotated",
      });
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusyLinkId(null);
    }
  }

  async function handleRevoke(linkId: string) {
    const confirmed = window.confirm(
      "Revoke this link? Anyone with the link will immediately lose access.",
    );
    if (!confirmed) return;
    setError(null);
    setCopyMessage(null);
    setBusyLinkId(linkId);
    try {
      const response = await fetch(`/api/links/${linkId}/revoke`, {
        method: "POST",
      });
      if (!response.ok) {
        setError("Could not revoke this link.");
        return;
      }
      setLinks((current) =>
        current.map((item) =>
          item.id === linkId
            ? {
                ...item,
                status: "revoked",
                revokedAt: new Date().toISOString(),
              }
            : item,
        ),
      );
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusyLinkId(null);
    }
  }

  async function handleCopy() {
    if (!oneTime) return;
    try {
      await navigator.clipboard.writeText(oneTime.url);
      setCopyMessage("Copied to clipboard.");
    } catch {
      setCopyMessage("Copy failed. Select the link and copy it manually.");
    }
  }

  return (
    <div className="space-y-6">
      <section aria-labelledby="create-link-heading" className="card">
        <h2 id="create-link-heading" className="text-lg font-semibold text-slate-900">
          Create tracked link
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          The link token is shown once. Store it before leaving this page.
        </p>
        <form onSubmit={handleCreate} className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="link-expiry" className="label">
              Expires at (optional)
            </label>
            <input
              id="link-expiry"
              name="expiresAt"
              type="datetime-local"
              value={expiresAt}
              onChange={(event) => setExpiresAt(event.target.value)}
              className="input"
            />
          </div>
          <div>
            <label htmlFor="link-passcode" className="label">
              Passcode (optional)
            </label>
            <input
              id="link-passcode"
              name="passcode"
              type="text"
              autoComplete="off"
              minLength={4}
              maxLength={32}
              value={passcode}
              onChange={(event) => setPasscode(event.target.value)}
              className="input"
              placeholder="4–32 characters"
            />
          </div>
          {error ? (
            <p
              role="alert"
              className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 sm:col-span-2"
            >
              {error}
            </p>
          ) : null}
          <div className="sm:col-span-2">
            <button type="submit" disabled={creating} className="btn-primary">
              {creating ? "Creating…" : "Create link"}
            </button>
          </div>
        </form>

        {oneTime ? (
          <div
            role="status"
            aria-live="polite"
            className="mt-5 rounded-lg border border-indigo-200 bg-indigo-50 p-4"
          >
            <p className="text-sm font-medium text-indigo-900">
              {oneTime.kind === "created"
                ? "Tracked link created"
                : "Link rotated — old link is now invalid"}
            </p>
            <p className="mt-1 text-xs text-indigo-800">
              This URL cannot be shown again. Copy it now.
            </p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <label htmlFor="one-time-url" className="sr-only">
                One-time tracked link URL
              </label>
              <input
                id="one-time-url"
                readOnly
                value={oneTime.url}
                onFocus={(event) => event.currentTarget.select()}
                className="input font-mono text-xs"
              />
              <button
                type="button"
                onClick={handleCopy}
                className="btn-secondary shrink-0"
              >
                Copy link
              </button>
            </div>
            {copyMessage ? (
              <p className="mt-2 text-xs text-indigo-900">{copyMessage}</p>
            ) : null}
          </div>
        ) : null}
      </section>

      <section aria-labelledby="links-list-heading">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="links-list-heading" className="text-lg font-semibold text-slate-900">
            Links for this document
          </h2>
          <span className="text-sm text-slate-500">{links.length} total</span>
        </div>
        {links.length === 0 ? (
          <div className="card text-center text-sm text-slate-600">
            No links yet. Create one above to start tracking views.
          </div>
        ) : (
          <ul className="space-y-3">
            {links.map((link) => {
              const busy = busyLinkId === link.id;
              return (
                <li key={link.id} className="card">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize ring-1 ring-inset ${STATUS_STYLES[link.status]}`}
                        >
                          {link.status}
                        </span>
                        {link.hasPasscode ? (
                          <span className="text-xs text-slate-600">
                            Passcode protected
                          </span>
                        ) : (
                          <span className="text-xs text-slate-600">
                            No passcode
                          </span>
                        )}
                      </div>
                      <p className="text-slate-600">
                        Created {formatDateTime(link.createdAt)}
                      </p>
                      <p className="text-slate-600">
                        Expires:{" "}
                        {link.expiresAt ? formatDateTime(link.expiresAt) : "Never"}
                      </p>
                      {link.revokedAt ? (
                        <p className="text-slate-600">
                          Revoked {formatDateTime(link.revokedAt)}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/links/${link.id}`}
                        className="btn-secondary"
                      >
                        Analytics
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleRotate(link.id)}
                        disabled={busy || link.status !== "active"}
                        className="btn-secondary"
                      >
                        {busy ? "Working…" : "Rotate"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRevoke(link.id)}
                        disabled={busy || link.status === "revoked"}
                        className="btn-danger"
                      >
                        Revoke
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
