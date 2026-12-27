import type { GetServerSideProps } from "next";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { useState } from "react";
import AppLayout from "@/components/AppLayout";
import LinkManager from "@/components/LinkManager";
import { getAuthenticatedUser, type User } from "@/lib/auth";
import { getOwnedDocument, type DocumentMeta } from "@/lib/documents";
import { listLinksForDocument, type LinkMeta } from "@/lib/links";
import { formatBytes, formatDateTime } from "@/lib/format";

type Props = {
  user: User;
  document: DocumentMeta;
  links: LinkMeta[];
};

export default function DocumentDetailPage({ user, document, links }: Props) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    const confirmed = window.confirm(
      "Delete this document? All links and analytics for it will be removed.",
    );
    if (!confirmed) return;
    setError(null);
    setDeleting(true);
    try {
      const response = await fetch(`/api/documents/${document.id}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        setError("Could not delete the document.");
        return;
      }
      await router.push("/dashboard");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <AppLayout email={user.email}>
      <Head>
        <title>{document.title} — Tracked Docs</title>
      </Head>
      <div className="space-y-8">
        <div>
          <Link
            href="/dashboard"
            className="text-sm font-medium text-indigo-600 hover:underline"
          >
            ← Back to dashboard
          </Link>
          <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                {document.title}
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                {document.filename} · {formatBytes(document.sizeBytes)} ·
                Uploaded {formatDateTime(document.createdAt)}
              </p>
            </div>
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting}
              className="btn-danger"
            >
              {deleting ? "Deleting…" : "Delete document"}
            </button>
          </div>
          {error ? (
            <p
              role="alert"
              className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              {error}
            </p>
          ) : null}
        </div>

        <LinkManager documentId={document.id} initialLinks={links} />
      </div>
    </AppLayout>
  );
}

export const getServerSideProps: GetServerSideProps<Props> = async ({
  req,
  params,
}) => {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return { redirect: { destination: "/login", permanent: false } };
  }
  const id = typeof params?.id === "string" ? params.id : "";
  const document = await getOwnedDocument(user.id, id);
  if (!document) {
    return { notFound: true };
  }
  const links = await listLinksForDocument(user.id, id);
  return { props: { user, document, links: links ?? [] } };
};
