import { cn } from "@/lib/utils";

/** MAD Group wordmark (the crane stands in for the "r"). Files live in /public/brand. */
export function BrandLogo({
  tone = "color",
  className,
}: {
  tone?: "color" | "inverse" | "orange";
  className?: string;
}) {
  return (
    <img
      src={`/brand/logo-${tone}.svg`}
      alt="MAD Group"
      width={700}
      height={108}
      decoding="async"
      className={cn("block h-auto w-auto select-none", className)}
      draggable={false}
    />
  );
}

/** Square app mark (M on anthracite) for collapsed navigation. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <img
      src="/brand/icon.svg"
      alt="MAD Group"
      width={32}
      height={32}
      decoding="async"
      className={cn("block size-8 select-none", className)}
      draggable={false}
    />
  );
}
