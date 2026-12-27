import { useEffect, useRef, useState } from "react";

type Props = {
  token: string;
  viewId: string;
};

type ViewerStatus = "loading" | "ready" | "error";

const MAX_DURATION_MS = 3_600_000;

function clampDuration(value: number): number {
  return Math.min(MAX_DURATION_MS, Math.max(0, Math.round(value)));
}

export default function PdfViewer({ token, viewId }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<ViewerStatus>("loading");
  const [error, setError] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const containerAtMount = containerRef.current;
    let observer: IntersectionObserver | null = null;
    let loadingTask: { destroy: () => Promise<void> } | null = null;

    const eventsUrl = `/api/viewer/${encodeURIComponent(token)}/events`;
    const durations = new Map<number, number>();
    const visibleSince = new Map<number, number>();
    const visiblePages = new Set<number>();
    const seen = new Set<number>();

    const postEvent = (
      pageNumber: number,
      durationMs: number,
      preferBeacon: boolean,
    ) => {
      const payload = JSON.stringify({
        viewId,
        pageNumber,
        durationMs: clampDuration(durationMs),
      });
      if (preferBeacon && typeof navigator.sendBeacon === "function") {
        const blob = new Blob([payload], { type: "application/json" });
        if (navigator.sendBeacon(eventsUrl, blob)) return;
      }
      void fetch(eventsUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        keepalive: true,
      }).catch(() => undefined);
    };

    const startVisible = (pageNumber: number) => {
      if (!visibleSince.has(pageNumber)) {
        visibleSince.set(pageNumber, performance.now());
      }
      if (!seen.has(pageNumber)) {
        seen.add(pageNumber);
        postEvent(pageNumber, 0, false);
      }
    };

    const flushPage = (pageNumber: number, preferBeacon: boolean) => {
      const startedAt = visibleSince.get(pageNumber);
      if (startedAt === undefined) return;
      visibleSince.delete(pageNumber);
      const elapsed = Math.max(0, performance.now() - startedAt);
      const total = (durations.get(pageNumber) ?? 0) + elapsed;
      durations.set(pageNumber, total);
      postEvent(pageNumber, total, preferBeacon);
    };

    const handleEntries: IntersectionObserverCallback = (entries) => {
      for (const entry of entries) {
        const element = entry.target as HTMLElement;
        const pageNumber = Number(element.dataset.page);
        if (!Number.isFinite(pageNumber)) continue;
        const isVisible = entry.isIntersecting && entry.intersectionRatio >= 0.5;
        if (isVisible) {
          visiblePages.add(pageNumber);
          setCurrentPage(pageNumber);
          if (document.visibilityState === "visible") {
            startVisible(pageNumber);
          }
        } else {
          visiblePages.delete(pageNumber);
          flushPage(pageNumber, true);
        }
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        for (const pageNumber of Array.from(visiblePages)) {
          flushPage(pageNumber, true);
        }
      } else {
        for (const pageNumber of Array.from(visiblePages)) {
          startVisible(pageNumber);
        }
      }
    };

    const handlePageHide = () => {
      for (const pageNumber of Array.from(visiblePages)) {
        flushPage(pageNumber, true);
      }
    };

    async function load() {
      setStatus("loading");
      setError(null);
      setPageCount(0);
      setCurrentPage(1);
      if (containerAtMount) containerAtMount.replaceChildren();

      try {
        const pdfjsLib = await import("pdfjs-dist");
        pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

        const response = await fetch(
          `/api/viewer/${encodeURIComponent(token)}/file`,
        );
        if (!response.ok) {
          throw new Error(
            response.status === 403
              ? "This document requires a passcode. Reload and enter it again."
              : "This document is no longer available.",
          );
        }
        const buffer = await response.arrayBuffer();
        if (cancelled) return;

        const task = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
        loadingTask = task;
        const pdf = await task.promise;
        if (cancelled) {
          await task.destroy();
          return;
        }

        const container = containerRef.current;
        if (!container) return;
        container.replaceChildren();

        const total = pdf.numPages;
        setPageCount(total);
        const outputScale = Math.min(window.devicePixelRatio || 1, 2);

        for (let pageNumber = 1; pageNumber <= total; pageNumber += 1) {
          const page = await pdf.getPage(pageNumber);
          if (cancelled || !containerRef.current) return;
          const viewport = page.getViewport({ scale: 1.25 });
          const canvas = document.createElement("canvas");
          canvas.width = Math.floor(viewport.width * outputScale);
          canvas.height = Math.floor(viewport.height * outputScale);
          canvas.style.width = `${Math.floor(viewport.width)}px`;
          canvas.style.height = `${Math.floor(viewport.height)}px`;
          canvas.className = "block h-auto max-w-full rounded-md bg-white shadow-sm";
          const context = canvas.getContext("2d");
          if (!context) {
            throw new Error("Canvas is not supported in this browser.");
          }
          await page.render({
            canvas: null,
            canvasContext: context,
            viewport,
            transform:
              outputScale !== 1
                ? [outputScale, 0, 0, outputScale, 0, 0]
                : undefined,
          }).promise;
          if (cancelled || !containerRef.current) return;

          const wrapper = document.createElement("div");
          wrapper.dataset.page = String(pageNumber);
          wrapper.setAttribute("role", "img");
          wrapper.setAttribute("aria-label", `Page ${pageNumber} of ${total}`);
          wrapper.className = "mx-auto w-fit max-w-full scroll-mt-20";
          wrapper.appendChild(canvas);
          container.appendChild(wrapper);
        }

        if (cancelled) return;
        observer = new IntersectionObserver(handleEntries, {
          threshold: [0, 0.5, 1],
        });
        container
          .querySelectorAll<HTMLElement>("[data-page]")
          .forEach((element) => observer?.observe(element));

        document.addEventListener("visibilitychange", handleVisibilityChange);
        window.addEventListener("pagehide", handlePageHide);
        setStatus("ready");
      } catch (loadError) {
        if (cancelled) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Could not load the document.",
        );
        setStatus("error");
      }
    }

    void load();

    return () => {
      cancelled = true;
      if (observer) observer.disconnect();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      for (const pageNumber of Array.from(visibleSince.keys())) {
        flushPage(pageNumber, true);
      }
      visibleSince.clear();
      if (loadingTask) void loadingTask.destroy();
      if (containerAtMount) containerAtMount.replaceChildren();
    };
  }, [token, viewId, attempt]);

  return (
    <div className="space-y-4">
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white/95 px-4 py-2 text-sm shadow-sm backdrop-blur">
        <span className="font-medium text-slate-800">
          {status === "ready"
            ? `Page ${currentPage} of ${pageCount}`
            : status === "loading"
              ? "Loading document…"
              : "Document unavailable"}
        </span>
        <span className="text-xs text-slate-500">
          Page visibility is tracked for this link
        </span>
      </div>

      {status === "loading" ? (
        <div
          role="status"
          className="flex min-h-64 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-8 text-sm text-slate-600"
        >
          Rendering PDF…
        </div>
      ) : null}

      {status === "error" ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800"
        >
          <p className="font-medium">Could not load the PDF</p>
          <p className="mt-1">{error ?? "Please try again."}</p>
          <button
            type="button"
            onClick={() => setAttempt((value) => value + 1)}
            className="btn-secondary mt-4"
          >
            Retry
          </button>
        </div>
      ) : null}

      <div
        ref={containerRef}
        className={`space-y-6 ${status === "ready" ? "" : "hidden"}`}
      />
    </div>
  );
}
