import { useState, useRef, useEffect, KeyboardEvent } from "react";
import { Mic, MicOff, Wifi, WifiOff, Send, Trash2, Settings, Radio } from "lucide-react";
import { useVoiceChat, ConnectionState, Message } from "@/hooks/useVoiceChat";
import { cn } from "@/lib/utils";

const DEFAULT_HERMES_URL = "ws://localhost:8765";

function getStateLabel(state: ConnectionState): string {
  switch (state) {
    case "idle": return "Disconnected";
    case "connecting": return "Connecting...";
    case "waiting_hermes": return "Reaching Hermes Agent...";
    case "connected": return "Connected";
    case "error": return "Connection Error";
    case "disconnected": return "Disconnected";
  }
}

function getStateDot(state: ConnectionState): string {
  switch (state) {
    case "connected": return "bg-emerald-400";
    case "connecting":
    case "waiting_hermes": return "bg-amber-400 animate-pulse";
    case "error": return "bg-red-500";
    default: return "bg-zinc-600";
  }
}

function AudioWave({ level, isRecording }: { level: number; isRecording: boolean }) {
  const bars = 20;
  return (
    <div className="flex items-center gap-[2px] h-12">
      {Array.from({ length: bars }).map((_, i) => {
        const center = (bars - 1) / 2;
        const distFromCenter = Math.abs(i - center) / center;
        const base = 0.15;
        const peak = isRecording ? Math.max(base, level * (1 - distFromCenter * 0.6)) : base;
        const height = `${Math.round(peak * 100)}%`;
        return (
          <div
            key={i}
            className={cn(
              "w-1 rounded-full transition-all",
              isRecording ? "bg-violet-400" : "bg-zinc-600",
            )}
            style={{ height }}
          />
        );
      })}
    </div>
  );
}

function MessageBubble({ msg }: { msg: Message }) {
  const isUser = msg.role === "user";
  const isStatus = msg.type === "status";

  if (isStatus) {
    return (
      <div className="flex justify-center my-1">
        <span className="text-xs text-zinc-500 italic">{msg.content}</span>
      </div>
    );
  }

  return (
    <div className={cn("flex gap-3 max-w-full", isUser ? "flex-row-reverse" : "flex-row")}>
      <div
        className={cn(
          "flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold",
          isUser ? "bg-violet-600 text-white" : "bg-zinc-800 text-violet-400",
        )}
      >
        {isUser ? "U" : "H"}
      </div>
      <div
        className={cn(
          "max-w-[75%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed",
          isUser
            ? "bg-violet-600 text-white rounded-tr-sm"
            : "bg-zinc-800 text-zinc-100 rounded-tl-sm",
        )}
        data-testid={`message-bubble-${msg.id}`}
      >
        {msg.type === "audio_transcript" && (
          <span className="text-xs opacity-60 mr-1">[transcript]</span>
        )}
        {msg.content}
      </div>
    </div>
  );
}

function SettingsPanel({
  hermesUrl,
  onChange,
  onClose,
}: {
  hermesUrl: string;
  onChange: (url: string) => void;
  onClose: () => void;
}) {
  const [val, setVal] = useState(hermesUrl);

  return (
    <div className="absolute inset-0 bg-zinc-900/95 backdrop-blur-sm z-10 flex flex-col p-6 gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-white">Connection Settings</h2>
        <button
          onClick={onClose}
          className="text-zinc-400 hover:text-white transition-colors text-xl"
          data-testid="button-close-settings"
        >
          ×
        </button>
      </div>
      <div className="space-y-2">
        <label className="block text-sm text-zinc-400">Hermes Agent WebSocket URL</label>
        <input
          type="text"
          value={val}
          onChange={(e) => setVal(e.target.value)}
          className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-violet-500"
          placeholder="ws://localhost:8765"
          data-testid="input-hermes-url"
        />
        <p className="text-xs text-zinc-500">
          The WebSocket address where your Hermes Agent is listening locally.
        </p>
      </div>
      <div className="bg-zinc-800 rounded-lg p-4 text-sm text-zinc-400 space-y-1">
        <p className="font-medium text-zinc-300">How it works</p>
        <p>1. Start your Hermes Agent locally (e.g., <code className="text-violet-400">python hermes_agent.py</code>)</p>
        <p>2. Set the WebSocket URL above to where Hermes listens</p>
        <p>3. Click Connect and start speaking</p>
      </div>
      <button
        onClick={() => { onChange(val); onClose(); }}
        className="mt-auto bg-violet-600 hover:bg-violet-500 text-white rounded-lg py-2.5 font-medium transition-colors"
        data-testid="button-save-settings"
      >
        Save & Close
      </button>
    </div>
  );
}

