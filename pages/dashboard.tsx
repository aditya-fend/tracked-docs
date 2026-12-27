import type { GetServerSideProps } from "next";
import Head from "next/head";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import AppLayout from "@/components/AppLayout";
import { getAuthenticatedUser, type User } from "@/lib/auth";
import { listDocuments, type DocumentMeta } from "@/lib/documents";
import { formatBytes, formatDateTime } from "@/lib/format";

const MAX_PDF_BYTES = 3 * 1024 * 1024;

type Props = {
  user: User;
  initialDocuments: DocumentMeta[];
};

export default function DashboardPage({ user, initialDocuments }: Props) {
  const [documents, setDocuments] = useState(initialDocuments);
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError("Enter a document title.");
      return;
    }
    if (!file) {
      setError("Choose a PDF file.");
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      setError("PDF must be 3 MiB or smaller.");
      return;
    }

    setUploading(true);
    try {
      const params = new URLSearchParams({
        title: title.trim(),
        filename: file.name,
      });
      const response = await fetch(`/api/documents?${params.toString()}`, {
        method: "POST",
        headers: { "Content-Type": "application/pdf" },
        body: file,
      });
      const data = (await response.json().catch(() => ({}))) as {
        document?: DocumentMeta;
        error?: string;
      };
      if (!response.ok || !data.document) {
        if (response.status === 413) {
          setError("PDF must be 3 MiB or smaller.");
        } else if (data.error === "invalid_pdf") {
          setError("That file is not a valid PDF.");
        } else {
          setError("Upload failed. Please try again.");
        }
        return;
      }
      setDocuments((current) => [data.document as DocumentMeta, ...current]);
      setTitle("");
      setFile(null);
      const input = document.getElementById("pdf-file") as HTMLInputElement | null;
      if (input) input.value = "";
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <AppLayout email={user.email}>
      <Head>
        <title>Dashboard — Tracked Docs</title>
      </Head>
      <div className="space-y-8">
        <section aria-labelledby="upload-heading" className="card">
          <h1 id="upload-heading" className="text-xl font-semibold text-slate-900">
            Upload a PDF
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Maximum size 3 MiB. Documents are stored privately and only shared
            through tracked links.
          </p>
          <form onSubmit={handleUpload} className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="doc-title" className="label">
                Document title
              </label>
              <input
                id="doc-title"
                name="title"
                type="text"
                required
                maxLength={200}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                className="input"
                placeholder="Series A deck"
              />
            </div>
            <div>
              <label htmlFor="pdf-file" className="label">
                PDF file
              </label>
              <input
                id="pdf-file"
                name="file"
                type="file"
                accept="application/pdf,.pdf"
                required
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-200"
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
              <button type="submit" disabled={uploading} className="btn-primary">
                {uploading ? "Uploading…" : "Upload document"}
              </button>
            </div>
          </form>
        </section>

        <section aria-labelledby="documents-heading">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="documents-heading" className="text-lg font-semibold text-slate-900">
              Your documents
            </h2>
            <span className="text-sm text-slate-500">
              {documents.length} total
            </span>
          </div>
          {documents.length === 0 ? (
            <div className="card text-center text-sm text-slate-600">
              No documents yet. Upload a PDF above to create your first tracked
              link.
            </div>
          ) : (
            <ul className="space-y-3">
              {documents.map((doc) => (
                <li key={doc.id} className="card flex flex-wrap items-center justify-between gap-4">
                  <div className="min-w-0">
                    <Link
                      href={`/documents/${doc.id}`}
                      className="font-medium text-indigo-700 hover:underline"
                    >
                      {doc.title}
                    </Link>
                    <p className="mt-1 truncate text-sm text-slate-500">
                      {doc.filename} · {formatBytes(doc.sizeBytes)} ·{" "}
                      {formatDateTime(doc.createdAt)}
                    </p>
                  </div>
                  <Link
                    href={`/documents/${doc.id}`}
                    className="btn-secondary"
                  >
                    Manage links
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AppLayout>
  );
}

export const getServerSideProps: GetServerSideProps<Props> = async ({
  req,
}) => {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return { redirect: { destination: "/login", permanent: false } };
  }
  const documents = await listDocuments(user.id);
  return { props: { user, initialDocuments: documents } };
};
