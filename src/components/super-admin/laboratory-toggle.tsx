"use client";

import { useState, useTransition } from "react";
import { Switch } from "@/components/ui/switch";
import { toggleLaboratoryModule } from "@/lib/actions/laboratory";
import { toast } from "sonner"; // تأكد أنك تستخدم sonner أو استبدله بنظام الإشعارات لديك

export function LaboratoryToggle({ clinicId, initialEnabled }: { clinicId: string; initialEnabled: boolean }) {
  const [isEnabled, setIsEnabled] = useState(initialEnabled);
  const [isPending, startTransition] = useTransition();

  const handleToggle = (checked: boolean) => {
    setIsEnabled(checked);
    startTransition(async () => {
      try {
        await toggleLaboratoryModule(clinicId, checked);
        toast.success(`Laboratory module ${checked ? "enabled" : "disabled"}`);
      } catch (error) {
        setIsEnabled(!checked);
        toast.error("Failed to update laboratory status");
      }
    });
  };

  return (
    <div className="flex items-center justify-between p-4 border rounded-lg bg-card">
      <div className="space-y-0.5">
        <h4 className="font-medium">Laboratory Module</h4>
        <p className="text-sm text-muted-foreground">Enable or disable laboratory features for this clinic.</p>
      </div>
      <Switch
        checked={isEnabled}
        onCheckedChange={handleToggle}
        disabled={isPending}
      />
    </div>
  );
}