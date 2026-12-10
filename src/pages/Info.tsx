// Brand and policy pages: About, Contact, FAQs, Shipping, Returns,
// Privacy and Terms.

import { useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ChevronDown, Mail, MapPin, Phone } from "lucide-react";
import { api } from "../api";
import { FIELDS } from "../fields";
import { IMAGES } from "../images";
import { Eyebrow } from "../components";
import { inputCls, labelCls, primaryBtn } from "./Account";
import { useStore } from "../context/store";

export type InfoPageKey =
  | "about"
  | "contact"
  | "faq"
  | "shipping"
  | "returns"
  | "privacy"
  | "terms";

function PageShell({
  eyebrow,
  title,
  intro,
  children,
}: {
  eyebrow: string;
  title: string;
  intro?: string;
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <div className="text-center">
        <Eyebrow>{eyebrow}</Eyebrow>
        <h1 className="font-display mt-2 text-4xl font-medium sm:text-5xl">{title}</h1>
        {intro && (
          <p className="mx-auto mt-3 max-w-xl font-light leading-relaxed text-[#81796e]">
            {intro}
          </p>
        )}
      </div>
      <div className="mt-10">{children}</div>
    </main>
  );
}

function Prose({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-4 font-light leading-relaxed text-[#5c554b]">
      {children}
    </div>
  );
}

function H3({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="font-display pt-4 text-2xl font-medium text-[#29251f]">
      {children}
    </h2>
  );
}

const FAQS: Array<{ q: string; a: string }> = [
  {
    q: "Is your jewellery real gold?",
    a: "No — YOUR JEWEL HOUSE specialises in premium artificial jewellery. Every piece is gold-plated alloy with an anti-tarnish finish, designed to look and feel like fine jewellery at an honest price. Product pages always state the exact material.",
  },
  {
    q: "How do I pay for my order?",
    a: "Most pieces are Cash on Delivery across Pakistan — you pay in cash when your order arrives. Some pieces are marked Advance Payment on their product page: for those, payment is taken first, before dispatch, and we contact you after you place the order to arrange it. Online payment by card is being connected and will be announced as soon as the payment provider is live.",
  },
  {
    q: "Do I need an account to place an order?",
    a: "Yes — orders are placed with a YOUR JEWEL HOUSE account, so you can track every order from your profile. You can browse and fill your bag as a guest; at checkout you will be asked to create your account or sign in, and your bag stays saved. Once your account is made, you stay signed in on this device and will not be asked to sign in again unless you sign out.",
  },
  {
    q: "How long does delivery take?",
    a: "Orders are dispatched within 1–2 working days and typically arrive in 2–4 working days nationwide. Delivery is a flat Rs. 250 and complimentary on orders over Rs. 5,000.",
  },
  {
    q: "Can I use a coupon code?",
    a: "Yes. Enter your code in your bag or at checkout and the discount is applied before you place the order. Current offers are shown on the bag and checkout pages.",
  },
  {
    q: "What if my piece arrives damaged?",
    a: "Tell us within 48 hours of delivery with a photo, and we will replace the piece or refund you — whichever you prefer. See our Return & Exchange Policy for details.",
  },
  {
    q: "How should I care for my jewellery?",
    a: "Keep pieces dry and away from perfume and water, and store them in the pouch provided. With gentle care the anti-tarnish finish keeps its glow for years.",
  },
  {
    q: "Do you offer gift packaging?",
    a: "Every order arrives in our gift-ready box with a care pouch at no extra charge. You can add delivery instructions at checkout if the order is a surprise.",
  },
];

function FaqPage() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <PageShell
      eyebrow="Help Centre"
      title="Frequently Asked Questions"
      intro="Everything about our pieces, delivery and returns. Still unsure? Write to us from the Contact page."
    >
      <div className="divide-y divide-[#e8e2d8] border-y border-[#e8e2d8]">
        {FAQS.map((f, i) => (
          <div key={f.q}>
            <button
              type="button"
              aria-expanded={open === i}
              onClick={() => setOpen(open === i ? null : i)}
              className="flex w-full items-center justify-between gap-4 py-5 text-left"
            >
              <span className="font-display text-xl font-medium">{f.q}</span>
              <ChevronDown
                size={18}
                className={`shrink-0 text-[#a98850] transition-transform ${open === i ? "rotate-180" : ""}`}
              />
            </button>
            {open === i && (
              <p className="pb-5 font-light leading-relaxed text-[#5c554b]">{f.a}</p>
            )}
          </div>
        ))}
      </div>
    </PageShell>
  );
}

