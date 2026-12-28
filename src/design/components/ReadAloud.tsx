/**
 * The tutorial's narration: each step read in the VAYIKRa app's narrator voice (the recordings are in
 * public/audio/tutorial, one per paragraph, listed in tutorialAudio.json). Any other passage is read
 * by the device's own voice, where it has one.
 */
import tutorial from '../../features/games/word-match/tutorialAudio.json';
import { STEPS, stepSpoken } from '../../features/games/word-match/tutorialSteps';
import { getGameVolume } from '../../lib/gameVolume';

const FILES: Record<string, string[]> = Object.fromEntries(STEPS.map((s) => [stepSpoken(s), (tutorial as Record<string, string[]>)[s.key] ?? []]));

let stop: (() => void) | null = null;

export function readPassage(passage: string) {
  stopReading();
  const files = FILES[passage];
  if (files?.length) {
    let cancelled = false;
    let audio: HTMLAudioElement | null = null;
    let wait = 0;
    const play = (i: number) => {
      if (cancelled || i >= files.length) return;
      audio = new Audio(`audio/tutorial/${files[i]}.mp3`);
      audio.volume = Math.max(0, Math.min(1, getGameVolume().voice));
      audio.onended = () => {
        wait = window.setTimeout(() => play(i + 1), 450);
      };
      void audio.play().catch(() => {});
    };
    play(0);
    stop = () => {
      cancelled = true;
      window.clearTimeout(wait);
      audio?.pause();
    };
    return;
  }
  if (typeof speechSynthesis !== 'undefined') {
    speechSynthesis.speak(new SpeechSynthesisUtterance(passage.replace(/\n+/g, ' ')));
    stop = () => speechSynthesis.cancel();
  }
}

/** Stop whatever is being read. */
export function stopReading() {
  stop?.();
  stop = null;
}
