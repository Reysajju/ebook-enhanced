import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Key, Plus, Home } from "lucide-react";

interface NavbarProps {
  currentStep: "api-setup" | "book-setup" | "writing";
  onNewProject: () => void;
  onChangeApi: () => void;
  onHome?: () => void;
}

export const Navbar = ({ currentStep, onNewProject, onChangeApi, onHome }: NavbarProps) => {
  return (
    <Card className="fixed top-0 left-0 right-0 shadow-medium rounded-none border-b border-t-0 border-l-0 border-r-0 z-50">
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-3 flex items-center justify-between">
        {/* Logo/Brand */}
        <div className="flex items-center gap-2">
          <div className="text-2xl font-bold bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
            📚 BookForge
          </div>
        </div>

        {/* Navigation Buttons */}
        <div className="flex items-center gap-2 md:gap-3">
          {/* Home/Back Button - Show when not on api-setup */}
          {currentStep !== "api-setup" && onHome && (
            <Button
              variant="outline"
              size="sm"
              onClick={onHome}
              title="Go to Home"
              className="hidden sm:flex items-center gap-2"
            >
              <Home className="w-4 h-4" />
              <span className="hidden md:inline">Home</span>
            </Button>
          )}

          {/* Change API Button - Show during writing or book-setup */}
          {(currentStep === "writing" || currentStep === "book-setup") && (
            <Button
              variant="outline"
              size="sm"
              onClick={onChangeApi}
              title="Change API Key"
              className="flex items-center gap-2"
            >
              <Key className="w-4 h-4" />
              <span className="hidden sm:inline">Change API</span>
            </Button>
          )}

          {/* New Project Button - Show only during writing */}
          {currentStep === "writing" && (
            <Button
              size="sm"
              onClick={onNewProject}
              className="bg-gradient-primary hover:opacity-90 flex items-center gap-2"
              title="Start New Project"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">New Project</span>
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
};
