import type { GetServerSideProps } from "next";
import Head from "next/head";
import Link from "next/link";
import AppLayout from "@/components/AppLayout";
import { getAuthenticatedUser, type User } from "@/lib/auth";
import { getLinkAnalytics, type LinkAnalytics } from "@/lib/analytics";
import { formatDateTime, formatDuration } from "@/lib/format";

type Props = {
  user: User;
  analytics: LinkAnalytics;
};

function linkStatus(analytics: LinkAnalytics): "active" | "expired" | "revoked" {
  if (analytics.link.revokedAt) return "revoked";
  if (
    analytics.link.expiresAt &&
    new Date(analytics.link.expiresAt).getTime() <= Date.now()
  ) {
    return "expired";
  }
  return "active";
}

export default function LinkAnalyticsPage({ user, analytics }: Props) {
  const status = linkStatus(analytics);
  const maxPageViews = Math.max(
    1,
    ...analytics.pages.map((page) => page.views),
  );

  return (
    <AppLayout email={user.email} wide>
      <Head>
        <title>Analytics — {analytics.link.documentTitle} — Tracked Docs</title>
      </Head>
      <div className="space-y-8">
        <div>
          <Link
            href={`/documents/${analytics.link.documentId}`}
            className="text-sm font-medium text-indigo-600 hover:underline"
          >
            ← Back to document
          </Link>
          <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                Link analytics
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                {analytics.link.documentTitle} · Created{" "}
                {formatDateTime(analytics.link.createdAt)}
                {analytics.link.expiresAt
                  ? ` · Expires ${formatDateTime(analytics.link.expiresAt)}`
                  : " · No expiry"}
                {analytics.link.hasPasscode ? " · Passcode protected" : ""}
              </p>
            </div>
            <span className="inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-medium capitalize text-slate-700 ring-1 ring-inset ring-slate-200">
              {status}
            </span>
          </div>
        </div>

        <section aria-labelledby="totals-heading">
          <h2 id="totals-heading" className="sr-only">
            Totals
          </h2>
          <dl className="grid gap-4 sm:grid-cols-3">
            <div className="card">
              <dt className="text-sm text-slate-600">Total views</dt>
              <dd className="mt-2 text-3xl font-semibold text-slate-900">
                {analytics.totals.views}
              </dd>
            </div>
            <div className="card">
              <dt className="text-sm text-slate-600">Unique visitors</dt>
              <dd className="mt-2 text-3xl font-semibold text-slate-900">
                {analytics.totals.uniqueVisitors}
              </dd>
            </div>
            <div className="card">
              <dt className="text-sm text-slate-600">Pages seen</dt>
              <dd className="mt-2 text-3xl font-semibold text-slate-900">
                {analytics.totals.pagesSeen}
              </dd>
            </div>
          </dl>
        </section>

        <section aria-labelledby="pages-heading" className="card">
          <h2 id="pages-heading" className="text-lg font-semibold text-slate-900">
            Page engagement
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Views and average time spent per page, from viewer events.
          </p>
          {analytics.pages.length === 0 ? (
            <p className="mt-4 rounded-lg bg-slate-50 px-4 py-6 text-center text-sm text-slate-600">
              No page events yet. Share the link and open the document to see
              page-level engagement.
            </p>
          ) : (
            <div className="mt-5 space-y-4">
              {analytics.pages.map((page) => {
                const width = Math.max(
                  4,
                  Math.round((page.views / maxPageViews) * 100),
                );
                return (
                  <div key={page.pageNumber}>
                    <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-sm">
                      <span className="font-medium text-slate-800">
                        Page {page.pageNumber}
                      </span>
                      <span className="text-slate-600">
                        {page.views} {page.views === 1 ? "view" : "views"} ·
                        avg {formatDuration(page.averageDurationMs)}
                      </span>
                    </div>
                    <div
                      className="h-3 w-full overflow-hidden rounded-full bg-slate-100"
                      role="img"
                      aria-label={`Page ${page.pageNumber}: ${page.views} views, average duration ${formatDuration(page.averageDurationMs)}`}
                    >
                      <div
                        className="h-full rounded-full bg-indigo-500"
                        style={{ width: `${width}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section aria-labelledby="recent-heading" className="card">
          <h2 id="recent-heading" className="text-lg font-semibold text-slate-900">
            Recent views
          </h2>
          {analytics.recentViews.length === 0 ? (
            <p className="mt-3 text-sm text-slate-600">No views recorded yet.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Viewed at
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.recentViews.map((view, index) => (
                    <tr
                      key={`${view.viewedAt}-${index}`}
                      className="border-b border-slate-100 last:border-0"
                    >
                      <td className="py-2 pr-4 text-slate-700">
                        {formatDateTime(view.viewedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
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
  const analytics = await getLinkAnalytics(user.id, id);
  if (!analytics) {
    return { notFound: true };
  }
  return { props: { user, analytics } };
};
