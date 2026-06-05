import { AppShell } from "@/components/app-shell";
import { CsvUpload } from "@/components/csv-upload";
import { ReceiptUpload } from "@/components/receipt-upload";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function UploadPage() {
  return (
    <AppShell>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">Upload</h1>
        <p className="text-sm text-muted-foreground">Import CSV transactions or extract an expense from a receipt image.</p>
      </div>
      <Tabs defaultValue="csv">
        <TabsList>
          <TabsTrigger value="csv">CSV import</TabsTrigger>
          <TabsTrigger value="receipt">Receipt image</TabsTrigger>
        </TabsList>
        <TabsContent value="csv">
          <CsvUpload />
        </TabsContent>
        <TabsContent value="receipt">
          <ReceiptUpload />
        </TabsContent>
      </Tabs>
    </AppShell>
  );
}
