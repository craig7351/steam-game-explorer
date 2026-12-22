import { useEffect, useRef, useState } from "react";
import type Hls from "hls.js";
import { VolumeX, Volume2 } from "lucide-react";

function clock(seconds: number) {
  const t = Math.floor(seconds);
  return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0");
}

export function Trailer({
  defaultSound,
  url,
  fallback,
}: {
  defaultSound: boolean;
  url: string;
  fallback: () => void;
}) {
  const [volume, setVolume] = useState(
    () => Number(localStorage.getItem("ge.volume")) || 0.45,
  );
  const [muted, setMuted] = useState(
    () =>
      (sessionStorage.getItem("ge.sound") ?? (defaultSound ? "on" : "off")) !==
      "on",
  );
  function adjust(off: boolean, level = volume) {
    const v = ref.current;
    if (!v) return;
    v.volume = level;
    v.muted = off;
    setMuted(off);
    sessionStorage.setItem("ge.sound", off ? "off" : "on");
    if (level > 0) {
      setVolume(level);
      localStorage.setItem("ge.volume", String(level));
    }
    if (v.paused && !off) void v.play().catch(() => adjust(true));
  }
  const ref = useRef<HTMLVideoElement>(null);
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  const [draft, setDraft] = useState<number | null>(null);
  const dragging = useRef(false);
  const shown = Math.min(duration, draft ?? position);

  function seek(seconds: number) {
    const video = ref.current;
    if (!video || !duration) return;
    const target = Math.max(0, Math.min(seconds, duration));
    video.currentTime = target;
    setPosition(target);
  }

  function endDrag() {
    dragging.current = false;
    setDraft(null);
  }

  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const video = ref.current!;
    setDuration(0);
    setPosition(0);
    setPlaying(false);
    endDrag();
    let stream: Hls | undefined;
    let disposed = false;
    let timeout = 0;
    function fail() {
      if (!disposed) fallback();
    }
    function waiting() {
      clearTimeout(timeout);
      timeout = window.setTimeout(fail, 8500);
    }
    function ready() {
      clearTimeout(timeout);
      setPlaying(true);
    }
    video.volume = volume;
    video.muted = muted;
    video.addEventListener("playing", ready);
    video.addEventListener("waiting", waiting);
    video.addEventListener("error", fail);
    waiting();
    async function start() {
      if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = url;
      } else {
        const { default: Hls } = await import("hls.js");
        if (disposed) return;
        if (!Hls.isSupported()) return fail();
        stream = new Hls({
          capLevelToPlayerSize: true,
          maxBufferLength: 6,
          maxMaxBufferLength: 12,
          backBufferLength: 3,
        });
        stream.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal) fail();
        });
        stream.attachMedia(video);
        stream.loadSource(url);
      }
      try {
        await video.play();
      } catch (err) {
        if (
          disposed ||
          !(err instanceof DOMException) ||
          err.name !== "NotAllowedError"
        )
          throw err;
        adjust(true);
        await video.play();
      }
    }
    start().catch(fail);
    return () => {
      disposed = true;
      clearTimeout(timeout);
      video.removeEventListener("playing", ready);
      video.removeEventListener("waiting", waiting);
      video.removeEventListener("error", fail);
      video.pause();
      stream?.destroy();
      video.removeAttribute("src");
      video.load();
    };
  }, [url, fallback]);
  return (
    <>
      <video
        ref={ref}
        className={playing ? "playing" : ""}
        muted={muted}
        playsInline
        loop
        aria-label="遊戲預告片"
        onDurationChange={(e) => {
          const length = e.currentTarget.duration;
          setDuration(Number.isFinite(length) && length > 0 ? length : 0);
        }}
        onTimeUpdate={(e) => setPosition(e.currentTarget.currentTime)}
      />
      <div className="mediaState audioBar">
        <button
          aria-label={muted ? "開啟聲音" : "靜音"}
          onClick={() => adjust(!muted)}
        >
          {muted ? <VolumeX /> : <Volume2 />}
          {!playing ? "載入影片中…" : muted ? "開啟聲音" : "靜音"}
        </button>
        <input
          aria-label="預告片音量"
          type="range"
          min="0"
          max="1"
          step="0.01"
          value={muted ? 0 : volume}
          onChange={(e) => adjust(!+e.target.value, +e.target.value)}
        />
        <span className="trailerTime">
          {clock(shown)} / {duration ? clock(duration) : "--:--"}
        </span>
        <input
          className="timeline"
          aria-label="預告片進度"
          aria-valuetext={clock(shown) + " / " + clock(duration)}
          type="range"
          min={0}
          max={duration || 1}
          disabled={!duration}
          step="any"
          value={shown}
          style={{
            backgroundSize:
              (duration ? (100 * shown) / duration : 0) + "% 4px,100% 4px",
          }}
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return;
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            setDraft(shown);
          }}
          onChange={(e) => {
            const seconds = e.currentTarget.valueAsNumber;
            if (dragging.current) setDraft(seconds);
            else seek(seconds);
          }}
          onPointerUp={(e) => {
            if (!dragging.current || !e.isPrimary) return;
            seek(e.currentTarget.valueAsNumber);
            endDrag();
          }}
          onPointerCancel={endDrag}
          onLostPointerCapture={endDrag}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
              e.preventDefault();
              seek(
                (ref.current?.currentTime ?? shown) +
                  (e.key === "ArrowLeft" ? -5 : 5),
              );
            }
          }}
        />
      </div>
    </>
  );
}
