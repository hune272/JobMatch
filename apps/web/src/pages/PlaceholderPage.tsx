import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { Screen } from '@/screens';

export function PlaceholderPage({ screen }: { screen: Screen }) {
  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-bold">{screen.label}</h1>
      <p className="mt-1 text-muted-foreground">{screen.description}</p>
      <Card className="mt-6">
        <CardHeader>
          <CardTitle>În lucru</CardTitle>
          <CardDescription>Ecranul acesta vine într-un milestone următor.</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Vezi planul din README (M1–M5).
        </CardContent>
      </Card>
    </div>
  );
}
