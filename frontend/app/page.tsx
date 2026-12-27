"use client";
import { FormEvent, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { requestAddressPrompt } from "@/components/AddressGate";
import { AppNav } from "@/components/AppNav";
import { CartPanel } from "@/components/CartPanel";
import { DishDetail } from "@/components/DishDetail";
import { FoodCard } from "@/components/FoodCard";
import { GenieStill } from "@/components/GenieStill";
import { OrderTracker } from "@/components/OrderTracker";
import { ReceiptModal } from "@/components/ReceiptModal";
import { BudgetToast, Button, Notice, Spinner } from "@/components/ui";
import { API, Cart, Me, Order, Preview, Receipt, api, token } from "@/lib/api";
import { DishCard, commerceMessage } from "@/lib/commerce";
import { romanizeReply } from "@/lib/romanize";

type Tool = { name: string; status: string; summary?: string };
type Msg = { id?: number; role: "user" | "genie"; text: string; tools: Tool[]; preview?: Preview; order?: Order; receipt?: Receipt; dishes?: DishCard[] };
type VoiceState = "idle" | "listening" | "processing" | "speaking";

function neatGenieText(text: string, hasDishes: boolean) {
  if (/i found these options|here are dishes that fit/i.test(text)) {
    return "Here are the suggested items. Which one should I add?";
  }
  if (!hasDishes) return text;
  if (!text.trim()) return "Here are the suggested items.";
  if (/₹|here are (the )?(suggested|dishes)|which one should i add/i.test(text)) {
    return "Here are the suggested items. Which one should I add?";
  }
  return text;
}

const PROMPTS = [
  { label: "What's for dinner?", prompt: "What's for dinner? Suggest something that fits my diet and budget." },
  { label: "Healthy options", prompt: "Show me healthy options." },
  { label: "Show me Italian", prompt: "Show me Italian dishes." },
  { label: "Popular dishes", prompt: "Show me popular dishes." },
];
type Suggestion = { meal: string; weather: { summary: string }; dishes?: DishCard[] };
type Lang = "auto" | "english" | "hinglish" | "telugu";
type ChatRow = { id: string; title: string };
type SavedChat = { id: string; messages: { id: number; role: string; content: string }[]; recommendations?: DishCard[] };

function speechLang(language: Lang) {
  if (language === "telugu") return "te-IN";
  return "en-IN";
}

export default function HomePage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [cart, setCart] = useState<Cart | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartBusy, setCartBusy] = useState(false);
  const [cartError, setCartError] = useState("");
  const [cartPreview, setCartPreview] = useState<Preview | null>(null);
  const [placedOrder, setPlacedOrder] = useState<Order | null>(null);
  const [conversation, setConversation] = useState<string>();
  const [chats, setChats] = useState<ChatRow[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [editText, setEditText] = useState("");
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const [chatVoice, setChatVoice] = useState(false);
  const [voiceState, setVoiceState] = useState<VoiceState>("idle");
  const [language, setLanguage] = useState<Lang>("auto");
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [addingId, setAddingId] = useState("");
  const [selected, setSelected] = useState<DishCard | null>(null);
  const [budgetToast, setBudgetToast] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const busyRef = useRef(false);
  const chatVoiceRef = useRef(false);
  const languageRef = useRef<Lang>("auto");
  const editedRef = useRef(false);
  const autoSendRef = useRef<number>();
  const heardRef = useRef("");
  const sentRef = useRef(false);

  async function refreshCart() {
    setCart(await api<Cart>("/api/cart"));
  }

  async function refreshChats() {
    setChats(await api<ChatRow[]>("/api/conversations"));
  }

  async function openChat(id: string) {
    const saved = await api<SavedChat>(`/api/conversations/${id}`);
    setConversation(saved.id);
    const restored: Msg[] = saved.messages.map((row) => ({
      id: row.id,
      role: row.role === "user" ? "user" as const : "genie" as const,
      text: romanizeReply(row.content) || (row.role === "user" ? "" : "Genie could not reply. Please try again."),
      tools: [],
    }));
    if (saved.recommendations?.length && restored.length) restored[restored.length - 1].dishes = saved.recommendations;
    setMessages(restored);
    setEditing(null);
    setEditText("");
    setError("");
    setHistoryOpen(false);
  }

  function startNewChat() {
    stopChatVoice();
    setConversation(undefined);
    setMessages([]);
    setText("");
    setEditing(null);
    setEditText("");
    setError("");
    setHistoryOpen(false);
  }

  useEffect(() => {
    if (!budgetToast) return;
    const timer = window.setTimeout(() => setBudgetToast(false), 2800);
    return () => window.clearTimeout(timer);
  }, [budgetToast]);
  useEffect(() => { busyRef.current = busy; }, [busy]);
  useEffect(() => { chatVoiceRef.current = chatVoice; }, [chatVoice]);
  useEffect(() => { languageRef.current = language; }, [language]);

  useEffect(() => {
    if (!token()) { router.replace("/login"); return; }
    setReady(true);
    api<Me>("/api/me").then(setMe).catch(() => {});
    refreshCart().catch((err) => {
      if (err instanceof Error && err.message === "UNAUTHENTICATED") router.replace("/login");
      else setError(err instanceof Error ? err.message : "Could not load your cart.");
    });
    api<Suggestion>("/api/suggestions").then(setSuggestion).catch(() => {});
    api<ChatRow[]>("/api/conversations").then(async (rows) => {
      setChats(rows);
      if (rows[0]) await openChat(rows[0].id);
    }).catch(() => {});
    if (new URLSearchParams(window.location.search).get("cart") === "1") setCartOpen(true);
    function onVoiceCart() { refreshCart().catch(() => {}); }
    window.addEventListener("twiggy-voice-cart", onVoiceCart);
    return () => window.removeEventListener("twiggy-voice-cart", onVoiceCart);
  }, [router]);

  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, busy]);

  async function send(message: string, flags: { confirm_order?: boolean; approve_over_2000?: boolean } = {}) {
    message = romanizeReply(message);
    if (!message.trim() || busyRef.current) return;
    window.clearTimeout(autoSendRef.current);
    stopListen();
    recognitionRef.current = null;
    setVoiceNote("");
    stopSpeak();
    busyRef.current = true;
    setBusy(true);
    setVoiceState("processing");
    setError("");
    setText("");
    setMessages((rows) => [...rows, { role: "user", text: message, tools: [] }, { role: "genie", text: "", tools: [] }]);
    let spoken = "";
    let problem = "";
    try {
      const response = await fetch(API + "/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ message, conversation_id: conversation, language: languageRef.current, ...flags }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body?.detail?.error ?? "Genie could not start this turn.");
      }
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
          flushSync(() => {
            setMessages((rows) => {
              const next = [...rows];
              const last = { ...next[next.length - 1], tools: [...next[next.length - 1].tools] };
              if (event.type === "text") {
                const piece = romanizeReply(event.text);
                last.text = romanizeReply(last.text + piece);
                spoken += piece;
              }
              if (event.type === "tool_start") last.tools.push({ name: event.label || event.name, status: "started" });
              if (event.type === "tool_end") {
                const tool = [...last.tools].reverse().find((item) => item.status === "started");
                if (tool) { tool.status = event.status === "failed" ? "failed" : "completed"; tool.summary = event.summary; }
              }
              if (event.type === "recommendations") last.dishes = event.items;
              if (event.type === "order_preview") last.preview = event.preview;
              if (event.type === "order_placed") { last.order = event.order; last.receipt = event.receipt; }
              if (event.type === "order_update" && event.receipt) last.receipt = event.receipt;
              if (event.type === "error") {
                problem = event.message || "Genie hit a problem. Please try again.";
                setError(problem);
                if (!last.text) last.text = problem;
              }
              next[next.length - 1] = last;
              if (event.type === "done") {
                setConversation(event.conversation_id);
                refreshChats().catch(() => {});
                if (event.user_message_id || event.genie_message_id) {
                  next[next.length - 2] = { ...next[next.length - 2], id: event.user_message_id ?? next[next.length - 2]?.id };
                  next[next.length - 1] = { ...next[next.length - 1], id: event.genie_message_id ?? next[next.length - 1]?.id };
                }
              }
              return next;
            });
          });
          if (event.type === "tool_start" || event.type === "tool_end") {
            await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
          }
          if (event.type === "cart_changed" || event.type === "order_placed") refreshCart().catch(() => {});
        }
      }
    } catch (err) {
      problem = err instanceof Error ? err.message : "Genie hit a problem. Please try again.";
      setError(problem);
    }
    busyRef.current = false;
    setBusy(false);
    const reply = spoken.trim() || problem;
    setVoiceState("idle");
    if (chatVoiceRef.current && !busyRef.current) listen(true);
  }

  function speakText(value: string) {
    if (!value || !window.speechSynthesis) {
      setVoiceNote("Spoken replies are not available in this browser.");
      setVoiceState("idle");
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(value);
    utterance.lang = speechLang(languageRef.current);
    utterance.onend = () => {
      setSpeaking(false);
      setVoiceState("idle");
    };
    utterance.onerror = () => { setSpeaking(false); setVoiceState("idle"); setVoiceNote("Could not play the spoken reply."); };
    setSpeaking(true);
    setVoiceState("speaking");
    window.speechSynthesis.speak(utterance);
  }

  function stopSpeak() {
    window.speechSynthesis?.cancel();
    setSpeaking(false);
    if (!listening) setVoiceState("idle");
  }

  function stopListen() {
    recognitionRef.current?.stop();
    setListening(false);
  }

  function listen(autoSend = false) {
    const Speech = (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognition }).webkitSpeechRecognition
      ?? (window as unknown as { SpeechRecognition?: new () => SpeechRecognition }).SpeechRecognition;
    if (!Speech) { setVoiceNote("Voice input needs Chrome or Edge."); return; }
    if (busyRef.current) return;
    stopSpeak();
    if (listening && !autoSend) { stopListen(); setVoiceState("idle"); return; }
    const recognition = new Speech();
    recognition.lang = languageRef.current === "telugu" ? "te-IN" : languageRef.current === "hinglish" ? "hi-IN" : "en-IN";
    recognition.continuous = false;
    recognition.interimResults = true;
    editedRef.current = false;
    heardRef.current = "";
    sentRef.current = false;
    recognition.onresult = (event: SpeechRecognitionEvent) => {
      if (recognitionRef.current !== recognition || editedRef.current) return;
      const said = romanizeReply(Array.from(event.results).map((row) => row[0].transcript).join(" ").trim());
      heardRef.current = said;
      setText(said);
      const final = event.results[event.results.length - 1].isFinal;
      if (!autoSend && !chatVoiceRef.current) setVoiceNote("");
      else setVoiceNote(final ? "Sending…" : "Listening…");
      if (final && said && (autoSend || chatVoiceRef.current)) {
        sentRef.current = true;
        window.clearTimeout(autoSendRef.current);
        autoSendRef.current = window.setTimeout(() => {
          if (!editedRef.current && !busyRef.current) send(said);
        }, 400);
      }
    };
    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      if (recognitionRef.current !== recognition) return;
      recognitionRef.current = null;
      setListening(false);
      setVoiceState("idle");
      setVoiceNote(event.error === "not-allowed" ? "Microphone permission was denied." : "Could not hear that. Try again.");
    };
    recognition.onend = () => {
      if (recognitionRef.current !== recognition) return;
      recognitionRef.current = null;
      if (!autoSend && !chatVoiceRef.current) setVoiceNote("");
      setListening(false);
      if ((autoSend || chatVoiceRef.current) && !sentRef.current && heardRef.current && !busyRef.current && !editedRef.current) {
        sentRef.current = true;
        send(heardRef.current);
        return;
      }
      if (!busyRef.current) setVoiceState("idle");
    };
    recognitionRef.current = recognition;
    setVoiceNote("Listening… speak naturally.");
    setListening(true);
    setVoiceState("listening");
    recognition.start();
  }

  function startChatVoice() {
    if (chatVoiceRef.current) {
      stopChatVoice();
      return;
    }
    setChatVoice(true);
    chatVoiceRef.current = true;
    setVoiceNote("");
    setText("");
    listen(true);
  }

  function stopChatVoice() {
    window.clearTimeout(autoSendRef.current);
    setChatVoice(false);
    chatVoiceRef.current = false;
    stopListen();
    stopSpeak();
    setVoiceState("idle");
    setVoiceNote("");
  }

  async function addDish(dish: DishCard) {
    setAddingId(dish.id);
    try {
      const updated = await api<Cart>("/api/cart/items", { method: "POST", json: { dish_id: dish.id, quantity: 1 } });
      setCart(updated);
      setSelected(null);
      if (updated.validation === "OVER_BUDGET") setBudgetToast(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add that dish.");
    }
    setAddingId("");
  }

  async function saveEdit(index: number) {
    const message = messages[index];
    const next = editText.trim();
    if (!message?.id || !conversation || !next || busyRef.current) return;
    setError("");
    try {
      await api(`/api/conversations/${conversation}/rewind`, { method: "POST", json: { message_id: message.id } });
      setMessages((rows) => rows.slice(0, index));
      setEditing(null);
      setEditText("");
      await refreshCart();
      await send(next);
    } catch (err) {
      const code = err instanceof Error ? err.message : "Could not edit that message.";
      setError(code === "ORDER_ALREADY_PLACED" ? "This order is already placed, so that message cannot be edited." : code === "REWIND_UNAVAILABLE" ? "That earlier message cannot be edited. Send the corrected text as a new message." : code);
    }
  }

  async function changeQty(dishId: string, quantity: number) {
    setCartBusy(true);
    setCartError("");
    try {
      const updated = quantity <= 0
        ? await api<Cart>("/api/cart/items/" + dishId, { method: "DELETE" })
        : await api<Cart>("/api/cart/items/" + dishId, { method: "PATCH", json: { dish_id: dishId, quantity } });
      setCart(updated);
      setCartPreview(null);
      setPlacedOrder(null);
      if (updated.validation === "OVER_BUDGET") setBudgetToast(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not update the cart.";
      setError(message);
      setCartError(message);
    }
    setCartBusy(false);
  }

  async function previewCart(approve = false) {
    setCartBusy(true);
    setCartError("");
    try {
      const preview = await api<Preview>("/api/orders/preview", { method: "POST", json: { approve_high_value: approve } });
      setCartPreview(preview);
      setPlacedOrder(null);
      setMessages((rows) => [...rows, { role: "genie", text: "Please confirm this home delivery order.", tools: [], preview }]);
    } catch (err) {
      const code = err instanceof Error ? err.message : "Could not preview this order.";
      if (code === "ADDRESS_REQUIRED") {
        requestAddressPrompt();
        setCartError("Add a delivery location before previewing an order.");
      } else setCartError(code);
    }
    setCartBusy(false);
  }

  async function confirmCart() {
    if (!cartPreview) return;
    setCartBusy(true);
    setCartError("");
    try {
      const order = await api<Order>("/api/orders", { method: "POST", json: { confirmation_id: cartPreview.confirmation_id } });
      setPlacedOrder(order);
      setCartPreview(null);
      await refreshCart();
    } catch (err) {
      const code = err instanceof Error ? err.message : "Could not place this order.";
      if (code === "ADDRESS_REQUIRED") requestAddressPrompt();
      setCartError(commerceMessage(code));
    }
    setCartBusy(false);
  }

  useEffect(() => {
    if (!placedOrder || ["DELIVERED", "CANCELLED"].includes(placedOrder.status)) return;
    const timer = window.setInterval(() => {
      api<Order>(`/api/orders/${placedOrder.order_id}`).then(setPlacedOrder).catch(() => {});
    }, 4000);
    return () => window.clearInterval(timer);
  }, [placedOrder]);

  if (!ready) return <main className="grid min-h-screen place-items-center bg-ivory"><Spinner label="Loading Genie." /></main>;
  const lastPreview = [...messages].reverse().find((row) => row.preview)?.preview;
  const cartCount = cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  const emptyChat = messages.length === 0;
  const canSend = Boolean(text.trim()) && !busy;

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#f4f0e4]">
      <AppNav cartCount={cartCount} onCart={() => setCartOpen(true)} />
      <main className="relative flex min-h-0 flex-1 flex-col">
        <div className="page-shell flex items-center justify-end gap-1 pt-3">
          <button type="button" className="grid h-11 w-11 place-items-center rounded-full text-ink hover:bg-white" onClick={startNewChat} aria-label="New chat">
            <NewChatIcon />
          </button>
          <button type="button" className="grid h-11 w-11 place-items-center rounded-full text-ink hover:bg-white" onClick={() => { setHistoryOpen(true); refreshChats().catch(() => {}); }} aria-label="Chat history">
            <HistoryIcon />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-[clamp(0.75rem,2.5vw,1rem)] pb-16 pt-2">
          {emptyChat && (
            <section className="page-shell-narrow flex flex-col items-center pt-1 text-center lg:pt-4">
              <GenieStill pose="plate" className="h-[clamp(5rem,17vh,11rem)] w-auto" />
              <h1 className="mt-2 font-display text-[clamp(1.6rem,5vw,2.25rem)] font-semibold text-forest">
                Hey there! <span className="ml-1">👋</span>{" "}
                <span className="mt-1 block">I&apos;m Twiggy Genie</span>
              </h1>
              <p className="mt-3 max-w-md text-sm leading-6 text-muted">Your personal food assistant. Ask me anything about food!</p>
              {suggestion && <p className="mt-2 text-sm text-muted">{suggestion.weather.summary} It is {suggestion.meal} time.</p>}
            </section>
          )}
          {emptyChat && (
            <div className="page-shell-narrow flex flex-wrap justify-center gap-2">
              {PROMPTS.map((item) => (
                <button key={item.label} type="button" className="min-h-11 rounded-full border border-line bg-white px-4 py-2 text-sm text-ink shadow-sm" onClick={() => send(item.prompt)}>
                  {item.label}
                </button>
              ))}
            </div>
          )}
          {messages.map((message, index) => (
            <div key={message.id ?? index} className="page-shell-narrow">
              {busy && index === messages.length - 1 && message.role === "genie" && !message.text && !message.dishes?.length && (
                <p className="text-sm text-muted" role="status">Curating for you</p>
              )}
              {message.role === "user" && editing === index ? (
                <form className="ml-auto w-full max-w-[min(100%,36rem)] rounded-2xl border border-line bg-white p-3 text-ink shadow-sm" onSubmit={(event: FormEvent) => { event.preventDefault(); saveEdit(index); }}>
                  <textarea
                    className="min-h-[44px] w-full resize-none bg-transparent text-sm outline-none"
                    value={editText}
                    onChange={(event) => setEditText(romanizeReply(event.target.value))}
                    autoFocus
                  />
                  <div className="mt-2 flex justify-end gap-1">
                    <button type="button" className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-[#f4f0e4]" onClick={() => { setEditing(null); setEditText(""); }} aria-label="Cancel edit">
                      <CloseIcon />
                    </button>
                    <button type="submit" className="grid h-8 w-8 place-items-center rounded-full bg-forest text-white disabled:opacity-50" disabled={busy || !editText.trim()} aria-label="Send edited message">
                      <TickIcon />
                    </button>
                  </div>
                </form>
              ) : message.role === "user" ? (
                <div className="ml-auto flex max-w-[min(85%,36rem)] items-end justify-end gap-2">
                  {message.text && <p className="min-w-0 whitespace-pre-wrap break-words rounded-2xl bg-forest px-4 py-2 text-white">{message.text}</p>}
                  {message.id && !busy && (
                    <button type="button" className="mb-1 grid h-8 w-8 shrink-0 place-items-center rounded-full text-forest hover:bg-white" onClick={() => { setEditing(index); setEditText(message.text); }} aria-label="Edit message">
                      <PencilIcon />
                    </button>
                  )}
                </div>
              ) : message.text || message.dishes?.length ? (
                <div className="mr-auto flex max-w-[min(100%,42rem)] items-start gap-2">
                  <p className="min-w-0 whitespace-pre-wrap break-words">{neatGenieText(message.text, Boolean(message.dishes?.length))}</p>
                  <button
                    type="button"
                    className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full text-forest hover:bg-white"
                    onClick={() => speakText(neatGenieText(message.text, Boolean(message.dishes?.length)))}
                    aria-label="Listen to this reply"
                  >
                    <SpeakerIcon />
                  </button>
                </div>
              ) : null}
              {message.dishes && message.dishes.length > 0 && (
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {message.dishes.map((dish) => (
                    <FoodCard key={dish.id + dish.restaurant_id} dish={dish} adding={addingId === dish.id} onOpen={() => setSelected(dish)} onAdd={() => addDish(dish)} />
                  ))}
                </div>
              )}
              {message.preview && <PreviewCard preview={message.preview} active={message.preview.confirmation_id === lastPreview?.confirmation_id && !message.order} onConfirm={() => send("yes", { confirm_order: true })} />}
              {message.receipt && <ReceiptCard receipt={message.receipt} />}
              {message.order && <div className="card mt-2 p-3"><OrderTracker status={message.receipt?.tracking || message.order.status} orderId={message.order.order_id} compact /></div>}
            </div>
          ))}
          {error && <div className="page-shell-narrow"><Notice tone="error">{error}</Notice></div>}
          <div ref={end} />
        </div>
        <div className="shrink-0 border-t border-white/60 bg-[#f4f0e4]/95 px-[clamp(0.75rem,2.5vw,1rem)] py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="page-shell-narrow">
            {voiceNote && <p className="mb-2 text-xs text-muted">{voiceNote}</p>}
            <form className="flex items-center gap-1 rounded-full border border-line bg-white py-1.5 pl-4 pr-1.5 shadow-sm" onSubmit={(event: FormEvent) => { event.preventDefault(); send(text); }}>
              <input
                className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none"
                value={text}
                onChange={(e) => { editedRef.current = true; window.clearTimeout(autoSendRef.current); setText(romanizeReply(e.target.value)); }}
                placeholder={listening ? "Listening..." : "Ask for food or recommendations..."}
              />
              <button
                type="button"
                onClick={() => listen(false)}
                className={`grid h-11 w-11 place-items-center rounded-full ${listening && !chatVoice ? "bg-forest text-white" : "text-ink hover:bg-[#f4f0e4]"}`}
                title="Dictate a message" aria-label={listening && !chatVoice ? "Stop dictation" : "Dictate"}
              >
                <MicIcon />
              </button>
              {!chatVoice && (listening || text.trim()) ? (
                <button type="submit" disabled={!canSend} className="grid h-11 w-11 place-items-center rounded-full bg-forest text-white disabled:opacity-50" aria-label="Send">
                  <SendIcon />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startChatVoice}
                  disabled={busy}
                  className={`grid h-11 w-11 place-items-center rounded-full text-white disabled:opacity-50 ${listening && chatVoice ? "bg-mango" : "bg-forest"}`}
                  title="Voice chat" aria-label={chatVoice ? "Stop voice chat" : "Start voice chat"}
                >
                  {chatVoice ? <StopIcon /> : <VoiceIcon />}
                </button>
              )}
            </form>
            <p className="mt-2 text-center text-[11px] text-muted">Try asking: &quot;Find Jain food nearby&quot; or &quot;Show me low budget options&quot;</p>
          </div>
        </div>
      </main>
      {historyOpen && (
        <div className="fixed inset-0 z-30 flex justify-end bg-ink/20" onClick={() => setHistoryOpen(false)}>
          <aside className="flex h-full w-[min(18rem,88vw)] flex-col bg-white shadow-xl" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="font-semibold">Chat history</p>
              <button type="button" className="grid h-8 w-8 place-items-center rounded-full hover:bg-[#f4f0e4]" onClick={() => setHistoryOpen(false)} aria-label="Close chat history">
                <CloseIcon />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2">
              {chats.length === 0 && <p className="px-2 py-3 text-sm text-muted">No chats yet.</p>}
              {chats.map((chat) => (
                <button
                  key={chat.id}
                  type="button"
                  className={`mb-1 w-full rounded-xl px-3 py-2 text-left text-sm ${chat.id === conversation ? "bg-[#e7f6d8] text-forest" : "hover:bg-[#f4f0e4]"}`}
                  onClick={() => openChat(chat.id).catch(() => setError("Could not open that chat."))}
                >
                  {chat.title || "New chat"}
                </button>
              ))}
            </div>
          </aside>
        </div>
      )}
      <CartPanel
        open={cartOpen}
        cart={cart}
        preview={cartPreview}
        order={placedOrder}
        busy={cartBusy}
        error={cartError}
        notice=""
        onClose={() => setCartOpen(false)}
        onQty={changeQty}
        onRemove={(dishId) => changeQty(dishId, 0)}
        onClear={async () => {
          setCartBusy(true);
          try {
            await api("/api/cart", { method: "DELETE" });
            await refreshCart();
            setCartPreview(null);
            setPlacedOrder(null);
            setCartError("");
          } catch (err) {
            setCartError(err instanceof Error ? err.message : "Could not clear the cart.");
          }
          setCartBusy(false);
        }}
        onPreview={() => previewCart(false)}
        onApprove={() => previewCart(true)}
        onConfirm={() => confirmCart()}
      />
      <DishDetail dish={selected} adding={addingId === selected?.id} onClose={() => setSelected(null)} onAdd={() => selected && addDish(selected)} />
      <BudgetToast show={budgetToast} />
    </div>
  );
}

