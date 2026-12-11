// Homepage Stories: circular thumbnails near the top of the homepage
// (Instagram-style) and a full-screen viewer with progress bars,
// next/previous navigation and automatic progression. Stories come from
// the admin-managed `stories` table via listStories; they stay live
// until the admin hides or deletes them — nothing expires on its own.
// Watching a story records one view (recordStoryView); the count is
// shown only to the admin, never here on the storefront.

import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  ShoppingBag,
  X,
} from "lucide-react";
import { api, type ApiResponse } from "./api";
import { img } from "./images";
import { useStore } from "./context/store";

type Story = ApiResponse<typeof api, "listStories">["stories"][number];

const IMAGE_DURATION_MS = 5000;
const SEEN_KEY = "yjh-seen-stories";

function readSeen(): number[] {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((n): n is number => typeof n === "number")
      : [];
  } catch {
    return [];
  }
}

function storySrc(story: Story): string {
  return story.mediaUrl || img(story.mediaKey);
}

/**
 * The picture inside a story circle (and the viewer's avatar).
 * A video story must show its own first frame here, Instagram-style:
 * pointing an <img> at a video file renders a broken-image icon, which
 * looks like the story failed to load even though tapping it plays
 * fine. So videos render as a muted <video> seeked just past the
 * start, and any media that fails to load falls back to a champagne
 * placeholder instead of a broken icon.
 */
function StoryThumb({
  story,
  className,
}: {
  story: Story;
  className: string;
}) {
  const src = storySrc(story);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  // If an uploaded/linked image fails, fall back to the library
  // picture (when the story has one) before giving up.
  const fallbackSrc =
    story.mediaUrl && story.mediaKey ? img(story.mediaKey) : null;
  const effectiveSrc =
    failedSrc === src && fallbackSrc ? fallbackSrc : src;
  const failed = failedSrc !== null && failedSrc === effectiveSrc;

  if (failed || !effectiveSrc) {
    return (
      <span
        aria-hidden
        className={`flex items-center justify-center rounded-full bg-gradient-to-tr from-[#e8dcc4] via-[#f3ead8] to-[#e3cfae] text-[#a98850] ${className}`}
      >
        <Play size={18} />
      </span>
    );
  }

  if (story.mediaType === "video") {
    return (
      <video
        key={effectiveSrc}
        src={effectiveSrc}
        muted
        playsInline
        preload="metadata"
        aria-hidden
        tabIndex={-1}
        onLoadedMetadata={(e) => {
          // Seek a touch into the clip so the circle shows a real
          // frame instead of a blank/black first frame.
          const v = e.currentTarget;
          if (v.duration > 0.2 && v.currentTime === 0) {
            try {
              v.currentTime = 0.1;
            } catch {
              // seeking unsupported — the first frame still shows
            }
          }
        }}
        onError={() => setFailedSrc(effectiveSrc)}
        className={`block rounded-full bg-[#f1ede5] object-cover ${className}`}
      />
    );
  }

  return (
    <img
      key={effectiveSrc}
      src={effectiveSrc}
      alt=""
      onError={() => setFailedSrc(effectiveSrc)}
      className={`block rounded-full bg-[#f1ede5] object-cover ${className}`}
    />
  );
}

