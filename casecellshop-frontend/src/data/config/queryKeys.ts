export const queryKeys = {
  products: ["products"] as const,
  order: (id: string) => ["order", id] as const,
};
