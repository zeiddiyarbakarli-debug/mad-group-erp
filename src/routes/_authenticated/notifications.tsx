import { createFileRoute } from "@tanstack/react-router";
import { CheckCheck } from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";
import { NOTIFICATION_PAGE, useNotifications } from "@/lib/notifications";
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from "@/components/erp";
import { NotificationItem, useOpenNotification } from "@/components/notification-bell";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/notifications")({
  head: () => ({
    meta: [
      { title: "Notifications | MAD Group" },
      { name: "description", content: "Your MAD Group activity notifications." },
      { property: "og:title", content: "MAD Group Notifications" },
      { property: "og:description", content: "Task, blueprint, photo and payment activity." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: NotificationsPage,
});

function NotificationsPage() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [limit, setLimit] = useState(NOTIFICATION_PAGE);
  const { list, markRead, markAllRead } = useNotifications(user?.id, limit);
  const openItem = useOpenNotification((id) => markRead.mutate(id));
  const rows = list.data?.rows ?? [];
  return (
    <>
      <PageHeader
        title={t("notifications")}
        description={t("notificationsHint")}
        actions={
          <Button
            variant="outline"
            disabled={(list.data?.unread ?? 0) === 0 || markAllRead.isPending}
            onClick={() => markAllRead.mutate()}
          >
            <CheckCheck className="size-4" />
            {t("markAllRead")}
          </Button>
        }
      />
      <div className="card-surface overflow-hidden">
        {list.isLoading ? (
          <ListSkeleton />
        ) : list.isError ? (
          <ErrorState retry={() => void list.refetch()} error={list.error} />
        ) : rows.length === 0 ? (
          <EmptyState title={t("noNotifications")} />
        ) : (
          <div className="divide-y">
            {rows.map((item) => (
              <NotificationItem key={item.id} item={item} onOpen={openItem} />
            ))}
          </div>
        )}
      </div>
      {rows.length >= limit && (
        <div className="mt-4 text-center">
          <Button variant="outline" onClick={() => setLimit((value) => value + NOTIFICATION_PAGE)}>
            {t("showMore")}
          </Button>
        </div>
      )}
    </>
  );
}
