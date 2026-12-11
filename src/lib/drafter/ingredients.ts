/**
 * Translation table from the words shoppers use ("coconut", "vit e") to the
 * INCI names on product labels ("Cocos Nucifera", "Tocopherol").
 *
 * This is NOT product knowledge. It never says what a product contains. It
 * only lets the drafter find a shopper's word in the page's own ingredient
 * list. Every presence or absence claim still comes from the page.
 */
export interface Concept {
  key: string;
  /** How to name it to the shopper. */
  label: string;
  /** Matches the shopper's wording. */
  ask: RegExp;
  /** Matches an entry in the INCI ingredient list. */
  inci: RegExp;
  kind?: "tree_nut" | "peanut" | "animal" | "fragrance_component" | "free_from" | "nut_adjacent";
  /** Entries that are commonly (not always) made from this ingredient. */
  possibleSources?: RegExp;
}

export const CONCEPTS: Concept[] = [
  // nuts
  { key: "almond", label: "almond", ask: /almond/i, inci: /prunus amygdalus dulcis|almond/i, kind: "tree_nut" },
  { key: "macadamia", label: "macadamia", ask: /macadamia/i, inci: /macadamia/i, kind: "tree_nut" },
  { key: "walnut", label: "walnut", ask: /walnut/i, inci: /juglans|walnut/i, kind: "tree_nut" },
  { key: "cashew", label: "cashew", ask: /cashew/i, inci: /anacardium|cashew/i, kind: "tree_nut" },
  { key: "hazelnut", label: "hazelnut", ask: /hazel ?nut/i, inci: /corylus|hazelnut/i, kind: "tree_nut" },
  { key: "pistachio", label: "pistachio", ask: /pistachio/i, inci: /pistacia|pistachio/i, kind: "tree_nut" },
  { key: "pecan", label: "pecan", ask: /pecan/i, inci: /carya|pecan/i, kind: "tree_nut" },
  { key: "brazil", label: "Brazil nut", ask: /brazil nut/i, inci: /bertholletia/i, kind: "tree_nut" },
  { key: "peanut", label: "peanut", ask: /peanut/i, inci: /arachis|peanut/i, kind: "peanut" },
  // nut-adjacent: often asked about by people with nut allergies
  {
    key: "coconut",
    label: "coconut",
    ask: /coco?n+ut/i,
    inci: /cocos nucifera|coconut/i,
    kind: "nut_adjacent",
    possibleSources: /coco-glucoside|cocoyl|caprylic\/capric triglyceride|coco-betaine|cocamid/i,
  },
  { key: "shea", label: "shea butter", ask: /shea|butyrospermum/i, inci: /butyrospermum|shea/i, kind: "nut_adjacent" },
  { key: "argan", label: "argan oil", ask: /argan/i, inci: /argania|argan/i, kind: "nut_adjacent" },
  { key: "apricot", label: "apricot kernel oil", ask: /apricot/i, inci: /prunus armeniaca|apricot/i, kind: "nut_adjacent" },
  // animal-derived
  { key: "beeswax", label: "beeswax", ask: /bees ?wax/i, inci: /cera alba|beeswax/i, kind: "animal" },
  { key: "honey", label: "honey", ask: /honey/i, inci: /\bmel\b|honey/i, kind: "animal" },
  { key: "lanolin", label: "lanolin", ask: /lanolin|\bwool\b/i, inci: /lanolin|adeps lanae/i, kind: "animal" },
  { key: "propolis", label: "propolis", ask: /propolis/i, inci: /propolis/i, kind: "animal" },
  // fragrance components
  { key: "linalool", label: "linalool", ask: /linalool/i, inci: /linalool/i, kind: "fragrance_component" },
  { key: "limonene", label: "limonene", ask: /limonene/i, inci: /limonene/i, kind: "fragrance_component" },
  { key: "citral", label: "citral", ask: /citral\b/i, inci: /citral\b/i, kind: "fragrance_component" },
  { key: "geraniol", label: "geraniol", ask: /geraniol/i, inci: /geraniol/i, kind: "fragrance_component" },
  { key: "citronellol", label: "citronellol", ask: /citronellol/i, inci: /citronellol/i, kind: "fragrance_component" },
  // free-from questions
  { key: "paraben", label: "parabens", ask: /paraben/i, inci: /paraben/i, kind: "free_from" },
  // everyday actives and botanicals
  { key: "vitamin_e", label: "vitamin E", ask: /vit(amin)?\.?\s?e\b|tocopherol/i, inci: /tocopher/i },
  { key: "vitamin_c", label: "vitamin C", ask: /vit(amin)?\.?\s?c\b|ascorb/i, inci: /ascorb/i },
  { key: "retinol", label: "retinol", ask: /retin(ol|al|oid)/i, inci: /retin(ol|al|yl)/i },
  { key: "niacinamide", label: "niacinamide", ask: /niacinamide/i, inci: /niacinamide/i },
  { key: "hyaluronic", label: "hyaluronic acid", ask: /hyaluron/i, inci: /hyaluron/i },
  { key: "salicylic", label: "salicylic acid", ask: /salicylic|\bbha\b/i, inci: /salicylic/i },
  { key: "glycerin", label: "glycerin", ask: /glycerin/i, inci: /glycerin/i },
  { key: "aloe", label: "aloe", ask: /\baloe/i, inci: /aloe/i },
  { key: "lavender", label: "lavender oil", ask: /lavender/i, inci: /lavandula/i },
  { key: "peppermint", label: "peppermint", ask: /peppermint/i, inci: /mentha piperita|peppermint/i },
  { key: "tea_tree", label: "tea tree oil", ask: /tea tree/i, inci: /melaleuca|tea tree/i },
  { key: "oat", label: "oat", ask: /\boats?\b|avena/i, inci: /avena|oat/i },
  { key: "jojoba", label: "jojoba oil", ask: /jojoba/i, inci: /simmondsia|jojoba/i },
  { key: "rosehip", label: "rosehip oil", ask: /rosehip/i, inci: /rosa canina|rosehip/i },
  { key: "cocoa", label: "cocoa butter", ask: /cocoa|cacao/i, inci: /theobroma|cocoa/i },
  { key: "zinc", label: "zinc", ask: /\bzinc\b/i, inci: /zinc/i },
  { key: "menthol", label: "menthol", ask: /menthol/i, inci: /menthol/i },
  { key: "camphor", label: "camphor", ask: /camphor/i, inci: /camphor/i },
  { key: "calendula", label: "calendula", ask: /calendula/i, inci: /calendula/i },
  { key: "squalane", label: "squalane", ask: /squalane/i, inci: /squalane/i },
  { key: "bakuchiol", label: "bakuchiol", ask: /bakuchiol/i, inci: /bakuchiol/i },
  { key: "ceramide", label: "ceramides", ask: /ceramide/i, inci: /ceramide/i },
  { key: "urea", label: "urea", ask: /\burea\b/i, inci: /\burea\b/i },
  { key: "sunflower", label: "sunflower oil", ask: /sunflower/i, inci: /helianthus|sunflower/i },
  { key: "castor", label: "castor oil", ask: /castor/i, inci: /ricinus|castor/i },
];

/** Label entries that indicate added fragrance. */
export const FRAGRANCE_INCI = /parfum|fragrance/i;

/** Label entries that are essential oils (botanical oils that give scent). */
export const ESSENTIAL_OIL_INCI =
  /lavandula.*oil|mentha.*oil|citrus.*peel oil|melaleuca.*oil|zingiber.*oil|rosa damascena flower oil|rosmarinus.*oil|eucalyptus.*oil/i;

/** Common cosmetic preservatives, used only to name what the page lists. */
export const PRESERVATIVE_INCI =
  /phenoxyethanol|sodium benzoate|potassium sorbate|ethylhexylglycerin|benzyl alcohol|sorbic acid|dehydroacetic acid/i;
