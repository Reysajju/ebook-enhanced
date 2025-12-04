import { useState, useEffect, useMemo, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { Loader2, FileText, Download, Sparkles, List, RotateCcw, Upload, Plus, Trash2, FileText as FileIcon, FileUp } from "lucide-react";
import { BookProject, Chapter, ChapterSection, getChapterLengthPreset, Resource } from "@/types/book";
import { storageUtils } from "@/lib/storage";
import { geminiApi, isQuotaError } from "@/lib/gemini";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { ReplaceApiKeyDialog } from "@/components/ReplaceApiKeyDialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";

const MAX_SUMMARY_CHAPTERS = 6;
const MAX_CONTINUITY_NOTES = 40;
const SUMMARY_SNIPPET_LENGTH = 800;
const MAX_CONTEXT_CHAPTERS = 2;

interface ContinuityContextPack {
  previousChaptersContext: string;
  chapterSummaries: string;
  continuityBrief: string;
}

interface ContinuityTimelineItem {
  chapterNumber: number;
  note: string;
}

const getChapterSummarySnippet = (chapter: Chapter): string => {
  if (chapter.summary && chapter.summary.trim().length > 0) {
    return chapter.summary.trim();
  }

  const content = chapter.content || "";
  if (!content) return "";

  const snippet = content.substring(0, SUMMARY_SNIPPET_LENGTH);
  return content.length > SUMMARY_SNIPPET_LENGTH ? `${snippet}...` : snippet;
};

const buildContinuityContext = (chapters: Chapter[]): ContinuityContextPack => {
  if (!chapters || chapters.length === 0) {
    return {
      previousChaptersContext: "",
      chapterSummaries: "",
      continuityBrief: "",
    };
  }

  const summarySlice = chapters.slice(-MAX_SUMMARY_CHAPTERS);
  const chapterSummaries = summarySlice
    .map((chapter) => `Chapter ${chapter.number}: ${chapter.title}\n${getChapterSummarySnippet(chapter)}`)
    .join("\n\n");

  const continuityNotes = chapters
    .flatMap((chapter) => chapter.continuityNotes || [])
    .slice(-MAX_CONTINUITY_NOTES);

  const continuityBrief = continuityNotes
    .map((note, idx) => `${idx + 1}. ${note}`)
    .join("\n");

  const contextChapters = chapters.slice(-Math.min(MAX_CONTEXT_CHAPTERS, chapters.length));
  const previousChaptersContext = contextChapters
    .map((chapter, idx) => {
      const isMostRecent = idx === contextChapters.length - 1;
      const label = isMostRecent ? "Full context" : "Condensed context";
      const snippet = isMostRecent ? chapter.content : getChapterSummarySnippet(chapter);
      return `Chapter ${chapter.number}: ${chapter.title} (${label})\n${snippet}`;
    })
    .join("\n\n");

  return {
    previousChaptersContext,
    chapterSummaries,
    continuityBrief,
  };
};

const collectContinuityTimeline = (chapters: Chapter[]): ContinuityTimelineItem[] => {
  const timeline: ContinuityTimelineItem[] = [];
  chapters.forEach((chapter) => {
    (chapter.continuityNotes || []).forEach((note) => {
      timeline.push({ chapterNumber: chapter.number, note });
    });
  });
  return timeline;
};

interface ChapterWriterProps {
  onStartNewProject?: () => void;
}

export const ChapterWriter = ({ onStartNewProject }: ChapterWriterProps) => {
  const [project, setProject] = useState<BookProject | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [currentContent, setCurrentContent] = useState("");
  const [progress, setProgress] = useState(0);
  const [currentSection, setCurrentSection] = useState(0);
  const [currentPart, setCurrentPart] = useState(0);
  const [totalSections, setTotalSections] = useState(0);
  const [internalTOC, setInternalTOC] = useState<string[]>([]);
  const [generatingPhase, setGeneratingPhase] = useState<"toc" | "sections" | "complete">("complete");
  const [accumulatedSections, setAccumulatedSections] = useState<ChapterSection[]>([]);
  const [currentSectionParts, setCurrentSectionParts] = useState<string[]>([]);
  const [showApiKeyDialog, setShowApiKeyDialog] = useState(false);

  // New state for resources and import
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [importContent, setImportContent] = useState("");
  const [showResourceDialog, setShowResourceDialog] = useState(false);
  const [newResourceName, setNewResourceName] = useState("");
  const [newResourceContent, setNewResourceContent] = useState("");

  const resourceFileInputRef = useRef<HTMLInputElement | null>(null);
  const chapterFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const savedProject = storageUtils.getProject();
    if (savedProject) {
      setProject(savedProject);
    }
  }, []);

  const continuityTimeline = useMemo(() => collectContinuityTimeline(project?.chapters ?? []), [project]);
  const latestContinuityNotes = continuityTimeline.slice(-8);

  const generateNextChapter = async () => {
    if (!project) return;

    const chapterLengthPreset = getChapterLengthPreset(project.config.chapterLength);

    const apiKey = storageUtils.getApiKey();
    if (!apiKey) {
      toast.error("API key not found. Please set up your API key again.");
      return;
    }

    const nextChapterNumber = project.chapters.length + 1;
    const chapterTitle = project.config.tableOfContents[nextChapterNumber - 1];

    if (!chapterTitle) {
      toast.error("No more chapters in the table of contents");
      return;
    }

    setIsGenerating(true);
    setCurrentContent("");
    setProgress(0);
    setCurrentSection(0);
    setCurrentPart(0);
    setTotalSections(0);
    setInternalTOC([]);
    setAccumulatedSections([]);
    setCurrentSectionParts([]);
    setGeneratingPhase("toc");

    try {
      // Build context from previous chapters
      const contextForChapter = buildContinuityContext(project.chapters);
      const existingContinuityNotes = project.chapters.flatMap((ch) => ch.continuityNotes || []).slice(-MAX_CONTINUITY_NOTES);

      // Align chapter plan with the user's preferred length
      const targetSections = chapterLengthPreset.targetSections;

      const result = await geminiApi.generateChapter({
        apiKey,
        config: project.config,
        chapterNumber: nextChapterNumber,
        chapterTitle,
        previousChapters: contextForChapter.previousChaptersContext || undefined,
        chapterSummaries: contextForChapter.chapterSummaries || undefined,
        continuityBrief: contextForChapter.continuityBrief || undefined,
        resources: project.resources || [],
        targetSections,
        onInternalTOCGenerated: (toc) => {
          setInternalTOC(toc);
          setTotalSections(toc.length);
          setGeneratingPhase("sections");
          toast.info(`${chapterLengthPreset.label} chapter: ${toc.length} sections planned`, {
            description: `Targeting ${chapterLengthPreset.targetSections} sections • 3 parts per section (~${chapterLengthPreset.partWordGoal} words per part)`,
          });
        },
        onPartProgress: (sectionNum, partNum, partsPerSection, content) => {
          setCurrentSection(sectionNum);
          setCurrentPart(partNum);
          setCurrentContent(content);

          // Calculate progress based on parts completed
          const totalParts = totalSections * 3;
          const completedParts = (sectionNum - 1) * 3 + partNum;
          const progressPercent = (completedParts / totalParts) * 100;
          setProgress(progressPercent);

          if (partNum === 1) {
            setCurrentSectionParts([content]);
          } else {
            setCurrentSectionParts((prev) => [...prev, content]);
          }
        },
        onSectionComplete: (section, sectionIndex, totalSecs) => {
          setAccumulatedSections((prev) => [...prev, section]);
          setCurrentSectionParts([]);

          toast.success(`Section ${sectionIndex}/${totalSecs} complete`, {
            description: `${section.wordCount.toLocaleString()} words (3 parts combined)`,
          });
        },
      });

      const totalWordCount = result.sections.reduce((sum, sec) => sum + sec.wordCount, 0);

      const newChapter: Chapter = {
        number: nextChapterNumber,
        title: chapterTitle,
        internalTOC: result.internalTOC,
        sections: result.sections,
        content: result.fullContent,
        wordCount: totalWordCount,
        generatedAt: new Date().toISOString(),
      };

      // Generate summary and continuity anchors for the new chapter
      try {
        const [summary, continuityNotes] = await Promise.all([
          geminiApi.generateChapterSummary({
            apiKey,
            chapterTitle: newChapter.title,
            chapterContent: newChapter.content,
          }),
          geminiApi.generateContinuityNotes({
            apiKey,
            bookTitle: project.config.title,
            chapterNumber: newChapter.number,
            chapterTitle: newChapter.title,
            chapterContent: newChapter.content,
            existingNotes: existingContinuityNotes,
          }),
        ]);

        if (summary) {
          newChapter.summary = summary;
        }

        if (continuityNotes.length > 0) {
          newChapter.continuityNotes = continuityNotes;
        }
      } catch (err) {
        console.error("Failed to generate chapter enrichment:", err);
        // Non-critical error, continue
      }

      storageUtils.addChapter(newChapter);

      const updatedProject = storageUtils.getProject();
      setProject(updatedProject);
      setProgress(100);
      setGeneratingPhase("complete");

      toast.success(`Chapter ${nextChapterNumber} completed!`, {
        description: `${totalWordCount.toLocaleString()} words • ${result.sections.length} sections (${chapterLengthPreset.label} target)`,
      });
    } catch (error) {
      console.error("Error generating chapter:", error);

      if (isQuotaError(error)) {
        toast.error("API Quota Exceeded", {
          description: "Your API key has reached its quota limit. Please replace it with a new one.",
        });
        setShowApiKeyDialog(true);
      } else {
        toast.error("Failed to generate chapter. Please try again.");
      }
    } finally {
      setIsGenerating(false);
      setCurrentSection(0);
      setCurrentPart(0);
      setTotalSections(0);
      setCurrentSectionParts([]);
    }
  };

  const enrichChapterContext = async (chapter: Chapter, previousContinuity: string[], bookTitle: string) => {
    const apiKey = storageUtils.getApiKey();
    if (!apiKey) return;

    try {
      const [summary, continuityNotes] = await Promise.all([
        geminiApi.generateChapterSummary({
          apiKey,
          chapterTitle: chapter.title,
          chapterContent: chapter.content,
        }),
        geminiApi.generateContinuityNotes({
          apiKey,
          bookTitle,
          chapterNumber: chapter.number,
          chapterTitle: chapter.title,
          chapterContent: chapter.content,
          existingNotes: previousContinuity,
        }),
      ]);

      storageUtils.updateChapter(chapter.number, (current) => ({
        ...current,
        summary: summary || current.summary,
        continuityNotes: continuityNotes.length > 0 ? continuityNotes : current.continuityNotes,
      }));

      setProject(storageUtils.getProject());
    } catch (error) {
      console.error("Failed to enrich chapter context", error);
    }
  };

  const handleImportChapter = () => {
    if (!project || !importContent.trim()) return;

    const nextChapterNumber = project.chapters.length + 1;
    const chapterTitle = project.config.tableOfContents[nextChapterNumber - 1] || `Chapter ${nextChapterNumber}`;
    const wordCount = importContent.split(/\s+/).length;
    const previousContinuityNotes = project.chapters.flatMap((ch) => ch.continuityNotes || []).slice(-MAX_CONTINUITY_NOTES);

    const newChapter: Chapter = {
      number: nextChapterNumber,
      title: chapterTitle,
      internalTOC: ["Imported Content"],
      sections: [
        {
          sectionNumber: 1,
          sectionTitle: "Imported Content",
          content: importContent,
          wordCount,
        },
      ],
      content: importContent,
      wordCount,
      generatedAt: new Date().toISOString(),
      summary: importContent.substring(0, 500) + "...", // Placeholder summary
    };

    storageUtils.addChapter(newChapter);
    setProject(storageUtils.getProject());
    setImportContent("");
    setShowImportDialog(false);
    toast.success(`Chapter ${nextChapterNumber} imported successfully!`);

    void enrichChapterContext(newChapter, previousContinuityNotes, project.config.title);
  };

  const handleAddResource = () => {
    if (!project || !newResourceName.trim() || !newResourceContent.trim()) return;

    const newResource: Resource = {
      id: crypto.randomUUID(),
      name: newResourceName,
      content: newResourceContent,
      type: "text",
      createdAt: new Date().toISOString(),
    };

    const updatedProject = {
      ...project,
      resources: [...(project.resources || []), newResource],
    };

    storageUtils.saveProject(updatedProject);
    setProject(updatedProject);
    setNewResourceName("");
    setNewResourceContent("");
    setShowResourceDialog(false);
    toast.success("Resource added successfully!");
  };

  const handleDeleteResource = (id: string) => {
    if (!project) return;
    const updatedProject = {
      ...project,
      resources: (project.resources || []).filter(r => r.id !== id),
    };
    storageUtils.saveProject(updatedProject);
    setProject(updatedProject);
    toast.success("Resource deleted");
  };

  const handleResourceFileUpload = async (files: FileList | null) => {
    if (!project || !files || files.length === 0) return;

    const uploads: Resource[] = [];
    for (const file of Array.from(files)) {
      try {
        const text = await file.text();
        if (!text.trim()) {
          continue;
        }
        uploads.push({
          id: crypto.randomUUID(),
          name: file.name,
          content: text,
          type: "text",
          createdAt: new Date().toISOString(),
        });
      } catch (error) {
        console.error("Failed to read resource file", error);
      }
    }

    if (uploads.length === 0) {
      toast.error("Unable to read selected files. Please upload text-based documents.");
      return;
    }

    const updatedProject = {
      ...project,
      resources: [...(project.resources || []), ...uploads],
    };

    storageUtils.saveProject(updatedProject);
    setProject(updatedProject);

    toast.success(
      uploads.length === 1
        ? `Uploaded resource "${uploads[0].name}"`
        : `Uploaded ${uploads.length} resources`
    );
  };

  const handleChapterFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    const file = files[0];
    try {
      const text = await file.text();
      if (!text.trim()) {
        toast.error("Uploaded chapter file is empty.");
        return;
      }

      setImportContent(text);
      setShowImportDialog(true);
      toast.success(`Loaded "${file.name}" into the importer`);
    } catch (error) {
      console.error("Failed to read chapter file", error);
      toast.error("Failed to read uploaded chapter file.");
    }
  };

  const handleResourceUploadClick = () => {
    resourceFileInputRef.current?.click();
  };

  const handleChapterUploadClick = () => {
    chapterFileInputRef.current?.click();
  };

  const exportBook = () => {
    if (!project) return;

    const fullText = `${project.config.title}\n${"=".repeat(project.config.title.length)}\n\n${project.chapters
      .map((ch) => `\n\nChapter ${ch.number}: ${ch.title}\n${"-".repeat(ch.title.length + 10)}\n\n${ch.content}`)
      .join("\n\n")}`;

    const blob = new Blob([fullText], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${project.config.title.replace(/[^a-z0-9]/gi, "_")}.txt`;
    a.click();
    URL.revokeObjectURL(url);

    toast.success("Book exported successfully!");
  };

  if (!project) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  const projectLengthPreset = getChapterLengthPreset(project.config.chapterLength);

  const currentChapter = project.chapters[project.chapters.length - 1];
  const nextChapterNumber = project.chapters.length + 1;
  const nextChapterTitle = project.config.tableOfContents[nextChapterNumber - 1] || `Chapter ${nextChapterNumber}`;
  const hasMoreChapters = nextChapterNumber <= project.config.tableOfContents.length;
  const totalChapters = project.config.tableOfContents.length;

  return (
    <div className="min-h-screen p-4 md:p-8 bg-gradient-subtle">
      <input
        ref={resourceFileInputRef}
        type="file"
        accept=".txt,.md,.rtf,.json,.markdown"
        multiple
        className="hidden"
        aria-hidden="true"
        onChange={(event) => {
          void handleResourceFileUpload(event.target.files);
          if (event.target) {
            event.target.value = "";
          }
        }}
      />
      <input
        ref={chapterFileInputRef}
        type="file"
        accept=".txt,.md,.rtf,.json,.markdown"
        className="hidden"
        aria-hidden="true"
        onChange={(event) => {
          void handleChapterFileUpload(event.target.files);
          if (event.target) {
            event.target.value = "";
          }
        }}
      />
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <Card className="shadow-medium">
          <CardHeader>
            <div className="flex items-center justify-between flex-wrap gap-4">
              <div>
                <CardTitle className="text-3xl">{project.config.title}</CardTitle>
                <CardDescription>
                  {project.chapters.length} of {totalChapters} chapters completed
                </CardDescription>
                <p className="text-sm text-muted-foreground mt-1">
                  Target chapter length: {projectLengthPreset.label} ({projectLengthPreset.targetSections} sections • {projectLengthPreset.approximateWordCount})
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  onClick={handleResourceUploadClick}
                >
                  <FileUp className="w-4 h-4 mr-2" />
                  Upload Resource
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setShowResourceDialog(true)}
                >
                  <FileIcon className="w-4 h-4 mr-2" />
                  Manage Resources ({project.resources?.length || 0})
                </Button>
                <Button
                  variant="outline"
                  onClick={exportBook}
                  disabled={project.chapters.length === 0}
                >
                  <Download className="w-4 h-4 mr-2" />
                  Export Book
                </Button>
              </div>
            </div>
            <Progress value={(project.chapters.length / totalChapters) * 100} className="mt-4" />
          </CardHeader>
        </Card>

        {latestContinuityNotes.length > 0 && (
          <Card className="shadow-soft">
            <CardHeader>
              <CardTitle>Continuity Snapshot</CardTitle>
              <CardDescription>Key facts the AI is carrying forward into new chapters.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {latestContinuityNotes.map((item, idx) => (
                  <div key={`${item.chapterNumber}-${idx}`} className="flex items-start gap-2 rounded-lg border p-3">
                    <Badge variant="outline">Ch. {item.chapterNumber}</Badge>
                    <p className="text-sm text-muted-foreground flex-1">{item.note}</p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Internal TOC Display */}
        {isGenerating && internalTOC.length > 0 && (
          <Card className="shadow-soft border-primary/20">
            <CardHeader>
              <div className="flex items-center gap-3">
                <List className="w-5 h-5 text-primary" />
                <div>
                  <CardTitle>Chapter Structure</CardTitle>
                  <CardDescription>
                    {totalSections} sections planned • {currentSection} completed
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {internalTOC.map((sectionTitle, idx) => (
                  <div
                    key={idx}
                    className={`flex items-center gap-3 p-3 rounded-lg border transition-all ${idx < currentSection
                      ? "bg-primary/10 border-primary/30"
                      : idx === currentSection - 1
                        ? "bg-accent/10 border-accent animate-pulse"
                        : "bg-muted/50 border-border"
                      }`}
                  >
                    <Badge variant={idx < currentSection ? "default" : "outline"}>
                      {idx + 1}
                    </Badge>
                    <span className={idx < currentSection ? "font-medium" : "text-muted-foreground"}>
                      {sectionTitle}
                    </span>
                    {idx < currentSection && (
                      <span className="ml-auto text-xs text-muted-foreground">
                        {accumulatedSections[idx]?.wordCount.toLocaleString()} words
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Current/Latest Chapter */}
        {(currentChapter || currentContent) && (
          <Card className="shadow-soft">
            <CardHeader>
              <div className="flex items-center gap-3">
                <FileText className="w-5 h-5 text-primary" />
                <div className="flex-1">
                  <CardTitle>
                    {isGenerating
                      ? `Writing Chapter ${nextChapterNumber}${currentSection > 0
                        ? ` - Section ${currentSection}/${totalSections}, Part ${currentPart}/3`
                        : ""
                      }`
                      : `Chapter ${currentChapter?.number}: ${currentChapter?.title}`}
                  </CardTitle>
                  {currentChapter && !isGenerating && (
                    <CardDescription>
                      {currentChapter.wordCount.toLocaleString()} words •{" "}
                      {currentChapter.sections?.length || 0} sections (each with 3 parts) • Generated on{" "}
                      {new Date(currentChapter.generatedAt).toLocaleDateString()}
                    </CardDescription>
                  )}
                  {isGenerating && currentSection > 0 && (
                    <CardDescription>
                      {internalTOC[currentSection - 1]} • Writing part {currentPart} of 3
                    </CardDescription>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="prose prose-sm max-w-none bg-card rounded-lg p-6 max-h-96 overflow-y-auto">
                <p className="whitespace-pre-wrap text-foreground">
                  {isGenerating ? currentContent : currentChapter?.content}
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Action Buttons */}
        <div className="flex flex-col items-center gap-4">
          {hasMoreChapters ? (
            <div className="flex gap-4">
              <Button
                size="lg"
                onClick={generateNextChapter}
                disabled={isGenerating}
                className="bg-gradient-accent hover:opacity-90 transition-all duration-300 hover:scale-105 hover:shadow-strong px-8 py-6 text-lg"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                    Writing Chapter {nextChapterNumber}...
                  </>
                ) : project.chapters.length === 0 ? (
                  <>
                    <Sparkles className="mr-2 h-5 w-5" />
                    Start Writing Chapter 1
                  </>
                ) : (
                  <>
                    <Sparkles className="mr-2 h-5 w-5 animate-pulse" />
                    Write Next Chapter ({nextChapterNumber}: {nextChapterTitle})
                  </>
                )}
              </Button>
            </div>
          ) : (
            <Card className="shadow-medium">
              <CardContent className="pt-6">
                <div className="text-center space-y-4">
                  <div className="text-4xl">🎉</div>
                  <div>
                    <h3 className="text-xl font-semibold">Book Complete!</h3>
                    <p className="text-muted-foreground">
                      All {totalChapters} chapters have been generated
                    </p>
                  </div>
                  <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
                    <Button onClick={exportBook} className="bg-gradient-primary">
                      <Download className="w-4 h-4 mr-2" />
                      Export Your Book
                    </Button>
                    <Button
                      onClick={() => {
                        storageUtils.resetProjectData();
                        if (onStartNewProject) {
                          onStartNewProject();
                        }
                      }}
                      variant="outline"
                    >
                      <RotateCcw className="w-4 h-4 mr-2" />
                      Start New Project
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {!isGenerating && (
            <div className="flex flex-wrap justify-center gap-3">
              <Button
                size="lg"
                variant="outline"
                onClick={() => setShowImportDialog(true)}
                className="px-8 py-6 text-lg"
              >
                <Upload className="mr-2 h-5 w-5" />
                Paste Chapter
              </Button>
              <Button
                size="lg"
                variant="outline"
                onClick={handleChapterUploadClick}
                className="px-8 py-6 text-lg"
              >
                <FileUp className="mr-2 h-5 w-5" />
                Upload Chapter
              </Button>
            </div>
          )}
        </div>

        {/* Progress indicator */}
        {isGenerating && (
          <Card className="shadow-soft border-primary/20">
            <CardContent className="pt-6">
              <div className="flex items-center justify-center gap-3 text-primary mb-2">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span className="text-sm font-medium">
                  {generatingPhase === "toc"
                    ? "Planning chapter structure..."
                    : generatingPhase === "sections"
                      ? `Section ${currentSection}/${totalSections}, Part ${currentPart}/3...`
                      : "Finalizing chapter..."}
                </span>
              </div>
              {generatingPhase === "sections" && (
                <div className="text-center space-y-1 mb-3">
                  <p className="text-xs text-muted-foreground">
                    {accumulatedSections.reduce((sum, s) => sum + s.wordCount, 0).toLocaleString()} words
                    completed • Section in progress:{" "}
                    {currentSectionParts.reduce(
                      (sum, part) => sum + part.split(/\s+/).length,
                      0
                    ).toLocaleString()}{" "}
                    words
                  </p>
                  <p className="text-xs font-medium text-primary">
                    {((currentSection - 1) * 3 + currentPart)} / {totalSections * 3} API calls completed
                  </p>
                </div>
              )}
              <Progress value={progress} className="mt-2" />
            </CardContent>
          </Card>
        )}

        {/* Chapters List */}
        {project.chapters.length > 1 && (
          <Card className="shadow-soft">
            <CardHeader>
              <CardTitle>Previous Chapters</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {project.chapters.slice(0, -1).reverse().map((chapter) => (
                  <div
                    key={chapter.number}
                    className="p-4 rounded-lg border bg-card hover:bg-secondary/50 transition-colors"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex-1">
                        <h4 className="font-medium">
                          Chapter {chapter.number}: {chapter.title}
                        </h4>
                        <p className="text-sm text-muted-foreground">
                          {chapter.wordCount.toLocaleString()} words •{" "}
                          {chapter.sections?.length || 0} sections
                        </p>
                      </div>
                      <FileText className="w-5 h-5 text-muted-foreground" />
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Replace API Key Dialog */}
      <ReplaceApiKeyDialog
        open={showApiKeyDialog}
        onOpenChange={setShowApiKeyDialog}
        onApiKeyReplaced={() => {
          // Allow the user to retry chapter generation after replacing the API key
          setShowApiKeyDialog(false);
        }}
      />

      {/* Import Chapter Dialog */}
      <Dialog open={showImportDialog} onOpenChange={setShowImportDialog}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Import Chapter {nextChapterNumber}</DialogTitle>
            <DialogDescription>
              Paste the content for "{nextChapterTitle}". This will be saved as the next chapter.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={importContent}
            onChange={(e) => setImportContent(e.target.value)}
            placeholder="Paste chapter content here..."
            className="min-h-[400px]"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowImportDialog(false)}>Cancel</Button>
            <Button onClick={handleImportChapter} disabled={!importContent.trim()}>Import Chapter</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Resources Dialog */}
      <Dialog open={showResourceDialog} onOpenChange={setShowResourceDialog}>
        <DialogContent className="max-w-3xl h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>Project Resources</DialogTitle>
            <DialogDescription>
              Add character sheets, world building notes, or plot outlines to help the AI maintain consistency.
            </DialogDescription>
          </DialogHeader>

          <Tabs defaultValue="list" className="flex-1 flex flex-col">
            <TabsList>
              <TabsTrigger value="list">My Resources</TabsTrigger>
              <TabsTrigger value="add">Add New Resource</TabsTrigger>
            </TabsList>

            <TabsContent value="list" className="flex-1 overflow-hidden">
              <ScrollArea className="h-full pr-4">
                {(!project.resources || project.resources.length === 0) ? (
                  <div className="text-center py-12 text-muted-foreground">
                    No resources added yet.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {project.resources.map((resource) => (
                      <Card key={resource.id}>
                        <CardHeader className="py-3">
                          <div className="flex items-center justify-between">
                            <CardTitle className="text-base">{resource.name}</CardTitle>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDeleteResource(resource.id)}
                              className="text-destructive hover:text-destructive/90"
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        </CardHeader>
                        <CardContent className="py-3 text-sm text-muted-foreground line-clamp-3">
                          {resource.content}
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </ScrollArea>
            </TabsContent>

            <TabsContent value="add">
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Resource Name</Label>
                  <Input
                    placeholder="e.g., Character Sheet: John Doe"
                    value={newResourceName}
                    onChange={(e) => setNewResourceName(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Content</Label>
                  <Textarea
                    placeholder="Paste the content here..."
                    className="min-h-[300px]"
                    value={newResourceContent}
                    onChange={(e) => setNewResourceContent(e.target.value)}
                  />
                </div>
                <Button
                  onClick={handleAddResource}
                  disabled={!newResourceName.trim() || !newResourceContent.trim()}
                  className="w-full"
                >
                  <Plus className="w-4 h-4 mr-2" />
                  Add Resource
                </Button>
              </div>
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>
    </div>
  );
};
