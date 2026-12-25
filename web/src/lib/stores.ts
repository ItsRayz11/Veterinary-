export interface Store {
  id: number;
  name: string;
  kind: string;
  kind_label: string;
  country: string;
  city: string;
  address: string;
  phone: string;
  website: string;
}
export interface Available {
  id: number;
  brand: string;
  contains: string;
  maker: string;
  pack: string;
  price: string | null;
  currency: string;
  price_on: string | null;
  counted_on: string;
  product: string | null;
  store: Store;
}
export const shortDate = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T00:00` : iso).toLocaleDateString(undefined, {
    dateStyle: "medium",
  });
