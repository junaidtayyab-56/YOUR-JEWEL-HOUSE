// AI store assistant — floating chat on every storefront page.
//
// It does both jobs the owner asked for: answers customer questions
// (products, prices, delivery, Cash on Delivery / advance payment,
// coupons) and suggests matching pieces. Answers come from the
// askStoreAssistant server action, which grounds the model in the
// live catalogue, prices, stock and store settings — suggested
// products render as real cards with live price/stock, View and
// Add to Bag, so the chat can never show a stale or invented price.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { MessageCircle, Send, ShoppingBag, Sparkles, X } from "lucide-react";
import { api } from "./api";
import { FIELDS } from "./fields";
import { img } from "./images";
import { formatRs, useStore, type Product } from "./context/store";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  products?: Product[];
}

const GREETING: ChatMessage = {
  role: "assistant",
  content:
    "Assalam-o-Alaikum! Main YOUR JEWEL HOUSE ki store assistant hoon. Products, prices, delivery ya Cash on Delivery — jo poochna hai poochein, aur main aap ke liye pieces bhi suggest kar sakti hoon. (You can ask in English too!)",
};

const QUICK_PROMPTS = [
  "Delivery charges kitne hain?",
  "Cash on Delivery available hai?",
  "Rs. 2,000 ke andar ring suggest karein",
  "Best sellers dikhayein",
];

function SuggestedProduct({
  product,
  onView,
}: {
  product: Product;
  onView: () => void;
}) {
  const { addToCart, cart } = useStore();
  const soldOut = !product.unlimitedOrders && product.stock <= 0;
  const inBag = cart.find((l) => l.productId === product.id)?.qty ?? 0;
  const bagFull = !soldOut && !product.unlimitedOrders && inBag >= product.stock;
  const price = product.salePrice ?? product.price;
  return (
    <div className="flex gap-3 border border-[#e8e2d8] bg-white p-2.5">
      <button
        type="button"
        aria-label={`View ${product.name}`}
        onClick={onView}
        className="shrink-0 cursor-pointer"
      >
        <img
          src={img(product.images[0])}
          alt={product.name}
          className="h-16 w-14 object-cover"
          loading="lazy"
        />
      </button>
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={onView}
          className="block w-full cursor-pointer text-left"
        >
          <span className="font-display block truncate text-[17px] font-medium leading-tight text-[#29251f]">
            {product.name}
          </span>
          <span className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-sm">
            <span className="font-medium text-[#29251f]">{formatRs(price)}</span>
            {product.salePrice != null && (
              <span className="text-xs text-[#81796e] line-through">
                {formatRs(product.price)}
              </span>
            )}
            <span
              className={`text-xs ${soldOut ? "font-medium text-[#9c3d2e]" : "text-[#4c6b4f]"}`}
            >
              {soldOut
                ? "Out of Stock"
                : !product.unlimitedOrders && product.stock <= 5
                  ? `Only ${product.stock} left`
                  : "In stock"}
            </span>
          </span>
          {product.paymentOption === "advance" && (
            <span className="mt-0.5 block text-xs font-medium text-[#a98850]">
              Advance payment — pay before dispatch
            </span>
          )}
        </button>
        <span className="mt-1.5 flex gap-2">
          <button
            type="button"
            onClick={onView}
            className="border border-[#29251f] px-3 py-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-[#29251f] transition hover:bg-[#29251f] hover:text-[#faf8f4]"
          >
            View
          </button>
          <button
            type="button"
            disabled={soldOut || bagFull}
            onClick={() =>
              addToCart(
                product.id,
                1,
                product.unlimitedOrders ? undefined : product.stock,
                product,
              )
            }
            className="flex items-center gap-1.5 bg-[#29251f] px-3 py-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-[#faf8f4] transition hover:bg-[#a98850] disabled:cursor-not-allowed disabled:bg-[#81796e]"
          >
            <ShoppingBag size={12} />
            {soldOut ? "Sold out" : bagFull ? "All in bag" : "Add to Bag"}
          </button>
        </span>
      </div>
    </div>
  );
}

