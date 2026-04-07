import { useState, useRef, useCallback, useEffect } from "react";

export type ConnectionState =
  | "idle"
  | "connecting"
  | "waiting_hermes"
  | "connected"
  | "error"
  | "disconnected";

export interface Message {
  id: string;
  role: "user" | "hermes";
  content: string;
  type: "text" | "audio_transcript" | "status";
  timestamp: Date;
}

interface UseVoiceChatOptions {
  hermesUrl: string;
}

interface UseVoiceChatReturn {
  connectionState: ConnectionState;
  isRecording: boolean;
  messages: Message[];
  error: string | null;
  connect: () => void;
  disconnect: () => void;
  startRecording: () => void;
  stopRecording: () => void;
  sendTextMessage: (text: string) => void;
  clearMessages: () => void;
  audioLevel: number;
}

let messageCounter = 0;
function nextId() {
  return `msg-${++messageCounter}-${Date.now()}`;
}

export function useVoiceChat({ hermesUrl }: UseVoiceChatOptions): UseVoiceChatReturn {
  const [connectionState, setConnectionState] = useState<ConnectionState>("idle");
  const [isRecording, setIsRecording] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioQueueRef = useRef<AudioBuffer[]>([]);
  const isPlayingRef = useRef(false);
  const playbackContextRef = useRef<AudioContext | null>(null);

  const addMessage = useCallback((msg: Omit<Message, "id" | "timestamp">) => {
    setMessages((prev) => [
      ...prev,
      { ...msg, id: nextId(), timestamp: new Date() },
    ]);
  }, []);

  const playAudioBuffer = useCallback(async (buffer: ArrayBuffer) => {
    if (!playbackContextRef.current) {
      playbackContextRef.current = new AudioContext();
    }
    const ctx = playbackContextRef.current;
    try {
      const decoded = await ctx.decodeAudioData(buffer);
      audioQueueRef.current.push(decoded);
      if (!isPlayingRef.current) {
        playNextInQueue(ctx);
      }
    } catch {
    }
  }, []);

  function playNextInQueue(ctx: AudioContext) {
    if (audioQueueRef.current.length === 0) {
      isPlayingRef.current = false;
      return;
    }
    isPlayingRef.current = true;
    const buf = audioQueueRef.current.shift()!;
    const source = ctx.createBufferSource();
    source.buffer = buf;
    source.connect(ctx.destination);
    source.onended = () => playNextInQueue(ctx);
    source.start();
  }

  const trackAudioLevel = useCallback(() => {
    if (!analyserRef.current) return;
    const data = new Uint8Array(analyserRef.current.frequencyBinCount);
    analyserRef.current.getByteFrequencyData(data);
    const avg = data.reduce((sum, v) => sum + v, 0) / data.length;
    setAudioLevel(avg / 255);
    animFrameRef.current = requestAnimationFrame(trackAudioLevel);
  }, []);

  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    setError(null);
    setConnectionState("connecting");

    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${proto}//${window.location.host}/ws/voice?hermesUrl=${encodeURIComponent(hermesUrl)}`;

    const ws = new WebSocket(wsUrl);
    ws.binaryType = "arraybuffer";
    wsRef.current = ws;

    ws.onopen = () => {
      setConnectionState("waiting_hermes");
      addMessage({ role: "hermes", content: "Connecting to Hermes Agent...", type: "status" });
    };

    ws.onmessage = (event) => {
      if (typeof event.data === "string") {
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(event.data);
        } catch {
          addMessage({ role: "hermes", content: event.data, type: "text" });
          return;
        }

        const type = parsed.type as string;

        if (type === "hermes_connected") {
          setConnectionState("connected");
          addMessage({ role: "hermes", content: "Connected! Start speaking or type a message.", type: "status" });
        } else if (type === "hermes_disconnected") {
          setConnectionState("disconnected");
          addMessage({ role: "hermes", content: "Hermes Agent disconnected.", type: "status" });
        } else if (type === "error") {
          const msg = (parsed.message as string) ?? "Unknown error";
          setError(msg);
          setConnectionState("error");
          addMessage({ role: "hermes", content: `Error: ${msg}`, type: "status" });
        } else if (type === "transcript" || type === "text") {
          const role = (parsed.role as string) === "user" ? "user" : "hermes";
          addMessage({ role, content: parsed.content as string, type: "text" });
        } else if (type === "assistant_transcript" || type === "input_transcript") {
          const role = type === "input_transcript" ? "user" : "hermes";
          const content = (parsed.transcript as string) ?? (parsed.content as string) ?? "";
          if (content) {
            addMessage({ role, content, type: "audio_transcript" });
          }
        } else {
          const content = (parsed.content as string) ?? (parsed.message as string) ?? JSON.stringify(parsed);
          if (content) {
            addMessage({ role: "hermes", content, type: "text" });
          }
        }
      } else {
        playAudioBuffer(event.data as ArrayBuffer);
      }
    };

    ws.onerror = () => {
      setConnectionState("error");
      setError("WebSocket connection failed");
    };

    ws.onclose = () => {
      if (connectionState !== "error") {
        setConnectionState("disconnected");
      }
      wsRef.current = null;
    };
  }, [hermesUrl, addMessage, playAudioBuffer, connectionState]);

  const disconnect = useCallback(() => {
    wsRef.current?.close();
    wsRef.current = null;
    stopRecordingInternal();
    setConnectionState("idle");
    setIsRecording(false);
  }, []);

  function stopRecordingInternal() {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (mediaRecorderRef.current?.state !== "inactive") {
      mediaRecorderRef.current?.stop();
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    audioContextRef.current?.close();
    audioContextRef.current = null;
    analyserRef.current = null;
    setAudioLevel(0);
  }

  const startRecording = useCallback(async () => {
    if (isRecording) return;
    if (connectionState !== "connected") return;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const ctx = new AudioContext();
      audioContextRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyserRef.current = analyser;

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "audio/ogg;codecs=opus";

      const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 16000 });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0 && wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(e.data);
        }
      };

      recorder.start(100);
      setIsRecording(true);
      trackAudioLevel();
    } catch (err) {
      setError("Microphone access denied. Please allow microphone permissions.");
    }
  }, [isRecording, connectionState, trackAudioLevel]);

  const stopRecording = useCallback(() => {
    stopRecordingInternal();
    setIsRecording(false);
  }, []);

  const sendTextMessage = useCallback(
    (text: string) => {
      if (!text.trim()) return;
      if (wsRef.current?.readyState !== WebSocket.OPEN) return;
      wsRef.current.send(JSON.stringify({ type: "text", content: text }));
      addMessage({ role: "user", content: text, type: "text" });
    },
    [addMessage],
  );

  const clearMessages = useCallback(() => setMessages([]), []);

  useEffect(() => {
    return () => {
      wsRef.current?.close();
      stopRecordingInternal();
      playbackContextRef.current?.close();
    };
  }, []);

  return {
    connectionState,
    isRecording,
    messages,
    error,
    connect,
    disconnect,
    startRecording,
    stopRecording,
    sendTextMessage,
    clearMessages,
    audioLevel,
  };
}
