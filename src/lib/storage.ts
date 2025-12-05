import { BookProject, Chapter, DEFAULT_CHAPTER_LENGTH } from "@/types/book";

const API_KEY_STORAGE = "gemini_api_key";
const BOOK_PROJECT_STORAGE = "current_book_project";

export const storageUtils = {
  // API Key management
  saveApiKey: (apiKey: string) => {
    sessionStorage.setItem(API_KEY_STORAGE, apiKey);
    localStorage.setItem(API_KEY_STORAGE, apiKey);
  },

  getApiKey: (): string | null => {
    return sessionStorage.getItem(API_KEY_STORAGE) || localStorage.getItem(API_KEY_STORAGE);
  },

  clearApiKey: () => {
    sessionStorage.removeItem(API_KEY_STORAGE);
    localStorage.removeItem(API_KEY_STORAGE);
  },

  replaceApiKey: (newApiKey: string) => {
    storageUtils.clearApiKey();
    storageUtils.saveApiKey(newApiKey);
  },

  // Book project management
  saveProject: (project: BookProject) => {
    const projectData = JSON.stringify(project);
    sessionStorage.setItem(BOOK_PROJECT_STORAGE, projectData);
    localStorage.setItem(BOOK_PROJECT_STORAGE, projectData);
  },

  getProject: (): BookProject | null => {
    const data = sessionStorage.getItem(BOOK_PROJECT_STORAGE) || localStorage.getItem(BOOK_PROJECT_STORAGE);
    if (!data) return null;

    try {
      const project = JSON.parse(data) as BookProject;

      if (!project.config || typeof project.config !== "object") {
        return null;
      }

      project.config = {
        ...project.config,
        chapterLength: project.config.chapterLength || DEFAULT_CHAPTER_LENGTH,
      };

      return project;
    } catch (error) {
      console.error("Failed to parse stored project", error);
      return null;
    }
  },

  clearProject: () => {
    sessionStorage.removeItem(BOOK_PROJECT_STORAGE);
    localStorage.removeItem(BOOK_PROJECT_STORAGE);
  },

  updateChapters: (chapters: Chapter[]) => {
    const project = storageUtils.getProject();
    if (project) {
      project.chapters = chapters;
      project.updatedAt = new Date().toISOString();
      storageUtils.saveProject(project);
    }
  },

  addChapter: (chapter: Chapter) => {
    const project = storageUtils.getProject();
    if (project) {
      project.chapters.push(chapter);
      project.currentChapter = chapter.number;
      project.updatedAt = new Date().toISOString();
      storageUtils.saveProject(project);
    }
  },

  updateChapter: (chapterNumber: number, updater: (chapter: Chapter) => Chapter) => {
    const project = storageUtils.getProject();
    if (!project) return null;

    const index = project.chapters.findIndex((chapter) => chapter.number === chapterNumber);
    if (index === -1) return null;

    const updatedChapter = updater(project.chapters[index]);
    project.chapters[index] = updatedChapter;
    project.updatedAt = new Date().toISOString();
    storageUtils.saveProject(project);

    return updatedChapter;
  },

  // Reset project and start new one
  resetProjectData: () => {
    sessionStorage.removeItem(BOOK_PROJECT_STORAGE);
    localStorage.removeItem(BOOK_PROJECT_STORAGE);
  },

  resetAllData: () => {
    storageUtils.resetProjectData();
    storageUtils.clearApiKey();
  },
};
