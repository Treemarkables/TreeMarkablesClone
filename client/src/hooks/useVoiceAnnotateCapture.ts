import { useCallback, useEffect, useRef, useState } from "react";
import {
  pickRecorderMimeType,
  prefersRecorderCapture,
  recorderFilename,
  transcribeVoiceAnnotateAudio,
} from "@/lib/voicePhotoAnnotate";

export type VoiceCaptureStatus = "idle" | "recording" | "transcribing";

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onstart: (() => void) | null;
  onresult: ((event: { results: ArrayLike<{ isFinal: boolean; 0?: { transcript?: string } }> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

function speechCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function useVoiceAnnotateCapture(onTranscript: (text: string, live: boolean) => void) {
  const [status, setStatus] = useState<VoiceCaptureStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const mimeRef = useRef("audio/webm");
  const modeRef = useRef<"speech" | "recorder" | null>(null);
  const finalSpeechRef = useRef("");

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // already stopped
      }
    });
    streamRef.current = null;
  };

  const stop = useCallback(() => {
    if (modeRef.current === "speech") {
      try {
        recognitionRef.current?.stop();
      } catch {
        // already stopped
      }
      return;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        stopTracks();
        setStatus("idle");
      }
    }
  }, []);

  const startRecorder = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      throw new Error("This browser cannot record audio. Type the instruction instead.");
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    streamRef.current = stream;
    const mimeType = pickRecorderMimeType();
    mimeRef.current = mimeType || "audio/webm";
    let recorder: MediaRecorder;
    try {
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    } catch {
      recorder = new MediaRecorder(stream);
    }
    chunksRef.current = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunksRef.current.push(event.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: mimeRef.current });
      stopTracks();
      mediaRecorderRef.current = null;
      if (blob.size < 200) {
        setStatus("idle");
        setError("The recording was too short. Hold the mic and speak the work.");
        return;
      }
      setStatus("transcribing");
      void transcribeVoiceAnnotateAudio(blob, recorderFilename(mimeRef.current))
        .then((transcript) => {
          setError(null);
          onTranscriptRef.current(transcript, false);
        })
        .catch((err: unknown) => {
          setError(err instanceof Error ? err.message : "Could not transcribe that recording.");
        })
        .finally(() => setStatus("idle"));
    };
    mediaRecorderRef.current = recorder;
    modeRef.current = "recorder";
    recorder.start();
    setStatus("recording");
  }, []);

  const startSpeech = useCallback(() => {
    const Ctor = speechCtor();
    if (!Ctor) {
      throw new Error("Speech recognition is not available. Type the instruction instead.");
    }
    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-NZ";
    finalSpeechRef.current = "";
    recognition.onstart = () => setStatus("recording");
    recognition.onresult = (event) => {
      let finals = "";
      let interim = "";
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0]?.transcript ?? "";
        if (result.isFinal) finals += text;
        else interim += text;
      }
      finalSpeechRef.current = finals;
      const live = `${finals} ${interim}`.trim();
      if (live) onTranscriptRef.current(live, true);
    };
    recognition.onerror = (event) => {
      if (event.error === "aborted" || event.error === "no-speech") return;
      setError("Could not hear that clearly. Try again, or type the instruction.");
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      setStatus("idle");
      const trimmed = finalSpeechRef.current.trim();
      if (trimmed) onTranscriptRef.current(trimmed, false);
    };
    recognitionRef.current = recognition;
    modeRef.current = "speech";
    recognition.start();
  }, []);

  const start = useCallback(async () => {
    setError(null);
    try {
      if (prefersRecorderCapture()) {
        await startRecorder();
        return;
      }
      try {
        startSpeech();
      } catch {
        await startRecorder();
      }
    } catch (err) {
      stopTracks();
      setStatus("idle");
      const message =
        err instanceof Error && /Permission|NotAllowed|denied/i.test(err.message)
          ? "Microphone permission is needed to speak the work."
          : err instanceof Error
            ? err.message
            : "Could not start the microphone.";
      setError(message);
    }
  }, [startRecorder, startSpeech]);

  const toggle = useCallback(() => {
    if (status === "recording") stop();
    else if (status === "idle") void start();
  }, [start, status, stop]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
          mediaRecorderRef.current.stop();
        }
      } catch {
        // ignore
      }
      stopTracks();
    };
  }, []);

  return { status, error, setError, start, stop, toggle };
}
