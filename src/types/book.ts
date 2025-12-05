export const CHAPTER_LENGTH_PRESETS = {
  concise: {
    label: "Concise",
    description: "Under 100 pages per book (~25k words total)",
    targetSections: 3,
    approximateWordCount: "~2,000 words/chapter",
    partWordGoal: "600-700",
  },
  standard: {
    label: "Standard",
    description: "100-250 pages per book (~50k-60k words total)",
    targetSections: 5,
    approximateWordCount: "~4,500 words/chapter",
    partWordGoal: "900-1,000",
  },
  immersive: {
    label: "Immersive",
    description: "250-500 pages per book (~100k+ words total)",
    targetSections: 8,
    approximateWordCount: "~9,000 words/chapter",
    partWordGoal: "1,100-1,200",
  },
} as const;

export type ChapterLengthSetting = keyof typeof CHAPTER_LENGTH_PRESETS;

export type ChapterLengthPreset = (typeof CHAPTER_LENGTH_PRESETS)[ChapterLengthSetting];

export const DEFAULT_CHAPTER_LENGTH: ChapterLengthSetting = "standard";

export const getChapterLengthPreset = (length?: string): ChapterLengthPreset => {
  if (length && Object.prototype.hasOwnProperty.call(CHAPTER_LENGTH_PRESETS, length)) {
    return CHAPTER_LENGTH_PRESETS[length as ChapterLengthSetting];
  }
  return CHAPTER_LENGTH_PRESETS[DEFAULT_CHAPTER_LENGTH];
};

export interface BookConfig {
  title: string;
  systemInstructions: string;
  style: string;
  language: string;
  theme: string;
  mode: string;
  topic: string;
  chapterLength: ChapterLengthSetting;
  tableOfContents: string[];
  additionalInfo?: string;
  negativePrompt?: string;
}

export interface Resource {
  id: string;
  name: string;
  content: string;
  type: "text" | "link"; // For now we focus on text, but keeping it extensible
  createdAt: string;
}

export interface ChapterSection {
  sectionNumber: number;
  sectionTitle: string;
  content: string;
  wordCount: number;
}

export interface Chapter {
  number: number;
  title: string;
  internalTOC: string[];
  sections: ChapterSection[];
  content: string;
  summary?: string; // New field for context awareness
  continuityNotes?: string[]; // Canonical facts captured after generation
  wordCount: number;
  generatedAt: string;
}

export interface BookProject {
  id: string;
  config: BookConfig;
  chapters: Chapter[];
  resources: Resource[]; // New field for user uploaded resources
  currentChapter: number;
  createdAt: string;
  updatedAt: string;
}
