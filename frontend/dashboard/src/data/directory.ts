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

export function useDirectory() {
  const [stores, setStores] = useState<PublicStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    directoryRequest<PublicStore[]>("public_store_directory", {}, AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]))
      .then((data) => { if (!controller.signal.aborted) setStores(data); })
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [attempt]);
  return { stores, loading, error, retry: () => setAttempt((n) => n + 1) };
}
