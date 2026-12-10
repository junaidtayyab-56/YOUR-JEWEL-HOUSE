// Starter catalogue for YOUR JEWEL HOUSE.
//
// This is the same catalogue that supabase/setup.sql seeds into the
// database. It is used by the "Sync catalogue" action on the Supabase
// Setup page, and as the product data source if the Supabase tables
// have not been created yet (so a fresh clone still renders the store
// locally — orders and accounts always require the real tables).

export interface SeedCategory {
  slug: string;
  name: string;
  description: string;
  imageKey: string;
}

export interface SeedProduct {
  slug: string;
  category: string;
  name: string;
  description: string;
  material: string;
  colour: string;
  price: number;
  salePrice: number | null;
  stock: number;
  featured?: boolean;
  bestseller?: boolean;
  daysAgo: number;
  images: string[];
}

export const SEED_CATEGORIES: SeedCategory[] = [
  { slug: "earrings", name: "Earrings", description: "Drops, hoops and studs that catch the light.", imageKey: "earrings-oval" },
  { slug: "necklaces", name: "Necklaces", description: "Delicate chains and pendants, layered or alone.", imageKey: "necklace-flora" },
  { slug: "rings", name: "Rings", description: "Sculpted bands and signets in warm gold tones.", imageKey: "ring-band" },
  { slug: "bracelets", name: "Bracelets", description: "Cuffs and chains made to be worn every day.", imageKey: "bracelet-cuff" },
  { slug: "bangles", name: "Bangles", description: "Stacks and singles with a soft, musical shine.", imageKey: "bangles-stack" },
  { slug: "jewellery-sets", name: "Jewellery Sets", description: "Matched necklace and earring sets for occasions.", imageKey: "set-bridal" },
  { slug: "anklets", name: "Anklets", description: "Fine chains and charms for a finishing touch.", imageKey: "anklet-leaf" },
];

