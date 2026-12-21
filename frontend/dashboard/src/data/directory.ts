import { useEffect, useState } from "react";
import { supabase } from "../supabase";

export const PHOTO_KEYS = ["harvest", "growing", "early", "packed", "market"] as const;
export type PhotoKey = typeof PHOTO_KEYS[number];
export type PublicStore = {
  id: string;
  store_name: string;
  city: string;
  pickup: string;
  hours: string;
  price_per_kg: number;
  min_order_kg: number;
  availability: "available" | "limited" | "sold_out";
  next_harvest_at: string | null;
  contact_phone: string;
  contact_email: string;
  description: string;
  photo_key: PhotoKey;
  updated_at: string;
  rating_average: number | null;
  rating_count: number;
  under_review?: boolean;
};
export type StoreListing = Omit<PublicStore, "rating_average" | "rating_count"> & {
  owner_id: number;
  published: boolean;
  moderation: "visible" | "hidden";
};
export type StoreInput = Pick<StoreListing, "store_name" | "city" | "pickup" | "hours" | "price_per_kg" | "min_order_kg" | "availability" | "next_harvest_at" | "contact_phone" | "contact_email" | "description" | "photo_key" | "published">;

export async function directoryRequest<T>(name: string, args: Record<string, unknown> = {}, signal?: AbortSignal): Promise<T> {
  const request = supabase.rpc(name, args).abortSignal(signal ?? AbortSignal.timeout(10000));
  const { data, error } = await request;
  if (error) throw new Error("The store service is unavailable. Try again later or contact the administrator.");
  return data as T;
}

function isPublicStore(value: unknown): value is PublicStore {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return ["id", "store_name", "city", "pickup", "hours", "contact_phone", "contact_email", "description", "updated_at"].every((key) => typeof row[key] === "string")
    && Number.isFinite(Date.parse(String(row.updated_at)))
    && ["price_per_kg", "min_order_kg"].every((key) => typeof row[key] === "number" && Number.isFinite(row[key]) && Number(row[key]) > 0)
    && ["available", "limited", "sold_out"].includes(String(row.availability))
    && PHOTO_KEYS.some((key) => key === row.photo_key)
    && (row.next_harvest_at === null || typeof row.next_harvest_at === "string" && Number.isFinite(Date.parse(row.next_harvest_at)))
    && (row.rating_average === null || typeof row.rating_average === "number" && row.rating_average >= 1 && row.rating_average <= 5)
    && typeof row.rating_count === "number" && Number.isInteger(row.rating_count) && row.rating_count >= 0
    && (row.under_review === undefined || typeof row.under_review === "boolean");
}

export function useDirectory(storeId?: string) {
  const [stores, setStores] = useState<PublicStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  useEffect(() => { setOffset(0);setStores([]);setHasMore(false); }, [storeId]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const name = storeId ? "public_store_details" : "public_store_directory";
    const args = storeId ? { target_store_id: storeId } : { page_limit: 100, page_offset: offset };
    directoryRequest<unknown>(name, args, AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]))
      .then((data) => {
        const rows = storeId ? data === null ? [] : [data] : data;
        if (!Array.isArray(rows) || !rows.every(isPublicStore)) throw new Error("The store service returned an invalid response. Please try again later.");
        if (!controller.signal.aborted) {
          setStores((current) => offset && !storeId ? [...new Map([...current, ...rows].map((row) => [row.id, row])).values()] : rows);
          setHasMore(!storeId && rows.length === 100);
        }
      })
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [attempt, storeId, offset]);
  // The server counts raw rows. Deduplication can shorten the displayed list.
  return { stores, loading, error, hasMore, loadMore: () => {
    if (!loading && hasMore && !error) setOffset(offset + 100);
  }, retry: () => setAttempt((n) => n + 1) };
}
