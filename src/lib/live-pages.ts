// Kept free of every other dependency: the proxy imports it.

type Kind = "products" | "category";
type Answer = { exists: boolean; to?: string | null };

// Only "exists" is taken from the list. A page removed since then is still answered by the page itself.
const LIST_FOR_MS = 60 * 60_000;
const RETRY_AFTER_MS = 60_000;

/**
 * Tells the proxy whether a product or category exists. The whole list is read once and kept, because every question is
 * a billed request to our own API: asking page by page made hundreds of thousands a month. An address missing from the
 * list (new, moved or wrong) is asked about on its own, each time, so a new product opens at once.
 */
export function createPageLookup(getJson: (path: string, origin: string) => Promise<unknown>, now: () => number = Date.now) {
  let known = new Set<string>();
  let readAgainAt = 0;
  let reading: Promise<void> | null = null;

  async function readList(origin: string) {
    try {
      const list = (await getJson("/api/live-pages", origin)) as { products: string[]; categories: string[] };
      known = new Set([...list.products.map((s) => `products:${s}`), ...list.categories.map((s) => `category:${s}`)]);
      readAgainAt = now() + LIST_FOR_MS;
    } catch {
      known = new Set();
      readAgainAt = now() + RETRY_AFTER_MS;
    }
  }

  return async function lookup(kind: Kind, slug: string, origin: string): Promise<Answer> {
    if (now() >= readAgainAt) {
      // Visitors arriving together share one read.
      reading ??= readList(origin).finally(() => {
        reading = null;
      });
      await reading;
    }
    if (known.has(`${kind}:${slug}`)) return { exists: true };
    const route = kind === "products" ? "product-redirect" : "category-exists";
    return (await getJson(`/api/${route}?slug=${encodeURIComponent(slug)}`, origin)) as Answer;
  };
}