export function StoreAssistant() {
  const { navigate } = useStore();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([GREETING]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const ask = useMutation({
    mutationFn: (args: { message: string; history: ChatMessage[] }) =>
      api.askStoreAssistant({
        message: args.message,
        history: args.history
          .slice(-10)
          .map((m) => ({ role: m.role, content: m.content.slice(0, 1000) })),
      }),
    onSuccess: (res) => {
      setError(null);
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: res.reply, products: res.products },
      ]);
    },
    onError: () => {
      setError(
        "Sorry, assistant abhi jawab nahi de saki. Please dobara try karein — ya Contact page se message bhej dein.",
      );
    },
  });

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, ask.isPending, open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const send = (text: string) => {
    const message = text.trim();
    if (!message || ask.isPending) return;
    setError(null);
    setDraft("");
    setMessages((prev) => {
      ask.mutate({ message, history: prev.slice(1) });
      return [...prev, { role: "user", content: message }];
    });
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    send(draft);
  };

  if (!open) {
    return (
      <button
        type="button"
        aria-label="Open store assistant chat"
        onClick={() => setOpen(true)}
        className="fade-in fixed bottom-safe-offset-5 right-4 z-50 flex items-center gap-2 rounded-full bg-[#29251f] py-3 pl-4 pr-5 text-sm font-medium text-[#faf8f4] shadow-xl transition hover:bg-[#a98850] sm:right-6"
      >
        <Sparkles size={18} className="text-[#c5a46d]" />
        Ask Assistant
      </button>
    );
  }

  return (
    <section
      role="dialog"
      aria-label="Store assistant chat"
      className="fade-in fixed inset-x-3 bottom-safe-offset-4 z-50 flex max-h-[min(620px,82dvh)] flex-col border border-[#e8e2d8] bg-[#faf8f4] shadow-2xl sm:inset-x-auto sm:right-6 sm:w-[390px]"
    >
      <header className="flex items-center gap-3 bg-[#29251f] px-4 py-3 text-[#faf8f4]">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#c5a46d]/20">
          <Sparkles size={17} className="text-[#c5a46d]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="font-display block text-lg font-medium leading-tight">
            Store Assistant
          </span>
          <span className="block text-xs font-light text-[#d8d0c2]">
            Sawal poochein — products bhi suggest karungi
          </span>
        </span>
        <button
          type="button"
          aria-label="Close store assistant chat"
          onClick={() => setOpen(false)}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition hover:bg-white/10"
        >
          <X size={18} />
        </button>
      </header>

      <div
        ref={scrollRef}
        aria-live="polite"
        className="flex-1 space-y-3 overflow-y-auto px-3.5 py-4"
      >
        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "flex justify-end" : ""}>
            <div
              className={
                m.role === "user"
                  ? "max-w-[85%] bg-[#29251f] px-3.5 py-2.5 text-sm font-light leading-relaxed text-[#faf8f4]"
                  : "max-w-[92%] border border-[#e8e2d8] bg-white px-3.5 py-2.5 text-sm font-light leading-relaxed text-[#29251f]"
              }
            >
              <p className="whitespace-pre-wrap">{m.content}</p>
              {m.products && m.products.length > 0 && (
                <div className="mt-2.5 space-y-2">
                  {m.products.map((p) => (
                    <SuggestedProduct
                      key={p.id}
                      product={p}
                      onView={() => {
                        setOpen(false);
                        navigate({ name: "product", slug: p.slug });
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
        {ask.isPending && (
          <div className="max-w-[92%] border border-[#e8e2d8] bg-white px-3.5 py-3">
            <span className="flex items-center gap-2 text-sm font-light text-[#81796e]">
              <MessageCircle size={15} className="animate-pulse text-[#a98850]" />
              Assistant likh rahi hai…
            </span>
          </div>
        )}
        {error && (
          <div className="border border-[#e3c8c0] bg-[#fdf3f0] px-3.5 py-2.5 text-sm font-light text-[#9c3d2e]">
            {error}
          </div>
        )}
        {messages.length === 1 && !ask.isPending && (
          <div className="flex flex-wrap gap-2 pt-1">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => send(q)}
                className="rounded-full border border-[#c5a46d] bg-white px-3 py-1.5 text-xs font-medium text-[#a98850] transition hover:bg-[#c5a46d] hover:text-white"
              >
                {q}
              </button>
            ))}
          </div>
        )}
      </div>

      <form
        onSubmit={onSubmit}
        className="flex items-center gap-2 border-t border-[#e8e2d8] bg-white px-3 py-2.5"
      >
        <label className="sr-only" htmlFor="yjh-assistant-input">
          Ask the store assistant
        </label>
        <input
          id="yjh-assistant-input"
          ref={inputRef}
          {...FIELDS.askStoreAssistant.message}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Apna sawal likhein…"
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent px-1 py-2 text-sm font-light text-[#29251f] outline-none placeholder:text-[#81796e]"
        />
        <button
          type="submit"
          aria-label="Send message to store assistant"
          disabled={ask.isPending || !draft.trim()}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#29251f] text-[#faf8f4] transition hover:bg-[#a98850] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Send size={16} />
        </button>
      </form>
    </section>
  );
}
