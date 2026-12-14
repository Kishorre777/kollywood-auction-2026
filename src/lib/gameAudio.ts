
let muted = false;
const activeAudio = new Set<HTMLAudioElement>();

export function isGameAudioMuted() {
  return muted;
}

export function setGameAudioMuted(value: boolean) {
  muted = value;

  activeAudio.forEach((audio) => {
    if (value) {
      audio.pause();
    } else {
      audio.play().catch(() => {});
    }
  });

  window.dispatchEvent(
    new CustomEvent("game-audio-mute-change", {
      detail: { muted },
    })
  );
}

export function playGameAudio(
  src: string,
  volume = 0.85
): HTMLAudioElement | null {
  if (muted) return null;

  const audio = new Audio(src);
  audio.volume = volume;

  activeAudio.add(audio);

  audio.addEventListener("ended", () => {
    activeAudio.delete(audio);
  });

  audio.addEventListener("error", () => {
    activeAudio.delete(audio);
  });

  audio.play().catch((error) => {
    activeAudio.delete(audio);
    console.warn("Game audio could not play:", error);
  });

  return audio;
}
