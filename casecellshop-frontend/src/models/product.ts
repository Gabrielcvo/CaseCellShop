export interface Product {
  id: string;
  name: string;
  priceCents: number;
  stock: number;
  imageUrl: string | null;
}

export interface ProductsPage {
  items: Product[];
  page: number;
  limit: number;
  total: number;
  hasNext: boolean;
}
