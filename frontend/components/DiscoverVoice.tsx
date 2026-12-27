"use client";

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { VoiceChat } from "@/components/VoiceChat";
import { API, token } from "@/lib/api";
import { romanizeReply } from "@/lib/romanize";

type VoiceState = "idle" | "listening" | "processing" | "speaking";

export function DiscoverVoice({
  groupCode, cartCount, onCart, onChanged, desktopSlot,
}: {
  groupCode?: string;
  cartCount: number;
  onCart: () => void;
  onChanged: () => void;
  desktopSlot: HTMLDivElement | null;
}) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<VoiceState>("idle");
  const [note, setNote] = useState("");
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const busyRef = useRef(false);
  const openRef = useRef(false);
  const heardRef = useRef("");
  const sentRef = useRef(false);
  const conversationRef = useRef<string | null>(null);

  function stopListen() {
    recognitionRef.current?.stop();
  }

  function close() {
    stopListen();
    window.speechSynthesis?.cancel();
    busyRef.current = false;
    openRef.current = false;
    conversationRef.current = null;
    setOpen(false);
    setState("idle");
    setNote("");
  }

  function speak(text: string) {
    if (!text || !window.speechSynthesis) {
      setState("idle");
      if (openRef.current) listen();
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-IN";
    utterance.onend = () => {
      setState("idle");
      if (openRef.current && !busyRef.current) listen();
    };
    utterance.onerror = () => {
      setState("idle");
      if (openRef.current && !busyRef.current) listen();
    };
    setState("speaking");
    window.speechSynthesis.speak(utterance);
  }

  async function send(message: string) {
    message = romanizeReply(message);
    if (!message.trim() || busyRef.current) return;
    busyRef.current = true;
    setState("processing");
    setNote("");
    let spoken = "";
    let problem = "";
    try {
      const response = await fetch(API + "/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ message, conversation_id: conversationRef.current, group_code: groupCode || undefined }),
      });
      if (!response.ok) throw new Error("Genie could not start this turn.");
      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (reader) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() ?? "";
        for (const part of parts) {
          const line = part.split("\n").find((row) => row.startsWith("data: "));
          if (!line) continue;
          const event = JSON.parse(line.slice(6));
          if (event.type === "text") spoken += romanizeReply(event.text);
          if (event.type === "error") {
            problem = event.message || "Genie hit a problem. Please try again.";
            setNote(problem);
          }
          if (event.type === "done" && event.conversation_id) conversationRef.current = event.conversation_id;
          if (event.type === "cart_changed" || event.type === "order_placed") {
            onChanged();
            window.dispatchEvent(new Event("twiggy-voice-cart"));
          }
        }
      }
    } catch (err) {
      problem = err instanceof Error ? err.message : "Genie hit a problem. Please try again.";
      setNote(problem);
    }
    busyRef.current = false;
    const reply = spoken.trim() || problem;
    if (reply) speak(reply);
    else {
      setNote("Genie could not reply. Please try again.");
      setState("idle");
    }
  }

  function listen() {
    const Speech = (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognition }).webkitSpeechRecognition
      ?? (window as unknown as { SpeechRecognition?: new () => SpeechRecognition }).SpeechRecognition;
    if (!Speech) { setNote("Voice input needs Chrome or Edge."); return; }
    if (busyRef.current) return;
    window.speechSynthesis?.cancel();
    const recognition = new Speech();
    recognition.lang = "en-IN";
    recognition.continuous = false;
    recognition.interimResults = true;
    heardRef.current = "";
    sentRef.current = false;
    recognition.onresult = (event: SpeechRecognitionEvent) => {
      const said = romanizeReply(Array.from(event.results).map((row) => row[0].transcript).join(" ").trim());
      heardRef.current = said;
      const final = event.results[event.results.length - 1].isFinal;
      if (final && said && !sentRef.current) {
        sentRef.current = true;
        send(said);
      }
    };
    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      setState("idle");
      setNote(event.error === "not-allowed" ? "Microphone permission was denied." : "Could not hear that. Try again.");
    };
    recognition.onend = () => {
      if (!sentRef.current && heardRef.current && !busyRef.current) {
        sentRef.current = true;
        send(heardRef.current);
        return;
      }
      if (!busyRef.current && !window.speechSynthesis?.speaking) setState("idle");
    };
    recognitionRef.current = recognition;
    setState("listening");
    setNote("");
    recognition.start();
  }

  function start() {
    openRef.current = true;
    conversationRef.current = null;
    setOpen(true);
    speak("What would you like to order?");
  }

  const trigger = (desktop: boolean) => (
    <button
      type="button"
      className={`voice-order-trigger shrink-0 items-center justify-center gap-2 rounded-full border border-[#a8d9ae] ${desktop ? "flex h-12 bg-forest pl-1 pr-4 text-sm font-semibold text-white hover:bg-forestHover" : "flex h-12 w-12 bg-white lg:hidden"}`}
      onClick={start}
      aria-label="Start voice ordering"
      title="Voice ordering"
    >
      <span className="grid h-full aspect-square place-items-center overflow-hidden rounded-full bg-white lg:h-10">
        <img className="voice-order-genie w-full" src="/brand/genie-call-float.png" alt="" />
      </span>
      {desktop && "Voice order"}
    </button>
  );

  return (
    <>
      {!open && trigger(false)}
      {!open && desktopSlot && createPortal(trigger(true), desktopSlot)}
      {open && (
        <VoiceChat
          state={state}
          note={note}
          cartCount={cartCount}
          onClose={close}
          onKeyboard={close}
          onMic={() => { if (state === "listening") { stopListen(); setState("idle"); } else listen(); }}
          onCart={onCart}
          onSettings={close}
        />
      )}
    </>
  );
}
