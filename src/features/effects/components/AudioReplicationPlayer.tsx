"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

import { Icon } from "@/components/common/Icon";
import { useT } from "@/i18n/client";
import { cn } from "@/lib/utils";
import {
  describePlaybackPosition,
  formatPlaybackTime,
  getPlaybackProgressRatio,
} from "./audioPlaybackTime";

type LoadState = "idle" | "loading" | "ready" | "error";

const mountedPlayers = new Set<HTMLAudioElement>();

function pauseOtherPlayers(active: HTMLAudioElement) {
  mountedPlayers.forEach((player) => {
    if (player !== active && !player.paused) {
      player.pause();
    }
  });
}

function readDuration(audio: HTMLAudioElement) {
  return Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : null;
}

interface AudioReplicationPlayerProps {
  src: string;
  label: string;
  /** Stored length in seconds, shown until the file itself loads. */
  knownDuration?: number;
  className?: string;
}

export function AudioReplicationPlayer({ src, label, knownDuration, className }: AudioReplicationPlayerProps) {
  const t = useT();
  const audioRef = useRef<HTMLAudioElement>(null);
  const [loadState, setLoadState] = useState<LoadState>("idle");
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [hasEnded, setHasEnded] = useState(false);
  const [duration, setDuration] = useState<number | null>(null);
  const [currentTime, setCurrentTime] = useState(0);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }

    mountedPlayers.add(audio);
    setLoadState("idle");
    setIsPlaying(false);
    setIsBuffering(false);
    setHasEnded(false);
    setDuration(null);
    setCurrentTime(0);

    return () => {
      mountedPlayers.delete(audio);
      if (audio.hasAttribute("src")) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
    };
  }, [src]);

  const handleToggle = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }

    if (audio.paused) {
      if (!audio.hasAttribute("src")) {
        audio.src = src;
        setLoadState("loading");
        setIsBuffering(true);
      }
      if (audio.ended) {
        audio.currentTime = 0;
        setCurrentTime(0);
      }
      pauseOtherPlayers(audio);
      void audio.play().catch((error: unknown) => {
        if (audioRef.current !== audio || audio.getAttribute("src") !== src) return;
        if (error instanceof DOMException && error.name === "AbortError") return;
        setLoadState("error");
        setIsPlaying(false);
        setIsBuffering(false);
      });
      return;
    }

    audio.pause();
  }, [src]);

  const handleSeek = useCallback((value: number) => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }

    audio.currentTime = value;
    setCurrentTime(value);
    setHasEnded(false);
  }, []);

  const hasDuration = duration !== null;
  const progress = getPlaybackProgressRatio(currentTime, duration);
  const progressOffset = `calc(0.375rem + (100% - 0.75rem) * ${progress.toFixed(5)})`;
  const isFailed = loadState === "error";

  const transportIcon = isFailed
    ? "lucide:triangle-alert"
    : isBuffering
      ? "lucide:loader-circle"
      : hasEnded
        ? "lucide:rotate-ccw"
        : isPlaying
          ? "lucide:pause"
          : "lucide:play";

  const transportLabel = isFailed
    ? t("{{title}} could not be loaded", { title: label })
    : hasEnded
      ? t("Replay {{title}}", { title: label })
      : isPlaying
        ? t("Pause {{title}}", { title: label })
        : t("Play {{title}}", { title: label });

  return (
    <div
      className={cn("flex items-center gap-3", className)}
      role="group"
      aria-label={label}
      aria-busy={isBuffering || loadState === "loading" || undefined}
    >
      <audio
        ref={audioRef}
        preload="none"
        onLoadedMetadata={(event) => {
          setLoadState("ready");
          setDuration(readDuration(event.currentTarget));
        }}
        onDurationChange={(event) => setDuration(readDuration(event.currentTarget))}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onPlay={(event) => {
          pauseOtherPlayers(event.currentTarget);
          setIsPlaying(true);
          setHasEnded(false);
        }}
        onPlaying={() => setIsBuffering(false)}
        onWaiting={() => setIsBuffering(true)}
        onPause={() => {
          setIsPlaying(false);
          setIsBuffering(false);
        }}
        onEnded={() => {
          setIsPlaying(false);
          setIsBuffering(false);
          setHasEnded(true);
        }}
        onError={() => {
          setLoadState("error");
          setIsPlaying(false);
          setIsBuffering(false);
        }}
      >
        <track kind="captions" />
        <a href={src}>{t("Download {{filename}}", { filename: label })}</a>
      </audio>

      <button
        type="button"
        onClick={handleToggle}
        disabled={isFailed}
        aria-label={transportLabel}
        aria-description={isBuffering && !isFailed ? t("Loading media") : undefined}
        title={transportLabel}
        className={cn(
          "theme-control-pill inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full",
          isFailed && "cursor-not-allowed opacity-60",
        )}
      >
        <span key={transportIcon} aria-hidden="true" className="theme-feedback-enter inline-flex">
          <Icon
            icon={transportIcon}
            size={20}
            className={cn(
              isFailed ? "theme-icon-danger" : "theme-icon-accent",
              isBuffering && !isFailed && "animate-spin motion-reduce:animate-none",
            )}
          />
        </span>
      </button>

      <div className="min-w-0 flex-1">
        {isFailed ? (
          <p role="alert" className="theme-text-secondary text-xs leading-5">
            This clip could not be loaded.{" "}
            <a
              href={src}
              className="theme-accent-heading theme-focus-ring transition-opacity hover:opacity-90"
            >
              Open the file directly
            </a>
            .
          </p>
        ) : (
          <div dir="ltr">
            <div className="group/audio-scrubber relative flex h-5 items-center [@media(pointer:coarse)]:min-h-11">
              <input
                type="range"
                min={0}
                max={hasDuration ? duration : 0}
                step="any"
                value={hasDuration ? Math.min(currentTime, duration) : 0}
                disabled={!hasDuration}
                onChange={(event) => handleSeek(Number(event.currentTarget.value))}
                aria-label={t("Seek")}
                aria-valuetext={describePlaybackPosition(currentTime, duration)}
                className="theme-audio-scrubber-input peer absolute inset-0 z-10 h-full w-full cursor-pointer appearance-none bg-transparent opacity-0 outline-none disabled:cursor-not-allowed"
              />
              <div
                aria-hidden="true"
                style={{ "--audio-progress": progressOffset } as CSSProperties}
                className={cn(
                  "pointer-events-none absolute inset-x-0 h-1.5 rounded-full",
                  "theme-peer-focus-ring",
                  !hasDuration && "opacity-60",
                )}
              >
                <div
                  className={cn(
                    "theme-audio-scrubber-track absolute inset-0 scale-y-[0.6] rounded-full transition-transform duration-fast motion-reduce:transition-none",
                    hasDuration && "[@media(hover:hover)]:group-hover/audio-scrubber:scale-y-100 group-focus-within/audio-scrubber:scale-y-100",
                  )}
                >
                  <div className="theme-audio-scrubber-fill h-full w-[var(--audio-progress)] rounded-full" />
                </div>
                <span
                  className={cn(
                    "theme-audio-scrubber-thumb absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full left-[var(--audio-progress)] opacity-0 transition-opacity duration-fast motion-reduce:transition-none",
                    hasDuration && "[@media(hover:hover)]:group-hover/audio-scrubber:opacity-100 group-focus-within/audio-scrubber:opacity-100 [@media(pointer:coarse)]:opacity-100",
                  )}
                />
              </div>
            </div>

            <div className="theme-text-faint mt-1.5 flex items-center justify-between gap-2 text-2xs tabular-nums">
              <span>{formatPlaybackTime(currentTime)}</span>
              <span>{formatPlaybackTime(duration ?? knownDuration)}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
