// Homepage: editorial hero, shop-by-category, new arrivals, best sellers,
// featured collection banner, brand story, testimonials, gallery, newsletter.

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, RefreshCcw, ShieldCheck, Truck } from "lucide-react";
import { api } from "../api";
import { IMAGES, img } from "../images";
import {
Eyebrow,
NewsletterForm,
ProductCard,
SectionHeading,
SkeletonCard,
Stars,
} from "../components";
import { useStore } from "../context/store";
import { StoriesSection } from "../Stories";

const TESTIMONIALS = [
  {
    quote:
      "The bridal set looked far more expensive than it was. The finish is soft, not brassy — I wore it for six hours and forgot it was on.",
    name: "Ayesha K.",
    city: "Lahore",
    rating: 5,
  },
  {
    quote:
      "My bangles arrived in two days, beautifully packed. The stack has that gentle sound and shine I remember from my mother's set.",
    name: "Mahnoor S.",
    city: "Karachi",
    rating: 5,
  },
  {
    quote:
      "I order the oval drops for every occasion now. Cash on delivery made the first order easy to trust — the quality did the rest.",
    name: "Fatima R.",
    city: "Islamabad",
    rating: 5,
  },
];

const GALLERY_KEYS = [
  "earrings-oval",
  "editorial-hands",
  "set-bridal",
  "ring-rope",
  "anklet-leaf",
  "necklace-bead",
];

