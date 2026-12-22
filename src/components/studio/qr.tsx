import { useEffect, useState } from "react";
import QRCode from "qrcode";

/** QR code as an inline PNG data URL, so it survives the print popup. */
export function Qr({ value, size = 96 }: { value: string; size?: number }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(value, { margin: 1, width: size * 3, errorCorrectionLevel: "M" })
      .then((u) => live && setSrc(u))
      .catch(() => live && setSrc(null));
    return () => {
      live = false;
    };
  }, [value, size]);
  if (!src) return null;
  return <img src={src} width={size} height={size} alt="QR" />;
}
