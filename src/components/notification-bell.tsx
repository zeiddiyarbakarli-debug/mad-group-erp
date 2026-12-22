import { useRouter } from "@tanstack/react-router";
import { Bell, CheckCheck } from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/lib/auth";
import type { Row } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { useLanguage } from "@/lib/i18n";
import { useNotifications } from "@/lib/notifications";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export function NotificationItem({
  item,
  onOpen,
}: {
  item: Row<"notifications">;
  onOpen: (item: Row<"notifications">) => void;
}) {
  const { language, localize } = useLanguage();
  const body = localize(item.body_ar, item.body_en);
  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      className={cn(
        "flex w-full items-start gap-3 px-4 py-3 text-start transition-colors hover:bg-muted",
        !item.read_at && "bg-accent",
      )}
    >
      <span
        className={cn(
          "mt-1.5 size-2 shrink-0 rounded-full",
          item.read_at ? "bg-transparent" : "bg-primary",
        )}
        aria-hidden
      />
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-semibold">
          {localize(item.title_ar, item.title_en)}
        </span>
        {body && (
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">{body}</span>
        )}
        <span className="numeric mt-1 block text-[10px] text-muted-foreground">
          {formatDateTime(item.created_at, language)}
        </span>
      </span>
    </button>
  );
}

/** Opens the record a notification points to and marks it read. */
export function useOpenNotification(markRead: (id: string) => void) {
  const router = useRouter();
  return (item: Row<"notifications">) => {
    if (!item.read_at) markRead(item.id);
    if (item.link && item.link.startsWith("/")) router.history.push(item.link);
  };
}

export function NotificationBell() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { list, markRead, markAllRead } = useNotifications(user?.id, 8);
  const openItem = useOpenNotification((id) => markRead.mutate(id));
  const unread = list.data?.unread ?? 0;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={unread > 0 ? `${t("notifications")} (${unread})` : t("notifications")}
          title={t("notifications")}
        >
          <Bell className="size-4" strokeWidth={1.7} />
          {unread > 0 && (
            <span className="numeric absolute -end-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold leading-4 text-primary-foreground">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(92vw,360px)] p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="text-sm font-semibold">{t("notifications")}</p>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 text-[11px]"
            disabled={unread === 0 || markAllRead.isPending}
            onClick={() => markAllRead.mutate()}
          >
            <CheckCheck className="size-3.5" />
            {t("markAllRead")}
          </Button>
        </div>
        <div className="max-h-[60vh] divide-y overflow-y-auto">
          {list.isLoading ? (
            <p className="p-6 text-center text-xs text-muted-foreground" role="status">
              {t("loading")}
            </p>
          ) : list.isError ? (
            <p className="p-6 text-center text-xs text-destructive" role="alert">
              {t("error")}
            </p>
          ) : list.data && list.data.rows.length === 0 ? (
            <p className="p-6 text-center text-xs text-muted-foreground">{t("noNotifications")}</p>
          ) : (
            list.data?.rows.map((item) => (
              <NotificationItem
                key={item.id}
                item={item}
                onOpen={(row) => {
                  setOpen(false);
                  openItem(row);
                }}
              />
            ))
          )}
        </div>
        <div className="border-t p-2">
          <Button
            variant="ghost"
            size="sm"
            className="w-full text-xs"
            onClick={() => {
              setOpen(false);
              void router.navigate({ to: "/notifications" });
            }}
          >
            {t("viewAllNotifications")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