function PreviewCard({ preview, active, onConfirm }: { preview: Preview; active: boolean; onConfirm: () => void }) {
  return <div className="card mt-2 p-3 text-sm">
    <div className="mb-2 flex items-center gap-3">
      <GenieStill pose="plate" className="h-16 w-16" />
      <p className="font-semibold">Order preview · Home delivery</p>
    </div>
    {preview.restaurant?.name && <p>{preview.restaurant.name}</p>}
    {preview.items.map((item) => <p key={item.dish_id}>{item.quantity} × {item.name} · ₹{item.subtotal}</p>)}
    <p>Subtotal ₹{preview.total} · Delivery ₹{preview.delivery_fee ?? 0} · Tax ₹{preview.taxes ?? 0}</p>
    <p>Total ₹{preview.total} · about {preview.eta_minutes} min</p>
    <p>{preview.delivery_address}</p>
    <p className="mt-1 text-muted">Would you like me to confirm and place this order?</p>
    <Button className="mt-2" disabled={!active} onClick={onConfirm}>Confirm order</Button>
  </div>;
}

function ReceiptCard({ receipt }: { receipt: Receipt }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="card mt-2 p-3 text-sm">
        <p className="font-semibold">Order {receipt.order_id}</p>
        <p className="mt-1 text-muted">{receipt.restaurant.name} · Total ₹{receipt.total}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(true)}>Show receipt</Button>
          <Link className="inline-flex h-11 items-center px-2 text-sm font-semibold text-forest underline" href="/orders">Track this order</Link>
        </div>
      </div>
      {open && <ReceiptModal receipt={receipt} onClose={() => setOpen(false)} />}
    </>
  );
}

function SpeakerIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M4 10v4h3l4 3V7L7 10H4z" />
      <path d="M16 9.5a4 4 0 0 1 0 5" />
      <path d="M18.2 7.2a7 7 0 0 1 0 9.6" />
    </svg>
  );
}

function MicIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M6.5 11a5.5 5.5 0 0 0 11 0" />
      <path d="M12 16.5V21" />
    </svg>
  );
}

function VoiceIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="4" y="9" width="2.4" height="6" rx="1.2" />
      <rect x="8.5" y="5" width="2.4" height="14" rx="1.2" />
      <rect x="13.1" y="7.5" width="2.4" height="9" rx="1.2" />
      <rect x="17.6" y="4" width="2.4" height="16" rx="1.2" />
    </svg>
  );
}

function SendIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
      <path d="M12 19V5" />
      <path d="M6 11l6-6 6 6" />
    </svg>
  );
}

function StopIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="6" y="6" width="12" height="12" rx="2" />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z" />
      <path d="M13.5 6.5l3 3" />
    </svg>
  );
}

function TickIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
      <path d="M5 12.5l4.2 4.2L19 7.5" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

function NewChatIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function HistoryIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M4 12a8 8 0 1 0 2.2-5.5" />
      <path d="M4 5v4h4" />
      <path d="M12 8v5l3 2" />
    </svg>
  );
}
