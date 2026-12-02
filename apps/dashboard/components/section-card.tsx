import { Card, CardContent } from "@/components/ui/card";

/**
 * Card with a muted header bar: icon chip + uppercase title. Shared by the
 * submission GL tab and the read-only policy line-of-business tabs.
 */
export function SectionCard({
  icon: Icon,
  title,
  action,
  children,
}: {
  icon: React.ElementType;
  title: string;
  /** Optional right-aligned content in the header bar (a badge, a count). */
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <div className="bg-muted/40 flex items-center gap-2 border-b px-5 py-3">
        <span className="bg-primary/10 text-primary flex size-7 items-center justify-center rounded-md">
          <Icon className="size-4" />
        </span>
        <h3 className="text-xs font-semibold uppercase tracking-wide">
          {title}
        </h3>
        {action && <div className="ml-auto">{action}</div>}
      </div>
      <CardContent className="p-5">{children}</CardContent>
    </Card>
  );
}
