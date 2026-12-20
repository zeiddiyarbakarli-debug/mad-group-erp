import type { ReactNode } from "react";
import { TriangleAlert } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

/** In-app confirmation for destructive or sensitive actions. The browser's own confirm box is never used. */
export function ConfirmDrawer({
  open,
  onOpenChange,
  title,
  description,
  consequences,
  confirmLabel,
  onConfirm,
  pending,
  destructive = true,
  disabled,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  consequences?: string[];
  confirmLabel?: string;
  onConfirm: () => void;
  pending?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const { t, language } = useLanguage();
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next);
      }}
    >
      <SheetContent
        side={language === "ar" ? "left" : "right"}
        className="flex w-full flex-col gap-0 p-0 sm:max-w-md"
      >
        <SheetHeader className="border-b p-5 pe-12 text-start">
          <SheetTitle className="flex items-center gap-2 text-base">
            {destructive && <TriangleAlert className="size-4 text-destructive" />}
            {title}
          </SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {consequences && consequences.length > 0 && (
            <ul className="list-disc space-y-1.5 ps-5 text-xs leading-6 text-muted-foreground">
              {consequences.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
          {children}
        </div>
        <div className="flex justify-end gap-2 border-t p-4">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={!!pending}>
            {t("cancel")}
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            onClick={onConfirm}
            disabled={!!pending || !!disabled}
          >
            {pending ? t("saving") : (confirmLabel ?? t("delete"))}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
