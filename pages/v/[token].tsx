import type { GetServerSideProps } from "next";
import Head from "next/head";
import { useRouter } from "next/router";
import { useState, type FormEvent } from "react";
import PdfViewer from "@/components/PdfViewer";
import {
  getActiveLinkByToken,
  getOrCreateVisitorId,
  hasLinkAccess,
  recordView,
} from "@/lib/access";
import { setSecurityHeaders } from "@/lib/http";

type Props =
  | { mode: "gate"; token: string }
  | {
      mode: "viewer";
      token: string;
      viewId: string;
      title: string;
      filename: string;
    };

function PasscodeGate({ token }: { token: string }) {
  const router = useRouter();
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!passcode) {
      setError("Enter the passcode.");
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch(
        `/api/viewer/${encodeURIComponent(token)}/unlock`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ passcode }),
        },
      );
      if (response.ok) {
        await router.replace(router.asPath);
        return;
      }
      if (response.status === 401) {
        setError("Incorrect passcode. Please try again.");
      } else if (response.status === 404) {
        setError("This link is no longer available.");
      } else {
        setError("Could not verify the passcode. Please try again.");
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <p className="mb-6 text-center text-lg font-semibold tracking-tight text-slate-900">
          Tracked Docs
        </p>
        <div className="card">
          <h1 className="text-xl font-semibold text-slate-900">
            Protected document
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Enter the passcode to view this document.
          </p>
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="passcode" className="label">
                Passcode
              </label>
              <input
                id="passcode"
                name="passcode"
                type="password"
                autoComplete="off"
                required
                value={passcode}
                onChange={(event) => setPasscode(event.target.value)}
                className="input"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "passcode-error" : undefined}
              />
            </div>
            {error ? (
              <p
                id="passcode-error"
                role="alert"
                aria-live="polite"
                className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
              >
                {error}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={submitting}
              className="btn-primary w-full"
            >
              {submitting ? "Unlocking…" : "Unlock document"}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}

export default function ViewerPage(props: Props) {
  if (props.mode === "gate") {
    return (
      <>
        <Head>
          <title>Protected document — Tracked Docs</title>
          <meta name="robots" content="noindex,nofollow" />
        </Head>
        <PasscodeGate token={props.token} />
      </>
    );
  }

  return (
    <>
      <Head>
        <title>{props.title} — Tracked Docs</title>
        <meta name="robots" content="noindex,nofollow" />
      </Head>
      <div className="min-h-screen bg-slate-100">
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-4xl flex-wrap items-baseline justify-between gap-2 px-4 py-4 sm:px-6">
            <div className="min-w-0">
              <h1 className="truncate text-lg font-semibold text-slate-900">
                {props.title}
              </h1>
              <p className="truncate text-xs text-slate-500">
                {props.filename}
              </p>
            </div>
            <span className="text-xs font-medium uppercase tracking-wide text-slate-400">
              Secure viewer
            </span>
          </div>
        </header>
        <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
          <PdfViewer token={props.token} viewId={props.viewId} />
        </main>
      </div>
    </>
  );
}

export const getServerSideProps: GetServerSideProps<Props> = async (
  context,
) => {
  setSecurityHeaders(context.res);
  const token =
    typeof context.params?.token === "string" ? context.params.token : "";
  const active = await getActiveLinkByToken(token);
  if (!active) {
    return { notFound: true };
  }

  if (active.hasPasscode && !(await hasLinkAccess(context.req, active.linkId))) {
    return { props: { mode: "gate", token } };
  }

  const visitorId = getOrCreateVisitorId(context.req, context.res);
  const { viewId } = await recordView(active.linkId, visitorId);

  return {
    props: {
      mode: "viewer",
      token,
      viewId,
      title: active.title,
      filename: active.filename,
    },
  };
};