function ContactPage() {
  const storefront = useQuery({
    queryKey: ["storefront"],
    queryFn: () => api.getStorefront({}),
  });
  const settings = storefront.data?.settings ?? {};
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const send = useMutation({
    mutationFn: () =>
      api.submitContactMessage({
        name: name.trim(),
        email: email.trim(),
        subject: subject.trim(),
        message: message.trim(),
      }),
    onSuccess: () => {
      setStatus("Thank you — your message is with our team. We reply within one working day.");
      setName("");
      setEmail("");
      setSubject("");
      setMessage("");
    },
    onError: (err) =>
      setStatus(err instanceof Error ? err.message : "Your message could not be sent. Please try again."),
  });
  return (
    <PageShell
      eyebrow="We reply within one working day"
      title="Contact Us"
      intro="Questions about an order, a piece, or a gift you are planning — write to us and a real person from the studio will answer."
    >
      <div className="grid gap-8 md:grid-cols-[240px_1fr]">
        <div className="space-y-5 text-sm">
          <p className="flex items-start gap-3">
            <Mail size={18} className="mt-0.5 shrink-0 text-[#a98850]" />
            <span>
              <span className="block font-medium uppercase tracking-[0.12em]">Email</span>
              <span className="font-light">{settings["contact_email"] ?? "care@yourjewelhouse.pk"}</span>
            </span>
          </p>
          <p className="flex items-start gap-3">
            <Phone size={18} className="mt-0.5 shrink-0 text-[#a98850]" />
            <span>
              <span className="block font-medium uppercase tracking-[0.12em]">Phone / WhatsApp</span>
              <span className="font-light">
                {settings["contact_phone"] &&
                settings["contact_phone"] !== "+92 300 123 4567"
                  ? settings["contact_phone"]
                  : "Message us through this form"}
              </span>
            </span>
          </p>
          <p className="flex items-start gap-3">
            <MapPin size={18} className="mt-0.5 shrink-0 text-[#a98850]" />
            <span>
              <span className="block font-medium uppercase tracking-[0.12em]">Studio</span>
              <span className="font-light">Lahore, Pakistan — online store, delivering nationwide.</span>
            </span>
          </p>
        </div>
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            if (name.trim().length < 2) return setStatus("Please enter your name.");
            if (message.trim().length < 5) return setStatus("Please write a few words so we can help.");
            setStatus(null);
            send.mutate();
          }}
          className="space-y-4 border border-[#e8e2d8] bg-white p-6"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ct-name" className={labelCls}>Your name</label>
              <input id="ct-name" {...FIELDS.submitContactMessage.name} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label htmlFor="ct-email" className={labelCls}>Email</label>
              <input id="ct-email" {...FIELDS.submitContactMessage.email} type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
            </div>
          </div>
          <div>
            <label htmlFor="ct-subject" className={labelCls}>Subject (optional)</label>
            <input id="ct-subject" {...FIELDS.submitContactMessage.subject} value={subject} onChange={(e) => setSubject(e.target.value)} className={inputCls} placeholder="Order YJH-…, sizing, gifting…" />
          </div>
          <div>
            <label htmlFor="ct-message" className={labelCls}>Message</label>
            <textarea id="ct-message" {...FIELDS.submitContactMessage.message} value={message} onChange={(e) => setMessage(e.target.value)} rows={5} className="w-full border border-[#e8e2d8] bg-white px-4 py-3 text-sm outline-none focus:border-[#c5a46d]" />
          </div>
          {status && <p role="status" className="text-sm text-[#4c6b4f]">{status}</p>}
          <button type="submit" disabled={send.isPending} className={primaryBtn}>
            {send.isPending ? "Sending…" : "Send message"}
          </button>
        </form>
      </div>
    </PageShell>
  );
}

function AboutPage() {
  const { navigate } = useStore();
  return (
    <main>
      <PageShell
        eyebrow="Est. in Lahore"
        title="About YOUR JEWEL HOUSE"
        intro="A personal brand built on one belief: beautiful jewellery should be worn every day, not locked away for a price."
      >
        <img
          src={IMAGES["editorial-hands"]}
          alt="Hands wearing stacked gold rings and bracelets from YOUR JEWEL HOUSE"
          className="aspect-[16/8] w-full object-cover"
        />
        <div className="mt-10">
          <Prose>
            <p>
              YOUR JEWEL HOUSE is a Pakistani artificial jewellery label with a
              fine-jewellery soul. We design necklaces, earrings, rings,
              bangles, sets and anklets in warm champagne-gold tones, then plate,
              polish and inspect every piece by hand before it leaves our
              Lahore studio.
            </p>
            <H3>Why artificial, proudly</H3>
            <p>
              Precious metal prices have put heirloom design out of everyday
              reach. Our answer is craft, not compromise: substantial plating,
              nickel-free posts, anti-tarnish finishes and stones set by hand —
              jewellery that carries the light of the real thing, at a price
              that lets you wear it on a Tuesday.
            </p>
            <H3>How we work</H3>
            <p>
              Small collections, honestly described. Every product page states
              its true material and finish; every order is payable on delivery
              so you can hold your piece before you pay for it; and every
              parcel leaves with a care pouch and our 7-day exchange promise.
            </p>
          </Prose>
          <button
            type="button"
            onClick={() => navigate({ name: "shop" })}
            className="mt-8 bg-[#29251f] px-8 py-3.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#faf8f4]"
          >
            Shop the collection
          </button>
        </div>
      </PageShell>
    </main>
  );
}