export default function VoiceChat() {
  const [hermesUrl, setHermesUrl] = useState(DEFAULT_HERMES_URL);
  const [showSettings, setShowSettings] = useState(false);
  const [textInput, setTextInput] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const {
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
  } = useVoiceChat({ hermesUrl });

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = () => {
    if (!textInput.trim()) return;
    sendTextMessage(textInput.trim());
    setTextInput("");
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const isConnected = connectionState === "connected";
  const isBusy = connectionState === "connecting" || connectionState === "waiting_hermes";

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col font-sans relative">
      {showSettings && (
        <SettingsPanel
          hermesUrl={hermesUrl}
          onChange={setHermesUrl}
          onClose={() => setShowSettings(false)}
        />
      )}

      <header className="flex items-center justify-between px-5 py-4 border-b border-zinc-800">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-violet-600 flex items-center justify-center">
            <Radio className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-white leading-none">Hermes Voice</h1>
            <p className="text-xs text-zinc-500 mt-0.5">Real-time AI voice conversation</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <span className={cn("w-2 h-2 rounded-full", getStateDot(connectionState))} />
            <span data-testid="status-connection-state">{getStateLabel(connectionState)}</span>
          </div>
          <button
            onClick={() => setShowSettings(true)}
            className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
            data-testid="button-open-settings"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 min-h-0">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full gap-4 text-center py-20">
            <div className="w-16 h-16 rounded-2xl bg-zinc-800 flex items-center justify-center">
              <Radio className="w-8 h-8 text-violet-400" />
            </div>
            <div>
              <p className="text-zinc-300 font-medium">Ready to talk to Hermes</p>
              <p className="text-zinc-500 text-sm mt-1">
                Connect and start a real-time voice conversation with your local Hermes Agent
              </p>
            </div>
            <div className="text-xs text-zinc-600 space-y-1">
              <p>Agent URL: <span className="text-violet-400">{hermesUrl}</span></p>
              <button
                onClick={() => setShowSettings(true)}
                className="text-zinc-500 hover:text-zinc-400 underline"
              >
                Change settings
              </button>
            </div>
          </div>
        )}
        {messages.map((msg) => (
          <MessageBubble key={msg.id} msg={msg} />
        ))}
        <div ref={messagesEndRef} />
      </div>

      <div className="px-5 py-4 border-t border-zinc-800 space-y-4">
        <div className="flex items-center justify-center gap-4">
          <AudioWave level={audioLevel} isRecording={isRecording} />
        </div>

        <div className="flex items-center gap-3">
          {!isConnected && !isBusy ? (
            <button
              onClick={connect}
              className="flex items-center gap-2 bg-violet-600 hover:bg-violet-500 text-white px-5 py-2.5 rounded-xl font-medium text-sm transition-colors"
              data-testid="button-connect"
            >
              <Wifi className="w-4 h-4" />
              Connect
            </button>
          ) : isBusy ? (
            <button
              disabled
              className="flex items-center gap-2 bg-zinc-700 text-zinc-400 px-5 py-2.5 rounded-xl font-medium text-sm cursor-not-allowed"
            >
              <Wifi className="w-4 h-4 animate-pulse" />
              Connecting...
            </button>
          ) : (
            <button
              onClick={disconnect}
              className="flex items-center gap-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 px-5 py-2.5 rounded-xl font-medium text-sm transition-colors"
              data-testid="button-disconnect"
            >
              <WifiOff className="w-4 h-4" />
              Disconnect
            </button>
          )}

          <button
            onMouseDown={startRecording}
            onMouseUp={stopRecording}
            onTouchStart={startRecording}
            onTouchEnd={stopRecording}
            disabled={!isConnected}
            className={cn(
              "w-12 h-12 rounded-full flex items-center justify-center transition-all duration-200 flex-shrink-0",
              isRecording
                ? "bg-red-500 shadow-lg shadow-red-500/30 scale-110"
                : isConnected
                ? "bg-violet-600 hover:bg-violet-500 hover:scale-105"
                : "bg-zinc-800 text-zinc-600 cursor-not-allowed",
            )}
            data-testid="button-microphone"
          >
            {isRecording ? (
              <MicOff className="w-5 h-5 text-white" />
            ) : (
              <Mic className="w-5 h-5 text-white" />
            )}
          </button>

          <div className="flex-1 flex items-center gap-2 bg-zinc-800 rounded-xl border border-zinc-700 focus-within:border-violet-500 transition-colors">
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={!isConnected}
              placeholder={isConnected ? "Type a message..." : "Connect first..."}
              className="flex-1 bg-transparent px-4 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none disabled:opacity-40"
              data-testid="input-message"
            />
            <button
              onClick={handleSend}
              disabled={!isConnected || !textInput.trim()}
              className="mr-2 p-1.5 rounded-lg text-violet-400 hover:text-violet-300 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              data-testid="button-send-message"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>

          {messages.length > 0 && (
            <button
              onClick={clearMessages}
              className="p-2.5 rounded-xl text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800 transition-colors"
              data-testid="button-clear-messages"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>

        {isConnected && (
          <p className="text-center text-xs text-zinc-600">
            Hold the mic button to speak, or type your message
          </p>
        )}

        {error && (
          <p className="text-center text-xs text-red-400" data-testid="text-error">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
