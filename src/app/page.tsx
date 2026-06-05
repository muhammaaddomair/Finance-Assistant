import Link from "next/link";
import { BarChart3, Bot, ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function HomePage() {
  return (
    <main className="min-h-screen">
      <section className="mx-auto grid min-h-[88vh] max-w-6xl items-center gap-10 px-4 py-10 md:grid-cols-[1fr_420px]">
        <div>
          <div className="mb-5 inline-flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm text-muted-foreground">
            <BarChart3 className="h-4 w-4 text-primary" />
            Smart spending answers without sending raw history to AI
          </div>
          <h1 className="text-4xl font-semibold tracking-normal md:text-6xl">Personal Finance Assistant</h1>
          <p className="mt-5 max-w-2xl text-lg text-muted-foreground">
            Upload transactions, set budgets, detect subscriptions, and ask clear natural-language questions about your money.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/login"><Button>Sign in</Button></Link>
            <Link href="/signup"><Button variant="outline">Create account</Button></Link>
          </div>
        </div>
        <div className="grid gap-4">
          {[
            { title: "Database-first answers", icon: Bot, text: "Finance questions are routed to deterministic aggregate queries before AI summarization." },
            { title: "Receipt extraction", icon: ReceiptText, text: "Upload receipt images and save extracted totals as transactions." },
            { title: "Budget visibility", icon: BarChart3, text: "Track monthly category limits with warning and exceeded states." },
          ].map((item) => (
            <Card key={item.title}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <item.icon className="h-5 w-5 text-primary" />
                  {item.title}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">{item.text}</CardContent>
            </Card>
          ))}
        </div>
      </section>
    </main>
  );
}
