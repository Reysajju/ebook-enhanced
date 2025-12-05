import { BookConfig, ChapterSection, getChapterLengthPreset, Resource } from "@/types/book";

const GEMINI_API_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-lite-preview-02-05:generateContent";

interface QuotaTaggedError extends Error {
  isQuotaError?: boolean;
}

export const isQuotaError = (error: unknown): error is QuotaTaggedError => {
  return error instanceof Error && (error as QuotaTaggedError).isQuotaError === true;
};

export interface GenerateChapterParams {
  apiKey: string;
  config: BookConfig;
  chapterNumber: number;
  chapterTitle: string;
  previousChapters?: string;
  chapterSummaries?: string;
  continuityBrief?: string;
  resources?: Resource[];
  targetSections?: number;
  onSectionComplete?: (section: ChapterSection, sectionIndex: number, totalSections: number) => void;
  onInternalTOCGenerated?: (toc: string[]) => void;
}

export const geminiApi = {
  async generateInternalTOC({
    apiKey,
    config,
    chapterNumber,
    chapterTitle,
    previousChapters = "",
    chapterSummaries = "",
    continuityBrief = "",
    resources = [],
    targetSections,
  }: Omit<GenerateChapterParams, "onSectionComplete" | "onInternalTOCGenerated">): Promise<string[]> {
    const lengthPreset = getChapterLengthPreset(config.chapterLength);
    const sectionsTarget = targetSections ?? lengthPreset.targetSections;

    const resourcesText = resources.length > 0
      ? `\nReference Materials/Resources:\n${resources.map(r => `--- ${r.name} ---\n${r.content}\n--- End of ${r.name} ---`).join("\n\n")}\n`
      : "";

    const prompt = `${config.systemInstructions}

Book Title: ${config.title}
Chapter ${chapterNumber}: ${chapterTitle}

Writing Style: ${config.style}
Language: ${config.language}
Theme: ${config.theme}
Mode: ${config.mode}
Topic: ${config.topic}

Chapter Length Goal: ${lengthPreset.label} (${lengthPreset.description})
Target Output: Approximately ${sectionsTarget} major sections totaling ${lengthPreset.approximateWordCount}

${config.additionalInfo ? `Additional Information:\n${config.additionalInfo}\n\n` : ""}
${config.negativePrompt ? `IMPORTANT - Things to AVOID:\n${config.negativePrompt}\n\n` : ""}
${resourcesText}

${chapterSummaries ? `Recent chapter summaries:\n${chapterSummaries}\n\n` : ""}
${continuityBrief ? `Continuity anchors that must be preserved:\n${continuityBrief}\n\n` : ""}

Book Table of Contents:
${config.tableOfContents.map((title, idx) => `${idx + 1}. ${title}`).join("\n")}

${previousChapters ? `Detailed context from the most recent chapters:\n${previousChapters}\n\n` : ""}

TASK: Create a detailed internal table of contents (section breakdown) for this chapter. This chapter should be comprehensive and in-depth, with approximately ${sectionsTarget} major sections. Each section should cover a substantial topic within the chapter.

Generate ONLY a numbered list of section titles (${sectionsTarget} sections). Each section title should be clear and descriptive.

Format:
1. [Section Title]
2. [Section Title]
...

Return ONLY the numbered list, nothing else:`;

    try {
      const response = await fetch(`${GEMINI_API_URL}?key=${apiKey}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: prompt,
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.8,
            topK: 40,
            topP: 0.95,
            maxOutputTokens: 2048,
          },
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        const errorMessage = error.error?.message || "Failed to generate internal TOC";
        const quotaError = errorMessage.toLowerCase().includes("quota") ||
          errorMessage.toLowerCase().includes("rate limit") ||
          error.error?.code === 429;

        const customError = new Error(errorMessage) as QuotaTaggedError;
        customError.isQuotaError = quotaError;
        throw customError;
      }

      const data = await response.json();
      const generatedText = data.candidates?.[0]?.content?.parts?.[0]?.text || "";

      // Parse the numbered list
      const lines = generatedText.split("\n").filter((line) => line.trim());
      const sections = lines
        .map((line) => line.replace(/^\d+\.\s*/, "").trim())
        .filter((line) => line.length > 0);

      return sections;
    } catch (error) {
      console.error("Gemini API error (TOC):", error);
      throw error;
    }
  },

  async generateSectionPart({
    apiKey,
    config,
    chapterNumber,
    chapterTitle,
    sectionNumber,
    sectionTitle,
    partNumber,
    totalParts,
    internalTOC,
    previousParts = "",
    previousSections = "",
    previousChapters = "",
    chapterSummaries = "",
    continuityBrief = "",
    resources = [],
  }: {
    apiKey: string;
    config: BookConfig;
    chapterNumber: number;
    chapterTitle: string;
    sectionNumber: number;
    sectionTitle: string;
    partNumber: number;
    totalParts: number;
    internalTOC: string[];
    previousParts?: string;
    previousSections?: string;
    previousChapters?: string;
    chapterSummaries?: string;
    continuityBrief?: string;
    resources?: Resource[];
  }): Promise<string> {
    const lengthPreset = getChapterLengthPreset(config.chapterLength);

    const resourcesText = resources.length > 0
      ? `\nReference Materials/Resources:\n${resources.map(r => `--- ${r.name} ---\n${r.content}\n--- End of ${r.name} ---`).join("\n\n")}\n`
      : "";

    const prompt = `${config.systemInstructions}

Book Title: ${config.title}
Chapter ${chapterNumber}: ${chapterTitle}

Writing Style: ${config.style}
Language: ${config.language}
Theme: ${config.theme}
Mode: ${config.mode}
Topic: ${config.topic}

Chapter Length Goal: ${lengthPreset.label} (${lengthPreset.description})
Recommended Word Target Per Part: ${lengthPreset.partWordGoal} words

${config.additionalInfo ? `Additional Information:\n${config.additionalInfo}\n\n` : ""}
${config.negativePrompt ? `IMPORTANT - Things to AVOID:\n${config.negativePrompt}\n\n` : ""}
${resourcesText}

Book Table of Contents:
${config.tableOfContents.map((title, idx) => `${idx + 1}. ${title}`).join("\n")}

${chapterSummaries ? `Recap of prior chapters (for continuity):\n${chapterSummaries}\n\n` : ""}
${continuityBrief ? `Continuity anchors that must remain consistent:\n${continuityBrief}\n\n` : ""}

Chapter ${chapterNumber} Internal Structure:
${internalTOC.map((title, idx) => `  ${idx + 1}. ${title}`).join("\n")}

${previousChapters ? `Detailed context from recent chapters:\n${previousChapters}\n\n` : ""}

${previousSections ? `Previous sections in this chapter:\n${previousSections}\n\n` : ""}

CURRENT TASK: Write Part ${partNumber} of ${totalParts} for Section ${sectionNumber}
Section Title: ${sectionTitle}

${previousParts ? `Previous parts of this section:\n${previousParts}\n\n` : ""}

This is part ${partNumber} of ${totalParts} for this section. Write detailed, engaging content that ${partNumber === 1
        ? "introduces and develops the topic"
        : partNumber < totalParts
          ? "continues and expands on the topic"
          : "concludes and wraps up the topic"
      }.

Write comprehensive content with rich detail. Aim for around ${lengthPreset.partWordGoal} words for this part so the final chapter maintains the ${lengthPreset.label.toLowerCase()} depth target. Include:
- In-depth exploration with specific details
- Concrete examples and case studies
- Engaging narrative that flows naturally from previous content
- Complete consistency with the writing style, theme, and mode
- Impeccable continuity with every anchor listed above (no contradictions in facts, names, or chronology)
- Progression of the plot without re-telling events that already occurred; only reference past moments briefly when relevant

${partNumber > 1 ? "Continue seamlessly from where the previous part left off, building directly on the previous sentences. " : ""}Always move the story forward and avoid redundancy. Begin writing now (content only, no labels):`;

    try {
      const response = await fetch(`${GEMINI_API_URL}?key=${apiKey}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: prompt,
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.9,
            topK: 40,
            topP: 0.95,
            maxOutputTokens: 8192,
          },
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        const errorMessage = error.error?.message || "Failed to generate section part";
        const quotaError = errorMessage.toLowerCase().includes("quota") ||
          errorMessage.toLowerCase().includes("rate limit") ||
          error.error?.code === 429;

        const customError = new Error(errorMessage) as QuotaTaggedError;
        customError.isQuotaError = quotaError;
        throw customError;
      }

      const data = await response.json();
      const generatedText = data.candidates?.[0]?.content?.parts?.[0]?.text || "";

      return generatedText;
    } catch (error) {
      console.error("Gemini API error (section part):", error);
      throw error;
    }
  },

  async generateSection({
    apiKey,
    config,
    chapterNumber,
    chapterTitle,
    sectionNumber,
    sectionTitle,
    internalTOC,
    previousSections = "",
    previousChapters = "",
    chapterSummaries = "",
    continuityBrief = "",
    resources = [],
    onPartComplete,
  }: {
    apiKey: string;
    config: BookConfig;
    chapterNumber: number;
    chapterTitle: string;
    sectionNumber: number;
    sectionTitle: string;
    internalTOC: string[];
    previousSections?: string;
    previousChapters?: string;
    chapterSummaries?: string;
    continuityBrief?: string;
    resources?: Resource[];
    onPartComplete?: (partContent: string, partNumber: number, totalParts: number) => void;
  }): Promise<string> {
    // Generate section in multiple parts so we can hit the requested word targets
    const partsPerSection = 3;
    const parts: string[] = [];
    let previousParts = "";

    for (let partNum = 1; partNum <= partsPerSection; partNum++) {
      console.log(`  Generating part ${partNum}/${partsPerSection} of section ${sectionNumber}`);

      const partContent = await this.generateSectionPart({
        apiKey,
        config,
        chapterNumber,
        chapterTitle,
        sectionNumber,
        sectionTitle,
        partNumber: partNum,
        totalParts: partsPerSection,
        internalTOC,
        previousParts: previousParts || undefined,
        previousSections,
        previousChapters,
        chapterSummaries,
        continuityBrief,
        resources,
      });

      parts.push(partContent);
      previousParts += `Part ${partNum} summary:\n${partContent.substring(0, 500)}...\n\n`;

      if (onPartComplete) {
        onPartComplete(partContent, partNum, partsPerSection);
      }
    }

    // Combine all parts into one section
    return parts.join("\n\n");
  },

  async generateChapter({
    apiKey,
    config,
    chapterNumber,
    chapterTitle,
    previousChapters = "",
    chapterSummaries = "",
    continuityBrief = "",
    resources = [],
    targetSections,
    onSectionComplete,
    onInternalTOCGenerated,
    onPartProgress,
  }: GenerateChapterParams & {
    onPartProgress?: (sectionNum: number, partNum: number, totalParts: number, content: string) => void;
  }): Promise<{
    internalTOC: string[];
    sections: ChapterSection[];
    fullContent: string;
  }> {
    const lengthPreset = getChapterLengthPreset(config.chapterLength);
    const sectionsTarget = targetSections ?? lengthPreset.targetSections;

    // Step 1: Generate internal TOC
    console.log(`Generating internal TOC for Chapter ${chapterNumber} (target ${sectionsTarget} sections)...`);
    const internalTOC = await this.generateInternalTOC({
      apiKey,
      config,
      chapterNumber,
      chapterTitle,
      previousChapters,
      chapterSummaries,
      continuityBrief,
      resources,
      targetSections: sectionsTarget,
    });

    if (onInternalTOCGenerated) {
      onInternalTOCGenerated(internalTOC);
    }

    console.log(`Internal TOC generated: ${internalTOC.length} sections`);

    // Step 2: Generate each section iteratively (each section has multiple parts)
    const sections: ChapterSection[] = [];
    let previousSectionsContext = "";

    for (let i = 0; i < internalTOC.length; i++) {
      const sectionTitle = internalTOC[i];
      console.log(`Generating section ${i + 1}/${internalTOC.length}: ${sectionTitle}`);

      const sectionContent = await this.generateSection({
        apiKey,
        config,
        chapterNumber,
        chapterTitle,
        sectionNumber: i + 1,
        sectionTitle,
        internalTOC,
        previousSections: previousSectionsContext,
        previousChapters,
        chapterSummaries,
        continuityBrief,
        resources,
        onPartComplete: (partContent, partNum, totalParts) => {
          if (onPartProgress) {
            onPartProgress(i + 1, partNum, totalParts, partContent);
          }
        },
      });

      const wordCount = sectionContent.split(/\s+/).length;

      const section: ChapterSection = {
        sectionNumber: i + 1,
        sectionTitle,
        content: sectionContent,
        wordCount,
      };

      sections.push(section);

      // Update context with summary of this section for next sections
      previousSectionsContext += `Section ${i + 1}: ${sectionTitle}\n${sectionContent.substring(0, 1000)}...\n\n`;

      if (onSectionComplete) {
        onSectionComplete(section, i + 1, internalTOC.length);
      }
    }

    // Step 3: Combine all sections into full chapter content
    const fullContent = sections
      .map((section) => `\n\n## ${section.sectionTitle}\n\n${section.content}`)
      .join("\n\n");

    return {
      internalTOC,
      sections,
      fullContent,
    };
  },

  async generateChapterSummary({
    apiKey,
    chapterTitle,
    chapterContent,
  }: {
    apiKey: string;
    chapterTitle: string;
    chapterContent: string;
  }): Promise<string> {
    const prompt = `Summarize the following chapter ("${chapterTitle}") in 300-500 words. Focus on key plot points, character developments, and important details that should be remembered for future chapters.
    
Chapter Content:
${chapterContent.substring(0, 50000)}... (truncated if too long)`;

    try {
      const response = await fetch(`${GEMINI_API_URL}?key=${apiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
        }),
      });

      if (!response.ok) return "";

      const data = await response.json();
      return data.candidates?.[0]?.content?.parts?.[0]?.text || "";
    } catch (error) {
      console.error("Error generating summary:", error);
      return "";
    }
  },

  async generateContinuityNotes({
    apiKey,
    bookTitle,
    chapterNumber,
    chapterTitle,
    chapterContent,
    existingNotes = [],
  }: {
    apiKey: string;
    bookTitle: string;
    chapterNumber: number;
    chapterTitle: string;
    chapterContent: string;
    existingNotes?: string[];
  }): Promise<string[]> {
    const trimmedContent = chapterContent.length > 12000
      ? `${chapterContent.substring(0, 12000)}...

(Chapter content truncated for brevity)`
      : chapterContent;

    const priorNotes = existingNotes.length > 0
      ? existingNotes.map((note, idx) => `${idx + 1}. ${note}`).join("\n")
      : "No continuity anchors recorded yet.";

    const prompt = `You are the continuity editor for the book "${bookTitle}".

Existing continuity anchors:
${priorNotes}

New chapter #${chapterNumber} (${chapterTitle}) content to analyze:
${trimmedContent}

TASK: Extract 5-8 bullet-point continuity anchors introduced, resolved, or updated in this chapter. Each bullet must capture a single canonical fact, character state, relationship change, or unresolved thread that future chapters must respect. Avoid duplicating existing anchors unless something materially changed—note the update if so. Format strictly as "- fact" per line.`;

    try {
      const response = await fetch(`${GEMINI_API_URL}?key=${apiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.5,
            topK: 32,
            topP: 0.9,
            maxOutputTokens: 1024,
          },
        }),
      });

      if (!response.ok) {
        return [];
      }

      const data = await response.json();
      const generatedText = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
      const notes = generatedText
        .split("\n")
        .map((line) => line.replace(/^[-*\d.\s]+/, "").trim())
        .filter((line) => line.length > 0);

      return notes.slice(0, 8);
    } catch (error) {
      console.error("Error generating continuity notes:", error);
      return [];
    }
  },

  async testApiKey(apiKey: string): Promise<boolean> {
    try {
      const response = await fetch(`${GEMINI_API_URL}?key=${apiKey}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: "Hello",
                },
              ],
            },
          ],
        }),
      });

      return response.ok;
    } catch {
      return false;
    }
  },
};