export function HomePage() {
  const { navigate } = useStore();
  const storefront = useQuery({
    queryKey: ["storefront"],
    queryFn: () => api.getStorefront({}),
    // The hero picture must always be the one the admin set, so the
    // homepage re-checks settings on every mount instead of trusting
    // a cached copy from earlier in the session.
    staleTime: 0,
  });
  // No hero flash, ever: the hero picture is rendered only after the
  // settings fetch for this mount has settled. Until then a neutral
  // placeholder holds the space — the default/old picture is never
  // put in the page, not even for one paint. (If fresh settings are
  // already in hand on the first render, there is nothing to wait for.)
  const [heroSettled, setHeroSettled] = useState(
    () => Boolean(storefront.data) && !storefront.isFetching,
  );
  useEffect(() => {
    if (storefront.data && !storefront.isFetching) setHeroSettled(true);
  }, [storefront.data, storefront.isFetching]);
  const data = storefront.data;
  const coupons = useQuery({
    queryKey: ["active-coupons"],
    queryFn: () => api.listActiveCoupons({}),
  });
  const offer = coupons.data?.coupons[0];
  const featuredSet =
    data?.featured.find((p) => p.unlimitedOrders || p.stock > 0) ??
    data?.featured[0];

  // Hero content is managed in Admin → Homepage (CMS): the picture can be
  // replaced or hidden, and every line of text edited, without code.
  const settings = data?.settings ?? {};
  // The hero picture may only appear once the admin's actual choice is
  // known: settings settled for this mount AND the hero keys present.
  // If settings fail to load, the placeholder stays — the default
  // picture is never substituted in.
  const heroReady =
    heroSettled &&
    Boolean(data) &&
    ("hero_image_key" in settings || "hero_image_source" in settings);
  const heroVisible = heroReady && settings["hero_visible"] !== "false";
  // Reserve the picture's space while settings load so the layout does
  // not jump when the chosen picture appears.
  const heroSlot = !heroReady || heroVisible;
  const heroKey =
    settings["hero_image_key"] && IMAGES[settings["hero_image_key"]]
      ? settings["hero_image_key"]
      : "hero";
  // The admin chooses the hero picture either from the built-in picture
  // library or by uploading their own photo (Admin → Homepage). An
  // uploaded photo wins when selected; if its URL is missing for any
  // reason the library picture shows instead of a broken image.
  const heroUploadedUrl =
    settings["hero_image_source"] === "upload"
      ? settings["hero_image_url"] || ""
      : "";
  const heroSrc = heroUploadedUrl || IMAGES[heroKey];
  // Preload the chosen picture off-screen and only render it once it
  // has fully loaded, so the first hero pixels a visitor sees are the
  // admin's picture itself — never alt text or a half-painted image.
  const [heroLoadedSrc, setHeroLoadedSrc] = useState("");
  const [heroFailedSrc, setHeroFailedSrc] = useState("");
  useEffect(() => {
    if (!heroVisible || !heroSrc) return;
    let cancelled = false;
    const probe = new Image();
    probe.onload = () => {
      if (!cancelled) setHeroLoadedSrc(heroSrc);
    };
    probe.onerror = () => {
      if (!cancelled) setHeroFailedSrc(heroSrc);
    };
    probe.src = heroSrc;
    if (probe.complete && probe.naturalWidth > 0) setHeroLoadedSrc(heroSrc);
    return () => {
      cancelled = true;
    };
  }, [heroVisible, heroSrc]);
  const heroImageReady = heroVisible && heroLoadedSrc === heroSrc;
  const heroEyebrow = settings["hero_eyebrow"] || "The New Collection";
  const heroTitleTop = settings["hero_title_top"] || "Elegance in";
  const heroTitleAccent = settings["hero_title_accent"] || "Detail.";
  const heroSubtitle =
    settings["hero_subtitle"] ||
    "Hand-finished artificial jewellery in warm champagne gold — necklaces, earrings, rings and sets designed to be worn, loved and kept. Delivered across Pakistan — Cash on Delivery or advance payment, as marked on each piece.";
  const heroCaptionKicker = settings["hero_caption_kicker"] || "As worn";
  const heroCaption = settings["hero_caption"] || "The Layered Gold Edit";

  return (
    <main>
      {/* ------------------------------------------------------- stories */}
      <StoriesSection />

      {/* ---------------------------------------------------------- hero */}
      <section
        className={`mx-auto grid max-w-7xl items-center gap-8 px-4 pb-16 pt-8 sm:px-6 lg:gap-14 lg:pt-14 ${
          heroSlot ? "lg:grid-cols-2" : ""
        }`}
      >
        <div className={`order-1 ${heroSlot ? "" : "mx-auto max-w-2xl text-center"}`}>
          <Eyebrow>{heroEyebrow}</Eyebrow>
          <h1 className="font-display mt-4 text-5xl font-medium leading-[1.05] text-[#29251f] sm:text-6xl lg:text-7xl">
            {heroTitleTop}
            <br />
            Every <em className="text-[#a98850]">{heroTitleAccent}</em>
          </h1>
          <p
            className={`mt-5 text-base font-light leading-relaxed text-[#81796e] sm:text-lg ${
              heroSlot ? "max-w-md" : "mx-auto max-w-xl"
            }`}
          >
            {heroSubtitle}
          </p>
          <div className={`mt-8 flex flex-wrap gap-3 ${heroSlot ? "" : "justify-center"}`}>
            <button
              type="button"
              onClick={() => navigate({ name: "shop" })}
              className="inline-flex h-13 items-center gap-2 bg-[#29251f] px-8 py-3.5 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#faf8f4] transition hover:bg-[#c5a46d] hover:text-white"
            >
              Shop the Collection <ArrowRight size={15} />
            </button>
            <button
              type="button"
              onClick={() => navigate({ name: "shop", category: "jewellery-sets" })}
              className="inline-flex items-center px-8 py-3.5 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#29251f] ring-1 ring-[#29251f] transition hover:bg-[#f1ede5]"
            >
              Bridal Sets
            </button>
          </div>
          <dl className={`mt-10 grid grid-cols-3 gap-4 border-t border-[#e8e2d8] pt-6 text-left sm:gap-8 ${heroSlot ? "" : "text-center"}`}>
            <div>
              <dt className="sr-only">Delivery</dt>
              <dd className="font-display text-xl font-medium">2–4 days</dd>
              <dd className="text-xs uppercase tracking-[0.14em] text-[#81796e]">Nationwide delivery</dd>
            </div>
            <div>
              <dt className="sr-only">Payment</dt>
              <dd className="font-display text-xl font-medium">COD / Advance</dd>
              <dd className="text-xs uppercase tracking-[0.14em] text-[#81796e]">As marked per piece</dd>
            </div>
            <div>
              <dt className="sr-only">Returns</dt>
              <dd className="font-display text-xl font-medium">7 days</dd>
              <dd className="text-xs uppercase tracking-[0.14em] text-[#81796e]">Easy exchange</dd>
            </div>
          </dl>
        </div>
        {(!heroReady || (heroVisible && !heroImageReady)) && (
          <div
            aria-hidden
            className={`order-2 aspect-[4/3] w-full bg-[#f1ede5] sm:aspect-[5/5] ${
              heroFailedSrc === heroSrc && heroVisible ? "" : "animate-pulse"
            }`}
          />
        )}
        {heroImageReady && (
          <div className="relative order-2">
            <img
              src={heroSrc}
              alt={
                !heroUploadedUrl && heroKey === "hero"
                  ? "Model wearing layered gold jewellery — chain necklace, stacked rings and ear cuff"
                  : heroCaption
              }
              className="aspect-[4/3] w-full object-cover sm:aspect-[5/5]"
            />
            <div className="absolute bottom-4 left-4 bg-[#faf8f4]/95 px-4 py-3 backdrop-blur">
              <p className="text-[10px] uppercase tracking-[0.22em] text-[#a98850]">{heroCaptionKicker}</p>
              <p className="font-display text-lg font-medium leading-tight">{heroCaption}</p>
            </div>
          </div>
        )}
      </section>

      {/* ---------------------------------------------------- trust strip */}
      <section className="border-y border-[#e8e2d8] bg-[#f1ede5]/80">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-7 sm:grid-cols-3 sm:px-6">
          {[
            { icon: Truck, title: "Nationwide Delivery", text: "Rs. 250 flat — free on orders over Rs. 5,000." },
            { icon: ShieldCheck, title: "Anti-Tarnish Finish", text: "Nickel-free, skin-friendly plating on every piece." },
            { icon: RefreshCcw, title: "7-Day Exchange", text: "Changed your mind? Exchange within 7 days, unused." },
          ].map((f) => (
            <div key={f.title} className="flex items-start gap-3">
              <f.icon size={22} className="mt-0.5 shrink-0 text-[#a98850]" />
              <div>
                <p className="text-sm font-medium uppercase tracking-[0.14em]">{f.title}</p>
                <p className="mt-0.5 text-sm font-light text-[#81796e]">{f.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------------ categories */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <SectionHeading
          eyebrow="Curated for you"
          title="Shop by Category"
          action={
            <button
              type="button"
              onClick={() => navigate({ name: "shop" })}
              className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#a98850] hover:text-[#29251f]"
            >
              View all <ArrowRight size={14} />
            </button>
          }
        />
        {storefront.isPending ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {(data?.categories ?? []).map((c) => (
              <button
                key={c.slug}
                type="button"
                onClick={() => navigate({ name: "shop", category: c.slug })}
                className="group cursor-pointer text-left"
              >
                <span className="block overflow-hidden bg-[#f1ede5]">
                  <img
                    src={img(c.imageKey)}
                    alt={c.name}
                    loading="lazy"
                    className="aspect-[4/5] w-full object-cover transition-transform duration-700 group-hover:scale-[1.05]"
                  />
                </span>
                <span className="font-display mt-3 block text-xl font-medium">{c.name}</span>
                <span className="block text-xs uppercase tracking-[0.16em] text-[#81796e]">
                  {c.productCount} {c.productCount === 1 ? "piece" : "pieces"}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* --------------------------------------------------- new arrivals */}
      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
        <SectionHeading eyebrow="Just arrived" title="New Arrivals" />
        {storefront.isPending ? (
          <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-4">
            {(data?.newArrivals ?? []).slice(0, 4).map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        )}
      </section>

      {/* ------------------------------------------- featured collection */}
      {featuredSet && (
        <section className="bg-[#29251f] text-[#faf8f4]">
          <div className="mx-auto grid max-w-7xl items-center lg:grid-cols-2">
            <img
              src={img(featuredSet.images[0])}
              alt={featuredSet.name}
              loading="lazy"
              className="h-full max-h-[520px] w-full object-cover"
            />
            <div className="px-4 py-12 sm:px-10 lg:py-20">
              <Eyebrow>Featured Collection</Eyebrow>
              <h2 className="font-display mt-3 text-4xl font-medium leading-tight sm:text-5xl">
                The Wedding
                <br />
                Season Edit
              </h2>
              <p className="mt-4 max-w-md font-light leading-relaxed text-[#cbbfa9]">
                Matched sets made for mehndis, baraats and every celebration
                after — beginning with our{" "}{featuredSet.name},
                finished by hand in champagne gold.
              </p>
              <button
                type="button"
                onClick={() =>
                  navigate({ name: "product", slug: featuredSet.slug })
                }
                className="mt-8 inline-flex items-center gap-2 bg-[#c5a46d] px-8 py-3.5 text-[11px] font-semibold uppercase tracking-[0.22em] text-white transition hover:bg-[#a98850]"
              >
                Discover the Set <ArrowRight size={15} />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* ---------------------------------------------------- best sellers */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <SectionHeading
          eyebrow="Loved most"
          title="Best Sellers"
          action={
            <button
              type="button"
              onClick={() => navigate({ name: "shop" })}
              className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#a98850] hover:text-[#29251f]"
            >
              Shop all <ArrowRight size={14} />
            </button>
          }
        />
        {storefront.isPending ? (
          <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-4">
            {(data?.bestSellers ?? []).slice(0, 4).map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        )}
      </section>

      {/* ----------------------------------------------------- brand story */}
      <section className="border-y border-[#e8e2d8] bg-[#f1ede5]/80">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2">
          <img
            src={IMAGES["editorial-hands"]}
            alt="Hands adorned with stacked gold rings and bracelets"
            loading="lazy"
            className="aspect-[4/3] w-full object-cover"
          />
          <div>
            <Eyebrow>Our Story</Eyebrow>
            <h2 className="font-display mt-3 text-4xl font-medium leading-tight">
              Jewellery that keeps
              <br />
              your moments close.
            </h2>
            <p className="mt-4 font-light leading-relaxed text-[#81796e]">
              YOUR JEWEL HOUSE began with a simple frustration: beautiful
              jewellery in Pakistan was either precious-metal expensive or
              disposable. We chose a third way — premium artificial jewellery
              with the weight, finish and care of the real thing, priced for
              real life.
            </p>
            <p className="mt-3 font-light leading-relaxed text-[#81796e]">
              Every piece is plated, polished and inspected by hand before it
              leaves our studio, and arrives in gift-ready packaging with a
              care pouch.
            </p>
            <button
              type="button"
              onClick={() => navigate({ name: "info", page: "about" })}
              className="mt-7 inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#29251f] underline decoration-[#c5a46d] decoration-2 underline-offset-8 hover:text-[#a98850]"
            >
              Read our story <ArrowRight size={14} />
            </button>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------- testimonials */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <SectionHeading eyebrow="From our customers" title="Worn & Loved" />
        <div className="grid gap-px border border-[#e8e2d8] bg-[#e8e2d8] md:grid-cols-3">
          {TESTIMONIALS.map((t) => (
            <figure key={t.name} className="bg-white/90 p-8">
              <Stars value={t.rating} size={15} />
              <blockquote className="font-display mt-4 text-[21px] font-medium leading-snug text-[#29251f]">
                “{t.quote}”
              </blockquote>
              <figcaption className="mt-5 text-xs uppercase tracking-[0.18em] text-[#81796e]">
                {t.name} — {t.city}
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* --------------------------------------------------------- gallery */}
      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
        <SectionHeading
          eyebrow="@yourjewelhouse"
          title="The Gallery"
          action={
            <a
              href="https://www.instagram.com"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#a98850] hover:text-[#29251f]"
            >
              Follow along <ArrowRight size={14} />
            </a>
          }
        />
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 sm:gap-3">
          {GALLERY_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              aria-label="Open the shop"
              onClick={() => navigate({ name: "shop" })}
              className="group overflow-hidden"
            >
              <img
                src={IMAGES[key]}
                alt=""
                loading="lazy"
                className="aspect-square w-full object-cover transition-transform duration-700 group-hover:scale-[1.06]"
              />
            </button>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------------ newsletter */}
      <section className="border-t border-[#e8e2d8] bg-white/75">
        <div className="mx-auto max-w-2xl px-4 py-16 text-center sm:px-6">
          <Eyebrow>The Inner Circle</Eyebrow>
          <h2 className="font-display mt-3 text-4xl font-medium">
            First looks, private offers.
          </h2>
          <p className="mx-auto mt-3 max-w-md font-light text-[#81796e]">
            Join the list for new collections and subscriber-only previews.
            {offer ? (
              <>
                {" "}Use code{" "}
                <strong className="font-medium text-[#29251f]">{offer.code}</strong>{" "}
                for{" "}
                {offer.description
                  ? offer.description.charAt(0).toLowerCase() + offer.description.slice(1)
                  : "a subscriber offer"}.
              </>
            ) : null}
          </p>
          <div className="mt-7 flex justify-center">
            <NewsletterForm />
          </div>
        </div>
      </section>
    </main>
  );
}
