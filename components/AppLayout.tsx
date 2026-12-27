import Link from "next/link";
import { useRouter } from "next/router";
import { useState, type ReactNode } from "react";

type Props = {
  children: ReactNode;
  title?: string;
  email?: string;
  wide?: boolean;
};

export default function AppLayout({ children, email, wide = false }: Props) {
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      await router.push("/login");
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div
          className={`mx-auto flex w-full items-center justify-between gap-4 px-4 py-3 sm:px-6 ${
            wide ? "max-w-6xl" : "max-w-4xl"
          }`}
        >
          <Link
            href="/dashboard"
            className="text-base font-semibold tracking-tight text-slate-900"
          >
            Tracked Docs
          </Link>
          <div className="flex items-center gap-3 text-sm">
            {email ? (
              <span className="hidden text-slate-500 sm:inline">{email}</span>
            ) : null}
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60"
            >
              {loggingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </div>
      </header>
      <main
        className={`mx-auto w-full flex-1 px-4 py-8 sm:px-6 ${
          wide ? "max-w-6xl" : "max-w-4xl"
        }`}
      >
        {children}
      </main>
    </div>
  );
}