function StoryViewer({
  stories,
  startIndex,
  onClose,
  onSeen,
}: {
  stories: Story[];
  startIndex: number;
  onClose: () => void;
  onSeen: (id: number) => void;
}) {
  const { navigate } = useStore();
  const [index, setIndex] = useState(startIndex);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  // One view per story per opening of the viewer: tapping back and
  // forth inside the viewer does not inflate the admin's count.
  const countedRef = useRef<Set<number>>(new Set());
  const story = stories[index];

  const goTo = useCallback(
    (next: number) => {
      if (next < 0) return;
      if (next >= stories.length) {
        onClose();
        return;
      }
      setIndex(next);
      setProgress(0);
      setPaused(false);
    },
    [stories.length, onClose],
  );

  // Mark each story seen as it opens, and record one view for the
  // admin's count (never displayed on the storefront).
  useEffect(() => {
    if (!story) return;
    onSeen(story.id);
    if (!countedRef.current.has(story.id)) {
      countedRef.current.add(story.id);
      void api.recordStoryView({ id: story.id }).catch(() => undefined);
    }
  }, [story, onSeen]);

  // Automatic progression for image stories.
  useEffect(() => {
    if (!story || story.mediaType !== "image" || paused) return;
    const started = Date.now() - progress * IMAGE_DURATION_MS;
    const t = window.setInterval(() => {
      const p = (Date.now() - started) / IMAGE_DURATION_MS;
      if (p >= 1) {
        window.clearInterval(t);
        goTo(index + 1);
      } else {
        setProgress(p);
      }
    }, 50);
    return () => window.clearInterval(t);
    // progress is read once to resume after a pause; the interval owns it after that
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story, index, paused, goTo]);

  // Keep the video in step with the pause toggle.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (paused) v.pause();
    else void v.play().catch(() => undefined);
  }, [paused, index]);

  // Keyboard navigation.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") goTo(index + 1);
      if (e.key === "ArrowLeft") goTo(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, goTo, onClose]);

  if (!story) return null;
  const src = storySrc(story);

  const openLink = () => {
    if (story.linkType === "product" && story.linkSlug) {
      onClose();
      navigate({ name: "product", slug: story.linkSlug });
    } else if (story.linkType === "category") {
      onClose();
      navigate({ name: "shop", category: story.linkSlug || undefined });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Story: ${story.title}`}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#14110d]/95"
    >
      <div className="relative flex h-full w-full flex-col sm:h-[92vh] sm:max-w-[430px] sm:overflow-hidden sm:rounded-sm sm:shadow-2xl">
        {/* media */}
        {story.mediaType === "video" ? (
          <video
            key={story.id}
            ref={videoRef}
            src={src}
            autoPlay
            playsInline
            className="absolute inset-0 h-full w-full object-cover"
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (v.duration > 0) setProgress(v.currentTime / v.duration);
            }}
            onEnded={() => goTo(index + 1)}
          />
        ) : (
          <img
            key={story.id}
            src={src}
            alt={story.title}
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/55 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-black/60 to-transparent" />

        {/* tap zones */}
        <button
          type="button"
          aria-label="Previous story"
          onClick={() => goTo(index - 1)}
          className="absolute inset-y-0 left-0 w-1/3 cursor-default"
        />
        <button
          type="button"
          aria-label="Next story"
          onClick={() => goTo(index + 1)}
          className="absolute inset-y-0 right-0 w-1/3 cursor-default"
        />

        {/* top bar: progress + title + controls */}
        <div className="absolute inset-x-0 top-0 px-4 pt-4 pt-safe">
          <div className="flex gap-1.5" aria-hidden>
            {stories.map((s, i) => (
              <span key={s.id} className="h-0.5 flex-1 overflow-hidden rounded bg-white/35">
                <span
                  className="block h-full bg-white"
                  style={{
                    width:
                      i < index ? "100%" : i === index ? `${Math.min(100, progress * 100)}%` : "0%",
                  }}
                />
              </span>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-3">
            <span className="shrink-0 rounded-full border border-white/70">
              <StoryThumb story={story} className="h-9 w-9" />
            </span>
            <p className="min-w-0 flex-1 truncate text-sm font-medium tracking-wide text-white">
              {story.title}
            </p>
            <button
              type="button"
              aria-label={paused ? "Play story" : "Pause story"}
              onClick={() => setPaused((p) => !p)}
              className="flex h-10 w-10 items-center justify-center text-white"
            >
              {paused ? <Play size={19} /> : <Pause size={19} />}
            </button>
            <button
              type="button"
              aria-label="Close stories"
              onClick={onClose}
              className="flex h-10 w-10 items-center justify-center text-white"
            >
              <X size={22} />
            </button>
          </div>
        </div>

        {/* desktop chevrons */}
        {index > 0 && (
          <button
            type="button"
            aria-label="Previous story"
            onClick={() => goTo(index - 1)}
            className="absolute left-3 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-white transition hover:bg-black/55 sm:flex"
          >
            <ChevronLeft size={20} />
          </button>
        )}
        {index < stories.length - 1 && (
          <button
            type="button"
            aria-label="Next story"
            onClick={() => goTo(index + 1)}
            className="absolute right-3 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-white transition hover:bg-black/55 sm:flex"
          >
            <ChevronRight size={20} />
          </button>
        )}

        {/* caption + link */}
        <div className="absolute inset-x-0 bottom-0 px-5 pb-6 pb-safe">
          {story.caption && (
            <p className="max-w-md text-[15px] font-light leading-relaxed text-white">
              {story.caption}
            </p>
          )}
          {story.linkType !== "none" && story.linkSlug && (
            <button
              type="button"
              onClick={openLink}
              className="mt-4 inline-flex items-center gap-2 bg-[#faf8f4] px-6 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#29251f] transition hover:bg-[#c5a46d] hover:text-white"
            >
              <ShoppingBag size={14} />
              {story.linkType === "product"
                ? `Shop ${story.linkLabel || "this piece"}`
                : `Shop ${story.linkLabel || "the collection"}`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function StoriesSection() {
  const storiesQuery = useQuery({
    queryKey: ["stories"],
    queryFn: () => api.listStories({}),
  });
  const stories = storiesQuery.data?.stories ?? [];
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [seen, setSeen] = useState<number[]>(() => readSeen());

  const markSeen = useCallback((id: number) => {
    setSeen((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      try {
        localStorage.setItem(SEEN_KEY, JSON.stringify(next));
      } catch {
        // storage unavailable — seen state simply won't persist
      }
      return next;
    });
  }, []);

  if (stories.length === 0) return null;

  return (
    <section aria-label="Stories" className="border-b border-[#e8e2d8] bg-[#faf8f4]/75">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <ul className="flex gap-4 overflow-x-auto py-5 sm:gap-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {stories.map((story, i) => {
            const isSeen = seen.includes(story.id);
            return (
              <li key={story.id} className="shrink-0">
                <button
                  type="button"
                  onClick={() => setOpenIndex(i)}
                  aria-label={`Watch story: ${story.title}`}
                  className="group flex w-[72px] flex-col items-center gap-1.5 sm:w-20"
                >
                  <span
                    className={`rounded-full p-[3px] transition ${
                      isSeen
                        ? "bg-[#e6e1d6]"
                        : "bg-gradient-to-tr from-[#392d29] via-[#702f43] to-[#c19a55]"
                    }`}
                  >
                    <span className="relative block rounded-full bg-[#faf8f4] p-[2px]">
                      <StoryThumb
                        story={story}
                        className={`h-14 w-14 transition group-hover:scale-[1.03] sm:h-16 sm:w-16 ${isSeen ? "opacity-55 grayscale-[35%]" : ""}`}
                      />
                      {story.mediaType === "video" && (
                        <span
                          aria-hidden
                          className="absolute bottom-0.5 right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#29251f]/85 text-[#faf8f4] ring-2 ring-[#faf8f4]"
                        >
                          <Play size={10} className="ml-px" />
                        </span>
                      )}
                    </span>
                  </span>
                  <span className={`w-full truncate text-center text-[11px] ${isSeen ? "font-light text-[#a79c8a]" : "font-medium text-[#29251f]"}`}>
                    {story.title}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {openIndex !== null && (
        <StoryViewer
          stories={stories}
          startIndex={openIndex}
          onClose={() => setOpenIndex(null)}
          onSeen={markSeen}
        />
      )}
    </section>
  );
}
