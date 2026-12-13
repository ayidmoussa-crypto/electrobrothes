import { ProductEditor } from "@/components/admin/ProductEditor";
import { requireAdmin } from "@/lib/admin";
import { adminTr } from "@/lib/admin-lang";
import { editorOptions, emptyProduct } from "@/lib/admin-products";
import { adminTitle } from "@/lib/admin-title";

export const generateMetadata = () => adminTitle("إضافة منتج", "New product");

export default async function NewProduct() {
  const [, { lang }] = await Promise.all([requireAdmin(), adminTr()]);
  const options = await editorOptions(lang);
  return <ProductEditor initial={emptyProduct()} {...options} />;
}
