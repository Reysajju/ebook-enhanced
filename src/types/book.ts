export const CHAPTER_LENGTH_PRESETS = {
  concise: {
    label: "Concise",
    description: "Lean chapters for summaries or fast reads",
    targetSections: 6,
    approximateWordCount: "~15k-20k words",
    partWordGoal: "900-1,200",
  },
  standard: {
    label: "Standard",
    description: "Balanced depth for most books",
    targetSections: 12,
    approximateWordCount: "~30k-40k words",
    partWordGoal: "1,300-1,700",
  },
  immersive: {
    label: "Immersive",
    description: "Maximum detail with expanded insights",
    targetSections: 18,
    approximateWordCount: "~50k-65k words",
    partWordGoal: "1,800-2,300",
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
