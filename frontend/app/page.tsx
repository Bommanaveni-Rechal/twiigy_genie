"use client";
import { FormEvent, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { FoodCard } from "@/components/FoodCard";
import { Button, Notice, Spinner } from "@/components/ui";
import { API, Cart, Order, Preview, Receipt, api, token } from "@/lib/api";
import { DishCard } from "@/lib/commerce";

type Tool = { name: string; status: string; summary?: string };
type Msg = { role: "user" | "genie"; text: string; tools: Tool[]; preview?: Preview; order?: Order; receipt?: Receipt; dishes?: DishCard[] };
type VoiceState = "idle" | "listening" | "processing" | "speaking";

const PROMPTS = [
  "Hey Genie, I'm hungry. Suggest something for dinner under ₹500.",
  "Kuch spicy suggest karo, budget 300 ke andar.",
  "Mujhe ek pizza order karna hai.",
  "Something Jain-friendly for dinner.",
  "Where is my order?",
];
type Suggestion = { meal: string; weather: { summary: string }; dishes?: DishCard[] };
type Lang = "auto" | "english" | "hindi" | "hinglish";

export default function HomePage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [cart, setCart] = useState<Cart | null>(null);
  const [conversation, setConversation] = useState<string>();
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(true);
  const [voiceMode, setVoiceMode] = useState(true);
  const [voiceState, setVoiceState] = useState<VoiceState>("idle");
  const [language, setLanguage] = useState<Lang>("auto");
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [addingId, setAddingId] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const busyRef = useRef(false);
  const voiceModeRef = useRef(true);
  const speakRepliesRef = useRef(true);
  const languageRef = useRef<Lang>("auto");
  const editedRef = useRef(false);
  const autoSendRef = useRef<number>();

  async function refreshCart() {
    setCart(await api<Cart>("/api/cart"));
  }

  useEffect(() => { busyRef.current = busy; }, [busy]);
  useEffect(() => { voiceModeRef.current = voiceMode; }, [voiceMode]);
  useEffect(() => { speakRepliesRef.current = speakReplies; }, [speakReplies]);
  useEffect(() => { languageRef.current = language; }, [language]);

  useEffect(() => {
    if (!token()) { router.replace("/login"); return; }
    setReady(true);
    const savedLang = localStorage.getItem("twiggy_lang") as Lang | null;
    if (savedLang) setLanguage(savedLang);
    refreshCart().catch(() => router.replace("/login"));
    api<Suggestion>("/api/suggestions").then(setSuggestion).catch(() => {});
    api<{ id: string }[]>("/api/conversations").then(async (rows) => {
      if (!rows[0]) return;
      const saved = await api<{ id: string; messages: { role: string; content: string }[]; recommendations?: DishCard[] }>(`/api/conversations/${rows[0].id}`);
      setConversation(saved.id);
      const restored: Msg[] = saved.messages.map((row) => ({
        role: row.role === "user" ? "user" as const : "genie" as const,
        text: row.content,
        tools: [],
      }));
      if (saved.recommendations?.length && restored.length) restored[restored.length - 1].dishes = saved.recommendations;
      setMessages(restored);
    }).catch(() => {});
  }, [router]);

  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, busy]);

  async function send(message: string, flags: { confirm_order?: boolean; approve_over_2000?: boolean } = {}) {
    if (!message.trim() || busyRef.current) return;
    window.clearTimeout(autoSendRef.current);
    stopListen();
    stopSpeak();
    busyRef.current = true;
    setBusy(true);
    setVoiceState("processing");
    setError("");
    setText("");
    setMessages((rows) => [...rows, { role: "user", text: message, tools: [] }, { role: "genie", text: "", tools: [] }]);
    let spoken = "";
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
              if (event.type === "text") { last.text += event.text; spoken += event.text; }
              if (event.type === "tool_start") last.tools.push({ name: event.label || event.name, status: "started" });
              if (event.type === "tool_end") {
                const tool = [...last.tools].reverse().find((item) => item.status === "started");
                if (tool) { tool.status = event.status === "failed" ? "failed" : "completed"; tool.summary = event.summary; }
              }
              if (event.type === "recommendations") last.dishes = event.items;
              if (event.type === "order_preview") last.preview = event.preview;
              if (event.type === "order_placed") { last.order = event.order; last.receipt = event.receipt; }
              if (event.type === "order_update" && event.receipt) last.receipt = event.receipt;
              if (event.type === "error") setError(event.message || "Genie hit a problem. Please try again.");
              if (event.type === "done") setConversation(event.conversation_id);
              next[next.length - 1] = last;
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
      setError(err instanceof Error ? err.message : "Genie hit a problem. Please try again.");
    }
    busyRef.current = false;
    setBusy(false);
    if (speakRepliesRef.current && spoken) speakText(spoken);
    else {
      setVoiceState("idle");
      if (voiceModeRef.current) listen();
    }
  }

  function speakText(value: string) {
    if (!value || !window.speechSynthesis) {
      setVoiceNote("Spoken replies are not available in this browser.");
      setVoiceState("idle");
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(value);
    utterance.lang = languageRef.current === "english" ? "en-IN" : "hi-IN";
    utterance.onend = () => {
      setSpeaking(false);
      setVoiceState("idle");
      if (voiceModeRef.current && !busyRef.current) listen();
    };
    utterance.onerror = () => { setSpeaking(false); setVoiceState("idle"); setVoiceNote("Could not play the spoken reply."); };
    setSpeaking(true);
    setVoiceState("speaking");
    window.speechSynthesis.speak(utterance);
  }

  function speakLast() {
    const last = [...messages].reverse().find((row) => row.role === "genie" && row.text);
    if (last) speakText(last.text);
    else setVoiceNote("There is no Genie reply to replay yet.");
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

  function listen() {
    const Speech = (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognition }).webkitSpeechRecognition
      ?? (window as unknown as { SpeechRecognition?: new () => SpeechRecognition }).SpeechRecognition;
    if (!Speech) { setVoiceNote("Voice input needs Chrome or Edge."); return; }
    if (busyRef.current) return;
    stopSpeak();
    if (listening) { stopListen(); setVoiceState("idle"); return; }
    const recognition = new Speech();
    recognition.lang = languageRef.current === "english" ? "en-IN" : "hi-IN";
    recognition.continuous = false;
    recognition.interimResults = true;
    editedRef.current = false;
    recognition.onresult = (event: SpeechRecognitionEvent) => {
      const said = Array.from(event.results).map((row) => row[0].transcript).join(" ").trim();
      setText(said);
      const final = event.results[event.results.length - 1].isFinal;
      setVoiceNote(final ? "Check the text, then send. Voice mode will send it shortly if you do not edit." : "Listening…");
      if (final && voiceModeRef.current && said) {
        window.clearTimeout(autoSendRef.current);
        autoSendRef.current = window.setTimeout(() => {
          if (!editedRef.current && !busyRef.current) send(said);
        }, 1400);
      }
    };
    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      setListening(false);
      setVoiceState("idle");
      setVoiceNote(event.error === "not-allowed" ? "Microphone permission was denied." : "Could not hear that. Try again.");
    };
    recognition.onend = () => { setListening(false); if (!busyRef.current && !window.speechSynthesis?.speaking) setVoiceState("idle"); };
    recognitionRef.current = recognition;
    setVoiceNote("Listening… speak naturally. You can edit the text before it is sent.");
    setListening(true);
    setVoiceState("listening");
    recognition.start();
  }

  async function addDish(dish: DishCard) {
    setAddingId(dish.id);
    try {
      await api("/api/cart/items", { method: "POST", json: { dish_id: dish.id, quantity: 1 } });
      await refreshCart();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add that dish.");
    }
    setAddingId("");
  }

  async function changeQty(dishId: string, quantity: number) {
    await api("/api/cart/items/" + dishId, { method: "PATCH", json: { dish_id: dishId, quantity } });
    await refreshCart();
  }

  if (!ready) return null;
  const lastPreview = [...messages].reverse().find((row) => row.preview)?.preview;
  const cartCount = cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  const stateLabel = { idle: "Idle", listening: "Listening", processing: "Processing", speaking: "Speaking" }[voiceState];

  return (
    <div className="min-h-screen bg-ivory">
      <AppNav cartCount={cartCount} />
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-4 lg:flex-row">
        <main className="flex min-h-[70vh] flex-1 flex-col rounded-2xl border border-line bg-white">
          <header className="border-b border-line px-4 py-3">
            <h1 className="font-display text-xl font-semibold text-ink">Talk to Genie. Order dinner by voice.</h1>
            <p className="text-sm text-muted">Speak or type. Genie uses your diet, allergies, budget and home delivery address. Text stays available at every step.</p>
          </header>
          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {suggestion && (
              <div className="rounded-xl border border-line bg-ivory p-3 text-sm">
                <p className="font-medium">{suggestion.weather.summary} It is {suggestion.meal} time.</p>
                {suggestion.dishes && suggestion.dishes.length > 0 && messages.length === 0 && (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {suggestion.dishes.slice(0, 4).map((dish) => (
                      <FoodCard key={dish.id + dish.restaurant_id} dish={dish} adding={addingId === dish.id} onOpen={() => {}} onAdd={() => addDish(dish)} />
                    ))}
                  </div>
                )}
              </div>
            )}
            {messages.length === 0 && <div className="grid gap-2 sm:grid-cols-2">{PROMPTS.map((prompt) => <button key={prompt} className="card p-3 text-left text-sm" onClick={() => send(prompt)}>{prompt}</button>)}</div>}
            {messages.map((message, index) => (
              <div key={index} className={message.role === "user" ? "ml-auto max-w-xl rounded-2xl bg-forest px-4 py-2 text-white" : "max-w-3xl"}>
                {message.tools.length > 0 && (
                  <ul className="mb-2 rounded-xl border border-line bg-ivory p-2 text-xs text-muted">
                    {message.tools.map((tool, i) => (
                      <li key={i}>
                        {tool.name} · {tool.status === "started" ? "Started" : tool.status === "failed" ? "Failed" : "Completed"}
                        {tool.summary ? ` · ${tool.summary}` : ""}
                      </li>
                    ))}
                  </ul>
                )}
                {message.text && <p className="whitespace-pre-wrap">{message.text}</p>}
                {message.dishes && message.dishes.length > 0 && (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {message.dishes.map((dish) => (
                      <FoodCard key={dish.id + dish.restaurant_id} dish={dish} adding={addingId === dish.id} onOpen={() => {}} onAdd={() => addDish(dish)} />
                    ))}
                  </div>
                )}
                {message.preview && <PreviewCard preview={message.preview} active={message.preview.confirmation_id === lastPreview?.confirmation_id && !message.order} onConfirm={() => send("yes", { confirm_order: true })} />}
                {message.receipt && <ReceiptCard receipt={message.receipt} />}
                {message.order && !message.receipt && <p className="mt-2 text-sm font-semibold">Order placed. <Link className="underline" href="/orders">Track it</Link></p>}
              </div>
            ))}
            {busy && <Spinner label="Genie is checking the menu." />}
            {error && <Notice tone="error">{error}</Notice>}
            <div ref={end} />
          </div>
          <div className="border-t border-line p-3">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <button type="button" onClick={listen} className={`grid h-14 w-14 place-items-center rounded-full text-sm font-semibold text-white ${listening ? "bg-mango" : "bg-forest"}`}>
                {listening ? "Stop" : "Mic"}
              </button>
              <div>
                <p className="text-sm font-semibold text-ink">{stateLabel}</p>
                {listening && <div className="voice-wave" aria-hidden="true"><span /><span /><span /><span /><span /></div>}
                {voiceNote && <p className="text-sm text-muted">{voiceNote}</p>}
                {text && listening && <p className="text-sm text-ink">Heard: {text}</p>}
              </div>
            </div>
            <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
              <label className="text-muted">Language
                <select className="ml-2 rounded-lg border border-line px-2 py-1" value={language} onChange={(event) => {
                  const next = event.target.value as Lang;
                  setLanguage(next);
                  localStorage.setItem("twiggy_lang", next);
                }}>
                  <option value="auto">Auto</option>
                  <option value="english">English</option>
                  <option value="hindi">Hindi</option>
                  <option value="hinglish">Hinglish</option>
                </select>
              </label>
              <label className="text-muted"><input className="mr-1" type="checkbox" checked={speakReplies} onChange={(event) => setSpeakReplies(event.target.checked)} />Speak replies</label>
              <label className="text-muted"><input className="mr-1" type="checkbox" checked={voiceMode} onChange={(event) => setVoiceMode(event.target.checked)} />Voice conversation</label>
            </div>
            <form className="flex flex-wrap gap-2" onSubmit={(event: FormEvent) => { event.preventDefault(); send(text); }}>
              <input className="input min-w-[12rem] flex-1" value={text} onChange={(e) => { editedRef.current = true; window.clearTimeout(autoSendRef.current); setText(e.target.value); }} placeholder="Kuch spicy suggest karo / Find something spicy under ₹300." />
              <Button type="button" variant="ghost" onClick={speakLast}>Replay</Button>
              <Button type="button" variant="ghost" onClick={stopSpeak} disabled={!speaking}>Stop voice</Button>
              <Button disabled={busy}>Send</Button>
            </form>
          </div>
        </main>
        <aside className="rounded-2xl border border-line bg-white p-4 lg:w-80">
          <h2 className="font-display font-semibold">Your cart</h2>
          {!cart || cart.items.length === 0 ? <p className="mt-3 text-sm text-muted">Cart is empty.</p> : <>
            <p className="mt-2 text-sm">{cart.restaurant?.name}</p>
            <ul className="mt-3 space-y-2">{cart.items.map((item) => <li key={item.dish_id} className="flex items-center justify-between gap-2 text-sm">
              <span>{item.quantity} × {item.name}</span>
              <span className="flex items-center gap-1">
                <button className="btn-ghost px-2" onClick={() => changeQty(item.dish_id, item.quantity - 1)}>-</button>
                {item.quantity}
                <button className="btn-ghost px-2" onClick={() => changeQty(item.dish_id, item.quantity + 1)}>+</button>
              </span>
            </li>)}</ul>
            <p className="mt-3 text-sm text-muted">Subtotal ₹{cart.total} · Delivery ₹{cart.delivery_fee ?? 0} · Tax ₹{cart.taxes ?? 0}</p>
            <p className="mt-1 font-semibold">₹{cart.total} · about {cart.eta_minutes} min · Home delivery</p>
            <Button className="mt-3 w-full" onClick={async () => {
              try {
                const preview = await api<Preview>("/api/orders/preview", { method: "POST", json: { approve_high_value: false } });
                setMessages((rows) => [...rows, { role: "genie", text: "Please confirm this home delivery order.", tools: [], preview }]);
              } catch (err) {
                const code = err instanceof Error ? err.message : "";
                if (code === "HIGH_VALUE_APPROVAL_REQUIRED") await refreshCart();
                else setError(code);
              }
            }}>Preview order</Button>
            {cart.validation === "HIGH_VALUE_APPROVAL_REQUIRED" && <Button variant="ghost" className="mt-2 w-full" onClick={async () => {
              const preview = await api<Preview>("/api/orders/preview", { method: "POST", json: { approve_high_value: true } });
              setMessages((rows) => [...rows, { role: "genie", text: "Approved. Confirm to place this order.", tools: [], preview }]);
            }}>I approve an order above ₹2,000</Button>}
          </>}
        </aside>
      </div>
    </div>
  );
}

