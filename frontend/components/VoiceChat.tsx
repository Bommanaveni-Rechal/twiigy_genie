"use client";

type VoiceState = "idle" | "listening" | "processing" | "speaking";

export function VoiceChat({
  state, note, cartCount, onClose, onKeyboard, onMic, onCart, onSettings,
}: {
  state: VoiceState;
  note: string;
  cartCount: number;
  onClose: () => void;
  onKeyboard: () => void;
  onMic: () => void;
  onCart: () => void;
  onSettings: () => void;
}) {
  const status = note || (
    state === "listening" ? "AI is Listening..."
      : state === "processing" ? "AI is checking the menu..."
        : state === "speaking" ? "AI is speaking..."
          : "Tap the mic to speak"
  );
  const live = state === "listening" || state === "speaking";

  return (
    <div className="voice-chat fixed inset-0 z-30 flex h-[100dvh] flex-col overflow-hidden">
      <header className="flex items-start justify-between px-[clamp(0.75rem,3vw,1.25rem)] pb-1 pt-[max(1rem,env(safe-area-inset-top))]">
        <button type="button" className="grid h-10 w-10 place-items-center text-2xl text-ink" onClick={onClose} aria-label="Close voice ordering">
          ×
        </button>
        <div className="pt-1 text-center">
          <h1 className="font-display text-[clamp(1.25rem,4.5vw,1.5rem)] font-semibold text-ink">Voice ordering</h1>
          <p className="mt-0.5 text-xs text-muted">AI-Powered Ordering</p>
        </div>
        <button type="button" className="relative grid h-10 w-10 place-items-center text-ink" onClick={onCart} aria-label="Open cart">
          <CartIcon />
          {cartCount > 0 && <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-mango px-1 text-[10px] font-semibold text-white">{cartCount}</span>}
        </button>
      </header>

      <div className="flex flex-1 flex-col items-center justify-center px-4">
        <div className={`voice-stage ${live ? "is-live" : ""}`}>
          <SideWave side="left" live={live} />
          <div className="voice-orb">
            <span className="voice-ring voice-ring-a" />
            <span className="voice-ring voice-ring-b" />
            <span className="voice-ring voice-ring-c" />
            <span className="voice-spark voice-spark-a" />
            <span className="voice-spark voice-spark-b" />
            <img src="/brand/genie-call-icon.png" alt="Twiggy Genie on a call" className="voice-genie-call" />
          </div>
          <SideWave side="right" live={live} />
        </div>
        <p className="mt-6 text-sm text-muted sm:mt-10">{status}</p>
      </div>

      <footer className="flex items-center justify-center gap-[clamp(1.5rem,8vw,2.5rem)] px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2 sm:pb-10">
        <button type="button" className="grid h-11 w-11 place-items-center text-ink" onClick={onKeyboard} aria-label="Switch to text chat">
          <KeyboardIcon />
        </button>
        <button
          type="button"
          onClick={onMic}
          className={`grid h-[72px] w-[72px] place-items-center rounded-full text-white shadow-lg ${state === "listening" ? "bg-[#f0b429]" : "bg-[#f5c242]"}`}
          aria-label={state === "listening" ? "Stop listening" : "Start listening"}
        >
          <MicIcon />
        </button>
        <button type="button" className="grid h-11 w-11 place-items-center text-ink" onClick={onSettings} aria-label="Open settings">
          <GearIcon />
        </button>
      </footer>
    </div>
  );
}

function SideWave({ side, live }: { side: "left" | "right"; live: boolean }) {
  return (
    <div className={`voice-side-wave ${side === "right" ? "is-right" : ""} ${live ? "is-live" : ""}`} aria-hidden="true">
      {[8, 14, 22, 12, 28, 18, 34, 16, 26, 12, 30, 20, 36, 14, 24, 10, 18, 8].map((height, index) => (
        <span key={index} style={{ height, animationDelay: `${index * 0.06}s` }} />
      ))}
    </div>
  );
}

export function MicIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M6.5 11a5.5 5.5 0 0 0 11 0" />
      <path d="M12 16.5V21" />
    </svg>
  );
}

function CartIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M6 7h15l-1.4 8.2a2 2 0 0 1-2 1.8H9.2a2 2 0 0 1-2-1.6L5.2 4H3" />
      <circle cx="10" cy="20" r="1.3" />
      <circle cx="17" cy="20" r="1.3" />
    </svg>
  );
}

function KeyboardIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <path d="M7 10h.01M11 10h.01M15 10h.01M8 14h8" />
    </svg>
  );
}

function GearIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3.5v2.2M12 18.3v2.2M4.8 7.2l1.6 1.5M17.6 15.3l1.6 1.5M3.5 12h2.2M18.3 12h2.2M4.8 16.8l1.6-1.5M17.6 8.7l1.6-1.5" />
    </svg>
  );
}
