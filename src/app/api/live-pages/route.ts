import { getCategories, getProductSlugs } from "@/lib/catalog";

// Used by the proxy: every product and category address on sale, in one answer. Public data (the sitemap lists the same).
export async function GET() {
  const [products, categories] = await Promise.all([getProductSlugs(), getCategories()]);
  return Response.json({ products: products.map((p) => p.slug), categories: categories.map((c) => c.slug) });
}
