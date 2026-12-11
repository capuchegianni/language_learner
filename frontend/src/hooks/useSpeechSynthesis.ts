import { useState, useCallback, useEffect, useRef } from 'react';
import { api } from '../services/api';

export interface UseSpeechSynthesisOptions {
  defaultVoiceCode?: string;
  normalRate?: number;
  slowRate?: number;
}

export interface SpeakOptions {
  id?: string;
  voiceCode?: string;
  rate?: number;
}

export interface UseSpeechSynthesisReturn {
  speak: (text: string, options?: SpeakOptions) => void;
  stop: () => void;
  playingId: string | null;
  isSlow: boolean;
  isSupported: boolean;
  error: string | null;
  clearError: () => void;
}

interface NavigatorAudioSession {
  type: 'auto' | 'playback' | 'transient' | 'transient-solo' | 'ambient' | 'play-and-record';
}

interface NavigatorWithAudioSession extends Navigator {
  audioSession?: NavigatorAudioSession;
}

interface PitchPreservingAudioElement extends HTMLAudioElement {
  webkitPreservesPitch?: boolean;
  mozPreservesPitch?: boolean;
}

const ERROR_AUTO_DISMISS_MS = 4000;
const DEFAULT_ERROR_MESSAGE = 'Unable to play pronunciation audio. Please try again.';

const IS_MP3_AUDIO_SUPPORTED = (() => {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') {
    return false;
  }
  try {
    return new Audio().canPlayType('audio/mpeg') !== '';
  } catch {
    return false;
  }
})();

function configurePlaybackAudioSession(): void {
  if (typeof navigator === 'undefined') return;
  try {
    const nav = navigator as NavigatorWithAudioSession;
    if (nav.audioSession && nav.audioSession.type !== 'playback') {
      nav.audioSession.type = 'playback';
    }
  } catch {
    // Ignore on browsers without Web Audio Session support
  }
}

function applyPitchPreservation(audio: PitchPreservingAudioElement): void {
  if ('preservesPitch' in audio) {
    audio.preservesPitch = true;
  }
  if ('webkitPreservesPitch' in audio) {
    audio.webkitPreservesPitch = true;
  }
  if ('mozPreservesPitch' in audio) {
    audio.mozPreservesPitch = true;
  }
}

/**
 * Custom hook for backend neural TTS playback via HTML5 Audio with rate toggling and active item tracking.
 * Consecutive clicks on the same item alternate between normal (1.0x) and slow (0.65x) playback rates.
 */
export function useSpeechSynthesis(options: UseSpeechSynthesisOptions = {}): UseSpeechSynthesisReturn {
  const { defaultVoiceCode = 'ko-KR', normalRate = 1.0, slowRate = 0.65 } = options;
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [isSlow, setIsSlow] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const isSupported = IS_MP3_AUDIO_SUPPORTED;

  const lastPlayedRef = useRef<{ id: string | null; isSlow: boolean }>({
    id: null,
    isSlow: false,
  });
  const audioRef = useRef<PitchPreservingAudioElement | null>(null);
  const loadedUrlRef = useRef<string | null>(null);
  const requestIdRef = useRef<number>(0);
  const errorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearError = useCallback(() => {
    if (errorTimerRef.current) {
      clearTimeout(errorTimerRef.current);
      errorTimerRef.current = null;
    }
    setError(null);
  }, []);

  const reportError = useCallback((message: string = DEFAULT_ERROR_MESSAGE) => {
    if (errorTimerRef.current) {
      clearTimeout(errorTimerRef.current);
    }
    lastPlayedRef.current = { id: null, isSlow: false };
    setPlayingId(null);
    setIsSlow(false);
    setError(message);
    errorTimerRef.current = setTimeout(() => {
      errorTimerRef.current = null;
      setError(null);
    }, ERROR_AUTO_DISMISS_MS);
  }, []);

  const stop = useCallback(() => {
    requestIdRef.current += 1;
    const audio = audioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.onloadedmetadata = null;
      audio.pause();
    }
    lastPlayedRef.current = { id: null, isSlow: false };
    setPlayingId(null);
    setIsSlow(false);
  }, []);

  const speak = useCallback(
    (text: string, speakOptions: SpeakOptions = {}) => {
      if (!IS_MP3_AUDIO_SUPPORTED) {
        reportError('Audio playback is not supported in this browser.');
        return;
      }

      const trimmedText = text.trim();
      if (!trimmedText) return;

      const requestId = ++requestIdRef.current;
      clearError();
      configurePlaybackAudioSession();

      let audio = audioRef.current;
      if (!audio) {
        audio = new Audio() as PitchPreservingAudioElement;
        audio.preload = 'auto';
        audio.crossOrigin = 'use-credentials';
        audioRef.current = audio;
      } else {
        audio.onended = null;
        audio.onerror = null;
        audio.onloadedmetadata = null;
        audio.pause();
      }

      const itemId = speakOptions.id || trimmedText;
      const last = lastPlayedRef.current;
      const willPlaySlow =
        speakOptions.rate !== undefined
          ? speakOptions.rate <= slowRate
          : last.id === itemId && !last.isSlow;

      const rate = speakOptions.rate ?? (willPlaySlow ? slowRate : normalRate);
      const voiceCode = speakOptions.voiceCode || defaultVoiceCode;
      const ttsUrl = api.getTtsAudioUrl(trimmedText, voiceCode);

      lastPlayedRef.current = { id: itemId, isSlow: willPlaySlow };
      setIsSlow(willPlaySlow);
      setPlayingId(itemId);

      const canReuseLoadedAudio =
        loadedUrlRef.current === ttsUrl &&
        audio.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
        !audio.error;

      if (canReuseLoadedAudio) {
        audio.currentTime = 0;
      } else {
        loadedUrlRef.current = ttsUrl;
        audio.src = ttsUrl;
      }

      applyPitchPreservation(audio);
      audio.defaultPlaybackRate = rate;
      audio.playbackRate = rate;

      audio.onloadedmetadata = () => {
        if (requestIdRef.current !== requestId || !audio) return;
        applyPitchPreservation(audio);
        audio.defaultPlaybackRate = rate;
        audio.playbackRate = rate;
      };

      audio.onended = () => {
        if (requestIdRef.current !== requestId) return;
        setPlayingId((curr) => (curr === itemId ? null : curr));
        setIsSlow(false);
      };

      audio.onerror = () => {
        if (requestIdRef.current !== requestId) return;
        loadedUrlRef.current = null;
        reportError();
      };

      const playPromise = audio.play();
      if (playPromise !== undefined) {
        playPromise.catch((err: unknown) => {
          if (requestIdRef.current !== requestId) return;
          if (err instanceof DOMException && err.name === 'AbortError') {
            setPlayingId((curr) => (curr === itemId ? null : curr));
            setIsSlow(false);
            return;
          }
          loadedUrlRef.current = null;
          reportError();
        });
      }
    },
    [defaultVoiceCode, normalRate, slowRate, clearError, reportError],
  );

  useEffect(() => {
    return () => {
      requestIdRef.current += 1;
      if (errorTimerRef.current) {
        clearTimeout(errorTimerRef.current);
        errorTimerRef.current = null;
      }
      const audio = audioRef.current;
      if (audio) {
        audio.onended = null;
        audio.onerror = null;
        audio.onloadedmetadata = null;
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
      audioRef.current = null;
      loadedUrlRef.current = null;
    };
  }, []);

  return {
    speak,
    stop,
    playingId,
    isSlow,
    isSupported,
    error,
    clearError,
  };
}
