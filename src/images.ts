// Owned photography for the store, downloaded at build time from real
// jewellery product photography. Database rows store an image *key*; this
// map resolves keys to the bundled asset URLs.

import hero from "./assets/hero.jpg";
import editorialHands from "./assets/editorial-hands.png";
import earringsOval from "./assets/earrings-oval.jpg";
import earringsHoop from "./assets/earrings-hoop.jpg";
import earringsLeaf from "./assets/earrings-leaf.jpg";
import necklaceFlora from "./assets/necklace-flora.jpg";
import necklaceBead from "./assets/necklace-bead.jpg";
import ringBand from "./assets/ring-band.jpg";
import ringRope from "./assets/ring-rope.png";
import ringSignet from "./assets/ring-signet.jpg";
import braceletCuff from "./assets/bracelet-cuff.jpg";
import banglesStack from "./assets/bangles-stack.png";
import banglesTrad from "./assets/bangles-trad.jpg";
import setBridal from "./assets/set-bridal.webp";
import setGeometric from "./assets/set-geometric.png";
import setZirconia from "./assets/set-zirconia.jpg";
import ankletLeaf from "./assets/anklet-leaf.png";
import ankletCharm from "./assets/anklet-charm.jpg";

export const IMAGES: Record<string, string> = {
  hero,
  "editorial-hands": editorialHands,
  "earrings-oval": earringsOval,
  "earrings-hoop": earringsHoop,
  "earrings-leaf": earringsLeaf,
  "necklace-flora": necklaceFlora,
  "necklace-bead": necklaceBead,
  "ring-band": ringBand,
  "ring-rope": ringRope,
  "ring-signet": ringSignet,
  "bracelet-cuff": braceletCuff,
  "bangles-stack": banglesStack,
  "bangles-trad": banglesTrad,
  "set-bridal": setBridal,
  "set-geometric": setGeometric,
  "set-zirconia": setZirconia,
  "anklet-leaf": ankletLeaf,
  "anklet-charm": ankletCharm,
};

export function img(key: string | undefined | null): string {
  if (!key) return IMAGES["earrings-oval"]!;
  // Uploaded product photos arrive as ready-to-show URLs (the admin's
  // own 1–4 photos per product); library pictures arrive as keys.
  if (/^(https?:\/\/|\.?\/|blob:|data:)/i.test(key)) return key;
  return IMAGES[key] ?? IMAGES["earrings-oval"]!;
}
