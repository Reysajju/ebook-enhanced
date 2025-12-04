import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { BookOpen, Plus, X, Upload } from "lucide-react";
import { BookConfig, BookProject, CHAPTER_LENGTH_PRESETS, ChapterLengthSetting, DEFAULT_CHAPTER_LENGTH, getChapterLengthPreset, Resource } from "@/types/book";
import { storageUtils } from "@/lib/storage";

interface BookSetupProps {
  onComplete: () => void;
  existingProject?: BookProject;
  inline?: boolean; // when true, render without the full-page wrapper (for modal use)
}

export const BookSetup = ({ onComplete, existingProject, inline = false }: BookSetupProps) => {
  const defaultConfig: BookConfig = {
    title: "",
    systemInstructions: "",
    style: "",
    language: "English",
    theme: "",
    mode: "",
    topic: "",
    chapterLength: DEFAULT_CHAPTER_LENGTH,
    tableOfContents: [""],
    additionalInfo: "",
    negativePrompt: "",
  };

  const [config, setConfig] = useState<BookConfig>(() => {
    if (existingProject?.config) {
      return {
        ...defaultConfig,
        ...existingProject.config,
        chapterLength: existingProject.config.chapterLength || DEFAULT_CHAPTER_LENGTH,
      };
    }
    return defaultConfig;
  });

  const [resources, setResources] = useState<Resource[]>(existingProject?.resources || []);
  const [newResourceName, setNewResourceName] = useState("");
  const [newResourceContent, setNewResourceContent] = useState("");

  const addChapter = () => setConfig({ ...config, tableOfContents: [...config.tableOfContents, ""] });

  const removeChapter = (index: number) =>
    setConfig({ ...config, tableOfContents: config.tableOfContents.filter((_, i) => i !== index) });

  const updateChapter = (index: number, value: string) => {
    const newTOC = [...config.tableOfContents];
    newTOC[index] = value;
    setConfig({ ...config, tableOfContents: newTOC });
  };

  const addResource = () => {
    if (!newResourceName.trim() || !newResourceContent.trim()) {
      toast.error("Please provide both a name and content for the resource");
      return;
    }
    const newResource: Resource = {
      id: crypto.randomUUID(),
      name: newResourceName,
      content: newResourceContent,
      type: "text",
      createdAt: new Date().toISOString(),
    };
    setResources([...resources, newResource]);
    setNewResourceName("");
    setNewResourceContent("");
    toast.success("Resource added!");
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validExtensions = ['.txt', '.md', '.json'];
    const ext = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
    if (!validExtensions.includes(ext)) {
      toast.error("Only .txt, .md, and .json files are supported");
      return;
    }

    try {
      const content = await file.text();
      const newResource: Resource = {
        id: crypto.randomUUID(),
        name: file.name,
        content,
        type: "text",
        createdAt: new Date().toISOString(),
      };
      setResources([...resources, newResource]);
      toast.success(`Resource "${file.name}" added!`);
    } catch (err) {
      toast.error("Failed to read file");
    }
    // Reset file input
    e.target.value = '';
  };

  const removeResource = (id: string) => {
    setResources(resources.filter(r => r.id !== id));
  };

  const lengthPreset = getChapterLengthPreset(config.chapterLength);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!config.title.trim()) return toast.error("Please enter a book title");
    if (!config.systemInstructions.trim()) return toast.error("Please enter system instructions");

    const filteredTOC = config.tableOfContents.filter((item) => item.trim() !== "");
    if (filteredTOC.length === 0) return toast.error("Please add at least one chapter to the table of contents");

    if (existingProject) {
      const updatedProject: BookProject = {
        ...existingProject,
        config: { ...config, tableOfContents: filteredTOC },
        resources,
        updatedAt: new Date().toISOString(),
      };
      storageUtils.saveProject(updatedProject);
      toast.success("Book configuration updated!");
      onComplete();
      return;
    }

    const project: BookProject = {
      id: Date.now().toString(),
      config: { ...config, tableOfContents: filteredTOC },
      chapters: [],
      resources,
      currentChapter: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    storageUtils.saveProject(project);
    toast.success("Book project created! You can start writing now.");
    onComplete();
  };

  const inner = (
    <div className="max-w-4xl mx-auto">
      <Card className="shadow-medium">
        <CardHeader>
          <div className="flex items-center gap-3 mb-2">
            <div className="flex items-center justify-center w-12 h-12 rounded-full bg-gradient-primary">
              <BookOpen className="w-6 h-6 text-primary-foreground" />
            </div>
            <div>
              <CardTitle className="text-2xl">Configure Your Book</CardTitle>
              <CardDescription>Set up your ebook parameters and structure</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid gap-6 md:grid-cols-2">
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="title">Book Title *</Label>
                <Input id="title" placeholder="Enter your book title" value={config.title} onChange={(e) => setConfig({ ...config, title: e.target.value })} />
              </div>

              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="systemInstructions">System Instructions *</Label>
                <Textarea id="systemInstructions" placeholder="Describe how the AI should write your book" value={config.systemInstructions} onChange={(e) => setConfig({ ...config, systemInstructions: e.target.value })} rows={4} />
              </div>

              <div className="space-y-2">
                <Label htmlFor="style">Writing Style</Label>
                <Input id="style" placeholder="e.g., Conversational, Academic, Narrative" value={config.style} onChange={(e) => setConfig({ ...config, style: e.target.value })} />
              </div>

              <div className="space-y-2">
                <Label htmlFor="language">Language</Label>
                <Input id="language" placeholder="e.g., English, Spanish, French" value={config.language} onChange={(e) => setConfig({ ...config, language: e.target.value })} />
              </div>

              <div className="space-y-2">
                <Label htmlFor="theme">Theme</Label>
                <Input id="theme" placeholder="e.g., Self-help, Technology, Fiction" value={config.theme} onChange={(e) => setConfig({ ...config, theme: e.target.value })} />
              </div>

              <div className="space-y-2">
                <Label htmlFor="mode">Mode</Label>
                <Input id="mode" placeholder="e.g., Educational, Entertaining, Inspiring" value={config.mode} onChange={(e) => setConfig({ ...config, mode: e.target.value })} />
              </div>

              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="topic">Topic</Label>
                <Input id="topic" placeholder="Main topic of your book" value={config.topic} onChange={(e) => setConfig({ ...config, topic: e.target.value })} />
              </div>

              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="chapterLength">Chapter Length Target</Label>
                <Select value={config.chapterLength} onValueChange={(value) => setConfig({ ...config, chapterLength: value as ChapterLengthSetting })}>
                  <SelectTrigger id="chapterLength">
                    <SelectValue placeholder="Select how in-depth each chapter should be" />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(CHAPTER_LENGTH_PRESETS).map(([value, option]) => (
                      <SelectItem key={value} value={value}>
                        {option.label} • {option.description}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Target: {lengthPreset.targetSections} sections • {lengthPreset.approximateWordCount} • {lengthPreset.partWordGoal} words per part
                </p>
              </div>

              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="additionalInfo">Additional Information (Optional)</Label>
                <Textarea id="additionalInfo" placeholder="Any other details the AI should know" value={config.additionalInfo} onChange={(e) => setConfig({ ...config, additionalInfo: e.target.value })} rows={3} />
              </div>

              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="negativePrompt">Negative Prompt (Optional)</Label>
                <Textarea
                  id="negativePrompt"
                  placeholder="Things the AI should AVOID (e.g., 'Do not use cliffhangers, avoid clichés, no violence')"
                  value={config.negativePrompt}
                  onChange={(e) => setConfig({ ...config, negativePrompt: e.target.value })}
                  rows={3}
                />
                <p className="text-xs text-muted-foreground">Specify content, styles, or patterns the AI should avoid</p>
              </div>
            </div>

            <div className="space-y-4 pt-4 border-t">
              <Label className="text-lg">Reference Materials & Resources</Label>
              <CardDescription>Upload documents (.txt, .md, .json) with character sheets, world details, or any context the AI needs.</CardDescription>

              <div className="flex items-center gap-4">
                <Input
                  type="file"
                  accept=".txt,.md,.json"
                  onChange={handleFileUpload}
                  className="flex-1"
                />
                <Button type="button" variant="secondary" onClick={() => document.querySelector<HTMLInputElement>('input[type=file]')?.click()}>
                  <Upload className="w-4 h-4 mr-2" /> Upload File
                </Button>
              </div>

              {resources.length > 0 && (
                <div className="space-y-2 mt-4">
                  <Label>Added Resources ({resources.length})</Label>
                  <div className="grid gap-2 md:grid-cols-2">
                    {resources.map((r) => (
                      <div key={r.id} className="flex items-center justify-between p-3 border rounded-md bg-muted/50">
                        <div className="truncate font-medium text-sm pr-2">{r.name}</div>
                        <Button type="button" variant="ghost" size="sm" onClick={() => removeResource(r.id)} className="text-destructive hover:text-destructive/90 h-8 w-8 p-0">
                          <X className="w-4 h-4" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-4 pt-4 border-t">
              <div className="flex items-center justify-between">
                <Label>Table of Contents *</Label>
                <Button type="button" variant="outline" size="sm" onClick={addChapter}>
                  <Plus className="w-4 h-4 mr-1" />
                  Add Chapter
                </Button>
              </div>

              <div className="space-y-2">
                {config.tableOfContents.map((chapter, index) => (
                  <div key={index} className="flex gap-2">
                    <Input placeholder={`Chapter ${index + 1} title`} value={chapter} onChange={(e) => updateChapter(index, e.target.value)} />
                    {config.tableOfContents.length > 1 && (
                      <Button type="button" variant="outline" size="icon" onClick={() => removeChapter(index)}>
                        <X className="w-4 h-4" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <Button type="submit" className="w-full bg-gradient-primary hover:opacity-90 transition-opacity">Start Writing</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );

  if (inline) return inner;

  return <div className="min-h-screen p-4 md:p-8 bg-gradient-subtle">{inner}</div>;
};

export default BookSetup;
