// Client-safe (no Node imports): the product-page fields the drafter may quote from.
export const PAGE_FIELDS = [
  "title",
  "price",
  "size",
  "description",
  "ingredient_list",
  "allergen_statement",
  "usage_instructions",
] as const;
export type PageField = (typeof PAGE_FIELDS)[number];

export const FIELD_LABELS: Record<PageField, string> = {
  title: "Title",
  price: "Price",
  size: "Size",
  description: "Description",
  ingredient_list: "Ingredients",
  allergen_statement: "Allergen statement",
  usage_instructions: "How to use",
};
