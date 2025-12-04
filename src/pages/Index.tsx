import { useState, useEffect } from "react";
import { ApiKeySetup } from "@/components/ApiKeySetup";
import { BookSetup } from "@/components/BookSetup";
import { ChapterWriter } from "@/components/ChapterWriter";
import { Navbar } from "@/components/Navbar";
import { ReplaceApiKeyDialog } from "@/components/ReplaceApiKeyDialog";
import { storageUtils } from "@/lib/storage";

type AppStep = "api-setup" | "book-setup" | "writing";

const Index = () => {
  const [step, setStep] = useState<AppStep>("api-setup");
  const [showApiDialog, setShowApiDialog] = useState(false);

  useEffect(() => {
    const apiKey = storageUtils.getApiKey();
    const project = storageUtils.getProject();

    if (apiKey && project) {
      setStep("writing");
    } else if (apiKey) {
      setStep("book-setup");
    }
  }, []);

  const handleStartNewProject = () => {
    setStep("book-setup");
  };

  const handleChangeApi = () => {
    setShowApiDialog(true);
  };

  const handleApiReplaced = () => {
    setShowApiDialog(false);
  };

  const handleHome = () => {
    setStep("api-setup");
    storageUtils.resetAllData();
  };

  return (
    <div className="pt-16">
      <Navbar
        currentStep={step}
        onNewProject={handleStartNewProject}
        onChangeApi={handleChangeApi}
        onHome={handleHome}
      />

      <ReplaceApiKeyDialog
        open={showApiDialog}
        onOpenChange={setShowApiDialog}
        onApiKeyReplaced={handleApiReplaced}
      />

      {step === "api-setup" && <ApiKeySetup onComplete={() => setStep("book-setup")} />}
      {step === "book-setup" && <BookSetup onComplete={() => setStep("writing")} />}
      {step === "writing" && <ChapterWriter onStartNewProject={handleStartNewProject} />}
    </div>
  );
};

export default Index;
