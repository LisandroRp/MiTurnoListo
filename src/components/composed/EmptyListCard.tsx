import { Card } from "@/components/ui/Card";

export function EmptyListCard({ message }: { message: string }) {
  return (
    <Card className="col-span-full w-full">
      <p className="text-sm text-muted">{message}</p>
    </Card>
  );
}
