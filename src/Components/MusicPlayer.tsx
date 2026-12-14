
"use client";

import { useEffect, useState } from "react";
import {
  isGameAudioMuted,
  setGameAudioMuted,
} from "@/lib/gameAudio";

export default function MusicPlayer() {
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    setMuted(isGameAudioMuted());

    const handleMuteChange = (event: Event) => {
      const customEvent = event as CustomEvent<{ muted: boolean }>;
      setMuted(customEvent.detail.muted);
    };

    window.addEventListener("game-audio-mute-change", handleMuteChange);

    return () => {
      window.removeEventListener(
        "game-audio-mute-change",
        handleMuteChange
      );
    };
  }, []);

  function toggleMute() {
    const nextMuted = !muted;
    setGameAudioMuted(nextMuted);
    setMuted(nextMuted);
  }

  return (
    <button
      type="button"
      onClick={toggleMute}
      className="music-toggle"
      aria-label={muted ? "Unmute game audio" : "Mute game audio"}
      title={muted ? "Unmute game audio" : "Mute game audio"}
    >
      {muted ? "🔇" : "🔊"}
    </button>
  );
}
