"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { importLabCatalogFromJson } from "@/lib/actions/laboratory";
import { toast } from "sonner";
import { Upload } from "lucide-react";

export function ImportCatalogDialog() {
  const [isOpen, setIsOpen] = useState(false);
  const [jsonText, setJsonText] = useState("");
  const [isPending, startTransition] = useTransition();

  const handleImport = () => {
    if (!jsonText) { toast.error("Please paste JSON data first."); return; }
    
    startTransition(async () => {
      const res = await importLabCatalogFromJson(jsonText);
      if (res.success) {
        toast.success(res.message || "Imported successfully!");
        setIsOpen(false);
        setJsonText("");
      } else {
        toast.error(res.error || "Failed to import.");
      }
    });
  };

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setIsOpen(true)}>
        <Upload className="mr-2 h-4 w-4" /> Import JSON
      </Button>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-[#17212F] rounded-xl shadow-xl w-full max-w-2xl p-6 space-y-4">
            <h3 className="text-lg font-bold">Import Laboratory Catalog</h3>
            <p className="text-sm text-muted-foreground">
              Paste your JSON array of tests here. You can generate this using ChatGPT for any tests you want.
            </p>
            <Textarea 
              className="h-[300px] font-mono text-xs" 
              placeholder='[ { "category": "Hematology", "name": "CBC", "code": "CBC", "parameters": [...] } ]'
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setIsOpen(false)}>Cancel</Button>
              <Button onClick={handleImport} disabled={isPending}>
                {isPending ? "Importing..." : "Import Data"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}