function PreviewCard({ preview, active, onConfirm }: { preview: Preview; active: boolean; onConfirm: () => void }) {
  return <div className="card mt-2 p-3 text-sm">
    <p className="font-semibold">Order preview · Home delivery</p>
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
  return <div className="card mt-2 p-3 text-sm">
    <p className="font-semibold">Receipt {receipt.order_id}</p>
    <p>{receipt.restaurant.name} · {receipt.fulfilment.replace("_", " ")}</p>
    {receipt.items.map((item) => <p key={item.dish_id ?? item.name}>{item.quantity} × {item.name}</p>)}
    <p>Subtotal ₹{receipt.subtotal} · Delivery ₹{receipt.delivery_fee} · Tax ₹{receipt.taxes}</p>
    <p>Total ₹{receipt.total} · about {receipt.eta_minutes} min</p>
    <p>{receipt.delivery_address}</p>
    <p>Payment: {receipt.payment.status.replaceAll("_", " ")}</p>
    <p className="text-muted">{receipt.payment.note}</p>
    <p>Tracking: {receipt.tracking.replaceAll("_", " ")}</p>
    {receipt.notifications.map((row) => <p key={row.channel} className="text-muted">{row.channel}: {row.status.replaceAll("_", " ")}</p>)}
    <Link className="mt-2 inline-block underline" href="/orders">Track this order</Link>
  </div>;
}