export function InfoPage({ page }: { page: InfoPageKey }) {
  switch (page) {
    case "about":
      return <AboutPage />;
    case "contact":
      return <ContactPage />;
    case "faq":
      return <FaqPage />;
    case "shipping":
      return (
        <PageShell eyebrow="Good to know" title="Shipping Policy" intro="How and when your order reaches you, anywhere in Pakistan.">
          <Prose>
            <H3>Dispatch</H3>
            <p>Orders are prepared and dispatched within 1–2 working days (Monday–Saturday) from our Lahore studio. You will receive your order number on the confirmation screen the moment your order is placed.</p>
            <H3>Delivery time &amp; charges</H3>
            <p>Delivery takes 2–4 working days nationwide. A flat fee of Rs. 250 applies, and delivery is complimentary on all orders over Rs. 5,000 (after any coupon discount).</p>
            <H3>Payment on delivery</H3>
            <p>Cash on Delivery orders are paid when the parcel arrives — please keep the exact total ready, as our courier partners cannot always provide change for large notes. Pieces marked Advance Payment are paid first, before dispatch; we contact you after the order is placed to arrange that payment.</p>
            <H3>Undelivered orders</H3>
            <p>If the courier cannot reach you, they will attempt delivery again the next working day. After two failed attempts the parcel returns to us and we will contact you to rearrange delivery.</p>
          </Prose>
        </PageShell>
      );
    case "returns":
      return (
        <PageShell eyebrow="Shop with confidence" title="Return & Exchange Policy" intro="We want every piece to be loved. If it is not right, here is exactly what to do.">
          <Prose>
            <H3>7-day exchange</H3>
            <p>Unused pieces in their original packaging can be exchanged within 7 days of delivery for another design or size. Write to us from the Contact page with your order number and we will arrange the exchange.</p>
            <H3>Damaged or incorrect items</H3>
            <p>If your order arrives damaged, defective or different from what you ordered, tell us within 48 hours with a photo. We will replace the piece or refund you in full — your choice — and cover the return courier.</p>
            <H3>Hygiene note</H3>
            <p>For hygiene reasons, earrings that have been worn cannot be exchanged unless they arrived damaged or defective.</p>
            <H3>Refunds</H3>
            <p>Approved refunds for prepaid amounts are returned to the original payment method within 5–7 working days. Cash on Delivery orders are refunded by bank transfer.</p>
          </Prose>
        </PageShell>
      );
    case "privacy":
      return (
        <PageShell eyebrow="Your information" title="Privacy Policy" intro="What we collect, why, and the control you keep over it.">
          <Prose>
            <H3>What we collect</H3>
            <p>When you create an account or place an order we collect your name, email, phone number and delivery address — the details needed to serve you. Passwords are stored only as salted cryptographic hashes; we never see or store them in plain text.</p>
            <H3>How we use it</H3>
            <p>Your details are used to process orders, provide delivery updates, maintain your wishlist and account, and — only if you subscribe — send our newsletter. We do not sell your personal information.</p>
            <H3>Your choices</H3>
            <p>You can update your profile and addresses at any time from My Account, and unsubscribe from the newsletter with one click in any email. To have your account data deleted, contact us and we will remove it, keeping only the order records the law requires.</p>
            <H3>Cookies &amp; local storage</H3>
            <p>Your shopping bag and sign-in session are kept in your browser's local storage so the store works between visits. On our live store we also use the Meta Pixel to measure visits and advertising performance — for example page views, product views, pieces added to your bag, checkout starts and completed orders. It may use cookies or similar identifiers set by Meta. We do not send Meta your name, email, phone number or delivery address through this pixel.</p>
          </Prose>
        </PageShell>
      );
    case "terms":
      return (
        <PageShell eyebrow="The fine print, plainly" title="Terms & Conditions" intro="The agreement between you and YOUR JEWEL HOUSE when you shop with us.">
          <Prose>
            <H3>Products &amp; pricing</H3>
            <p>All products are artificial (imitation) jewellery; materials and finishes are stated on each product page. Prices are in Pakistani Rupees (Rs.) and include applicable taxes. We confirm the price and stock of every item from our live catalogue when your order is placed; if an item has just sold out, we will contact you before dispatch.</p>
            <H3>Orders</H3>
            <p>An order is confirmed when it is saved and you receive an order number. We may cancel an order that cannot be fulfilled (for example, an out-of-stock piece) and will tell you promptly.</p>
            <H3>Payment</H3>
            <p>Cash on Delivery is available nationwide on pieces marked for it. Pieces marked Advance Payment are paid first, before dispatch. Online card payment will be offered only once a verified payment provider is connected; until then no online payment will be taken or represented as completed.</p>
            <H3>Intellectual property</H3>
            <p>The YOUR JEWEL HOUSE name, photography and designs belong to the brand and may not be reproduced without permission.</p>
          </Prose>
        </PageShell>
      );
  }
}
