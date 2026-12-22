import { useQuery } from "@tanstack/react-query";
import { fs } from "@/lib/studio";

export const CATALOG_BUCKET = "studio-catalog";
/** Stored in fs_products.image_url when the picture lives in the private bucket. */
export const isCatalogPath = (v: string | null | undefined): v is string =>
  !!v && v.startsWith(`${CATALOG_BUCKET}/`);
export const thumbPath = (full: string) => full.replace("/products/", "/thumbs/");

/** Resizes in the browser and re-encodes as WebP so storage and bandwidth stay small. */
export async function compressImage(file: Blob, maxSide: number, quality = 0.82): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k));
  const h = Math.max(1, Math.round(bmp.height * k));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("canvas");
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, w, h);
  g.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode"))), "image/webp", quality),
  );
}

export async function uploadCatalogImage(sku: string, file: Blob) {
  const full = await compressImage(file, 800);
  const thumb = await compressImage(file, 160, 0.78);
  const bucket = fs.storage.from(CATALOG_BUCKET);
  const a = await bucket.upload(`products/${sku}.webp`, full, {
    upsert: true,
    contentType: "image/webp",
  });
  if (a.error) throw a.error;
  const b = await bucket.upload(`thumbs/${sku}.webp`, thumb, {
    upsert: true,
    contentType: "image/webp",
  });
  if (b.error) throw b.error;
  return `${CATALOG_BUCKET}/products/${sku}.webp`;
}

/** Signed (1 hour) addresses for the thumbnails of the given products; other URLs pass through. */
export function useThumbUrls(images: (string | null | undefined)[]) {
  const paths = Array.from(new Set(images.filter(isCatalogPath).map(thumbPath))).sort();
  const q = useQuery({
    queryKey: ["studio", "thumbs", paths.length, paths[0] ?? "", paths[paths.length - 1] ?? ""],
    enabled: paths.length > 0,
    staleTime: 50 * 60_000,
    queryFn: async () => {
      const map = new Map<string, string>();
      const bucket = fs.storage.from(CATALOG_BUCKET);
      for (let i = 0; i < paths.length; i += 100) {
        const chunk = paths.slice(i, i + 100).map((p) => p.slice(CATALOG_BUCKET.length + 1));
        const { data, error } = await bucket.createSignedUrls(chunk, 3600);
        if (error) throw error;
        (data ?? []).forEach((d) => {
          if (d.path && d.signedUrl) map.set(`${CATALOG_BUCKET}/${d.path}`, d.signedUrl);
        });
      }
      return map;
    },
  });
  return (image: string | null | undefined) =>
    isCatalogPath(image) ? q.data?.get(thumbPath(image)) : (image ?? undefined);
}
