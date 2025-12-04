import { useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { geminiApi } from "@/lib/gemini";
import { storageUtils } from "@/lib/storage";

interface ReplaceApiKeyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApiKeyReplaced?: () => void;
}

export const ReplaceApiKeyDialog = ({
  open,
  onOpenChange,
  onApiKeyReplaced,
}: ReplaceApiKeyDialogProps) => {
  const [newApiKey, setNewApiKey] = useState("");
  const [isValidating, setIsValidating] = useState(false);

  const handleReplace = async () => {
    if (!newApiKey.trim()) {
      toast.error("Please enter a new API key");
      return;
    }

    setIsValidating(true);

    try {
      const isValid = await geminiApi.testApiKey(newApiKey);

      if (isValid) {
        storageUtils.replaceApiKey(newApiKey);
        toast.success("API key replaced successfully!");
        setNewApiKey("");
        onOpenChange(false);
        
        if (onApiKeyReplaced) {
          onApiKeyReplaced();
        }
      } else {
        toast.error("Invalid API key. Please check and try again.");
      }
    } catch (error) {
      toast.error("Failed to validate new API key");
    } finally {
      setIsValidating(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>API Quota Exceeded</AlertDialogTitle>
          <AlertDialogDescription>
            Your current API key has reached its quota limit. Please replace it with a new one to continue
            generating content.
          </AlertDialogDescription>
        </AlertDialogHeader>
        
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="newApiKey">New Gemini API Key</Label>
            <Input
              id="newApiKey"
              type="password"
              placeholder="Enter your new API key"
              value={newApiKey}
              onChange={(e) => setNewApiKey(e.target.value)}
              disabled={isValidating}
            />
            <p className="text-xs text-muted-foreground">
              Your API key is stored locally and never sent to our servers
            </p>
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <AlertDialogCancel disabled={isValidating}>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={handleReplace} disabled={isValidating || !newApiKey.trim()}>
            {isValidating ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Validating...
              </>
            ) : (
              "Replace API Key"
            )}
          </AlertDialogAction>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
};