export const SEED_PRODUCTS: SeedProduct[] = [
  { slug: "aurelia-oval-drop-earrings", category: "earrings", name: "Aurelia Oval Drop Earrings", description: "A small polished stud linked to a larger hollow oval drop, finished with a soft brushed texture. Light on the ear and quietly sculptural — the pair that finishes both everyday tailoring and evening silk.", material: "Gold-plated alloy, nickel-free posts", colour: "Champagne Gold", price: 2450, salePrice: 1899, stock: 24, featured: true, daysAgo: 2, images: ["earrings-oval", "earrings-hoop"] },
  { slug: "meher-linked-hoop-earrings", category: "earrings", name: "Meher Linked Hoop Earrings", description: "Two interlocked oval hoops in a high-polish finish, photographed here on stone and silk. They move gently as you do, catching light from every angle.", material: "Gold-plated alloy, nickel-free posts", colour: "Champagne Gold", price: 1950, salePrice: null, stock: 31, daysAgo: 9, images: ["earrings-hoop", "earrings-oval"] },
  { slug: "leafline-drop-earrings", category: "earrings", name: "Leafline Abstract Drop Earrings", description: "Openwork leaf forms with a single bead at the centre of each tier — an artistic, gallery-like silhouette in polished gold tone.", material: "Gold-plated alloy", colour: "Yellow Gold", price: 2750, salePrice: 2199, stock: 0, bestseller: true, daysAgo: 21, images: ["earrings-leaf", "earrings-oval"] },
  { slug: "flora-circle-drop-necklace", category: "necklaces", name: "Flora Circle-Drop Necklace", description: "Interconnected circular links with diamond-accented floral details, ending in a circle-drop pendant set with sparkling cubic zirconia. Delicate at the collarbone, luminous in the evening.", material: "Gold-plated alloy with cubic zirconia", colour: "Champagne Gold", price: 3450, salePrice: 2799, stock: 18, featured: true, bestseller: true, daysAgo: 3, images: ["necklace-flora", "necklace-bead"] },
  { slug: "golden-bead-y-necklace", category: "necklaces", name: "Golden Bead Y Necklace", description: "Alternating smooth and filigree beads converge into a graceful Y-drop. A traditional silhouette refined for modern necklines.", material: "Gold-plated alloy beads", colour: "Yellow Gold", price: 3950, salePrice: null, stock: 12, daysAgo: 14, images: ["necklace-bead", "necklace-flora"] },
  { slug: "sculpted-gold-band-ring", category: "rings", name: "Engraved Motif Ring", description: "A signet-style ring whose face carries an engraved geometric pattern of diamonds and triangles, catching warm light with every turn of the hand. Photographed here on draped silk with dried blossoms.", material: "Gold-plated alloy", colour: "Yellow Gold", price: 1650, salePrice: 1299, stock: 40, bestseller: true, daysAgo: 5, images: ["ring-band", "ring-signet"] },
  { slug: "rope-twist-ring", category: "rings", name: "Rope Twist Ring", description: "A continuous braided rope texture wraps the entire band, giving a simple ring unusual depth and movement.", material: "Gold-plated alloy", colour: "Champagne Gold", price: 1450, salePrice: null, stock: 35, daysAgo: 7, images: ["ring-rope", "ring-band"] },
  { slug: "heritage-signet-ring", category: "rings", name: "Heritage Signet Ring", description: "A bold abstract signet with a smooth domed face on a polished band — a modern heirloom for the index finger or thumb.", material: "Gold-plated alloy", colour: "Yellow Gold", price: 1850, salePrice: 1499, stock: 22, daysAgo: 18, images: ["ring-signet", "ring-rope"] },
  { slug: "aria-cuff-bracelet-duo", category: "bracelets", name: "Aria Cuff Bracelet Duo", description: "Two open cuffs with a diamond-cut texture and spherical ends, paired with beaded closed bangles. Wear the duo together or split them across both wrists.", material: "Gold-plated metal", colour: "Champagne Gold", price: 2250, salePrice: null, stock: 16, featured: true, daysAgo: 4, images: ["bracelet-cuff", "bangles-stack"] },
  { slug: "classic-bangle-stack", category: "bangles", name: "Classic Bangle Stack — Set of 12", description: "A dozen fine bangles with a dotted, light-catching edge, fanned here on silk. The complete stack, ready for festive dressing.", material: "Gold-plated alloy", colour: "Yellow Gold", price: 2950, salePrice: 2399, stock: 20, bestseller: true, daysAgo: 6, images: ["bangles-stack", "bracelet-cuff"] },
  { slug: "traditional-etched-bangles", category: "bangles", name: "Traditional Etched Bangles", description: "Daily-wear bangles in a traditional gold-plated design with fine etched detailing — made to be stacked, gifted and kept.", material: "Gold-plated alloy", colour: "Yellow Gold", price: 2650, salePrice: null, stock: 14, daysAgo: 16, images: ["bangles-trad", "bangles-stack"] },
  { slug: "bridal-teardrop-necklace-set", category: "jewellery-sets", name: "Bridal Teardrop Necklace Set", description: "A floral-link necklace with a pavé teardrop pendant and matching drop earrings, presented on a linen bust. Made for the wedding season — luminous without ever shouting.", material: "Gold-plated alloy with cubic zirconia", colour: "Champagne Gold", price: 6950, salePrice: 5499, stock: 8, featured: true, bestseller: true, daysAgo: 1, images: ["set-bridal", "set-zirconia"] },
  { slug: "geometric-luxe-necklace-set", category: "jewellery-sets", name: "Geometric Luxe Necklace Set", description: "Polished gold bars engraved with leaf motifs, twin rows of clear stones and an asymmetric pendant cluster, with matching earrings. Contemporary geometry, festive light.", material: "Gold-plated alloy with cubic zirconia", colour: "Yellow Gold", price: 5950, salePrice: null, stock: 10, daysAgo: 11, images: ["set-geometric", "set-bridal"] },
  { slug: "celeste-zirconia-necklace-set", category: "jewellery-sets", name: "Celeste Zirconia Necklace Set", description: "Floral motifs set with clear zirconia lead to a teardrop pendant, with matching stud-drop earrings — arranged here on white satin, exactly as it arrives in its gift box.", material: "Gold-plated alloy with cubic zirconia", colour: "Champagne Gold", price: 4950, salePrice: 3999, stock: 15, daysAgo: 8, images: ["set-zirconia", "set-geometric"] },
  { slug: "leaf-motif-anklet-pair", category: "anklets", name: "Leaf Motif Anklet Pair", description: "A repeating leaf motif along a fine chain, finished with tiny bells on one ankle. Photographed worn — the way anklets are meant to be seen.", material: "Gold-plated alloy", colour: "Yellow Gold", price: 1750, salePrice: 1399, stock: 28, daysAgo: 10, images: ["anklet-leaf", "anklet-charm"] },
  { slug: "charm-chain-anklet-pair", category: "anklets", name: "Charm Chain Anklet Pair", description: "A delicate chain with ornate charms spaced along the front of the foot and a small charm at the clasp. Subtle, bright and endlessly giftable.", material: "Gold-plated alloy", colour: "Champagne Gold", price: 1550, salePrice: null, stock: 26, daysAgo: 13, images: ["anklet-charm", "anklet-leaf"] },
];

export const SEED_SETTINGS: Record<string, string> = {
  store_name: "YOUR JEWEL HOUSE",
  announcement: "Complimentary delivery across Pakistan on orders over Rs. 5,000",
  delivery_fee: "250",
  free_delivery_above: "5000",
  contact_email: "care@yourjewelhouse.pk",
  contact_phone: "",
  hero_image_key: "hero",
  hero_image_source: "library",
  hero_image_url: "",
  hero_visible: "true",
  hero_eyebrow: "The New Collection",
  hero_title_top: "Elegance in",
  hero_title_accent: "Detail.",
  hero_subtitle:
    "Hand-finished artificial jewellery in warm champagne gold — necklaces, earrings, rings and sets designed to be worn, loved and kept. Delivered across Pakistan — Cash on Delivery or advance payment, as marked on each piece.",
  hero_caption_kicker: "As worn",
  hero_caption: "The Layered Gold Edit",
};

export const SEED_COUPON = {
  code: "WELCOME10",
  description: "10% off your first order over Rs. 2,000",
  discountType: "percent" as const,
  discountValue: 10,
  minSubtotal: 2000,
  isActive: true,
  firstOrderOnly: true,
};
